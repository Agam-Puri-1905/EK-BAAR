import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  BatchWriteCommand,
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import type { UpdateCommandInput } from '@aws-sdk/lib-dynamodb';
import { deepMask } from './mask';
import type { AssetItem, CaseItem, DocumentItem, EventItem } from './types';

const TABLE_NAME = process.env.TABLE_NAME ?? 'EkBaar';
const CASE_TTL_DAYS = 180;

const rawClient = new DynamoDBClient({
  region: process.env.AWS_REGION ?? 'ap-southeast-2',
});

let ddbClient = DynamoDBDocumentClient.from(rawClient, {
  marshallOptions: { removeUndefinedValues: true },
});

/** Allow injecting a mock DynamoDBDocumentClient in tests. */
export function setDdbClient(client: DynamoDBDocumentClient): void {
  ddbClient = client;
}

export function getDdbClient(): DynamoDBDocumentClient {
  return ddbClient;
}

export const casePK = (caseId: string): `CASE#${string}` => `CASE#${caseId}`;
export const docSK = (docId: string): `DOC#${string}` => `DOC#${docId}`;
export const assetSK = (assetId: string): `ASSET#${string}` => `ASSET#${assetId}`;
export const evtSK = (isoTime: string): `EVT#${string}` => `EVT#${isoTime}`;
export const userGSI1PK = (sub: string): `USER#${string}` => `USER#${sub}`;

/** Compute DynamoDB TTL epoch seconds (180 days from reference date). */
export function computeExpiresAt(from: Date = new Date(), days: number = CASE_TTL_DAYS): number {
  return Math.floor(from.getTime() / 1000) + days * 24 * 60 * 60;
}

/** Put a masked item into the table. */
export async function putItem(item: Record<string, unknown>): Promise<void> {
  const safeItem = deepMask(item);
  await ddbClient.send(
    new PutCommand({
      TableName: TABLE_NAME,
      Item: safeItem,
    }),
  );
}

/** Get a single item by PK + SK. */
export async function getItem<T = Record<string, unknown>>(
  pk: string,
  sk: string,
): Promise<T | undefined> {
  const result = await ddbClient.send(
    new GetCommand({
      TableName: TABLE_NAME,
      Key: { PK: pk, SK: sk },
    }),
  );
  return result.Item as T | undefined;
}

/** Query items sharing the same PK, optionally filtered by SK prefix. */
export async function queryByPK<T = Record<string, unknown>>(
  pk: string,
  skPrefix?: string,
): Promise<T[]> {
  const result = await ddbClient.send(
    new QueryCommand({
      TableName: TABLE_NAME,
      KeyConditionExpression: skPrefix ? 'PK = :pk AND begins_with(SK, :prefix)' : 'PK = :pk',
      ExpressionAttributeValues: skPrefix ? { ':pk': pk, ':prefix': skPrefix } : { ':pk': pk },
    }),
  );
  return (result.Items ?? []) as T[];
}

/** Query GSI1 by GSI1PK. */
export async function queryGSI1<T = Record<string, unknown>>(gsi1pk: string): Promise<T[]> {
  const result = await ddbClient.send(
    new QueryCommand({
      TableName: TABLE_NAME,
      IndexName: 'GSI1',
      KeyConditionExpression: 'GSI1PK = :pk',
      ExpressionAttributeValues: { ':pk': gsi1pk },
    }),
  );
  return (result.Items ?? []) as T[];
}

/** Delete an item by PK + SK. */
export async function deleteItem(pk: string, sk: string): Promise<void> {
  await ddbClient.send(
    new DeleteCommand({
      TableName: TABLE_NAME,
      Key: { PK: pk, SK: sk },
    }),
  );
}

