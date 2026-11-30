import type { S3Client } from '@aws-sdk/client-s3';
import { describe, expect, it } from 'vitest';
import { setS3Client } from '../src/lib/bedrock';
import { handler } from '../src/handlers/sfn-extract';

describe('sfn-extract with a missing S3 object', () => {
  it('returns a fileMissing outcome instead of crashing the pipeline', async () => {
    process.env.DOCUMENTS_BUCKET = 'test-bucket';
    setS3Client({
      send: async () => {
        const err = new Error('The specified key does not exist.');
        err.name = 'NoSuchKey';
        throw err;
      },
    } as unknown as S3Client);

    const out = await handler({ caseId: 'c1', docId: 'd1', s3Key: 'cases/c1/d1.jpg' });
    expect(out.outcome).toMatchObject({ status: 'needs_review', fileMissing: true });
  });

  it('still throws on unrelated errors so Step Functions can retry', async () => {
    process.env.DOCUMENTS_BUCKET = 'test-bucket';
    setS3Client({
      send: async () => {
        throw new Error('boom');
      },
    } as unknown as S3Client);
    await expect(handler({ caseId: 'c1', docId: 'd1', s3Key: 'k.jpg' })).rejects.toThrow('boom');
  });
});
