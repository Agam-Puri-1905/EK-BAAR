import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { deleteCase, listCases, type CaseSummary } from '../api';
import { saveRolePreference, updateDisplayName, type UserRole } from '../auth';
import { useAuth } from '../context/AuthContext';
import { NAME_MAX_LENGTH, validateDisplayName } from '../utils/profile';
import Avatar from '../components/Avatar';
import LanguageToggle from '../components/LanguageToggle';
import Layout from '../components/Layout';

type SaveState = 'idle' | 'saving' | 'saved' | 'error';
type CasesState = 'loading' | 'ready' | 'error';

const card = 'rounded-2xl border border-border bg-card-bg p-6 shadow-[0_1px_0_rgba(30,58,95,0.04)]';
const inputClass =
  'h-12 w-full rounded-lg border border-border bg-white px-3 text-base text-text focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30';

export default function Profile() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const reduceMotion = useReducedMotion();
  const { user, loading: authLoading, setUser, signOut } = useAuth();

  const [name, setName] = useState(user?.name ?? '');
  const [role, setRole] = useState<UserRole>(user?.role ?? 'family');
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);

  const [cases, setCases] = useState<CaseSummary[]>([]);
  const [casesState, setCasesState] = useState<CasesState>('loading');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      setName(user.name);
      setRole(user.role);
    }
  }, [user]);

  const loadCases = useCallback(async () => {
    setCasesState('loading');
    try {
      const res = await listCases();
      setCases(res.cases ?? []);
      setCasesState('ready');
    } catch {
      setCasesState('error');
    }
  }, []);

  useEffect(() => {
    void loadCases();
  }, [loadCases]);

  useEffect(() => {
    if (location.hash === '#cases' && casesState === 'ready') {
      document
        .getElementById('cases')
        ?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' });
    }
  }, [location.hash, casesState, reduceMotion]);

  if (!user) {
    return (
      <Layout hideDisclaimer>
        {authLoading ? (
          <div
            className="h-40 animate-pulse rounded-2xl bg-card-bg motion-reduce:animate-none"
            aria-busy="true"
            aria-label={t('common.loading')}
          />
        ) : (
          <section className={`${card} space-y-4`}>
            <h1 className="text-xl font-semibold text-primary">{t('profile.guestTitle')}</h1>
            <p className="text-sm leading-relaxed text-muted">{t('profile.guestBody')}</p>
            <Link
              to="/auth"
              state={{ from: '/profile' }}
              className="flex min-h-[48px] w-full items-center justify-center rounded-lg bg-primary px-5 py-3 text-base font-medium text-white"
            >
              {t('profile.signInBtn')}
            </Link>
          </section>
        )}
      </Layout>
    );
  }

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaveError(null);
    const check = validateDisplayName(name);
    if (!check.ok) {
      setSaveState('error');
      setSaveError(t(`profile.errors.${check.error}`, { max: NAME_MAX_LENGTH }));
      return;
    }
    setSaveState('saving');
    try {
      const saved = check.value === user.name ? user.name : await updateDisplayName(check.value);
      saveRolePreference(role);
      setUser({ ...user, name: saved, role });
      setName(saved);
      setSaveState('saved');
      window.setTimeout(() => setSaveState((s) => (s === 'saved' ? 'idle' : s)), 3000);
    } catch {
      setSaveState('error');
      setSaveError(t('profile.errors.SAVE_FAILED'));
    }
  };

  const handleDeleteCase = async (caseId: string) => {
    setDeleteError(null);
    setDeletingId(caseId);
    try {
      await deleteCase(caseId);
      setCases((prev) => prev.filter((c) => c.caseId !== caseId));
      setConfirmDeleteId(null);
    } catch {
      setDeleteError(t('profile.errors.DELETE_FAILED'));
    } finally {
      setDeletingId(null);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    navigate('/');
  };

  const displayName = user.name || user.email.split('@')[0];
  const reveal = (i: number) =>
    reduceMotion
      ? {}
      : {
          initial: { opacity: 0, y: 12 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.32, ease: [0.22, 1, 0.36, 1], delay: 0.06 * i },
        };

  return (
    <Layout hideDisclaimer>
      <div className="space-y-5">
        <motion.section {...reveal(0)} className={`${card} relative overflow-hidden`}>
          <div aria-hidden="true" className="absolute inset-x-0 top-0 h-1 bg-accent" />
          <div className="flex items-center gap-5">
            <Avatar name={user.name} email={user.email} size="lg" />
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent-text">
                {t('profile.eyebrow')}
              </p>
              <h1 className="mt-1 truncate text-2xl font-semibold tracking-tight text-primary">
                {displayName}
              </h1>
              <p className="mt-0.5 truncate text-sm text-muted">{user.email}</p>
              <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-success/10 px-2.5 py-0.5 text-xs font-medium text-success-text">
                <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true">
                  <path
                    d="M3.5 8.5l3 3 6-7"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                {user.emailVerified ? t('profile.verified') : t('profile.signedInBadge')}
              </p>
            </div>
          </div>
        </motion.section>

        <motion.section {...reveal(1)} className={card} aria-labelledby="account-heading">
          <h2 id="account-heading" className="text-lg font-semibold text-primary">
            {t('profile.accountTitle')}
          </h2>
          <form onSubmit={(e) => void handleSave(e)} className="mt-4 space-y-4" noValidate>
            <div>
              <label htmlFor="profile-name" className="mb-1.5 block text-sm font-medium text-text">
                {t('profile.displayNameLabel')}
              </label>
              <input
                id="profile-name"
                type="text"
                autoComplete="name"
                maxLength={NAME_MAX_LENGTH + 10}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (saveState === 'error') setSaveState('idle');
                }}
                placeholder={t('profile.displayNamePlaceholder')}
                aria-invalid={saveState === 'error' && Boolean(saveError)}
                aria-describedby="profile-name-hint"
                className={inputClass}
              />
              <p id="profile-name-hint" className="mt-1.5 text-xs text-muted">
                {t('profile.nameHint')}
              </p>
            </div>

            <div>
              <label htmlFor="profile-role" className="mb-1.5 block text-sm font-medium text-text">
                {t('profile.roleLabel')}
              </label>
              <select
                id="profile-role"
                value={role}
                onChange={(e) => setRole(e.target.value === 'helper' ? 'helper' : 'family')}
                className={inputClass}
              >
                <option value="family">{t('profile.roleFamily')}</option>
                <option value="helper">{t('profile.roleHelper')}</option>
              </select>
            </div>

            <div aria-live="polite" className="min-h-0">
              <AnimatePresence mode="wait">
                {saveState === 'saved' && (
                  <motion.p
                    key="saved"
                    initial={reduceMotion ? false : { opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.18 }}
                    className="rounded-lg border border-success/40 bg-success/10 px-3 py-2 text-sm text-success-text"
                  >
                    {t('profile.savedNotice')}
                  </motion.p>
                )}
                {saveState === 'error' && saveError && (
                  <motion.p
                    key="error"
                    role="alert"
                    initial={reduceMotion ? false : { opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.18 }}
                    className="rounded-lg border border-error/40 bg-error/10 px-3 py-2 text-sm text-error"
                  >
                    {saveError}
                  </motion.p>
                )}
              </AnimatePresence>
            </div>

            <button
              type="submit"
              disabled={saveState === 'saving'}
              className="min-h-[48px] w-full rounded-lg bg-primary px-5 py-3 text-base font-medium text-white shadow-sm transition-transform duration-100 active:scale-[0.98] disabled:opacity-60"
            >
              {saveState === 'saving' ? t('common.saving') : t('profile.saveBtn')}
            </button>
          </form>
        </motion.section>

        <motion.section
          {...reveal(2)}
          id="cases"
          className={`${card} scroll-mt-24`}
          aria-labelledby="cases-heading"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 id="cases-heading" className="text-lg font-semibold text-primary">
              {t('profile.casesTitle')}
            </h2>
            <Link
              to="/case/new"
              className="inline-flex min-h-[44px] items-center rounded-lg border border-primary px-3.5 text-sm font-medium text-primary transition-colors duration-150 hover:bg-primary/5"
            >
              {t('profile.newCaseBtn')}
            </Link>
          </div>

          <div className="mt-4">
            {casesState === 'loading' && (
              <div className="space-y-2.5" aria-busy="true" aria-label={t('common.loading')}>
                {[0, 1].map((i) => (
                  <div
                    key={i}
                    className="h-[72px] animate-pulse rounded-xl bg-bg motion-reduce:animate-none"
                  />
                ))}
              </div>
            )}

            {casesState === 'error' && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-error/40 bg-error/10 p-3.5 text-sm text-error"
              >
                <span>{t('profile.errors.CASES_FAILED')}</span>
                <button
                  type="button"
                  onClick={() => void loadCases()}
                  className="min-h-[44px] rounded-lg border border-error/40 bg-white px-3 font-medium"
                >
                  {t('common.retry')}
                </button>
              </div>
            )}

            {casesState === 'ready' && cases.length === 0 && (
              <p className="rounded-xl border border-dashed border-border p-5 text-center text-sm text-muted">
                {t('profile.casesEmpty')}
              </p>
            )}

            {deleteError && (
              <p
                role="alert"
                className="mb-3 rounded-lg border border-error/40 bg-error/10 p-3 text-sm text-error"
              >
                {deleteError}
              </p>
            )}

            {casesState === 'ready' && cases.length > 0 && (
              <ul className="space-y-2.5">
                <AnimatePresence initial={false}>
                  {cases.map((c) => (
                    <motion.li
                      key={c.caseId}
                      layout={!reduceMotion}
                      exit={reduceMotion ? { opacity: 0 } : { opacity: 0, x: -16 }}
                      transition={{ duration: 0.2 }}
                      className="space-y-3 rounded-xl border border-border p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-text">
                            {c.deceased?.name || t('profile.untitledCase')}
                          </p>
                          {c.deceased?.dateOfDeath && (
                            <p className="text-xs text-muted">{c.deceased.dateOfDeath}</p>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <Link
                            to={`/case/${c.caseId}/map`}
                            className="inline-flex min-h-[44px] items-center rounded-lg bg-primary px-3.5 text-sm font-medium text-white"
                          >
                            {t('profile.openCase')}
                          </Link>
                          <button
                            type="button"
                            aria-expanded={confirmDeleteId === c.caseId}
                            onClick={() =>
                              setConfirmDeleteId((prev) => (prev === c.caseId ? null : c.caseId))
                            }
                            className="inline-flex min-h-[44px] items-center rounded-lg border border-border px-3 text-sm font-medium text-error hover:bg-error/5"
                          >
                            {t('profile.deleteCase')}
                          </button>
                        </div>
                      </div>

                      {confirmDeleteId === c.caseId && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-error/5 p-3 text-sm">
                          <span className="text-text">{t('profile.confirmDelete')}</span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="min-h-[44px] rounded-lg border border-border bg-white px-3 text-sm font-medium text-text"
                            >
                              {t('common.cancel')}
                            </button>
                            <button
                              type="button"
                              disabled={deletingId === c.caseId}
                              onClick={() => void handleDeleteCase(c.caseId)}
                              className="min-h-[44px] rounded-lg bg-error px-3 text-sm font-medium text-white disabled:opacity-50"
                            >
                              {deletingId === c.caseId
                                ? t('common.loading')
                                : t('profile.confirmDeleteYes')}
                            </button>
                          </div>
                        </div>
                      )}
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
            )}
          </div>
        </motion.section>

        <motion.section
          {...reveal(3)}
          className={`${card} space-y-4`}
          aria-labelledby="prefs-heading"
        >
          <h2 id="prefs-heading" className="text-lg font-semibold text-primary">
            {t('profile.preferencesTitle')}
          </h2>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-medium text-text">{t('profile.languageLabel')}</span>
            <LanguageToggle />
          </div>
          <p className="text-sm leading-relaxed text-muted">{t('profile.privacyNote')}</p>
        </motion.section>

        <motion.div {...reveal(4)}>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="min-h-[48px] w-full rounded-lg border border-error/40 bg-card-bg px-5 py-3 text-base font-medium text-error transition-colors duration-150 hover:bg-error/5"
          >
            {t('nav.signOut')}
          </button>
        </motion.div>
      </div>
    </Layout>
  );
}
