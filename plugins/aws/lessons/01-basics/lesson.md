---
id: basics
title: AWS basics and the SDK v3
order: 1
minutes: 14
interviewWeight: 3
topics: [aws, regions, availability zones, shared responsibility, aws sdk, credentials]
---

## concept
Every code step runs your code against an **AWS emulator** (moto), not real AWS. It speaks the same API, so the SDK code is exactly the code you would write at work. It runs on the office server (over Tailscale) or on your own computer with Docker; you choose in the plugin's settings.

- The keys are fake (`test` / `test`), the account id is always `123456789012` and the Region is `us-east-1`.
- Your code is an ES module (`main.mjs`). It imports ready clients from `./aws.mjs` and commands from the real SDK packages, like `@aws-sdk/client-s3`.
- Before each check, every resource of the lesson (names starting with `op-<lesson>-`) is deleted and the step's starting resources are made again. You can't break anything.

## step regions-and-azs
title: Regions, Availability Zones and shared responsibility
kind: read
minutes: 4

### concept
A **Region** is a place in the world where AWS has data centers: `ap-south-1` (Mumbai), `us-east-1` (N. Virginia), `eu-west-1` (Ireland).

- Your data stays in the Region you choose (important for laws like GDPR).
- Pick a Region close to your users: lower latency.
- Prices and services differ a little per Region.

An **Availability Zone (AZ)** is one or more data centers with their own power, cooling and network. A Region has 3 to 6 AZs, a few kilometres apart, joined by very fast links (`ap-south-1a`, `ap-south-1b`).

If one AZ fails, your app keeps running in another one. So you run at least **two copies of everything, in two AZs**. This is **Multi-AZ**, the base of high availability.

| Scope | Services |
|---|---|
| Global | IAM, Route 53, CloudFront |
| Regional | S3 buckets, SQS, SNS, DynamoDB, Lambda, most services |
| Zonal | one EC2 instance, one EBS disk, one subnet |

**Edge locations** are hundreds of small sites CloudFront (the CDN) and Route 53 (DNS) use to answer users from nearby.

### The shared responsibility model

- **AWS secures the cloud itself:** buildings, hardware, network, the hypervisor, the software of managed services.
- **You secure what you put in it:** your data, IAM users and permissions, encryption settings, security groups, OS patches on your EC2 machines, your code.

The more managed the service, the less you do. On EC2 you patch the OS; on Lambda or DynamoDB AWS patches everything under your code, but IAM, data and code are still yours.

### interview
A Region is a geographic area with several isolated Availability Zones, and I deploy across at least two AZs so one data center failure does not take the app down. Under the shared responsibility model AWS secures the cloud itself, the hardware, network and managed service software, and I secure what I put in it: IAM, data, encryption, network rules and my code.

## step credential-chain
title: Where do credentials come from?
kind: predict
minutes: 3
answer: 2

### concept
You never pass keys in code. When you write `new S3Client({})`, the SDK looks for credentials in a fixed order, the **default credential provider chain**:

1. Environment variables: `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` (and `AWS_SESSION_TOKEN`).
2. The shared files `~/.aws/credentials` and `~/.aws/config` (SSO and profiles, chosen with `AWS_PROFILE`).
3. A web identity token (EKS pods, GitHub Actions OIDC).
4. The container credentials endpoint (the ECS **task role**).
5. The EC2 instance metadata service (the **instance role**).

The first source that has credentials wins. In Lambda, ECS and EC2 the SDK gets **short-lived credentials from the IAM role** automatically. Never hardcode keys, never commit them.

### interview
I never hardcode credentials. The SDK's default provider chain reads environment variables or a profile on my laptop, and on AWS it takes temporary credentials from the role of the Lambda function, ECS task or EC2 instance. So the code is just new S3Client with no keys, and the permissions live in IAM.

### task
A NestJS app runs as an ECS task that has a **task role** allowing S3 reads. A developer also put an old IAM user's keys into the task definition as the environment variables `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`. The code is `new S3Client({})`. Which credentials does the SDK use?

### choices
1. The task role's credentials, because roles always win over users
2. It fails, because two sources of credentials conflict
3. The old IAM user's keys from the environment variables, because they come first in the chain
4. None: the code must pass credentials to the client

### why
The chain stops at the first source that has credentials, and environment variables come first. So the app silently uses the old user's long-lived keys, with that user's permissions, and the task role is ignored. Remove the keys from the task definition: the task role is the safe way.

## step who-am-i
title: Clients and commands
kind: code
lang: javascript
check: script
minutes: 5

### concept
The AWS SDK for JavaScript **v3** is modular: one package per service.

```js
import { S3Client, ListBucketsCommand } from '@aws-sdk/client-s3';

const s3 = new S3Client({ region: 'ap-south-1' });       // create ONCE, reuse it
const res = await s3.send(new ListBucketsCommand({}));    // one command = one API call
console.log(res.Buckets);
```

- Every call has the same shape: `client.send(new SomethingCommand(input))`.
- Input and output use the AWS API names in **PascalCase**: `Bucket`, `Key`, `QueueUrl`. The output also has `$metadata` (HTTP status, request id).
- Errors are thrown. Look at `err.name`, for example `NoSuchKey` or `ConditionalCheckFailedException`.
- The SDK retries throttling and network errors for you (3 attempts with backoff by default).
- A list can be `undefined` when it is empty, so write `res.Buckets ?? []`.

In this plugin the clients come from `./aws.mjs`, already pointed at the emulator:

```js
import { s3, sts } from './aws.mjs';
import { ListBucketsCommand } from '@aws-sdk/client-s3';
import { GetCallerIdentityCommand } from '@aws-sdk/client-sts';
```

STS `GetCallerIdentity` answers "who am I?": the account, the ARN and the user id of the credentials in use. It is the first thing to run when you are not sure which account or role your code is using.

### interview
In SDK v3 each service is its own package. I create one client per service, reuse it, and call client.send with a command object whose input uses the AWS API's PascalCase names. Errors are thrown with a name I can check, and the SDK retries throttling for me. When I'm unsure which account or role my code runs as, I call STS GetCallerIdentity.

### task
Finish `main()` so it returns `{ account, arn, bucketCount }`:

1. call STS `GetCallerIdentityCommand` to get the `account` and the `arn`;
2. call S3 `ListBucketsCommand` and count the buckets.

### hints
1. GetCallerIdentity takes an empty input object and answers with fields named Account, Arn and UserId.
2. The bucket list is in the Buckets field of the ListBuckets answer, and it can be missing when there are no buckets, so fall back to an empty array before you take its length.
