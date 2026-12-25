---
title: 'Secure infrastructure on a free cloud: the guardrail approach'
description: 'A three-layer protection scheme that makes exceeding Always Free limits structurally impossible, and why no single layer is enough.'
date: 2026-12-23
tags: ['Infrastructure', 'OpenTofu', 'Security']
featured: true
---

On a free cloud tier the biggest risk is not an attack, it is **accidentally creating a paid resource**. One typo, one wrong shape or one copied example is enough. The fix is not to try to be careful, it is to make the mistake structurally impossible.

## Three layers of protection

A single check catches nothing once the check itself breaks. That is why I use three independent layers:

1. **Input validation:** variables are rejected at plan time.
2. **Totals check:** the combined CPU, RAM and disk of all machines is compared with the limit.
3. **Plan audit:** the JSON output of the generated plan is scanned by a separate script that does not trust the HCL at all.

### 1. Input validation

```hcl
variable "shape" {
  type = string

  validation {
    condition     = contains(["VM.Standard.A1.Flex", "VM.Standard.E2.1.Micro"], var.shape)
    error_message = "Only Always Free shapes are allowed."
  }
}
```

### 2. Totals check

```hcl
resource "terraform_data" "free_tier_guard" {
  lifecycle {
    precondition {
      condition     = local.a1_ocpus_total <= 4
      error_message = "A1 OCPU total exceeds the Always Free limit of 4."
    }
  }
}
```

### 3. Independent plan audit

This is the layer that makes the real difference. The auditor reads the plan's **resulting state** and fails on any resource type that is not on the allowlist:

```python
for r in resources:
    if r["type"] not in allowed:
        errors.append(f"{r['address']}: '{r['type']}' is not on the allowlist")
```

> If you haven't tested a security control, you don't know that it works. Write a **negative test** for every layer: exceed the limit on purpose and watch the plan fail.

## Lessons learned

- My audit script crashed on its first run because the provider returned some numbers as strings. The crash was good: instead of passing silently it **failed on the safe side** (fail-closed).
- `data` sources also appear in the plan output, so it raised a false alarm at first. I narrowed the audit to `managed` resources only.
- A budget alert is a smoke detector, not a fire door. The real barrier is the layers above.

The result: staying inside the free tier is not a habit, it is a property of the build.
