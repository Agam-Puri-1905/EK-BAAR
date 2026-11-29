import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Layout from '../components/Layout';
import ProgressPulseBar from '../components/ProgressPulseBar';

export default function FindWhatMissing() {
  const { id: caseId = '' } = useParams<{ id: string }>();
  const { t } = useTranslation();
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!caseId) return;
    // TODO: integrate with RBI UDGAM, IEPF, insurer unclaimed pages
    // For now, simulate fetch delay then hide loading
    const timer = setTimeout(() => setLoading(false), 1500);
    return () => clearTimeout(timer);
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
          {t('findMissing.title')}
        </h1>
        <p className="text-muted">{t('findMissing.subtitle')}</p>
        <div className="bg-card-bg p-6 rounded-xl border border-border shadow-sm mb-6">
          <p className="text-muted">{t('findMissing.guide')}</p>
          <ul className="list-disc list-inside space-y-2 text-muted">
            <li>{t('findMissing.rbiUdgam')}</li>
            <li>{t('findMissing.iepf')}</li>
            <li>{t('findMissing.insurers')}</li>
          </ul>
        </div>
        <a
          href="https://udgam.rbi.org.in/"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[48px] items-center rounded-lg bg-primary px-6 text-sm font-medium text-white shadow-sm transition-transform duration-100 active:scale-[0.97]"
        >
          {t('findMissing.searchBtn')}
        </a>
      </div>
    </Layout>
  );
}