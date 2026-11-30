import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { logout, isAuthenticated } from '../auth';
import LanguageToggle from './LanguageToggle';

interface LayoutProps {
  children: ReactNode;
  hideDisclaimer?: boolean;
}

export default function Layout({ children, hideDisclaimer = false }: LayoutProps) {
  const { t } = useTranslation();
  const { id: caseId } = useParams<{ id: string }>();
  const location = useLocation();
  const [signedIn, setSignedIn] = useState(false);

  const isInCase = Boolean(caseId);
  const [authed, setAuthed] = useState(false);

  useEffect(() => {
    void isAuthenticated().then(setAuthed);
  }, [location.pathname]);

  const showSignOut = authed && location.pathname !== '/auth';

  const handleSignOut = async () => {
    await logout();
    setAuthed(false);
    navigate('/');
  };

  const navItems = caseId
    ? [
        { to: `/case/${caseId}/upload`, label: t('nav.scan') },
        { to: `/case/${caseId}/review`, label: t('nav.review') },
        { to: `/case/${caseId}/map`, label: t('nav.map') },
        { to: `/case/${caseId}/tracker`, label: t('nav.tracker') },
      ]
    : [];

  return (
    <div className="min-h-screen bg-bg text-text flex flex-col">
      <header className="sticky top-0 z-20 border-b border-border bg-bg/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3">
          <Link
            to={isInCase ? '/case/new' : '/'}
            className="flex items-center gap-2.5 min-h-[44px]"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-xs font-semibold text-white">
              एक
            </span>
            <span className="text-base font-semibold tracking-tight text-primary">
              {t('app.name')}
            </span>
          </Link>

          <div className="flex items-center gap-2">
            {showSignOut && (
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="min-h-[44px] rounded-lg border border-border px-3 text-sm font-medium text-text hover:bg-card-bg active:scale-[0.97] transition-transform duration-100"
              >
                {t('nav.signOut')}
              </button>
            )}
            <LanguageToggle />
            <Link
              to="/profile"
              aria-label={t('nav.profile')}
              title={t('nav.profile')}
              className={`relative flex h-11 w-11 items-center justify-center rounded-full border transition-colors duration-150 active:scale-[0.97] ${
                isProfilePage
                  ? 'border-primary bg-primary text-white'
                  : 'border-border bg-card-bg text-primary hover:border-primary/50 hover:bg-primary/5'
              }`}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-5 w-5"
                aria-hidden="true"
              >
                <circle cx="12" cy="8" r="4" />
                <path d="M4 20c0-4 3.6-7 8-7s8 3 8 7" />
              </svg>
              {signedIn && !isProfilePage && (
                <span
                  aria-hidden="true"
                  className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full border-2 border-card-bg bg-success"
                />
              )}
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pb-28 pt-5 screen-enter">
        {children}

        {!hideDisclaimer && (
          <p className="mt-8 rounded-xl border border-border bg-card-bg p-4 text-xs leading-relaxed text-muted">
            {t('app.disclaimer')}
          </p>
        )}
      </main>

      {isInCase && (
        <nav
          aria-label="Case navigation"
          className="fixed bottom-0 left-0 right-0 z-20 border-t border-border bg-card-bg/95 backdrop-blur-sm"
        >
          <div className="mx-auto grid max-w-2xl grid-cols-4 gap-1 px-2 py-1.5">
            {navItems.map((item) => {
              const active = location.pathname === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`flex min-h-[48px] items-center justify-center rounded-lg px-2 text-center text-sm font-medium transition-colors duration-150 active:scale-[0.97] ${
                    active ? 'bg-primary text-white' : 'text-text hover:bg-bg'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
}
