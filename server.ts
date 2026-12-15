import 'dotenv/config';
import express, { Request, Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

// Standard client for text/structured JSON tasks (gemini-4-hydrogen)
const textAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Dedicated v1beta client for Gemini 3.8 TTS (required for speechMetadata & speechConfig)
const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Bounded cache for on-demand Arabic translation + Hebrew synonyms lookups
const MAX_ENRICH_CACHE = 600;
const enrichCache = new Map<string, { translationAr: string; synonyms: string[] }>();

function setCachedEnrich(key: string, value: { translationAr: string; synonyms: string[] }) {
  if (enrichCache.has(key)) {
    enrichCache.delete(key);
  } else if (enrichCache.size >= MAX_ENRICH_CACHE) {
    const oldestKey = enrichCache.keys().next().value;
    if (oldestKey) enrichCache.delete(oldestKey);
  }
  enrichCache.set(key, value);
}

// Bounded LRU memory cache + persistent disk cache for generated Hebrew WAV clips
// so repeated listens across refreshes/restarts never re-consume TTS quota.
const MAX_CACHE_ENTRIES = 400;
const MAX_DISK_CACHE_FILES = 1200;
const TTS_CACHE_DIR = path.resolve(process.cwd(), '.tts-cache');
const audioCache = new Map<string, string>();
const inFlightTts = new Map<string, Promise<string>>();
let ttsCooldownUntil = 0;

function ensureTtsCacheDir() {
  try {
    if (!fs.existsSync(TTS_CACHE_DIR)) {
      fs.mkdirSync(TTS_CACHE_DIR, { recursive: true });
    }
  } catch {
    // Fall back to memory-only caching if disk isn't writable
  }
}

function getTtsDiskPath(cacheKey: string): string {
  const hash = crypto.createHash('sha256').update(cacheKey).digest('hex');
  return path.join(TTS_CACHE_DIR, `${hash}.wav`);
}

function readCachedAudio(cacheKey: string): string | null {
  const mem = audioCache.get(cacheKey);
  if (mem) {
    setCachedAudioMemory(cacheKey, mem);
    return mem;
  }
  try {
    const filePath = getTtsDiskPath(cacheKey);
    if (fs.existsSync(filePath)) {
      const base64 = fs.readFileSync(filePath).toString('base64');
      if (base64) {
        setCachedAudioMemory(cacheKey, base64);
        return base64;
      }
    }
  } catch {
    // ignore read errors
  }
  return null;
}

function setCachedAudioMemory(key: string, base64Wav: string) {
  if (audioCache.has(key)) {
    audioCache.delete(key);
  } else if (audioCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = audioCache.keys().next().value;
    if (oldestKey) audioCache.delete(oldestKey);
  }
  audioCache.set(key, base64Wav);
}

function setCachedAudio(key: string, base64Wav: string) {
  setCachedAudioMemory(key, base64Wav);
  try {
    ensureTtsCacheDir();
    const filePath = getTtsDiskPath(key);
    fs.writeFileSync(filePath, Buffer.from(base64Wav, 'base64'));
    // Evict oldest files occasionally if cache grows large
    const files = fs.readdirSync(TTS_CACHE_DIR);
    if (files.length > MAX_DISK_CACHE_FILES) {
      const withMtime = files
        .map((name) => {
          const full = path.join(TTS_CACHE_DIR, name);
          try {
            return { full, mtime: fs.statSync(full).mtimeMs };
          } catch {
            return null;
          }
        })
        .filter((x): x is { full: string; mtime: number } => Boolean(x))
        .sort((a, b) => a.mtime - b.mtime);
      for (const old of withMtime.slice(0, files.length - MAX_DISK_CACHE_FILES)) {
        try {
          fs.unlinkSync(old.full);
        } catch {
          // ignore
        }
      }
    }
  } catch {
    // ignore disk write errors
  }
}

function extractRetryAfterSeconds(err: any, fallback = 20): number {
  const msg = String(err?.message ?? '');
  const delayMatch = msg.match(/"retryDelay":"([\d.]+)s"/i);
  if (delayMatch) {
    const parsed = Math.ceil(Number(delayMatch[1]));
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  const hmsMatch = msg.match(/retry in\s+(?:(\d+)h)?(?:(\d+)m)?([\d.]+)s/i);
  if (hmsMatch) {
    const h = Number(hmsMatch[1] || 0);
    const m = Number(hmsMatch[2] || 0);
    const s = Math.ceil(Number(hmsMatch[3] || 0));
    const total = h * 3600 + m * 60 + s;
    if (Number.isFinite(total) && total > 0) return total;
  }
  return fallback;
}

function isDailyQuotaError(err: any): boolean {
  const msg = String(err?.message ?? '');
  return /PerDay|requests per day/i.test(msg);
}

function isRateLimitError(err: any): boolean {
  const status = typeof err?.status === 'number' ? err.status : err?.error?.code;
  if (status === 429) return true;
  const msg = String(err?.message ?? '');
  return msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('quota');
}

function sanitizeHebrewInput(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

// =============================================================================
// Site Manager Authentication (server-verified opaque Bearer sessions)
// - process.env.ADMIN_PASSCODE always takes precedence over any claimed hash.
// - If ADMIN_PASSCODE is unset and no hash exists yet, one-time /api/admin/setup
//   atomically hashes and stores the manager's chosen password (salted scrypt).
// - Session tokens are random 32-byte values stored in memory only (8h TTL).
// =============================================================================
const ADMIN_AUTH_FILE = path.resolve(process.cwd(), '.admin-auth.json');
const ADMIN_SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const ADMIN_MAX_SESSIONS = 25;
const ADMIN_MIN_PASSWORD_LEN = 8;
const ADMIN_LOGIN_WINDOW_MS = 10 * 60 * 1000;
const ADMIN_MAX_FAILED_ATTEMPTS = 6;

interface StoredAdminHash {
  algorithm: 'scrypt';
  salt: string;
  hash: string;
  createdAt: string;
}

const adminSessions = new Map<string, number>();
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function getEnvAdminPasscode(): string {
  return (process.env.ADMIN_PASSCODE ?? '').trim();
}

function readStoredAdminHash(): StoredAdminHash | null {
  try {
    if (!fs.existsSync(ADMIN_AUTH_FILE)) return null;
    const raw = JSON.parse(fs.readFileSync(ADMIN_AUTH_FILE, 'utf8')) as Partial<StoredAdminHash>;
    if (
      raw?.algorithm === 'scrypt' &&
      typeof raw.salt === 'string' &&
      raw.salt.length >= 16 &&
      typeof raw.hash === 'string' &&
      raw.hash.length >= 64
    ) {
      return raw as StoredAdminHash;
    }
    return null;
  } catch {
    return null;
  }
}

function hashPasswordScrypt(password: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, Buffer.from(salt, 'hex'), 64);
  return { salt, hash: derived.toString('hex') };
}

function safeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function issueAdminToken(): { token: string; expiresAt: number } {
  const now = Date.now();
  for (const [tok, exp] of adminSessions) {
    if (exp <= now) adminSessions.delete(tok);
  }
  while (adminSessions.size >= ADMIN_MAX_SESSIONS) {
    const oldest = adminSessions.keys().next().value;
    if (!oldest) break;
    adminSessions.delete(oldest);
  }
  const token = crypto.randomBytes(32).toString('base64url');
  const expiresAt = now + ADMIN_SESSION_TTL_MS;
  adminSessions.set(token, expiresAt);
  return { token, expiresAt };
}

function extractBearerToken(req: Request): string {
  const auth = req.headers.authorization;
  if (typeof auth !== 'string' || !auth.startsWith('Bearer ')) return '';
  return auth.slice(7).trim();
}

function isValidAdminToken(token: string): boolean {
  if (!token) return false;
  const expiresAt = adminSessions.get(token);
  if (!expiresAt) return false;
  if (expiresAt <= Date.now()) {
    adminSessions.delete(token);
    return false;
  }
  return true;
}

function requireAdmin(req: Request, res: Response, next: () => void) {
  const token = extractBearerToken(req);
  if (!isValidAdminToken(token)) {
    res.status(401).json({ error: 'נדרשת כניסת מנהלת לביצוע פעולה זו.' });
    return;
  }
  next();
}

function checkLoginRateLimit(ipKey: string): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const entry = loginAttempts.get(ipKey);
  if (!entry || entry.resetAt <= now) return { allowed: true, retryAfterSeconds: 0 };
  if (entry.count >= ADMIN_MAX_FAILED_ATTEMPTS) {
    return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
  }
  return { allowed: true, retryAfterSeconds: 0 };
}

function recordFailedLogin(ipKey: string) {
  const now = Date.now();
  const entry = loginAttempts.get(ipKey);
  if (!entry || entry.resetAt <= now) {
    loginAttempts.set(ipKey, { count: 1, resetAt: now + ADMIN_LOGIN_WINDOW_MS });
  } else {
    entry.count += 1;
  }
  if (loginAttempts.size > 500) {
    for (const [k, v] of loginAttempts) {
      if (v.resetAt <= now) loginAttempts.delete(k);
    }
  }
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  // Admin auth status (never leaks secrets or hashes)
  app.get('/api/admin/status', (req: Request, res: Response) => {
    const envConfigured = Boolean(getEnvAdminPasscode());
    const claimed = envConfigured || Boolean(readStoredAdminHash());
    const authenticated = isValidAdminToken(extractBearerToken(req));
    res.json({
      configured: claimed,
      needsSetup: !claimed,
      authenticated,
    });
  });

  // One-time first-run admin setup when ADMIN_PASSCODE is unset and no hash exists yet
  app.post('/api/admin/setup', (req: Request, res: Response) => {
    if (getEnvAdminPasscode() || readStoredAdminHash()) {
      res.status(409).json({ error: 'סיסמת המנהלת כבר הוגדרה במערכת.' });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (password.length < ADMIN_MIN_PASSWORD_LEN || password.length > 128) {
      res.status(400).json({
        error: `יש לבחור סיסמה באורך ${ADMIN_MIN_PASSWORD_LEN} תווים לפחות.`,
      });
      return;
    }

    const { salt, hash } = hashPasswordScrypt(password);
    const payload: StoredAdminHash = {
      algorithm: 'scrypt',
      salt,
      hash,
      createdAt: new Date().toISOString(),
    };

    try {
      // Atomic exclusive create prevents race conditions on simultaneous bootstrap requests
      fs.writeFileSync(ADMIN_AUTH_FILE, JSON.stringify(payload), {
        encoding: 'utf8',
        mode: 0o600,
        flag: 'wx',
      });
    } catch (err: any) {
      if (err?.code === 'EEXIST') {
        res.status(409).json({ error: 'סיסמת המנהלת כבר הוגדרה במערכת.' });
        return;
      }
      console.error('[Admin setup error]', err?.message ?? err);
      res.status(500).json({ error: 'לא ניתן לשמור את סיסמת המנהלת כרגע.' });
      return;
    }

    const session = issueAdminToken();
    res.json({ token: session.token, expiresAt: session.expiresAt });
  });

  // Admin login
  app.post('/api/admin/login', (req: Request, res: Response) => {
    const ipKey = req.socket.remoteAddress || 'unknown';
    const rate = checkLoginRateLimit(ipKey);
    if (!rate.allowed) {
      res.status(429).json({
        error: `בוצעו יותר מדי ניסיונות כניסה. נסו שוב בעוד ${Math.ceil(rate.retryAfterSeconds / 60)} דקות.`,
      });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password || password.length > 128) {
      res.status(400).json({ error: 'יש להזין סיסמת מנהלת.' });
      return;
    }

    const envPasscode = getEnvAdminPasscode();
    let ok = false;

    if (envPasscode) {
      ok = safeEqualStrings(password, envPasscode);
    } else {
      const stored = readStoredAdminHash();
      if (!stored) {
        res.status(409).json({ error: 'טרם הוגדרה סיסמת מנהלת במערכת.' });
        return;
      }
      const { hash } = hashPasswordScrypt(password, stored.salt);
      ok = safeEqualHex(hash, stored.hash);
    }

    if (!ok) {
      recordFailedLogin(ipKey);
      res.status(401).json({ error: 'סיסמת המנהלת שגויה. נסו שוב.' });
      return;
    }

    loginAttempts.delete(ipKey);
    const session = issueAdminToken();
    res.json({ token: session.token, expiresAt: session.expiresAt });
  });

  // Admin logout
  app.post('/api/admin/logout', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (token) adminSessions.delete(token);
    res.json({ ok: true });
  });

  app.post('/api/tts', async (req: Request, res: Response) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({
          error: 'שירות ההקראה אינו זמין כרגע משום שמפתח השירות לא הוגדר.',
        });
        return;
      }

      const word = sanitizeHebrewInput(req.body?.word, 80);
      const niqqud = sanitizeHebrewInput(req.body?.niqqud, 120);
      const speakMode = req.body?.mode === 'example' ? 'example' : 'word';
      const example = speakMode === 'example' ? sanitizeHebrewInput(req.body?.example, 240) : '';

      const rawSpokenText = speakMode === 'example' && example ? example : niqqud || word;
      if (!rawSpokenText) {
        res.status(400).json({ error: 'חסר טקסט עברי להקראה.' });
        return;
      }

      // Convert "א / ב" pairs into a natural pause so TTS never reads "slash"
      const spokenText =
        speakMode === 'example'
          ? rawSpokenText
          : rawSpokenText.replace(/\s*\/\s*/g, ' — ').trim();

      const cacheKey = `${speakMode}::${spokenText}`;
      const cached = readCachedAudio(cacheKey);
      if (cached) {
        res.json({ audioBase64: cached, mimeType: 'audio/wav', cached: true });
        return;
      }

      const now = Date.now();
      if (now < ttsCooldownUntil) {
        const retryAfterSeconds = Math.max(1, Math.ceil((ttsCooldownUntil - now) / 1000));
        res.json({
          fallback: 'browser',
          reason: retryAfterSeconds > 300 ? 'daily_quota' : 'rate_limit',
          retryAfterSeconds,
        });
        return;
      }

      const styleInstruction =
        speakMode === 'example'
          ? 'Clear, warm, natural standard Israeli Hebrew pronunciation following Academy of the Hebrew Language and Milog norms. Read ONLY the exact Hebrew sentence smoothly at a calm, clear pace with accurate niqqud vowels, kamatz katan (pronounced "o", e.g., צָהֳרַיִם as tsohorayim, אָפְנָה as ofna, יָזְמָה as yozma, עָצְמָה as otsma), proper begadkefat (dagesh vs rafe), and exact mil\'el/mil\'ra stress. Do not add any introduction, translation, or extra words.'
          : 'Clear, crisp, authoritative standard Israeli Hebrew dictionary pronunciation spoken by a native Hebrew language expert (Academy of the Hebrew Language / Milog standard). Pronounce ONLY the exact Hebrew word or phrase clearly at a slightly measured pace. Strictly honor Hebrew niqqud vowels: distinguish kamatz katan ("o" sound, e.g., יָזְמָה yozma, אָפְנָה ofna, עָצְמָה otsma, צֹרֶךְ tsorekh, חֹק chok), accurate segol/tsere/patah/qamatz, dagesh vs rafe begadkefat (e.g., תְּמָנוּן tmanun with soft t, פִּרְסֹמֶת pirsomet), shin vs sin dot, and authentic Israeli Hebrew mil\'el vs mil\'ra word stress. Do not add any introduction, definition, or extra words.';

      let pending = inFlightTts.get(cacheKey);
      if (!pending) {
        pending = (async () => {
          try {
            const response = await ttsAi.models.generateContent({
              model: 'gemini-3.8-flash-lite-tts',
              contents: [
                {
                  role: 'user',
                  parts: [
                    {
                      text: spokenText,
                      speechMetadata: {
                        style: styleInstruction,
                      },
                    },
                  ],
                },
              ],
              config: {
                responseModalities: ['AUDIO'],
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName: 'Kore' },
                  },
                },
              },
            });

            const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
            if (!base64Audio) {
              throw Object.assign(new Error('EMPTY_AUDIO'), { status: 502 });
            }
            setCachedAudio(cacheKey, base64Audio);
            return base64Audio;
          } finally {
            inFlightTts.delete(cacheKey);
          }
        })();
        inFlightTts.set(cacheKey, pending);
      }

      const base64Audio = await pending;
      res.json({ audioBase64: base64Audio, mimeType: 'audio/wav', cached: false });
    } catch (err: any) {
      if (isRateLimitError(err)) {
        const isDaily = isDailyQuotaError(err);
        const rawRetry = extractRetryAfterSeconds(err, isDaily ? 3600 : 25);
        // Cap in-memory cooldown cleanly (daily cap waits up to 6h or server restart; per-minute waits up to 120s)
        const retryAfterSeconds = isDaily ? Math.min(rawRetry, 6 * 3600) : Math.min(rawRetry, 120);
        ttsCooldownUntil = Date.now() + retryAfterSeconds * 1000;
        console.warn(
          `[TTS quota] ${isDaily ? 'Daily free-tier limit reached' : 'Per-minute limit reached'}; switching to device voice for ${retryAfterSeconds}s`
        );
        res.json({
          fallback: 'browser',
          reason: isDaily ? 'daily_quota' : 'rate_limit',
          retryAfterSeconds,
        });
        return;
      }
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status === 502) {
        res.status(502).json({
          error: 'לא התקבל קובץ שמע מהמערכת. נסו שוב בעוד רגע.',
        });
        return;
      }
      console.error('[TTS error]', err?.message ?? err);
      if (status === 403 || status === 400) {
        res.status(status).json({
          error: 'לא ניתן להפעיל את שירות ההקראה כרגע. בדקו את הגדרות השירות ונסו שוב.',
        });
        return;
      }
      res.status(500).json({
        error: 'אירעה שגיאה בהפקת ההקראה. נסו שוב בעוד רגע.',
      });
    }
  });

  app.post('/api/enrich', requireAdmin, async (req: Request, res: Response) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({
          error: 'שירות התרגום והנרדפות אינו זמין כרגע משום שמפתח השירות לא הוגדר.',
        });
        return;
      }

      const word = sanitizeHebrewInput(req.body?.word, 80);
      const niqqud = sanitizeHebrewInput(req.body?.niqqud, 120);
      const definitionHe = sanitizeHebrewInput(req.body?.definitionHe, 260);
      const partOfSpeech = sanitizeHebrewInput(req.body?.partOfSpeech, 60);

      if (!word) {
        res.status(400).json({ error: 'חסרה מילה עברית לתרגום.' });
        return;
      }

      const cacheKey = `${niqqud || word}::${partOfSpeech}::${definitionHe.slice(0, 60)}`;
      const cached = enrichCache.get(cacheKey);
      if (cached) {
        setCachedEnrich(cacheKey, cached);
        res.json({ ...cached, cached: true });
        return;
      }

      const contextLines = [
        `מילה: ${niqqud || word}`,
        niqqud && niqqud !== word ? `כתיב ללא ניקוד: ${word}` : '',
        partOfSpeech ? `חלק דיבור: ${partOfSpeech}` : '',
        definitionHe ? `פירוש בעברית: ${definitionHe}` : '',
      ].filter(Boolean);

      const response = await textAi.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: contextLines.join('\n'),
        config: {
          systemInstruction:
            'You are an expert Hebrew-Arabic lexicographer for an Israeli school dictionary (grades 1-12). ' +
            'Return ONLY accurate, natural Modern Standard Arabic translation(s) (1-3 concise equivalents separated by " / ") for the requested Hebrew word or phrase, ' +
            'and genuine Hebrew synonyms (0-4 common accurate synonyms in Hebrew; return an empty array if no true Hebrew synonym exists, never repeat the word itself or invent fake synonyms).',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              translationAr: {
                type: Type.STRING,
                description: 'Accurate concise Modern Standard Arabic translation(s) separated by " / ". Pure Arabic script only.',
              },
              synonyms: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '0 to 4 genuine Hebrew synonyms. Empty array if none truly exist.',
              },
            },
            required: ['translationAr', 'synonyms'],
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText) as { translationAr?: unknown; synonyms?: unknown };
      const translationAr =
        typeof parsed.translationAr === 'string' ? parsed.translationAr.trim().slice(0, 180) : '';
      const rawSyns = Array.isArray(parsed.synonyms) ? parsed.synonyms : [];
      const synonyms = Array.from(
        new Set(
          rawSyns
            .filter((s): s is string => typeof s === 'string')
            .map((s) => s.trim())
            .filter((s) => s.length > 0 && s !== word && s !== niqqud)
        )
      ).slice(0, 5);

      if (!translationAr && synonyms.length === 0) {
        res.status(502).json({
          error: 'לא התקבל תרגום מהמערכת. נסו שוב בעוד רגע.',
        });
        return;
      }

      const result = { translationAr, synonyms };
      setCachedEnrich(cacheKey, result);
      res.json({ ...result, cached: false });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      console.error('[Enrich error]', err?.message ?? err);
      if (status === 429) {
        res.status(429).json({
          error: 'הגעת למגבלת הפניות הזמנית של שירות התרגום. נסו שוב בעוד כמה שניות.',
        });
        return;
      }
      if (status === 403 || status === 400) {
        res.status(status).json({
          error: 'לא ניתן להפעיל את שירות התרגום כרגע. בדקו את הגדרות השירות ונסו שוב.',
        });
        return;
      }
      res.status(500).json({
        error: 'אירעה שגיאה בהפקת התרגום לערבית והמילים הנרדפות.',
      });
    }
  });

  app.post('/api/enrich-batch', requireAdmin, async (req: Request, res: Response) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({
          error: 'שירות התרגום והנרדפות אינו זמין כרגע משום שמפתח השירות לא הוגדר.',
        });
        return;
      }

      const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
      if (rawItems.length === 0) {
        res.status(400).json({ error: 'לא נשלחו מילים להשלמה.' });
        return;
      }

      interface BatchItem {
        id: string;
        word: string;
        niqqud: string;
        partOfSpeech: string;
        definitionHe: string;
      }

      const items: BatchItem[] = rawItems
        .slice(0, 35)
        .map((it: any) => ({
          id: typeof it?.id === 'string' ? it.id.slice(0, 80) : '',
          word: sanitizeHebrewInput(it?.word, 80),
          niqqud: sanitizeHebrewInput(it?.niqqud, 120),
          partOfSpeech: sanitizeHebrewInput(it?.partOfSpeech, 50),
          definitionHe: sanitizeHebrewInput(it?.definitionHe, 120),
        }))
        .filter((it: BatchItem) => Boolean(it.id && it.word));

      if (items.length === 0) {
        res.status(400).json({ error: 'לא נשלחו מילים תקינות להשלמה.' });
        return;
      }

      const response = await textAi.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents:
          'Translate each Hebrew dictionary entry below into accurate, concise Modern Standard Arabic (1-2 equivalents separated by " / ") ' +
          'and provide 0-3 genuine common Hebrew synonyms ONLY where real synonyms exist (empty array otherwise). ' +
          'Preserve the exact id for every item.\n\n' +
          JSON.stringify(
            items.map((it: any) => ({
              id: it.id,
              word: it.niqqud || it.word,
              pos: it.partOfSpeech,
              def: it.definitionHe,
            }))
          ),
        config: {
          systemInstruction:
            'You are an expert Hebrew-Arabic school dictionary lexicographer. ' +
            'translationAr MUST use PURE Arabic script only (never Hebrew letters). ' +
            'synonyms MUST use PURE Hebrew only (never repeat the headword).',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                translationAr: { type: Type.STRING },
                synonyms: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ['id', 'translationAr', 'synonyms'],
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '[]').trim());
      if (!Array.isArray(parsed)) {
        res.status(502).json({ error: 'תשובה לא תקינה משירות התרגום.' });
        return;
      }

      const byId = new Map(items.map((it: any) => [it.id, it]));
      const results = parsed
        .map((row: any) => {
          const orig = byId.get(row?.id);
          if (!orig) return null;
          const ar =
            typeof row?.translationAr === 'string' &&
            /[\u0600-\u06FF]/.test(row.translationAr) &&
            !/[\u0590-\u05FF]/.test(row.translationAr)
              ? row.translationAr.trim().slice(0, 160)
              : '';
          const syns = Array.isArray(row?.synonyms)
            ? Array.from(
                new Set(
                  row.synonyms
                    .filter((s: unknown): s is string => typeof s === 'string')
                    .map((s: string) => s.trim())
                    .filter(
                      (s: string) =>
                        s.length > 0 &&
                        s.length <= 36 &&
                        /[\u0590-\u05FF]/.test(s) &&
                        !/[\u0600-\u06FF]/.test(s) &&
                        s !== orig.word &&
                        s !== orig.niqqud
                    )
                )
              ).slice(0, 4)
            : [];
          return { id: orig.id, translationAr: ar, synonyms: syns };
        })
        .filter(Boolean);

      res.json({ results });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      console.error('[Enrich batch error]', err?.message ?? err);
      if (status === 429) {
        res.status(429).json({
          error: 'הגעת למגבלת הפניות הזמנית. נסו שוב בעוד כמה שניות.',
        });
        return;
      }
      res.status(500).json({
        error: 'אירעה שגיאה בהשלמת אצוות תרגומים.',
      });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
