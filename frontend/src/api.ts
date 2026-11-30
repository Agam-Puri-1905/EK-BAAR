import { getAuthToken } from './auth';

const BASE_URL = import.meta.env.VITE_API_URL || '';

export interface CaseSummary {
  caseId: string;
  language: 'en' | 'hi';
  deceased?: {
    name: string;
    dateOfDeath: string;
    deathCertNo?: string;
  };
  claimant?: {
    name: string;
    relation: string;
    address?: string;
    payoutBankLast4?: string;
    payoutIfsc?: string;
  };
  consentAt: string;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export interface ExtractedDocumentData {
  docType?: string;
  confidence?: number;
  language?: string;
  institution?: { name?: string; branch?: string; ifsc?: string };
  holderNames?: string[];
  identifierLast4?: string;
  identifierKind?: string;
  nominee?: { printed?: 'yes' | 'no' | 'unclear'; name?: string };
  jointHolders?: 'yes' | 'no' | 'unclear';
  amounts?: Array<{ label: string; value: number; currency: string }>;
  dates?: Array<{ label: string; value: string }>;
  deathCertificate?: {
    name?: string;
    dateOfDeath?: string;
    registrationNo?: string;
  };
  notes?: string;
  raw?: string;
}

export interface DocumentRecord {
  docId: string;
  caseId: string;
  s3Key: string;
  docType: string;
  extracted?: ExtractedDocumentData;
  confidence?: number;
  status: 'uploaded' | 'read' | 'needs_review' | 'confirmed' | 'rejected';
  rejectionReasons?: Array<{ code: string; message: string }>;
  createdAt: string;
  updatedAt: string;
}

export interface AssetRecord {
  assetId: string;
  caseId: string;
  kind: string;
  institution: string;
  branch?: string;
  idLast4?: string;
  nomineeStatus: 'registered' | 'not_registered' | 'unknown';
  estimatedValue?: number;
  willExists?: boolean;
  disputeExists?: boolean;
  jointAccount?: boolean;
  survivorshipMandate?: boolean;
  route?:
    | 'nominee'
    | 'simplified_no_nominee'
    | 'legal_heir_documents'
    | 'needs_legal_help'
    | 'checklist_only';
  ruleIds: string[];
  status: string;
  submittedAt?: string;
  dueAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RuleRecord {
  id: string;
  kind: string;
  route: string;
  documents: string[];
  form?: string;
  source_url: string;
  clause: string;
  quote: string;
}

export interface RouteQuestion {
  field: 'nomineeStatus';
  promptKey: string;
  prompt: string;
  options: Array<{ label: string; value: string }>;
}

export async function apiFetch<T = unknown>(path: string, options: RequestInit = {}): Promise<T> {
  const token = await getAuthToken();
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    let errorMessage = `Request failed (${response.status})`;
    try {
      const errBody = (await response.json()) as { error?: string };
      if (errBody.error) errorMessage = errBody.error;
    } catch {
      // Keep generic HTTP error
    }
    throw new Error(errorMessage);
  }

