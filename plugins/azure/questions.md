# Azure interview questions

Short model answers. Say them in your own words, and link them to something you have built: in this lab, or at work. If you know a service only from here, say so: "I have practised it against the emulator". The scenario questions have no single right answer. The interviewer wants to hear how you look for the cause, how you limit the damage, and what you change afterwards.

## Foundations and identity

### 1. How is Azure organised?
A tenant in Microsoft Entra ID holds the identities. Subscriptions hang under it, perhaps in management groups; each is a border for billing and limits. Inside are resource groups, and every resource is in exactly one. I put together what is deployed and deleted together, usually one app in one environment. Everything goes through Azure Resource Manager, so roles, tags, locks and policies work the same everywhere.

### 2. You know AWS. What is different in Azure?
Most services have a counterpart: S3 and Blob Storage, Lambda and Functions, SQS and Queue Storage or Service Bus, DynamoDB and Cosmos DB. The main differences are in the organisation. Azure has resource groups. Permissions are role assignments on a scope instead of policy documents, and an NSG has priorities and deny rules, which a security group doesn't. I'd be honest about which services I have run in production and which I have only practised.

### 3. What is a managed identity, and why not a connection string?
It is an identity in Entra ID that Azure manages for my app. The code gets short-lived tokens from a local endpoint, so there is no secret to store, rotate or leak. A storage connection string contains an account key: full access, no expiry, no name in the logs. System-assigned identities live and die with one resource; a user-assigned one can be shared and can get its roles before the app exists.

### 4. How does DefaultAzureCredential find its credential?
It goes through a fixed list: environment variables, workload identity, managed identity, then developer tools such as the Azure CLI. The first one that is set up decides; if that one fails, the search ends with its error. That makes the same code work on a laptop and in Azure. In production I pin it to managed identity, so a forgotten environment variable can't change who the app is.

### 5. Scenario: a colleague is Owner of the subscription, and their script still gets a 403 when it reads a blob. Why?
Owner is a role for managing resources. Reading a blob is a data action and needs a data role, such as Storage Blob Data Reader. The portal often hides this, because an Owner may read the account key and the portal uses it. If the role was assigned just now, I'd also wait a few minutes, because assignments need time to take effect.

### 6. Scenario: an account key was committed to a public repository. What do you do?
First I make the key worthless: rotate it. The account has two keys, so I move the apps to the second one, then regenerate the first. Rewriting the Git history is not enough, because bots copy keys within minutes. Then I look at the storage logs for requests with that key, and find out which data was in reach, because that may have to be reported. Afterwards I remove the cause: managed identities, shared key access off for the account, and secret scanning in the repository.

## Storage and messaging

### 7. How do you let a browser upload a 2 GB file?
Not through my API. The API checks the user and returns a user delegation SAS for exactly one blob, with write permission and a short life. The browser uploads in blocks directly to storage. When it is done, a queue message or an Event Grid event starts the processing. The account needs a CORS rule for my web address, and I check the size and type afterwards, because the browser can send anything.

### 8. What kinds of SAS are there, and which one do you use?
A user delegation SAS is signed with a key from Entra ID on behalf of an identity; it can't do more than that identity and lives at most seven days. Service and account SAS are signed with the account key, so that key has to be somewhere, and taking a link back means changing the key. I use the user delegation SAS: one blob, only the permissions needed, a few minutes.

### 9. Two workers update the same blob. How do you avoid a lost update?
With the ETag. I read the blob, keep its ETag, and write with If-Match. If somebody else was faster, I get a 412, read again and repeat my change on the new content. For "create only if it isn't there", I use If-None-Match with a star. If the work itself must not run twice, I take a lease.

### 10. Queue Storage or Service Bus?
Queue Storage for simple, cheap background jobs, also with very many messages. Service Bus when I need more: order within a session, dead-lettering with a reason, topics with several subscribers, duplicate detection, scheduled messages or transactions. If it is a stream of events with high volume that several readers follow at their own pace, neither fits, and I take Event Hubs.

### 11. Scenario: a queue keeps growing, the workers are busy all the time, and the log shows the same error again and again. What is going on?
Probably a message that can never succeed, a poison message: it fails, comes back, and is taken again. I look at the delivery count and at one of these messages. In Service Bus, the broker moves it to the dead-letter queue after the maximum number of deliveries, so I check whether that number is far too high, and dead-letter permanent errors right away, with a reason. Queue Storage has no dead-letter queue; the Functions trigger moves a message to a poison queue after five tries, and in my own worker I do that by the dequeue count. If all messages fail, it isn't the message but something behind the worker, and then I'd pause the consumer instead of burning through the tries. Afterwards: an alert on the dead-letter or poison queue, and a tool to send its messages again.

### 12. Scenario: customers complain that some orders were processed twice. Where do you look?
All these queues deliver at least once, so a duplicate is normal; the bug is a handler that isn't idempotent. I look at what the double orders have in common: jobs longer than the lock or the visibility timeout, restarts at a deployment, or a sender that repeats its message with a new id. To stop it, I make the order id the key and store "done" in the same transaction as the effect. Then I extend the lock while the work runs, let the worker finish its messages before it stops, and send with a stable message id. I also need a list of the double orders, to repair them.

