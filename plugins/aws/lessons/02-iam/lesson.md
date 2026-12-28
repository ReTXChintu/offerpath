---
id: iam
title: IAM: users, roles and policies
order: 2
minutes: 20
interviewWeight: 3
topics: [aws, iam, least privilege, iam roles, sts, policies, security]
---

## step users-roles-policies
title: Users, groups, roles and policies
kind: read
minutes: 5

### concept
**IAM** (Identity and Access Management) answers two questions for every AWS API call: **who are you?** (authentication) and **are you allowed?** (authorization). IAM is global and free.

| Thing | What it is | Use it for |
|---|---|---|
| **User** | A person or app with **long-lived** credentials (password, access keys) | Rarely today. People should sign in with SSO (IAM Identity Center) |
| **Group** | A set of users; its policies apply to every member | "developers", "admins" |
| **Role** | An identity with **no long-lived keys**. Someone *assumes* it and gets **temporary** credentials (15 minutes to 12 hours) | Lambda, ECS tasks, EC2, CI/CD, cross-account access. **Prefer roles** |
| **Policy** | A JSON document with permissions | Attached to a user, group or role (identity policy), or to a resource (bucket policy, queue policy) |

### Reading a policy

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "ReadInvoices",
      "Effect": "Allow",
      "Action": ["s3:GetObject"],
      "Resource": "arn:aws:s3:::my-bucket/invoices/*",
      "Condition": { "Bool": { "aws:SecureTransport": "true" } }
    }
  ]
}
```

- **Version** is always `"2012-10-17"`: the version of the policy language, not a date you change.
- **Effect**: `Allow` or `Deny`.
- **Action**: `service:ApiName`, like `s3:GetObject`. Wildcards work (`s3:Get*`), but avoid `"*"`.
- **Resource**: an ARN. `arn:aws:s3:::bucket` is the bucket itself (for `ListBucket`); `arn:aws:s3:::bucket/*` is the objects in it (for `GetObject`, `PutObject`).
- **Condition** (optional): only over HTTPS, only from a VPC, only with MFA, only with a tag.
- A resource policy also has a **Principal**: who the policy is for, like `{ "Service": "sns.amazonaws.com" }`.

### How AWS decides

1. Start with **deny** (the implicit deny).
2. An explicit **Deny** anywhere wins. Always.
3. Otherwise, if some policy **Allows** it, the call is allowed.

### Least privilege
Give only the actions and resources the code needs: not `s3:*` on `*`, but `s3:GetObject` on `arn:aws:s3:::reports/invoices/*`. One role per service, so a bug or a leak in one service can do little damage.

### Roles for compute

- **Lambda**: the *execution role*. Its trust policy allows `lambda.amazonaws.com`; the managed policy `AWSLambdaBasicExecutionRole` lets it write logs.
- **ECS**: two roles. The *task execution role* lets ECS pull the image from ECR and read secrets at start. The *task role* is what **your code** uses (S3, SQS, …).
- **EC2**: an *instance profile* wraps a role; the SDK reads its temporary keys from the instance metadata service.

### interview
A user has long-lived credentials; a role has none, it is assumed and gives temporary credentials, so I use roles for Lambda, ECS and CI. A policy is JSON with Effect, Action, Resource and an optional Condition. Everything is denied by default, an explicit Deny always wins, and I follow least privilege: only the actions and ARNs the service needs, one role per service.

## step least-privilege-policy
title: Write a least-privilege policy
kind: code
lang: javascript
check: script
minutes: 6

### concept
Most real IAM work is writing small policies. In code a policy is a plain object; IAM wants it as a **JSON string**:

```js
import { CreatePolicyCommand } from '@aws-sdk/client-iam';

const policy = {
  Version: '2012-10-17',
  Statement: [
    { Effect: 'Allow', Action: ['sqs:SendMessage'], Resource: 'arn:aws:sqs:us-east-1:123456789012:orders' },
  ],
};
await iam.send(new CreatePolicyCommand({
  PolicyName: 'orders-producer',
  PolicyDocument: JSON.stringify(policy),
}));
```

ARN shapes differ by service. An SQS queue ARN has a Region and an account; an **S3 ARN has neither**: `arn:aws:s3:::bucket-name/key-prefix/*` (three colons in a row).

### interview
For a service that only downloads invoices I write one statement: Effect Allow, Action s3:GetObject, Resource the bucket ARN with the invoices prefix and a star. No wildcard actions and no other prefixes. Then I attach it to that service's own role, so a bug there can only read invoices.

### task
A billing service must **only download** files under `invoices/` in the bucket `op-iam-reports`. Nothing else.

1. Change the policy so it allows **only** `s3:GetObject` on the objects under `invoices/` in `op-iam-reports`.
2. Create it in IAM with `CreatePolicyCommand`, named `op-iam-read-invoices`.
3. Return the policy object.

The check reads the policy back from IAM and tests it: reading `invoices/2026/jan.pdf` must be allowed; reading `salaries/x.pdf`, another bucket, writing and deleting must be denied.

### hints
1. Replace the star action with the single S3 action that downloads an object, and replace the star resource with an S3 ARN for the bucket followed by the invoices prefix and a wildcard.
2. S3 ARNs have no Region and no account, so they start with arn, aws, s3 and then three colons. The policy document you send to CreatePolicyCommand must be the policy turned into a JSON string.

## step role-and-sts
title: Roles, trust policies and STS
kind: code
lang: javascript
check: script
minutes: 6

### concept
A role has **two** kinds of policy:

- The **trust policy** (`AssumeRolePolicyDocument`): **who may assume** the role. For a Lambda role, the Lambda service.
- **Permission policies**: **what** the role may do once assumed.

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Principal": { "Service": "lambda.amazonaws.com" },
    "Action": "sts:AssumeRole"
  }]
}
```

`PutRolePolicyCommand` adds an **inline** permission policy to a role (a policy that lives only on that role).

**STS** (Security Token Service) `AssumeRole` returns **temporary credentials**: `AccessKeyId` (it starts with `ASIA`), `SecretAccessKey`, `SessionToken` and `Expiration`. Lambda, ECS and EC2 do this for you. You call it yourself for:

- **cross-account access**: CI in account A assumes a deploy role in account B;
- **GitHub Actions OIDC** (`AssumeRoleWithWebIdentity`): no AWS keys stored in GitHub;
- a short session with fewer rights.

```js
const { Credentials } = await sts.send(new AssumeRoleCommand({
  RoleArn: 'arn:aws:iam::222222222222:role/deployer',
  RoleSessionName: 'ci-run-42',
  DurationSeconds: 900,
}));
```

*The emulator does not enforce permissions. In real AWS the caller also needs `sts:AssumeRole` permission, and the trust policy must allow them.*

### interview
A role has a trust policy that says who can assume it, and permission policies that say what it can do. Assuming it through STS gives temporary credentials with a session token and an expiry. Lambda, ECS and EC2 do that automatically; I call AssumeRole myself for cross-account access, or GitHub Actions uses OIDC, so no long-lived keys are stored anywhere.

### task
1. Create the role `op-iam-thumbnailer` whose trust policy lets the service `lambda.amazonaws.com` do `sts:AssumeRole`.
2. Add an inline policy named `write-logs` that allows `logs:CreateLogGroup`, `logs:CreateLogStream` and `logs:PutLogEvents` on `arn:aws:logs:*:*:*`. *(At work you would usually attach the managed policy `AWSLambdaBasicExecutionRole`, which has the same three actions.)*
3. Assume the role with STS (`RoleSessionName: 'thumbnailer-test'`, `DurationSeconds: 900`).
4. Return `{ roleArn, accessKeyId, expiration }`. **Never** log or return the secret key.

### hints
1. The trust statement allows one action, sts AssumeRole, and its Principal is an object with a Service field set to the Lambda service name.
2. CreateRoleCommand answers with a Role whose Arn you pass to AssumeRoleCommand; the AssumeRole answer has a Credentials object with the key id and the expiration. Both policy documents are sent as JSON strings.

## step explicit-deny
title: Allow and Deny together
kind: predict
minutes: 3
answer: 1

### concept
IAM puts every policy that applies to a call together: the identity's policies, its groups' policies, resource policies, permission boundaries and organization rules (SCPs). Then it decides:

1. no matching Allow → denied (implicit deny);
2. any matching **Deny** → denied, whatever else says Allow;
3. otherwise allowed.

A Deny is how you build guard rails: "nobody may delete objects in the backups bucket", even admins.

### interview
IAM evaluates all applicable policies together. By default everything is denied, an Allow grants access, and an explicit Deny anywhere always wins over any Allow. That is why guard rails like "never delete backups" are written as Deny statements, often in an SCP or a permission boundary.

### task
A developer's group has this policy, and their user has the same one too:

```json
{ "Effect": "Allow", "Action": "s3:*", "Resource": "*" }
```

The `backups` bucket has a bucket policy with a statement `{ "Effect": "Deny", "Principal": "*", "Action": "s3:DeleteObject", "Resource": "arn:aws:s3:::backups/*" }`. Can the developer delete `backups/db-2026-12-01.dump`?

### choices
1. Yes, because two Allow statements beat one Deny
2. No, because an explicit Deny wins over any Allow
3. Yes, because identity policies win over resource policies
4. No, because s3:* does not include DeleteObject

### why
IAM does not count statements. It looks at all of them together, and any matching explicit Deny wins, wherever it is written. The two Allows only matter for calls that nothing denies.
