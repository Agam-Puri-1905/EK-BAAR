import { evaluateAssetEscalation } from '../lib/escalation';

export interface EscalateTimerEvent {
  caseId: string;
  assetId: string;
  stage?: 'overdue_check' | 'ombudsman_check';
}

export const handler = async (event: EscalateTimerEvent) => {
  if (!event?.caseId || !event?.assetId) {
    throw new Error('Missing caseId or assetId in scheduler payload');
  }

  const result = await evaluateAssetEscalation(event.caseId, event.assetId);

  console.log(
    JSON.stringify({
      action: 'timer_escalate',
      caseId: event.caseId,
      assetId: event.assetId,
      resultAction: result.action,
      status: result.status,
    }),
  );

  return result;
};
