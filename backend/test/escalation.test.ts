import { beforeEach, describe, expect, it } from 'vitest';
import type { SchedulerClient } from '@aws-sdk/client-scheduler';
import type { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { handler as assetsHandler } from '../src/handlers/api-assets';
import { handler as demoHandler } from '../src/handlers/api-demo';
import { handler as escalationHandler } from '../src/handlers/api-escalation';
import { handler as timerHandler } from '../src/handlers/timer-escalate';
import type { AuthedApiEvent } from '../src/lib/auth';
import {
  assetSK,
  casePK,
  computeExpiresAt,
  getCaseAsset,
  putAsset,
  putCase,
  setDdbClient,
} from '../src/lib/db';
import {
  buildScheduleName,
  computeDaysElapsed,
  computeDaysRemaining,
  computeDueAt,
  computeOmbudsmanCheckAt,
  computeOverdueCheckAt,
  evaluateAssetEscalation,
  formatSchedulerAtExpression,
  setSchedulerClient,
  shiftDateBackDays,
} from '../src/lib/escalation';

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

function makeAuthedEvent(params: {
  method: string;
  path: string;
  sub: string;
  pathParameters?: Record<string, string>;
  body?: unknown;
}): AuthedApiEvent {
  return {
    version: '2.0',
    routeKey: `${params.method} ${params.path}`,
    rawPath: params.path,
    rawQueryString: '',
    headers: { 'content-type': 'application/json' },
    pathParameters: params.pathParameters,
    isBase64Encoded: false,
    body: params.body !== undefined ? JSON.stringify(params.body) : undefined,
    requestContext: {
      http: { method: params.method },
      authorizer: { jwt: { claims: { sub: params.sub }, scopes: [] } },
    },
  } as unknown as AuthedApiEvent;
}

describe('escalation date calculations', () => {
  it('computes 15-day dueAt, 16-day overdueCheckAt, and 30-day ombudsmanCheckAt across month/leap boundaries', () => {
    expect(computeDueAt('2026-11-01T10:30:00.000Z')).toBe('2026-11-16T10:30:00.000Z');
    expect(computeOverdueCheckAt('2026-11-01T10:30:00.000Z')).toBe('2026-11-17T10:30:00.000Z');
    expect(computeOmbudsmanCheckAt('2026-11-17T10:30:00.000Z')).toBe('2026-12-17T10:30:00.000Z');

    // Leap year boundary check (2024-02-20 + 15 days = 2024-03-06)
    expect(computeDueAt('2024-02-20T00:00:00.000Z')).toBe('2024-03-06T00:00:00.000Z');
    // Year boundary check (2026-12-20 + 16 days = 2027-01-05)
    expect(computeOverdueCheckAt('2026-12-20T00:00:00.000Z')).toBe('2027-01-05T00:00:00.000Z');
  });

  it('computes daysElapsed, daysRemaining, shiftDateBackDays, and EventBridge at() expression', () => {
    const asOf = new Date('2026-11-17T12:00:00.000Z');
    expect(computeDaysElapsed('2026-11-01T12:00:00.000Z', asOf)).toBe(16);
    expect(computeDaysRemaining('2026-11-20T12:00:00.000Z', asOf)).toBe(3);
    expect(computeDaysRemaining('2026-11-16T12:00:00.000Z', asOf)).toBe(-1);

    expect(shiftDateBackDays('2026-11-29T00:00:00.000Z', 16)).toBe('2026-11-13T00:00:00.000Z');
    expect(formatSchedulerAtExpression('2026-12-15T09:05:03.456Z')).toBe('at(2026-12-15T09:05:03)');
    expect(buildScheduleName('overdue', 'case-123456', 'asset-123456').length).toBeLessThanOrEqual(
      64,
    );
  });
});

describe('EventBridge scheduler, timer-escalate, /escalation, and /demo/time-travel', () => {
  let store: Map<string, StoreRow>;
  let createdSchedules: Array<{
    Name: string;
    ScheduleExpression: string;
    Input: string;
  }>;

  beforeEach(() => {
    store = new Map<string, StoreRow>();
    createdSchedules = [];
    setDdbClient(createInMemoryDdb(store));

    process.env.SCHEDULER_GROUP = 'ek-baar-escalations';
    process.env.TIMER_ESCALATE_ARN =
      'arn:aws:lambda:ap-southeast-2:123456789012:function:ek-baar-timer-escalate';
    process.env.SCHEDULER_ROLE_ARN = 'arn:aws:iam::123456789012:role/SchedulerInvokeRole';
    delete process.env.DEMO_MODE;

    setSchedulerClient({
      send: async (cmd: {
        constructor: { name: string };
        input: {
          Name: string;
          ScheduleExpression: string;
          Target: { Input: string };
        };
      }) => {
        if (cmd.constructor.name === 'CreateScheduleCommand') {
          createdSchedules.push({
            Name: cmd.input.Name,
            ScheduleExpression: cmd.input.ScheduleExpression,
            Input: cmd.input.Target.Input,
          });
        }
        return {};
      },
    } as unknown as SchedulerClient);
  });

  async function seedCaseAndAsset(caseId: string, assetId: string) {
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
      SK: assetSK(assetId),
      assetId,
      caseId,
      kind: 'bank_deposit',
      institution: 'Sahyadri Specimen Bank',
      branch: 'Dadar West',
      idLast4: '4321',
      nomineeStatus: 'registered',
      route: 'nominee',
      ruleIds: ['bank.nominee.standard'],
      status: 'pack_ready',
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  }

  it('creates Day-16 schedule on PATCH submitted, skips settled assets, and generates bank + Ombudsman drafts', async () => {
    const caseId = 'case-esc-1';
    const assetId = 'asset-esc-1';
    await seedCaseAndAsset(caseId, assetId);

    // Mark submitted on 2026-11-01
    const submitRes = await assetsHandler(
      makeAuthedEvent({
        method: 'PATCH',
        path: `/cases/${caseId}/assets/${assetId}`,
        sub: 'user-a',
        pathParameters: { caseId, assetId },
        body: {
          status: 'submitted',
          submittedAt: '2026-11-01T10:00:00.000Z',
        },
      }),
    );
    expect(submitRes.statusCode).toBe(200);
    expect(createdSchedules).toHaveLength(1);
    expect(createdSchedules[0].ScheduleExpression).toBe('at(2026-11-17T10:00:00)');

    // Day 16 timer fires -> sets overdue, creates bank complaint draft, schedules Day +30 Ombudsman check
    const stage1 = await evaluateAssetEscalation(
      caseId,
      assetId,
      new Date('2026-11-17T10:00:00.000Z'),
    );
    expect(stage1.action).toBe('bank_complaint_generated');
    expect(stage1.status).toBe('overdue');
    expect(stage1.letter).toContain('Late Ramesh Kumar Sharma');
    expect(stage1.letter).toContain('2026-10-15');
    expect(stage1.letter).toContain('XXXX4321');
    expect(stage1.letter).toContain('2026-11-01');
    expect(stage1.letter).toContain('16 days');
    expect(stage1.letter).toContain("RBI's Directions on Deceased Account Claims, 2025");
    expect(stage1.letter).toContain('Bank Rate + 4%');
    expect(createdSchedules).toHaveLength(2);
    expect(createdSchedules[1].ScheduleExpression).toBe('at(2026-12-17T10:00:00)');

    // GET /escalation returns the bank complaint draft
    const escRes1 = await escalationHandler(
      makeAuthedEvent({
        method: 'GET',
        path: `/cases/${caseId}/assets/${assetId}/escalation`,
        sub: 'user-a',
        pathParameters: { caseId, assetId },
      }),
    );
    expect(escRes1.statusCode).toBe(200);
    const escBody1 = JSON.parse(escRes1.body!);
    expect(escBody1.stage).toBe('bank_complaint');
    expect(escBody1.letter).toContain('Bank Rate + 4%');

    // Day +30 timer fires -> generates RBI Ombudsman draft for cms.rbi.org.in
    const stage2 = await evaluateAssetEscalation(
      caseId,
      assetId,
      new Date('2026-12-17T10:00:00.000Z'),
    );
    expect(stage2.action).toBe('ombudsman_complaint_generated');
    expect(stage2.status).toBe('escalated_bank');
    expect(stage2.letter).toContain('https://cms.rbi.org.in');
    expect(stage2.letter).toContain('2026-11-17');

    // Settled asset is untouched by timerHandler
    await seedCaseAndAsset(caseId, 'asset-settled');
    await assetsHandler(
      makeAuthedEvent({
        method: 'PATCH',
        path: `/cases/${caseId}/assets/asset-settled`,
        sub: 'user-a',
        pathParameters: { caseId, assetId: 'asset-settled' },
        body: { status: 'settled' },
      }),
    );
    const settledResult = await timerHandler({ caseId, assetId: 'asset-settled' });
    expect(settledResult.action).toBe('none');
    expect(settledResult.status).toBe('settled');
  });

  it('enforces DEMO_MODE=true and ownership on /demo/time-travel and generates complaint on +16d shift', async () => {
    const caseId = 'case-tt-1';
    const assetId = 'asset-tt-1';
    await seedCaseAndAsset(caseId, assetId);

    await assetsHandler(
      makeAuthedEvent({
        method: 'PATCH',
        path: `/cases/${caseId}/assets/${assetId}`,
        sub: 'user-a',
        pathParameters: { caseId, assetId },
        body: { status: 'submitted' },
      }),
    );

    // Disabled when DEMO_MODE is unset -> 404
    const disabledRes = await demoHandler(
      makeAuthedEvent({
        method: 'POST',
        path: '/demo/time-travel',
        sub: 'user-a',
        body: { caseId, assetId, shiftDays: 16 },
      }),
    );
    expect(disabledRes.statusCode).toBe(404);

    // Enabled when DEMO_MODE=true
    process.env.DEMO_MODE = 'true';

    // User B blocked -> 403
    const forbiddenRes = await demoHandler(
      makeAuthedEvent({
        method: 'POST',
        path: '/demo/time-travel',
        sub: 'user-b',
        body: { caseId, assetId, shiftDays: 16 },
      }),
    );
    expect(forbiddenRes.statusCode).toBe(403);

    // User A shifts +16 days -> triggers bank complaint draft immediately
    const ttRes = await demoHandler(
      makeAuthedEvent({
        method: 'POST',
        path: '/demo/time-travel',
        sub: 'user-a',
        body: { caseId, assetId, shiftDays: 16 },
      }),
    );
    expect(ttRes.statusCode).toBe(200);
    const ttBody = JSON.parse(ttRes.body!);
    expect(ttBody.results[0]).toEqual({
      assetId,
      action: 'bank_complaint_generated',
      status: 'overdue',
    });

    const updatedAsset = await getCaseAsset(caseId, assetId);
    expect(updatedAsset?.status).toBe('overdue');
  });
});
