import { describe, it, expect } from 'vitest';
import { maskDigits, deepMask } from '../src/lib/mask';

describe('maskDigits', () => {
  it('masks exactly 6 digits', () => {
    expect(maskDigits('123456')).toBe('XX3456');
  });

  it('masks 12 digits', () => {
    expect(maskDigits('123456789012')).toBe('XXXXXXXX9012');
  });

  it('masks digits embedded in text', () => {
    expect(maskDigits('Account: 9876543210')).toBe('Account: XXXXXX3210');
  });

  it('leaves text without digits unchanged', () => {
    expect(maskDigits('No digits here')).toBe('No digits here');
  });

  it('does not mask runs of 5 or fewer digits', () => {
    expect(maskDigits('12345')).toBe('12345');
  });

  it('masks multiple separate runs', () => {
    expect(maskDigits('Acct 123456 and 789012')).toBe('Acct XX3456 and XX9012');
  });

  it('leaves short digit groups untouched alongside long ones', () => {
    expect(maskDigits('PIN 1234 Acct 123456789')).toBe('PIN 1234 Acct XXXXX6789');
  });

  it('handles empty string', () => {
    expect(maskDigits('')).toBe('');
  });

  it('handles string of all digits', () => {
    expect(maskDigits('000000')).toBe('XX0000');
  });
});

describe('deepMask', () => {
  it('masks digit strings in nested objects', () => {
    const input = { a: { b: '123456789' } };
    const result = deepMask(input);
    expect(result).toEqual({ a: { b: 'XXXXX6789' } });
  });

  it('masks digit strings in arrays', () => {
    const input = { accounts: ['9876543210', 'hello'] };
    const result = deepMask(input);
    expect(result).toEqual({ accounts: ['XXXXXX3210', 'hello'] });
  });

  it('preserves non-digit values', () => {
    const input = { name: 'John', age: 30 };
    const result = deepMask(input);
    expect(result).toEqual({ name: 'John', age: 30 });
  });

  it('handles null and undefined values in objects', () => {
    const input = { a: null, b: 'test' };
    const result = deepMask(input);
    expect(result).toEqual({ a: null, b: 'test' });
  });

  it('preserves numeric fields like expiresAt and estimatedValue while masking strings', () => {
    const input = {
      expiresAt: 1796023842,
      estimatedValue: 1500000,
      acct: '123456789012',
    };
    const result = deepMask(input);
    expect(result).toEqual({
      expiresAt: 1796023842,
      estimatedValue: 1500000,
      acct: 'XXXXXXXX9012',
    });
  });

  it('preserves signed URLs that contain date and signature digit runs', () => {
    const url =
      'https://bucket.s3.ap-southeast-2.amazonaws.com/key?X-Amz-Date=20261130T113039Z&X-Amz-Signature=abc123456789';
    const input = { uploadUrl: url, note: 'Acct 123456789012' };
    expect(deepMask(input)).toEqual({ uploadUrl: url, note: 'Acct XXXXXXXX9012' });
  });
  it('does not mask ownerSub or other ID fields', () => {
  const input = {
    ownerSub: '096e64e8-2071-7080-f926-0d122366e213',
    caseId: '01M8P8DB9C39J9DWZVMW4C3F12',
    note: 'account 123456789012',
  };
  const out = deepMask(input);
  expect(out.ownerSub).toBe(input.ownerSub);
  expect(out.caseId).toBe(input.caseId);
  expect(out.note).toBe('account XXXXXXXX9012');
  });

  it('preserves valid 11-character IFSC codes on ifsc/payoutIfsc keys while masking arbitrary long digit strings', () => {
    const input = {
      payoutIfsc: 'SBIN0001234',
      ifsc: 'HDFC0000240',
      spoofedIfsc: '123456789012',
    };
    const result = deepMask(input);
    expect(result).toEqual({
      payoutIfsc: 'SBIN0001234',
      ifsc: 'HDFC0000240',
      spoofedIfsc: 'XXXXXXXX9012',
    });
  });
});
