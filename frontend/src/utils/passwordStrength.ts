export type StrengthLevel = 0 | 1 | 2 | 3 | 4;

export interface PasswordStrength {
  /** 0 = empty, 1 = weak, 2 = fair, 3 = good, 4 = strong */
  level: StrengthLevel;
  /** Translation keys (under auth.hint.*) for what would make the password stronger. */
  hints: Array<'length' | 'mixCase' | 'digit' | 'symbol' | 'common' | 'email'>;
}

const COMMON_PASSWORDS = [
  'password',
  'passw0rd',
  '12345678',
  '123456789',
  '1234567890',
  'qwerty',
  'qwertyuiop',
  'iloveyou',
  'welcome',
  'admin',
  'letmein',
  'abc123',
  'india',
  'monkey',
  'dragon',
];

/**
 * Lightweight, offline password strength estimate for the sign-up form.
 * This is only guidance for the user: Cognito's own password policy is what is enforced.
 */
export function scorePassword(password: string, email = ''): PasswordStrength {
  if (!password) return { level: 0, hints: [] };

  const hints: PasswordStrength['hints'] = [];
  const lower = /[a-z]/.test(password);
  const upper = /[A-Z]/.test(password);
  const digit = /\d/.test(password);
  const symbol = /[^A-Za-z0-9]/.test(password);
  const classes = [lower, upper, digit, symbol].filter(Boolean).length;
  const length = password.length;

  if (length < 12) hints.push('length');
  if (!(lower && upper)) hints.push('mixCase');
  if (!digit) hints.push('digit');
  if (!symbol) hints.push('symbol');

  const normalised = password.toLowerCase();
  const emailName = email.split('@')[0]?.toLowerCase() ?? '';
  const isCommon = COMMON_PASSWORDS.some((word) => normalised.includes(word));
  const containsEmail = emailName.length >= 3 && normalised.includes(emailName);
  const isRepetitive = /^(.)\1+$/.test(password) || /^(?:0123|1234|abcd|qwer)/i.test(password);
  if (isCommon || isRepetitive) hints.unshift('common');
  if (containsEmail) hints.unshift('email');

  let points = 0;
  if (length >= 8) points += 1;
  if (length >= 12) points += 1;
  if (classes >= 3) points += 1;
  if (length >= 14 && classes >= 3) points += 1;

  let level = Math.max(1, points) as StrengthLevel;
  // Too short, or a well-known / predictable password: never better than "weak".
  if (length < 8 || isCommon || isRepetitive || containsEmail) level = 1;
  if (level > 4) level = 4;

  return { level, hints };
}
