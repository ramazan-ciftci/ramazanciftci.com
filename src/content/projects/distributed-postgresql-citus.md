---
title: 'Distributed PostgreSQL with Citus'
summary: 'Scaling a write-heavy multi-tenant PostgreSQL workload horizontally: choosing a distribution key, co-locating tables and knowing where sharding stops being free.'
order: 1
date: 2026-12-25
topics: ['PostgreSQL', 'Distributed Systems', 'Citus']
---

## Problem statement

A single PostgreSQL primary scales up well, until it does not. The usual pressure points are write throughput on one node, tables large enough that maintenance (vacuum, index builds, backups) becomes a scheduling problem, and working sets that no longer fit in memory. Read replicas relieve reads only. Horizontal write scaling means splitting data across nodes.

Citus turns PostgreSQL into a distributed database by sharding tables across worker nodes while keeping the PostgreSQL interface, extensions and tooling. The question is not "can it shard" but "will this workload shard well".

## Architecture

```
            applications
                 │
          ┌──────▼───────┐
          │ coordinator  │  metadata, query planning, DDL
          └──┬────┬────┬─┘
             │    │    │
        ┌────▼┐ ┌─▼───┐ ┌▼────┐
        │ w-1 │ │ w-2 │ │ w-3 │   shards (regular PostgreSQL tables)
        └─────┘ └─────┘ └─────┘
```

- **Coordinator:** holds table metadata and plans queries. Applications connect here.
- **Workers:** each stores a subset of shards as ordinary PostgreSQL tables.
- **Distributed tables** are hash-partitioned on a *distribution column* into shards (32 by default).
- **Reference tables** are small, rarely changing tables replicated to every node so joins stay local.

## Technical decisions and trade-offs

**Distribution column.** This is the decision that is hardest to undo. In a multi-tenant system a tenant identifier is usually the right key: most queries filter by tenant, so each query touches one shard.

**Co-location.** Tables distributed on the same column with the same shard count are co-located: rows with the same key live on the same worker. Joins and foreign keys between co-located tables run locally without moving data.

**What gets harder:**

- Queries that do not filter on the distribution column fan out to every shard.
- Unique constraints and primary keys must include the distribution column.
- Cross-shard transactions use two-phase commit and cost more than single-node ones.
- The coordinator is a single point of failure unless it has its own high availability setup.
- Schema design and query patterns now matter more, not less.

**When not to use it.** If the working set fits one well-sized node and the bottleneck is a missing index or a bad query, sharding adds operational cost without solving the problem. Fix the plan first.

## Implementation

```sql
CREATE EXTENSION citus;

SELECT citus_set_coordinator_host('coordinator', 5432);
SELECT citus_add_node('worker-1', 5432);
SELECT citus_add_node('worker-2', 5432);

-- A tenant-scoped table and a lookup table
SELECT create_distributed_table('events', 'tenant_id');
SELECT create_reference_table('event_types');

-- Rebalance shards after adding nodes
SELECT rebalance_table_shards('events');
```

Inspect how data is spread, and how a query is planned:

```sql
SELECT nodename, count(*) AS shards
FROM citus_shards
WHERE table_name = 'events'::regclass
GROUP BY nodename;

EXPLAIN SELECT count(*) FROM events WHERE tenant_id = 42;
-- a router plan (single shard) is what you want to see for tenant queries
```

## Measurements

No benchmark results are published in this write-up. A credible measurement needs a described setup, so the method is listed here instead:

- Same hardware class and PostgreSQL version for the single-node baseline and the cluster.
- Load generated with `pgbench` custom scripts that match the real query mix, not the default TPC-B-like test.
- Report throughput and p95/p99 latency, not averages, and include the shard count and distribution key.
- Test the awkward queries (cross-shard aggregates, rebalancing under load), not only the happy path.

## Failure modes to design for

- **Skewed tenants.** A distribution key with one very large tenant puts most of the load on one shard. Detect it early with per-shard size and query statistics.
- **Accidental fan-out.** A new query missing the tenant filter hits every worker. Track `citus_stat_statements` for multi-shard queries.
- **Worker loss.** Without shard replication or per-worker standbys, a worker failure makes its shards unavailable. Plan HA for workers and the coordinator, for example with Patroni, see [PostgreSQL HA with Patroni and etcd](/projects/postgresql-ha-patroni-etcd).
- **Logical replication and CDC.** Change data capture on a sharded cluster needs explicit design: slots exist per node, and shard moves change where changes are produced.
