import * as fs from 'fs';
import * as path from 'path';
import {
  BedrockRuntimeClient,
  ConverseCommand,
  type ContentBlock,
} from '@aws-sdk/client-bedrock-runtime';
import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { z } from 'zod';
import { deepMask } from './mask';

export const DOC_TYPES = [
  'bank_passbook',
  'bank_statement',
  'fd_receipt',
  'rd_receipt',
  'locker_agreement',
  'lic_bond',
  'lic_premium_receipt',
  'epf_slip',
  'ppo',
  'pension_slip',
  'mutual_fund_statement',
  'share_certificate',
  'demat_statement',
  'death_certificate',
  'lpg_connection',
  'electricity_bill',
  'ration_card',
  'vehicle_rc',
  'pan_card',
  'aadhaar_card',
  'other',
  'unknown',
] as const;

const IDENTIFIER_KINDS = [
  'account',
  'policy',
  'uan',
  'ppo',
  'folio',
  'consumer',
  'card',
  'rc',
  'certificate',
  '',
] as const;

const IDENTIFIER_KIND_SET = new Set<string>(IDENTIFIER_KINDS);

function normalizeIdentifierKind(val: unknown): (typeof IDENTIFIER_KINDS)[number] {
  if (typeof val !== 'string') return '';
  const cleaned = val.trim().toLowerCase();
  if (IDENTIFIER_KIND_SET.has(cleaned)) return cleaned as (typeof IDENTIFIER_KINDS)[number];
  if (cleaned.includes('account')) return 'account';
  if (cleaned.includes('policy')) return 'policy';
  if (cleaned.includes('uan')) return 'uan';
  if (cleaned.includes('ppo')) return 'ppo';
  if (cleaned.includes('folio')) return 'folio';
  if (cleaned.includes('consumer')) return 'consumer';
  if (cleaned.includes('pan') || cleaned.includes('aadhaar') || cleaned.includes('card')) {
    return 'card';
  }
  if (cleaned.includes('rc') || cleaned.includes('vehicle')) return 'rc';
  if (cleaned.includes('cert')) return 'certificate';
  return '';
}

function nullableString(fallback = '') {
  return z
    .string()
    .nullish()
    .transform((v) => v ?? fallback);
}

export const extractionSchema = z.object({
  docType: z.enum(DOC_TYPES),
  confidence: z.coerce.number().min(0).max(1),
  language: z
    .enum(['en', 'hi', 'mixed', 'other'])
    .nullish()
    .transform((v) => v ?? 'en'),
  institution: z
    .object({
      name: nullableString(),
      branch: nullableString(),
      ifsc: nullableString(),
    })
    .nullish()
    .transform((v) => v ?? { name: '', branch: '', ifsc: '' }),
  holderNames: z
    .array(z.string().nullish().transform((v) => v ?? ''))
    .nullish()
    .transform((v) => (v ?? []).filter((n) => n.length > 0)),
  identifierLast4: nullableString(),
  identifierKind: z.unknown().transform(normalizeIdentifierKind),
  nominee: z
    .object({
      printed: z
        .enum(['yes', 'no', 'unclear'])
        .nullish()
        .transform((v) => v ?? 'unclear'),
      name: nullableString(),
    })
    .nullish()
    .transform((v) => v ?? { printed: 'unclear' as const, name: '' }),
  jointHolders: z
    .enum(['yes', 'no', 'unclear'])
    .nullish()
    .transform((v) => v ?? 'unclear'),
  amounts: z
    .array(
      z.object({
        label: nullableString(),
        value: z.coerce.number().nullish().transform((v) => v ?? 0),
        currency: nullableString('INR'),
      }),
    )
    .nullish()
    .transform((v) => v ?? []),
  dates: z
    .array(
      z.object({
        label: nullableString(),
        value: nullableString(),
      }),
    )
    .nullish()
    .transform((v) => v ?? []),
  deathCertificate: z
    .object({
      name: nullableString(),
      dateOfDeath: nullableString(),
      registrationNo: nullableString(),
    })
    .nullish()
    .transform((v) => v ?? { name: '', dateOfDeath: '', registrationNo: '' }),
  notes: nullableString(),
});

export type ExtractionResult = z.infer<typeof extractionSchema>;

export type ExtractOutcome =
  | {
      status: 'read' | 'needs_review';
      data: ExtractionResult;
    }
  | {
      status: 'needs_review';
      raw: string;
      /** True when the S3 object for this document does not exist (upload never completed or expired). */
      fileMissing?: boolean;
    };

