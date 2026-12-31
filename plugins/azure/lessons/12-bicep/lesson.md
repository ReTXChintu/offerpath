---
id: bicep
title: "Infrastructure as code with Bicep"
order: 12
minutes: 22
interviewWeight: 2
topics: [bicep, arm templates, infrastructure as code, role assignments]
---

## concept
You write a `.bicep` file. The checks work out what a deployment of it would ask Azure for, and judge that, not your text; the list of resources shows under the checks. The compiler here is a small one made for this lab: it reads the language of these lessons, but it doesn't know every property of every resource, as the real `az bicep build` does. A misspelt property name is not noticed here.

## step storage
title: A storage account you can deploy twice
kind: code
lang: bicep
check: script
minutes: 9

### concept
**Bicep** is Azure's language for infrastructure. It is compiled to an ARM template (JSON) and sent to Azure Resource Manager. In AWS terms: the comfort of CDK, the engine of CloudFormation. But there is **no state file**, as Terraform has one: Azure itself is the state.

```bicep
@description('Where everything goes')
param location string = resourceGroup().location

@allowed(['dev', 'prod'])
param env string = 'dev'

var name = 'plan-files-${env}'

resource plan 'Microsoft.Web/serverfarms@2023-12-01' = {
  name: name
  location: location
  sku: {
    name: env == 'prod' ? 'P1v3' : 'B1'
  }
}

output planId string = plan.id
```

- `resource <symbol> '<type>@<API version>' = { … }`. The **symbol** (`plan`) is for this file; the `name` is the one in Azure.
- Strings have single quotes, `'${…}'` puts values in, and there are no commas at the ends of lines.
- A **child resource** names its parent: `parent: plan`. The container of a storage account is a child of its blob service, which is a child of the account and always called `default`.
- `uniqueString(resourceGroup().id)` gives 13 letters and digits that are **always the same** for this resource group. Storage account names are unique in the whole world, 3 to 24 characters, only lower-case letters and digits. This function solves it, without a new name at each deployment.

A deployment is **idempotent**: run it twice, and the second run changes nothing.

### interview
Bicep is a declarative language that compiles to ARM templates; there is no state file, because Resource Manager compares with what exists. I parametrise the environment, derive globally unique names with uniqueString from the resource group id, so that a second deployment hits the same resources, and set the safe defaults explicitly: no public blobs, no shared keys, TLS 1.2. In the pipeline I run what-if before the deployment.

### task
Write the file:

- parameters: `location` (by default the one of the resource group) and `env` (only `dev` or `prod`, by default `dev`);
- a storage account (`Microsoft.Storage/storageAccounts@2023-05-01`) of the kind `StorageV2`, with a valid name that is different in every resource group and stays the same for each deployment. The SKU is `Standard_ZRS` in `prod` and `Standard_LRS` in `dev`;
- its properties `allowBlobPublicAccess` and `allowSharedKeyAccess` are `false`, and `minimumTlsVersion` is `TLS1_2`;
- a private container `uploads` in it;
- an output `blobUrl` with the address of its blob service.

### hints
1. For the name, put a short prefix and the unique text together, and count: 24 characters at most, and no dashes.
2. The container needs two levels above it. Declare the blob service with the name default and the account as its parent, then the container with the blob service as its parent.
3. Don't build the address from the name: the account has a property primaryEndpoints with one address for each service.

## step roles
title: An identity and its roles
kind: code
lang: bicep
check: script
minutes: 8

### concept
The role assignments of lesson 2 belong in the same file as the app. Then nobody clicks them together in the portal, and nobody forgets them in the next environment.

A role assignment has a few habits of its own:

