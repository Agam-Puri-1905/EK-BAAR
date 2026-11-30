/**
 * Mask consecutive digit runs of 6+ characters, keeping only the last 4.
 * E.g. "123456789012" -> "XXXXXXXX9012"
 */
export function maskDigits(input: string): string {
  return input.replace(/\d{6,}/g, (match) => {
    const keep = match.slice(-4);
    const masked = 'X'.repeat(match.length - 4);
    return masked + keep;
  });
}

const IFSC_KEYS = new Set(['ifsc', 'payoutIfsc']);
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/i;
const URL_REGEX = /^https?:\/\//i;

/**
 * Recursively mask all string values in an object or array,
 * preserving numbers (e.g. timestamps, amounts, confidence), booleans, null,
 * and valid 11-character bank IFSC codes on IFSC fields.
 */
export function deepMask<T = unknown>(value: T, key?: string): T {
  if (typeof value === 'string') {
    if (key && IFSC_KEYS.has(key) && IFSC_REGEX.test(value)) {
      return value;
    }
    // Signed S3/CloudFront URLs contain date and signature digit runs. Masking them
    // produces an invalid signature, so leave URLs untouched.
    if (URL_REGEX.test(value)) {
      return value;
    }
    return maskDigits(value) as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => deepMask(item)) as T;
  }
  if (value !== null && typeof value === 'object') {
    const maskedObj: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      maskedObj[k] = deepMask(v, k);
    }
    return maskedObj as T;
  }
  return value;
}
