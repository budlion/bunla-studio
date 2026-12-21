# Integration and release

Use only for the requested stage of delivery. A status question needs inspection alone. A merge request may end with the integrated SHA. A release needs a separate decision covering its channel.

| Step | Accountable role | Evidence for the next owner |
| --- | --- | --- |
| Scope | [lead-agent](../roles/lead-agent.md) | Identify candidate, authorized stage, target, channel, version, account and permitted effects. Check for automatic site deployment before a merge. |
| Eligibility | [devops-engineer](../roles/devops-engineer.md) | Confirm the exact tested candidate, current target, approvals, open findings, required CI and local merge gate. Resolve conflicts and rerun checks before integration. Verify the reviewed main revision for a release. |
| Integration | [devops-engineer](../roles/devops-engineer.md) | Only when requested and eligible, merge and verify the integrated SHA. For a previously integrated revision verify its identity without merging again. |
| Delivery | [release-manager](../roles/release-manager.md) | Only within the release decision, follow the release guide. Confirm signing and channel separately. Record release identifiers, checksums and published URLs. |
| Verification | [qa-engineer](../roles/qa-engineer.md) | Verify authorized downloads, checksums, launch or upgrade, older projects and site metadata where applicable. Report partial or unavailable checks. |
| Close | [lead-agent](../roles/lead-agent.md) | Distinguish merged, packaged, published and verified. Link evidence, channel, open work and recovery owner. |

## Stop and resume

Stop before any unapproved step or failed required check. A failed rollout keeps the last known good reference. Prepare a scoped recovery for authorization. Never silently move a published tag or treat a PR as permission to sign.

[Operating rules](../../AGENTS.md) · [Assignment and handoff](../../docs/Agent-Workflow.md#assignment-and-handoff)
