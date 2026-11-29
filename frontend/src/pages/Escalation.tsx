import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { listAssets, getAsset, patchAsset } from '../api';
import Layout from '../components/Layout';

export default function Escalation() {
  const { id: caseId = '' } = useParams<{ id: string }>();
  const { t } = useTranslation();
  const [escalationLetter, setEscalationLetter] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [assetId, setAssetId] = useState<string | null>(null);

  useEffect(() => {
    if (!caseId) return;
    // List assets to find one that is submitted but not settled, to draft escalation
    listAssets(caseId)
      .then((res) => {
        const assets = res.assets ?? [];
        const overdue = assets.find(
          (a) =>
            a.status === 'submitted' &&
            a.dueAt &&
            new Date(a.dueAt) < new Date(),
        );
        if (overdue) {
          setAssetId(overdue.assetId);
          // Fetch asset details for context
          return getAsset(caseId, overdue.assetId);
        }
        return null;
      })
      .then((res) => {
        if (res?.asset) {
          const asset = res.asset;
          // Draft a simple complaint letter citing RBI Directions 15-day clock
          const draft = `
Dear Grievance Officer,

I am submitting a claim under the RBI (Settlement of Claims in respect of Deceased Customers of Banks) Directions, 2025. The claim was submitted on ${new Date()
            .toLocaleDateString('en-IN')}
 and the bank has 15 calendar days from receipt of all documents to settle.

As of today, the claim remains unsettled beyond the 15-day deadline. I request that the bank settle the claim immediately and, if delayed, compensation at Bank Rate + 4% per annum as prescribed by the RBI Directions.

Case details:
- Asset kind: ${asset.kind}
- Institution: ${asset.institution}
- Last 4 of account: ${asset.idLast4}

Please treat this as formal notice of delay.

Sincerely,
Claimant
          `;
          setEscalationLetter(draft.trim());
        } else {
          setEscalationLetter(null);
        }
        setLoading(false);
      })
      .catch(() => {
        setLoading(false);
      });
  }, [caseId]);

  if (loading) {
    return (
      <Layout>
        <div className="max-w-2xl mx-auto mt-16 px-4">
          <ProgressPulseBar label={t('common.loading')} />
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
        {escalationLetter ? (
          <div className="rounded-xl border border-border bg-card-bg p-6 shadow-sm mb-6">
            <h2 className="text-lg font-semibold text-primary mb-3">{t('escalation.letterTitle')}</h2>
            <pre
              className="bg-bg p-4 rounded overflow-x-auto text-sm"
            >
              {escalationLetter}
            </pre>
            <div className="mt-4">
              <button
                onClick={() => navigator.clipboard.writeText(escalationLetter ?? '')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-border bg-card-bg px-4 py-2 text-sm font-medium text-primary shadow-sm transition-transform duration-100 hover:border-primary/40"
              >
                {t('escalation.copy')}
              </button>
              <a
                href={`data:text/plain;base64,${btoa(escalationLetter ?? '')}`}
                download={t('escalation.downloadFile')}
                className="ml-2 inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white shadow-sm transition-transform duration-100 active:scale-[0.97]"
              >
                {t('escalation.download')}
              </a>
            </div>
          </div>
        ) : (
          <p className="text-muted mb-4">{t('escalation.noLetterAvailable')}</p>
        )}
      </div>
    </Layout>
  );
}