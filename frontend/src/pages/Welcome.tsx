import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { isAuthenticated } from '../auth';
import Layout from '../components/Layout';

export default function Welcome() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [consented, setConsented] = useState(
    () => localStorage.getItem('ek-baar-consent') === 'true',
  );
  const [checking, setChecking] = useState(false);

  const handleStart = async () => {
    if (!consented) return;
    setChecking(true);
    localStorage.setItem('ek-baar-consent', 'true');
    try {
      const authed = await isAuthenticated();
      navigate(authed ? '/case/new' : '/auth');
    } finally {
      setChecking(false);
    }
  };

  return (
    <Layout hideDisclaimer>
      <div className="space-y-6">
        <section className="rounded-xl border border-border bg-card-bg p-6 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wider text-accent">
            {t('app.tagline')}
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-primary">
            {t('welcome.title')}
          </h1>
          <p className="mt-1 text-base font-medium text-text">{t('welcome.subtitle')}</p>
          <p className="mt-4 text-sm leading-relaxed text-muted">{t('welcome.description')}</p>
        </section>

        <section className="rounded-xl border border-border bg-card-bg p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-primary">{t('welcome.privacyTitle')}</h2>
          <ul className="mt-3 space-y-2.5 text-sm text-text">
            <li className="flex items-start gap-2.5">
              <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-success" />
              <span>{t('welcome.privacy1')}</span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-success" />
              <span>{t('welcome.privacy2')}</span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-success" />
              <span>{t('welcome.privacy3')}</span>
            </li>
          </ul>
        </section>

        <label className="flex min-h-[48px] cursor-pointer items-start gap-3 rounded-xl border border-border bg-card-bg p-4 shadow-sm">
          <input
            type="checkbox"
            checked={consented}
            onChange={(e) => setConsented(e.target.checked)}
            className="mt-0.5 h-5 w-5 shrink-0 accent-primary"
          />
          <span className="text-sm leading-relaxed text-text">{t('welcome.consentLabel')}</span>
        </label>

        <button
          type="button"
          disabled={!consented || checking}
          onClick={() => void handleStart()}
          className="w-full min-h-[52px] rounded-lg bg-primary px-6 py-3 text-base font-medium text-white shadow-sm transition-transform duration-100 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-45"
        >
          {checking ? t('common.loading') : t('welcome.start')}
        </button>
      </div>
    </Layout>
  );
}
