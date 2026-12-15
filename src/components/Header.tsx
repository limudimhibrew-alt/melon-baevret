import { LogOut, Menu, X } from 'lucide-react';
import { useRef, useState } from 'react';

export type AppView = 'dictionary' | 'upload' | 'review' | 'admin' | 'reports';

interface HeaderProps {
  activeView: AppView;
  isAdmin: boolean;
  onNavigate: (view: AppView) => void;
  onOpenExport: () => void;
  onOpenAdminLogin: () => void;
  onAdminLogout: () => void;
  pendingReviewCount: number;
}

export function Header({
  activeView,
  isAdmin,
  onNavigate,
  onOpenExport,
  onOpenAdminLogin,
  onAdminLogout,
  pendingReviewCount,
}: HeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const secretTapRef = useRef<{ count: number; lastAt: number }>({ count: 0, lastAt: 0 });

  const handleSecretTap = () => {
    if (isAdmin) return;
    const now = Date.now();
    if (now - secretTapRef.current.lastAt > 2500) {
      secretTapRef.current = { count: 1, lastAt: now };
    } else {
      secretTapRef.current = { count: secretTapRef.current.count + 1, lastAt: now };
    }
    if (secretTapRef.current.count >= 5) {
      secretTapRef.current = { count: 0, lastAt: 0 };
      onOpenAdminLogin();
    }
  };

  const navItems: Array<{ id: AppView; label: string; count?: number }> = [
    { id: 'dictionary', label: 'המילון' },
    { id: 'review', label: 'בדיקה ידנית', count: pendingReviewCount },
    { id: 'admin', label: 'ניהול המאגר' },
    { id: 'reports', label: 'דוחות' },
  ];

  const handleNav = (id: AppView) => {
    onNavigate(id);
    setMobileMenuOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 bg-[#FBF9F4]/95 backdrop-blur-md border-b border-[#E2DCD0]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-6">
        {/* Zone 1: Wordmark with subtle bronze editorial accent */}
        <div className="inline-flex items-baseline gap-2 shrink-0">
          <button
            onClick={() => handleNav('dictionary')}
            className="font-dictionary text-xl sm:text-2xl font-bold tracking-tight text-[#171614] whitespace-nowrap shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#163274] rounded"
          >
            המילון הדיגיטלי
          </button>
          <span
            aria-hidden="true"
            onClick={handleSecretTap}
            className="hidden sm:inline-block w-1.5 h-1.5 rounded-full bg-[#8C6A2E] mb-0.5 select-none"
          />
        </div>

        {/* Zone 2: Management navigation — visible ONLY inside the site manager admin system */}
        {isAdmin && (
          <nav
            aria-label="ניווט מערכת הניהול"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#6B655B]"
          >
            {navItems.map((item) => {
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => handleNav(item.id)}
                  className={`relative py-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#163274] rounded ${
                    isActive
                      ? 'text-[#163274] font-semibold'
                      : 'text-[#6B655B] hover:text-[#171614]'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.count !== undefined && item.count > 0 && (
                    <span className="mr-1.5 text-xs tabular-nums text-[#8C6A2E] font-semibold">
                      ({item.count})
                    </span>
                  )}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 inset-x-0 h-[2px] bg-[#163274]"
                    />
                  )}
                </button>
              );
            })}
            <button
              onClick={onOpenExport}
              className="py-2 whitespace-nowrap shrink-0 text-[#6B655B] hover:text-[#171614] transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#163274] rounded"
            >
              ייצוא וגיבוי
            </button>
          </nav>
        )}

        {/* Zone 3: Admin-only actions (hidden from public visitors) */}
        {isAdmin && (
          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={() => handleNav('upload')}
              className={`px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#163274] focus-visible:ring-offset-2 ${
                activeView === 'upload'
                  ? 'bg-[#0F2456] text-white'
                  : 'bg-[#163274] text-white hover:bg-[#0F2456]'
              }`}
            >
              העלאת מאגרים
            </button>

            <button
              onClick={() => {
                setMobileMenuOpen(false);
                onAdminLogout();
              }}
              title="יציאה ממערכת הניהול"
              aria-label="יציאה ממערכת הניהול"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#6B655B] hover:text-[#171614] hover:bg-[#EFEAE0] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>יציאה</span>
            </button>

            <button
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? 'סגור תפריט' : 'פתח תפריט'}
              className="md:hidden p-2 text-[#171614] hover:bg-[#EFEAE0] rounded-md transition-colors cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        )}
      </div>

      {/* Mobile navigation drawer (admin only) */}
      {isAdmin && mobileMenuOpen && (
        <div className="md:hidden border-t border-[#E2DCD0] bg-[#FFFFFF] px-4 py-3 space-y-1 animate-subtle-fade">
          {navItems.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                onClick={() => handleNav(item.id)}
                className={`w-full text-right px-3 py-2.5 rounded-md text-sm font-medium transition-colors flex items-center justify-between cursor-pointer ${
                  isActive
                    ? 'bg-[#163274]/8 text-[#163274] font-semibold'
                    : 'text-[#6B655B] hover:bg-[#F6F2EA]'
                }`}
              >
                <span>{item.label}</span>
                {item.count !== undefined && item.count > 0 && (
                  <span className="text-xs tabular-nums text-[#8C6A2E] font-semibold">
                    {item.count} לבדיקה
                  </span>
                )}
              </button>
            );
          })}
          <button
            onClick={() => {
              setMobileMenuOpen(false);
              onOpenExport();
            }}
            className="w-full text-right px-3 py-2.5 rounded-md text-sm font-medium text-[#6B655B] hover:bg-[#F6F2EA] transition-colors cursor-pointer"
          >
            ייצוא וגיבוי
          </button>
          <button
            onClick={() => {
              setMobileMenuOpen(false);
              onAdminLogout();
            }}
            className="w-full text-right px-3 py-2.5 rounded-md text-sm font-medium text-[#991B1B] hover:bg-[#FEF2F2] transition-colors flex items-center gap-2 cursor-pointer border-t border-[#ECE6DA] mt-1 pt-3"
          >
            <LogOut className="w-4 h-4" />
            <span>יציאה ממערכת הניהול</span>
          </button>
        </div>
      )}
    </header>
  );
}
