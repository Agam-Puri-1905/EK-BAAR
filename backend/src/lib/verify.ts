import type { ExtractOutcome, ExtractionResult } from './bedrock';

export type RejectionCode =
  | 'FILE_MISSING'
  | 'UNREADABLE_OUTPUT'
  | 'NOT_A_SUPPORTED_DOCUMENT'
  | 'LOW_CONFIDENCE_BLURRY'
  | 'MISSING_INSTITUTION'
  | 'MISSING_IDENTIFIER'
  | 'MISSING_DEATH_CERT_FIELDS'
  | 'DATE_IN_FUTURE'
  | 'DUPLICATE_DOCUMENT'
  | 'MODEL_REVIEW_NOTE';

export interface RejectionReason {
  code: RejectionCode;
  message: string;
}

export interface VerificationResult {
  accepted: boolean;
  reasons: RejectionReason[];
}

export const MIN_CONFIDENCE = 0.6;

/** Doc types that must show an institution and an account/policy/ID number. */
const NEEDS_INSTITUTION = new Set([
  'bank_passbook',
  'bank_statement',
  'fd_receipt',
  'rd_receipt',
  'locker_agreement',
  'lic_bond',
  'lic_premium_receipt',
  'epf_slip',
  'ppo',
  'pension_slip',
  'mutual_fund_statement',
  'share_certificate',
  'demat_statement',
]);

const NEEDS_IDENTIFIER = new Set([...NEEDS_INSTITUTION, 'electricity_bill', 'lpg_connection']);

function reject(code: RejectionCode, message: string): RejectionReason {
  return { code, message };
}

function isFutureDate(value: string, now: Date): boolean {
  const t = Date.parse(value);
  return Number.isFinite(t) && t > now.getTime();
}

/**
 * Decide whether an extracted document is good enough to enter the claim pipeline.
 * Pure function: no I/O, easy to unit test. Every failed check adds a human-readable reason
 * so the user can be told exactly what to fix or retake.
 */
export function verifyExtraction(
  data: ExtractionResult,
  now: Date = new Date(),
): VerificationResult {
  const reasons: RejectionReason[] = [];

  if (data.docType === 'unknown' || data.docType === 'other') {
    reasons.push(
      reject(
        'NOT_A_SUPPORTED_DOCUMENT',
        'This does not look like a supported financial or identity document (passbook, policy, EPF slip, death certificate, etc.).',
      ),
    );
  }

  if (data.confidence < MIN_CONFIDENCE) {
    reasons.push(
      reject(
        'LOW_CONFIDENCE_BLURRY',
        'The photo is too blurry, cut off or dark to read reliably. Please retake it in good light with all four corners visible.',
      ),
    );
  }

  if (NEEDS_INSTITUTION.has(data.docType) && !data.institution.name.trim()) {
    reasons.push(
      reject('MISSING_INSTITUTION', 'The bank / insurer / institution name is not visible.'),
    );
  }

  if (NEEDS_IDENTIFIER.has(data.docType) && !data.identifierLast4.trim()) {
    reasons.push(
      reject('MISSING_IDENTIFIER', 'The account, policy or ID number is not visible in the photo.'),
    );
  }

  if (data.docType === 'death_certificate') {
    const dc = data.deathCertificate;
    if (!dc.name.trim() || !dc.dateOfDeath.trim()) {
      reasons.push(
        reject(
          'MISSING_DEATH_CERT_FIELDS',
          'The death certificate must clearly show the name and date of death.',
        ),
      );
    } else if (isFutureDate(dc.dateOfDeath, now)) {
      reasons.push(
        reject('DATE_IN_FUTURE', 'The date of death on the certificate is in the future.'),
      );
    }
  }

  const modelNote = data.notes.trim();
  if (reasons.length > 0 && modelNote) {
    reasons.push(reject('MODEL_REVIEW_NOTE', modelNote));
  }

  return { accepted: reasons.length === 0, reasons };
}

export function verifyOutcome(outcome: ExtractOutcome, now: Date = new Date()): VerificationResult {
  if (!('data' in outcome)) {
    if (outcome.fileMissing) {
      return {
        accepted: false,
        reasons: [
          reject(
            'FILE_MISSING',
            'This file was never fully uploaded (or has expired). Please remove it and upload the photo again.',
          ),
        ],
      };
    }
    return {
      accepted: false,
      reasons: [
        reject(
          'UNREADABLE_OUTPUT',
          'We could not read this file at all. Please retake the photo or upload a clearer copy.',
        ),
      ],
    };
  }
  return verifyExtraction(outcome.data, now);
}
