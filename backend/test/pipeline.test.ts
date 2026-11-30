import * as fs from 'fs';
import * as path from 'path';
import { beforeEach, describe, expect, it } from 'vitest';
import type { BedrockRuntimeClient } from '@aws-sdk/client-bedrock-runtime';
import type { S3Client } from '@aws-sdk/client-s3';
import type { SFNClient } from '@aws-sdk/client-sfn';
import type { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { handler as analyseHandler, setSfnClient } from '../src/handlers/api-analyse';
import { handler as loadDocsHandler } from '../src/handlers/sfn-load-documents';
import { handler as extractHandler } from '../src/handlers/sfn-extract';
import { handler as maskSaveHandler } from '../src/handlers/sfn-mask-save';
import { handler as mergeHandler } from '../src/handlers/sfn-merge';
import { handler as routeHandler } from '../src/handlers/sfn-route';
import { handler as saveSummaryHandler } from '../src/handlers/sfn-save-summary';
import type { AuthedApiEvent } from '../src/lib/auth';
import { setBedrockClient, setS3Client } from '../src/lib/bedrock';
import {
  casePK,
  computeExpiresAt,
  docSK,
  getCaseBundle,
  putCase,
  putDocument,
  setDdbClient,
} from '../src/lib/db';

interface StoreRow {
  PK: string;
  SK: string;
  GSI1PK?: string;
  GSI1SK?: string;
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
      if (name === 'QueryCommand') {
        const vals = (cmd.input.ExpressionAttributeValues ?? {}) as Record<string, string>;
        const pk = vals[':pk'];
        const prefix = vals[':prefix'];
        const items: StoreRow[] = [];
        for (const row of store.values()) {
          if (row.PK === pk && (!prefix || row.SK.startsWith(prefix))) {
            items.push(structuredClone(row));
          }
        }
        return { Items: items };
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

function makeApiEvent(params: {
  method: string;
  sub: string;
  pathParameters: Record<string, string>;
}): AuthedApiEvent {
  return {
    version: '2.0',
    routeKey: `${params.method} /cases/{caseId}/analyse`,
    rawPath: `/cases/${params.pathParameters.caseId}/analyse`,
    rawQueryString: '',
    headers: {},
    pathParameters: params.pathParameters,
    isBase64Encoded: false,
    requestContext: {
      http: { method: params.method },
      authorizer: { jwt: { claims: { sub: params.sub }, scopes: [] } },
    },
  } as unknown as AuthedApiEvent;
}

describe('Step Functions analysis pipeline and /analyse API', () => {
  let store: Map<string, StoreRow>;
  const expectedDir = path.resolve(__dirname, '../../fixtures/expected');
  const fixturesDir = path.resolve(__dirname, '../../fixtures');

  beforeEach(() => {
    store = new Map<string, StoreRow>();
    setDdbClient(createInMemoryDdb(store));
    process.env.DOCUMENTS_BUCKET = 'ek-baar-uploads';
    process.env.STATE_MACHINE_ARN =
      'arn:aws:states:ap-southeast-2:123456789012:stateMachine:ek-baar-analyse';
  });

  it('runs all 6 pipeline stages: extracts, masks, merges duplicate institution+last4, routes, and summarizes', async () => {
    const caseId = 'case-pipeline-1';
    const now = new Date();
    const nowIso = now.toISOString();

    await putCase({
      PK: casePK(caseId),
      SK: 'META',
      caseId,
      ownerSub: 'user-a',
      language: 'en',
      consentAt: nowIso,
      status: 'active',
      createdAt: nowIso,
      updatedAt: nowIso,
      expiresAt: computeExpiresAt(now),
      GSI1PK: 'USER#user-a',
      GSI1SK: `CASE#${caseId}`,
    });

    const fixtureByKey: Record<string, string> = {
      [`cases/${caseId}/doc1.jpg`]: '01-passbook-nominee.json',
      [`cases/${caseId}/doc2.jpg`]: '01-passbook-nominee.json', // same bank + 4321 -> should merge!
      [`cases/${caseId}/doc3.jpg`]: '02-passbook-survivor.json',
      [`cases/${caseId}/doc4.jpg`]: '06-death-certificate.json',
      [`cases/${caseId}/doc5.jpg`]: '08-blurry-passbook.json',
      [`cases/${caseId}/doc6.jpg`]: '09-electricity-bill.json',
    };

    const docIds = ['doc1', 'doc2', 'doc3', 'doc4', 'doc5', 'doc6'];
    for (const docId of docIds) {
      await putDocument({
        PK: casePK(caseId),
        SK: docSK(docId),
        docId,
        caseId,
        s3Key: `cases/${caseId}/${docId}.jpg`,
        docType: 'unknown',
        status: 'uploaded',
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }

    const sampleJpg = new Uint8Array(
      fs.readFileSync(path.join(fixturesDir, '01-passbook-nominee.jpg')),
    );
    const keyByBytes = new Map<Uint8Array, string>();

    setS3Client({
      send: async (cmd: { input: { Key: string } }) => {
        // Unique byte slice per S3 key so mocked Bedrock knows which fixture to return
        const buf = new Uint8Array(sampleJpg.length + 1);
        buf.set(sampleJpg);
        buf[sampleJpg.length] = docIds.findIndex((id) => cmd.input.Key.includes(id));
        keyByBytes.set(buf, cmd.input.Key);
        return {
          ContentType: 'image/jpeg',
          Body: { transformToByteArray: async () => buf },
        };
      },
    } as unknown as S3Client);

    setBedrockClient({
      send: async (cmd: {
        input: {
          messages: Array<{
            content: Array<{ image?: { source: { bytes: Uint8Array } } }>;
          }>;
        };
      }) => {
        const bytes = cmd.input.messages[0].content[1].image!.source.bytes;
        const s3Key = keyByBytes.get(bytes)!;
        const jsonFile = fixtureByKey[s3Key];
        const payload = JSON.parse(fs.readFileSync(path.join(expectedDir, jsonFile), 'utf8'));
        // Simulate accidental account leak in doc1
        if (s3Key.endsWith('doc1.jpg')) {
          payload.notes = 'Account 987654324321 verified';
        }
        return {
          output: {
            message: { content: [{ text: JSON.stringify(payload) }] },
          },
        };
      },
    } as unknown as BedrockRuntimeClient);

    // 1. LoadNewDocuments
    const loaded = await loadDocsHandler({ caseId });
    expect(loaded.documents).toHaveLength(6);

    // 2. Map(ExtractDocument)
    const extractResults = await Promise.all(loaded.documents.map((d) => extractHandler(d)));

    // 3. MaskAndSave
    const masked = await maskSaveHandler({ caseId, results: extractResults });
    expect(masked.docIds).toHaveLength(6);

    // 4. MergeIntoAssets
    const merged = await mergeHandler({ caseId, docIds: masked.docIds });
    // doc1 + doc2 merge into 1 asset; doc3 is 2nd asset; death cert, blurry, unknown do not become assets
    expect(merged.assetIds).toHaveLength(2);

    // 5. ApplyRules
    const routed = await routeHandler({ caseId, assetIds: merged.assetIds });
    expect(routed.assetIds).toHaveLength(2);

    // 6. SaveCaseSummary
    const summary = await saveSummaryHandler({ caseId, assetIds: routed.assetIds });
    expect(summary).toMatchObject({
      caseId,
      status: 'done',
      documentCount: 6,
      assetCount: 2,
      acceptedCount: 4,
      rejectedCount: 2,
    });
    expect(summary.rejected.map((r) => r.docId).sort()).toEqual(['doc5', 'doc6']);
    expect(summary.rejected.every((r) => r.reasons.length > 0)).toBe(true);

    const bundle = await getCaseBundle(caseId);
    expect(bundle.caseItem?.deceased?.name).toBe('Ramesh Kumar Sharma');
    expect(bundle.caseItem?.deceased?.dateOfDeath).toBe('2026-10-15');

    const doc1 = bundle.documents.find((d) => d.docId === 'doc1');
    expect((doc1?.extracted as { notes?: string })?.notes).toBe('Account XXXXXXXX4321 verified');
    const doc5 = bundle.documents.find((d) => d.docId === 'doc5');
    expect(doc5?.status).toBe('rejected');
    expect(doc5?.rejectionReasons?.map((r) => r.code)).toContain('LOW_CONFIDENCE_BLURRY');

    // Re-running LoadNewDocuments finds 0 uploaded docs now
    const reload = await loadDocsHandler({ caseId });
    expect(reload.documents).toHaveLength(0);
  });

  it('starts and polls Step Functions via /analyse with strict ownership checks', async () => {
    const caseId = 'case-sfn-api';
    const now = new Date();
    const nowIso = now.toISOString();

    await putCase({
      PK: casePK(caseId),
      SK: 'META',
      caseId,
      ownerSub: 'user-a',
      language: 'en',
      consentAt: nowIso,
      status: 'active',
      createdAt: nowIso,
      updatedAt: nowIso,
      expiresAt: computeExpiresAt(now),
      GSI1PK: 'USER#user-a',
      GSI1SK: `CASE#${caseId}`,
    });

    let startedName = '';
    setSfnClient({
      send: async (cmd: { constructor: { name: string }; input: Record<string, string> }) => {
        if (cmd.constructor.name === 'StartExecutionCommand') {
          startedName = cmd.input.name;
          return { executionArn: `arn:exec:${startedName}` };
        }
        if (cmd.constructor.name === 'DescribeExecutionCommand') {
          return {
            status: 'SUCCEEDED',
            input: JSON.stringify({ caseId }),
            output: JSON.stringify({ caseId, status: 'done', assetCount: 2 }),
          };
        }
        throw new Error(`Unexpected SFN command: ${cmd.constructor.name}`);
      },
    } as unknown as SFNClient);

    // User B blocked with 403
    const forbidden = await analyseHandler(
      makeApiEvent({
        method: 'POST',
        sub: 'user-b',
        pathParameters: { caseId },
      }),
    );
    expect(forbidden.statusCode).toBe(403);

    // User A starts execution
    const startRes = await analyseHandler(
      makeApiEvent({
        method: 'POST',
        sub: 'user-a',
        pathParameters: { caseId },
      }),
    );
    expect(startRes.statusCode).toBe(202);
    const { executionId, status } = JSON.parse(startRes.body!);
    expect(status).toBe('running');
    expect(executionId).toBe(startedName);

    // User A polls execution -> done + summary
    const pollRes = await analyseHandler(
      makeApiEvent({
        method: 'GET',
        sub: 'user-a',
        pathParameters: { caseId, executionId },
      }),
    );
    expect(pollRes.statusCode).toBe(200);
    expect(JSON.parse(pollRes.body!)).toEqual({
      executionId,
      status: 'done',
      summary: { caseId, status: 'done', assetCount: 2 },
    });

    // Rejects polling an executionId belonging to another case
    const mismatchRes = await analyseHandler(
      makeApiEvent({
        method: 'GET',
        sub: 'user-a',
        pathParameters: { caseId, executionId: 'other-case-123' },
      }),
    );
    expect(mismatchRes.statusCode).toBe(403);
  });
});
