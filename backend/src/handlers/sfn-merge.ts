import { ulid } from 'ulid';
import type { ExtractionResult } from '../lib/bedrock';
import {
  assetSK,
  casePK,
  listCaseAssets,
  listCaseDocuments,
  putAsset,
  putEvent,
  updateItem,
} from '../lib/db';
import type { AssetItem, AssetKind, NomineeStatus } from '../lib/types';

export interface MergeIntoAssetsInput {
  caseId: string;
  docIds?: string[];
}

export interface MergeIntoAssetsOutput {
  caseId: string;
  assetIds: string[];
}

const NON_ASSET_DOC_TYPES = new Set(['death_certificate', 'pan_card', 'aadhaar_card', 'unknown']);

const DOC_TYPE_TO_ASSET_KIND: Record<string, AssetKind> = {
  bank_passbook: 'bank_deposit',
  bank_statement: 'bank_deposit',
  fd_receipt: 'fixed_deposit',
  rd_receipt: 'fixed_deposit',
  locker_agreement: 'locker',
  epf_slip: 'epf',
  lic_bond: 'life_insurance',
  lic_premium_receipt: 'life_insurance',
  ppo: 'pension',
  pension_slip: 'pension',
  mutual_fund_statement: 'mutual_fund',
  share_certificate: 'shares',
  demat_statement: 'shares',
  lpg_connection: 'lpg',
  electricity_bill: 'electricity',
  ration_card: 'ration_card',
  vehicle_rc: 'vehicle',
  other: 'other',
};

const SURVIVORSHIP_RE =
  /\b(either\s+or\s+survivor|anyone\s+or\s+survivor|former\s+or\s+survivor|latter\s+or\s+survivor)\b/i;

function normalizeKeyPart(val: string | undefined): string {
  return (val ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function mapNomineeStatus(printed: 'yes' | 'no' | 'unclear' | undefined): NomineeStatus {
  if (printed === 'yes') return 'registered';
  if (printed === 'no') return 'not_registered';
  return 'unknown';
}

export const handler = async (event: MergeIntoAssetsInput): Promise<MergeIntoAssetsOutput> => {
  const [docs, existingAssets] = await Promise.all([
    listCaseDocuments(event.caseId),
    listCaseAssets(event.caseId),
  ]);

  const mergeableDocs = docs.filter(
    (doc) =>
      (doc.status === 'read' || doc.status === 'confirmed') &&
      !NON_ASSET_DOC_TYPES.has(doc.docType),
  );

  // Index existing assets by normalized institution + idLast4
  const assetByGroupKey = new Map<string, AssetItem>();
  for (const asset of existingAssets) {
    const instKey = normalizeKeyPart(asset.institution);
    const idKey = normalizeKeyPart(asset.idLast4);
    if (instKey || idKey) {
      assetByGroupKey.set(`${instKey}::${idKey}`, asset);
    }
  }

  const touchedAssetIds = new Set<string>();
  let tick = 0;

  for (const doc of mergeableDocs) {
    const extracted = doc.extracted as Partial<ExtractionResult> | undefined;
    if (!extracted) continue;

    const institutionName = (extracted.institution?.name ?? '').trim() || 'Unknown institution';
    const idLast4 = (extracted.identifierLast4 ?? '').trim();
    const kind: AssetKind = DOC_TYPE_TO_ASSET_KIND[doc.docType] ?? 'other';

    const instKey = normalizeKeyPart(institutionName);
    const idKey = normalizeKeyPart(idLast4);
    const groupKey = idKey ? `${instKey}::${idKey}` : `${instKey}::doc:${doc.docId}`;

    const nomineeStatus = mapNomineeStatus(extracted.nominee?.printed);
    const jointAccount =
      extracted.jointHolders === 'yes' ? true : extracted.jointHolders === 'no' ? false : undefined;
    const survivorshipMandate = SURVIVORSHIP_RE.test(extracted.notes ?? '') ? true : undefined;
    const primaryAmount = extracted.amounts?.find(
      (a) => typeof a.value === 'number' && a.value > 0,
    );

    const nowIso = new Date(Date.now() + tick++).toISOString();
    const existing = assetByGroupKey.get(groupKey);

    if (existing) {
      const updates: Record<string, unknown> = {
        updatedAt: nowIso,
      };
      if (!existing.branch && extracted.institution?.branch) {
        updates.branch = extracted.institution.branch;
      }
      if (existing.nomineeStatus === 'unknown' && nomineeStatus !== 'unknown') {
        updates.nomineeStatus = nomineeStatus;
      }
      if (existing.jointAccount === undefined && jointAccount !== undefined) {
        updates.jointAccount = jointAccount;
      }
      if (existing.survivorshipMandate === undefined && survivorshipMandate) {
        updates.survivorshipMandate = true;
      }
      if (existing.estimatedValue === undefined && primaryAmount) {
        updates.estimatedValue = primaryAmount.value;
      }

      const updated = await updateItem<AssetItem>(
        casePK(event.caseId),
        assetSK(existing.assetId),
        updates,
      );
      if (updated) {
        assetByGroupKey.set(groupKey, updated);
      }
      touchedAssetIds.add(existing.assetId);
    } else {
      const assetId = ulid();
      const newAsset: AssetItem = {
        PK: casePK(event.caseId),
        SK: assetSK(assetId),
        assetId,
        caseId: event.caseId,
        kind,
        institution: institutionName,
        ...(extracted.institution?.branch ? { branch: extracted.institution.branch } : {}),
        ...(idLast4 ? { idLast4 } : {}),
        nomineeStatus,
        ...(primaryAmount ? { estimatedValue: primaryAmount.value } : {}),
        ...(jointAccount !== undefined ? { jointAccount } : {}),
        ...(survivorshipMandate ? { survivorshipMandate } : {}),
        ruleIds: [],
        status: 'found',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      await putAsset(newAsset);
      await putEvent({
        PK: casePK(event.caseId),
        SK: `EVT#${nowIso}`,
        caseId: event.caseId,
        type: 'asset_discovered',
        assetId,
        details: { kind },
        createdAt: nowIso,
      });

      assetByGroupKey.set(groupKey, newAsset);
      touchedAssetIds.add(assetId);
    }
  }

  const assetIds = Array.from(touchedAssetIds);
  console.log(
    JSON.stringify({
      action: 'sfn_merge',
      caseId: event.caseId,
      assetCount: assetIds.length,
    }),
  );

  return {
    caseId: event.caseId,
    assetIds,
  };
};
