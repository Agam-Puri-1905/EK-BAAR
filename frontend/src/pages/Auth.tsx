import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  confirmRegistration,
  isCognitoConfigured,
  loginWithEmail,
  registerWithEmail,
  resendVerificationCode,
} from '../auth';
import Layout from '../components/Layout';

type AuthMode = 'signin' | 'signup' | 'verify';

export default function Auth() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const configured = isCognitoConfigured();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);

    try {
      if (mode === 'signin') {
        await loginWithEmail(email, password);
        navigate('/case/new');
      } else if (mode === 'signup') {
        const res = await registerWithEmail(email, password);
        if (res.nextStep === 'CONFIRM_SIGN_UP') {
          setMode('verify');
        } else {
          await loginWithEmail(email, password);
          navigate('/case/new');
        }
      } else {
        await confirmRegistration(email, code);
        await loginWithEmail(email, password);
        navigate('/case/new');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.errorGeneric'));
    } finally {
      setBusy(false);
    }
  };

  const title =
    mode === 'signin'
      ? t('auth.signInTitle')
      : mode === 'signup'
        ? t('auth.signUpTitle')
        : t('auth.verifyTitle');

  return (
    <Layout hideDisclaimer>
      <div className="rounded-xl border border-border bg-card-bg p-6 shadow-sm space-y-5">
        <div>
          <h1 className="text-xl font-semibold text-primary">{title}</h1>
          <p className="mt-1 text-sm text-muted">{t('auth.subtitle')}</p>
        </div>

        {!configured && (
          <div className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm text-text">
            {t('auth.configNotice')}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-error/40 bg-error/10 p-3 text-sm text-error"
          >
            {error}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {mode !== 'verify' ? (
            <>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-text">
                  {t('auth.emailLabel')}
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="h-12 w-full rounded-lg border border-border bg-white px-3 text-base text-text focus:border-primary focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-text">
                  {t('auth.passwordLabel')}
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-12 w-full rounded-lg border border-border bg-white px-3 text-base text-text focus:border-primary focus:outline-none"
                />
              </div>
            </>
          ) : (
            <div>
              <label className="mb-1.5 block text-sm font-medium text-text">
                {t('auth.codeLabel')}
              </label>
              <input
                type="text"
                inputMode="numeric"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="h-12 w-full rounded-lg border border-border bg-white px-3 text-base tracking-widest text-text focus:border-primary focus:outline-none"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={busy || !configured}
            className="w-full min-h-[48px] rounded-lg bg-primary px-5 py-3 text-base font-medium text-white transition-transform duration-100 active:scale-[0.97] disabled:opacity-50"
          >
            {busy
              ? t('common.loading')
              : mode === 'signin'
                ? t('auth.signInBtn')
                : mode === 'signup'
                  ? t('auth.signUpBtn')
                  : t('auth.verifyBtn')}
          </button>
        </form>

        <div className="pt-2 text-center">
          {mode === 'verify' ? (
            <button
              type="button"
              onClick={() => void resendVerificationCode(email)}
              className="min-h-[44px] text-sm font-medium text-primary underline"
            >
              {t('auth.resendCode')}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setMode(mode === 'signin' ? 'signup' : 'signin');
              }}
              className="min-h-[44px] text-sm font-medium text-primary underline"
            >
              {mode === 'signin' ? t('auth.switchToSignUp') : t('auth.switchToSignIn')}
            </button>
          )}
        </div>
      </div>
    </Layout>
  );
}
