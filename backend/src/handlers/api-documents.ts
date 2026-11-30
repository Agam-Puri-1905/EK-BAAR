import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { ulid } from 'ulid';
import { z } from 'zod';
import { assertCaseOwnership, getCallerSub, HttpError, type AuthedApiEvent } from '../lib/auth';
import {
  casePK,
  docSK,
  getCaseDocument,
  listCaseDocuments,
  putDocument,
  putEvent,
  updateItem,
} from '../lib/db';
import { handleError, jsonResponse, parseBody } from '../lib/http';
import type { DocumentItem } from '../lib/types';

const getDocumentsBucket = (): string => process.env.DOCUMENTS_BUCKET ?? '';
const MAX_FILES_PER_REQUEST = 20;
const MAX_DOCS_PER_CASE = 25;
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const UPLOAD_URL_TTL_SECONDS = 300;

// Newer AWS SDK v3 releases add `x-amz-checksum-crc32=AAAAAA==` (the checksum of an EMPTY body)
// to presigned PUT URLs. S3 then rejects every real upload with a checksum mismatch, so only
// compute checksums when an operation actually requires one.
let s3Client = new S3Client({
  region: process.env.AWS_REGION ?? 'ap-southeast-2',
  requestChecksumCalculation: 'WHEN_REQUIRED',
});
let presignUrl = (client: S3Client, command: PutObjectCommand, expiresIn: number) =>
  getSignedUrl(client, command, { expiresIn });

export function setS3Client(client: S3Client): void {
  s3Client = client;
}

export function setPresigner(
  fn: (client: S3Client, command: PutObjectCommand, expiresIn: number) => Promise<string>,
): void {
  presignUrl = fn;
}

const uploadFileSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  contentType: z.enum(['image/jpeg', 'image/png']),
  sizeBytes: z.number().int().positive().max(MAX_FILE_BYTES),
});

const createUploadsSchema = z.object({
  files: z.array(uploadFileSchema).min(1).max(MAX_FILES_PER_REQUEST),
});

const patchDocumentSchema = z
  .object({
    status: z.enum(['confirmed', 'needs_review']).optional(),
    docType: z.string().trim().min(1).max(60).optional(),
    extracted: z.record(z.unknown()).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });

export const handler = async (event: AuthedApiEvent) => {
  try {
    const callerSub = getCallerSub(event);
    const method = event.requestContext.http.method.toUpperCase();
    const caseId = event.pathParameters?.caseId ?? event.pathParameters?.id;
    const docId = event.pathParameters?.docId;

    if (!caseId) {
      throw new HttpError(400, 'Missing caseId');
    }

    await assertCaseOwnership(caseId, callerSub);

    if (method === 'POST' && !docId) {
      const documentsBucket = getDocumentsBucket();
      if (!documentsBucket) {
        throw new HttpError(500, 'Documents bucket is not configured');
      }

      const body = parseBody(event, createUploadsSchema);
      const existingDocs = await listCaseDocuments(caseId);
      if (existingDocs.length + body.files.length > MAX_DOCS_PER_CASE) {
        throw new HttpError(400, `Maximum of ${MAX_DOCS_PER_CASE} documents allowed per case`);
      }

      const now = new Date();
      const uploads: Array<{
        docId: string;
        s3Key: string;
        uploadUrl: string;
        expiresInSeconds: number;
      }> = [];

      for (let i = 0; i < body.files.length; i++) {
        const file = body.files[i];
        const newDocId = ulid();
        const ext = file.contentType === 'image/png' ? 'png' : 'jpg';
        const s3Key = `cases/${caseId}/${newDocId}.${ext}`;
        const timestamp = new Date(now.getTime() + i).toISOString();

        const uploadUrl = await presignUrl(
          s3Client,
          new PutObjectCommand({
            Bucket: documentsBucket,
            Key: s3Key,
            ContentType: file.contentType,
          }),
          UPLOAD_URL_TTL_SECONDS,
        );

        const docItem: DocumentItem = {
          PK: casePK(caseId),
          SK: docSK(newDocId),
          docId: newDocId,
          caseId,
          s3Key,
          docType: 'unknown',
          status: 'uploaded',
          createdAt: timestamp,
          updatedAt: timestamp,
        };

        await putDocument(docItem);
        await putEvent({
          PK: casePK(caseId),
          SK: `EVT#${timestamp}`,
          caseId,
          type: 'doc_uploaded',
          details: { docId: newDocId },
          createdAt: timestamp,
        });

        uploads.push({
          docId: newDocId,
          s3Key,
          uploadUrl,
          expiresInSeconds: UPLOAD_URL_TTL_SECONDS,
        });
      }

      console.log(JSON.stringify({ action: 'create_uploads', caseId, count: uploads.length }));
      return jsonResponse(201, { uploads });
    }

    if (method === 'GET' && !docId) {
      const documents = await listCaseDocuments(caseId);
      console.log(JSON.stringify({ action: 'list_documents', caseId, count: documents.length }));
      return jsonResponse(200, { documents });
    }

    if (method === 'PATCH' && docId) {
      const existingDoc = await getCaseDocument(caseId, docId);
      if (!existingDoc) {
        throw new HttpError(404, 'Document not found');
      }

      const body = parseBody(event, patchDocumentSchema);
      const nowIso = new Date().toISOString();

      const updates: Record<string, unknown> = {
        updatedAt: nowIso,
      };
      if (body.status) updates.status = body.status;
      if (body.docType) updates.docType = body.docType;
      if (body.extracted) {
        updates.extracted = {
          ...(existingDoc.extracted ?? {}),
          ...body.extracted,
        };
      }

      const updated = await updateItem<DocumentItem>(casePK(caseId), docSK(docId), updates);

      await putEvent({
        PK: casePK(caseId),
        SK: `EVT#${nowIso}`,
        caseId,
        type: 'doc_updated',
        details: { docId, status: body.status ?? existingDoc.status },
        createdAt: nowIso,
      });

      console.log(JSON.stringify({ action: 'update_document', caseId, docId }));
      return jsonResponse(200, { document: updated });
    }

    throw new HttpError(405, 'Method not allowed');
  } catch (err) {
    return handleError(err);
  }
};
