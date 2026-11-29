import { useTranslation } from 'react-i18next';

export default function LanguageToggle() {
  const { i18n, t } = useTranslation();
  const isHindi = i18n.language?.startsWith('hi');

  const setLang = (lang: 'en' | 'hi') => {
    void i18n.changeLanguage(lang);
    localStorage.setItem('i18nextLng', lang);
  };

  return (
    <div
      role="group"
      aria-label="Language"
      className="inline-flex rounded-lg border border-border bg-card-bg p-0.5"
    >
      <button
        type="button"
        onClick={() => setLang('en')}
        className={`min-h-[44px] px-3 text-sm font-medium rounded-md transition-colors duration-150 active:scale-[0.97] ${
          !isHindi ? 'bg-primary text-white' : 'text-text hover:bg-bg'
        }`}
      >
        {t('lang.en')}
      </button>
      <button
        type="button"
        onClick={() => setLang('hi')}
        className={`min-h-[44px] px-3 text-sm font-medium rounded-md transition-colors duration-150 active:scale-[0.97] ${
          isHindi ? 'bg-primary text-white' : 'text-text hover:bg-bg'
        }`}
      >
        {t('lang.hi')}
      </button>
    </div>
  );
}
