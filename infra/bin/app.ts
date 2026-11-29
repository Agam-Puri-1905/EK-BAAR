#!/usr/bin/env node
import 'source-map-support/register';
import * as cdk from 'aws-cdk-lib';
import { EkBaarStack } from '../lib/ek-baar-stack';

const app = new cdk.App();

new EkBaarStack(app, 'EkBaarStack', {
  env: {
    region: 'ap-southeast-2',
  },
  description: "Ek Baar — India's Tell Us Once. Foundation resources.",
});
