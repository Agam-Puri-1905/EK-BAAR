import { useTranslation } from 'react-i18next';
import { scorePassword } from '../utils/passwordStrength';

interface Props {
  password: string;
  email?: string;
}

const LEVEL_KEYS = ['', 'weak', 'fair', 'good', 'strong'] as const;
const LEVEL_COLORS = ['bg-border', 'bg-error', 'bg-warning', 'bg-primary', 'bg-success'] as const;
const LEVEL_TEXT = ['text-muted', 'text-error', 'text-warning', 'text-primary', 'text-success'] as const;

export default function PasswordStrength({ password, email }: Props) {
  const { t } = useTranslation();
  if (!password) return null;

  const { level, hints } = scorePassword(password, email);
  const levelKey = LEVEL_KEYS[level];

  return (
    <div className="mt-2" aria-live="polite">
      <div className="flex gap-1.5" aria-hidden="true">
        {[1, 2, 3, 4].map((segment) => (
          <div
            key={segment}
            className={`h-1.5 flex-1 rounded-full transition-colors duration-150 ${
              segment <= level ? LEVEL_COLORS[level] : 'bg-border'
            }`}
          />
        ))}
      </div>
      <p className={`mt-1.5 text-sm font-medium ${LEVEL_TEXT[level]}`}>
        {t('auth.strengthLabel')}: {t(`auth.strength.${levelKey}`)}
      </p>
      {level < 4 && hints.length > 0 && (
        <ul className="mt-1 space-y-0.5 text-xs text-muted">
          {hints.slice(0, 2).map((hint) => (
            <li key={hint}>• {t(`auth.hint.${hint}`)}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
