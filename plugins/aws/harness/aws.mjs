// The AWS plugin's SDK side: clients for the emulator, the per-lesson reset,
// and small helpers the checks use. Every client gets the endpoint, a region,
// dummy keys and (S3) path-style URLs explicitly: the Node helper gives the run
// a minimal environment, and nothing here may ever reach real AWS.
import * as CW from '@aws-sdk/client-cloudwatch';
import * as Logs from '@aws-sdk/client-cloudwatch-logs';
import * as DDB from '@aws-sdk/client-dynamodb';
import * as IAM from '@aws-sdk/client-iam';
import * as S3 from '@aws-sdk/client-s3';
import * as SM from '@aws-sdk/client-secrets-manager';
import * as SNS from '@aws-sdk/client-sns';
import * as SQS from '@aws-sdk/client-sqs';
import * as SSM from '@aws-sdk/client-ssm';
import * as STS from '@aws-sdk/client-sts';
import * as Doc from '@aws-sdk/lib-dynamodb';

export const REGION = 'us-east-1';
/** moto's fixed account id. */
export const ACCOUNT = '123456789012';

/** The SDK v3 config every client gets. */
export function clientConfig(endpoint) {
  return {
    endpoint,
    region: REGION,
    // Fake keys: the emulator accepts any. Real code never puts keys in code.
    credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
    maxAttempts: 2,
  };
}

/**
 * One set of clients. With `record`, every command they send is pushed to it
 * as `{ service, command, input }` (the learner's clients: checks can see that
 * a Query was used and not a Scan). The Document client shares the DynamoDB
 * client's middleware stack, so its commands are recorded too.
 */
export function createClients(endpoint, record) {
  const config = clientConfig(endpoint);
  const ddb = new DDB.DynamoDBClient(config);
  const clients = {
    // WHEN_REQUIRED: no checksum of an empty body in pre-signed PUT URLs (a browser upload would not match it).
    s3: new S3.S3Client({ ...config, forcePathStyle: true, requestChecksumCalculation: 'WHEN_REQUIRED' }),
    sqs: new SQS.SQSClient(config),
    ddb,
    doc: Doc.DynamoDBDocumentClient.from(ddb, {
      marshallOptions: { removeUndefinedValues: true },
    }),
    sns: new SNS.SNSClient(config),
    iam: new IAM.IAMClient(config),
    sts: new STS.STSClient(config),
    secrets: new SM.SecretsManagerClient(config),
    ssm: new SSM.SSMClient(config),
    cw: new CW.CloudWatchClient(config),
    logs: new Logs.CloudWatchLogsClient(config),
  };
  if (record) {
    for (const [key, client] of Object.entries(clients)) {
      if (key === 'doc') continue;
      client.middlewareStack.add(
        (next, context) => async (args) => {
          record.push({
            service: String(context.clientName ?? key).replace(/Client$/, ''),
            command: context.commandName,
            input: args.input,
          });
          return next(args);
        },
        { step: 'initialize', name: 'offerpathRecordCalls' },
      );
    }
  }
  return clients;
}

const quiet = async (fn) => {
  try {
    return await fn();
  } catch {
    return undefined;
  }
};

/**
 * Deletes every resource whose name starts with `prefix` (S3 buckets, SQS
 * queues, DynamoDB tables, SNS topics, IAM roles and policies, secrets), and
 * SSM parameters and log groups under `/<prefix without the last dash>`, and
 * alarms starting with it. Only those: nothing else on the emulator is touched.
 */
