import {
  CreateScheduleCommand,
  DeleteScheduleCommand,
  FlexibleTimeWindowMode,
  SchedulerClient,
} from '@aws-sdk/client-scheduler';
import { z } from 'zod';
import escalationConfigJson from '../rules/escalation.json';
import { generateComplaintLetter } from '../templates/complaint-letter';
import { assetSK, casePK, getCaseAsset, getCaseMeta, putEvent, updateItem } from './db';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export const escalationConfigSchema = z.object({
  settlementDays: z.number().int().positive(),
  overdueTriggerDays: z.number().int().positive(),
  bankReplyDays: z.number().int().positive(),
  ombudsmanWindowDays: z.number().int().positive(),
  portalUrl: z.string().url(),
  directionsSourceUrl: z.string().url(),
  directionsClause: z.string().min(1),
  ombudsmanSourceUrl: z.string().url(),
  ombudsmanClause: z.string().min(1),
  compensationRate: z.string().min(1),
});

export type EscalationConfig = z.infer<typeof escalationConfigSchema>;

export function getEscalationConfig(): EscalationConfig {
  return escalationConfigSchema.parse(escalationConfigJson);
}

let schedulerClient = new SchedulerClient({
  region: process.env.AWS_REGION ?? 'ap-southeast-2',
});

export function setSchedulerClient(client: SchedulerClient): void {
  schedulerClient = client;
}

const getSchedulerGroup = (): string => process.env.SCHEDULER_GROUP ?? 'ek-baar-escalations';
const getTimerEscalateArn = (): string => process.env.TIMER_ESCALATE_ARN ?? '';
const getSchedulerRoleArn = (): string => process.env.SCHEDULER_ROLE_ARN ?? '';

export function addDaysIso(isoDate: string, days: number): string {
  const ms = Date.parse(isoDate);
  if (Number.isNaN(ms)) {
    throw new Error(`Invalid ISO date: ${isoDate}`);
  }
  return new Date(ms + days * MS_PER_DAY).toISOString();
}

export function shiftDateBackDays(isoDate: string, shiftDays: number): string {
  return addDaysIso(isoDate, -shiftDays);
}

export function computeDueAt(
  submittedAtIso: string,
  settlementDays: number = getEscalationConfig().settlementDays,
): string {
  return addDaysIso(submittedAtIso, settlementDays);
}

export function computeOverdueCheckAt(
  submittedAtIso: string,
  overdueTriggerDays: number = getEscalationConfig().overdueTriggerDays,
): string {
  return addDaysIso(submittedAtIso, overdueTriggerDays);
}

export function computeOmbudsmanCheckAt(
  bankComplaintAtIso: string,
  bankReplyDays: number = getEscalationConfig().bankReplyDays,
): string {
  return addDaysIso(bankComplaintAtIso, bankReplyDays);
}

export function computeDaysElapsed(fromIso: string, asOf: Date = new Date()): number {
  const startMs = Date.parse(fromIso);
  if (Number.isNaN(startMs)) return 0;
  return Math.max(0, Math.floor((asOf.getTime() - startMs) / MS_PER_DAY));
}

export function computeDaysRemaining(dueAtIso: string, asOf: Date = new Date()): number {
  const dueMs = Date.parse(dueAtIso);
  if (Number.isNaN(dueMs)) return 0;
  return Math.ceil((dueMs - asOf.getTime()) / MS_PER_DAY);
}

/**
 * Format an ISO timestamp into EventBridge Scheduler `at(yyyy-mm-ddThh:mm:ss)` UTC syntax.
 */
export function formatSchedulerAtExpression(targetIso: string): string {
  const dt = new Date(targetIso);
  if (Number.isNaN(dt.getTime())) {
    throw new Error(`Invalid schedule target date: ${targetIso}`);
  }
  const yyyy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  const hh = String(dt.getUTCHours()).padStart(2, '0');
  const min = String(dt.getUTCMinutes()).padStart(2, '0');
  const ss = String(dt.getUTCSeconds()).padStart(2, '0');
  return `at(${yyyy}-${mm}-${dd}T${hh}:${min}:${ss})`;
}

