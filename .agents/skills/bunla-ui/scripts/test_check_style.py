#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Exercise the public command in isolated checkouts, without modifying Bunla."""
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path


def run_case(src, name, tokens, files, expected, use_repo=True, extra=(), outside=None, message=None):
    with tempfile.TemporaryDirectory(prefix="style test ") as tmp:
        root = Path(tmp)
        skill, repo = root / "skill dir", root / "repo dir"
        script, refs = skill / "scripts" / "check_style.py", skill / "references" / "tokens.json"
        for d in (script.parent, refs.parent, repo):
            d.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, script)
        if tokens is not None:
            refs.write_text(json.dumps(tokens), encoding="utf-8")
        for rel, body in files.items():
            p = repo / rel
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text(body, encoding="utf-8")
        if outside is not None:
            (root / "outside.css").write_text(outside, encoding="utf-8")
        cmd = [sys.executable, str(script)] + (["--repo", str(repo)] if use_repo else []) + list(extra)
        res = subprocess.run(cmd, cwd=root, capture_output=True, text=True, check=False)
        if res.returncode == expected and (message is None or message in res.stdout):
            return
        raise AssertionError(
            f"{name}: want {expected}, got {res.returncode}\nstdout={res.stdout!r} stderr={res.stderr!r}"
        )


def tok(hex_val, source=None, prop=None):
    return {"hex": hex_val, "source": source, "property": prop} if source else {"hex": hex_val}


def main():
    src = Path(__file__).with_name("check_style.py")
    cases = [
        ("pass_spaces_case", {"colors": {
            "bg": tok("#111111", "css/app theme.css", "--bg"),
            "gold": tok("#FFDA7D", "css/app theme.css", "--gold"),
            "pure": tok("#FFFFFF"),
        }, "checks": [["gold", "bg", 4.5], ["pure", "bg", 4.5]]},
         {"css/app theme.css": ":root { --bg: #111111; --gold: #ffda7d; }"}, 0),
        ("drift", {"colors": {"g": tok("#FFDD80", "a.css", "--g")}, "checks": []},
         {"a.css": ":root { --g: #ffda7d; }"}, 1),
        ("low_contrast", {"colors": {"a": tok("#777777"), "b": tok("#888888")},
         "checks": [["a", "b", 4.5]]}, {}, 1, False),
        ("missing_tokens", None, {}, 2, False),
        ("missing_file", {"colors": {"g": tok("#FFDA7D", "no.css", "--g")}, "checks": []}, {}, 2),
        ("missing_root_prop", {"colors": {"g": tok("#FFDA7D", "a.css", "--g")}, "checks": []},
         {"a.css": ".x { --g: #ffda7d; } :root { --y: #111111; }"}, 2),
        ("invalid_hex", {"colors": {"g": tok("#ZZZZZZ")}, "checks": []}, {}, 2, False),
        ("non_solid_grad", {"colors": {"g": tok("#FFDA7D", "a.css", "--g")}, "checks": []},
         {"a.css": ":root { --g: linear-gradient(90deg, #ffda7d, #88f5d7); }"}, 2),
        ("non_solid_rgba", {"colors": {"g": tok("#FFDA7D", "a.css", "--g")}, "checks": []},
         {"a.css": ":root { --g: rgba(255, 218, 125, 0.5); }"}, 2),
        ("path_traversal", {"colors": {"g": tok("#FFDA7D", "../outside.css", "--g")}, "checks": []},
         {}, 2, True, (), ":root { --g: #ffda7d; }"),
        ("bad_arg", {"colors": {}, "checks": []}, {}, 2, False, ("--bad",)),
    ]
    simple = {"colors": {"g": tok("#FFDD80", "a.css", "--g")}, "checks": []}
    rack = """
    private func tone(_ original: Int, _ purple: Int, _ jade: Int) -> Color {
        switch self { case .candy: return rgb(purple) }
    }
    var accent: Color { tone(0x112233, 0xffdd80, 0x334455) }
    case .candy, .candyBlue: return rgb([0xffd779, 0xffa6c6, 0x8af1d5][t % 3])
    """
    swift = {"colors": {
        "gold": tok("#FFDD80", "Sources/Rack.swift", "accent"),
        "mint": tok("#8af1d5", "Sources/Audio.swift", "audioTint"),
    }, "checks": []}

    def sources(code=rack, index=2):
        return {"Sources/Rack.swift": code, "Sources/Audio.swift": f"var audioTint: Color {{ track({index}) }}"}

    pair = {"colors": {**simple["colors"], "base": tok("#232044")}, "checks": [["g", "base", 4.5]]}
    cases += [
        ("comment", simple, {"a.css": "/* :root{--g:#123} */ :root{--g:#ffdd80}"}, 0),
        ("duplicate", simple, {"a.css": ":root{--g:#ffdd80} :root{--g:#aaa}"}, 2),
        ("actual_contrast", pair, {"a.css": ":root{--g:#222}"}, 1, True, (), None, "CONTRAST"),
        ("offline_baseline", pair, {}, 0, False),
        ("swift_argument_order", swift, sources(), 0),
        ("swift_drift", swift, sources(rack.replace("0xffdd80", "0xffda7d")), 1, True, (), None, "DRIFT gold"),
        ("swift_track", swift, sources(index=1), 1, True, (), None, "DRIFT mint"),
        ("swift_ambiguous", swift, sources(rack + rack), 2),
        ("swift_unknown", swift, sources(rack.replace("rgb(purple)", "rgb(other)")), 2),
    ]
    for case in cases:
        run_case(src, *case)
    print(f"OK: {len(cases)} cases passed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
