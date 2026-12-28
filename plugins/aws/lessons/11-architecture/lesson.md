---
id: architecture
title: Networks, databases and architecture
order: 11
minutes: 22
interviewWeight: 3
topics: [aws, vpc, security groups, rds, aurora, multi-az, high availability, scaling, cost, system design]
---

## step network-and-databases
title: VPC basics and picking a database
kind: read
minutes: 7

### concept
### The VPC
A **VPC** (Virtual Private Cloud) is your own private network inside a Region. Your servers, containers and databases live in it.

- **CIDR block**: the VPC's IP range, like `10.0.0.0/16` (65,536 addresses). Subnets take smaller pieces, like `10.0.1.0/24`.
- **Subnet**: a piece of the VPC in **one AZ**. For high availability you make subnets in at least two AZs.
- **Route table**: rules that say where traffic goes; every subnet uses one.
- **Internet Gateway (IGW)**: the door between the VPC and the internet.
- **Public subnet**: its route table sends `0.0.0.0/0` to the IGW. Load balancers and NAT gateways go here.
- **Private subnet**: no route to the IGW, so nobody on the internet can reach it. App containers and databases go here.
- **NAT Gateway**: in a public subnet; lets private resources make **outgoing** calls (npm install, calling Stripe) but blocks incoming ones. It costs money per hour and per GB.

| | Security group | Network ACL |
|---|---|---|
| Attached to | A network interface (EC2, ECS task, RDS, ALB) | A subnet |
| Rules | Allow only | Allow and deny |
| State | **Stateful**: the reply to an allowed request is allowed | Stateless: you must allow the reply traffic too |
| Typical use | The main firewall: "the database allows 5432 only from the app's security group" | An extra layer, like blocking an IP range for a subnet |

A security group rule can point to **another security group** instead of an IP: "RDS accepts 5432 from sg-app", even when the app's IPs change.

- **VPC endpoints**: a private task that calls S3 through the NAT pays NAT data fees. A **gateway endpoint** for S3 or DynamoDB is free and keeps traffic inside AWS. Interface endpoints (PrivateLink) exist for other services.
- Getting into private machines: **SSM Session Manager** (no open ports, no SSH keys, every session logged) instead of a bastion host.

### Picking a database

| Need | Pick |
|---|---|
| Relations, joins, transactions, ad-hoc reports, Prisma or TypeORM | **RDS PostgreSQL** (Aurora for more scale or faster failover) |
| Known, simple access patterns at huge scale, serverless | **DynamoDB** |
| Spiky relational load that should scale down when idle | **Aurora Serverless v2** |
| Very fast reads of hot data, sessions, rate limits | **ElastiCache** (Redis or Valkey) in front of the main database |
| Already on MongoDB | DocumentDB, or MongoDB Atlas on AWS |

| | Multi-AZ | Read replica |
|---|---|---|
| Goal | High availability: survive an AZ failure | Scale reads |
| Copy | Synchronous, to a standby in another AZ | Asynchronous (it can lag a little) |
| Can you read from it? | No (the classic standby is passive) | Yes, through its own endpoint |
| On failure | Automatic failover, same DNS name, 1 to 2 minutes | Promoted by hand |

**Lambda and RDS:** every Lambda environment opens its own connection, so 500 parallel functions mean 500 connections, and PostgreSQL runs out. Put **RDS Proxy** in between (a managed pool), create the client outside the handler, and cap the function's concurrency.

**Backups:** automated backups with **point-in-time recovery** (to any second in up to 35 days; the restore makes a new instance) and manual snapshots. DynamoDB has PITR too.

### interview
Only the load balancer and the NAT gateways sit in public subnets; app containers and the database live in private subnets in two AZs. Security groups are stateful allow-only firewalls, and I chain them: the ALB to the app on its port, the app to the database on 5432. For a normal business app I choose RDS PostgreSQL with Multi-AZ for failover and add read replicas and Redis when reads grow; Multi-AZ is a synchronous standby, read replicas are asynchronous and for reads. With Lambda in front of RDS I use RDS Proxy.

## step node-api-on-aws
title: A typical Node API on AWS, at scale
kind: read
minutes: 7

### concept
This is the standard answer for running a production NestJS or Express API on AWS. Many design questions start from it.

