import { assertCaseOwnership, getCallerSub, HttpError, type AuthedApiEvent } from '../lib/auth';
import { casePK, getCaseAsset, queryByPK } from '../lib/db';
import { computeDaysElapsed, getEscalationConfig } from '../lib/escalation';
import { handleError, jsonResponse } from '../lib/http';
import type { EventItem } from '../lib/types';
import { generateComplaintLetter } from '../templates/complaint-letter';

export const handler = async (event: AuthedApiEvent) => {
  try {
    const callerSub = getCallerSub(event);
    const method = event.requestContext.http.method.toUpperCase();
    const caseId = event.pathParameters?.caseId ?? event.pathParameters?.id;
    const assetId = event.pathParameters?.assetId;

    if (method !== 'GET') {
      throw new HttpError(405, 'Method not allowed');
    }

    if (!caseId || !assetId) {
      throw new HttpError(400, 'Missing caseId or assetId');
    }

    const caseItem = await assertCaseOwnership(caseId, callerSub);
    const asset = await getCaseAsset(caseId, assetId);
    if (!asset) {
      throw new HttpError(404, 'Asset not found');
    }

    const config = getEscalationConfig();
    const events = await queryByPK<EventItem>(casePK(caseId), 'EVT#');
    const assetComplaintEvents = events
      .filter(
        (evt) =>
          evt.assetId === assetId &&
          (evt.type === 'complaint_generated' || evt.type === 'ombudsman_complaint_generated'),
      )
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    const latestEvent = assetComplaintEvents.at(-1);
    const daysElapsed = asset.submittedAt ? computeDaysElapsed(asset.submittedAt) : 0;

    let stage: 'none' | 'bank_complaint' | 'ombudsman_complaint' = 'none';
    let letter: string | null = null;

    if (latestEvent) {
      stage =
        latestEvent.type === 'ombudsman_complaint_generated'
          ? 'ombudsman_complaint'
          : 'bank_complaint';
      letter = typeof latestEvent.details?.letter === 'string' ? latestEvent.details.letter : null;
    }

    // Generate on-demand draft if asset is already overdue/escalated without a stored event
    if (
      !letter &&
      asset.submittedAt &&
      (asset.status === 'overdue' ||
        asset.status === 'escalated_bank' ||
        asset.status === 'escalated_ombudsman')
    ) {
      stage =
        asset.status === 'escalated_bank' || asset.status === 'escalated_ombudsman'
          ? 'ombudsman_complaint'
          : 'bank_complaint';
      letter = generateComplaintLetter({
        caseId,
        assetId,
        deceased: {
          name: caseItem.deceased?.name ?? '',
          dateOfDeath: caseItem.deceased?.dateOfDeath ?? '',
        },
        claimant: {
          name: caseItem.claimant?.name ?? '',
          relation: caseItem.claimant?.relation ?? '',
          address: caseItem.claimant?.address ?? '',
        },
        asset: {
          institution: asset.institution,
          branch: asset.branch ?? '',
          idLast4: asset.idLast4 ?? '',
          submittedAt: asset.submittedAt,
          daysElapsed,
          bankComplaintDate: asset.bankComplaintAt,
        },
        type: stage,
        portalUrl: config.portalUrl,
      });
    }

    console.log(
      JSON.stringify({
        action: 'get_escalation',
        caseId,
        assetId,
        stage,
      }),
    );

    return jsonResponse(200, {
      assetId,
      status: asset.status,
      stage,
      daysElapsed,
      dueAt: asset.dueAt ?? null,
      letter,
      sourceUrl:
        stage === 'ombudsman_complaint' ? config.ombudsmanSourceUrl : config.directionsSourceUrl,
      clause: stage === 'ombudsman_complaint' ? config.ombudsmanClause : config.directionsClause,
      portalUrl: config.portalUrl,
      compensationRate: config.compensationRate,
    });
  } catch (err) {
    return handleError(err);
  }
};
