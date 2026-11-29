import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { deleteCase, listCases, type CaseSummary } from '../api';
import {
  getUserProfile,
  logout,
  saveProfilePreferences,
  type UserProfile,
  type UserRole,
} from '../auth';
import LanguageToggle from '../components/LanguageToggle';
import Layout from '../components/Layout';

export default function Profile() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<UserRole>('family');
  const [savedNotice, setSavedNotice] = useState(false);

  const [cases, setCases] = useState<CaseSummary[]>([]);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const userProfile = await getUserProfile();
        if (cancelled) return;
        setProfile(userProfile);

        if (userProfile) {
          setDisplayName(userProfile.displayName);
          setRole(userProfile.role);

          try {
            const res = await listCases();
            if (!cancelled) {
              const userCases = res.cases ?? [];
              setCases(userCases);
              if (!userProfile.displayName && userCases[0]?.claimant?.name) {
                setDisplayName(userCases[0].claimant.name);
              }
            }
          } catch {
            // Keep profile accessible even if cases fail to load offline
          }
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSaveProfile = (e: FormEvent) => {
    e.preventDefault();
    const updated = saveProfilePreferences({ displayName, role });
    setDisplayName(updated.displayName);
    setRole(updated.role);
    setProfile((prev) =>
      prev
        ? {
            ...prev,
            displayName: updated.displayName || prev.displayName,
            role: updated.role,
          }
        : prev,
    );
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2500);
  };

  const handleDeleteCase = async (caseId: string) => {
    setError(null);
    setDeletingId(caseId);
    try {
      await deleteCase(caseId);
      setCases((prev) => prev.filter((c) => c.caseId !== caseId));
      setConfirmDeleteId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.errorGeneric'));
    } finally {
      setDeletingId(null);
    }
  };

  const handleSignOut = async () => {
    await logout();
    navigate('/');
  };

  const initials = (displayName || profile?.email || 'U')
    .trim()
    .slice(0, 1)
    .toUpperCase();

  return (
    <Layout hideDisclaimer>
      <div className="space-y-5">
        <section className="rounded-xl border border-border bg-card-bg p-6 shadow-sm">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-primary/20 bg-primary/10 text-xl font-semibold text-primary">
              {profile ? (
                <span>{initials}</span>
              ) : (
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="h-7 w-7"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="8" r="4" />
                  <path d="M4 20c0-4 3.6-7 8-7s8 3 8 7" />
                </svg>
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-semibold text-primary">{t('profile.title')}</h1>
                {!loading && (
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      profile
                        ? 'bg-success/15 text-success'
                        : 'bg-border/60 text-muted'
                    }`}
                  >
                    {profile ? t('profile.signedInBadge') : t('profile.signedOutBadge')}
                  </span>
                )}
              </div>
              <p className="mt-1 truncate text-sm text-muted">
                {profile ? profile.email || t('profile.noEmail') : t('profile.subtitle')}
              </p>
            </div>
          </div>
        </section>

        {loading ? (
          <section className="rounded-xl border border-border bg-card-bg p-6 text-sm text-muted shadow-sm">
            {t('common.loading')}
          </section>
        ) : !profile ? (
          <section className="card-reveal rounded-xl border border-border bg-card-bg p-6 shadow-sm space-y-4">
            <div>
              <h2 className="text-base font-semibold text-primary">{t('profile.guestTitle')}</h2>
              <p className="mt-1 text-sm leading-relaxed text-muted">{t('profile.guestBody')}</p>
            </div>
            <Link
              to="/auth"
              className="flex min-h-[48px] w-full items-center justify-center rounded-lg bg-primary px-5 py-3 text-base font-medium text-white shadow-sm transition-transform duration-100 active:scale-[0.97]"
            >
              {t('profile.signInBtn')}
            </Link>
          </section>
        ) : (
          <>
            <section className="card-reveal rounded-xl border border-border bg-card-bg p-6 shadow-sm">
              <h2 className="text-base font-semibold text-primary">{t('profile.accountTitle')}</h2>

              <form onSubmit={handleSaveProfile} className="mt-4 space-y-4">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-text">
                    {t('profile.emailLabel')}
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={profile.email || t('profile.noEmail')}
                    className="h-12 w-full rounded-lg border border-border bg-bg px-3 text-base text-muted"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-text">
                    {t('profile.displayNameLabel')}
                  </label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder={t('profile.displayNamePlaceholder')}
                    className="h-12 w-full rounded-lg border border-border bg-white px-3 text-base text-text focus:border-primary focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-text">
                    {t('profile.roleLabel')}
                  </label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value === 'helper' ? 'helper' : 'family')}
                    className="h-12 w-full rounded-lg border border-border bg-white px-3 text-base text-text focus:border-primary focus:outline-none"
                  >
                    <option value="family">{t('profile.roleFamily')}</option>
                    <option value="helper">{t('profile.roleHelper')}</option>
                  </select>
                </div>

                {savedNotice && (
                  <p className="rounded-lg border border-success/40 bg-success/10 px-3 py-2 text-sm text-success">
                    {t('profile.savedNotice')}
                  </p>
                )}

                <button
                  type="submit"
                  className="min-h-[48px] w-full rounded-lg bg-primary px-5 py-3 text-base font-medium text-white shadow-sm transition-transform duration-100 active:scale-[0.97]"
                >
                  {t('profile.saveBtn')}
                </button>
              </form>
            </section>

            <section className="card-reveal rounded-xl border border-border bg-card-bg p-6 shadow-sm space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-base font-semibold text-primary">{t('profile.casesTitle')}</h2>
                <Link
                  to="/case/new"
                  className="inline-flex min-h-[44px] items-center rounded-lg border border-primary px-3.5 text-sm font-medium text-primary transition-transform duration-100 active:scale-[0.97]"
                >
                  {t('profile.newCaseBtn')}
                </Link>
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-lg border border-error/40 bg-error/10 p-3 text-sm text-error"
                >
                  {error}
                </div>
              )}

              {cases.length === 0 ? (
                <p className="text-sm text-muted">{t('profile.casesEmpty')}</p>
              ) : (
                <div className="space-y-2.5">
                  {cases.map((c) => (
                    <div
                      key={c.caseId}
                      className="rounded-lg border border-border p-3.5 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-text">
                            {c.deceased?.name ?? c.caseId}
                          </p>
                          {c.deceased?.dateOfDeath && (
                            <p className="text-xs text-muted">{c.deceased.dateOfDeath}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <Link
                            to={`/case/${c.caseId}/map`}
                            className="inline-flex min-h-[44px] items-center rounded-lg border border-primary px-3 text-sm font-medium text-primary active:scale-[0.97] transition-transform duration-100"
                          >
                            {t('profile.openCase')}
                          </Link>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDeleteId((prev) =>
                                prev === c.caseId ? null : c.caseId,
                              )
                            }
                            className="inline-flex min-h-[44px] items-center rounded-lg border border-border px-3 text-sm font-medium text-error hover:bg-error/5 active:scale-[0.97] transition-transform duration-100"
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
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        <section className="card-reveal rounded-xl border border-border bg-card-bg p-6 shadow-sm space-y-4">
          <h2 className="text-base font-semibold text-primary">{t('profile.preferencesTitle')}</h2>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-medium text-text">{t('profile.languageLabel')}</span>
            <LanguageToggle />
          </div>
          <p className="text-xs leading-relaxed text-muted">{t('profile.privacyNote')}</p>
        </section>

        {profile && (
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="min-h-[48px] w-full rounded-lg border border-error/40 bg-card-bg px-5 py-3 text-base font-medium text-error shadow-sm transition-transform duration-100 hover:bg-error/5 active:scale-[0.97]"
          >
            {t('nav.signOut')}
          </button>
        )}
      </div>
    </Layout>
  );
}
