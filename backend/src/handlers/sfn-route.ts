import { assetSK, casePK, getCaseAsset, listCaseAssets, putEvent, updateItem } from '../lib/db';
import { determineRoute } from '../lib/rules';

export interface ApplyRulesInput {
  caseId: string;
  assetIds?: string[];
}

export interface ApplyRulesOutput {
  caseId: string;
  assetIds: string[];
}

const TERMINAL_OR_SUBMITTED_STATUSES = new Set([
  'submitted',
  'settled',
  'overdue',
  'escalated_bank',
  'escalated_ombudsman',
  'closed',
]);

export const handler = async (event: ApplyRulesInput): Promise<ApplyRulesOutput> => {
  const targetAssets =
    event.assetIds && event.assetIds.length > 0
      ? (
          await Promise.all(event.assetIds.map((assetId) => getCaseAsset(event.caseId, assetId)))
        ).filter((a): a is NonNullable<typeof a> => Boolean(a))
      : await listCaseAssets(event.caseId);

  const routedIds: string[] = [];
  let tick = 0;

  for (const asset of targetAssets) {
    const nowIso = new Date(Date.now() + tick++).toISOString();

    if (TERMINAL_OR_SUBMITTED_STATUSES.has(asset.status)) {
      routedIds.push(asset.assetId);
      continue;
    }

    const decision = determineRoute(asset);

    await updateItem(casePK(event.caseId), assetSK(asset.assetId), {
      ...(decision.route ? { route: decision.route } : {}),
      ruleIds: decision.ruleIds,
      status: decision.status,
      updatedAt: nowIso,
    });

    await putEvent({
      PK: casePK(event.caseId),
      SK: `EVT#${nowIso}`,
      caseId: event.caseId,
      type: 'rules_applied',
      assetId: asset.assetId,
      details: {
        status: decision.status,
        ruleIds: decision.ruleIds,
        ...(decision.route ? { route: decision.route } : {}),
      },
      createdAt: nowIso,
    });

    routedIds.push(asset.assetId);
  }

  console.log(
    JSON.stringify({
      action: 'sfn_route',
      caseId: event.caseId,
      assetCount: routedIds.length,
    }),
  );

  return {
    caseId: event.caseId,
    assetIds: routedIds,
  };
};