export function buildScheduleName(
  stage: 'overdue' | 'ombudsman',
  caseId: string,
  assetId: string,
): string {
  // EventBridge schedule names allow up to 64 characters [0-9a-zA-Z-_.]
  return `ek-baar-${stage}-${caseId}-${assetId}`.slice(0, 64);
}

async function upsertOneTimeSchedule(params: {
  name: string;
  targetIso: string;
  payload: Record<string, unknown>;
}): Promise<boolean> {
  const targetArn = getTimerEscalateArn();
  const roleArn = getSchedulerRoleArn();
  if (!targetArn || !roleArn) {
    return false;
  }

  const groupName = getSchedulerGroup();

  // Delete any prior schedule with the same name to stay idempotent on re-submission
  try {
    await schedulerClient.send(
      new DeleteScheduleCommand({
        Name: params.name,
        GroupName: groupName,
      }),
    );
  } catch {
    // Ignore ResourceNotFoundException
  }

  await schedulerClient.send(
    new CreateScheduleCommand({
      Name: params.name,
      GroupName: groupName,
      ScheduleExpression: formatSchedulerAtExpression(params.targetIso),
      ScheduleExpressionTimezone: 'UTC',
      FlexibleTimeWindow: { Mode: FlexibleTimeWindowMode.OFF },
      ActionAfterCompletion: 'DELETE',
      Target: {
        Arn: targetArn,
        RoleArn: roleArn,
        Input: JSON.stringify(params.payload),
      },
    }),
  );

  return true;
}

export async function scheduleOverdueCheck(
  caseId: string,
  assetId: string,
  submittedAtIso: string,
): Promise<{ scheduledAt: string; created: boolean }> {
  const scheduledAt = computeOverdueCheckAt(submittedAtIso);
  const created = await upsertOneTimeSchedule({
    name: buildScheduleName('overdue', caseId, assetId),
    targetIso: scheduledAt,
    payload: { caseId, assetId, stage: 'overdue_check' },
  });
  return { scheduledAt, created };
}

export async function scheduleOmbudsmanCheck(
  caseId: string,
  assetId: string,
  bankComplaintAtIso: string,
): Promise<{ scheduledAt: string; created: boolean }> {
  const scheduledAt = computeOmbudsmanCheckAt(bankComplaintAtIso);
  const created = await upsertOneTimeSchedule({
    name: buildScheduleName('ombudsman', caseId, assetId),
    targetIso: scheduledAt,
    payload: { caseId, assetId, stage: 'ombudsman_check' },
  });
  return { scheduledAt, created };
}

export interface EscalationEvaluationResult {
  action: 'none' | 'bank_complaint_generated' | 'ombudsman_complaint_generated';
  status: string;
  letter?: string;
  daysElapsed?: number;
}

/**
 * Evaluate whether a submitted/overdue asset has crossed its RBI settlement or
 * bank-reply deadline and draft the corresponding complaint letter + event.
 */
