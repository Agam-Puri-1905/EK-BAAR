import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { getAsset, patchAsset, type AssetRecord, type RuleRecord } from '../api';
import Layout from '../components/Layout';
import ListenButton from '../components/ListenButton';
import ProgressPulseBar from '../components/ProgressPulseBar';

export default function AssetDetail() {
  const { id: caseId = '', assetId = '' } = useParams<{
    id: string;
    assetId: string;
  }>();
  const { t } = useTranslation();
  const navigate = useNavigate();

  const [asset, setAsset] = useState<AssetRecord | null>(null);
  const [rules, setRules] = useState<RuleRecord[]>([]);
  const [checkedDocs, setCheckedDocs] = useState<Record<number, boolean>>({});
  const [showCitation, setShowCitation] = useState(false);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const checklistStorageKey = `ek-baar-checklist:${caseId}:${assetId}`;

  const loadAsset = useCallback(async () => {
    if (!caseId || !assetId) return;
    setLoading(true);
    try {
      const res = await getAsset(caseId, assetId);
      setAsset(res.asset);
      setRules(res.rules ?? []);
      const savedChecks = localStorage.getItem(checklistStorageKey);
      if (savedChecks) {
        setCheckedDocs(JSON.parse(savedChecks) as Record<number, boolean>);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.errorGeneric'));
    } finally {
      setLoading(false);
    }
  }, [caseId, assetId, checklistStorageKey, t]);

  useEffect(() => {
    void loadAsset();
  }, [loadAsset]);

  const updateAnswer = async (payload: {
    nomineeStatus?: 'registered' | 'not_registered' | 'unknown';
    willExists?: boolean;
    disputeExists?: boolean;
  }) => {
    setUpdating(true);
    setError(null);
    try {
      await patchAsset(caseId, assetId, payload);
      await loadAsset();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.errorGeneric'));
    } finally {
      setUpdating(false);
    }
  };

  const toggleDocCheck = (idx: number) => {
    setCheckedDocs((prev) => {
      const next = { ...prev, [idx]: !prev[idx] };
      localStorage.setItem(checklistStorageKey, JSON.stringify(next));
      return next;
    });
  };

  const handleMarkSubmitted = async () => {
    setUpdating(true);
    setError(null);
    try {
      await patchAsset(caseId, assetId, {
        status: 'submitted',
        submittedAt: new Date().toISOString(),
      });
      navigate(`/case/${caseId}/tracker`);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.errorGeneric'));
      setUpdating(false);
    }
  };

  if (loading) {
    return (
      <Layout>
        <ProgressPulseBar label={t('common.loading')} />
      </Layout>
    );
  }

  if (!asset) {
    return (
      <Layout>
        <div className="rounded-xl border border-error/40 bg-error/10 p-5 text-sm text-error">
          {error ?? t('common.errorGeneric')}
        </div>
      </Layout>
    );
  }

  const routeKey =
    asset.route === 'nominee' && asset.survivorshipMandate
      ? 'nomineeSurvivor'
      : (asset.route ?? 'details_needed');
  const routeLabel = t(`map.routes.${routeKey}`);
  const explanationText = t(`detail.routeExplain.${routeKey}`);
  const documents = Array.from(new Set(rules.flatMap((r) => r.documents)));
  const isLegalHelp = asset.route === 'needs_legal_help';
  const isSubmitted = Boolean(asset.submittedAt);

  return (
    <Layout>
      <div className="space-y-5">
        <section className="rounded-xl border border-border bg-card-bg p-6 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted">
                {t(`kinds.${asset.kind}`, { defaultValue: asset.kind })}
                {asset.idLast4 ? ` • •••• ${asset.idLast4}` : ''}
              </p>
              <h1 className="mt-1 text-xl font-semibold text-primary">{asset.institution}</h1>
              <span className="mt-2 inline-block rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
                {routeLabel}
              </span>
            </div>

            <ListenButton
              text={`${t('detail.listenSummary', { route: routeLabel })} ${explanationText}`}
            />
          </div>

          <p className="mt-4 text-sm leading-relaxed text-text">{explanationText}</p>
        </section>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-error/40 bg-error/10 p-4 text-sm text-error"
          >
            {error}
          </div>
        )}

        <section className="rounded-xl border border-border bg-card-bg p-5 shadow-sm space-y-4">
          <h2 className="text-sm font-semibold text-primary">{t('detail.questionsTitle')}</h2>

          <div>
            <p className="text-sm text-text">{t('detail.qNominee')}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {(['registered', 'not_registered', 'unknown'] as const).map((val) => (
                <button
                  key={val}
                  type="button"
                  disabled={updating}
                  onClick={() => void updateAnswer({ nomineeStatus: val })}
                  className={`min-h-[44px] rounded-lg border px-3.5 text-sm font-medium transition-transform duration-100 active:scale-[0.97] ${
                    asset.nomineeStatus === val
                      ? 'border-primary bg-primary text-white'
                      : 'border-border bg-white text-text'
                  }`}
                >
                  {val === 'registered'
                    ? t('common.yes')
                    : val === 'not_registered'
                      ? t('common.no')
                      : t('common.unknown')}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <p className="text-sm text-text">{t('detail.qWill')}</p>
              <div className="mt-2 flex gap-2">
                {[true, false].map((val) => (
                  <button
                    key={String(val)}
                    type="button"
                    disabled={updating}
                    onClick={() => void updateAnswer({ willExists: val })}
                    className={`min-h-[44px] flex-1 rounded-lg border px-3 text-sm font-medium active:scale-[0.97] transition-transform duration-100 ${
                      asset.willExists === val
                        ? 'border-primary bg-primary text-white'
                        : 'border-border bg-white text-text'
                    }`}
                  >
                    {val ? t('common.yes') : t('common.no')}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="text-sm text-text">{t('detail.qDispute')}</p>
              <div className="mt-2 flex gap-2">
                {[true, false].map((val) => (
                  <button
                    key={String(val)}
                    type="button"
                    disabled={updating}
                    onClick={() => void updateAnswer({ disputeExists: val })}
                    className={`min-h-[44px] flex-1 rounded-lg border px-3 text-sm font-medium active:scale-[0.97] transition-transform duration-100 ${
                      asset.disputeExists === val
                        ? 'border-primary bg-primary text-white'
                        : 'border-border bg-white text-text'
                    }`}
                  >
                    {val ? t('common.yes') : t('common.no')}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {documents.length > 0 && (
          <section className="rounded-xl border border-border bg-card-bg p-5 shadow-sm">
            <h2 className="text-sm font-semibold text-primary">{t('detail.checklistTitle')}</h2>
            <ul className="mt-3 space-y-2">
              {documents.map((docLabel, idx) => (
                <li key={docLabel}>
                  <label className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-lg border border-border/70 bg-bg/50 p-3">
                    <input
                      type="checkbox"
                      checked={Boolean(checkedDocs[idx])}
                      onChange={() => toggleDocCheck(idx)}
                      className="mt-0.5 h-5 w-5 shrink-0 accent-primary"
                    />
                    <span
                      className={`text-sm ${
                        checkedDocs[idx] ? 'line-through text-muted' : 'text-text'
                      }`}
                    >
                      {docLabel}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </section>
        )}

        {rules.length > 0 && (
          <section className="rounded-xl border border-border bg-card-bg p-5 shadow-sm">
            <button
              type="button"
              onClick={() => setShowCitation((v) => !v)}
              className="flex min-h-[44px] w-full items-center justify-between text-left text-sm font-semibold text-primary"
            >
              <span>{t('detail.sourceTitle')}</span>
              <span>{showCitation ? '−' : '+'}</span>
            </button>

            <div className="mt-2 space-y-2">
              {rules.map((rule) => (
                <div key={rule.id} className="text-sm">
                  <a
                    href={rule.source_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] items-center font-medium text-primary underline break-all"
                  >
                    {t('detail.openSource')} ({rule.id})
                  </a>
                </div>
              ))}
            </div>

            <div
              className="accordion-panel"
              style={{
                maxHeight: showCitation ? '600px' : '0px',
                opacity: showCitation ? 1 : 0,
              }}
            >
              <div className="mt-3 space-y-3 border-t border-border pt-3 text-xs text-muted">
                {rules.map((rule) => (
                  <div key={rule.id} className="space-y-1">
                    <p>
                      <strong className="text-text">{t('detail.clauseLabel')}:</strong>{' '}
                      {rule.clause}
                    </p>
                    <p>
                      <strong className="text-text">{t('detail.quoteLabel')}:</strong> {rule.quote}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        <div className="space-y-3">
          {isLegalHelp ? (
            <Link
              to={`/case/${caseId}/legal-help`}
              className="flex min-h-[52px] w-full items-center justify-center rounded-lg bg-primary px-6 text-base font-medium text-white shadow-sm transition-transform duration-100 active:scale-[0.97]"
            >
              {t('detail.openLegalHelp')}
            </Link>
          ) : (
            <>
              <Link
                to={`/case/${caseId}/asset/${assetId}/pack`}
                className="flex min-h-[52px] w-full items-center justify-center rounded-lg bg-primary px-6 text-base font-medium text-white shadow-sm transition-transform duration-100 active:scale-[0.97]"
              >
                {t('detail.downloadPack')}
              </Link>

              {isSubmitted ? (
                <Link
                  to={`/case/${caseId}/tracker`}
                  className="flex min-h-[48px] w-full items-center justify-center rounded-lg border border-success bg-success/10 px-6 text-sm font-medium text-success"
                >
                  {t('detail.submittedAlready', {
                    date: asset.submittedAt?.slice(0, 10),
                  })}
                </Link>
              ) : (
                <button
                  type="button"
                  disabled={updating}
                  onClick={() => void handleMarkSubmitted()}
                  className="min-h-[48px] w-full rounded-lg border border-primary bg-white px-6 text-sm font-medium text-primary transition-transform duration-100 active:scale-[0.97] disabled:opacity-50"
                >
                  {t('detail.markSubmitted')}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </Layout>
  );
}
