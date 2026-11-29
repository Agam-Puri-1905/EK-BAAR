import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { listAssets, type AssetRecord } from '../api';
import Layout from '../components/Layout';
import ProgressPulseBar from '../components/ProgressPulseBar';

const TRACKED_STATUSES = new Set([
  'submitted',
  'overdue',
  'escalated_bank',
  'escalated_ombudsman',
  'settled',
]);

function formatDays(value: number): string {
  return `${value} day${value === 1 ? '' : 's'}`;
}

export default function Tracker() {
  const { id: caseId = '' } = useParams<{ id: string }>();
  const { t } = useTranslation();
  const [assets, setAssets] = useState<AssetRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!caseId) return;
    setLoading(true);
    setError(null);
    void listAssets(caseId)
      .then((res) => setAssets(res.assets ?? []))
      .catch((err) => setError(err instanceof Error ? err.message : t('common.errorGeneric')))
      .finally(() => setLoading(false));
  }, [caseId, t]);

  const tracked = assets.filter((asset) => TRACKED_STATUSES.has(asset.status));

  return (
    <Layout>
      <div className="space-y-5">
        <section className="rounded-xl border border-border bg-card-bg p-6 shadow-sm">
          <h1 className="text-xl font-semibold text-primary">{t('tracker.title')}</h1>
          <p className="mt-1 text-sm text-muted">{t('tracker.description')}</p>
        </section>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-error/40 bg-error/10 p-4 text-sm text-error"
          >
            {error}
          </div>
        )}

        {loading && <ProgressPulseBar label={t('common.loading')} />}

        {!loading && tracked.length === 0 && (
          <div className="rounded-xl border border-border bg-card-bg p-6 text-center shadow-sm">
            <p className="text-sm text-muted">{t('tracker.empty')}</p>
          </div>
        )}

        <div className="space-y-3">
          {tracked.map((asset) => {
            const dueAt = asset.dueAt ? new Date(asset.dueAt) : null;
            const daysLeft = dueAt
              ? Math.ceil((dueAt.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
              : null;
            const isOverdue = daysLeft !== null && daysLeft < 0;
            const isEscalated =
              asset.status === 'escalated_bank' || asset.status === 'escalated_ombudsman';

            return (
              <article
                key={asset.assetId}
                className={`rounded-xl border p-5 shadow-sm ${
                  isOverdue ? 'border-error/40 bg-error/5' : 'border-border bg-card-bg'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <span className="inline-block rounded-full bg-bg px-2.5 py-0.5 text-xs font-medium text-primary">
                      {t(`kinds.${asset.kind}`, { defaultValue: asset.kind })}
                    </span>
                    <h2 className="mt-2 text-base font-semibold text-text">
                      {asset.institution}
                    </h2>
                    {asset.idLast4 && (
                      <p className="mt-1 text-sm text-muted">•••• {asset.idLast4}</p>
                    )}
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-medium ${
                      asset.status === 'settled'
                        ? 'bg-success/15 text-success'
                        : isOverdue
                          ? 'bg-error/15 text-error'
                          : 'bg-primary/10 text-primary'
                    }`}
                  >
                    {t(`tracker.status.${asset.status}`, { defaultValue: asset.status })}
                  </span>
                </div>

                <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <dt className="text-xs text-muted">{t('tracker.submittedOn')}</dt>
                    <dd className="font-medium text-text">
                      {asset.submittedAt
                        ? new Date(asset.submittedAt).toLocaleDateString('en-IN')
                        : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">{t('tracker.dueOn')}</dt>
                    <dd className="font-medium text-text">
                      {dueAt ? dueAt.toLocaleDateString('en-IN') : '—'}
                    </dd>
                  </div>
                </dl>

                {daysLeft !== null && asset.status !== 'settled' && (
                  <p
                    className={`mt-3 text-sm font-medium ${
                      isOverdue ? 'text-error' : 'text-primary'
                    }`}
                  >
                    {isOverdue
                      ? t('tracker.overdueBy', { days: formatDays(Math.abs(daysLeft)) })
                      : t('tracker.daysLeft', { days: formatDays(daysLeft) })}
                  </p>
                )}

                <div className="mt-4 flex flex-wrap gap-2">
                  <Link
                    to={`/case/${caseId}/asset/${asset.assetId}/pack`}
                    className="inline-flex min-h-[44px] items-center rounded-lg border border-border bg-white px-4 text-sm font-medium text-text"
                  >
                    {t('tracker.viewPack')}
                  </Link>
                  {(isOverdue || isEscalated) && (
                    <Link
                      to={`/case/${caseId}/escalation?asset=${asset.assetId}`}
                      className="inline-flex min-h-[44px] items-center rounded-lg bg-primary px-4 text-sm font-medium text-white"
                    >
                      {t('tracker.escalate')}
                    </Link>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        <Link
          to={`/case/${caseId}/map`}
          className="flex min-h-[44px] w-full items-center justify-center text-sm font-medium text-muted hover:text-text"
        >
          {t('tracker.backToMap')}
        </Link>
      </div>
    </Layout>
  );
}
