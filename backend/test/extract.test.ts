import * as fs from 'fs';
import * as path from 'path';
import { beforeEach, describe, expect, it } from 'vitest';
import type { BedrockRuntimeClient } from '@aws-sdk/client-bedrock-runtime';
import type { S3Client } from '@aws-sdk/client-s3';
import {
  extractDocumentFromBytes,
  extractDocumentFromS3,
  extractionSchema,
  loadExtractPrompt,
  setBedrockClient,
  setS3Client,
} from '../src/lib/bedrock';

const FIXTURES_DIR = path.resolve(__dirname, '../../fixtures');
const EXPECTED_DIR = path.join(FIXTURES_DIR, 'expected');

const FIXTURE_PAIRS = [
  { img: '01-passbook-nominee.jpg', expected: '01-passbook-nominee.json' },
  { img: '02-passbook-survivor.jpg', expected: '02-passbook-survivor.json' },
  { img: '03-fd-receipt.jpg', expected: '03-fd-receipt.json' },
  { img: '04-lic-bond.jpg', expected: '04-lic-bond.json' },
  { img: '05-epf-slip.jpg', expected: '05-epf-slip.json' },
  { img: '06-death-certificate.jpg', expected: '06-death-certificate.json' },
  { img: '07-ration-card.jpg', expected: '07-ration-card.json' },
  { img: '08-blurry-passbook.jpg', expected: '08-blurry-passbook.json' },
  { img: '09-electricity-bill.jpg', expected: '09-electricity-bill.json' },
];

