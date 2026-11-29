import {
  assetSK,
  casePK,
  getCaseAsset,
  listCaseAssets,
  putEvent,
  updateItem,
} from '../backend/src/lib/db';
import { evaluateAssetEscalation, shiftDateBackDays } from '../backend/src/lib/escalation';

function parseArgs(argv: string[]): {
  caseId: string;
  assetId?: string;
  shiftDays: number;
} {
  const args = new Map<string, string>();
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--') && i + 1 < argv.length) {
      args.set(argv[i].slice(2), argv[i + 1]);
      i += 1;
    }
  }

  const caseId = args.get('caseId');
  const shiftDays = Number(args.get('shiftDays') ?? '16');
  if (!caseId || Number.isNaN(shiftDays) || shiftDays <= 0) {
    throw new Error(
      'Usage: npx ts-node scripts/time-travel.ts --caseId <id> [--assetId <id>] --shiftDays <N>',
    );
  }

  return {
    caseId,
    assetId: args.get('assetId'),
    shiftDays,
  };
}

export async function main(): Promise<void> {
  const { caseId, assetId, shiftDays } = parseArgs(process.argv.slice(2));
  const targets = assetId
    ? [await getCaseAsset(caseId, assetId)].filter((a): a is NonNullable<typeof a> => Boolean(a))
    : await listCaseAssets(caseId);

  const now = new Date();
  const nowIso = now.toISOString();

  for (const asset of targets) {
    if (!asset.submittedAt) continue;

    const updates: Record<string, unknown> = {
      submittedAt: shiftDateBackDays(asset.submittedAt, shiftDays),
      updatedAt: nowIso,
    };
    if (asset.dueAt) {
      updates.dueAt = shiftDateBackDays(asset.dueAt, shiftDays);
    }
    if (asset.bankComplaintAt) {
      updates.bankComplaintAt = shiftDateBackDays(asset.bankComplaintAt, shiftDays);
    }

    await updateItem(casePK(caseId), assetSK(asset.assetId), updates);
    const res = await evaluateAssetEscalation(caseId, asset.assetId, now);
    console.log(
      JSON.stringify({
        assetId: asset.assetId,
        action: res.action,
        status: res.status,
      }),
    );
  }

  await putEvent({
    PK: casePK(caseId),
    SK: `EVT#${nowIso}`,
    caseId,
    type: 'demo_time_travel',
    details: { shiftDays },
    createdAt: nowIso,
  });
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
