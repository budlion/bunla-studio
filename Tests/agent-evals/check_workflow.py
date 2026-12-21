"""Offline consistency checks for Bunla's contributor roles and procedures."""

from pathlib import Path
import re
import unittest

ROOT = Path(__file__).resolve().parents[2]
ROLES = ROOT / ".agents/roles"
ROUTES = ROOT / ".agents/workflows"
CORE = {
    "lead-agent", "product-manager", "experience-designer", "software-architect",
    "software-engineer", "code-reviewer", "qa-engineer", "technical-writer",
    "devops-engineer", "release-manager",
}
SPECIALISTS = {
    "music-education", "audio-specialist", "ai-specialist",
    "security-compliance", "performance-engineer",
}
PROCEDURES = {"feature", "bugfix", "research", "architecture-review", "release"}


def read(path):
    return path.read_text(encoding="utf-8")


class WorkflowTests(unittest.TestCase):
    def setUp(self):
        self.rules = read(ROOT / "AGENTS.md")
        self.guide = read(ROOT / "docs/Agent-Workflow.md")

    def test_directory_resolves_each_role_once(self):
        files = {f"{name}.md" for name in CORE}
        files.update(f"specialists/{name}.md" for name in SPECIALISTS)
        self.assertEqual(files, {p.relative_to(ROLES).as_posix() for p in ROLES.rglob("*.md")})
        directory = self.guide.split("## Role directory\n", 1)[1].split("\n## ", 1)[0]
        for path in sorted(files):
            with self.subTest(path=path):
                name = Path(path).stem
                self.assertEqual(directory.count(f"[{name}](../.agents/roles/{path})"), 1)
                content = read(ROLES / path)
                self.assertIn(f"`{name}`", content.splitlines()[0])
                parts = re.split(r"^## (.+)\n", content, flags=re.MULTILINE)
                self.assertEqual(parts[1::2], ["Inputs", "Work", "Authority", "Handoff", "Escalation"])
                self.assertTrue(all(body.strip() for body in parts[2::2]))

    def test_routes_and_owners(self):
        self.assertEqual({p.stem for p in ROUTES.glob("*.md")}, PROCEDURES)
        self.assertIn("docs/Agent-Workflow.md#role-directory", self.rules)
        self.assertIn("## Assignment and handoff\n", self.guide)
        for route in sorted(PROCEDURES):
            with self.subTest(route=route):
                path = f".agents/workflows/{route}.md"
                self.assertIn(f"({path})", self.rules)
                self.assertIn(f"(../{path})", self.guide)
                content = read(ROOT / path)
                self.assertIn("## Stop and resume\n", content)
                rows = [line for line in content.splitlines() if line.startswith("| ")][2:]
                self.assertGreater(len(rows), 0)
                for row in rows:
                    step, owner, evidence = [cell.strip() for cell in row.strip("|").split("|")]
                    self.assertTrue(step and evidence)
                    self.assertIn(owner, {f"[{role}](../roles/{role}.md)" for role in CORE})

    def test_modes_and_handoff(self):
        for mode in ("Quick", "Standard", "Swarm", "Research"):
            self.assertIn(mode, self.rules)
            self.assertIn(f"| {mode} |", self.guide)
        for field in ("Task ID and revision", "Objective", "Owner", "Budget", "Deliverables"):
            self.assertIn(f"{field} |", self.guide)
        self.assertIn("## Ownership and handoff", read(ROOT / ".github/pull_request_template.md"))


if __name__ == "__main__":
    unittest.main()