export async function resetPrefix(c, prefix) {
  if (!/^op-[a-z0-9-]+-$/.test(prefix)) throw new Error(`Refusing to reset "${prefix}".`);
  const path = '/' + prefix.replace(/-$/, '');
  await Promise.all([
    quiet(async () => {
      const { Buckets = [] } = await c.s3.send(new S3.ListBucketsCommand({}));
      for (const b of Buckets.filter((b) => b.Name.startsWith(prefix))) {
        let token;
        do {
          const page = await c.s3.send(
            new S3.ListObjectsV2Command({ Bucket: b.Name, ContinuationToken: token }),
          );
          if (page.Contents?.length) {
            await c.s3.send(
              new S3.DeleteObjectsCommand({
                Bucket: b.Name,
                Delete: { Objects: page.Contents.map((o) => ({ Key: o.Key })) },
              }),
            );
          }
          token = page.IsTruncated ? page.NextContinuationToken : undefined;
        } while (token);
        await quiet(() => c.s3.send(new S3.DeleteBucketCommand({ Bucket: b.Name })));
      }
    }),
    quiet(async () => {
      const { QueueUrls = [] } = await c.sqs.send(
        new SQS.ListQueuesCommand({ QueueNamePrefix: prefix }),
      );
      await Promise.all(
        QueueUrls.filter((u) => u.split('/').pop().startsWith(prefix)).map((u) =>
          quiet(() => c.sqs.send(new SQS.DeleteQueueCommand({ QueueUrl: u }))),
        ),
      );
    }),
    quiet(async () => {
      const { TableNames = [] } = await c.ddb.send(new DDB.ListTablesCommand({ Limit: 100 }));
      await Promise.all(
        TableNames.filter((t) => t.startsWith(prefix)).map((t) =>
          quiet(() => c.ddb.send(new DDB.DeleteTableCommand({ TableName: t }))),
        ),
      );
    }),
    quiet(async () => {
      const { Topics = [] } = await c.sns.send(new SNS.ListTopicsCommand({}));
      for (const t of Topics.filter((t) => t.TopicArn.split(':').pop().startsWith(prefix))) {
        const subs = await quiet(() =>
          c.sns.send(new SNS.ListSubscriptionsByTopicCommand({ TopicArn: t.TopicArn })),
        );
        for (const s of subs?.Subscriptions ?? []) {
          if (s.SubscriptionArn?.startsWith('arn:'))
            await quiet(() =>
              c.sns.send(new SNS.UnsubscribeCommand({ SubscriptionArn: s.SubscriptionArn })),
            );
        }
        await quiet(() => c.sns.send(new SNS.DeleteTopicCommand({ TopicArn: t.TopicArn })));
      }
    }),
    quiet(async () => {
      const { Roles = [] } = await c.iam.send(new IAM.ListRolesCommand({ MaxItems: 1000 }));
      for (const r of Roles.filter((r) => r.RoleName.startsWith(prefix))) {
        const att = await quiet(() =>
          c.iam.send(new IAM.ListAttachedRolePoliciesCommand({ RoleName: r.RoleName })),
        );
        for (const p of att?.AttachedPolicies ?? [])
          await quiet(() =>
            c.iam.send(
              new IAM.DetachRolePolicyCommand({ RoleName: r.RoleName, PolicyArn: p.PolicyArn }),
            ),
          );
        const inline = await quiet(() =>
          c.iam.send(new IAM.ListRolePoliciesCommand({ RoleName: r.RoleName })),
        );
        for (const n of inline?.PolicyNames ?? [])
          await quiet(() =>
            c.iam.send(new IAM.DeleteRolePolicyCommand({ RoleName: r.RoleName, PolicyName: n })),
          );
        await quiet(() => c.iam.send(new IAM.DeleteRoleCommand({ RoleName: r.RoleName })));
      }
      const { Policies = [] } = await c.iam.send(
        new IAM.ListPoliciesCommand({ Scope: 'Local', MaxItems: 1000 }),
      );
      for (const p of Policies.filter((p) => p.PolicyName.startsWith(prefix))) {
        const versions = await quiet(() =>
          c.iam.send(new IAM.ListPolicyVersionsCommand({ PolicyArn: p.Arn })),
        );
        for (const v of versions?.Versions ?? [])
          if (!v.IsDefaultVersion)
            await quiet(() =>
              c.iam.send(
                new IAM.DeletePolicyVersionCommand({ PolicyArn: p.Arn, VersionId: v.VersionId }),
              ),
            );
        await quiet(() => c.iam.send(new IAM.DeletePolicyCommand({ PolicyArn: p.Arn })));
      }
    }),
    quiet(async () => {
      const { SecretList = [] } = await c.secrets.send(
        new SM.ListSecretsCommand({ MaxResults: 100 }),
      );
      await Promise.all(
        SecretList.filter((s) => s.Name.startsWith(prefix)).map((s) =>
          quiet(() =>
            c.secrets.send(
              new SM.DeleteSecretCommand({ SecretId: s.ARN, ForceDeleteWithoutRecovery: true }),
            ),
          ),
        ),
      );
    }),
    quiet(async () => {
      const names = [];
      let token;
      do {
        const r = await c.ssm.send(
          new SSM.GetParametersByPathCommand({ Path: path, Recursive: true, NextToken: token }),
        );
        names.push(...(r.Parameters ?? []).map((p) => p.Name));
        token = r.NextToken;
      } while (token);
      for (let i = 0; i < names.length; i += 10)
        await quiet(() =>
          c.ssm.send(new SSM.DeleteParametersCommand({ Names: names.slice(i, i + 10) })),
        );
    }),
    quiet(async () => {
      const { MetricAlarms = [] } = await c.cw.send(
        new CW.DescribeAlarmsCommand({ AlarmNamePrefix: prefix }),
      );
      if (MetricAlarms.length)
        await c.cw.send(
          new CW.DeleteAlarmsCommand({ AlarmNames: MetricAlarms.map((a) => a.AlarmName) }),
        );
    }),
    quiet(async () => {
      const { logGroups = [] } = await c.logs.send(
        new Logs.DescribeLogGroupsCommand({ logGroupNamePrefix: path }),
      );
      for (const g of logGroups)
        await quiet(() =>
          c.logs.send(new Logs.DeleteLogGroupCommand({ logGroupName: g.logGroupName })),
        );
    }),
  ]);
}

