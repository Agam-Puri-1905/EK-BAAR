import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { createCase, listCases, type CaseSummary } from '../api';
import Layout from '../components/Layout';

const RELATION_OPTIONS = [
  'spouse',
  'son',
  'daughter',
  'parent',
  'sibling',
  'representative',
] as const;

export default function NewCase() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();

  const [existingCases, setExistingCases] = useState<CaseSummary[]>([]);
  const [deceasedName, setDeceasedName] = useState('');
  const [dateOfDeath, setDateOfDeath] = useState('');
  const [claimantName, setClaimantName] = useState('');
  const [relation, setRelation] = useState<string>('spouse');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void listCases()
      .then((res) => setExistingCases(res.cases ?? []))
      .catch(() => {
        // Ignore if user hasn't created any case or offline
      });
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const lang: 'en' | 'hi' = i18n.language?.startsWith('hi') ? 'hi' : 'en';
      const res = await createCase({
        language: lang,
        consent: true,
        deceased: {
          name: deceasedName.trim(),
          dateOfDeath,
        },
        claimant: {
          name: claimantName.trim() || 'Family Claimant',
          relation: t(`basicDetails.relations.${relation}`),
        },
      });
      navigate(`/case/${res.case.caseId}/upload`);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.errorGeneric'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Layout>
      <div className="space-y-6">
        {existingCases.length > 0 && (
          <section className="rounded-xl border border-border bg-card-bg p-5 shadow-sm">
            <h2 className="text-sm font-semibold text-primary">{t('basicDetails.resumeTitle')}</h2>
            <div className="mt-3 space-y-2">
              {existingCases.map((c, idx) => (
                <div
                  key={c.caseId}
                  style={{ animationDelay: `${idx * 50}ms` }}
                  className="card-reveal flex items-center justify-between gap-3 rounded-lg border border-border p-3"
                >
                  <div>
                    <p className="text-sm font-medium text-text">{c.deceased?.name ?? c.caseId}</p>
                    {c.deceased?.dateOfDeath && (
                      <p className="text-xs text-muted">{c.deceased.dateOfDeath}</p>
                    )}
                  </div>
                  <Link
                    to={`/case/${c.caseId}/map`}
                    className="inline-flex min-h-[44px] items-center rounded-lg border border-primary px-3.5 text-sm font-medium text-primary active:scale-[0.97] transition-transform duration-100"
                  >
                    {t('basicDetails.resumeBtn')}
                  </Link>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="rounded-xl border border-border bg-card-bg p-6 shadow-sm">
          <h1 className="text-xl font-semibold text-primary">{t('basicDetails.title')}</h1>
          <p className="mt-1 text-sm text-muted">{t('basicDetails.subtitle')}</p>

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
                {t('basicDetails.deceasedName')}
              </label>
              <input
                type="text"
                required
                value={deceasedName}
                onChange={(e) => setDeceasedName(e.target.value)}
                className="h-12 w-full rounded-lg border border-border bg-white px-3 text-base text-text focus:border-primary focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-text">
                {t('basicDetails.dateOfDeath')}
              </label>
              <input
                type="date"
                required
                value={dateOfDeath}
                onChange={(e) => setDateOfDeath(e.target.value)}
                className="h-12 w-full rounded-lg border border-border bg-white px-3 text-base text-text focus:border-primary focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-text">
                {t('basicDetails.claimantName')}
              </label>
              <input
                type="text"
                required
                value={claimantName}
                onChange={(e) => setClaimantName(e.target.value)}
                className="h-12 w-full rounded-lg border border-border bg-white px-3 text-base text-text focus:border-primary focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-text">
                {t('basicDetails.relation')}
              </label>
              <select
                value={relation}
                onChange={(e) => setRelation(e.target.value)}
                className="h-12 w-full rounded-lg border border-border bg-white px-3 text-base text-text focus:border-primary focus:outline-none"
              >
                {RELATION_OPTIONS.map((rel) => (
                  <option key={rel} value={rel}>
                    {t(`basicDetails.relations.${rel}`)}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="mt-2 w-full min-h-[52px] rounded-lg bg-primary px-6 py-3 text-base font-medium text-white shadow-sm transition-transform duration-100 active:scale-[0.97] disabled:opacity-50"
            >
              {submitting ? t('common.saving') : t('basicDetails.continue')}
            </button>
          </form>
        </section>
      </div>
    </Layout>
  );
}
