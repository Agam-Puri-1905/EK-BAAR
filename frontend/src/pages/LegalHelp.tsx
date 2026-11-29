import { useEffect, useState } from 'react';
import Layout from '../components/Layout';
import ProgressPulseBar from '../components/ProgressPulseBar';
import { useTranslation } from 'react-i18next';

export default function LegalHelp() {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // TODO: integrate real case loading; for now hide after mount
    setLoading(false);
  }, []);

  return (
    <Layout>
      <div className="max-w-2xl mx-auto mt-16 px-4">
        <h1 className="text-2xl font-bold text-primary mb-4">Legal Help</h1>
        <p className="text-muted">
          Some claims require a succession certificate, probate, or legal representation. This page
          provides referrals to free legal-aid services, district legal services authorities, and
          guidance on next steps.
        </p>
        {loading && <ProgressPulseBar label={t('common.loading')} />}
      </div>
    </Layout>
  );
}
