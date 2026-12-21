# Architecture review

Use for changed ownership, migration, concurrency, realtime audio, new services, privileges or public contracts. This review may stand alone or feed the calling feature or bug fix.

| Step | Accountable role | Evidence for the next owner |
| --- | --- | --- |
| Boundary | [lead-agent](../roles/lead-agent.md) | Identify the observed problem, affected users, current owner, decision needed and requested endpoint. |
| Decision | [software-architect](../roles/software-architect.md) | Map current and proposed paths. Compare extending the existing owner with alternatives. Record trade-offs, contracts, rejected paths, expected benefit, failure, migration and rollback in the decision template. |
| Challenge | [code-reviewer](../roles/code-reviewer.md) | Check shared state, drafts versus accepted edits, stale revisions, dependency direction and recovery. Record concerns separately from the proposal. |
| Evidence | [qa-engineer](../roles/qa-engineer.md) | Specify old-file, malformed, denial, cancellation, save-failure and performance cases as applicable. Require evidence for the stated risk. |
| Disposition | [software-architect](../roles/software-architect.md) | Record proceed, revise or study first. Give the caller the boundary, supporting checks, owner and revisit condition. |

## Stop and resume

If evidence is insufficient, isolate one reversible feasibility test. For a review-only request, deliver the decision record without editing production code. For approved implementation, return to the calling route at the next step.

[Operating rules](../../AGENTS.md) · [Assignment and handoff](../../docs/Agent-Workflow.md#assignment-and-handoff)
