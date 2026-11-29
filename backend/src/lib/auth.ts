import type { APIGatewayProxyEventV2WithJWTAuthorizer } from 'aws-lambda';
import { getCaseMeta } from './db';
import type { CaseItem } from './types';

export class HttpError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export type AuthedApiEvent = APIGatewayProxyEventV2WithJWTAuthorizer;

/**
 * Extract the Cognito user `sub` from an API Gateway HTTP API JWT authorizer context.
 */
export function getCallerSub(event: AuthedApiEvent): string {
  const sub = event.requestContext?.authorizer?.jwt?.claims?.sub;
  if (typeof sub !== 'string' || sub.trim().length === 0) {
    throw new HttpError(401, 'Unauthorized');
  }
  return sub;
}

/**
 * Load a case and assert that `callerSub` owns it.
 * Throws 404 if not found and 403 if owned by a different user.
 */
export async function assertCaseOwnership(caseId: string, callerSub: string): Promise<CaseItem> {
  if (!caseId || caseId.trim().length === 0) {
    throw new HttpError(400, 'Missing caseId');
  }

  const caseItem = await getCaseMeta(caseId);
  if (!caseItem || caseItem.status === 'deleted') {
    throw new HttpError(404, 'Case not found');
  }

  if (caseItem.ownerSub !== callerSub) {
    throw new HttpError(403, 'Forbidden');
  }

  return caseItem;
}
