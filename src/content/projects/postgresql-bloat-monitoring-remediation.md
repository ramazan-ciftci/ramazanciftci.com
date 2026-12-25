---
title: 'PostgreSQL bloat monitoring and remediation'
summary: 'How dead tuples accumulate, why autovacuum sometimes cannot keep up, how to monitor bloat and the options for removing it with minimal locking.'
order: 3
date: 2026-12-25
topics: ['PostgreSQL', 'Performance']
---

## Problem statement

PostgreSQL uses MVCC: an `UPDATE` or `DELETE` does not remove the old row version, it marks it dead. `VACUUM` later makes that space reusable. When dead tuples are produced faster than they are cleaned, or cleanup is blocked, tables and indexes grow beyond the size of their live data. This is **bloat**. It wastes disk and cache, slows scans and index lookups, and in the worst case leads to transaction ID wraparound pressure.

Plain `VACUUM` makes space reusable inside the file but usually does not shrink it. Giving space back to the operating system needs a rewrite.

## Architecture

```
  PostgreSQL ──► postgres_exporter ──► Prometheus ──► Grafana + alerts
      │
      └── scheduled SQL checks (pgstattuple) for deeper, targeted measurement
```

Two levels of measurement:

1. **Cheap and continuous:** statistics views such as `pg_stat_user_tables`, scraped as metrics.
2. **Expensive and targeted:** `pgstattuple` on suspect tables, because it reads the whole relation.

## Technical decisions and trade-offs

**Estimates vs exact numbers.** Estimation queries are fast but can be wrong, especially for tables with wide or irregular rows. `pgstattuple` is exact but scans the table. Use estimates to find candidates and exact tools to confirm.

**Tune autovacuum before reaching for rewrites.** The default `autovacuum_vacuum_scale_factor` of 0.2 means a table with 100 million rows tolerates about 20 million dead rows before vacuum starts. Big hot tables need per-table settings.

**Remediation options:**

| Option | Locking | Notes |
|---|---|---|
| `VACUUM` | none that block reads or writes | Reuses space, rarely shrinks the file |
| `REINDEX INDEX CONCURRENTLY` | brief | Fixes index bloat online (PostgreSQL 12+) |
| `pg_repack` | brief at start and end | Rewrites table and indexes online, needs extra disk and an extension |
| `VACUUM FULL` | `ACCESS EXCLUSIVE` for the whole run | Blocks everything on the table, last resort |

## Implementation

Find tables where dead tuples are high or autovacuum is not keeping up:

```sql
SELECT relname,
       n_live_tup,
       n_dead_tup,
       round(100.0 * n_dead_tup / NULLIF(n_live_tup + n_dead_tup, 0), 1) AS dead_pct,
       last_autovacuum
FROM pg_stat_user_tables
ORDER BY n_dead_tup DESC
LIMIT 20;
```

Measure a suspect table exactly:

```sql
CREATE EXTENSION IF NOT EXISTS pgstattuple;
SELECT table_len, dead_tuple_percent, free_percent
FROM pgstattuple('public.orders');
```

Make autovacuum more aggressive on one hot table:

```sql
ALTER TABLE public.orders SET (
  autovacuum_vacuum_scale_factor = 0.01,
  autovacuum_vacuum_threshold    = 5000
);
```

Rebuild a bloated index without blocking writes:

```sql
REINDEX INDEX CONCURRENTLY idx_orders_customer;
```

## Measurements

No before-and-after results are published here. To make a bloat claim credible, record for each remediation:

- Table and index size before and after, from `pg_total_relation_size`.
- Duration and I/O of the operation, and the lock wait observed by other sessions.
- Query latency on the affected workload before and after, under comparable load.
- Whether bloat returns, and how fast. Remediation without fixing the cause is a recurring chore.

## Failure modes to design for

- **Long-running transactions** keep old row versions visible and stop vacuum from removing them. Alert on transaction age.
- **Abandoned replication slots** and `hot_standby_feedback` hold back the cleanup horizon in the same way.
- **`pg_repack` needs free disk** roughly equal to the table plus its indexes, and it can fail halfway on busy tables. Test on a copy first.
- **Reindex and repack add load.** Run them in a low-traffic window and watch replication lag.
