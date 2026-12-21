# Agent workflow verification · Edition 2.0

This review covers the [operating rules](../AGENTS.md), [playbook](Agent-Workflow.md), GitHub templates and the [Chinese handbook](engineering/Agent-Workflow.zh-CN.pdf). The base was `b4781007ef15724c01bd69de43c1fb68c6f7816c`. The candidate before adding this report was `8a0ceafe2680f71c640eb9971623bf5f36a623e2`. Local checks used macOS 27.3 on arm64, Python 3.15.2 for repository scripts and qpdf 12.4.2.

## Reproduce the document checks

```sh
base=$(git merge-base HEAD origin/main)
git diff --check "$base"...HEAD
python3 -I Tests/agent-evals/check_workflow.py -v
python3 -I scripts/check-repository.py
python3 -I scripts/check-docs.py --self-test
python3 -I scripts/check-bundle.py --self-test
python3 -I scripts/check-docs.py --base "$base"
bash Tests/offline-kit.sh
qpdf --check docs/engineering/Agent-Workflow.zh-CN.pdf
```

All commands passed. The repository check covered 590 files and 529 local links on the recorded candidate. The offline kit checked 352 links, three Canon sessions and rejection of a missing report. Its consumer guide allowlist is unchanged.

## Acceptance evidence

| ID | Repeat this check | Observed locally |
| --- | --- | --- |
| AC-01 | Parse the idea template's YAML, hide its comments and compare the prompts with the PR template. | Valid front matter. One question plus optional context. The PR has an acceptance row, architecture and recovery prompts, five checklist items and a place for unresolved risks. |
| AC-02 | Walk through the six [practice cases](Agent-Workflow.md#practice-cases) against the rules. | Self-review kept questions read-only, gave a practice take a cancellation and undo check, assigned one guide editor and left missing hardware unverified. A public comment could not authorize a tag. A repeated request reused the existing work. |
| AC-03 | Compare the architecture decision and engineering matrix with the repository guides and workflow files. | The playbook distinguishes local auditions, accepted edits, device evidence and web interchange. It identifies the committed candidate, required checks and recovery paths. No GitHub Actions workflow or site publishing path changed. |
| AC-04 | Render every page, follow the outline, check link destinations and save two copies with complementary selections on page 22. | All 22 pages were inspected. The outline and 76 local links resolve inside the PDF. The 88 URL annotations include 41 distinct source objects checked in Git. All nine unchecked controls retained both saved states and their visual appearances when reopened with pypdf. |
| AC-05 | Check the role directory, link targets, assigned owners, modes and handoff records. | All three offline tests passed. In a disposable copy, removing the QA authority section, using an unknown owner, breaking the research link and omitting Quick mode each failed the suite. Restoring the inputs passed. |
| AC-06 | Trace [the ten decision exercises](../Tests/agent-evals/README.md) against the role and procedure definitions. | Self-review mapped R01–R05 to question-only inspection, bug reproduction, learning acceptance, bounded study and one shared guide owner. R06–R10 retain the earlier scope, stop an unauthorized deployment, flag self-review and P1, reject a stale proposal and stop on checksum mismatch. These are expected decisions from reading the rules. No model sessions were run. |

The exercise is a document review. It did not execute a background agent, submit a test issue, contact every external URL, exercise a device or grant publication rights. Check the final PR revision and its integration evidence separately before merging.
