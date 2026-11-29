import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { assertCaseOwnership, getCallerSub, HttpError, type AuthedApiEvent } from '../lib/auth';
import { assetSK, casePK, getCaseAsset, putEvent, updateItem } from '../lib/db';
import { handleError, jsonResponse } from '../lib/http';
import { buildClaimPackPdf } from '../lib/pdf';
import { determineRoute, getRulesByIds } from '../lib/rules';

const PACK_URL_TTL_SECONDS = 600; // 10 minutes per spec

let s3Client = new S3Client({ region: process.env.AWS_REGION ?? 'ap-southeast-2' });
let presignGetUrl = (client: S3Client, command: GetObjectCommand, expiresIn: number) =>
  getSignedUrl(client, command, { expiresIn });

export function setS3Client(client: S3Client): void {
  s3Client = client;
}

export function setPresigner(
  fn: (client: S3Client, command: GetObjectCommand, expiresIn: number) => Promise<string>,
): void {
  presignGetUrl = fn;
}

const getDocumentsBucket = (): string => process.env.DOCUMENTS_BUCKET ?? '';

export const handler = async (event: AuthedApiEvent) => {
  try {
    const callerSub = getCallerSub(event);
    const method = event.requestContext.http.method.toUpperCase();
    const caseId = event.pathParameters?.caseId ?? event.pathParameters?.id;
    const assetId = event.pathParameters?.assetId;

    if (!caseId || !assetId) {
      throw new HttpError(400, 'Missing caseId or assetId');
    }

    if (method !== 'POST' && method !== 'GET') {
      throw new HttpError(405, 'Method not allowed');
    }

    const caseItem = await assertCaseOwnership(caseId, callerSub);
    const asset = await getCaseAsset(caseId, assetId);
    if (!asset) {
      throw new HttpError(404, 'Asset not found');
    }

    const decision = determineRoute(asset);
    const effectiveRoute = asset.route ?? decision.route;

    if (effectiveRoute === 'needs_legal_help' || decision.route === 'needs_legal_help') {
      throw new HttpError(
        400,
        'Claim pack is not available when legal help is required. Please consult your District Legal Services Authority.',
      );
    }

    if (!effectiveRoute) {
      throw new HttpError(
        400,
        'Please answer the route questions for this asset before generating a claim pack.',
      );
    }

    const rules = asset.ruleIds.length > 0 ? getRulesByIds(asset.ruleIds) : decision.rules;
    const documents =
      rules.length > 0
        ? Array.from(new Set(rules.flatMap((r) => r.documents)))
        : decision.documents;

    const now = new Date();
    const pdfBytes = await buildClaimPackPdf({
      caseId,
      assetId,
      generatedDate: now.toISOString().slice(0, 10),
      deceased: {
        name: caseItem.deceased?.name ?? '',
        dateOfDeath: caseItem.deceased?.dateOfDeath ?? '',
        deathCertNo: caseItem.deceased?.deathCertNo ?? '',
      },
      claimant: {
        name: caseItem.claimant?.name ?? '',
        relation: caseItem.claimant?.relation ?? '',
        address: caseItem.claimant?.address ?? '',
        payoutBankLast4: caseItem.claimant?.payoutBankLast4 ?? '',
        payoutIfsc: caseItem.claimant?.payoutIfsc ?? '',
      },
      asset: {
        kind: asset.kind,
        institution: asset.institution,
        branch: asset.branch ?? '',
        idLast4: asset.idLast4 ?? '',
        route: effectiveRoute,
        survivorPath: asset.survivorshipMandate ?? decision.survivorPath,
        estimatedValue: asset.estimatedValue,
        documents,
      },
      rules,
    });

    const bucket = getDocumentsBucket();
    if (!bucket) {
      throw new HttpError(500, 'Documents bucket is not configured');
    }

    const s3Key = `cases/${caseId}/packs/${assetId}.pdf`;
    await s3Client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: s3Key,
        Body: pdfBytes,
        ContentType: 'application/pdf',
        ContentDisposition: `attachment; filename="ek-baar-claim-pack-${assetId}.pdf"`,
      }),
    );

    const downloadUrl = await presignGetUrl(
      s3Client,
      new GetObjectCommand({
        Bucket: bucket,
        Key: s3Key,
      }),
      PACK_URL_TTL_SECONDS,
    );

    const nowIso = now.toISOString();
    if (asset.status === 'found') {
      await updateItem(casePK(caseId), assetSK(assetId), {
        status: 'pack_ready',
        updatedAt: nowIso,
      });
    }

    await putEvent({
      PK: casePK(caseId),
      SK: `EVT#${nowIso}`,
      caseId,
      type: 'pack_generated',
      assetId,
      details: { route: effectiveRoute },
      createdAt: nowIso,
    });

    console.log(JSON.stringify({ action: 'generate_claim_pack', caseId, assetId }));

    return jsonResponse(200, {
      downloadUrl,
      s3Key,
      expiresInSeconds: PACK_URL_TTL_SECONDS,
    });
  } catch (err) {
    return handleError(err);
  }
};
