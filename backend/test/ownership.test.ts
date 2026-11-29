import { beforeEach, describe, expect, it } from 'vitest';
import type { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import type { S3Client } from '@aws-sdk/client-s3';
import { handler as casesHandler, setS3Client as setCasesS3 } from '../src/handlers/api-cases';
import {
  handler as docsHandler,
  setPresigner,
  setS3Client as setDocsS3,
} from '../src/handlers/api-documents';
import { handler as assetsHandler } from '../src/handlers/api-assets';
import { handler as healthHandler } from '../src/handlers/api-health';
import type { AuthedApiEvent } from '../src/lib/auth';
import { casePK, assetSK, putAsset, setDdbClient } from '../src/lib/db';

interface StoreRow {
  PK: string;
  SK: string;
  GSI1PK?: string;
  GSI1SK?: string;
  [key: string]: unknown;
}

function createInMemoryDdb(store: Map<string, StoreRow>): DynamoDBDocumentClient {
  const keyOf = (pk: string, sk: string) => `${pk}||${sk}`;

  const mock = {
    send: async (command: { constructor: { name: string }; input: Record<string, unknown> }) => {
      const cmdName = command.constructor.name;

      if (cmdName === 'PutCommand') {
        const item = command.input.Item as StoreRow;
        store.set(keyOf(item.PK, item.SK), structuredClone(item));
        return {};
      }

      if (cmdName === 'GetCommand') {
        const key = command.input.Key as { PK: string; SK: string };
        const found = store.get(keyOf(key.PK, key.SK));
        return { Item: found ? structuredClone(found) : undefined };
      }

      if (cmdName === 'QueryCommand') {
        const indexName = command.input.IndexName as string | undefined;
        const vals = (command.input.ExpressionAttributeValues ?? {}) as Record<string, string>;
        const pkVal = vals[':pk'];
        const prefixVal = vals[':prefix'];

        const items: StoreRow[] = [];
        for (const row of store.values()) {
          if (indexName === 'GSI1') {
            if (row.GSI1PK === pkVal) items.push(structuredClone(row));
          } else if (row.PK === pkVal) {
            if (!prefixVal || row.SK.startsWith(prefixVal)) {
              items.push(structuredClone(row));
            }
          }
        }
        return { Items: items };
      }

      if (cmdName === 'UpdateCommand') {
        const key = command.input.Key as { PK: string; SK: string };
        const existing = store.get(keyOf(key.PK, key.SK));
        if (!existing) return { Attributes: undefined };

        const names = (command.input.ExpressionAttributeNames ?? {}) as Record<string, string>;
        const values = (command.input.ExpressionAttributeValues ?? {}) as Record<string, unknown>;
        const updated = structuredClone(existing);
        for (const [alias, attrName] of Object.entries(names)) {
          const valKey = alias.replace('#attr', ':val');
          updated[attrName] = structuredClone(values[valKey]);
        }
        store.set(keyOf(key.PK, key.SK), updated);
        return { Attributes: structuredClone(updated) };
      }

      if (cmdName === 'DeleteCommand') {
        const key = command.input.Key as { PK: string; SK: string };
        store.delete(keyOf(key.PK, key.SK));
        return {};
      }

      if (cmdName === 'BatchWriteCommand') {
        const reqItems = command.input.RequestItems as Record<
          string,
          Array<{ DeleteRequest: { Key: { PK: string; SK: string } } }>
        >;
        for (const tableReqs of Object.values(reqItems)) {
          for (const req of tableReqs) {
            const { PK, SK } = req.DeleteRequest.Key;
            store.delete(keyOf(PK, SK));
          }
        }
        return {};
      }

      throw new Error(`Unexpected DynamoDB command: ${cmdName}`);
    },
  };

  return mock as unknown as DynamoDBDocumentClient;
}

function makeEvent(params: {
  method: string;
  path?: string;
  sub?: string;
  pathParameters?: Record<string, string>;
  body?: unknown;
}): AuthedApiEvent {
  return {
    version: '2.0',
    routeKey: `${params.method} ${params.path ?? '/'}`,
    rawPath: params.path ?? '/',
    rawQueryString: '',
    headers: { 'content-type': 'application/json' },
    pathParameters: params.pathParameters,
    isBase64Encoded: false,
    body: params.body !== undefined ? JSON.stringify(params.body) : undefined,
    requestContext: {
      accountId: '123456789012',
      apiId: 'test-api',
      domainName: 'test.execute-api.ap-southeast-2.amazonaws.com',
      domainPrefix: 'test',
      http: {
        method: params.method,
        path: params.path ?? '/',
        protocol: 'HTTP/1.1',
        sourceIp: '127.0.0.1',
        userAgent: 'vitest',
      },
      requestId: 'req-1',
      routeKey: `${params.method} ${params.path ?? '/'}`,
      stage: '$default',
      time: '2026-11-29T12:00:00Z',
      timeEpoch: 1795953600000,
      authorizer: {
        jwt: {
          claims: params.sub ? { sub: params.sub } : {},
          scopes: [],
        },
      },
    },
  } as unknown as AuthedApiEvent;
}

describe('API ownership, auth, and validation', () => {
  let store: Map<string, StoreRow>;
  let deletedS3Keys: string[];

  beforeEach(() => {
    process.env.DOCUMENTS_BUCKET = 'ek-baar-test-uploads';
    store = new Map<string, StoreRow>();
    deletedS3Keys = [];

    setDdbClient(createInMemoryDdb(store));

    const mockS3 = {
      send: async (cmd: { constructor: { name: string }; input: Record<string, unknown> }) => {
        if (cmd.constructor.name === 'ListObjectsV2Command') {
          return { Contents: [] };
        }
        if (cmd.constructor.name === 'DeleteObjectsCommand') {
          const del = cmd.input.Delete as { Objects: Array<{ Key: string }> };
          for (const obj of del.Objects) {
            deletedS3Keys.push(obj.Key);
          }
          return {};
        }
        return {};
      },
    } as unknown as S3Client;

    setCasesS3(mockS3);
    setDocsS3(mockS3);
    setPresigner(async (_client, command, expiresIn) => {
      return `https://s3.ap-southeast-2.amazonaws.com/${command.input.Bucket}/${command.input.Key}?expires=${expiresIn}`;
    });
  });

  it('returns 200 on GET /health without auth', async () => {
    const res = (await healthHandler({} as never, {} as never, () => {})) as {
      statusCode: number;
      body: string;
    };
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body)).toMatchObject({ status: 'ok', service: 'ek-baar' });
  });

  it('rejects requests missing Cognito JWT sub with 401', async () => {
    const res = await casesHandler(makeEvent({ method: 'GET', path: '/cases' }));
    expect(res.statusCode).toBe(401);
  });

  it('blocks User B from reading, updating, uploading to, or deleting User A case (403)', async () => {
    // User A creates a case
    const createRes = await casesHandler(
      makeEvent({
        method: 'POST',
        path: '/cases',
        sub: 'user-a',
        body: { language: 'en', consent: true },
      }),
    );
    expect(createRes.statusCode).toBe(201);
    const { case: createdCase } = JSON.parse(createRes.body!);
    const caseId = createdCase.caseId as string;

    // User A uploads a document
    const uploadRes = await docsHandler(
      makeEvent({
        method: 'POST',
        path: `/cases/${caseId}/uploads`,
        sub: 'user-a',
        pathParameters: { caseId },
        body: {
          files: [
            {
              fileName: 'passbook.jpg',
              contentType: 'image/jpeg',
              sizeBytes: 120000,
            },
          ],
        },
      }),
    );
    expect(uploadRes.statusCode).toBe(201);
    const { uploads } = JSON.parse(uploadRes.body!);
    const docId = uploads[0].docId as string;

    // Seed an asset on User A's case
    const assetId = 'asset-1';
    await putAsset({
      PK: casePK(caseId),
      SK: assetSK(assetId),
      assetId,
      caseId,
      kind: 'bank_deposit',
      institution: 'Sahyadri Specimen Bank',
      idLast4: '4321',
      nomineeStatus: 'registered',
      ruleIds: [],
      status: 'found',
      createdAt: '2026-11-29T12:00:00.000Z',
      updatedAt: '2026-11-29T12:00:00.000Z',
    });

    // User B lists own cases -> empty
    const listB = await casesHandler(makeEvent({ method: 'GET', path: '/cases', sub: 'user-b' }));
    expect(listB.statusCode).toBe(200);
    expect(JSON.parse(listB.body!).cases).toEqual([]);

    // User B tries every case-scoped route -> all 403
    const attempts = [
      casesHandler(
        makeEvent({
          method: 'GET',
          path: `/cases/${caseId}`,
          sub: 'user-b',
          pathParameters: { caseId },
        }),
      ),
      casesHandler(
        makeEvent({
          method: 'PATCH',
          path: `/cases/${caseId}`,
          sub: 'user-b',
          pathParameters: { caseId },
          body: { language: 'hi' },
        }),
      ),
      casesHandler(
        makeEvent({
          method: 'DELETE',
          path: `/cases/${caseId}`,
          sub: 'user-b',
          pathParameters: { caseId },
        }),
      ),
      docsHandler(
        makeEvent({
          method: 'POST',
          path: `/cases/${caseId}/uploads`,
          sub: 'user-b',
          pathParameters: { caseId },
          body: {
            files: [{ fileName: 'a.jpg', contentType: 'image/jpeg', sizeBytes: 1000 }],
          },
        }),
      ),
      docsHandler(
        makeEvent({
          method: 'GET',
          path: `/cases/${caseId}/documents`,
          sub: 'user-b',
          pathParameters: { caseId },
        }),
      ),
      docsHandler(
        makeEvent({
          method: 'PATCH',
          path: `/cases/${caseId}/documents/${docId}`,
          sub: 'user-b',
          pathParameters: { caseId, docId },
          body: { status: 'confirmed' },
        }),
      ),
      assetsHandler(
        makeEvent({
          method: 'GET',
          path: `/cases/${caseId}/assets`,
          sub: 'user-b',
          pathParameters: { caseId },
        }),
      ),
      assetsHandler(
        makeEvent({
          method: 'GET',
          path: `/cases/${caseId}/assets/${assetId}`,
          sub: 'user-b',
          pathParameters: { caseId, assetId },
        }),
      ),
      assetsHandler(
        makeEvent({
          method: 'PATCH',
          path: `/cases/${caseId}/assets/${assetId}`,
          sub: 'user-b',
          pathParameters: { caseId, assetId },
          body: { willExists: false },
        }),
      ),
    ];

    const responses = await Promise.all(attempts);
    for (const res of responses) {
      expect(res.statusCode).toBe(403);
    }

    // Verify User A's case is untouched
    const getA = await casesHandler(
      makeEvent({
        method: 'GET',
        path: `/cases/${caseId}`,
        sub: 'user-a',
        pathParameters: { caseId },
      }),
    );
    expect(getA.statusCode).toBe(200);
    expect(JSON.parse(getA.body!).documents).toHaveLength(1);
    expect(JSON.parse(getA.body!).assets).toHaveLength(1);
  });

  it('validates bodies with zod, masks 6+ digit runs, computes 15-day dueAt, and cascades DELETE', async () => {
    // Rejects missing consent
    const badConsent = await casesHandler(
      makeEvent({
        method: 'POST',
        path: '/cases',
        sub: 'user-a',
        body: { language: 'en', consent: false },
      }),
    );
    expect(badConsent.statusCode).toBe(400);

    // Create valid case
    const createRes = await casesHandler(
      makeEvent({
        method: 'POST',
        path: '/cases',
        sub: 'user-a',
        body: { language: 'hi', consent: true },
      }),
    );
    const caseId = JSON.parse(createRes.body!).case.caseId as string;

    // Enter-once PATCH with accidental long digit run in address -> masked
    const patchRes = await casesHandler(
      makeEvent({
        method: 'PATCH',
        path: `/cases/${caseId}`,
        sub: 'user-a',
        pathParameters: { caseId },
        body: {
          deceased: {
            name: 'Late Ramesh Kumar Sharma',
            dateOfDeath: '2026-10-15',
            deathCertNo: 'REG-9876543210',
          },
          claimant: {
            name: 'Sunita Sharma',
            relation: 'Spouse',
            address: '12 MG Road PIN 400001 Acct 123456789012',
            payoutBankLast4: '9012',
            payoutIfsc: 'SBIN0001234',
          },
        },
      }),
    );
    expect(patchRes.statusCode).toBe(200);
    const patchedBody = JSON.parse(patchRes.body!);
    expect(patchedBody.case.deceased.deathCertNo).toBe('REG-XXXXXX3210');
    expect(patchedBody.case.claimant.address).toBe('12 MG Road PIN XX0001 Acct XXXXXXXX9012');
    expect(patchedBody.case.claimant.payoutIfsc).toBe('SBIN0001234');
    expect(
      JSON.stringify({
        deceased: patchedBody.case.deceased,
        address: patchedBody.case.claimant.address,
        payoutBankLast4: patchedBody.case.claimant.payoutBankLast4,
      }),
    ).not.toMatch(/\d{6,}/);

    // Rejects non-JPEG/PNG upload
    const badUpload = await docsHandler(
      makeEvent({
        method: 'POST',
        path: `/cases/${caseId}/uploads`,
        sub: 'user-a',
        pathParameters: { caseId },
        body: {
          files: [
            {
              fileName: 'doc.pdf',
              contentType: 'application/pdf',
              sizeBytes: 1000,
            },
          ],
        },
      }),
    );
    expect(badUpload.statusCode).toBe(400);

    // Valid upload
    const okUpload = await docsHandler(
      makeEvent({
        method: 'POST',
        path: `/cases/${caseId}/uploads`,
        sub: 'user-a',
        pathParameters: { caseId },
        body: {
          files: [{ fileName: 'p1.png', contentType: 'image/png', sizeBytes: 2048 }],
        },
      }),
    );
    expect(okUpload.statusCode).toBe(201);
    const uploaded = JSON.parse(okUpload.body!).uploads[0];
    expect(uploaded.expiresInSeconds).toBe(300);

    // Asset submitted -> sets 15-day dueAt
    await putAsset({
      PK: casePK(caseId),
      SK: assetSK('a1'),
      assetId: 'a1',
      caseId,
      kind: 'bank_deposit',
      institution: 'Sahyadri Specimen Bank',
      nomineeStatus: 'registered',
      ruleIds: [],
      status: 'pack_ready',
      createdAt: '2026-11-29T12:00:00.000Z',
      updatedAt: '2026-11-29T12:00:00.000Z',
    });

    const patchAsset = await assetsHandler(
      makeEvent({
        method: 'PATCH',
        path: `/cases/${caseId}/assets/a1`,
        sub: 'user-a',
        pathParameters: { caseId, assetId: 'a1' },
        body: {
          status: 'submitted',
          submittedAt: '2026-11-01T00:00:00.000Z',
        },
      }),
    );
    expect(patchAsset.statusCode).toBe(200);
    expect(JSON.parse(patchAsset.body!).asset.dueAt).toBe('2026-11-16T00:00:00.000Z');

    // DELETE cascades DynamoDB + S3
    const delRes = await casesHandler(
      makeEvent({
        method: 'DELETE',
        path: `/cases/${caseId}`,
        sub: 'user-a',
        pathParameters: { caseId },
      }),
    );
    expect(delRes.statusCode).toBe(200);
    expect(deletedS3Keys).toContain(uploaded.s3Key);
    expect(store.size).toBe(0);

    // Subsequent GET returns 404
    const getAfterDel = await casesHandler(
      makeEvent({
        method: 'GET',
        path: `/cases/${caseId}`,
        sub: 'user-a',
        pathParameters: { caseId },
      }),
    );
    expect(getAfterDel.statusCode).toBe(404);
  });
});