  return response.json() as Promise<T>;
}

export async function createCase(payload: {
  language: 'en' | 'hi';
  consent: true;
  deceased: { name: string; dateOfDeath: string; deathCertNo?: string };
  claimant: { name: string; relation: string };
}): Promise<{ case: CaseSummary }> {
  return apiFetch('/cases', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function listCases(): Promise<{ cases: CaseSummary[] }> {
  return apiFetch('/cases');
}

export async function getCase(caseId: string): Promise<{
  case: CaseSummary;
  documents: DocumentRecord[];
  assets: AssetRecord[];
}> {
  return apiFetch(`/cases/${caseId}`);
}

export async function patchCase(
  caseId: string,
  payload: {
    language?: 'en' | 'hi';
    deceased?: { name?: string; dateOfDeath?: string; deathCertNo?: string };
    claimant?: {
      name?: string;
      relation?: string;
      address?: string;
      payoutBankLast4?: string;
      payoutIfsc?: string;
    };
  },
): Promise<{ case: CaseSummary }> {
  return apiFetch(`/cases/${caseId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function deleteCase(caseId: string): Promise<{ deleted: boolean }> {
  return apiFetch(`/cases/${caseId}`, { method: 'DELETE' });
}

export async function requestUploads(
  caseId: string,
  files: Array<{
    fileName: string;
    contentType: 'image/jpeg' | 'image/png';
    sizeBytes: number;
  }>,
): Promise<{
  uploads: Array<{
    docId: string;
    s3Key: string;
    uploadUrl: string;
    expiresInSeconds: number;
  }>;
}> {
  return apiFetch(`/cases/${caseId}/uploads`, {
    method: 'POST',
    body: JSON.stringify({ files }),
  });
}

export async function uploadBlobToS3(
  uploadUrl: string,
  blob: Blob,
  contentType: string,
): Promise<void> {
  const res = await fetch(uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': contentType },
    body: blob,
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    const code = body.match(/<Code>(.*?)<\/Code>/)?.[1] ?? 'Unknown';
    const msg = body.match(/<Message>(.*?)<\/Message>/)?.[1] ?? '';
    throw new Error(`Upload failed (${res.status}) ${code}: ${msg}`);
  }
}

export async function startAnalysis(
  caseId: string,
): Promise<{ executionId: string; status: 'running' }> {
  return apiFetch(`/cases/${caseId}/analyse`, { method: 'POST' });
}

export async function pollAnalysis(
  caseId: string,
  executionId: string,
): Promise<{
  executionId: string;
  status: 'running' | 'done' | 'failed';
  error?: string;
  cause?: string;
  summary?: {
    documentCount: number;
    assetCount: number;
    needsReviewCount: number;
    acceptedCount?: number;
    rejectedCount?: number;
  };
}> {
  return apiFetch(`/cases/${caseId}/analyse/${executionId}`);
}

export async function listDocuments(caseId: string): Promise<{ documents: DocumentRecord[] }> {
  return apiFetch(`/cases/${caseId}/documents`);
}

export async function patchDocument(
  caseId: string,
  docId: string,
  payload: {
    status?: 'confirmed' | 'needs_review';
    docType?: string;
    extracted?: ExtractedDocumentData;
  },
): Promise<{ document: DocumentRecord }> {
  return apiFetch(`/cases/${caseId}/documents/${docId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function listAssets(caseId: string): Promise<{ assets: AssetRecord[] }> {
  return apiFetch(`/cases/${caseId}/assets`);
}

export async function getAsset(
  caseId: string,
  assetId: string,
): Promise<{
  asset: AssetRecord;
  rules: RuleRecord[];
  question?: RouteQuestion;
}> {
  return apiFetch(`/cases/${caseId}/assets/${assetId}`);
}

export async function patchAsset(
  caseId: string,
  assetId: string,
  payload: {
    nomineeStatus?: 'registered' | 'not_registered' | 'unknown';
    willExists?: boolean;
    disputeExists?: boolean;
    jointAccount?: boolean;
    survivorshipMandate?: boolean;
    status?: string;
    submittedAt?: string;
  },
): Promise<{ asset: AssetRecord }> {
  return apiFetch(`/cases/${caseId}/assets/${assetId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function generateClaimPack(
  caseId: string,
  assetId: string,
): Promise<{
  downloadUrl: string;
  s3Key: string;
  expiresInSeconds: number;
}> {
  return apiFetch(`/cases/${caseId}/assets/${assetId}/pack`, {
    method: 'POST',
  });
}

export async function synthesizeSpeech(
  text: string,
  language: 'en' | 'hi',
): Promise<{ audioUrl: string }> {
  return apiFetch('/speech', {
    method: 'POST',
    body: JSON.stringify({ text: text.slice(0, 1500), language }),
  });
}

export async function getEscalation(
  caseId: string,
  assetId: string,
): Promise<{
  assetId: string;
  status: string;
  stage: string;
  daysElapsed: number;
  dueAt: string | null;
  letter: string | null;
  sourceUrl: string;
  clause: string;
  portalUrl: string;
  compensationRate: string;
}> {
  return apiFetch(`/cases/${caseId}/assets/${assetId}/escalation`);
}
