import { describe, expect, it } from 'vitest';
import { deepMask } from '../src/lib/mask';
import { verifyOutcome } from '../src/lib/verify';

describe('fileMissing flag survives masking', () => {
  it('keeps the boolean so mask-save records the FILE_MISSING reason', () => {
    const masked = deepMask({ status: 'needs_review' as const, raw: '', fileMissing: true });
    expect(masked.fileMissing).toBe(true);
    expect(verifyOutcome(masked).reasons[0].code).toBe('FILE_MISSING');
  });
});
