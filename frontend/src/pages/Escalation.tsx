import { useEffect, useState } from 'react';
import { useParams, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { getEscalation } from '../api';
import Layout from '../components/Layout';
import ProgressPulseBar from '../components/ProgressPulseBar';

export default function Escalation() {
  const { id: caseId = '' } = useParams<{ id: string }>();
  const { t } = useTranslation();
  const location = useLocation();

  const [escalation, setEscalation] = useState<
    | {
        assetId: string;
        status: string;
        stage: string;
        daysElapsed: number;
        dueAt: string | null;
        letter: string | null;
        sourceUrl: string;
        clause: string;
        portalUrl: string;
        compensationRate: string;
      }
    | null
  >(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!caseId) {
      setIsLoading(false);
      return;
    }
    const assetId = getAssetIdFromQuery(location);
    if (!assetId) {
      setError(t('escalation.selectAsset'));
      setIsLoading(false);
      return;
    }
    getEscalation(caseId, assetId)
      .then((res) => setEscalation(res))
      .catch((err) => setError(err instanceof Error ? err.message : t('common.errorGeneric')))
      .finally(() => setIsLoading(false));
  }, [caseId, location, t]);

  if (!caseId) return null;
  if (isLoading) return (
    <Layout>
      <div className="max-w-2xl mx-auto mt-16 px-4">
        <ProgressPulseBar label={t('common.loading')} />
      </div>
    </Layout>
  );
  if (error) {
    return (
      <Layout>
        <div className="max-w-2xl mx-auto mt-16 px-4">
          <p className="text-error">{error}</p>
        </div>
      </Layout>
    );
  }
  if (!escalation || !escalation.letter) {
    return (
      <Layout>
        <div className="max-w-2xl mx-auto mt-16 px-4">
          <p className="text-muted">{t('escalation.noLetterAvailable')}</p>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="max-w-2xl mx-auto mt-16 px-4">
        <h1 className="text-2xl font-bold text-primary mb-4">
          {t('escalation.title')}
        </h1>
        <p className="text-muted">{t('escalation.subtitle')}</p>

        <div className="rounded-xl border border-border bg-card-bg p-6 shadow-sm mb-6">
          <h2 className="text-lg font-semibold text-primary mb-3">
            {t('escalation.letterTitle')}
          </h2>
          <pre
            className="bg-bg p-4 rounded overflow-x-auto text-sm"
          >
            {escalation.letter}
          </pre>
        </div>

        <div className="mt-4 p-4 rounded bg-card-bg">
          <div className="flex items-start gap-3">
            <span
              className="rounded bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary"
            >
              {escalation.stage === 'bank_complaint'
                ? t('escalation.bankComplaint')
                : t('escalation.ombudsmanComplaint')}
            </span>
            <span className="text-text">
              {t('escalation.stage', {
                stage:
                  escalation.stage === 'bank_complaint'
                    ? t('escalation.bankComplaint')
                    : t('escalation.ombudsmanComplaint'),
              })}
            </span>
          </div>

          <p className="mt-2 text-sm text-muted">
            {escalation.daysElapsed > 0
              ? t('escalation.daysElapsed', { days: escalation.daysElapsed })
              : ''}
          </p>

          <p className="mt-2 text-sm text-muted">{escalation.sourceUrl}</p>

          <p className="mt-2 text-sm text-muted">
            {t('escalation.clause', { clause: escalation.clause })}
          </p>

          <div className="mt-4">
            <button
              onClick={() => navigator.clipboard.writeText(escalation.letter ?? '')}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-border bg-card-bg px-4 py-2 text-sm font-medium text-primary shadow-sm transition-transform duration-100 hover:border-primary/40"
            >
              {t('escalation.copy')}
            </button>

            <button
              onClick={() => {
                const blob = new Blob([escalation.letter ?? ''], {
                  type: 'text/plain;charset=utf-8',
                });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'escalation-letter.txt';
                a.click();
                URL.revokeObjectURL(url);
              }}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white shadow-sm transition-transform duration-100 active:scale-[0.97]"
            >
              {t('escalation.download')}
            </button>
          </div>
        </div>

        {escalation.portalUrl && (
          <div className="mt-4 p-4 bg-primary/10">
            <p className="text-sm text-primary mb-2">{t('escalation.sendToPortal')}</p>
            <a
              href={escalation.portalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white shadow-sm transition-transform duration-100 active:scale-[0.97]"
            >
              {t('escalation.portalLink')}
            </a>
          </div>
        )}

        <div className="mt-6 p-4 bg-bg rounded">
          <p className="text-sm text-muted mb-2">{t('disclaimer')}</p>
          <p className="text-xs text-muted">
            Ek Baar prepares your paperwork using official RBI, EPFO and insurer rules. It isn't legal advice. For wills, disputes or property, contact your District Legal Services Authority for free legal aid.
          </p>
        </div>
      </div>
    </Layout>
  );
}

function getAssetIdFromQuery(location: unknown): string | null {
  const search = (location as { search: string }).search;
  const params = new URLSearchParams(search);
  const assetId = params.get('asset');
  if (assetId) return assetId;
  return null;
}