---
id: basics
title: "Azure for someone who knows AWS"
order: 1
minutes: 11
interviewWeight: 3
topics: [azure, resource groups, subscriptions, azure resource manager, regions]
---

## concept
**What runs here.** No Azure account, no sign-in, no bill, and no request leaves your computer. Some of it is the real thing and some is a model, and you should know which:

- **Real:** the Azure SDK packages (`@azure/storage-blob`, `@azure/identity`, `@azure/functions` and so on), and **Azurite**, Microsoft's own storage emulator, for blobs, queues and tables. The code you write against them is the code you would write at work.
- **Small models written for this lab:** Microsoft Entra ID, managed identities and role assignments, Key Vault's server, the Functions host, Service Bus and Cosmos DB, a KQL runner, and a small Bicep compiler. They behave like Azure in the points a lesson is about, and simplify the rest: one region, no throttling except where a step needs it, role assignments that work at once.
- **Only read and predict:** App Service slots, AKS, private endpoints, Durable Functions.

So after this lab you can say that you practised Azure against emulators and know how the parts fit. It is no experience of running a production subscription, and an interviewer will notice the difference.

## step from-aws
title: The map from AWS to Azure
kind: read
minutes: 5

### concept
Azure puts everything in a tree:

```
Microsoft Entra tenant          your organisation's directory: people, apps, identities
└─ management groups            optional folders for subscriptions
   └─ subscription              a bill and a limit; dev and prod are often two of them
      └─ resource group         a folder with a life of its own: delete it and everything in it goes
         └─ resource            a storage account, a function app, a database
```

The **resource group** has no AWS counterpart. Every resource is in exactly one. Put things together that are deployed and deleted together, such as one app in one environment: `rg-files-dev`. The group has a region, but its resources may be in others.

**Azure Resource Manager (ARM)** is the one API behind the portal, the CLI, Terraform and Bicep. That is why permissions, tags, locks and policies work the same for every resource. A **lock** (`CanNotDelete`, `ReadOnly`) on a group protects what is inside.

| AWS | Azure | What is different |
|---|---|---|
| Account | Subscription | many subscriptions share one directory |
| IAM role of a Lambda or task | Managed identity | an identity with role assignments, not a policy document |
| IAM policy | RBAC role assignment | who + which role + on which scope |
| S3 bucket | Storage account → container | the account has the name, keys, network rules and redundancy |
| SQS | Queue Storage, or Service Bus queue | two services; lesson 5 is about the choice |
| SNS, EventBridge | Service Bus topics, Event Grid | |
| Kinesis | Event Hubs | speaks the Kafka protocol too |
| DynamoDB | Cosmos DB, Table Storage | |
| Lambda | Azure Functions | triggers and bindings, several hosting plans |
| Fargate, App Runner | Container Apps, App Service | |
| EKS | AKS | |
| Secrets Manager, KMS | Key Vault | one service for secrets, keys and certificates |
| CloudWatch, X-Ray | Azure Monitor, Application Insights | queries in KQL |
| CloudFormation, CDK | Bicep (compiles to ARM templates) | |

**Regions** have names such as `centralindia` and `westeurope`. Many have three **availability zones**. Most regions have a **paired region**, which geo-redundant storage copies to. A resource is zonal (you pick the zone) or zone-redundant (Azure spreads it), and you often have to ask for the second when you create it.

### interview
Azure is organised as tenant, subscription, resource group and resource, and everything goes through Azure Resource Manager, so access, tags and policies work the same way for each resource. A resource group holds what is deployed and deleted together. Coming from AWS, I map managed identities to IAM roles, storage accounts to S3 and Functions to Lambda, but I know RBAC differs: it is a role assigned to an identity on a scope.

## step scopes
title: Resource ids and scopes
kind: code
lang: javascript
check: script
minutes: 6

### concept
Every resource has an id that is also its path in the tree:

```
/subscriptions/1b2c…/resourceGroups/rg-files-dev/providers/Microsoft.Storage/storageAccounts/stfiles
```

You meet these ids everywhere: in logs, in role assignments, in Bicep. They do one important job: they are **scopes**. A role assigned on a scope counts for that resource and for everything below it. A role on the resource group reaches every storage account in it.

Two details cause real bugs in scripts that compare ids:

- Resource ids are **not case-sensitive**. One API answers `resourceGroups`, another `resourcegroups`.
- `rg-files` is not a parent of `rg-files-dev`, although one text starts with the other.

### interview
A resource id is the path from the subscription through the resource group to the resource, and the same path is used as the scope of a role assignment. Rights are inherited downwards, so I assign on the smallest scope that works: a container or a queue, not the subscription. When I compare ids in code I ignore case and compare whole segments.

### task
Write two functions:

- `isInScope(scope, resourceId)`: `true` when `resourceId` is the scope itself or something below it. Ignore upper and lower case and a `/` at the end. The scope `'/'` holds everything.
- `resourceGroupOf(resourceId)`: the name of the resource group as it is written in the id, or `null` when the id has none (a subscription, for example).

### hints
1. The safe way is to compare parts, not text. Cut both ids at the slashes and drop the empty parts; then the scope's parts must be the first parts of the id.
2. For the group's name, look for the part that says "resourceGroups" in any case, and take the one after it. Think about what you return when that part is not there.
