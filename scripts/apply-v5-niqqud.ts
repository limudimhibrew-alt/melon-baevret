import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const DICT_PATH = path.join(ROOT, 'src', 'data', 'preloadedDictionary.json');
const V4_PATH = path.join(ROOT, 'src', 'data', 'v4LinguisticFixes.json');

const PHRASE_NIQQUD_FIXES: Record<string, string> = {
  'עוצר נשימה': 'עוֹצֵר נְשִׁימָה',
  'אובד עצות': 'אוֹבֵד עֵצוֹת',
  'גורד שחקים': 'גּוֹרֵד שְׁחָקִים',
  'עובר אורח': 'עוֹבֵר אֹרַח',
  'עובד ציבור': 'עוֹבֵד צִבּוּר',
  'עובר ושב': 'עוֹבֵר וָשָׁב',
  'עומד על הפרק': 'עוֹמֵד עַל הַפֶּרֶק',
  'פוסק הלכות': 'פּוֹסֵק הֲלָכוֹת',
  'שובר קופות': 'שׁוֹבֵר קֻפּוֹת',
  'שובר תשלום': 'שׁוֹבַר תַּשְׁלוּם',
  'שותת דם': 'שׁוֹתֵת דָּם',
  'אורח חיים': 'אֹרַח חַיִּים',
  'חוסר אמון': 'חֹסֶר אֵמוּן',
  'חוסן נפשי': 'חֹסֶן נַפְשִׁי',
  'חופש ביטוי': 'חֹפֶשׁ בִּטּוּי',
  'עומס חום': 'עֹמֶס חֹם',
  'קוצר רוח': 'קֹצֶר רוּחַ',
  'רוחב לב': 'רֹחַב לֵב',
  'גועל נפש': 'גֹּעַל נֶפֶשׁ',
  'בושת פנים': 'בֹּשֶׁת פָּנִים',
  'יוקר המחייה': 'יֹקֶר הַמִּחְיָה',
  'אוזן קשבת': 'אֹזֶן קַשֶּׁבֶת',
  'קופת גמל': 'קֻפַּת גֶּמֶל',
  'כוכב לכת': 'כּוֹכַב לֶכֶת',
};

function main() {
  const dict = JSON.parse(fs.readFileSync(DICT_PATH, 'utf8'));
  let updated = 0;

  for (const entry of dict.entries) {
    const target = PHRASE_NIQQUD_FIXES[entry.word];
    if (target && entry.niqqud !== target) {
      entry.niqqud = target;
      updated++;
    }
  }

  dict.bundleVersion = 'v5_milog_phrases';
  dict.exportedAt = new Date().toISOString();
  fs.writeFileSync(DICT_PATH, JSON.stringify(dict), 'utf8');

  // Fold into v4LinguisticFixes.json (so returning browsers pick it up automatically)
  const v4 = JSON.parse(fs.readFileSync(V4_PATH, 'utf8'));
  v4.bundleVersion = 'v5_milog_phrases';
  v4.niqqudAdditions = { ...(v4.niqqudAdditions ?? {}), ...PHRASE_NIQQUD_FIXES };
  fs.writeFileSync(V4_PATH, JSON.stringify(v4), 'utf8');

  console.log(
    JSON.stringify({
      bundleVersion: dict.bundleVersion,
      updated,
      withNiqqud: dict.entries.filter((e: any) => e.niqqud).length,
      otserNeshima: dict.entries.find((e: any) => e.word === 'עוצר נשימה')?.niqqud,
    })
  );
}

main();