describe('bedrock document extraction and fixtures', () => {
  let capturedCommands: Array<{
    constructorName: string;
    input: Record<string, unknown>;
  }>;

  beforeEach(() => {
    capturedCommands = [];
    delete process.env.BEDROCK_MODEL_ID;
  });

  it('loads extract.md prompt containing the required rules', () => {
    const prompt = loadExtractPrompt();
    expect(prompt).toContain('Return **only** the JSON object below');
    expect(prompt).toContain('last 4 digits');
    expect(prompt).toContain('0.6');
    expect(prompt).toContain('unknown');
    expect(prompt).toContain('one short, evidence-based reason');
  });

  it.each(FIXTURE_PAIRS)(
    'processes fixture $img via S3 + Bedrock Converse and matches $expected',
    async ({ img, expected }) => {
      const imageBytes = new Uint8Array(fs.readFileSync(path.join(FIXTURES_DIR, img)));
      const expectedJson = JSON.parse(fs.readFileSync(path.join(EXPECTED_DIR, expected), 'utf8'));

      // Verify expected fixture itself satisfies the exact Zod schema
      expect(extractionSchema.safeParse(expectedJson).success).toBe(true);

      const mockS3 = {
        send: async (cmd: { input: { Bucket: string; Key: string } }) => {
          expect(cmd.input.Bucket).toBe('ek-baar-uploads');
          expect(cmd.input.Key).toBe(`cases/c1/${img}`);
          return {
            ContentType: 'image/jpeg',
            Body: {
              transformToByteArray: async () => imageBytes,
            },
          };
        },
      } as unknown as S3Client;

      const mockBedrock = {
        send: async (cmd: { constructor: { name: string }; input: Record<string, unknown> }) => {
          capturedCommands.push({
            constructorName: cmd.constructor.name,
            input: cmd.input,
          });
          return {
            output: {
              message: {
                content: [{ text: JSON.stringify(expectedJson) }],
              },
            },
          };
        },
      } as unknown as BedrockRuntimeClient;

      setS3Client(mockS3);
      setBedrockClient(mockBedrock);

      const outcome = await extractDocumentFromS3('ek-baar-uploads', `cases/c1/${img}`);

      expect(capturedCommands).toHaveLength(1);
      expect(capturedCommands[0].constructorName).toBe('ConverseCommand');
      expect(capturedCommands[0].input.modelId).toBe('apac.amazon.nova-lite-v1:0');

      const messages = capturedCommands[0].input.messages as Array<{
        role: string;
        content: Array<{
          text?: string;
          image?: { format: string; source: { bytes: Uint8Array } };
        }>;
      }>;
      expect(messages[0].content[0].text).toBe(loadExtractPrompt());
      expect(messages[0].content[1].image?.format).toBe('jpeg');
      expect(messages[0].content[1].image?.source.bytes).toEqual(imageBytes);

      if (img === '08-blurry-passbook.jpg') {
        expect(outcome.status).toBe('needs_review');
      } else {
        expect(outcome.status).toBe('read');
      }

      if ('data' in outcome) {
        expect(outcome.data).toEqual(expectedJson);
      } else {
        throw new Error('Expected parsed data on fixture');
      }
    },
  );

  it('strips leaked 6+ consecutive digits returned by Bedrock and parses fenced JSON', async () => {
    const leakyPayload = JSON.parse(
      fs.readFileSync(path.join(EXPECTED_DIR, '01-passbook-nominee.json'), 'utf8'),
    );
    leakyPayload.identifierLast4 = '123456789012';
    leakyPayload.notes = 'Leaked Aadhaar 998877665544 in footer';

    const mockBedrock = {
      send: async () => ({
        output: {
          message: {
            content: [{ text: `\`\`\`json\n${JSON.stringify(leakyPayload)}\n\`\`\`` }],
          },
        },
      }),
    } as unknown as BedrockRuntimeClient;

    setBedrockClient(mockBedrock);

    const sampleBytes = new Uint8Array(
      fs.readFileSync(path.join(FIXTURES_DIR, '01-passbook-nominee.jpg')),
    );
    const outcome = await extractDocumentFromBytes(sampleBytes, 'jpeg');

    expect(outcome.status).toBe('read');
    if ('data' in outcome) {
      expect(outcome.data.identifierLast4).toBe('XXXXXXXX9012');
      expect(outcome.data.notes).toBe('Leaked Aadhaar XXXXXXXX5544 in footer');
      expect(outcome.data.institution.ifsc).toBe('SAHY0000101');
      expect(outcome.data.amounts[0].value).toBe(245000);
      expect(
        JSON.stringify({
          identifierLast4: outcome.data.identifierLast4,
          holderNames: outcome.data.holderNames,
          nominee: outcome.data.nominee,
          deathCertificate: outcome.data.deathCertificate,
          notes: outcome.data.notes,
        }),
      ).not.toMatch(/\d{6,}/);
    } else {
      throw new Error('Expected parsed data');
    }
  });

  it('tolerates prose around JSON, null fields, and non-canonical identifierKind values', async () => {
    const noisyPayload = {
      docType: 'bank_passbook',
      confidence: 0.91,
      language: null,
      institution: { name: 'State Bank of India', branch: null, ifsc: null },
      holderNames: ['Asha Verma', null],
      identifierLast4: '5678',
      identifierKind: 'account_number',
      nominee: { printed: 'yes', name: null },
      jointHolders: null,
      amounts: null,
      dates: null,
      deathCertificate: null,
      notes: null,
    };

    const mockBedrock = {
      send: async () => ({
        output: {
          message: {
            content: [
              {
                text: `Here is the extracted JSON:\n\`\`\`json\n${JSON.stringify(noisyPayload)}\n\`\`\`\nHope this helps!`,
              },
            ],
          },
        },
      }),
    } as unknown as BedrockRuntimeClient;

    setBedrockClient(mockBedrock);

    const sampleBytes = new Uint8Array(
      fs.readFileSync(path.join(FIXTURES_DIR, '01-passbook-nominee.jpg')),
    );
    const outcome = await extractDocumentFromBytes(sampleBytes, 'jpeg');

    expect(outcome.status).toBe('read');
    if ('data' in outcome) {
      expect(outcome.data.institution).toEqual({
        name: 'State Bank of India',
        branch: '',
        ifsc: '',
      });
      expect(outcome.data.holderNames).toEqual(['Asha Verma']);
      expect(outcome.data.identifierKind).toBe('account');
      expect(outcome.data.nominee).toEqual({ printed: 'yes', name: '' });
      expect(outcome.data.jointHolders).toBe('unclear');
      expect(outcome.data.amounts).toEqual([]);
      expect(outcome.data.dates).toEqual([]);
      expect(outcome.data.deathCertificate).toEqual({
        name: '',
        dateOfDeath: '',
        registrationNo: '',
      });
      expect(outcome.data.notes).toBe('');
    } else {
      throw new Error('Expected parsed data');
    }
  });

  it('retries once when Bedrock returns invalid JSON and succeeds on second attempt', async () => {
    const validPayload = fs.readFileSync(path.join(EXPECTED_DIR, '05-epf-slip.json'), 'utf8');
    let calls = 0;

    const mockBedrock = {
      send: async () => {
        calls += 1;
        return {
          output: {
            message: {
              content: [{ text: calls === 1 ? 'not valid json {' : validPayload }],
            },
          },
        };
      },
    } as unknown as BedrockRuntimeClient;

    setBedrockClient(mockBedrock);

    const sampleBytes = new Uint8Array(fs.readFileSync(path.join(FIXTURES_DIR, '05-epf-slip.jpg')));
    const outcome = await extractDocumentFromBytes(sampleBytes, 'jpeg');

    expect(calls).toBe(2);
    expect(outcome.status).toBe('read');
    if ('data' in outcome) {
      expect(outcome.data.docType).toBe('epf_slip');
    } else {
      throw new Error('Expected parsed data after retry');
    }
  });

  it('returns { status: "needs_review", raw } after retry fails on invalid JSON or schema mismatch', async () => {
    let calls = 0;

    const mockBedrock = {
      send: async () => {
        calls += 1;
        return {
          output: {
            message: {
              content: [
                {
                  text:
                    calls === 1
                      ? '{"docType": "invalid_type"}'
                      : 'Still broken output with acct 123456789012',
                },
              ],
            },
          },
        };
      },
    } as unknown as BedrockRuntimeClient;

    setBedrockClient(mockBedrock);

    const sampleBytes = new Uint8Array(
      fs.readFileSync(path.join(FIXTURES_DIR, '08-blurry-passbook.jpg')),
    );
    const outcome = await extractDocumentFromBytes(sampleBytes, 'jpeg');

    expect(calls).toBe(2);
    expect(outcome).toEqual({
      status: 'needs_review',
      raw: 'Still broken output with acct XXXXXXXX9012',
    });
  });
});
