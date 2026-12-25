---
title: 'PostgreSQL HA with Patroni and etcd'
summary: 'Automatic failover for PostgreSQL without split brain: how Patroni uses a consensus store, which timings matter, and what a failover really costs.'
order: 2
date: 2026-12-25
topics: ['PostgreSQL', 'HA / DR', 'Patroni']
---

## Problem statement

PostgreSQL streaming replication gives a standby, not high availability. Someone or something must decide when the primary is really gone, promote exactly one standby, make sure the old primary cannot accept writes, and point clients at the new primary. Done by hand it is slow. Done with ad hoc scripts it risks **split brain**: two nodes both believing they are primary.

## Architecture

```
  clients ──► HAProxy / VIP ──► current primary
                    ▲
         health check: GET :8008/primary
                    │
   ┌────────────┬───┴────────┬────────────┐
   │ pg-1       │ pg-2       │ pg-3       │
   │ Patroni    │ Patroni    │ Patroni    │
   └─────┬──────┴─────┬──────┴─────┬──────┘
         └────────────┼────────────┘
              etcd cluster (3 nodes)
              leader key with TTL
```

- **Patroni** runs next to each PostgreSQL instance and manages it.
- **etcd** is the distributed configuration store (DCS). It holds the *leader key*. Only the node that owns the key may run as primary.
- **HAProxy** (or a virtual IP) routes clients using Patroni's REST API, which answers `200` on `/primary` only for the leader.

The leader key has a TTL. The primary keeps renewing it. If the primary stops renewing, the key expires and a healthy replica can take it. Because etcd is a consensus system, two nodes cannot hold the key at once.

## Technical decisions and trade-offs

**Three etcd members, not two.** Consensus needs a majority. Three members tolerate one failure, two members tolerate none. Run etcd on separate failure domains from the database where possible.

**Timing parameters are a trade-off between speed and false failovers.**

| Setting | Meaning | Trade-off |
|---|---|---|
| `ttl` | How long the leader key lives | Lower: faster failover, more false positives |
| `loop_wait` | Interval of the HA loop | Lower: reacts faster, more DCS load |
| `retry_timeout` | Timeout for DCS and PostgreSQL calls | Lower: gives up sooner during hiccups |

A rule from the Patroni documentation: `loop_wait + 2 × retry_timeout` must not exceed `ttl`.

**Synchronous vs asynchronous replication.** Asynchronous replication can lose the most recent commits on failover. `synchronous_mode` avoids that at the price of write latency, and of blocking writes when no synchronous standby is available unless `synchronous_mode_strict` is off. Pick based on the business cost of lost transactions versus delayed ones.

**Switchover vs failover.** A planned switchover is a controlled handover with no data loss. A failover is a reaction to a failure and may lose asynchronous data. Practice both.

## Implementation

A minimal excerpt of the Patroni configuration:

```yaml
scope: pg-cluster
name: pg-1

etcd3:
  hosts: etcd-1:2379,etcd-2:2379,etcd-3:2379

bootstrap:
  dcs:
    ttl: 30
    loop_wait: 10
    retry_timeout: 10
    maximum_lag_on_failover: 1048576   # bytes a replica may lag and still be promoted
    synchronous_mode: true
    postgresql:
      use_pg_rewind: true
      parameters:
        wal_level: replica
        max_wal_senders: 10
        max_replication_slots: 10
```

HAProxy health check against the Patroni REST API:

```
listen postgres_primary
    bind *:5000
    option httpchk GET /primary
    http-check expect status 200
    default-server inter 3s fall 3 rise 2 on-marked-down shutdown-sessions
    server pg-1 pg-1:5432 check port 8008
    server pg-2 pg-2:5432 check port 8008
    server pg-3 pg-3:5432 check port 8008
```

Day-to-day operations:

```bash
patronictl -c /etc/patroni.yml list
patronictl -c /etc/patroni.yml switchover --candidate pg-2
```

`use_pg_rewind` lets a former primary rejoin as a replica without a full rebuild, provided it was started with data checksums or `wal_log_hints`.

## Measurements

No failover timings are published here. Failover time depends on `ttl`, the HA loop, replication lag and client retry behavior, so a number without its configuration is meaningless. A useful test records:

- Time from the primary failing to the first successful write on the new primary, measured from a client, not from the logs.
- The same measurement for a clean switchover.
- Data loss, measured as commits acknowledged before the failure that are missing afterwards, for both `synchronous_mode` settings.
- Behavior when etcd loses quorum: the primary should demote, not keep serving writes.

## Failure modes to design for

- **etcd outage.** Without quorum Patroni cannot confirm leadership and demotes the primary to avoid split brain. The database becomes read-only or unavailable even though PostgreSQL is healthy. etcd availability is database availability.
- **Network partition.** The primary partitioned away from etcd must stop accepting writes. A hardware or software watchdog adds a second line of defense.
- **Replica too far behind.** `maximum_lag_on_failover` prevents promoting a replica that would lose too much, but then there may be no eligible candidate.
- **Clients with stale connections.** HAProxy settings such as `on-marked-down shutdown-sessions` and sensible client retry logic decide how long applications see errors.
