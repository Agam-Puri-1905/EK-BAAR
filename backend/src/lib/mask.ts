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

// Identifiers and DynamoDB keys. These are not personal numbers, and masking them
// corrupts lookups (e.g. a Cognito sub with 6+ digits in a row never matches again).
const ID_KEYS = new Set([
  'PK',
  'SK',
  'GSI1PK',
  'GSI1SK',
  'ownerSub',
  'caseId',
  'docId',
  'assetId',
  's3Key',
  'executionId',
]);

/**
 * Recursively mask all string values in an object or array,
 * preserving numbers, booleans, null, ID/key fields and valid IFSC codes.
 */
export function deepMask<T = unknown>(value: T, key?: string): T {
  if (typeof value === 'string') {
    if (key && ID_KEYS.has(key)) return value;
    // Signed URLs contain date/signature digit runs that must stay intact.
    if (/^https?:\/\/\S+$/.test(value)) return value;
    if (key && IFSC_KEYS.has(key) && IFSC_REGEX.test(value)) return value;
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