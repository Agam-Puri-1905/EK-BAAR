import { useEffect, useState, type ChangeEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { listDocuments, pollAnalysis, requestUploads, startAnalysis, uploadBlobToS3 } from '../api';
import Layout from '../components/Layout';
import ProgressPulseBar from '../components/ProgressPulseBar';
import { compressImageFile, type CompressedImage } from '../utils/imageCompress';

const MAX_DOCS = 25;

export default function Upload() {
  const { id: caseId = '' } = useParams<{ id: string }>();
  const { t } = useTranslation();
  const navigate = useNavigate();

  const [images, setImages] = useState<CompressedImage[]>([]);
  const [existingCount, setExistingCount] = useState(0);
  const [phase, setPhase] = useState<'idle' | 'compressing' | 'uploading' | 'analysing'>('idle');
  const [uploadProgress, setUploadProgress] = useState({ done: 0, total: 0 });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!caseId) return;
    void listDocuments(caseId)
      .then((res) => setExistingCount(res.documents?.length ?? 0))
      .catch(() => {
        // Ignore initial fetch errors
      });
  }, [caseId]);

  useEffect(() => {
    return () => {
      for (const img of images) {
        URL.revokeObjectURL(img.previewUrl);
      }
    };
  }, [images]);

  const handleSelectFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (selected.length === 0) return;

    setError(null);
    const remainingSlots = Math.max(0, MAX_DOCS - existingCount - images.length);
    if (selected.length > remainingSlots) {
      setError(t('upload.maxLimit'));
    }

    const filesToProcess = selected.slice(0, remainingSlots);
    if (filesToProcess.length === 0) return;

    setPhase('compressing');
    // Compress one photo at a time: phone cameras produce 12MP+ images and decoding several at
    // once can exhaust mobile browser memory, which silently drops the whole selection.
    let unreadable = 0;
    for (const file of filesToProcess) {
      try {
        const compressed = await compressImageFile(file);
        setImages((prev) => [...prev, compressed]);
      } catch {
        unreadable += 1;
      }
    }
    if (unreadable > 0) {
      setError(t('upload.unreadable', { count: unreadable }));
    }
    setPhase('idle');
  };

  const removeImage = (index: number) => {
    setImages((prev) => {
      const target = prev[index];
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((_, i) => i !== index);
    });
  };

  const handleAnalyse = async () => {
    if (!caseId || images.length === 0) return;
    setError(null);
    setPhase('uploading');
    setUploadProgress({ done: 0, total: images.length });

    try {
      const { uploads } = await requestUploads(
        caseId,
        images.map((img) => ({
          fileName: img.fileName,
          contentType: img.contentType,
          sizeBytes: img.sizeBytes,
        })),
      );

      for (let i = 0; i < uploads.length; i++) {
        await uploadBlobToS3(uploads[i].uploadUrl, images[i].blob, images[i].contentType);
        setUploadProgress({ done: i + 1, total: uploads.length });
      }

      setPhase('analysing');
      const { executionId } = await startAnalysis(caseId);

      // Poll Step Functions every 2 seconds
      for (let attempt = 0; attempt < 90; attempt++) {
        await new Promise((r) => setTimeout(r, 2000));
        const statusRes = await pollAnalysis(caseId, executionId);
        if (statusRes.status === 'done') {
          navigate(`/case/${caseId}/review`);
          return;
        }
        if (statusRes.status === 'failed') {
          const detail = statusRes.error ? ` (${statusRes.error})` : '';
          throw new Error(`${t('common.errorGeneric')}${detail}`);
        }
      }

      throw new Error(t('common.errorGeneric'));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.errorGeneric'));
      setPhase('idle');
    }
  };

  const isBusy = phase !== 'idle';

  return (
    <Layout>
      <div className="space-y-5">
        <section className="rounded-xl border border-border bg-card-bg p-6 shadow-sm">
          <h1 className="text-xl font-semibold text-primary">{t('upload.title')}</h1>
          <p className="mt-1 text-sm text-muted">{t('upload.subtitle')}</p>

          <div className="mt-4 rounded-lg bg-bg p-4">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-primary">
              {t('upload.tipsTitle')}
            </h2>
            <ul className="mt-2 space-y-1.5 text-sm text-text">
              <li>• {t('upload.tip1')}</li>
              <li>• {t('upload.tip2')}</li>
              <li>• {t('upload.tip3')}</li>
            </ul>
          </div>

          <div className="mt-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {/* Camera: `capture` opens the camera directly (one photo at a time). */}
              <label className="flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-dashed border-primary/50 bg-bg px-4 py-3 text-base font-medium text-primary transition-transform duration-100 hover:border-primary active:scale-[0.97]">
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  disabled={isBusy}
                  onChange={(e) => void handleSelectFiles(e)}
                  className="sr-only"
                />
                <span>{t('upload.takePhoto')}</span>
              </label>

              {/* Album: image/* only, so phones open their photo picker and allow many photos. */}
              <label className="flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-dashed border-primary/50 bg-bg px-4 py-3 text-base font-medium text-primary transition-transform duration-100 hover:border-primary active:scale-[0.97]">
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  disabled={isBusy}
                  onChange={(e) => void handleSelectFiles(e)}
                  className="sr-only"
                />
                <span>{t('upload.choosePhotos')}</span>
              </label>

              {/* Files: listing a non-image type (octet-stream) makes Android open the full file
                  browser (Downloads, Drive, WhatsApp...) instead of the photo picker. Only image
                  formats stay selectable; other files are greyed out. */}
              <label className="flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-dashed border-primary/50 bg-bg px-4 py-3 text-base font-medium text-primary transition-transform duration-100 hover:border-primary active:scale-[0.97]">
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/heic,image/heif,application/octet-stream"
                  multiple
                  disabled={isBusy}
                  onChange={(e) => void handleSelectFiles(e)}
                  className="sr-only"
                />
                <span>{t('upload.chooseFiles')}</span>
              </label>
            </div>

            <div className="mt-2.5 flex items-center justify-between text-xs text-muted">
              <span>{t('upload.pageCount', { count: images.length })}</span>
              {existingCount > 0 && (
                <Link to={`/case/${caseId}/review`} className="font-medium text-primary underline">
                  {t('upload.existingDocs', { count: existingCount })}
                </Link>
              )}
            </div>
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

        {phase === 'compressing' && <ProgressPulseBar label={t('upload.compressing')} />}

        {phase === 'uploading' && (
          <ProgressPulseBar
            label={t('upload.uploading', {
              done: uploadProgress.done,
              total: uploadProgress.total,
            })}
          />
        )}

        {phase === 'analysing' && <ProgressPulseBar label={t('upload.analysing')} />}

        {images.length > 0 && (
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {images.map((img, idx) => (
              <div
                key={img.previewUrl}
                style={{ animationDelay: `${idx * 50}ms` }}
                className="card-reveal overflow-hidden rounded-xl border border-border bg-card-bg shadow-sm"
              >
                <img src={img.previewUrl} alt={img.fileName} className="h-32 w-full object-cover" />
                <div className="flex items-center justify-between gap-2 p-2">
                  <span className="truncate text-xs text-muted">
                    {idx + 1}. {img.fileName}
                  </span>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => removeImage(idx)}
                    className="min-h-[44px] px-2 text-xs font-medium text-error"
                  >
                    {t('upload.remove')}
                  </button>
                </div>
              </div>
            ))}
          </section>
        )}

        <button
          type="button"
          disabled={images.length === 0 || isBusy}
          onClick={() => void handleAnalyse()}
          className="w-full min-h-[52px] rounded-lg bg-primary px-6 py-3 text-base font-medium text-white shadow-sm transition-transform duration-100 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-45"
        >
          {t('upload.readPapers')}
        </button>
      </div>
    </Layout>
  );
}
