import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { PollyClient, SynthesizeSpeechCommand } from '@aws-sdk/client-polly';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { z } from 'zod';
import type { AuthedApiEvent } from '../lib/auth';

const s3 = new S3Client({});
const polly = new PollyClient({});

const schema = z.object({
  text: z.string().min(1).max(1500),
  language: z.enum(['en', 'hi']),
});

export const handler = async (event: AuthedApiEvent) => {
  try {
    const callerSub = event.requestContext?.authorizer?.jwt?.claims?.sub;
    if (typeof callerSub !== 'string' || callerSub.trim().length === 0) {
      return {
        statusCode: 401,
        body: JSON.stringify({ error: 'Unauthorized' }),
        headers: { 'Content-Type': 'application/json' },
      };
    }

    const body = JSON.parse(event.body ?? '{}');
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return {
        statusCode: 400,
        body: JSON.stringify({ error: 'Validation failed' }),
        headers: { 'Content-Type': 'application/json' },
      };
    }

    const { text, language } = parsed.data;

    // Log only the audio id and status — never the text
    const audioId = crypto.randomUUID();
    const mp3Key = `speech/${callerSub}/${audioId}.mp3`;

    const synthCmd = new SynthesizeSpeechCommand({
      OutputFormat: 'mp3',
      Text: text,
      VoiceId: language === 'hi' ? 'Kajal' : 'Aditi',
      // Aditi (Indian English) is standard-only in ap-southeast-2; Kajal supports neural Hindi.
      Engine: language === 'hi' ? 'neural' : 'standard',
      LanguageCode: language === 'hi' ? 'hi-IN' : 'en-IN',
    });

    const synthResult = await polly.send(synthCmd);

    // Convert the AudioStream to a Buffer using transformToByteArray
    const buffer = await synthResult.AudioStream!.transformToByteArray();

    // Store the MP3 in S3 under speech/<sub>/<id>.mp3
    await s3.send(
      new PutObjectCommand({
        Bucket: process.env.UPLOADS_BUCKET ?? 'ek-baar-uploads',
        Key: mp3Key,
        Body: buffer,
        ContentType: 'audio/mpeg',
      }),
    );

    // Generate a presigned URL valid for 10 minutes using getSignedUrl
    const getObjectCmd = new GetObjectCommand({
      Bucket: process.env.UPLOADS_BUCKET ?? 'ek-baar-uploads',
      Key: mp3Key,
    });

    const audioUrl = await getSignedUrl(s3, getObjectCmd, { expiresIn: 600 });

    // Log only the audio id and status — never the text
    console.log(`/speech: audioId=${audioId}, status=ready`);

    return {
      statusCode: 200,
      body: JSON.stringify({ audioUrl }),
      headers: { 'Content-Type': 'application/json' },
    };
  } catch (err) {
    const error = err instanceof Error ? err : new Error('Unknown error');
    console.error('/speech error', error.message);
    return {
      statusCode: 500,
      body: JSON.stringify({ error: error.message }),
      headers: { 'Content-Type': 'application/json' },
    };
  }
};