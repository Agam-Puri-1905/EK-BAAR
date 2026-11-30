import type { ExtractOutcome } from '../lib/bedrock';
import { casePK, docSK, getCaseMeta, putEvent, updateItem } from '../lib/db';
import { deepMask } from '../lib/mask';
import { verifyOutcome } from '../lib/verify';

export interface MaskAndSaveInput {
  caseId: string;
  results: Array<{
    caseId: string;
    docId: string;
    s3Key: string;
    outcome: ExtractOutcome;
  }>;
}

export interface MaskAndSaveOutput {
  caseId: string;
  docIds: string[];
}

export const handler = async (event: MaskAndSaveInput): Promise<MaskAndSaveOutput> => {
  const docIds: string[] = [];
  const results = event.results ?? [];

  for (let i = 0; i < results.length; i++) {
    const item = results[i];
    const maskedOutcome = deepMask(item.outcome);
    const nowIso = new Date(Date.now() + i).toISOString();

    if ('data' in maskedOutcome) {
      const data = maskedOutcome.data;
      const verdict = verifyOutcome(maskedOutcome);
      const finalStatus = verdict.accepted ? maskedOutcome.status : 'rejected';
      await updateItem(casePK(event.caseId), docSK(item.docId), {
        docType: data.docType,
        extracted: data as unknown as Record<string, unknown>,
        confidence: data.confidence,
        status: finalStatus,
        rejectionReasons: verdict.accepted ? [] : verdict.reasons,
        updatedAt: nowIso,
      });

      // Populate missing deceased details from a high-confidence death certificate
      if (
        data.docType === 'death_certificate' &&
        finalStatus === 'read' &&
        data.deathCertificate.name
      ) {
        const caseItem = await getCaseMeta(event.caseId);
        if (caseItem) {
          const existingDeceased = caseItem.deceased;
          const mergedDeceased = {
            name: existingDeceased?.name || data.deathCertificate.name,
            dateOfDeath: existingDeceased?.dateOfDeath || data.deathCertificate.dateOfDeath,
            deathCertNo:
              existingDeceased?.deathCertNo || data.deathCertificate.registrationNo || undefined,
          };
          await updateItem(casePK(event.caseId), 'META', {
            deceased: mergedDeceased,
            updatedAt: nowIso,
          });
        }
      }

      await putEvent({
        PK: casePK(event.caseId),
        SK: `EVT#${nowIso}`,
        caseId: event.caseId,
        type: finalStatus === 'read' ? 'doc_read' : 'doc_needs_review',
        details: {
          docId: item.docId,
          docType: data.docType,
          ...(finalStatus === 'rejected'
            ? { rejected: true, reasonCodes: verdict.reasons.map((r) => r.code) }
            : {}),
        },
        createdAt: nowIso,
      });
    } else {
      await updateItem(casePK(event.caseId), docSK(item.docId), {
        docType: 'unknown',
        extracted: {
          raw: maskedOutcome.raw,
          notes: 'Model output could not be parsed; please review or retake',
        },
        confidence: 0,
        status: 'rejected',
        rejectionReasons: verifyOutcome(maskedOutcome).reasons,
        updatedAt: nowIso,
      });

      await putEvent({
        PK: casePK(event.caseId),
        SK: `EVT#${nowIso}`,
        caseId: event.caseId,
        type: 'doc_needs_review',
        details: { docId: item.docId },
        createdAt: nowIso,
      });
    }

    docIds.push(item.docId);
  }

  console.log(
    JSON.stringify({
      action: 'sfn_mask_save',
      caseId: event.caseId,
      count: docIds.length,
    }),
  );

  return {
    caseId: event.caseId,
    docIds,
  };
};
