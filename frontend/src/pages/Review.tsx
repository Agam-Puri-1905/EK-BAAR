import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { listDocuments, patchDocument, type DocumentRecord } from '../api';
import Layout from '../components/Layout';
import ListenButton from '../components/ListenButton';
import ProgressPulseBar from '../components/ProgressPulseBar';

interface EditDraft {
  institutionName: string;
  identifierLast4: string;
  nomineePrinted: 'yes' | 'no' | 'unclear';
}

export default function Review() {
  const { id: caseId = '' } = useParams<{ id: string }>();
  const { t } = useTranslation();

  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<EditDraft>({
    institutionName: '',
    identifierLast4: '',
    nomineePrinted: 'unclear',
  });
  const [savingId, setSavingId] = useState<string | null>(null);

  useEffect(() => {
    if (!caseId) return;
    setLoading(true);
    void listDocuments(caseId)
      .then((res) => setDocuments(res.documents ?? []))
      .catch((err) => setError(err instanceof Error ? err.message : t('common.errorGeneric')))
      .finally(() => setLoading(false));
  }, [caseId, t]);

  const openEditor = (doc: DocumentRecord) => {
    if (editingId === doc.docId) {
      setEditingId(null);
      return;
    }
    setEditingId(doc.docId);
    setDraft({
      institutionName: doc.extracted?.institution?.name ?? '',
      identifierLast4: (doc.extracted?.identifierLast4 ?? '').slice(-4),
      nomineePrinted: doc.extracted?.nominee?.printed ?? 'unclear',
    });
  };

  const handleConfirm = async (doc: DocumentRecord) => {
    setSavingId(doc.docId);
    setError(null);
    try {
      const res = await patchDocument(caseId, doc.docId, {
        status: 'confirmed',
      });
      setDocuments((prev) => prev.map((d) => (d.docId === doc.docId ? res.document : d)));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.errorGeneric'));
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveFix = async (doc: DocumentRecord) => {
    setSavingId(doc.docId);
    setError(null);
    try {
      const cleanedLast4 = draft.identifierLast4.replace(/\D/g, '').slice(-4);
      const res = await patchDocument(caseId, doc.docId, {
        status: 'confirmed',
        extracted: {
          ...(doc.extracted ?? {}),
          institution: {
            ...(doc.extracted?.institution ?? {}),
            name: draft.institutionName.trim(),
          },
          identifierLast4: cleanedLast4,
          nominee: {
            ...(doc.extracted?.nominee ?? {}),
            printed: draft.nomineePrinted,
          },
        },
      });
      setDocuments((prev) => prev.map((d) => (d.docId === doc.docId ? res.document : d)));
      setEditingId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.errorGeneric'));
    } finally {
      setSavingId(null);
    }
  };

  const rejectedDocs = documents.filter((d) => d.status === 'rejected');

  return (
    <Layout>
      <div className="space-y-5">
        <section className="rounded-xl border border-border bg-card-bg p-6 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-xl font-semibold text-primary">{t('review.title')}</h1>
              <p className="mt-1 text-sm text-muted">{t('review.subtitle')}</p>
            </div>
            <ListenButton text={t('review.listenSummary', { count: documents.length })} />
          </div>
        </section>

        {!loading && rejectedDocs.length > 0 && (
          <div
            role="alert"
            className="rounded-xl border border-error/40 bg-error/10 p-4 text-sm text-error"
          >
            <p className="font-semibold">
              {t('review.summaryCounts', {
                accepted: documents.length - rejectedDocs.length,
                rejected: rejectedDocs.length,
              })}
            </p>
            <p className="mt-1 text-text">{t('review.rejectedHelp')}</p>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-error/40 bg-error/10 p-4 text-sm text-error"
          >
            {error}
          </div>
        )}

        {loading && <ProgressPulseBar label={t('common.loading')} />}

        {!loading && documents.length === 0 && (
          <div className="rounded-xl border border-border bg-card-bg p-6 text-center shadow-sm">
            <p className="text-sm text-muted">{t('review.empty')}</p>
            <Link
              to={`/case/${caseId}/upload`}
              className="mt-4 inline-flex min-h-[48px] items-center rounded-lg bg-primary px-5 text-sm font-medium text-white"
            >
              {t('nav.scan')}
            </Link>
          </div>
        )}

        <div className="space-y-3">
          {documents.map((doc, idx) => {
            const isRejected = doc.status === 'rejected';
            const isLowConfidence =
              !isRejected &&
              (doc.status === 'needs_review' ||
                (typeof doc.confidence === 'number' && doc.confidence < 0.6));
            const isEditing = editingId === doc.docId;
            const nomineeVal = doc.extracted?.nominee?.printed ?? 'unclear';
            const nomineeLabel =
              nomineeVal === 'yes'
                ? t('review.nomineeYes')
                : nomineeVal === 'no'
                  ? t('review.nomineeNo')
                  : t('review.nomineeUnclear');

            return (
              <article
                key={doc.docId}
                style={{ animationDelay: `${idx * 50}ms` }}
                className={`card-reveal rounded-xl border p-5 shadow-sm ${
                  isRejected
                    ? 'border-error/50 bg-error/10'
                    : isLowConfidence
                      ? 'border-warning bg-warning/10'
                      : 'border-border bg-card-bg'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="inline-block rounded-full bg-bg px-2.5 py-0.5 text-xs font-medium text-primary">
                      {doc.docType}
                    </span>
                    <h2 className="mt-2 text-base font-semibold text-text">
                      {doc.extracted?.institution?.name || '—'}
                    </h2>
                  </div>
                  {doc.status === 'confirmed' && (
                    <span className="rounded-full bg-success/15 px-3 py-1 text-xs font-medium text-success">
                      {t('review.confirmed')}
                    </span>
                  )}
                </div>

                {isRejected && (
                  <div className="mt-2 rounded-lg bg-error/15 px-3 py-2 text-xs text-text">
                    <p className="font-semibold text-error">{t('review.rejectedTitle')}</p>
                    <ul className="mt-1 list-disc space-y-1 pl-4">
                      {(doc.rejectionReasons ?? []).map((r) => {
                        const message =
                          r.code === 'MODEL_REVIEW_NOTE'
                            ? `${t('review.aiObservation')} ${r.message}`
                            : t(`review.rejectionReasons.${r.code}`, {
                                defaultValue: r.message,
                              });
                        return <li key={r.code}>{message}</li>;
                      })}
                    </ul>
                    <Link
                      to={`/case/${caseId}/upload`}
                      className="mt-2 inline-block font-medium text-primary underline"
                    >
                      {t('review.retake')}
                    </Link>
                  </div>
                )}

                {isLowConfidence && (
                  <p className="mt-2 rounded-lg bg-warning/20 px-3 py-2 text-xs font-medium text-text">
                    {t('review.lowConfidence')}
                  </p>
                )}

                <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
                  <div
                    className={
                      isLowConfidence ? 'rounded-lg border border-warning/60 bg-white/70 p-2' : ''
                    }
                  >
                    <dt className="text-xs text-muted">{t('review.last4')}</dt>
                    <dd className="font-medium text-text">
                      {doc.extracted?.identifierLast4
                        ? `•••• ${doc.extracted.identifierLast4}`
                        : '—'}
                    </dd>
                  </div>

                  <div
                    className={
                      isLowConfidence ? 'rounded-lg border border-warning/60 bg-white/70 p-2' : ''
                    }
                  >
                    <dt className="text-xs text-muted">{t('review.nominee')}</dt>
                    <dd className="font-medium text-text">{nomineeLabel}</dd>
                  </div>
                </dl>

                <div className="mt-4 flex flex-wrap gap-2">
                  {doc.status !== 'confirmed' && !isRejected && (
                    <button
                      type="button"
                      disabled={savingId === doc.docId}
                      onClick={() => void handleConfirm(doc)}
                      className="min-h-[44px] flex-1 rounded-lg bg-primary px-4 text-sm font-medium text-white transition-transform duration-100 active:scale-[0.97] disabled:opacity-50"
                    >
                      {t('review.looksRight')}
                    </button>
                  )}
                  {!isRejected && (
                    <button
                      type="button"
                      onClick={() => openEditor(doc)}
                      className="min-h-[44px] rounded-lg border border-border bg-white px-4 text-sm font-medium text-text transition-transform duration-100 active:scale-[0.97]"
                    >
                      {isEditing ? t('common.cancel') : t('review.fix')}
                    </button>
                  )}
                </div>

                <div
                  className="accordion-panel"
                  style={{
                    maxHeight: isEditing ? '360px' : '0px',
                    opacity: isEditing ? 1 : 0,
                  }}
                >
                  {isEditing && (
                    <div className="mt-4 space-y-3 border-t border-border pt-4">
                      <div>
                        <label className="mb-1 block text-xs font-medium text-text">
                          {t('review.institution')}
                        </label>
                        <input
                          type="text"
                          value={draft.institutionName}
                          onChange={(e) => setDraft({ ...draft, institutionName: e.target.value })}
                          className="h-12 w-full rounded-lg border border-border bg-white px-3 text-sm"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-medium text-text">
                          {t('review.last4')}
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={4}
                          value={draft.identifierLast4}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              identifierLast4: e.target.value.replace(/\D/g, '').slice(-4),
                            })
                          }
                          className="h-12 w-full rounded-lg border border-border bg-white px-3 text-sm"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-medium text-text">
                          {t('review.nominee')}
                        </label>
                        <select
                          value={draft.nomineePrinted}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              nomineePrinted: e.target.value as 'yes' | 'no' | 'unclear',
                            })
                          }
                          className="h-12 w-full rounded-lg border border-border bg-white px-3 text-sm"
                        >
                          <option value="yes">{t('review.nomineeYes')}</option>
                          <option value="no">{t('review.nomineeNo')}</option>
                          <option value="unclear">{t('review.nomineeUnclear')}</option>
                        </select>
                      </div>

                      <button
                        type="button"
                        disabled={savingId === doc.docId}
                        onClick={() => void handleSaveFix(doc)}
                        className="min-h-[48px] w-full rounded-lg bg-primary px-4 text-sm font-medium text-white active:scale-[0.97] transition-transform duration-100"
                      >
                        {t('review.saveFix')}
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        {documents.length > 0 && (
          <Link
            to={`/case/${caseId}/map`}
            className="flex min-h-[52px] w-full items-center justify-center rounded-lg bg-primary px-6 text-base font-medium text-white shadow-sm transition-transform duration-100 active:scale-[0.97]"
          >
            {t('review.continueToMap')}
          </Link>
        )}
      </div>
    </Layout>
  );
}
