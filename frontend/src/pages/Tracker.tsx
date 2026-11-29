import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Layout from '../components/Layout';
import ProgressPulseBar from '../components/ProgressPulseBar';

export default function Tracker() {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // TODO: integrate real case loading; for now just hide after mount
    setLoading(false);
  }, []);

  return (
    <Layout>
      <div className="max-w-2xl mx-auto mt-16 px-4">
        <h1 className="text-2xl font-bold text-primary mb-4">Deadline Tracker</h1>
        <p className="text-muted">
          Track the legal 15-day deadline for each submitted claim. See which claims are on time,
          overdue, or escalated. Generate bank complaint and RBI Ombudsman drafts for delayed
          claims.
        </p>
        {loading && <ProgressPulseBar label={t('common.loading')} />}
      </div>
    </Layout>
  );
}
