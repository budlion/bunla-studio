"""Wrap an already notarized Mac app without changing its seal or update package."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import plistlib
import re
import subprocess
import tempfile

from mac_artifact import TEAM


def run(*args):
    return subprocess.check_output(args, text=True, timeout=900)


def verify(app):
    run("codesign", "--verify", "--strict", "--deep", "-R",
        f'=anchor apple generic and certificate leaf[subject.OU] = "{TEAM}"', app)
    run("xcrun", "stapler", "validate", app)
    run("spctl", "-a", "-t", "execute", app)


def seal(app):
    return {str(p.relative_to(app)): ("link " + os.readlink(p) if p.is_symlink()
            else hashlib.sha256(p.read_bytes()).hexdigest())
            for p in app.rglob("*") if p.is_symlink() or p.is_file()}


def package(app, dest, label):
    profile = os.environ["NOTARY_PROFILE"]
    identity = os.environ["DEVELOPER_ID_SHA1"]
    if not re.fullmatch("[A-F0-9]{40}", identity) or not re.fullmatch(r"Bunla [A-Za-z]+", label):
        raise ValueError("Unexpected signing identity or volume name")
    if not app.is_dir() or app.is_symlink() or app.suffix != ".app" or dest.suffix != ".dmg":
        raise ValueError("Expected an application and a DMG destination")
    verify(app)
    original = seal(app)
    receipt = dest.with_suffix(".submission.json")
    with tempfile.TemporaryDirectory(prefix="BunlaDisk.") as tmp:
        base = Path(tmp)
        stage = base/"Install"
        stage.mkdir()
        if not receipt.exists():
            if dest.exists():
                raise FileExistsError(dest)
            run("ditto", "--noextattr", "--noacl", app, stage/app.name)
            (stage/"Applications").symlink_to("/Applications")
            run("hdiutil", "create", "-quiet", "-fs", "HFS+", "-format", "UDZO",
                "-volname", label, "-srcfolder", stage, dest)
            run("codesign", "--timestamp", "--sign", identity, dest)
            submission = json.loads(run("xcrun", "notarytool", "submit", dest, "--no-wait",
                                        "--keychain-profile", profile, "--output-format", "json"))
            receipt.write_text(json.dumps(submission, indent=2))
        ticket = json.loads(receipt.read_text())["id"]
        result = json.loads(run("xcrun", "notarytool", "wait", ticket, "--timeout", "12m",
                                "--keychain-profile", profile, "--output-format", "json"))
        if result["status"] != "Accepted":
            raise ValueError("Notarization unsuccessful: " + result["status"])
        run("xcrun", "stapler", "staple", dest)
        run("xcrun", "stapler", "validate", dest)
        run("codesign", "--verify", "--strict", dest)
        run("spctl", "-a", "-t", "open", "--context", "context:primary-signature", dest)
        run("hdiutil", "verify", "-quiet", dest)
        mounted = base/"Check"
        mounted.mkdir()
        run("hdiutil", "attach", "-nobrowse", "-readonly", "-mountpoint", mounted, dest)
        try:
            copy = mounted/app.name
            verify(copy)
            if seal(copy) != original or os.readlink(mounted/"Applications") != "/Applications":
                raise ValueError("Image contents differ from the verified app")
            info = plistlib.loads((copy/"Contents/Info.plist").read_bytes())
            print(info["CFBundleIdentifier"], info["CFBundleShortVersionString"],
                  hashlib.sha256(dest.read_bytes()).hexdigest(), dest.name, flush=True)
        finally:
            run("hdiutil", "detach", mounted)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("app", type=Path)
    parser.add_argument("destination", type=Path)
    parser.add_argument("label")
    args = parser.parse_args()
    package(args.app.resolve(), args.destination.absolute(), args.label)
