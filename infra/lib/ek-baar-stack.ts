import * as path from 'path';
import * as cdk from 'aws-cdk-lib';
import * as apigwv2 from 'aws-cdk-lib/aws-apigatewayv2';
import * as apigwv2Authorizers from 'aws-cdk-lib/aws-apigatewayv2-authorizers';
import * as apigwv2Integrations from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction } from 'aws-cdk-lib/aws-lambda-nodejs';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as scheduler from 'aws-cdk-lib/aws-scheduler';
import * as sfn from 'aws-cdk-lib/aws-stepfunctions';
import * as tasks from 'aws-cdk-lib/aws-stepfunctions-tasks';
import { Construct } from 'constructs';

export class EkBaarStack extends cdk.Stack {
  /** S3 bucket for uploaded document images (24h TTL, KMS encrypted) */
  public readonly uploadsBucket: s3.Bucket;

  /** S3 bucket for the static frontend site */
  public readonly siteBucket: s3.Bucket;

  /** CloudFront distribution serving the site bucket */
  public readonly distribution: cloudfront.Distribution;

  /** DynamoDB single-table */
  public readonly table: dynamodb.Table;

  /** Cognito user pool */
  public readonly userPool: cognito.UserPool;

  /** Cognito user pool client */
  public readonly userPoolClient: cognito.UserPoolClient;

  /** API Gateway HTTP API */
  public readonly httpApi: apigwv2.HttpApi;

