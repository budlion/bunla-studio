# Bug fix

Use for an observed regression or broken task. For a question about whether a bug exists, inspect and report only.

| Step | Accountable role | Evidence for the next owner |
| --- | --- | --- |
| Triage | [lead-agent](../roles/lead-agent.md) | Check duplicates, known versions, target host, original data risk and scope. Preserve a safe copy. |
| Reproduction | [qa-engineer](../roles/qa-engineer.md) | Record an isolated fixture, expected and actual behavior and failing steps. For a clipped menu record viewport, language, keyboard and touch equivalents. |
| Correction | [software-engineer](../roles/software-engineer.md) | Capture the smallest useful regression, identify the responsible module, fix it and repeat the failure case and adjacent behavior. |
| Review | [code-reviewer](../roles/code-reviewer.md) | Check whether the fix hides a symptom or weakens tests. Review newly affected code on every correction. |
| Verification | [qa-engineer](../roles/qa-engineer.md) | Repeat the original task on the corrected SHA, including the failure path and another supported size or host if affected. Return the evidence. |
| Handoff | [devops-engineer](../roles/devops-engineer.md) | Confirm applicable documentation and rollback notes. Record the tested candidate and CI state before authorized integration. |

## Stop and resume

If reproduction is unavailable, identify the missing build, fixture or device. Continue safe checks. Report uncertainty. A suspected fix cannot be described as a verified resolution.

[Operating rules](../../AGENTS.md) · [Assignment and handoff](../../docs/Agent-Workflow.md#assignment-and-handoff)
