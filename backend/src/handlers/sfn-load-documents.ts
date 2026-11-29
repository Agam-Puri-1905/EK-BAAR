import { listCaseDocuments } from '../lib/db';

export interface LoadDocumentsInput {
  caseId: string;
}

export interface DocumentTaskInput {
  caseId: string;
  docId: string;
  s3Key: string;
}

export interface LoadDocumentsOutput {
  caseId: string;
  documents: DocumentTaskInput[];
}

export const handler = async (event: LoadDocumentsInput): Promise<LoadDocumentsOutput> => {
  const docs = await listCaseDocuments(event.caseId);
  const newDocs = docs
    .filter((doc) => doc.status === 'uploaded')
    .map((doc) => ({
      caseId: event.caseId,
      docId: doc.docId,
      s3Key: doc.s3Key,
    }));

  console.log(
    JSON.stringify({
      action: 'sfn_load_documents',
      caseId: event.caseId,
      count: newDocs.length,
    }),
  );

  return {
    caseId: event.caseId,
    documents: newDocs,
  };
};
