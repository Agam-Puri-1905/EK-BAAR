import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { generateClaimPack, getAsset, patchAsset, type AssetRecord } from '../api';
import Layout from '../components/Layout';
import ListenButton from '../components/ListenButton';
import ProgressPulseBar from '../components/ProgressPulseBar';

export default function ClaimPack() {
  const { id: caseId = '', assetId = '' } = useParams<{
    id: string;
    assetId: string;
  }>();
  const { t } = useTranslation();
  const navigate = useNavigate();

  const [asset, setAsset] = useState<AssetRecord | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!caseId || !assetId) return;
    setLoading(true);
    void getAsset(caseId, assetId)
      .then((res) => setAsset(res.asset))
      .catch((err) => setError(err instanceof Error ? err.message : t('common.errorGeneric')))
      .finally(() => setLoading(false));
  }, [caseId, assetId, t]);

  const handleDownload = async () => {
    setError(null);
    setGenerating(true);
    try {
      const res = await generateClaimPack(caseId, assetId);
      setDownloadUrl(res.downloadUrl);
      window.open(res.downloadUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.errorGeneric'));
    } finally {
      setGenerating(false);
    }
  };

  const handleMarkSubmitted = async () => {
    setError(null);
    setSubmitting(true);
    try {
      await patchAsset(caseId, assetId, {
        status: 'submitted',
        submittedAt: new Date().toISOString(),
      });
      navigate(`/case/${caseId}/tracker`);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.errorGeneric'));
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <Layout>
        <ProgressPulseBar label={t('common.loading')} />
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="space-y-5">
        <section className="rounded-xl border border-border bg-card-bg p-6 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted">{asset?.institution ?? ''}</p>
              <h1 className="mt-1 text-xl font-semibold text-primary">{t('pack.title')}</h1>
              <p className="mt-1 text-sm text-muted">{t('pack.subtitle')}</p>
            </div>
            <ListenButton
              text={t('pack.listenSummary', {
                institution: asset?.institution ?? '',
              })}
            />
          </div>
        </section>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-error/40 bg-error/10 p-4 text-sm text-error"
          >
            {error}
          </div>
        )}

        {generating && <ProgressPulseBar label={t('pack.generating')} />}

        <div className="rounded-xl border border-border bg-card-bg p-6 shadow-sm space-y-3">
          <button
            type="button"
            disabled={generating}
            onClick={() => void handleDownload()}
            className="min-h-[52px] w-full rounded-lg bg-primary px-6 text-base font-medium text-white shadow-sm transition-transform duration-100 active:scale-[0.97] disabled:opacity-50"
          >
            {generating ? t('pack.generating') : t('pack.downloadBtn')}
          </button>

          {downloadUrl && (
            <p className="text-center text-xs text-muted">
              {t('pack.linkExpiry')}{' '}
              <a
                href={downloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-primary underline"
              >
                {t('pack.downloadBtn')}
              </a>
            </p>
          )}

          <Link
            to={`/case/${caseId}/enter-once`}
            state={{ returnTo: `/case/${caseId}/asset/${assetId}/pack` }}
            className="flex min-h-[44px] w-full items-center justify-center text-sm font-medium text-primary underline"
          >
            {t('pack.editSharedBtn')}
          </Link>
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleMarkSubmitted()}
            className="min-h-[52px] w-full rounded-lg border border-primary bg-white px-6 text-base font-medium text-primary shadow-sm transition-transform duration-100 active:scale-[0.97] disabled:opacity-50"
          >
            {submitting ? t('common.saving') : t('pack.markSubmitted')}
          </button>

          <Link
            to={`/case/${caseId}/asset/${assetId}`}
            className="flex min-h-[44px] w-full items-center justify-center text-sm font-medium text-muted hover:text-text"
          >
            {t('pack.backToDetail')}
          </Link>
        </div>
      </div>
    </Layout>
  );
}