export async function evaluateAssetEscalation(
  caseId: string,
  assetId: string,
  now: Date = new Date(),
): Promise<EscalationEvaluationResult> {
  const [caseItem, asset] = await Promise.all([getCaseMeta(caseId), getCaseAsset(caseId, assetId)]);

  if (!caseItem || !asset) {
    throw new Error(`Case or asset not found: ${caseId}/${assetId}`);
  }

  if (asset.status === 'settled' || asset.status === 'closed') {
    return { action: 'none', status: asset.status };
  }

  const config = getEscalationConfig();
  const nowIso = now.toISOString();

  // Stage 1: submitted -> overdue + bank complaint after settlementDays (day 16 check)
  if (asset.status === 'submitted' && asset.submittedAt) {
    const overdueAtMs = Date.parse(computeOverdueCheckAt(asset.submittedAt, config.settlementDays));
    if (now.getTime() >= overdueAtMs) {
      const daysElapsed = computeDaysElapsed(asset.submittedAt, now);
      const letter = generateComplaintLetter({
        caseId,
        assetId,
        deceased: {
          name: caseItem.deceased?.name ?? '',
          dateOfDeath: caseItem.deceased?.dateOfDeath ?? '',
        },
        claimant: {
          name: caseItem.claimant?.name ?? '',
          relation: caseItem.claimant?.relation ?? '',
          address: caseItem.claimant?.address ?? '',
        },
        asset: {
          institution: asset.institution,
          branch: asset.branch ?? '',
          idLast4: asset.idLast4 ?? '',
          submittedAt: asset.submittedAt,
          daysElapsed,
        },
        type: 'bank_complaint',
        portalUrl: config.portalUrl,
      });

      await updateItem(casePK(caseId), assetSK(assetId), {
        status: 'overdue',
        escalationStage: 'bank_complaint_drafted',
        bankComplaintAt: nowIso,
        updatedAt: nowIso,
      });

      await putEvent({
        PK: casePK(caseId),
        SK: `EVT#${nowIso}`,
        caseId,
        type: 'complaint_generated',
        assetId,
        details: {
          stage: 'bank_complaint',
          daysElapsed,
          letter,
          sourceUrl: config.directionsSourceUrl,
        },
        createdAt: nowIso,
      });

      await scheduleOmbudsmanCheck(caseId, assetId, nowIso);

      return {
        action: 'bank_complaint_generated',
        status: 'overdue',
        letter,
        daysElapsed,
      };
    }
  }

  // Stage 2: overdue -> escalated_bank + RBI Ombudsman complaint after bankReplyDays (30 days)
  if (asset.status === 'overdue' && asset.submittedAt) {
    const complaintAnchor = asset.bankComplaintAt ?? asset.dueAt ?? asset.submittedAt;
    const ombudsmanDueMs = Date.parse(
      computeOmbudsmanCheckAt(complaintAnchor, config.bankReplyDays),
    );
    if (now.getTime() >= ombudsmanDueMs) {
      const daysElapsed = computeDaysElapsed(asset.submittedAt, now);
      const letter = generateComplaintLetter({
        caseId,
        assetId,
        deceased: {
          name: caseItem.deceased?.name ?? '',
          dateOfDeath: caseItem.deceased?.dateOfDeath ?? '',
        },
        claimant: {
          name: caseItem.claimant?.name ?? '',
          relation: caseItem.claimant?.relation ?? '',
          address: caseItem.claimant?.address ?? '',
        },
        asset: {
          institution: asset.institution,
          branch: asset.branch ?? '',
          idLast4: asset.idLast4 ?? '',
          submittedAt: asset.submittedAt,
          daysElapsed,
          bankComplaintDate: complaintAnchor,
        },
        type: 'ombudsman_complaint',
        portalUrl: config.portalUrl,
      });

      await updateItem(casePK(caseId), assetSK(assetId), {
        status: 'escalated_bank',
        escalationStage: 'ombudsman_drafted',
        ombudsmanDraftAt: nowIso,
        updatedAt: nowIso,
      });

      await putEvent({
        PK: casePK(caseId),
        SK: `EVT#${nowIso}`,
        caseId,
        type: 'ombudsman_complaint_generated',
        assetId,
        details: {
          stage: 'ombudsman_complaint',
          daysElapsed,
          letter,
          portalUrl: config.portalUrl,
        },
        createdAt: nowIso,
      });

      return {
        action: 'ombudsman_complaint_generated',
        status: 'escalated_bank',
        letter,
        daysElapsed,
      };
    }
  }

  return { action: 'none', status: asset.status };
}
