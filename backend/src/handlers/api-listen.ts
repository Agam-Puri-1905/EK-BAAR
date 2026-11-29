import type { APIGatewayProxyHandlerV2 } from 'aws-lambda';
import { S3Client, PutObjectCommand, GeneratePresignedUrlCommand } from '@aws-sdk/client-s3';
import { PollyClient, SynthesizeSpeechCommand } from '@aws-sdk/client-polly';
import { v4 as uuidv4 } from 'uuid';

const s3 = new S3Client({});
const polly = new PollyClient({});

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  try {
    const body = JSON.parse(event.body ?? '{}');
    const { text, language } = body as { text: string; language: 'en' | 'hi' };
    if (!text) {
      return {
        statusCode: 400,
        body: JSON.stringify({ error: 'text required' }),
        headers: { 'Content-Type': 'application/json' },
      };
    }
    const audioId = uuidv4();
    const mp3Key = `speech/${audioId}.mp3`;
    // Synthesize speech using Amazon Polly
    const synthCmd = new SynthesizeSpeechCommand({
      OutputFormat: 'mp3',
      Text: text.slice(0, 1500),
      VoiceId: language === 'hi' ? 'Aditi' : 'Naveen',
      LanguageCode: language === 'hi' ? 'hi-IN' : 'en-IN',
    });
    const synthResult = await polly.send(synthCmd);
    // Convert the AudioStream to a Buffer
    const buffer = await new Promise<Buffer>((resolve, reject) => {
      const chunks: Buffer[] = [];
      synthResult.AudioStream!.on('data', (chunk: Buffer) => chunks.push(chunk));
      synthResult.AudioStream!.on('error', reject);
      synthResult.AudioStream!.on('end', () => resolve(Buffer.concat(chunks)));
    });
    // Store the MP3 in S3
    await s3.send(new PutObjectCommand({
      Bucket: process.env.UPLOADS_BUCKET ?? 'ek-baar-uploads',
      Key: mp3Key,
      Body: buffer,
      ContentType: 'audio/mpeg',
    }));
    // Generate a presigned URL valid for 10 minutes
    const presignCmd = new GeneratePresignedUrlCommand({
      Bucket: process.env.UPLOADS_BUCKET ?? 'ek-baar-uploads',
      Key: mp3Key,
      ExpiresIn: 600, // 10 minutes
    });
    const url = await s3.send(presignCmd);
    return {
      statusCode: 200,
      body: JSON.stringify({ audioUrl: url }),
      headers: { 'Content-Type': 'application/json' },
    };
  } catch (err: any) {
    console.error('/speech error', err);
    return {
      statusCode: 500,
      body: JSON.stringify({ error: err.message }),
      headers: { 'Content-Type': 'application/json' },
    };
  }
};
