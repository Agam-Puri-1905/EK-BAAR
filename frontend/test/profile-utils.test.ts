import { describe, expect, it } from 'vitest';
import { getInitials, NAME_MAX_LENGTH, validateDisplayName } from '../src/utils/profile';

describe('validateDisplayName', () => {
  it('trims and collapses whitespace', () => {
    expect(validateDisplayName('  Asha   Devi  ')).toEqual({ ok: true, value: 'Asha Devi' });
  });

  it('accepts Hindi names with combining vowel signs', () => {
    expect(validateDisplayName('सुनीता शर्मा')).toEqual({ ok: true, value: 'सुनीता शर्मा' });
  });

  it('accepts dots, apostrophes and hyphens', () => {
    expect(validateDisplayName("R. K. D'Souza-Iyer").ok).toBe(true);
  });

  it('rejects empty or whitespace-only input', () => {
    expect(validateDisplayName('')).toEqual({ ok: false, error: 'NAME_REQUIRED' });
    expect(validateDisplayName('    ')).toEqual({ ok: false, error: 'NAME_REQUIRED' });
  });

  it('rejects names over the maximum length', () => {
    expect(validateDisplayName('a'.repeat(NAME_MAX_LENGTH))).toMatchObject({ ok: true });
    expect(validateDisplayName('a'.repeat(NAME_MAX_LENGTH + 1))).toEqual({
      ok: false,
      error: 'NAME_TOO_LONG',
    });
  });

  it('rejects digits so ID numbers never end up in a name', () => {
    expect(validateDisplayName('Asha 123456')).toEqual({ ok: false, error: 'NAME_INVALID' });
  });

  it('rejects markup characters', () => {
    expect(validateDisplayName('<script>')).toEqual({ ok: false, error: 'NAME_INVALID' });
  });
});

describe('getInitials', () => {
  it('uses first and last word', () => {
    expect(getInitials('asha kumari devi')).toBe('AD');
  });

  it('uses one letter for a single word', () => {
    expect(getInitials('Ramesh')).toBe('R');
  });

  it('keeps Devanagari graphemes whole', () => {
    expect(getInitials('सुनीता शर्मा')).toBe('सुश');
  });

  it('falls back to the email when there is no name', () => {
    expect(getInitials('', 'priya@example.com')).toBe('P');
  });

  it('returns an empty string when there is nothing to use', () => {
    expect(getInitials('   ', '')).toBe('');
  });
});
