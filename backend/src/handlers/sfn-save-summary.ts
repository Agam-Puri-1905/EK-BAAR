import { casePK, computeExpiresAt, getCaseBundle, putEvent, updateItem } from '../lib/db';

export interface SaveCaseSummaryInput {
  caseId: string;
  assetIds?: string[];
}

export interface SaveCaseSummaryOutput {
  caseId: string;
  status: 'done';
  documentCount: number;
  assetCount: number;
  needsReviewCount: number;
  acceptedCount: number;
  rejectedCount: number;
  rejected: Array<{ docId: string; docType: string; reasons: string[] }>;
}

export const handler = async (event: SaveCaseSummaryInput): Promise<SaveCaseSummaryOutput> => {
  const bundle = await getCaseBundle(event.caseId);
  const now = new Date();
  const nowIso = now.toISOString();

  const documentCount = bundle.documents.length;
  const assetCount = bundle.assets.length;
  const needsReviewCount = bundle.documents.filter((doc) => doc.status === 'needs_review').length;
  const rejectedDocs = bundle.documents.filter((doc) => doc.status === 'rejected');
  const rejectedCount = rejectedDocs.length;
  const acceptedCount = documentCount - rejectedCount;
  const rejected = rejectedDocs.map((doc) => ({
    docId: doc.docId,
    docType: doc.docType,
    reasons: (doc.rejectionReasons ?? []).map((r) => r.message),
  }));

  if (bundle.caseItem) {
    await updateItem(casePK(event.caseId), 'META', {
      updatedAt: nowIso,
      expiresAt: computeExpiresAt(now),
    });
  }

  await putEvent({
    PK: casePK(event.caseId),
    SK: `EVT#${nowIso}`,
    caseId: event.caseId,
    type: 'analysis_completed',
    details: { documentCount, assetCount, needsReviewCount, acceptedCount, rejectedCount },
    createdAt: nowIso,
  });

  console.log(
    JSON.stringify({
      action: 'sfn_save_summary',
      caseId: event.caseId,
      documentCount,
      assetCount,
      needsReviewCount,
    }),
  );

  return {
    caseId: event.caseId,
    status: 'done',
    documentCount,
    assetCount,
    needsReviewCount,
    acceptedCount,
    rejectedCount,
    rejected,
  };
};
