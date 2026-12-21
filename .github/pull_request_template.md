## What changes for a musician?

Link the issue or request. Name the affected desk, build, platform and scope. Give the shortest way to see or hear the result. Identify any independent follow-up.

## Ownership and handoff

Name the lead, procedure and mode. Identify who implemented, reviewed and verified the change. Mark self-review explicitly. Link any unresolved findings, priority, next owner and the authorized stopping point.

## Architecture and recovery

Who owns the changed state? Link the decision and rejected alternative if a boundary changes. Describe project, plug-in, script or live compatibility, undo and redo, failed writes and recovery. For a local change, state what stays unchanged.

## How to verify

Give the base and tested commit, environment, commands and evidence. Add a row for each acceptance condition. Distinguish simulation from physical tests. For UI work include the actual window size and screenshots without private paths or recordings.

| ID | Starting state and action | Expected | Observed and evidence | Status |
| --- | --- | --- | --- | --- |
| AC-01 | | | | |

## Review checklist

- [ ] A regression case covers the change, including a refusal or recovery where relevant.
- [ ] Both language guides, generated editions and Unreleased notes match user-visible changes.
- [ ] The Skill, protocol references, capabilities and examples match the changed commands.
- [ ] Contributor and release instructions cover build or CI changes.
- [ ] The final candidate has the applicable CI results and full merge report. Any unresolved check is listed below.

### Delivery, exceptions and remaining risks

List untested devices, hosts and approvals, any documentation exception with a reason, and the next action. Identify automatic website effects of merging. Record any separate version, signing or rollback decision. Mark inapplicable checks with a reason.