## Data

### 13. How do you choose a partition key in Cosmos DB?
It should have many different values, spread the writes evenly, and appear in the most frequent queries. For an order system that is often the customer id. The limits are 20 GB and 10,000 request units a second for one logical partition. A date is a bad key, because all of today's writes go to one place. For one very big value, I add a bucket to the key or use hierarchical partition keys.

### 14. What is a request unit, and how do you save them?
It is the currency of Cosmos DB: reading a 1 KB item by id and partition key costs one, a write around five, a query more. I read points instead of querying, keep queries in one partition, select only what I need, and leave fields that nobody filters by out of the index. Each response says its charge, so I measure instead of guessing. For uneven load, autoscale or serverless is cheaper than a fixed throughput for the peak.

### 15. Explain the consistency levels of Cosmos DB.
From strong to weak: strong, bounded staleness, session, consistent prefix, eventual. Session is the default and means that I read my own writes, as long as I send the session token along. The strong end costs double the RU for reads and more latency over regions. The weak end is cheap, and fine for things like counters of views.

### 16. Scenario: Cosmos DB answers 429, but the metrics show only 15% of the throughput in use. What is going on?
That smells like a hot partition. The throughput is divided among the physical partitions, and one of them gets most of the load. I look at the normalised RU consumption by partition key range and find out which key value is so busy. The SDK's retries hide a part of it at first. More throughput is a very expensive bandage. The fix is a better key: a synthetic key with a bucket for the busy value, or a cache in front if it is one item that everybody reads. Changing the key means copying the data to a new container.

## Compute

### 17. Which hosting plan for Azure Functions?
Flex Consumption for most new apps: it scales to zero, can reach a virtual network, and I can pay for always ready instances where a cold start hurts. Premium for steady load with warm instances. A Dedicated plan if we pay for App Service machines anyway. Container Apps if it must be my own container. The old Consumption plan is legacy.

### 18. Scenario: the first request in the morning takes six seconds. What do you do?
I check in Application Insights if it really is a cold start: only after quiet times, and the time is spent before my code runs. Then I look at my part: how much is loaded at the start, is the code bundled, are clients created once? If the rest still hurts, I set one always ready instance for the HTTP functions, or a minimum of one replica in Container Apps, and accept that cost. For a function that takes messages from a queue, I'd change nothing, because nobody waits for it.

### 19. App Service, Container Apps or AKS?
App Service for a normal web app or API: the least work, with slots for deployments. Container Apps when I have containers that scale by events, down to zero, or need jobs and traffic splitting, and nobody wants to run a cluster. AKS when we need Kubernetes itself, its operators and network rules, and have people for it. I start with the simplest one that fits.

### 20. How do you deploy without downtime on App Service?
I deploy to a staging slot, let it warm up with production's settings, and swap; the routing changes at once, and swapping again is the rollback. Settings of the environment, such as the database, are marked as slot settings, so they stay. Database migrations need two steps: first add what is new in a way that the old version still works, and remove the old part in a later release.

### 21. What is a Durable Functions orchestrator not allowed to do, and why?
Anything whose result can differ: the current time, random numbers, network calls. After each wait, the orchestrator runs again from the beginning and takes finished steps from its history. If the code then decides differently, the history no longer fits. That work goes into activities, which run at least once and so must be idempotent.

## Operations

### 22. What does an NSG do, and how are its rules evaluated?
It filters traffic at a subnet or network card, stateful, with allow and deny rules. The lowest priority number is read first, and the first match decides. At the end, default rules allow traffic within the virtual network and from the load balancer, and deny everything else that comes in. So if subnets shouldn't reach each other, I have to add a deny.

### 23. Scenario: after you turned off public access on the storage account, the app gets 403, although there is a private endpoint. What do you check?
First, what the name of the account resolves to from inside the app. If that is a public address, DNS is the reason: the private DNS zone is missing or not linked to the virtual network. Second, whether the app is in the network at all: App Service and Functions need VNet integration for outgoing calls. A 403 here comes from the public side of the storage account; a blocked port would show as a timeout. Only after that I look at the role assignments.

### 24. Scenario: the error rate goes up after a release. How do you use Application Insights?
I start with the damage: failed requests by operation for the last hour, compared with the hour before the release, with sampling taken into account. If the release is the likely cause, I swap the slots back first and search afterwards. Then I join the failed requests with exceptions and dependencies by operation id, to see what is behind them, and look at one complete trace. Later I add what was missing: an alert on the failure rate, and a check in the pipeline before the swap.

### 25. Why Bicep, and what happens when you delete a resource from the file?
It is declarative and readable, needs no state file, and supports new Azure features at once. Terraform is the better choice if there are several clouds. When I delete a resource from the file, it stays in Azure, because deployments are incremental. Deployment stacks can remove what is no longer in the file. In the pipeline, I run what-if on the pull request, so that everybody sees what will change.
