import { DeleteObjectsCommand, ListObjectsV2Command, S3Client } from '@aws-sdk/client-s3';
import { ulid } from 'ulid';
import { z } from 'zod';
import { assertCaseOwnership, getCallerSub, HttpError, type AuthedApiEvent } from '../lib/auth';
import {
  casePK,
  computeExpiresAt,
  deleteCaseAndChildren,
  getCaseBundle,
  listUserCases,
  putCase,
  putEvent,
  updateItem,
} from '../lib/db';
import { handleError, jsonResponse, parseBody } from '../lib/http';
import type { CaseItem } from '../lib/types';

const getDocumentsBucket = (): string => process.env.DOCUMENTS_BUCKET ?? '';

let s3Client = new S3Client({ region: process.env.AWS_REGION ?? 'ap-southeast-2' });

export function setS3Client(client: S3Client): void {
  s3Client = client;
}

const deceasedSchema = z.object({
  name: z.string().trim().min(1).max(120),
  dateOfDeath: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be YYYY-MM-DD'),
  deathCertNo: z.string().trim().max(64).optional(),
});

const claimantSchema = z.object({
  name: z.string().trim().min(1).max(120),
  relation: z.string().trim().min(1).max(60),
  address: z.string().trim().max(300).optional(),
  payoutBankLast4: z
    .string()
    .regex(/^\d{4}$/, 'Must be exactly 4 digits')
    .optional(),
  payoutIfsc: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Invalid IFSC code')
    .optional(),
});

const createCaseSchema = z.object({
  language: z.enum(['en', 'hi']).default('en'),
  consent: z.literal(true, {
    errorMap: () => ({ message: 'Explicit consent is required' }),
  }),
  deceased: deceasedSchema.optional(),
  claimant: claimantSchema.optional(),
});

const patchCaseSchema = z
  .object({
    language: z.enum(['en', 'hi']).optional(),
    status: z.enum(['active', 'completed']).optional(),
    deceased: deceasedSchema.partial().optional(),
    claimant: claimantSchema.partial().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });

export const handler = async (event: AuthedApiEvent) => {
  try {
    const callerSub = getCallerSub(event);
    const method = event.requestContext.http.method.toUpperCase();
    const caseId = event.pathParameters?.caseId ?? event.pathParameters?.id;

    if (method === 'POST' && !caseId) {
      const body = parseBody(event, createCaseSchema);
      const now = new Date();
      const nowIso = now.toISOString();
      const newCaseId = ulid();

      const item: CaseItem = {
        PK: casePK(newCaseId),
        SK: 'META',
        caseId: newCaseId,
        ownerSub: callerSub,
        language: body.language,
        ...(body.deceased ? { deceased: body.deceased } : {}),
        ...(body.claimant ? { claimant: body.claimant } : {}),
        consentAt: nowIso,
        status: 'active',
        createdAt: nowIso,
        updatedAt: nowIso,
        expiresAt: computeExpiresAt(now),
        GSI1PK: `USER#${callerSub}`,
        GSI1SK: `CASE#${newCaseId}`,
      };

      await putCase(item);
      await putEvent({
        PK: casePK(newCaseId),
        SK: `EVT#${nowIso}`,
        caseId: newCaseId,
        type: 'case_created',
        details: { language: body.language },
        createdAt: nowIso,
      });

      console.log(JSON.stringify({ action: 'create_case', caseId: newCaseId }));
      return jsonResponse(201, { case: item });
    }

    if (method === 'GET' && !caseId) {
      const cases = await listUserCases(callerSub);
      const activeCases = cases.filter((c) => c.status !== 'deleted');
      console.log(JSON.stringify({ action: 'list_cases', count: activeCases.length }));
      return jsonResponse(200, { cases: activeCases });
    }

    if (!caseId) {
      throw new HttpError(404, 'Route not found');
    }

    const existingCase = await assertCaseOwnership(caseId, callerSub);

    if (method === 'GET') {
      const bundle = await getCaseBundle(caseId);
      console.log(JSON.stringify({ action: 'get_case', caseId }));
      return jsonResponse(200, {
        case: bundle.caseItem,
        documents: bundle.documents,
        assets: bundle.assets,
        events: bundle.events,
      });
    }

    if (method === 'PATCH') {
      const body = parseBody(event, patchCaseSchema);
      const now = new Date();
      const nowIso = now.toISOString();

      const updates: Record<string, unknown> = {
        updatedAt: nowIso,
        expiresAt: computeExpiresAt(now),
      };

      if (body.language) updates.language = body.language;
      if (body.status) updates.status = body.status;
      if (body.deceased) {
        updates.deceased = {
          ...(existingCase.deceased ?? {}),
          ...body.deceased,
        };
      }
      if (body.claimant) {
        updates.claimant = {
          ...(existingCase.claimant ?? {}),
          ...body.claimant,
        };
      }

      const updated = await updateItem<CaseItem>(casePK(caseId), 'META', updates);
      await putEvent({
        PK: casePK(caseId),
        SK: `EVT#${nowIso}`,
        caseId,
        type: 'case_updated',
        details: { fields: Object.keys(body) },
        createdAt: nowIso,
      });

      console.log(JSON.stringify({ action: 'update_case', caseId }));
      return jsonResponse(200, { case: updated });
    }

    if (method === 'DELETE') {
      const s3Keys = await deleteCaseAndChildren(caseId);

      const documentsBucket = getDocumentsBucket();
      if (documentsBucket) {
        const listed = await s3Client.send(
          new ListObjectsV2Command({
            Bucket: documentsBucket,
            Prefix: `cases/${caseId}/`,
          }),
        );
        const prefixKeys = (listed.Contents ?? [])
          .map((obj) => obj.Key)
          .filter((key): key is string => Boolean(key));

        const allKeys = Array.from(new Set([...s3Keys, ...prefixKeys]));
        for (let i = 0; i < allKeys.length; i += 1000) {
          const batch = allKeys.slice(i, i + 1000);
          await s3Client.send(
            new DeleteObjectsCommand({
              Bucket: documentsBucket,
              Delete: {
                Objects: batch.map((Key) => ({ Key })),
                Quiet: true,
              },
            }),
          );
        }
      }

      console.log(JSON.stringify({ action: 'delete_case', caseId }));
      return jsonResponse(200, { deleted: true, caseId });
    }

    throw new HttpError(405, 'Method not allowed');
  } catch (err) {
    return handleError(err);
  }
};
