---
title: 'PostgreSQL indexes: reading plans, choosing columns, finding the ones you should drop'
description: 'How to decide whether an index helps by reading the plan, how column order and partial indexes change the answer, and how to find unused or invalid indexes in production.'
date: 2026-12-24
updated: 2026-12-25
tags: ['PostgreSQL', 'Performance']
featured: true
---

An index is a trade: faster reads for a specific access path, paid for with slower writes, more disk and more maintenance. This post is about making that trade with evidence instead of habit. All commands run on stock PostgreSQL; table and column names are illustrative.

## Start from the plan, not from the schema

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM orders WHERE customer_id = 4217 AND status = 'open';
```

Things to read in the output:

- **Node type.** `Seq Scan` reads the whole table. `Index Scan`, `Index Only Scan` and `Bitmap Heap Scan` use an index.
- **Estimated vs actual rows.** A large gap means stale or insufficient statistics. Run `ANALYZE` first. An index will not fix a bad estimate.
- **`Buffers: shared hit/read`.** Reads from disk versus cache is often more informative than time on a cold system.
- **`Rows Removed by Filter`.** A big number means the access path fetches many rows and throws them away. That is the signature of a missing or poorly shaped index.

A sequential scan is not automatically wrong. When a query needs a large fraction of the table, scanning it sequentially is cheaper than thousands of random index lookups, and the planner knows this.

## Column order in composite indexes

```sql
CREATE INDEX CONCURRENTLY idx_orders_customer_status
  ON orders (customer_id, status);
```

A B-tree on `(customer_id, status)` serves filters on `customer_id` alone and on both columns. It does **not** serve a filter on `status` alone efficiently. Put the column used with equality in most queries first, and consider selectivity and sort requirements for the rest. Verify with `EXPLAIN`, do not assume.

## Partial and covering indexes

If you only ever query open orders, index only those rows:

```sql
CREATE INDEX CONCURRENTLY idx_orders_open_customer
  ON orders (customer_id)
  WHERE status = 'open';
```

The index is smaller, cheaper to maintain and the planner can use it only when the query's `WHERE` clause implies the predicate.

To allow an index-only scan, add non-key columns with `INCLUDE`:

```sql
CREATE INDEX CONCURRENTLY idx_orders_customer_cover
  ON orders (customer_id) INCLUDE (total_amount);
```

Index-only scans still depend on the visibility map, so they work best on tables that are vacuumed regularly.

## What an index costs

- Every `INSERT` and most `UPDATE` statements must maintain every index on the table. Updates that change an indexed column cannot use heap-only tuples (HOT), which increases write amplification and bloat.
- Indexes occupy disk and compete for cache.
- Low-selectivity columns rarely benefit: if a value matches half the table, the planner will prefer a scan.

## Find indexes that are not earning their keep

```sql
SELECT s.schemaname, s.relname AS table_name, s.indexrelname AS index_name,
       pg_size_pretty(pg_relation_size(s.indexrelid)) AS size,
       s.idx_scan
FROM pg_stat_user_indexes s
JOIN pg_index i ON i.indexrelid = s.indexrelid
WHERE s.idx_scan = 0
  AND NOT i.indisunique
  AND NOT i.indisprimary
ORDER BY pg_relation_size(s.indexrelid) DESC;
```

Treat the result as candidates, not a to-do list:

- Counters reset with `pg_stat_reset()` and are per node. Check every replica that serves reads before dropping anything.
- Wait long enough to include monthly or quarterly jobs.
- Keep indexes that back unique or foreign key constraints.

## Failure scenario: a failed `CREATE INDEX CONCURRENTLY`

If a concurrent build fails or is cancelled it leaves an **invalid** index behind. It is still maintained on writes but never used for reads.

```sql
SELECT indexrelid::regclass AS index_name
FROM pg_index
WHERE NOT indisvalid;
```

Drop it (`DROP INDEX CONCURRENTLY ...`) and retry. Also note that a concurrent build waits for older transactions to finish, so a long-running transaction can stall it.

## Practical workflow

1. Identify the expensive statements with `pg_stat_statements` (total time, not only mean time).
2. Read the plan with `EXPLAIN (ANALYZE, BUFFERS)`.
3. Create the candidate index with `CONCURRENTLY` and re-check the plan and the real latency.
4. Review `pg_stat_user_indexes` periodically and remove what is unused.

## References

- PostgreSQL documentation: [Using EXPLAIN](https://www.postgresql.org/docs/current/using-explain.html)
- PostgreSQL documentation: [Indexes](https://www.postgresql.org/docs/current/indexes.html), including partial indexes and index-only scans
- PostgreSQL documentation: [CREATE INDEX, building indexes concurrently](https://www.postgresql.org/docs/current/sql-createindex.html#SQL-CREATEINDEX-CONCURRENTLY)
- Related case study: [PostgreSQL bloat monitoring and remediation](/projects/postgresql-bloat-monitoring-remediation)
