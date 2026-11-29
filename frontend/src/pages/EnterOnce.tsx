import { useEffect, useState, type FormEvent } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { getCase, patchCase } from '../api';
import Layout from '../components/Layout';

export default function EnterOnce() {
  const { id: caseId = '' } = useParams<{ id: string }>();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const returnTo =
    (location.state as { returnTo?: string } | null)?.returnTo ?? `/case/${caseId}/map`;

  const [claimantName, setClaimantName] = useState('');
  const [address, setAddress] = useState('');
  const [payoutBankLast4, setPayoutBankLast4] = useState('');
  const [payoutIfsc, setPayoutIfsc] = useState('');
  const [deathCertNo, setDeathCertNo] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!caseId) return;
    void getCase(caseId)
      .then((res) => {
        const c = res.case;
        if (c.claimant?.name) setClaimantName(c.claimant.name);
        if (c.claimant?.address) setAddress(c.claimant.address);
        if (c.claimant?.payoutBankLast4) setPayoutBankLast4(c.claimant.payoutBankLast4);
        if (c.claimant?.payoutIfsc) setPayoutIfsc(c.claimant.payoutIfsc);
        if (c.deceased?.deathCertNo) setDeathCertNo(c.deceased.deathCertNo);
      })
      .catch(() => {
        // Ignore prefill failure
      });
  }, [caseId]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);

    try {
      await patchCase(caseId, {
        deceased: {
          deathCertNo: deathCertNo.trim() || undefined,
        },
        claimant: {
          name: claimantName.trim(),
          address: address.trim(),
          payoutBankLast4: payoutBankLast4.replace(/\D/g, '').slice(-4),
          payoutIfsc: payoutIfsc.trim().toUpperCase(),
        },
      });
      navigate(returnTo);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.errorGeneric'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Layout>
      <section className="rounded-xl border border-border bg-card-bg p-6 shadow-sm">
        <h1 className="text-xl font-semibold text-primary">{t('enterOnce.title')}</h1>
        <p className="mt-1 text-sm text-muted">{t('enterOnce.subtitle')}</p>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-error/40 bg-error/10 p-3 text-sm text-error"
          >
            {error}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-text">
              {t('enterOnce.claimantName')}
            </label>
            <input
              type="text"
              required
              value={claimantName}
              onChange={(e) => setClaimantName(e.target.value)}
              className="h-12 w-full rounded-lg border border-border bg-white px-3 text-base"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-text">
              {t('enterOnce.address')}
            </label>
            <textarea
              required
              rows={3}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full rounded-lg border border-border bg-white p-3 text-base"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-text">
                {t('enterOnce.payoutBankLast4')}
              </label>
              <input
                type="text"
                inputMode="numeric"
                required
                pattern="\d{4}"
                maxLength={4}
                value={payoutBankLast4}
                onChange={(e) => setPayoutBankLast4(e.target.value.replace(/\D/g, '').slice(-4))}
                className="h-12 w-full rounded-lg border border-border bg-white px-3 text-base tracking-widest"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-text">
                {t('enterOnce.payoutIfsc')}
              </label>
              <input
                type="text"
                required
                pattern="[A-Za-z]{4}0[A-Za-z0-9]{6}"
                maxLength={11}
                value={payoutIfsc}
                onChange={(e) => setPayoutIfsc(e.target.value.toUpperCase())}
                className="h-12 w-full rounded-lg border border-border bg-white px-3 text-base uppercase"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-text">
              {t('enterOnce.deathCertNo')}
            </label>
            <input
              type="text"
              required
              value={deathCertNo}
              onChange={(e) => setDeathCertNo(e.target.value)}
              className="h-12 w-full rounded-lg border border-border bg-white px-3 text-base"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[52px] rounded-lg bg-primary px-6 py-3 text-base font-medium text-white shadow-sm transition-transform duration-100 active:scale-[0.97] disabled:opacity-50"
          >
            {saving ? t('common.saving') : t('enterOnce.saveBtn')}
          </button>
        </form>
      </section>
    </Layout>
  );
}