let bedrockClient = new BedrockRuntimeClient({
  region: process.env.BEDROCK_REGION ?? process.env.AWS_REGION ?? 'ap-southeast-2',
});

let s3Client = new S3Client({
  region: process.env.AWS_REGION ?? 'ap-southeast-2',
});

export function setBedrockClient(client: BedrockRuntimeClient): void {
  bedrockClient = client;
}

export function setS3Client(client: S3Client): void {
  s3Client = client;
}

const FALLBACK_EXTRACT_PROMPT = `# Document Extraction Prompt

You are a document reading assistant for Ek Baar, an app that helps Indian families claim financial assets after a death.

You will receive a photograph of a financial document. Extract the information into the JSON schema below.

## Rules

1. Return **only** the JSON object below. Use empty strings when a field is not visible; never guess.
2. Output **only the last 4 digits** of any account, policy, UAN, PAN, or Aadhaar number.
3. Set \`confidence\` below \`0.6\` if the photo is blurry, cut off, or not a financial document.
4. If the document is not a listed type, return \`docType: "unknown"\`.
5. In \`notes\`, give one short, evidence-based reason when the document is unsupported, unclear, or a required detail is not visible. Do not guess; use an empty string when there is no useful observation.

## Output Schema

\`\`\`json
{
  "docType": "bank_passbook | bank_statement | fd_receipt | rd_receipt | locker_agreement | lic_bond | lic_premium_receipt | epf_slip | ppo | pension_slip | mutual_fund_statement | share_certificate | demat_statement | death_certificate | lpg_connection | electricity_bill | ration_card | vehicle_rc | pan_card | aadhaar_card | other | unknown",
  "confidence": 0.0,
  "language": "en | hi | mixed | other",
  "institution": {
    "name": "",
    "branch": "",
    "ifsc": ""
  },
  "holderNames": [""],
  "identifierLast4": "",
  "identifierKind": "account | policy | uan | ppo | folio | consumer | card | rc | certificate",
  "nominee": {
    "printed": "yes | no | unclear",
    "name": ""
  },
  "jointHolders": "yes | no | unclear",
  "amounts": [
    {
      "label": "",
      "value": 0,
      "currency": "INR"
    }
  ],
  "dates": [
    {
      "label": "",
      "value": "YYYY-MM-DD"
    }
  ],
  "deathCertificate": {
    "name": "",
    "dateOfDeath": "",
    "registrationNo": ""
  },
  "notes": "anything uncertain, in one line"
}
\`\`\``;

export function loadExtractPrompt(): string {
  const candidates = [
    path.resolve(__dirname, '../prompts/extract.md'),
    path.resolve(process.cwd(), 'src/prompts/extract.md'),
    path.resolve(process.cwd(), 'backend/src/prompts/extract.md'),
  ];

  for (const filePath of candidates) {
    if (fs.existsSync(filePath)) {
      return fs.readFileSync(filePath, 'utf8');
    }
  }

  return FALLBACK_EXTRACT_PROMPT;
}

function extractJsonText(text: string): string {
  const trimmed = text.trim();
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenceMatch) {
    return fenceMatch[1].trim();
  }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

function tryParseExtraction(rawText: string): ExtractionResult | null {
  try {
    const cleaned = extractJsonText(rawText);
    const jsonValue: unknown = JSON.parse(cleaned);
    const parsed = extractionSchema.safeParse(jsonValue);
    if (!parsed.success) {
      return null;
    }
    return deepMask(parsed.data);
  } catch {
    return null;
  }
}

export function inferImageFormat(s3Key: string, contentType?: string): 'jpeg' | 'png' {
  if (contentType === 'image/png' || s3Key.toLowerCase().endsWith('.png')) {
    return 'png';
  }
  return 'jpeg';
}

export async function fetchImageFromS3(
  bucket: string,
  key: string,
): Promise<{ bytes: Uint8Array; format: 'jpeg' | 'png' }> {
  const res = await s3Client.send(
    new GetObjectCommand({
      Bucket: bucket,
      Key: key,
    }),
  );

  if (!res.Body) {
    throw new Error(`Empty S3 body for key: ${key}`);
  }

  const bytes = await res.Body.transformToByteArray();
  const format = inferImageFormat(key, res.ContentType);
  return { bytes, format };
}

