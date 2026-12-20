#!/usr/bin/env python3
"""Verify the three listening-room projects, optionally against the native renderer."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile
import wave

ROOT = Path(__file__).resolve().parents[1]
EXAMPLES = ROOT / "Examples"


def check(condition, message):
    if not condition:
        raise SystemExit(message)


def check_canon(parts):
    # Keep the written entrances, ties, ground and final resolution intact.
    check([p["instrument"] for p in parts] == [9, 9, 9, 11, 26], "Unexpected chamber instrumentation")
    check([len(p["notes"]) for p in parts] == [593, 577, 561, 225, 938], "Check the five parts")
    voices = [sorted(p["notes"], key=lambda n: n["start"]) for p in parts]
    first = voices[0]
    for i, voice in enumerate(voices[:3]):
        delay = i * 8
        expected = [(n["start"] + delay, n["pitch"], n["duration"]) for n in first
                    if n["start"] + delay < 224]
        check(voice[0]["start"] == 8 + delay, "Early or late violin")
        check(expected == [(n["start"], n["pitch"], n["duration"]) for n in voice[:-1]], "Broken canon")
        check((voice[-1]["start"], voice[-1]["pitch"]) == (224, [69, 78, 74][i]), "Check final chord")
    check([(n["start"], n["pitch"]) for n in voices[3]] ==
          list(enumerate([50, 45, 47, 42, 43, 38, 43, 45] * 28 + [50])), "Ground bass changed")
    check(sorted(n["pitch"] for n in voices[4] if n["start"] == 224) ==
          [38, 45, 54, 57, 62, 66, 69], "Check keyboard resolution")
    check(all(n["start"] + n["duration"] <= 225 for v in voices for n in v), "Leave three beats of rest")


def check_score(name, count, exe, root):
    classical = name == "Classical"
    bars, tracks = (57, 5) if classical else (37, 17)
    path = EXAMPLES / f"Canon-{name}.json"
    original = path.read_bytes()
    score = json.loads(original)
    parts = score["parts"]
    ids = [p["id"] for p in parts]
    notes = [n for p in parts for n in p["notes"]]
    check(len(score["bars"]) == bars, "Unexpected number of bars")
    check(len(parts) == len(set(ids)) == tracks, "Unexpected number of independent tracks")
    check(len(notes) == len({n["id"] for n in notes}) == count, "Note count or identity drift")
    check(all(p["notes"] and not p.get("clips") for p in parts), "All parts must be editable notes")
    check(all(n["start"] >= 0 and 0 < n["duration"] <= bars * 4 - n["start"] for n in notes),
          "Note outside score")
    check(len(score["halls"]) == 2 and all(h["enabled"] for h in score["halls"]), "Missing returns")
    check(all(any(p["curves"].get(k) for p in parts) for k in ["expression", "sendB"]),
          "Missing automation")
    check((ROOT / "docs/audio" / f"{name}.mp3").stat().st_size > 100_000, "Missing excerpt")
    if classical:
        check_canon(parts)
    print(f"PASS {name} · {bars} bars, {tracks} tracks, {count} notes")
    if exe is None:
        return
    source = (EXAMPLES / ("ThreeViolins.js" if classical else "CanonSessions.js")).read_text(encoding="utf-8")
    if name == "Twin":
        source = source.replace("const rock = false", "const rock = true")
    script = root / f"{name}.js"
    script.write_text(source, encoding="utf-8")
    digests = []
    for label, args in (("project", ["--from", str(path)]),
                        ("script", ["--from", "blank", "--js", str(script)])):
        out = root / f"{name}-{label}"
        result = subprocess.check_output([str(exe), "--cli", "studio", *args, "--only", "audio",
                                          "--rate", "48000", "--bits", "24", "--tail", "3", "--out", str(out)])
        report = json.loads(result)
        check(-20 < report["LUFS"] < -10 and report["dBTP"] <= -1, "Review levels before shipping")
        wav = out / "mix.wav"
        with wave.open(str(wav), "rb") as audio:
            check((audio.getnchannels(), audio.getframerate(), audio.getsampwidth()) == (2, 48000, 3),
                  "Expected stereo 48 kHz 24-bit")
            expected_seconds = {"Jiangyue": 98.2575, "Twin": 85.9665, "Classical": 248.84508}
            check(abs(audio.getnframes() / 48000 - expected_seconds[name]) < 0.001, "Unexpected performance length")
        digests.append(hashlib.sha256(wav.read_bytes()).hexdigest())
    check(path.read_bytes() == original, "Render modified the source")
    check(digests[0] == digests[1], f"{name} script and project differ")
    print(f"PASS {name} · identical 24-bit WAV from score and script · {digests[0]}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--binary", type=Path, help="Path to a trusted Bunla Studio executable")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as directory:
        for name, count in (("Jiangyue", 2211), ("Twin", 2822), ("Classical", 2894)):
            check_score(name, count, args.binary, Path(directory))


if __name__ == "__main__":
    main()
