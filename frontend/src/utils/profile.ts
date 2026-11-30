export const NAME_MAX_LENGTH = 60;

export type NameValidation =
  | { ok: true; value: string }
  | { ok: false; error: 'NAME_REQUIRED' | 'NAME_TOO_LONG' | 'NAME_INVALID' };

/**
 * Letters (any script, including Devanagari and its combining marks), spaces,
 * dots, apostrophes and hyphens. Digits are refused so no ID numbers end up in a name.
 */
const NAME_PATTERN = /^[\p{L}\p{M} .'-]+$/u;

export function validateDisplayName(raw: string): NameValidation {
  const value = raw.trim().replace(/\s+/g, ' ');
  if (!value) return { ok: false, error: 'NAME_REQUIRED' };
  if (value.length > NAME_MAX_LENGTH) return { ok: false, error: 'NAME_TOO_LONG' };
  if (!NAME_PATTERN.test(value)) return { ok: false, error: 'NAME_INVALID' };
  return { ok: true, value };
}

/**
 * Up to two initials for the avatar: first letters of the first and last word of the name,
 * falling back to the first letter of the email. Works per grapheme so Hindi names keep
 * their vowel signs (e.g. "क्षमा" -> "क्ष" is not split mid-character).
 */
export function getInitials(name: string, email = ''): string {
  const firstGrapheme = (word: string): string => {
    if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
      const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
      const first = seg.segment(word)[Symbol.iterator]().next();
      return first.done ? '' : first.value.segment;
    }
    return Array.from(word)[0] ?? '';
  };

  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length > 0) {
    const first = firstGrapheme(words[0]);
    const last = words.length > 1 ? firstGrapheme(words[words.length - 1]) : '';
    return (first + last).toUpperCase();
  }
  const local = email.trim();
  return local ? firstGrapheme(local).toUpperCase() : '';
}
