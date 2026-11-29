import type { APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import { z } from 'zod';
import { HttpError, type AuthedApiEvent } from './auth';
import { deepMask } from './mask';

const JSON_HEADERS = {
  'Content-Type': 'application/json',
};

/**
 * Serialize a JSON response, masking any 6+ digit runs in string values first.
 */
export function jsonResponse(statusCode: number, body: unknown): APIGatewayProxyStructuredResultV2 {
  const safeBody = deepMask(body);
  return {
    statusCode,
    headers: JSON_HEADERS,
    body: JSON.stringify(safeBody),
  };
}

/**
 * Parse and Zod-validate an API Gateway request body.
 */
export function parseBody<TSchema extends z.ZodTypeAny>(
  event: AuthedApiEvent,
  schema: TSchema,
): z.output<TSchema> {
  if (!event.body) {
    throw new HttpError(400, 'Request body is required');
  }

  let parsedJson: unknown;
  try {
    const raw = event.isBase64Encoded
      ? Buffer.from(event.body, 'base64').toString('utf8')
      : event.body;
    parsedJson = JSON.parse(raw);
  } catch {
    throw new HttpError(400, 'Invalid JSON in request body');
  }

  const result = schema.safeParse(parsedJson);
  if (!result.success) {
    throw new HttpError(400, 'Validation failed', {
      issues: result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    });
  }

  return result.data;
}

/**
 * Convert thrown errors into structured HTTP responses without logging PII.
 */
export function handleError(err: unknown): APIGatewayProxyStructuredResultV2 {
  if (err instanceof HttpError) {
    return jsonResponse(err.statusCode, {
      error: err.message,
      ...(err.details ? { details: err.details } : {}),
    });
  }

  console.error(
    JSON.stringify({
      level: 'error',
      name: err instanceof Error ? err.name : 'UnknownError',
    }),
  );

  return jsonResponse(500, { error: 'Internal server error' });
}