/** Update specific attributes on an item, masking string values first. */
export async function updateItem<T = Record<string, unknown>>(
  pk: string,
  sk: string,
  updates: Record<string, unknown>,
): Promise<T | undefined> {
  const safeUpdates = deepMask(updates);
  const keys = Object.keys(safeUpdates).filter((k) => safeUpdates[k] !== undefined);
  if (keys.length === 0) return undefined;

  const expressionParts: string[] = [];
  const expressionValues: Record<string, unknown> = {};
  const expressionNames: Record<string, string> = {};

  keys.forEach((key, i) => {
    const attrAlias = `#attr${i}`;
    const valAlias = `:val${i}`;
    expressionParts.push(`${attrAlias} = ${valAlias}`);
    expressionNames[attrAlias] = key;
    expressionValues[valAlias] = safeUpdates[key];
  });

  const params: UpdateCommandInput = {
    TableName: TABLE_NAME,
    Key: { PK: pk, SK: sk },
    UpdateExpression: `SET ${expressionParts.join(', ')}`,
    ExpressionAttributeNames: expressionNames,
    ExpressionAttributeValues: expressionValues,
    ReturnValues: 'ALL_NEW',
  };

  const result = await ddbClient.send(new UpdateCommand(params));
  return result.Attributes as T | undefined;
}

// ─── Typed Domain Helpers ────────────────────────────────────────────────────

export async function getCaseMeta(caseId: string): Promise<CaseItem | undefined> {
  return getItem<CaseItem>(casePK(caseId), 'META');
}

export async function listUserCases(sub: string): Promise<CaseItem[]> {
  return queryGSI1<CaseItem>(userGSI1PK(sub));
}

export async function putCase(item: CaseItem): Promise<void> {
  await putItem(item as unknown as Record<string, unknown>);
}

export async function putDocument(item: DocumentItem): Promise<void> {
  await putItem(item as unknown as Record<string, unknown>);
}

export async function listCaseDocuments(caseId: string): Promise<DocumentItem[]> {
  return queryByPK<DocumentItem>(casePK(caseId), 'DOC#');
}

export async function getCaseDocument(
  caseId: string,
  docId: string,
): Promise<DocumentItem | undefined> {
  return getItem<DocumentItem>(casePK(caseId), docSK(docId));
}

export async function putAsset(item: AssetItem): Promise<void> {
  await putItem(item as unknown as Record<string, unknown>);
}

export async function listCaseAssets(caseId: string): Promise<AssetItem[]> {
  return queryByPK<AssetItem>(casePK(caseId), 'ASSET#');
}

export async function getCaseAsset(
  caseId: string,
  assetId: string,
): Promise<AssetItem | undefined> {
  return getItem<AssetItem>(casePK(caseId), assetSK(assetId));
}

export async function putEvent(item: EventItem): Promise<void> {
  await putItem(item as unknown as Record<string, unknown>);
}

export async function getCaseBundle(caseId: string): Promise<{
  caseItem: CaseItem | undefined;
  documents: DocumentItem[];
  assets: AssetItem[];
  events: EventItem[];
}> {
  const items = await queryByPK<Record<string, unknown>>(casePK(caseId));
  let caseItem: CaseItem | undefined;
  const documents: DocumentItem[] = [];
  const assets: AssetItem[] = [];
  const events: EventItem[] = [];

  for (const item of items) {
    const sk = String(item.SK ?? '');
    if (sk === 'META') {
      caseItem = item as unknown as CaseItem;
    } else if (sk.startsWith('DOC#')) {
      documents.push(item as unknown as DocumentItem);
    } else if (sk.startsWith('ASSET#')) {
      assets.push(item as unknown as AssetItem);
    } else if (sk.startsWith('EVT#')) {
      events.push(item as unknown as EventItem);
    }
  }

  return { caseItem, documents, assets, events };
}

/** Delete all DynamoDB items for a case and return any S3 keys found on documents. */
export async function deleteCaseAndChildren(caseId: string): Promise<string[]> {
  const items = await queryByPK<Record<string, unknown>>(casePK(caseId));
  const s3Keys: string[] = [];

  for (const item of items) {
    if (typeof item.s3Key === 'string' && item.s3Key.length > 0) {
      s3Keys.push(item.s3Key);
    }
  }

  // DynamoDB BatchWrite supports up to 25 delete requests per call
  for (let i = 0; i < items.length; i += 25) {
    const chunk = items.slice(i, i + 25);
    await ddbClient.send(
      new BatchWriteCommand({
        RequestItems: {
          [TABLE_NAME]: chunk.map((item) => ({
            DeleteRequest: {
              Key: { PK: item.PK, SK: item.SK },
            },
          })),
        },
      }),
    );
  }

  return s3Keys;
}
