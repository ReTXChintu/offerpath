---
id: cost-and-reliability
title: "Cost and reliability"
order: 13
minutes: 12
interviewWeight: 2
topics: [azure sla, availability zones, storage redundancy, cost management]
---

## step chain
title: Three nines in a row
kind: predict
minutes: 6
answer: 2

### concept
An **SLA** is a promise with money behind it: when the service is down for longer, you get a part of the bill back. It doesn't keep your shop open. And a request that needs **several** services only works when all of them do, so their availabilities are **multiplied**.

What you can do:

- **Fewer things in a row.** A part that can wait belongs behind a queue. Then the request works while that part is down.
- **Zones.** Three availability zones in a region have their own power and network. Many services need the right tier or a setting for it when they are created: zone-redundant App Service plans, `ZRS` storage, zone-redundant databases.
- **A second region**, for the few systems that need it. It costs double, and the data is the hard part.

Storage has names for how your data is copied:

| | Copies | Survives |
|---|---|---|
| **LRS** | 3 in one data centre | a broken disk or rack |
| **ZRS** | 3 in three zones | a data centre |
| **GRS** | LRS, and LRS in the paired region | a region, after a failover; the last minutes may be missing |
| **GZRS** | ZRS, and LRS in the paired region | both |

No copy protects you from your own `DELETE`. For that there are soft delete, versioning and backups.

Two numbers belong in every such talk: **RPO**, how much data you may lose, and **RTO**, how long you may be down.

### interview
Services in series multiply their availabilities, so a chain is always worse than its weakest link. I shorten the chain with queues, use zone redundancy as the default for production, and take a second region only if the RTO and RPO demand it. Geo-replication is asynchronous, so a failover can lose the last minutes. And redundancy is no backup: a wrong delete is copied everywhere, so I also turn on soft delete and versioning.

### task
Each request to your API needs App Service (**99.95%**), then a SQL database (**99.99%**), then Blob Storage (**99.9%**). One of them down means that the request fails.

What availability can you promise for the API at best, and how much downtime is that in a month of 30 days?

### choices
1. 99.95%, the average: about 22 minutes
2. 99.9%, the weakest of the three: about 43 minutes
3. about 99.84%: about 69 minutes
4. 99.99%, the best of the three: about 4 minutes

### why
0.9995 × 0.9999 × 0.999 = **0.9984**. A month has 43,200 minutes, and 0.16% of them are about **69 minutes**.

The weakest part is only an upper limit; the others add their own downtime. If the upload to Blob Storage could happen later, through a queue, that step would leave the chain of the *request*, and the promise gets better without a more expensive tier. (The queue is then in the chain instead. If it belongs to the same storage account, nothing is won.)

## step bill
title: Where does the money go?
kind: explain
minutes: 6
prompt: "Our Azure bill has doubled in three months, and the number of users hasn't changed. How do you find the reason, and what do you do so that it doesn't happen again?"
keyPoints: [open Cost analysis and group the cost by resource group or service or tag to see what has grown and since when, compare with deployments and changes at that time, check the usual suspects such as log ingestion and idle or oversized resources and forgotten test environments and data transfer, fix the cause with right-sizing or scale to zero or lifecycle rules or sampling, use reservations or savings plans only for a steady base load after cleaning up, set budgets with alerts and require tags such as owner and environment through Azure Policy, make the cost visible to the team that causes it and look at it regularly]

### concept
The pattern is always the same: **look, find the change, fix it, set an alarm**.

**Look.** *Cost analysis* in the portal shows the cost by day, grouped by service, resource group or **tag**. Tags such as `env`, `app` and `owner` only help if everybody sets them; **Azure Policy** can demand them.

**The usual suspects:**

- **Logs.** Log Analytics takes money for every gigabyte that comes in. One `debug` level left on in production can cost more than the app. Sampling, log levels, a daily cap.
- **Things that nobody uses**: test environments that run at night, disks and public IP addresses of deleted machines, an old App Service plan. An *empty* plan costs as much as a full one.
- **Too big**: a database on the tier from the load test. *Azure Advisor* lists candidates.
- **Provisioned but idle**: Cosmos DB with fixed RU/s for a peak once a day. Take *autoscale*, or *serverless* for small loads.
- **Traffic**: data that leaves Azure or crosses regions, and private endpoints, which cost by hour and by gigabyte.
- **Storage** that only grows: lifecycle rules, and old versions that soft delete and versioning keep.

**Fix**, and only then buy a discount. Reservations and savings plans bind you for one or three years: worth it for the steady part of the load, not for the waste.

**Alarm.** A **budget** sends a message at 80% and 100% of a sum. It doesn't stop anything; it only tells you.

### interview
I start in Cost analysis, grouped by service and by tag, to see what grew and on which day, and compare that with our deployments. Often it is log ingestion, forgotten environments or a tier that is too large. I fix the cause first, with sampling, scale to zero or right-sizing, and buy reservations only for the steady rest. Then I set budgets with alerts and require owner tags by policy, so that each team sees its own cost.