  /** Step Functions Standard state machine for document analysis */
  public readonly analyseStateMachine: sfn.StateMachine;

  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    // ─── S3: Uploads Bucket ──────────────────────────────────────────
    this.uploadsBucket = new s3.Bucket(this, 'UploadsBucket', {
      // AWS-managed KMS key (aws/s3): KMS encryption with zero extra CMK monthly cost
      encryption: s3.BucketEncryption.KMS_MANAGED,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      lifecycleRules: [
        {
          expiration: cdk.Duration.days(1),
        },
      ],
      cors: [
        {
          allowedMethods: [s3.HttpMethods.PUT],
          allowedOrigins: ['*'],
          allowedHeaders: ['*'],
        },
      ],
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    // ─── S3: Site Bucket ─────────────────────────────────────────────
    this.siteBucket = new s3.Bucket(this, 'SiteBucket', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    // ─── CloudFront Distribution ─────────────────────────────────────
    this.distribution = new cloudfront.Distribution(this, 'SiteDistribution', {
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(this.siteBucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
      },
      defaultRootObject: 'index.html',
      errorResponses: [
        {
          httpStatus: 403,
          responseHttpStatus: 200,
          responsePagePath: '/index.html',
          ttl: cdk.Duration.seconds(0),
        },
        {
          httpStatus: 404,
          responseHttpStatus: 200,
          responsePagePath: '/index.html',
          ttl: cdk.Duration.seconds(0),
        },
      ],
    });

    // ─── DynamoDB: Single Table ──────────────────────────────────────
    this.table = new dynamodb.Table(this, 'EkBaarTable', {
      tableName: 'EkBaar',
      partitionKey: { name: 'PK', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'SK', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: 'expiresAt',
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    this.table.addGlobalSecondaryIndex({
      indexName: 'GSI1',
      partitionKey: { name: 'GSI1PK', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'GSI1SK', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // ─── Cognito User Pool ───────────────────────────────────────────
    this.userPool = new cognito.UserPool(this, 'UserPool', {
      selfSignUpEnabled: true,
      signInAliases: { email: true },
      autoVerify: { email: true },
      passwordPolicy: {
        minLength: 8,
      },
      standardAttributes: {
        email: { required: true, mutable: true },
      },
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    // ─── Cognito User Pool Client ────────────────────────────────────
    this.userPoolClient = this.userPool.addClient('WebClient', {
      authFlows: {
        userPassword: true,
        userSrp: true,
      },
    });

    // ─── API Gateway HTTP API + Cognito Authorizer ───────────────────
    const authorizer = new apigwv2Authorizers.HttpUserPoolAuthorizer(
      'CognitoAuthorizer',
      this.userPool,
      {
        userPoolClients: [this.userPoolClient],
      },
    );

    this.httpApi = new apigwv2.HttpApi(this, 'HttpApi', {
      apiName: 'ek-baar-api',
      corsPreflight: {
        allowOrigins: [
          `https://${this.distribution.distributionDomainName}`,
          'http://localhost:3000',
          'http://localhost:5173',
        ],
        allowMethods: [
          apigwv2.CorsHttpMethod.GET,
          apigwv2.CorsHttpMethod.POST,
          apigwv2.CorsHttpMethod.PATCH,
          apigwv2.CorsHttpMethod.DELETE,
          apigwv2.CorsHttpMethod.OPTIONS,
        ],
        allowHeaders: ['Authorization', 'Content-Type'],
      },
    });

    const handlersDir = path.join(__dirname, '../../backend/src/handlers');

    const createNodeFunction = (
      fnId: string,
      handlerFile: string,
      extraEnv: Record<string, string> = {},
      timeoutSeconds = 30,
    ): NodejsFunction => {
      const logGroup = new logs.LogGroup(this, `${fnId}Logs`, {
        retention: logs.RetentionDays.ONE_WEEK,
        removalPolicy: cdk.RemovalPolicy.DESTROY,
      });

      return new NodejsFunction(this, fnId, {
        entry: path.join(handlersDir, handlerFile),
        handler: 'handler',
        runtime: lambda.Runtime.NODEJS_20_X,
        architecture: lambda.Architecture.ARM_64,
        memorySize: 256,
        timeout: cdk.Duration.seconds(timeoutSeconds),
        logGroup,
        environment: {
          TABLE_NAME: this.table.tableName,
          ...extraEnv,
        },
        bundling: {
          minify: true,
          sourceMap: true,
          // Use the locally installed esbuild instead of requiring Docker.
          forceDockerBundling: false,
        },
      });
    };

    // ─── Step Functions Document Pipeline ────────────────────────────
    const sfnLoadDocsFn = createNodeFunction('SfnLoadDocumentsFn', 'sfn-load-documents.ts');
    const sfnExtractFn = createNodeFunction(
      'SfnExtractFn',
      'sfn-extract.ts',
      {
        DOCUMENTS_BUCKET: this.uploadsBucket.bucketName,
        BEDROCK_MODEL_ID: 'apac.amazon.nova-lite-v1:0',
        GEMINI_API_KEY: process.env.GEMINI_API_KEY ?? '',
        GEMINI_MODEL_ID: 'gemini-3.5-flash-lite',
      },
      60,
    );
    const sfnMaskSaveFn = createNodeFunction('SfnMaskSaveFn', 'sfn-mask-save.ts');
    const sfnMergeFn = createNodeFunction('SfnMergeFn', 'sfn-merge.ts');
    const sfnRouteFn = createNodeFunction('SfnRouteFn', 'sfn-route.ts', {
      DEEPSEEK_API_KEY: process.env.DEEPSEEK_API_KEY ?? '',
      DEEPSEEK_MODEL_ID: 'deepseek-chat',
      GEMINI_API_KEY: process.env.GEMINI_API_KEY ?? '',
      GEMINI_MODEL_ID: 'gemini-3.5-flash-lite',
    });
    const sfnSaveSummaryFn = createNodeFunction('SfnSaveSummaryFn', 'sfn-save-summary.ts');

    this.table.grantReadData(sfnLoadDocsFn);
    this.uploadsBucket.grantRead(sfnExtractFn);
    sfnExtractFn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['bedrock:InvokeModel', 'bedrock:InvokeModelWithResponseStream'],
        resources: [
          `arn:${this.partition}:bedrock:*::foundation-model/amazon.nova-lite-v1:0`,
          `arn:${this.partition}:bedrock:${this.region}:${this.account}:inference-profile/*`,
        ],
      }),
    );
    this.table.grantReadWriteData(sfnMaskSaveFn);
    this.table.grantReadWriteData(sfnMergeFn);
    this.table.grantReadWriteData(sfnRouteFn);
    this.table.grantReadWriteData(sfnSaveSummaryFn);

    const retryPolicy: sfn.RetryProps = {
      errors: ['States.ALL'],
      maxAttempts: 2,
      backoffRate: 2,
      interval: cdk.Duration.seconds(2),
    };

    const loadNewDocuments = new tasks.LambdaInvoke(this, 'LoadNewDocuments', {
      lambdaFunction: sfnLoadDocsFn,
      outputPath: '$.Payload',
      retryOnServiceExceptions: false,
    }).addRetry(retryPolicy);

    const extractDocument = new tasks.LambdaInvoke(this, 'ExtractDocument', {
      lambdaFunction: sfnExtractFn,
      outputPath: '$.Payload',
      retryOnServiceExceptions: false,
    }).addRetry(retryPolicy);

    const extractMap = new sfn.Map(this, 'ExtractDocumentsMap', {
      itemsPath: '$.documents',
      resultPath: '$.results',
      maxConcurrency: 5,
    }).itemProcessor(extractDocument);

    const maskAndSave = new tasks.LambdaInvoke(this, 'MaskAndSave', {
      lambdaFunction: sfnMaskSaveFn,
      outputPath: '$.Payload',
      retryOnServiceExceptions: false,
    }).addRetry(retryPolicy);

    const mergeIntoAssets = new tasks.LambdaInvoke(this, 'MergeIntoAssets', {
      lambdaFunction: sfnMergeFn,
      outputPath: '$.Payload',
      retryOnServiceExceptions: false,
    }).addRetry(retryPolicy);

    const applyRules = new tasks.LambdaInvoke(this, 'ApplyRules', {
      lambdaFunction: sfnRouteFn,
      outputPath: '$.Payload',
      retryOnServiceExceptions: false,
    }).addRetry(retryPolicy);

    const saveCaseSummary = new tasks.LambdaInvoke(this, 'SaveCaseSummary', {
      lambdaFunction: sfnSaveSummaryFn,
      outputPath: '$.Payload',
      retryOnServiceExceptions: false,
    }).addRetry(retryPolicy);

    const pipelineDefinition = loadNewDocuments
      .next(extractMap)
      .next(maskAndSave)
      .next(mergeIntoAssets)
      .next(applyRules)
      .next(saveCaseSummary);

    const sfnLogGroup = new logs.LogGroup(this, 'AnalyseStateMachineLogs', {
      retention: logs.RetentionDays.ONE_WEEK,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    this.analyseStateMachine = new sfn.StateMachine(this, 'AnalyseStateMachine', {
      stateMachineName: 'ek-baar-analyse',
      stateMachineType: sfn.StateMachineType.STANDARD,
      definitionBody: sfn.DefinitionBody.fromChainable(pipelineDefinition),
      logs: {
        destination: sfnLogGroup,
        level: sfn.LogLevel.ERROR,
      },
    });

    // ─── EventBridge Scheduler Group & Timer Lambda ──────────────────
    const schedulerGroup = new scheduler.CfnScheduleGroup(this, 'EscalationScheduleGroup', {
      name: 'ek-baar-escalations',
    });

    const timerEscalateFnName = 'ek-baar-timer-escalate';
    const timerEscalateArn = `arn:${this.partition}:lambda:${this.region}:${this.account}:function:${timerEscalateFnName}`;

    const schedulerInvokeRole = new iam.Role(this, 'SchedulerInvokeRole', {
      assumedBy: new iam.ServicePrincipal('scheduler.amazonaws.com'),
    });
    schedulerInvokeRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ['lambda:InvokeFunction'],
        resources: [timerEscalateArn],
      }),
    );

    const timerEscalateLogGroup = new logs.LogGroup(this, 'TimerEscalateFnLogs', {
      retention: logs.RetentionDays.ONE_WEEK,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    const timerEscalateFn = new NodejsFunction(this, 'TimerEscalateFn', {
      functionName: timerEscalateFnName,
      entry: path.join(handlersDir, 'timer-escalate.ts'),
      handler: 'handler',
      runtime: lambda.Runtime.NODEJS_20_X,
      architecture: lambda.Architecture.ARM_64,
      memorySize: 256,
      timeout: cdk.Duration.seconds(30),
      logGroup: timerEscalateLogGroup,
      environment: {
        TABLE_NAME: this.table.tableName,
        SCHEDULER_GROUP: schedulerGroup.name!,
        TIMER_ESCALATE_ARN: timerEscalateArn,
        SCHEDULER_ROLE_ARN: schedulerInvokeRole.roleArn,
      },
      bundling: {
        minify: true,
        sourceMap: true,
        forceDockerBundling: false,
      },
    });
    this.table.grantReadWriteData(timerEscalateFn);
    timerEscalateFn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['scheduler:CreateSchedule', 'scheduler:DeleteSchedule'],
        resources: [
          `arn:${this.partition}:scheduler:${this.region}:${this.account}:schedule/${schedulerGroup.name!}/*`,
        ],
      }),
    );
    schedulerInvokeRole.grantPassRole(timerEscalateFn.grantPrincipal);

    // ─── API Lambdas ─────────────────────────────────────────────────
    const apiHealthFn = createNodeFunction('ApiHealthFn', 'api-health.ts');
    const apiCasesFn = createNodeFunction('ApiCasesFn', 'api-cases.ts', {
      DOCUMENTS_BUCKET: this.uploadsBucket.bucketName,
    });
    const apiDocumentsFn = createNodeFunction('ApiDocumentsFn', 'api-documents.ts', {
      DOCUMENTS_BUCKET: this.uploadsBucket.bucketName,
    });
    const apiAssetsFn = createNodeFunction('ApiAssetsFn', 'api-assets.ts', {
      SCHEDULER_GROUP: schedulerGroup.name!,
      TIMER_ESCALATE_ARN: timerEscalateArn,
      SCHEDULER_ROLE_ARN: schedulerInvokeRole.roleArn,
    });
    const apiAnalyseFn = createNodeFunction('ApiAnalyseFn', 'api-analyse.ts', {
      STATE_MACHINE_ARN: this.analyseStateMachine.stateMachineArn,
    });
    const apiClaimPackFn = createNodeFunction('ApiClaimPackFn', 'api-claim-pack.ts', {
      DOCUMENTS_BUCKET: this.uploadsBucket.bucketName,
    });
    const apiEscalationFn = createNodeFunction('ApiEscalationFn', 'api-escalation.ts');
    const apiDemoFn = createNodeFunction('ApiDemoFn', 'api-demo.ts', {
      DEMO_MODE: process.env.DEMO_MODE ?? 'false',
      SCHEDULER_GROUP: schedulerGroup.name!,
      TIMER_ESCALATE_ARN: timerEscalateArn,
      SCHEDULER_ROLE_ARN: schedulerInvokeRole.roleArn,
    });
    const apiListenFn = createNodeFunction('ApiListenFn', 'api-listen.ts', {
      UPLOADS_BUCKET: this.uploadsBucket.bucketName,
    });

    // Least-privilege IAM permissions
    this.table.grantReadWriteData(apiCasesFn);
    this.uploadsBucket.grantRead(apiCasesFn);
    this.uploadsBucket.grantDelete(apiCasesFn);

    this.table.grantReadWriteData(apiDocumentsFn);
    this.uploadsBucket.grantPut(apiDocumentsFn);

    this.table.grantReadWriteData(apiAssetsFn);
    apiAssetsFn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['scheduler:CreateSchedule', 'scheduler:DeleteSchedule'],
        resources: [
          `arn:${this.partition}:scheduler:${this.region}:${this.account}:schedule/${schedulerGroup.name!}/*`,
        ],
      }),
    );
    schedulerInvokeRole.grantPassRole(apiAssetsFn.grantPrincipal);

    this.table.grantReadWriteData(apiClaimPackFn);
    this.uploadsBucket.grantPut(apiClaimPackFn);
    this.uploadsBucket.grantRead(apiClaimPackFn);

    this.table.grantReadData(apiEscalationFn);

    this.table.grantReadWriteData(apiListenFn);
    this.uploadsBucket.grantPut(apiListenFn);
    this.uploadsBucket.grantRead(apiListenFn);
    apiListenFn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['bedrock:InvokeModel', 'bedrock:InvokeModelWithResponseStream'],
        resources: [
          `arn:${this.partition}:bedrock:${this.region}::foundation-model/amazon.nova-lite-v1:0`,
          `arn:${this.partition}:bedrock:${this.region}:${this.account}:inference-profile/*`,
        ],
      }),
    );

