import { DescribeExecutionCommand, SFNClient, StartExecutionCommand } from '@aws-sdk/client-sfn';
import { ulid } from 'ulid';
import { assertCaseOwnership, getCallerSub, HttpError, type AuthedApiEvent } from '../lib/auth';
import { casePK, putEvent } from '../lib/db';
import { handleError, jsonResponse } from '../lib/http';

let sfnClient = new SFNClient({ region: process.env.AWS_REGION ?? 'ap-southeast-2' });

export function setSfnClient(client: SFNClient): void {
  sfnClient = client;
}

const getStateMachineArn = (): string => process.env.STATE_MACHINE_ARN ?? '';

export function buildExecutionArn(stateMachineArn: string, executionId: string): string {
  const execPrefix = stateMachineArn.replace(':stateMachine:', ':execution:');
  return `${execPrefix}:${executionId}`;
}

function mapExecutionStatus(sfnStatus: string | undefined): 'running' | 'done' | 'failed' {
  if (sfnStatus === 'SUCCEEDED') return 'done';
  if (
    sfnStatus === 'FAILED' ||
    sfnStatus === 'TIMED_OUT' ||
    sfnStatus === 'ABORTED' ||
    sfnStatus === 'PENDING_REDRIVE'
  ) {
    return 'failed';
  }
  return 'running';
}

export const handler = async (event: AuthedApiEvent) => {
  try {
    const callerSub = getCallerSub(event);
    const method = event.requestContext.http.method.toUpperCase();
    const caseId = event.pathParameters?.caseId ?? event.pathParameters?.id;
    const executionId = event.pathParameters?.executionId;

    if (!caseId) {
      throw new HttpError(400, 'Missing caseId');
    }

    await assertCaseOwnership(caseId, callerSub);

    const stateMachineArn = getStateMachineArn();
    if (!stateMachineArn) {
      throw new HttpError(500, 'State machine ARN is not configured');
    }

    if (method === 'POST' && !executionId) {
      const newExecutionId = `${caseId}-${ulid()}`;
      const nowIso = new Date().toISOString();

      await sfnClient.send(
        new StartExecutionCommand({
          stateMachineArn,
          name: newExecutionId,
          input: JSON.stringify({ caseId }),
        }),
      );

      await putEvent({
        PK: casePK(caseId),
        SK: `EVT#${nowIso}`,
        caseId,
        type: 'analysis_started',
        details: { executionId: newExecutionId },
        createdAt: nowIso,
      });

      console.log(
        JSON.stringify({
          action: 'start_analysis',
          caseId,
          executionId: newExecutionId,
        }),
      );

      return jsonResponse(202, {
        executionId: newExecutionId,
        status: 'running',
      });
    }

    if (method === 'GET' && executionId) {
      if (!executionId.startsWith(`${caseId}-`)) {
        throw new HttpError(403, 'Execution does not belong to this case');
      }

      const executionArn = buildExecutionArn(stateMachineArn, executionId);
      const desc = await sfnClient.send(new DescribeExecutionCommand({ executionArn }));

      if (desc.input) {
        try {
          const parsedInput = JSON.parse(desc.input) as { caseId?: string };
          if (parsedInput.caseId && parsedInput.caseId !== caseId) {
            throw new HttpError(403, 'Execution does not belong to this case');
          }
        } catch (err) {
          if (err instanceof HttpError) throw err;
        }
      }

      const status = mapExecutionStatus(desc.status);
      let summary: unknown;
      if (status === 'done' && desc.output) {
        try {
          summary = JSON.parse(desc.output);
        } catch {
          summary = undefined;
        }
      }

      console.log(
        JSON.stringify({
          action: 'poll_analysis',
          caseId,
          executionId,
          status,
        }),
      );

      return jsonResponse(200, {
        executionId,
        status,
        ...(summary ? { summary } : {}),
        ...(status === 'failed' && desc.error ? { error: desc.error } : {}),
        ...(status === 'failed' && desc.cause ? { cause: desc.cause } : {}),
      });
    }

    throw new HttpError(405, 'Method not allowed');
  } catch (err) {
    return handleError(err);
  }
};
