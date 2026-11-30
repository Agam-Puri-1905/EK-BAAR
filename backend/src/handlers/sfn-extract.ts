import { extractDocumentFromS3, type ExtractOutcome } from '../lib/bedrock';

export interface ExtractDocumentInput {
  caseId: string;
  docId: string;
  s3Key: string;
}

export interface ExtractDocumentOutput {
  caseId: string;
  docId: string;
  s3Key: string;
  outcome: ExtractOutcome;
}

const getDocumentsBucket = (): string => process.env.DOCUMENTS_BUCKET ?? '';

export const handler = async (event: ExtractDocumentInput): Promise<ExtractDocumentOutput> => {
  const bucket = getDocumentsBucket();
  if (!bucket) {
    throw new Error('DOCUMENTS_BUCKET is not configured');
  }

  let outcome: ExtractOutcome;
  try {
    outcome = await extractDocumentFromS3(bucket, event.s3Key);
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'NoSuchKey' || name === 'NotFound') {
      // The upload never completed (or the 24h lifecycle deleted it). Don't fail the whole
      // pipeline for every other document; flag just this one so the user can re-upload it.
      outcome = { status: 'needs_review', raw: '', fileMissing: true };
    } else {
      throw err;
    }
  }

  console.log(
    JSON.stringify({
      action: 'sfn_extract',
      caseId: event.caseId,
      docId: event.docId,
      status: outcome.status,
    }),
  );

  return {
    caseId: event.caseId,
    docId: event.docId,
    s3Key: event.s3Key,
    outcome,
  };
};
