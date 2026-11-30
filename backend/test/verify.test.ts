import { describe, expect, it } from 'vitest';
import type { ExtractionResult } from '../src/lib/bedrock';
import { verifyExtraction, verifyOutcome } from '../src/lib/verify';

const base: ExtractionResult = {
  docType: 'bank_passbook',
  confidence: 0.9,
  language: 'en',
  institution: { name: 'SBI', branch: 'Pune', ifsc: '' },
  holderNames: ['A Kumar'],
  identifierLast4: '1234',
  identifierKind: 'account',
  nominee: { printed: 'yes', name: 'B Kumar' },
  jointHolders: 'no',
  amounts: [],
  dates: [],
  deathCertificate: { name: '', dateOfDeath: '', registrationNo: '' },
  notes: '',
};

describe('verifyExtraction', () => {
  it('accepts a clear passbook', () => {
    expect(verifyExtraction(base)).toEqual({ accepted: true, reasons: [] });
  });

  it('rejects blurry photos', () => {
    const r = verifyExtraction({ ...base, confidence: 0.3 });
    expect(r.accepted).toBe(false);
    expect(r.reasons.map((x) => x.code)).toContain('LOW_CONFIDENCE_BLURRY');
  });

  it('includes Bedrock notes as supplemental reasoning only when a document is rejected', () => {
    const rejected = verifyExtraction({
      ...base,
      confidence: 0.3,
      notes: 'The account number is cut off.',
    });
    expect(rejected.reasons.at(-1)).toEqual({
      code: 'MODEL_REVIEW_NOTE',
      message: 'The account number is cut off.',
    });

    expect(verifyExtraction({ ...base, notes: 'Some text is faint.' })).toEqual({
      accepted: true,
      reasons: [],
    });
  });

  it('rejects unsupported documents', () => {
    const r = verifyExtraction({ ...base, docType: 'unknown' });
    expect(r.reasons.map((x) => x.code)).toContain('NOT_A_SUPPORTED_DOCUMENT');
  });

  it('rejects missing institution and identifier, listing both reasons', () => {
    const r = verifyExtraction({
      ...base,
      institution: { name: '', branch: '', ifsc: '' },
      identifierLast4: '',
    });
    expect(r.reasons.map((x) => x.code)).toEqual(['MISSING_INSTITUTION', 'MISSING_IDENTIFIER']);
  });

  it('rejects incomplete or future-dated death certificates', () => {
    const dc = { ...base, docType: 'death_certificate' as const };
    expect(
      verifyExtraction({
        ...dc,
        deathCertificate: { name: '', dateOfDeath: '', registrationNo: '' },
      }).reasons[0].code,
    ).toBe('MISSING_DEATH_CERT_FIELDS');
    expect(
      verifyExtraction(
        { ...dc, deathCertificate: { name: 'A', dateOfDeath: '2999-01-01', registrationNo: '' } },
        new Date('2026-11-30'),
      ).reasons[0].code,
    ).toBe('DATE_IN_FUTURE');
  });

  it('rejects unparseable model output', () => {
    const r = verifyOutcome({ status: 'needs_review', raw: 'garbage' });
    expect(r.reasons[0].code).toBe('UNREADABLE_OUTPUT');
  });

  it('rejects a file that is missing from storage with a re-upload message', () => {
    const r = verifyOutcome({ status: 'needs_review', raw: '', fileMissing: true });
    expect(r.accepted).toBe(false);
    expect(r.reasons[0].code).toBe('FILE_MISSING');
  });
});
