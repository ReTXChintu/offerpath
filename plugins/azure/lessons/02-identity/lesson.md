---
id: identity
title: "Identity: no keys in settings"
order: 2
minutes: 18
interviewWeight: 3
topics: [microsoft entra id, managed identity, defaultazurecredential, azure rbac, service principal]
---

## step credential-chain
title: Which credential wins?
kind: predict
minutes: 5
answer: 2

### concept
**Microsoft Entra ID** (called Azure Active Directory until 2023) is the directory that signs people and programs in. A program can be:

- a **service principal** with a secret or a certificate. Somebody has to store the secret, renew it, and clean up after a leak.
- a **managed identity**: a service principal that Azure owns. There is no secret you could see. Code that runs on Azure asks a local address for a token, and only that app gets one.
  - **System-assigned**: belongs to one resource and dies with it.
  - **User-assigned**: a resource of its own, shared by several apps. It exists before the app does, so its roles can be ready before the first start.

This is the IAM role of a Lambda function, under another name.

In code, `new DefaultAzureCredential()` tries a list, in this order:

1. **environment** variables with a service principal (`AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`)
2. **workload identity** (pods in AKS)
3. **managed identity**
4. your developer sign-ins: Visual Studio Code, **Azure CLI** (`az login`), PowerShell, Azure Developer CLI

So the same line works on your laptop and in Azure. A source that is **not set up** is skipped. A source that is set up and **fails** ends the search with its error.

In production, be exact: use `ManagedIdentityCredential`, or set `AZURE_TOKEN_CREDENTIALS=prod`. Then no forgotten variable changes who you are.

### interview
My apps run as a managed identity, so there is no secret to store, rotate or leak. In code I use DefaultAzureCredential, which takes the managed identity on Azure and my az login on the laptop. In production I pin it to managed identity, because environment variables come first in the chain and a forgotten one would silently change the identity.

### task
An App Service has a managed identity with the role **Storage Blob Data Reader**. From an earlier version of the app, three settings are still there: `AZURE_TENANT_ID`, `AZURE_CLIENT_ID` and `AZURE_CLIENT_SECRET`, for a service principal whose secret **expired last week**. The code uses `new DefaultAzureCredential()`.

What happens at the first read of a blob?

### choices
1. It works: the expired secret is skipped and the managed identity is used
2. It works: on App Service, a managed identity always comes first
3. It fails with an authentication error, and the managed identity is never tried
4. It fails with 403, because the two identities don't agree

### why
Environment variables come first. They are set, so this source is not "unavailable": it tries, Entra ID says the secret has expired, and the chain **stops with that error**. Only sources that are not set up are skipped.

The day before the secret expired was hardly better: the app ran as the old service principal, with that one's roles, and nobody noticed. The fix is to delete the three settings, and to pin the credential in production.

## step no-keys
title: From a connection string to a managed identity
kind: code
lang: javascript
check: script
minutes: 6

### concept
A storage account has two **account keys**. Whoever has one may do everything, with all data in the account, from anywhere, and the log shows no name. A **connection string** is such a key with an address. It ends up in settings, in a pipeline, in a chat message.

With an identity instead:

- the app's settings hold only an **address**, which is no secret;
- the SDK gets a token that lasts for hours, not for ever, and renews it by itself;
- what the app may do is decided by **role assignments**, and taking one away works without a new deployment;
- the logs say who it was.

Then switch the keys off for the whole account (`allowSharedKeyAccess: false`), as the account in this step has. A connection string is now worth nothing.

If an app has **user-assigned** identities, it must say which one it means, by its **client id** (an id, not a secret). Without it, Azure looks for the system-assigned identity.

Create the credential **once** and share it between clients. It keeps the token until shortly before it ends.

### interview
Connection strings contain an account key: full access, no expiry, no name in the logs. I replace them with the service's URL and a managed identity, give that identity a data role on just the container it needs, and disable shared key access on the account, so a leaked key is useless. With a user-assigned identity I pass its client id.

### task
The account refuses keys. Rewrite `openStorage(env)` so that it signs in with an identity:

- it returns a `BlobServiceClient` for the address in `env.STORAGE_BLOB_URL`;
- it uses the user-assigned identity whose client id is in `env.AZURE_CLIENT_ID`; when that setting is missing, it uses the app's system-assigned identity.

`readText` is finished.

### hints
1. The client class has a constructor that takes the address and a credential. The credential comes from the identity package, which you have to import.
2. The credential takes an options object. For DefaultAzureCredential the option for a user-assigned identity is called managedIdentityClientId; passing undefined there is the same as leaving it out.

## step least-privilege
title: The smallest role that works
kind: code
lang: javascript
check: script
minutes: 7

### concept
A **role assignment** has three parts: **who** (the identity), **what** (a role) and **where** (a scope). There is no JSON to write as in AWS; you pick from built-in roles, or define your own when none fits.

The trap that costs everybody an afternoon: **Owner and Contributor don't let you read data.** They are for *managing* the resource. Reading a blob is a *data action* and needs a data role:

| Role | Allows |
|---|---|
| Storage Blob Data Reader | read and list blobs |
| Storage Blob Data Contributor | also write and delete |
| Storage Blob Data Owner | also change access rights (POSIX permissions) |
| Storage Queue Data Message Sender | put messages in |
| Storage Queue Data Message Processor | peek, take and delete messages |
| Storage Queue Data Contributor | all of that, also create and delete queues |
| Storage Table Data Reader / Contributor | read rows / also write them |
| Key Vault Secrets User | read the values of secrets |

You see it as `403 AuthorizationPermissionMismatch`: you are signed in, but no role allows this. (A `401` means you are not signed in.) In real Azure a new assignment can take **up to ten minutes** to work, so a 403 right after a deployment is often only that. In this lab it works at once.

### interview
Azure separates managing a resource from using its data. Contributor can delete a storage account but can't read a blob with its identity; that needs a data role such as Storage Blob Data Reader. I assign the narrowest role on the narrowest scope, for example read on one container and message processor on one queue, and to an identity per app, so one hacked app can't reach the others' data.

### task
A worker takes messages from the queue `jobs` (and deletes them when they are done), reads files from the container `uploads`, and writes its output to the container `results`. It does nothing else.

Return its role assignments as a list of `{ role, scope }`. Roles are written with their names from the table. The parameter `scope` gives you the scopes: `scope.subscription`, `scope.group`, `scope.account`, `scope.container(name)` and `scope.queue(name)`.

### hints
1. Go through the three things the worker does, one by one. Each of them is one assignment: a data role, and the one container or queue it is about.
2. Contributor looks tempting for the queue, but this worker never sends a message. And no container but its own two should be reachable, so the scope is never the whole account.
