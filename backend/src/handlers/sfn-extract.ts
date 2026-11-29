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

  const outcome = await extractDocumentFromS3(bucket, event.s3Key);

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
