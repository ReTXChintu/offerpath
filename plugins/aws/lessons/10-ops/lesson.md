---
id: ops
title: Config, secrets, monitoring and compute
order: 10
minutes: 20
interviewWeight: 2
topics: [aws, secrets manager, parameter store, cloudwatch, monitoring, ecs, fargate, ec2, x-ray]
---

## step secrets-and-parameters
title: Secrets Manager and Parameter Store
kind: code
lang: javascript
check: script
minutes: 6

### concept
Config and secrets do **not** belong in code, in git or in a Docker image. AWS has two stores:

| | Secrets Manager | SSM Parameter Store |
|---|---|---|
| For | Secrets: database passwords, API keys | Config values, and simple secrets (`SecureString`) |
| Rotation | **Built-in automatic rotation** (RDS passwords, through a Lambda) | None built in |
| Cost | About $0.40 per secret per month, plus API calls | Standard parameters are free |
| Shape | Often one JSON string with several fields | One value per name, in a path tree: `/app/prod/LOG_LEVEL` |
| Encryption | Always (KMS) | `SecureString` uses KMS |

```js
const { SecretString } = await secrets.send(new GetSecretValueCommand({ SecretId: 'prod/orders/db' }));
const db = JSON.parse(SecretString);

const { Parameters } = await ssm.send(new GetParametersByPathCommand({
  Path: '/orders/prod', Recursive: true, WithDecryption: true,
}));
```

- Load secrets **once at startup** (or cache them with a TTL), not on every request: it is slow and costs money. In Lambda, load them in the init phase or use the *Parameters and Secrets Lambda extension*.
- ECS can inject secrets as environment variables (`secrets: [{ name: 'DB_PASSWORD', valueFrom: '<secret ARN>' }]` in the task definition); that uses the task **execution** role.
- IAM: allow only `secretsmanager:GetSecretValue` on that one secret's ARN.
- **Never log secrets.** Log which keys you loaded, not their values.

### interview
I keep secrets out of code and images. Database credentials live in Secrets Manager, ideally with automatic rotation, and plain config lives in Parameter Store under a path per environment. The app loads them at startup with a least-privilege role and caches them, or ECS injects them as environment variables. And secrets are never logged.

### task
The secret `op-ops-db` (JSON with `username`, `password`, `host`, `port`) and the parameters `LOG_LEVEL` and `FEATURE_NEW_CHECKOUT` under `/op-ops/app` exist.

1. Read and parse the secret.
2. Read every parameter under `/op-ops/app` with `GetParametersByPathCommand`.
3. Add the parameter `/op-ops/app/API_URL` = `https://api.example.com` (`Type: 'String'`).
4. Return `{ db: { host, port, user, password }, logLevel, newCheckout }`, where `newCheckout` is a **boolean**.
5. Log which config keys were loaded, but **never** the password.

### hints
1. The secret's value comes back as a string in SecretString, so parse it. Parameter names come back with the whole path, so keep only the part after the last slash.
2. Parameter values are always strings: compare the feature flag with the text true to get a boolean. Log the config's key names instead of the config object.

## step cloudwatch
title: CloudWatch logs, metrics and alarms
kind: code
lang: javascript
check: script
minutes: 7

### concept
### Logs

- Lambda and ECS (the awslogs driver) send `stdout` and `stderr` to **log groups** (one per app), split into **log streams** (one per instance or container).
- Log **JSON** (structured logs, pino in NestJS): `{"level":"error","requestId":"…","userId":42,"msg":"payment failed"}`. **Logs Insights** can then query fields: `filter level = "error" | stats count() by bin(5m)`.
- Set a **retention** (say 30 days): the default is "never expire", and the bill grows forever.
- **Metric filters** turn log lines into metrics (count the lines with "ERROR").

### Metrics

- AWS services publish metrics for free: the ALB's `HTTPCode_Target_5XX_Count` and `TargetResponseTime`; Lambda's `Errors`, `Duration`, `Throttles`; SQS's `ApproximateAgeOfOldestMessage`; RDS's `CPUUtilization`, `FreeStorageSpace`.
- A metric is a **namespace** + a **name** + **dimensions** (`Service=orders`). You can publish **custom metrics** (orders created, failed payments) with `PutMetricData`, or as a JSON log line in the Embedded Metric Format.
- Watch **p95 and p99** latency, not only the average.

### Alarms
An alarm watches one metric: "**if** the Sum of 5XX is above 5 **for** 1 period of 60 seconds → ALARM → notify an SNS topic" (email, Slack, PagerDuty), or scale out. States: `OK`, `ALARM`, `INSUFFICIENT_DATA`. With `TreatMissingData: 'notBreaching'`, a quiet night with no traffic doesn't page anyone.

