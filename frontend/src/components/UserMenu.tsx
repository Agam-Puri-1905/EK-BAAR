import { useEffect, useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useAuth } from '../context/AuthContext';
import Avatar from './Avatar';

/**
 * Header account control.
 *  - Signed out: a "Sign in" link.
 *  - Signed in: the initials avatar, which opens a small menu (profile, my cases, sign out).
 */
export default function UserMenu() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, loading, signOut } = useAuth();
  const reduceMotion = useReducedMotion();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (loading) {
    // Same footprint as the avatar so the header doesn't jump when the check finishes.
    return <span className="inline-block h-11 w-11" aria-hidden="true" />;
  }

  if (!user) {
    return (
      <Link
        to="/auth"
        className="inline-flex min-h-[44px] items-center rounded-lg border border-primary/30 px-3.5 text-sm font-medium text-primary transition-colors duration-150 hover:border-primary hover:bg-primary/5"
      >
        {t('nav.signIn')}
      </Link>
    );
  }

  const displayName = user.name || user.email.split('@')[0];

  const handleSignOut = async () => {
    setOpen(false);
    await signOut();
    navigate('/');
  };

  const itemClass =
    'flex min-h-[44px] w-full items-center rounded-lg px-3 text-left text-sm font-medium text-text transition-colors duration-150 hover:bg-bg focus-visible:bg-bg';

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={t('nav.accountMenu', { name: displayName })}
        onClick={() => setOpen((v) => !v)}
        className="flex h-11 w-11 items-center justify-center rounded-full transition-transform duration-150 active:scale-95"
      >
        <Avatar name={user.name} email={user.email} />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            id={menuId}
            role="menu"
            initial={reduceMotion ? false : { opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            style={{ transformOrigin: 'top right' }}
            className="absolute right-0 top-[calc(100%+8px)] z-30 w-64 rounded-xl border border-border bg-card-bg p-1.5 shadow-[0_12px_32px_-12px_rgba(30,58,95,0.35)]"
          >
            <div className="border-b border-border px-3 pb-3 pt-2">
              <p className="truncate text-sm font-semibold text-primary">{displayName}</p>
              <p className="truncate text-xs text-muted">{user.email}</p>
            </div>
            <div className="pt-1.5">
              <Link
                role="menuitem"
                to="/profile"
                onClick={() => setOpen(false)}
                className={itemClass}
              >
                {t('nav.profile')}
              </Link>
              <Link
                role="menuitem"
                to="/profile#cases"
                onClick={() => setOpen(false)}
                className={itemClass}
              >
                {t('nav.cases')}
              </Link>
              <button
                role="menuitem"
                type="button"
                onClick={() => void handleSignOut()}
                className={`${itemClass} text-error`}
              >
                {t('nav.signOut')}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