// ---------- helpers for setup() and checks ----------

export function parseJson(s) {
  try {
    return typeof s === 'string' ? JSON.parse(s) : s;
  } catch {
    return undefined;
  }
}

export const asArray = (x) => (x === undefined ? [] : Array.isArray(x) ? x : [x]);

/** Policy documents come back URL-encoded from IAM. */
export function decodePolicy(doc) {
  if (!doc) return undefined;
  if (typeof doc === 'object') return doc;
  let s = doc;
  if (/^%7B/i.test(s)) s = decodeURIComponent(s);
  return parseJson(s);
}

function wildcard(pattern, value) {
  const re = new RegExp(
    '^' +
      String(pattern)
        .split('*')
        .map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
        .join('.*') +
      '$',
    'i',
  );
  return re.test(value);
}

/**
 * A tiny IAM evaluator for one identity policy: an explicit Deny wins, then
 * any Allow, else the implicit deny. (Conditions are not evaluated.)
 */
export function allows(policy, action, resource) {
  let allowed = false;
  for (const st of asArray(policy?.Statement)) {
    const hit =
      asArray(st.Action).some((a) => wildcard(a, action)) &&
      asArray(st.Resource).some((r) => wildcard(r, resource));
    if (!hit) continue;
    if (st.Effect === 'Deny') return false;
    if (st.Effect === 'Allow') allowed = true;
  }
  return allowed;
}

