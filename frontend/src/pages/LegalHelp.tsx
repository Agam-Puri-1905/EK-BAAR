import { useTranslation } from 'react-i18next';
import Layout from '../components/Layout';

export default function LegalHelp() {
  const { t } = useTranslation();

  return (
    <Layout>
      <div className="max-w-2xl mx-auto mt-16 px-4">
        <h1 className="text-2xl font-bold text-primary mb-4">{t('legalHelp.title')}</h1>
        <p className="text-muted">{t('legalHelp.description')}</p>
      </div>
    </Layout>
  );
}