### Tracing and auditing

- **X-Ray** (or OpenTelemetry through ADOT) follows **one request** across services: API Gateway → Lambda → DynamoDB → SQS. You see where the time goes. It answers "why is this API slow?".
- **CloudTrail** is the audit log of AWS API calls ("who deleted this bucket?"). Not the same as CloudWatch.

Careful: the Logs client uses camelCase fields (`logGroupName`, `retentionInDays`), the CloudWatch client PascalCase (`MetricName`, `Namespace`).

### interview
I log structured JSON to CloudWatch Logs with a request id and a retention. I watch the built-in metrics, like the 5XX count, p99 latency, Lambda errors and throttles and the age of the oldest queue message, plus custom business metrics, with alarms that notify an SNS topic. For slow requests across services I use X-Ray or OpenTelemetry traces, and CloudTrail tells me who changed what.

### task
1. Create the log group `/op-ops/orders-api` with a retention of **14 days**.
2. Publish a custom metric with `PutMetricDataCommand`: namespace `Offerpath/OrdersApi`, metric `OrdersCreated`, value `3`, unit `Count`, dimension `Service=orders`.
3. Create the alarm `op-ops-api-5xx` with `PutMetricAlarmCommand`: the metric `HTTPCode_Target_5XX_Count` in the namespace `AWS/ApplicationELB`, statistic `Sum`, period `60`, 1 evaluation period, threshold `5`, `GreaterThanThreshold`, and `TreatMissingData: 'notBreaching'`.
4. Return the alarm's `StateValue` from `DescribeAlarmsCommand`.

### hints
1. The log group and its retention are two calls on the logs client, with camelCase field names. The metric data is a list of objects, each with a name, a value, a unit and a list of dimensions that have a Name and a Value.
2. The alarm takes the namespace, metric name, statistic, period, evaluation periods, threshold, comparison operator and missing-data rule as separate PascalCase fields. DescribeAlarms with the alarm's name answers with a MetricAlarms list.

## step compute-choices
title: Lambda vs ECS Fargate vs EC2
kind: read
minutes: 5

### concept
AWS gives you three main ways to run a Node API. They differ in how much you manage and how you pay.

- **API Gateway + Lambda**: you give AWS a function; it runs it per request. No servers. Pay per request.
- **ECS on Fargate**: you give AWS a Docker image; it runs the containers. No servers to patch. Pay per running container (vCPU and memory per second).
- **EC2**: you rent a virtual machine and install Node, PM2, updates, everything. Pay per running machine.

| | Lambda | ECS Fargate | EC2 |
|---|---|---|---|
| Ops work | Lowest: no OS, no containers | Low: you build the image | Highest: OS patches, scaling, disks |
| Scaling | Per request, very fast; account concurrency limit | Service auto scaling; new tasks take about a minute | Auto Scaling Group; minutes to boot |
| Cost | Per request + GB-seconds; zero when idle | Per task per second, also when idle | Per instance; cheapest per CPU with Savings Plans or Spot |
| Cold starts | Yes | No | No |
| Long work | 15 minutes per call; API Gateway waits about 29 s | No limit | No limit |
| WebSockets | Only through API Gateway's WebSocket API | Yes, Socket.IO behind an ALB | Yes |

Other options, one line each: **App Runner** (a container or repo in, an HTTPS URL with auto scaling out), **Elastic Beanstalk** (an older platform that builds EC2 + load balancer + scaling from your code), **EKS** (managed Kubernetes: powerful, a lot of work; use it when the company already runs Kubernetes).

### Where does NestJS fit?

- **ECS Fargate** is the most natural: a Docker image in ECR, a service behind an ALB, the app starts once and stays warm.
- **Lambda** works with an adapter (like `@codegenie/serverless-express`); keep the app outside the handler. NestJS's boot time makes cold starts longer.
- **EC2** with PM2 or Docker: full control, but you own patching and scaling.

**A simple rule:** spiky or low traffic, short requests, event-driven work (S3 events, SQS jobs, schedules) → Lambda. Steady traffic, long connections, a big framework → ECS Fargate. Special needs (GPUs, a custom OS, very cheap steady load with a team to run it) → EC2.

### interview
I pick by traffic shape and ops cost. For an always-on NestJS API with steady traffic I use ECS Fargate behind an ALB: no servers to patch and no cold starts. For event-driven jobs and spiky, low traffic I use Lambda, because it scales per request and costs nothing when idle. EC2 only when I need full control of the machine. Lambda stops at 15 minutes, so long jobs go to Fargate.