export function makeHelpers(c) {
  const helpers = {
    async queueUrl(name) {
      try {
        return (await c.sqs.send(new SQS.GetQueueUrlCommand({ QueueName: name }))).QueueUrl;
      } catch {
        return undefined;
      }
    },
    async queueAttrs(name) {
      const url = await helpers.queueUrl(name);
      if (!url) return undefined;
      const r = await c.sqs.send(
        new SQS.GetQueueAttributesCommand({ QueueUrl: url, AttributeNames: ['All'] }),
      );
      return r.Attributes ?? {};
    },
    /** Messages in a queue, visible and in flight. */
    async queueCount(name) {
      const a = await helpers.queueAttrs(name);
      if (!a) return undefined;
      return (
        Number(a.ApproximateNumberOfMessages ?? 0) +
        Number(a.ApproximateNumberOfMessagesNotVisible ?? 0)
      );
    },
    /** Reads up to `max` messages and leaves them in the queue (visibility timeout 0). */
    async peek(name, max = 10) {
      const url = await helpers.queueUrl(name);
      if (!url) return undefined;
      const seen = new Map();
      for (let i = 0; i < 3 && seen.size < max; i++) {
        const r = await c.sqs.send(
          new SQS.ReceiveMessageCommand({
            QueueUrl: url,
            MaxNumberOfMessages: 10,
            VisibilityTimeout: 0,
            WaitTimeSeconds: 0,
            MessageAttributeNames: ['All'],
            AttributeNames: ['All'],
          }),
        );
        for (const m of r.Messages ?? []) seen.set(m.MessageId, m);
        if (!r.Messages?.length) break;
      }
      return [...seen.values()];
    },
    /** The message bodies of a queue (peeked), parsed as JSON, without an SNS envelope. */
    async bodies(name) {
      const ms = (await helpers.peek(name)) ?? [];
      return ms
        .map((m) => parseJson(m.Body))
        .map((b) => (b?.Type === 'Notification' ? parseJson(b.Message) : b));
    },
    async createQueue(name, Attributes) {
      return (await c.sqs.send(new SQS.CreateQueueCommand({ QueueName: name, Attributes })))
        .QueueUrl;
    },
    async send(name, body, extra = {}) {
      const url = await helpers.queueUrl(name);
      return c.sqs.send(
        new SQS.SendMessageCommand({
          QueueUrl: url,
          MessageBody: typeof body === 'string' ? body : JSON.stringify(body),
          ...extra,
        }),
      );
    },
    async createBucket(name) {
      await c.s3.send(new S3.CreateBucketCommand({ Bucket: name }));
    },
    async bucketExists(name) {
      try {
        await c.s3.send(new S3.HeadBucketCommand({ Bucket: name }));
        return true;
      } catch {
        return false;
      }
    },
    async putObject(Bucket, Key, Body, ContentType = 'text/plain') {
      await c.s3.send(new S3.PutObjectCommand({ Bucket, Key, Body, ContentType }));
    },
    async head(Bucket, Key) {
      try {
        return await c.s3.send(new S3.HeadObjectCommand({ Bucket, Key }));
      } catch {
        return undefined;
      }
    },
    async objectText(Bucket, Key) {
      try {
        const r = await c.s3.send(new S3.GetObjectCommand({ Bucket, Key }));
        return await r.Body.transformToString();
      } catch {
        return undefined;
      }
    },
    async keys(Bucket, Prefix) {
      try {
        const r = await c.s3.send(new S3.ListObjectsV2Command({ Bucket, Prefix }));
        return (r.Contents ?? []).map((o) => o.Key).sort();
      } catch {
        return undefined;
      }
    },
    /** A table with a string partition key (and sort key), on-demand. */
    async createTable(TableName, pk, sk) {
      const AttributeDefinitions = [{ AttributeName: pk, AttributeType: 'S' }];
      const KeySchema = [{ AttributeName: pk, KeyType: 'HASH' }];
      if (sk) {
        AttributeDefinitions.push({ AttributeName: sk, AttributeType: 'S' });
        KeySchema.push({ AttributeName: sk, KeyType: 'RANGE' });
      }
      await c.ddb.send(
        new DDB.CreateTableCommand({
          TableName,
          AttributeDefinitions,
          KeySchema,
          BillingMode: 'PAY_PER_REQUEST',
        }),
      );
    },
    async describeTable(TableName) {
      try {
        return (await c.ddb.send(new DDB.DescribeTableCommand({ TableName }))).Table;
      } catch {
        return undefined;
      }
    },
    keyOf(tableOrIndex, type) {
      return tableOrIndex?.KeySchema?.find((k) => k.KeyType === type)?.AttributeName;
    },
    async getItem(TableName, Key) {
      try {
        return (await c.doc.send(new Doc.GetCommand({ TableName, Key }))).Item;
      } catch {
        return undefined;
      }
    },
    /** Every item of a (small) table, or undefined when the table is missing. */
    async items(TableName) {
      try {
        const out = [];
        let ExclusiveStartKey;
        do {
          const r = await c.doc.send(new Doc.ScanCommand({ TableName, ExclusiveStartKey }));
          out.push(...(r.Items ?? []));
          ExclusiveStartKey = r.LastEvaluatedKey;
        } while (ExclusiveStartKey);
        return out;
      } catch {
        return undefined;
      }
    },
    async putItems(TableName, items) {
      for (let i = 0; i < items.length; i += 25) {
        await c.doc.send(
          new Doc.BatchWriteCommand({
            RequestItems: {
              [TableName]: items.slice(i, i + 25).map((Item) => ({ PutRequest: { Item } })),
            },
          }),
        );
      }
    },
    parseJson,
    asArray,
    decodePolicy,
    allows,
  };
  return helpers;
}

export const sdk = { S3, SQS, SNS, DDB, Doc, IAM, STS, SM, SSM, CW, Logs };
