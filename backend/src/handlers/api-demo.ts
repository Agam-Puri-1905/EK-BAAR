import { z } from 'zod';
import { assertCaseOwnership, getCallerSub, HttpError, type AuthedApiEvent } from '../lib/auth';
import { assetSK, casePK, getCaseAsset, listCaseAssets, putEvent, updateItem } from '../lib/db';
import { evaluateAssetEscalation, shiftDateBackDays } from '../lib/escalation';
import { handleError, jsonResponse, parseBody } from '../lib/http';

const timeTravelSchema = z.object({
  caseId: z.string().min(1),
  assetId: z.string().min(1).optional(),
  shiftDays: z.number().int().min(1).max(365),
});

export const handler = async (event: AuthedApiEvent) => {
  try {
    if (process.env.DEMO_MODE !== 'true') {
      throw new HttpError(404, 'Not found');
    }

    const callerSub = getCallerSub(event);
    const method = event.requestContext.http.method.toUpperCase();
    if (method !== 'POST') {
      throw new HttpError(405, 'Method not allowed');
    }

    const body = parseBody(event, timeTravelSchema);
    await assertCaseOwnership(body.caseId, callerSub);

    const targets = body.assetId
      ? [await getCaseAsset(body.caseId, body.assetId)].filter((a): a is NonNullable<typeof a> =>
          Boolean(a),
        )
      : await listCaseAssets(body.caseId);

    if (targets.length === 0) {
      throw new HttpError(404, 'No matching assets found');
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const results: Array<{
      assetId: string;
      action: string;
      status: string;
    }> = [];

    for (const asset of targets) {
      if (!asset.submittedAt) continue;

      const updates: Record<string, unknown> = {
        submittedAt: shiftDateBackDays(asset.submittedAt, body.shiftDays),
        updatedAt: nowIso,
      };
      if (asset.dueAt) {
        updates.dueAt = shiftDateBackDays(asset.dueAt, body.shiftDays);
      }
      if (asset.bankComplaintAt) {
        updates.bankComplaintAt = shiftDateBackDays(asset.bankComplaintAt, body.shiftDays);
      }

      await updateItem(casePK(body.caseId), assetSK(asset.assetId), updates);
      const evalResult = await evaluateAssetEscalation(body.caseId, asset.assetId, now);

      results.push({
        assetId: asset.assetId,
        action: evalResult.action,
        status: evalResult.status,
      });
    }

    await putEvent({
      PK: casePK(body.caseId),
      SK: `EVT#${nowIso}`,
      caseId: body.caseId,
      type: 'demo_time_travel',
      details: { shiftDays: body.shiftDays, count: results.length },
      createdAt: nowIso,
    });

    console.log(
      JSON.stringify({
        action: 'demo_time_travel',
        caseId: body.caseId,
        shiftDays: body.shiftDays,
      }),
    );

    return jsonResponse(200, {
      shifted: true,
      shiftDays: body.shiftDays,
      results,
    });
  } catch (err) {
    return handleError(err);
  }
};
