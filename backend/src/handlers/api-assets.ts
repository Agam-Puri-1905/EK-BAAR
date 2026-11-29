import { z } from 'zod';
import { assertCaseOwnership, getCallerSub, HttpError, type AuthedApiEvent } from '../lib/auth';
import { assetSK, casePK, getCaseAsset, listCaseAssets, putEvent, updateItem } from '../lib/db';
import { handleError, jsonResponse, parseBody } from '../lib/http';
import { computeDueAt, scheduleOverdueCheck } from '../lib/escalation';
import { determineRoute, getRulesByIds } from '../lib/rules';
import type { AssetItem } from '../lib/types';

const patchAssetSchema = z
  .object({
    nomineeStatus: z.enum(['registered', 'not_registered', 'unknown']).optional(),
    willExists: z.boolean().optional(),
    disputeExists: z.boolean().optional(),
    jointAccount: z.boolean().optional(),
    survivorshipMandate: z.boolean().optional(),
    estimatedValue: z.number().nonnegative().optional(),
    status: z
      .enum([
        'found',
        'details_needed',
        'pack_ready',
        'submitted',
        'settled',
        'overdue',
        'escalated_bank',
        'escalated_ombudsman',
        'closed',
      ])
      .optional(),
    submittedAt: z.string().datetime().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });

export const handler = async (event: AuthedApiEvent) => {
  try {
    const callerSub = getCallerSub(event);
    const method = event.requestContext.http.method.toUpperCase();
    const caseId = event.pathParameters?.caseId ?? event.pathParameters?.id;
    const assetId = event.pathParameters?.assetId;

    if (!caseId) {
      throw new HttpError(400, 'Missing caseId');
    }

    await assertCaseOwnership(caseId, callerSub);

    if (method === 'GET' && !assetId) {
      const assets = await listCaseAssets(caseId);
      console.log(JSON.stringify({ action: 'list_assets', caseId, count: assets.length }));
      return jsonResponse(200, { assets });
    }

    if (!assetId) {
      throw new HttpError(404, 'Route not found');
    }

    const existingAsset = await getCaseAsset(caseId, assetId);
    if (!existingAsset) {
      throw new HttpError(404, 'Asset not found');
    }

    if (method === 'GET') {
      const rules =
        existingAsset.ruleIds.length > 0
          ? getRulesByIds(existingAsset.ruleIds)
          : determineRoute(existingAsset).rules;
      const decision = determineRoute(existingAsset);
      console.log(JSON.stringify({ action: 'get_asset', caseId, assetId }));
      return jsonResponse(200, {
        asset: existingAsset,
        rules,
        ...(decision.question ? { question: decision.question } : {}),
      });
    }

    if (method === 'PATCH') {
      const body = parseBody(event, patchAssetSchema);
      const nowIso = new Date().toISOString();

      const mergedAsset: AssetItem = {
        ...existingAsset,
        ...body,
      };

      const updates: Record<string, unknown> = {
        ...body,
        updatedAt: nowIso,
      };

      const hasRouteAnswer =
        body.nomineeStatus !== undefined ||
        body.willExists !== undefined ||
        body.disputeExists !== undefined ||
        body.jointAccount !== undefined ||
        body.survivorshipMandate !== undefined ||
        body.estimatedValue !== undefined;

      const isSubmittedTransition = body.submittedAt !== undefined || body.status === 'submitted';

      if (hasRouteAnswer && !isSubmittedTransition) {
        const decision = determineRoute(mergedAsset);
        updates.ruleIds = decision.ruleIds;
        if (decision.route) {
          updates.route = decision.route;
        }
        if (!body.status) {
          updates.status = decision.status;
        }
      }

      if (isSubmittedTransition) {
        const submittedAt = body.submittedAt ?? existingAsset.submittedAt ?? nowIso;
        updates.submittedAt = submittedAt;
        updates.dueAt = computeDueAt(submittedAt);
        if (!body.status) {
          updates.status = 'submitted';
        }
      }

      const updated = await updateItem<AssetItem>(casePK(caseId), assetSK(assetId), updates);

      if (isSubmittedTransition && typeof updates.submittedAt === 'string') {
        await scheduleOverdueCheck(caseId, assetId, updates.submittedAt);
      }

      await putEvent({
        PK: casePK(caseId),
        SK: `EVT#${nowIso}`,
        caseId,
        type: 'asset_updated',
        assetId,
        details: { status: updates.status ?? existingAsset.status },
        createdAt: nowIso,
      });

      console.log(JSON.stringify({ action: 'update_asset', caseId, assetId }));
      return jsonResponse(200, { asset: updated });
    }

    throw new HttpError(405, 'Method not allowed');
  } catch (err) {
    return handleError(err);
  }
};
