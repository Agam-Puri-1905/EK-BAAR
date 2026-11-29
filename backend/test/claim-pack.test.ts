import { beforeEach, describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import type { S3Client } from '@aws-sdk/client-s3';
import type { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import {
  handler as claimPackHandler,
  setPresigner,
  setS3Client,
} from '../src/handlers/api-claim-pack';
import type { AuthedApiEvent } from '../src/lib/auth';
import { assetSK, casePK, computeExpiresAt, putAsset, putCase, setDdbClient } from '../src/lib/db';
import { buildClaimPackPdf } from '../src/lib/pdf';
import { getRulesByIds } from '../src/lib/rules';

interface StoreRow {
  PK: string;
  SK: string;
  [key: string]: unknown;
}

function createInMemoryDdb(store: Map<string, StoreRow>): DynamoDBDocumentClient {
  const keyOf = (pk: string, sk: string) => `${pk}||${sk}`;
  return {
    send: async (cmd: { constructor: { name: string }; input: Record<string, unknown> }) => {
      const name = cmd.constructor.name;
      if (name === 'PutCommand') {
        const item = cmd.input.Item as StoreRow;
        store.set(keyOf(item.PK, item.SK), structuredClone(item));
        return {};
      }
      if (name === 'GetCommand') {
        const key = cmd.input.Key as { PK: string; SK: string };
        const found = store.get(keyOf(key.PK, key.SK));
        return { Item: found ? structuredClone(found) : undefined };
      }
      if (name === 'UpdateCommand') {
        const key = cmd.input.Key as { PK: string; SK: string };
        const existing = store.get(keyOf(key.PK, key.SK));
        if (!existing) return { Attributes: undefined };
        const names = (cmd.input.ExpressionAttributeNames ?? {}) as Record<string, string>;
        const values = (cmd.input.ExpressionAttributeValues ?? {}) as Record<string, unknown>;
        const updated = structuredClone(existing);
        for (const [alias, attr] of Object.entries(names)) {
          updated[attr] = structuredClone(values[alias.replace('#attr', ':val')]);
        }
        store.set(keyOf(key.PK, key.SK), updated);
        return { Attributes: structuredClone(updated) };
      }
      throw new Error(`Unexpected command: ${name}`);
    },
  } as unknown as DynamoDBDocumentClient;
}

function makePackEvent(params: {
  method?: string;
  sub: string;
  caseId: string;
  assetId: string;
}): AuthedApiEvent {
  return {
    version: '2.0',
    routeKey: `${params.method ?? 'POST'} /cases/{caseId}/assets/{assetId}/pack`,
    rawPath: `/cases/${params.caseId}/assets/${params.assetId}/pack`,
    rawQueryString: '',
    headers: {},
    pathParameters: { caseId: params.caseId, assetId: params.assetId },
    isBase64Encoded: false,
    requestContext: {
      http: { method: params.method ?? 'POST' },
      authorizer: { jwt: { claims: { sub: params.sub }, scopes: [] } },
    },
  } as unknown as AuthedApiEvent;
}

describe('buildClaimPackPdf and POST /cases/{caseId}/assets/{assetId}/pack', () => {
  let store: Map<string, StoreRow>;
  let uploadedObjects: Array<{ Bucket: string; Key: string; Body: Uint8Array }>;

  beforeEach(() => {
    store = new Map<string, StoreRow>();
    uploadedObjects = [];
    process.env.DOCUMENTS_BUCKET = 'ek-baar-uploads';
    setDdbClient(createInMemoryDdb(store));

    setS3Client({
      send: async (cmd: {
        constructor: { name: string };
        input: { Bucket: string; Key: string; Body: Uint8Array };
      }) => {
        if (cmd.constructor.name === 'PutObjectCommand') {
          uploadedObjects.push(cmd.input);
          return {};
        }
        return {};
      },
    } as unknown as S3Client);

    setPresigner(async (_client, command, expiresIn) => {
      return `https://s3.ap-southeast-2.amazonaws.com/${command.input.Bucket}/${command.input.Key}?X-Amz-Expires=${expiresIn}`;
    });
  });

  it('builds a valid 3-page English PDF with pdf-lib and handles rupee symbols cleanly', async () => {
    const rules = getRulesByIds(['bank.simplified.documents']);
    const pdfBytes = await buildClaimPackPdf({
      caseId: 'c1',
      assetId: 'a1',
      generatedDate: '2026-11-29',
      deceased: {
        name: 'Late Ramesh Kumar Sharma',
        dateOfDeath: '2026-10-15',
        deathCertNo: 'CRS-4412',
      },
      claimant: {
        name: 'Sunita Sharma',
        relation: 'Spouse',
        address: '12 MG Road, Mumbai — 400001',
        payoutBankLast4: '9012',
        payoutIfsc: 'SBIN0001234',
      },
      asset: {
        kind: 'bank_deposit',
        institution: 'Sahyadri Specimen Bank',
        branch: 'Dadar West',
        idLast4: '4321',
        route: 'simplified_no_nominee',
        estimatedValue: 245000,
        documents: rules[0].documents,
      },
      rules,
    });

    const header = Buffer.from(pdfBytes.slice(0, 5)).toString('ascii');
    expect(header).toBe('%PDF-');

    const loaded = await PDFDocument.load(pdfBytes);
    expect(loaded.getPageCount()).toBe(3);
  });

  it('uploads PDF to S3, returns 10-minute presigned GET URL, and blocks needs_legal_help and non-owners', async () => {
    const caseId = 'case-pack-1';
    const now = new Date();
    const nowIso = now.toISOString();

    await putCase({
      PK: casePK(caseId),
      SK: 'META',
      caseId,
      ownerSub: 'user-a',
      language: 'en',
      deceased: {
        name: 'Late Ramesh Kumar Sharma',
        dateOfDeath: '2026-10-15',
        deathCertNo: 'CRS-4412',
      },
      claimant: {
        name: 'Sunita Sharma',
        relation: 'Spouse',
        address: '12 MG Road, Mumbai',
        payoutBankLast4: '9012',
        payoutIfsc: 'SAHY0000101',
      },
      consentAt: nowIso,
      status: 'active',
      createdAt: nowIso,
      updatedAt: nowIso,
      expiresAt: computeExpiresAt(now),
      GSI1PK: 'USER#user-a',
      GSI1SK: `CASE#${caseId}`,
    });

    await putAsset({
      PK: casePK(caseId),
      SK: assetSK('asset-nominee'),
      assetId: 'asset-nominee',
      caseId,
      kind: 'bank_deposit',
      institution: 'Sahyadri Specimen Bank',
      branch: 'Dadar West',
      idLast4: '4321',
      nomineeStatus: 'registered',
      route: 'nominee',
      ruleIds: ['bank.nominee.standard'],
      status: 'found',
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    await putAsset({
      PK: casePK(caseId),
      SK: assetSK('asset-will'),
      assetId: 'asset-will',
      caseId,
      kind: 'bank_deposit',
      institution: 'Sahyadri Specimen Bank',
      idLast4: '9999',
      nomineeStatus: 'registered',
      willExists: true,
      route: 'needs_legal_help',
      ruleIds: ['bank.legal_help.required'],
      status: 'found',
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    // User B blocked -> 403
    const forbidden = await claimPackHandler(
      makePackEvent({ sub: 'user-b', caseId, assetId: 'asset-nominee' }),
    );
    expect(forbidden.statusCode).toBe(403);

    // Asset with willExists -> 400 (no claim pack)
    const legalHelpRes = await claimPackHandler(
      makePackEvent({ sub: 'user-a', caseId, assetId: 'asset-will' }),
    );
    expect(legalHelpRes.statusCode).toBe(400);
    expect(uploadedObjects).toHaveLength(0);

    // Valid asset -> uploads 3-page PDF and returns 600s presigned GET URL
    const okRes = await claimPackHandler(
      makePackEvent({ sub: 'user-a', caseId, assetId: 'asset-nominee' }),
    );
    expect(okRes.statusCode).toBe(200);
    const body = JSON.parse(okRes.body!);
    expect(body.expiresInSeconds).toBe(600);
    expect(body.downloadUrl).toContain('X-Amz-Expires=600');
    expect(uploadedObjects).toHaveLength(1);
    expect(uploadedObjects[0].Key).toBe(`cases/${caseId}/packs/asset-nominee.pdf`);

    const loaded = await PDFDocument.load(uploadedObjects[0].Body);
    expect(loaded.getPageCount()).toBe(3);
  });
});
