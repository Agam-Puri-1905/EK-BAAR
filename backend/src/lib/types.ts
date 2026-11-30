export type Language = 'en' | 'hi';

export type CaseStatus = 'active' | 'completed' | 'deleted';

export type DocumentStatus = 'uploaded' | 'read' | 'needs_review' | 'confirmed' | 'rejected';

export type AssetKind =
  | 'bank_deposit'
  | 'fixed_deposit'
  | 'locker'
  | 'epf'
  | 'life_insurance'
  | 'pension'
  | 'mutual_fund'
  | 'shares'
  | 'lpg'
  | 'electricity'
  | 'ration_card'
  | 'vehicle'
  | 'other';

export type ClaimRoute =
  | 'nominee'
  | 'simplified_no_nominee'
  | 'legal_heir_documents'
  | 'needs_legal_help'
  | 'checklist_only';

export type AssetStatus =
  | 'found'
  | 'details_needed'
  | 'pack_ready'
  | 'submitted'
  | 'settled'
  | 'overdue'
  | 'escalated_bank'
  | 'escalated_ombudsman'
  | 'closed';

export type NomineeStatus = 'registered' | 'not_registered' | 'unknown';

export interface DeceasedDetails {
  name: string;
  dateOfDeath: string;
  deathCertNo?: string;
}

export interface ClaimantDetails {
  name: string;
  relation: string;
  address?: string;
  payoutBankLast4?: string;
  payoutIfsc?: string;
}

export interface CaseItem {
  PK: `CASE#${string}`;
  SK: 'META';
  caseId: string;
  ownerSub: string;
  language: Language;
  deceased?: DeceasedDetails;
  claimant?: ClaimantDetails;
  consentAt: string;
  status: CaseStatus;
  createdAt: string;
  updatedAt: string;
  expiresAt: number;
  GSI1PK: `USER#${string}`;
  GSI1SK: `CASE#${string}`;
}

export interface DocumentItem {
  PK: `CASE#${string}`;
  SK: `DOC#${string}`;
  docId: string;
  caseId: string;
  s3Key: string;
  docType: string;
  extracted?: Record<string, unknown>;
  confidence?: number;
  /** Set when status is 'rejected': why the document failed verification. */
  rejectionReasons?: Array<{ code: string; message: string }>;
  status: DocumentStatus;
  createdAt: string;
  updatedAt: string;
}

export interface AssetItem {
  PK: `CASE#${string}`;
  SK: `ASSET#${string}`;
  assetId: string;
  caseId: string;
  kind: AssetKind;
  institution: string;
  branch?: string;
  idLast4?: string;
  nomineeStatus: NomineeStatus;
  estimatedValue?: number;
  willExists?: boolean;
  disputeExists?: boolean;
  jointAccount?: boolean;
  survivorshipMandate?: boolean;
  route?: ClaimRoute;
  ruleIds: string[];
  status: AssetStatus;
  submittedAt?: string;
  dueAt?: string;
  bankComplaintAt?: string;
  ombudsmanDraftAt?: string;
  escalationStage?: string;
  createdAt: string;
  updatedAt: string;
}

export interface EventItem {
  PK: `CASE#${string}`;
  SK: `EVT#${string}`;
  caseId: string;
  type: string;
  assetId?: string;
  details: Record<string, unknown>;
  createdAt: string;
}