    // Least-privilege: Polly synthesize and S3 PutObject/GetObject for speech/
    // S3 permissions for speech audio
    apiListenFn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['s3:PutObject', 's3:GetObject'],
        resources: [
          `arn:${this.partition}:s3:::${this.uploadsBucket.bucketName}`,
          `arn:${this.partition}:s3:::${this.uploadsBucket.bucketName}/*`,
        ],
      }),
    );

    // Polly permission for speech synthesis
    apiListenFn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['polly:SynthesizeSpeech'],
        resources: ['*'],
      }),
    );

    this.table.grantReadWriteData(apiDemoFn);
    apiDemoFn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['scheduler:CreateSchedule', 'scheduler:DeleteSchedule'],
        resources: [
          `arn:${this.partition}:scheduler:${this.region}:${this.account}:schedule/${schedulerGroup.name!}/*`,
        ],
      }),
    );
    schedulerInvokeRole.grantPassRole(apiDemoFn.grantPrincipal);

    this.table.grantReadWriteData(apiAnalyseFn);
    this.analyseStateMachine.grantStartExecution(apiAnalyseFn);
    apiAnalyseFn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['states:DescribeExecution'],
        resources: [
          `arn:${this.partition}:states:${this.region}:${this.account}:execution:ek-baar-analyse:*`,
        ],
      }),
    );

    // Integrations
    const healthIntegration = new apigwv2Integrations.HttpLambdaIntegration(
      'HealthIntegration',
      apiHealthFn,
    );
    const casesIntegration = new apigwv2Integrations.HttpLambdaIntegration(
      'CasesIntegration',
      apiCasesFn,
    );
    const documentsIntegration = new apigwv2Integrations.HttpLambdaIntegration(
      'DocumentsIntegration',
      apiDocumentsFn,
    );
    const assetsIntegration = new apigwv2Integrations.HttpLambdaIntegration(
      'AssetsIntegration',
      apiAssetsFn,
    );
    const analyseIntegration = new apigwv2Integrations.HttpLambdaIntegration(
      'AnalyseIntegration',
      apiAnalyseFn,
    );
    const claimPackIntegration = new apigwv2Integrations.HttpLambdaIntegration(
      'ClaimPackIntegration',
      apiClaimPackFn,
    );
    const escalationIntegration = new apigwv2Integrations.HttpLambdaIntegration(
      'EscalationIntegration',
      apiEscalationFn,
    );
    const demoIntegration = new apigwv2Integrations.HttpLambdaIntegration(
      'DemoIntegration',
      apiDemoFn,
    );
    const listenIntegration = new apigwv2Integrations.HttpLambdaIntegration(
      'ListenIntegration',
      apiListenFn,
    );

    // Health route (unauthenticated smoke test endpoint)
    this.httpApi.addRoutes({
      path: '/health',
      methods: [apigwv2.HttpMethod.GET],
      integration: healthIntegration,
    });

    // Case routes (Cognito JWT protected)
    this.httpApi.addRoutes({
      path: '/cases',
      methods: [apigwv2.HttpMethod.POST, apigwv2.HttpMethod.GET],
      integration: casesIntegration,
      authorizer,
    });

    this.httpApi.addRoutes({
      path: '/cases/{caseId}',
      methods: [apigwv2.HttpMethod.GET, apigwv2.HttpMethod.PATCH, apigwv2.HttpMethod.DELETE],
      integration: casesIntegration,
      authorizer,
    });

    // Document routes (Cognito JWT protected)
    this.httpApi.addRoutes({
      path: '/cases/{caseId}/uploads',
      methods: [apigwv2.HttpMethod.POST],
      integration: documentsIntegration,
      authorizer,
    });

    this.httpApi.addRoutes({
      path: '/cases/{caseId}/documents',
      methods: [apigwv2.HttpMethod.POST, apigwv2.HttpMethod.GET],
      integration: documentsIntegration,
      authorizer,
    });

    this.httpApi.addRoutes({
      path: '/cases/{caseId}/documents/{docId}',
      methods: [apigwv2.HttpMethod.PATCH],
      integration: documentsIntegration,
      authorizer,
    });

    // Pipeline analysis routes (Cognito JWT protected)
    this.httpApi.addRoutes({
      path: '/cases/{caseId}/analyse',
      methods: [apigwv2.HttpMethod.POST],
      integration: analyseIntegration,
      authorizer,
    });

    this.httpApi.addRoutes({
      path: '/cases/{caseId}/analyse/{executionId}',
      methods: [apigwv2.HttpMethod.GET],
      integration: analyseIntegration,
      authorizer,
    });

    // Asset routes (Cognito JWT protected)
    this.httpApi.addRoutes({
      path: '/cases/{caseId}/assets',
      methods: [apigwv2.HttpMethod.GET],
      integration: assetsIntegration,
      authorizer,
    });

    this.httpApi.addRoutes({
      path: '/cases/{caseId}/assets/{assetId}',
      methods: [apigwv2.HttpMethod.GET, apigwv2.HttpMethod.PATCH],
      integration: assetsIntegration,
      authorizer,
    });

    this.httpApi.addRoutes({
      path: '/cases/{caseId}/assets/{assetId}/pack',
      methods: [apigwv2.HttpMethod.POST, apigwv2.HttpMethod.GET],
      integration: claimPackIntegration,
      authorizer,
    });

    this.httpApi.addRoutes({
      path: '/cases/{caseId}/assets/{assetId}/escalation',
      methods: [apigwv2.HttpMethod.GET],
      integration: escalationIntegration,
      authorizer,
    });

    this.httpApi.addRoutes({
      path: '/demo/time-travel',
      methods: [apigwv2.HttpMethod.POST],
      integration: demoIntegration,
      authorizer,
    });

    this.httpApi.addRoutes({
      path: '/speech',
      methods: [apigwv2.HttpMethod.POST],
      integration: listenIntegration,
      authorizer,
    });

    // ─── Outputs ─────────────────────────────────────────────────────
    new cdk.CfnOutput(this, 'CloudFrontURL', {
      value: `https://${this.distribution.distributionDomainName}`,
      description: 'CloudFront distribution URL',
    });

    new cdk.CfnOutput(this, 'ApiUrl', {
      value: this.httpApi.apiEndpoint,
      description: 'HTTP API endpoint URL',
    });

    new cdk.CfnOutput(this, 'UserPoolId', {
      value: this.userPool.userPoolId,
      description: 'Cognito User Pool ID',
    });

    new cdk.CfnOutput(this, 'UserPoolClientId', {
      value: this.userPoolClient.userPoolClientId,
      description: 'Cognito User Pool Client ID',
    });

    new cdk.CfnOutput(this, 'UploadsBucketName', {
      value: this.uploadsBucket.bucketName,
      description: 'S3 uploads bucket name',
    });

    new cdk.CfnOutput(this, 'TableName', {
      value: this.table.tableName,
      description: 'DynamoDB table name',
    });

    new cdk.CfnOutput(this, 'AnalyseStateMachineArn', {
      value: this.analyseStateMachine.stateMachineArn,
      description: 'Step Functions document analysis state machine ARN',
    });
  }
}
