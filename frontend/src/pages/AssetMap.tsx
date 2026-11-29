import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { getCase, type AssetRecord, type CaseSummary } from '../api';
import Layout from '../components/Layout';
import ListenButton from '../components/ListenButton';
import ProgressPulseBar from '../components/ProgressPulseBar';

function routeBadgeStyle(route?: AssetRecord['route']): string {
  switch (route) {
    case 'nominee':
      return 'bg-success/15 text-success';
    case 'simplified_no_nominee':
      return 'bg-primary/10 text-primary';
    case 'needs_legal_help':
      return 'bg-error/15 text-error';
    case 'checklist_only':
      return 'bg-accent/15 text-accent';
    default:
      return 'bg-warning/20 text-text';
  }
}

export default function AssetMap() {
  const { id: caseId = '' } = useParams<{ id: string }>();
  const { t } = useTranslation();

  const [caseItem, setCaseItem] = useState<CaseSummary | null>(null);
  const [assets, setAssets] = useState<AssetRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!caseId) return;
    setLoading(true);
    void getCase(caseId)
      .then((res) => {
        setCaseItem(res.case);
        setAssets(res.assets ?? []);
      })
      .catch((err) => setError(err instanceof Error ? err.message : t('common.errorGeneric')))
      .finally(() => setLoading(false));
  }, [caseId, t]);

  const hasEnterOnceDetails = Boolean(
    caseItem?.claimant?.address &&
    caseItem?.claimant?.payoutBankLast4 &&
    caseItem?.claimant?.payoutIfsc,
  );

  return (
    <Layout>
      <div className="space-y-5">
        <section className="rounded-xl border border-border bg-card-bg p-6 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-xl font-semibold text-primary">{t('map.title')}</h1>
              <p className="mt-1 text-sm text-muted">{t('map.subtitle')}</p>
            </div>
            <ListenButton text={t('map.listenSummary', { count: assets.length })} />
          </div>
        </section>

        <section className="rounded-xl border border-primary/25 bg-card-bg p-5 shadow-sm flex flex-wrap items-center justify-between gap-3">
          <div className="max-w-md">
            <h2 className="text-sm font-semibold text-primary">{t('map.enterOnceBannerTitle')}</h2>
            <p className="mt-0.5 text-xs text-muted">{t('map.enterOnceBannerBody')}</p>
          </div>
          <Link
            to={`/case/${caseId}/enter-once`}
            className="inline-flex min-h-[44px] items-center rounded-lg bg-primary px-4 text-sm font-medium text-white transition-transform duration-100 active:scale-[0.97]"
          >
            {hasEnterOnceDetails ? t('map.enterOnceDoneBtn') : t('map.enterOnceBannerBtn')}
          </Link>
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

        {!loading && assets.length === 0 && (
          <div className="rounded-xl border border-border bg-card-bg p-6 text-center shadow-sm">
            <p className="text-sm text-muted">{t('map.empty')}</p>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {assets.map((asset, idx) => {
            const routeLabel = asset.route
              ? asset.route === 'nominee' && asset.survivorshipMandate
                ? t('map.routes.nomineeSurvivor')
                : t(`map.routes.${asset.route}`)
              : t('map.routes.details_needed');

            return (
              <Link
                key={asset.assetId}
                to={`/case/${caseId}/asset/${asset.assetId}`}
                style={{ animationDelay: `${idx * 50}ms` }}
                className="map-card-enter flex flex-col justify-between rounded-xl border border-border bg-card-bg p-5 shadow-sm transition-transform duration-100 hover:border-primary/40 active:scale-[0.97]"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-medium text-muted">
                      {t(`kinds.${asset.kind}`, { defaultValue: asset.kind })}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${routeBadgeStyle(
                        asset.route,
                      )}`}
                    >
                      {routeLabel}
                    </span>
                  </div>

                  <h3 className="mt-2 text-base font-semibold text-text">{asset.institution}</h3>

                  {asset.idLast4 && (
                    <p className="mt-1 text-sm text-muted">
                      {t('map.last4Prefix')} •••• {asset.idLast4}
                    </p>
                  )}

                  {typeof asset.estimatedValue === 'number' && (
                    <p className="mt-1 text-sm font-medium text-primary">
                      ₹{asset.estimatedValue.toLocaleString('en-IN')}
                    </p>
                  )}
                </div>

                <span className="mt-4 inline-flex min-h-[44px] items-center text-sm font-medium text-primary">
                  {t('map.openCard')} →
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </Layout>
  );
}
