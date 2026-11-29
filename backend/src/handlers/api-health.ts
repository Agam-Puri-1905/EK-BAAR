import type { APIGatewayProxyHandlerV2 } from 'aws-lambda';
import { jsonResponse } from '../lib/http';

export const handler: APIGatewayProxyHandlerV2 = async () => {
  return jsonResponse(200, {
    status: 'ok',
    service: 'ek-baar',
    region: process.env.AWS_REGION ?? 'ap-southeast-2',
  });
};