async function callBedrockConverse(
  prompt: string,
  imageBytes?: Uint8Array,
  imageFormat: 'jpeg' | 'png' = 'jpeg',
  modelId: string = process.env.BEDROCK_MODEL_ID ?? 'apac.amazon.nova-lite-v1:0',
): Promise<string> {
  // 1. Text-only calls (route explanations): use DeepSeek if DEEPSEEK_API_KEY is set
  const deepseekApiKey = process.env.DEEPSEEK_API_KEY;
  if (!imageBytes && deepseekApiKey) {
    const res = await fetch('https://api.deepseek.com/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${deepseekApiKey}`,
      },
      body: JSON.stringify({
        model: process.env.DEEPSEEK_MODEL_ID ?? 'deepseek-chat',
        messages: [{ role: 'user', content: prompt }],
        max_tokens: 1500,
      }),
    });

    if (!res.ok) {
      throw new Error(`DeepSeek API error (${res.status}): ${await res.text()}`);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return (data.choices?.[0]?.message?.content ?? '').trim();
  }

  // 2. Multimodal document image extraction (and fallback text): use Gemini if GEMINI_API_KEY is set
  const geminiApiKey = process.env.GEMINI_API_KEY;
  if (geminiApiKey) {
    const geminiModel = process.env.GEMINI_MODEL_ID ?? 'gemini-3.5-flash-lite';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent?key=${geminiApiKey}`;

    const parts: Array<Record<string, unknown>> = [{ text: prompt }];
    if (imageBytes) {
      parts.push({
        inlineData: {
          mimeType: imageFormat === 'png' ? 'image/png' : 'image/jpeg',
          data: Buffer.from(imageBytes).toString('base64'),
        },
      });
    }

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: {
          maxOutputTokens: 2048,
          ...(imageBytes ? { responseMimeType: 'application/json' } : {}),
        },
      }),
    });

    if (!res.ok) {
      throw new Error(`Gemini API error (${res.status}): ${await res.text()}`);
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    return (data.candidates?.[0]?.content?.parts ?? [])
      .map((p) => p.text ?? '')
      .join('')
      .trim();
  }

  // 3. Default AWS Bedrock fallback (used by local Vitest unit tests when API keys are unset)
  const content: ContentBlock[] = [{ text: prompt }];

  if (imageBytes) {
    content.push({
      image: {
        format: imageFormat,
        source: { bytes: imageBytes },
      },
    });
  }

  const response = await bedrockClient.send(
    new ConverseCommand({
      modelId,
      messages: [
        {
          role: 'user',
          content,
        },
      ],
      inferenceConfig: {
        temperature: 0,
        maxTokens: 1500,
      },
    }),
  );

  const outputBlocks = response.output?.message?.content ?? [];
  const textParts = outputBlocks
    .map((block) => ('text' in block && typeof block.text === 'string' ? block.text : ''))
    .filter(Boolean);

  return textParts.join('\n').trim();
}
/**
 * Extract structured document fields from image bytes using Amazon Nova Lite via
 * Bedrock Converse API. Validates strictly with Zod, retries once on invalid JSON,
 * masks 6+ digit runs via deepMask, and returns `needs_review` if still invalid or
 * confidence < 0.6.
 */
export async function extractDocumentFromBytes(
  imageBytes: Uint8Array,
  imageFormat: 'jpeg' | 'png' = 'jpeg',
  prompt: string = loadExtractPrompt(),
): Promise<ExtractOutcome> {
  const firstRaw = await callBedrockConverse(prompt, imageBytes, imageFormat);
  const firstParsed = tryParseExtraction(firstRaw);

  if (firstParsed) {
    return {
      status: firstParsed.confidence < 0.6 ? 'needs_review' : 'read',
      data: firstParsed,
    };
  }

  // Retry once on invalid JSON / schema mismatch
  const retryRaw = await callBedrockConverse(prompt, imageBytes, imageFormat);
  const retryParsed = tryParseExtraction(retryRaw);

  if (retryParsed) {
    return {
      status: retryParsed.confidence < 0.6 ? 'needs_review' : 'read',
      data: retryParsed,
    };
  }

  return {
    status: 'needs_review',
    raw: deepMask(retryRaw),
  };
}

/**
 * Fetch document image from S3 and run Bedrock extraction.
 */
export async function extractDocumentFromS3(
  bucket: string,
  s3Key: string,
): Promise<ExtractOutcome> {
  const { bytes, format } = await fetchImageFromS3(bucket, s3Key);
  return extractDocumentFromBytes(bytes, format);
}

/**
 * Plain-text helper via Bedrock Converse API (for route explanations).
 */
export async function converseText(
  prompt: string,
  modelId: string = process.env.BEDROCK_TEXT_MODEL_ID ??
    process.env.BEDROCK_MODEL_ID ??
    'apac.amazon.nova-lite-v1:0',
): Promise<string> {
  return callBedrockConverse(prompt, undefined, 'jpeg', modelId);
}