```
Users ─▶ Route 53 ─▶ CloudFront (CDN, WAF, TLS) ─┬─▶ S3: the React build
                                                 └─▶ ALB (public subnets, 2 AZs)
                                                       └─▶ ECS Fargate: NestJS tasks (private subnets, 2 AZs)
                                                             ├─▶ RDS PostgreSQL Multi-AZ (+ ElastiCache Redis)
                                                             ├─▶ S3 (user files, pre-signed uploads)
                                                             └─▶ SQS (+ DLQ) ─▶ worker service
Secrets Manager · CloudWatch logs, metrics, alarms · ECR + GitHub Actions (OIDC role)
```

- **Route 53**: DNS; `api.shop.com` is an alias to CloudFront.
- **CloudFront**: the CDN. HTTPS with an ACM certificate, caching, WAF rules. API paths are forwarded, not cached.
- **ALB**: spreads requests over healthy tasks, checks `/health`, routes by path or host.
- **ECS Fargate**: N copies of the NestJS image in private subnets, in at least two AZs, with auto scaling.
- **RDS** in private subnets; only the app's security group reaches 5432.
- **S3** for user files, uploaded by the browser with pre-signed URLs.
- **SQS + worker** for slow work (emails, PDFs, images), with a DLQ.
- **Secrets Manager**: ECS injects the secrets at start; the role can read only those.
- **CloudWatch** for logs, metrics, alarms → SNS → Slack; X-Ray or OpenTelemetry for traces.
- **CI/CD**: GitHub Actions assumes an IAM role through OIDC (no stored keys), pushes the image to ECR and updates the ECS service (a rolling or blue/green deploy).

### Scaling

- **Scale out**, not only up: more copies behind the load balancer. That needs **stateless** tasks: sessions in Redis (or JWTs), files in S3, never in memory or on local disk.
- ECS **target tracking**: "keep CPU at 60%" or "about 1,000 requests per target", with a minimum of 2.
- The database: a **cache-aside** layer in Redis (read the cache; on a miss read the database and store it with a TTL; delete the key on writes), read replicas, or hot data in DynamoDB.
- Queues absorb spikes; workers scale on the queue depth.

### High availability

- Everything in at least two AZs: ALB, tasks, NAT gateways, RDS Multi-AZ. S3, SQS, DynamoDB and Lambda are multi-AZ already.
- Health checks: the ALB stops sending traffic to a sick task, and ECS replaces it.
- **RPO**: how much data you may lose (say 5 minutes). **RTO**: how long you may be down (say 1 hour). Multi-Region is for disasters, and much more expensive.

### Cost

- Savings Plans for steady load (up to about 70% off); **Spot** for workers and batch jobs (up to about 90% off, but it can be taken back with 2 minutes' notice).
- Surprise bills: NAT gateway data, data transfer out and between AZs, logs without retention, idle load balancers, old snapshots.
- Lifecycle rules for S3, right-sizing from the CPU and memory graphs, and **AWS Budgets** alerts with cost allocation tags.

### interview
Route 53 to CloudFront with WAF, then an ALB in public subnets and a NestJS service on ECS Fargate in private subnets across two AZs, with RDS PostgreSQL Multi-AZ. Files go straight to S3 with pre-signed URLs, slow work goes through SQS to a worker with a DLQ, secrets come from Secrets Manager, and CloudWatch has the logs and alarms. The tasks are stateless so they scale out with target tracking, and I watch NAT and data transfer costs and use Savings Plans for the steady base.

## step photo-sharing-design
title: "Explain it: design a photo-sharing backend"
kind: explain
minutes: 6
keyPoints: [the browser uploads photos straight to S3 with pre-signed URLs, an S3 event and an SQS queue with a dead-letter queue drive thumbnail creation in a Lambda or worker, a stateless API on ECS Fargate behind an ALB serves the feed, metadata and follows live in RDS PostgreSQL Multi-AZ with a Redis cache, CloudFront serves the images and the app, everything runs in at least two Availability Zones, CloudWatch alarms watch errors and latency and the DLQ]

### concept
In a small system design question there is no single right answer. Interviewers want to see that you ask about scale first, draw the main path of a request, move slow work to the background, think about failures, security and cost, and say **why** you pick each service.

A simple order for your answer: requirements → the upload (write) path → processing → the read path (the API) → data → availability → security → monitoring → cost. Speak for about two minutes.

### prompt
An interviewer asks: "Design the backend of a photo-sharing app. Users upload photos up to 20 MB from a React app, we make small and medium thumbnails, and a feed shows the latest photos of the people you follow. About 50,000 daily users, busiest in the evening, and it must keep working if one Availability Zone fails. Which AWS services do you use, and why?"
