---
title: 'Database automation with Ansible and AWX'
summary: 'Turning repetitive database operations into idempotent, reviewable and auditable automation: roles, check mode, AWX job templates and access control.'
order: 4
date: 2026-12-25
topics: ['Automation', 'Ansible', 'PostgreSQL']
---

## Problem statement

Manual database operations do not scale and do not leave a trail. Configuration drifts between servers, the same change is applied slightly differently each time, and it is hard to answer who changed what and when. The goal is not "script everything" but to make routine operations **repeatable, reviewable and auditable**, while keeping humans in control of risky steps.

## Architecture

```
  Git (roles, playbooks, inventory)
        │  review + merge
        ▼
  AWX (controller) ──► job templates ──► target hosts (SSH)
        │                                   │
   RBAC, credentials,                  PostgreSQL / OS
   schedules, audit log
```

- **Git** is the source of truth for automation code. Changes go through review.
- **AWX** runs jobs, stores credentials, enforces who may run what and keeps a record of every run.
- **Execution environments** pin Ansible and its collections, so a job behaves the same today and next quarter.

## Technical decisions and trade-offs

**Idempotent roles.** A task describes a desired state, not a sequence of commands. Running a role twice changes nothing the second time. That property is what makes dry runs and scheduled enforcement safe.

**Check mode and diff before apply.** `--check --diff` shows what would change. Not every module supports it perfectly, so treat it as strong evidence, not a guarantee.

**What to automate first.** Start with read-only and low-risk work (inventory, configuration audits, backup verification), then routine changes (parameter changes, user management), and keep irreversible actions behind an explicit approval.

**Secrets.** Credentials live in AWX credentials or a secrets manager, never in the repository or in job output. Mark tasks that handle secrets with `no_log: true`.

**Trade-off.** Automation concentrates power: a bad role runs everywhere at once. Limit the blast radius with inventory groups, `serial`, and a canary host first.

## Implementation

A small role task that manages a PostgreSQL parameter and reloads only when it changed:

```yaml
- name: Set work_mem
  community.postgresql.postgresql_set:
    name: work_mem
    value: 64MB
  become: true
  become_user: postgres
  notify: Reload PostgreSQL

# handlers/main.yml
- name: Reload PostgreSQL
  ansible.builtin.service:
    name: postgresql
    state: reloaded
```

A playbook that rolls through a group one host at a time and stops on the first failure:

```yaml
- hosts: postgres_replicas
  serial: 1
  max_fail_percentage: 0
  roles:
    - postgres_config
```

Dry run from the command line:

```bash
ansible-playbook site.yml -i inventories/prod --limit pg-replica-1 --check --diff
```

In AWX, each routine operation becomes a **job template** with a fixed project, inventory and credentials. A survey collects the few allowed inputs. Teams get permission to run a template without getting access to the underlying credentials.

## Measurements

No numbers are published here. Useful measures for an automation program:

- Share of routine operations performed through automation versus by hand.
- Configuration drift found by scheduled check-mode runs, and time to correct it.
- Lead time for a standard change, from request to completion.
- Failed or rolled-back changes, to judge whether the guardrails work.

## Failure modes to design for

- **A non-idempotent task** reports "changed" on every run, which hides real changes. Fix these first.
- **Configuration that needs a restart, not a reload.** Handlers must distinguish them, and restarts need coordination with HA tooling.
- **Drift between Git and reality** when people still make manual changes. Detect it with scheduled audit runs and treat findings as defects.
- **Shared credentials with too much power.** Scope credentials per environment and per role.