- Its **name must be a GUID**, and always the same one for the same assignment. `guid(scope, identity, role)` makes it out of the three things that identify it. With a random GUID, or one that forgets the role, the second deployment fails (`RoleAssignmentExists`).
- The role is given by its **id**, not its name: `subscriptionResourceId('Microsoft.Authorization/roleDefinitions', '<guid of the role>')`.
- `principalId` is the id of the **principal** in Entra ID: `identity.properties.principalId`. It is *not* `identity.id` (the resource) and not the client id.
- `principalType: 'ServicePrincipal'` avoids an error with a brand new identity that Entra ID doesn't know everywhere yet.
- `scope: container` puts it on one resource. Without it, it counts for the whole resource group.

For something that is already there or comes from another file, write `existing`: you get its id and properties, and nothing is created.

And **loops**: `resource x '…' = [for item in list: { … }]`.

By writing `identity.properties.principalId`, you also tell Bicep the order: the identity first, then the assignment. A `dependsOn` is hardly ever needed.

### interview
Role assignments live in Bicep next to the app. The name has to be a deterministic GUID, so I build it with guid() from scope, principal and role definition, which keeps redeployments idempotent. I assign to the managed identity's principal id, at the scope of the container or queue, and set principalType because of replication delays. References between resources give Bicep the order, so I rarely write dependsOn.

### task
The storage account exists already (it comes from another file), and the first lines are given. Add:

- a user-assigned managed identity (`Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31`) called `id-files-<env>`;
- two role assignments (`Microsoft.Authorization/roleAssignments@2022-04-01`) for it: **Storage Blob Data Reader** on the container `uploads` only, and **Storage Queue Data Message Processor** on the queue `jobs` only. The ids of the roles are given;
- an output `clientId` with the client id of the identity, which the app will need as a setting.

### hints
1. You can write the two assignments one below the other. A loop doesn't save much here, because the scopes are different resources.
2. Look at what makes an assignment unique: where, who, and which role. All three belong into the call that makes its name.
3. The identity has three different ids. The role assignment wants the one of the principal; the app wants the one of the client. Both are among its properties.

## step what-if
title: Gone from the file, gone from Azure?
kind: predict
minutes: 5
answer: 1

### concept
A deployment has a **mode**:

- **Incremental** (the default): create what is missing, change what is different. What is in the resource group but **not in your file stays untouched**.
- **Complete**: make the group exactly like the file, and **delete** everything else in it. Few people dare to use it, and Microsoft advises against it by now.

So deleting ten lines from a Bicep file deletes nothing in Azure. The old resource goes on running, costing money, with its open port. In Terraform it would be destroyed, because the state file remembers it.

The answer in Azure is a **deployment stack**: the deployment remembers its resources. What leaves the file is then detached or deleted, as you choose, and a stack can also protect its resources against changes by hand.

Before every deployment, run **what-if**. It shows what would be created, changed and deleted, like `terraform plan`:

```
az deployment group what-if --resource-group rg-files-dev --template-file main.bicep
```

One more surprise: inside *one* resource, incremental doesn't mean "merge". The properties you send replace the old ones. If you leave out app settings that somebody added by hand, they are gone.

### interview
ARM deployments are incremental by default: resources that disappear from the Bicep file stay in the resource group, unlike in Terraform with its state. To get clean-up I use deployment stacks rather than complete mode. In the pipeline, what-if runs on the pull request, so reviewers see the planned changes, and the deployment itself needs an approval for production.

### task
`main.bicep` has a storage account and a Redis cache, and both are deployed. The team doesn't need the cache any more. Somebody deletes the `resource redis …` block and runs the same command as always:

```
az deployment group create --resource-group rg-files-dev --template-file main.bicep
```

What happens to the cache?

### choices
1. It is deleted, because it is no longer in the file
2. It stays and goes on costing money
3. The deployment fails, because the file doesn't match the resource group
4. It is stopped, and deleted after 14 days

### why
The mode is incremental: Azure only looks at what the file **says**. It says nothing about a cache, so nothing happens to it. You remove it yourself (`az redis delete`), or manage the group with a deployment stack and `--action-on-unmanage deleteResources`.
