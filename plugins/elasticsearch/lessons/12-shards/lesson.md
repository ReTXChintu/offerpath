---
id: shards
title: Shards and replicas
order: 12
minutes: 16
interviewWeight: 3
topics: [elasticsearch, shards, replicas, routing, cluster health, sizing]
---

## concept
This lab has one node, so this lesson is for reading and thinking. It is enough to talk about the design, not to claim experience with running a cluster.

## step how-many
title: How many shards?
kind: predict
minutes: 6
answer: 0

### concept
An index is split into **primary shards**. Each one is a complete Lucene index and lives on one node. That is how an index can be bigger than one machine. A document goes to the shard `hash(_id) % number of primaries`, so that number is fixed when the index is made.

**More shards is not faster by itself.** Each search asks every shard and waits for the slowest. Each shard costs memory and open files, whether it is full or empty. Too many small shards (**oversharding**) is the most common design mistake.

Rules of thumb:

- between **10 and 50 GB** for a shard;
- at most 200 million documents in one;
- a small index gets **one** shard, which is the default;
- data that grows for ever, such as logs, gets a new index again and again instead of more shards.

If you chose wrong: the split and shrink APIs make a new index with more or fewer shards, or you reindex behind an alias.

### interview
I size shards by data: 10 to 50 gigabytes each. A few gigabytes get one primary shard. Every search goes to all shards, so many tiny shards make it slower and cost heap memory. The number of primaries is fixed at creation because it is part of the routing formula, so I plan for growth and keep an alias in front for a reindex.

### task
A shop has 800,000 products, 3 GB in total, and expects to double within two years. The cluster has 3 nodes. How would you start?

### choices
1. 1 primary shard, 1 or 2 replicas.
2. 3 primary shards, one for each node, 1 replica.
3. 20 primary shards, so there is room to grow.
4. 1 primary shard without replicas; the data is in the database anyway.

### why
3 GB, later 6 GB, is far below the size of one shard. With one primary, each search is answered by a single node, the scores have one set of statistics, and aggregations are exact. Replicas bring the throughput: with 2 of them, each of the 3 nodes has a full copy.

Three primaries would work too, but each search would then need all three. Twenty would be 150 MB each: overhead without any gain. Without a replica, the search is down as soon as one node restarts, and rebuilding it takes a while.

## step yellow
title: Yellow
kind: predict
minutes: 4
answer: 1

### concept
A **replica** is a copy of a primary shard on **another** node. It has two jobs: it takes over when the primary's node dies, and it answers searches too. Replicas make reading faster and writing a little slower, because each write goes to all copies. Their number can change at any time.

A replica never lives on the same node as its primary; that would protect nobody.

The cluster's health is a colour:

| | |
|---|---|
| **green** | all primaries and replicas have a place |
| **yellow** | all primaries work, at least one replica has no place. Everything can be found; the next failure can lose data |
| **red** | a primary is missing. Searches give incomplete results, and writes to that shard fail |

### interview
Green means that all shards are assigned. Yellow means that all data is there but some replicas aren't assigned, so there is no protection. Red means that a primary is missing and part of the data can't be reached. On a single node, every index with a replica is yellow, because a replica can't be on the same node as its primary.

### task
On your laptop, a single Elasticsearch node in Docker reports `yellow` right after the first index was created. What should you do?

### choices
1. Delete the index: yellow means that a part of the data is damaged.
2. Nothing is broken. For a development machine, set `number_of_replicas` to 0, or ignore it.
3. Wait: the replica is still being copied, and it turns green soon.
4. Add a second primary shard, so the replica finds a place.

### why
The default is one replica, and with one node there is no other place for it. It stays unassigned for ever, so waiting doesn't help. All data is there, and searches are complete.

In production, yellow deserves a look: a node is missing, or there aren't enough nodes for the number of copies. During a rolling restart it is normal for some minutes.

## step hot-shard
title: One shard sweats
kind: predict
minutes: 6
answer: 2

### concept
By default the `_id` decides the shard, which spreads documents evenly. With **custom routing** you choose: `routing: tenantId` puts all documents of a customer onto one shard. A search with the same routing then asks **one** shard instead of all. For many small tenants that is a great gain.

The risk is a **hot shard**: one that gets far more data or traffic than the others. The nodes with the other shards idle, and adding nodes doesn't help, because a shard can't be divided between machines.

Ways out:

- give the giant its own index, behind an alias with a filter;
- spread a tenant over some shards: a routing of tenant and a small number (`acme-0` … `acme-3`), or the setting `routing_partition_size`;
- drop the routing when there are only a few shards anyway.

Also remember: with custom routing, **every** read, update and delete by id needs the same value. Without it, the request looks on the wrong shard and says 404.

### interview
Routing by tenant means that a search touches only one shard, which is great for many small tenants. But if one tenant is much bigger, its shard becomes hot, and more nodes don't help. Then I move the big tenant to its own index behind an alias, or spread it over several routing values.

### task
A support tool has 400 customers in one index with 8 primary shards, routed by customer. One customer, Acme, has 45 % of all tickets. In the morning, searches of Acme **and of about 50 other customers** are slow, and the CPU of one node is at 100 %. The other nodes are bored.

What helps most?

### choices
1. Two more nodes, so the load is shared.
2. A second replica for every shard.
3. An index of its own for Acme; the other customers stay as they are.
4. 16 primary shards instead of 8, with the same routing.

### why
Acme's shard holds almost half the data and about 50 small customers who have the bad luck to hash to the same one. In an index of its own, Acme can have several shards without routing, and its neighbours have their peace again.

More nodes change nothing: that shard stays in one piece. With 16 shards and the same routing, Acme still has exactly one, only with 25 neighbours. More replicas help a bit with searches, because copies share the reading, but every copy is just as big and every write goes to all of them.
