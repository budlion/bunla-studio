#!/bin/bash
# Local fixture tests only. No identities, network, signed apps or Apple credentials required.
set -euo pipefail
unset CDPATH
cd "$(dirname "$0")/.."
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
python3 -I - <<'PY'
from contextlib import redirect_stderr, redirect_stdout
import hashlib
import io
from itertools import product
import json
import os
from pathlib import Path
import plistlib
import subprocess
import tempfile
import zipfile

repo = Path.cwd()
script = repo / "scripts/mac_artifact.py"
code = script.read_text()
helper = {"__name__": "fixture"}
exec(compile(code, str(script), "exec"), helper)

identity = hashlib.sha1(b"fixture").hexdigest().upper()
os.environ.update(NOTARY_PROFILE="test-profile", DEVELOPER_ID_SHA1=identity)
job = "71693d55-b885-4838-9af8-cbd862ad75ca"
real_run = helper["run"]


def mock(tool, *args, details=False):
    if tool in ("ditto", "unzip"):
        return real_run(tool, *args)
    if tool == "bash":
        assert args[:2] == (repo / "Tests/native-mac.sh", "--sealed")
    elif tool == "security":
        assert args == ("find-identity", "-v", "-p", "codesigning")
        return f' 1) {identity} "Developer ID Application: Test (5H73P267XH)"\n'.encode()
    elif tool == "codesign":
        if "--force" in args:
            assert "--deep" not in args and "--timestamp" in args
            assert args[args.index("--sign") + 1] == identity
            assert args[args.index("--entitlements") + 1] == repo / ("Play/Apple" if play else "Config") / ("AudioDeveloperID.entitlements" if events else "DeveloperID.entitlements")
            assert args[args.index("--options") + 1] == "runtime"
            (args[-1] / executable).write_bytes(b"signed")
        elif "--verify" in args:
            requirement = args[args.index("-R") + 1]
            assert "--strict" in args and "5H73P267XH" in requirement
            assert f'identifier "{identifier}"' in requirement
            if f'certificate leaf = H"{identity}"' not in requirement:
                raise ValueError("Unexpected Developer ID certificate")
            assert (args[-1] / executable).read_bytes() == b"signed"
        elif "--xml" in args:
            grants = {"com.apple.security.device.audio-input": True}
            if events and failure != "missing_events":
                grants["com.apple.security.automation.apple-events"] = True
            if play:
                grants = {"com.apple.security.app-sandbox": True, "com.apple.security.network.client": True}
                if failure != "missing_picker":
                    grants["com.apple.security.files.user-selected.read-write"] = True
                if failure == "missing_client":
                    del grants["com.apple.security.network.client"]
                if failure == "server":
                    grants["com.apple.security.network.server"] = True
            if failure == "entitlements":
                grants["com.apple.security.get-task-allow"] = True
            return plistlib.dumps(grants)
        elif (args[-1] / executable).read_bytes() == b"fixture":
            return b"Signature=adhoc\n"
        else:
            assert args[0] == "-dvvv" and details
            info = ("CodeDirectory v=20500 flags=0x10000(runtime) hashes=200\n"
                    "Authority=Developer ID Application: Test (5H73P267XH)\n"
                    "Timestamp=22 Dec 2026 12:34:00\nTeamIdentifier=5H73P267XH\n")
            return info.replace(failure, "MISSING").encode() if failure else info.encode()
    elif tool == "xcrun" and args[0] == "notarytool":
        assert args[args.index("--keychain-profile") + 1] == "test-profile"
        if args[1] == "submit":
            assert "--no-wait" in args
            submissions.append(helper["digest"](args[2]))
            return json.dumps({"id": job}).encode()
        assert args[2] == job
        if args[1] == "wait":
            if failure == "timeout":
                raise ValueError("timeout")
        else:
            assert args[1] == "log"
            return json.dumps({"jobId": job, "statusCode": 0,
                               "status": "Invalid" if failure == "rejected" else "Accepted",
                               "sha256": "" if failure == "wrong ZIP" else submissions[-1]}).encode()
    elif tool == "xcrun" and args[0] == "stapler":
        ticket = args[2] / "Contents/CodeResources"
        if args[1] == "staple":
            ticket.write_bytes(b"ticket")
        else:
            assert args[1] == "validate" and ticket.read_bytes() == b"ticket"
    elif tool in ("spctl", "syspolicy_check"):
        assert "verified" in args[-1].parts
        if failure == tool:
            raise ValueError(tool)
        assessments.append(tool)
    else:
        raise AssertionError(f"Unexpected command {tool}")
    return b""


helper["run"] = mock


def attempt(expected="", resume=False):
    with redirect_stdout(io.StringIO()), redirect_stderr(io.StringIO()):
        try:
            helper["main"](repo, (["--resume"] if resume else []) + [str(source), str(out)])
        except ValueError as error:
            assert expected and expected in str(error), (expected, str(error))
            assert not out.exists() or all(p.name == ".notary" for p in out.iterdir())
        else:
            assert not expected, f"Unexpected success for {expected}"


versions = ("3.2.3", "3.2.3-dev.1", "3.2.3-preview.2", "3.2.3-beta.10", "3.2.3-rc.1")
invalid = ("v3.2.3", "3.2", "3.02.3", "3.2.3-alpha.1", "3.2.3-beta", "3.2.3-beta.01",
           "3.2.3-beta.1.2", "3.2.3-rc.1+build", "3.2.3-dev.١", "3.2.3-beta." + "1" * 54)
# An existing destination stops the real packager after parsing, before any build or signing.
for version in versions + invalid:
    result = subprocess.run(["bash", repo / "scripts/package-audio.sh", version, repo],
                            capture_output=True, text=True)
    reason = "Choose a new destination." if version in versions else "Usage:"
    assert result.returncode == 2 and reason in result.stderr, (version, result.stderr)

with tempfile.TemporaryDirectory() as temp:
    root = Path(temp)
    out = root / "output"
    names = ["Bunla-Audio-3.2.3-macOS-arm64-signed.zip", "Bunla-Studio-3.2.3-macOS-arm64.zip"]
    for version in invalid:
        names.extend([f"Bunla-Audio-{version}-macOS-arm64.zip", f"Bunla-Studio-{version}-macOS-arm64-unsigned.zip"])
    for name in names:
        source = root / name
        attempt("Expected an internal")
    assert not out.exists()
print("PASS Audio packaging versions and invalid internal ZIP names")

for name, version in [*product(("Studio", "Audio"), versions), ("Play", "1.0.0")]:
    audio, play = name == "Audio", name == "Play"
    events = audio and version.endswith("dev.1")
    executable = "Contents/MacOS/Bunla Play" if play else "Contents/MacOS/Bunla"
    with tempfile.TemporaryDirectory() as temp:
        root = Path(temp)
        out = root / "output"
        bundle = "Bunla Audio.app" if audio else "Bunla.app"
        identifier = "studio.rebuilt.bandroom3" + (".audio" if audio else "")
        source = root / (f"Bunla-Audio-{version}-macOS-arm64.zip" if audio else
                         f"Bunla-Studio-{version}-macOS-arm64-unsigned.zip")
        final = out / source.name.replace("-unsigned.zip", "-signed.zip")
        info = {"CFBundleVersion": "35", "CFBundleShortVersionString": "3.2.3",
                "BunlaReleaseVersion": version, "NSMicrophoneUsageDescription": "Test",
                "NSAudioCaptureUsageDescription": "Test",
                "CFBundleIdentifier": identifier}
        if events:
            info.update(BunlaAudioOnly=True, NSAppleEventsUsageDescription="Control Music")
        if play:
            bundle = "Bunla Play.app"
            identifier = "app.bunla-studio.play"
            source = root / f"Bunla-Play-{version}-macOS-arm64.zip"
            final = out / source.name
            info = {"CFBundleVersion": "1", "CFBundleShortVersionString": version, "CFBundleIdentifier": identifier}
        sums = root / "SHA256SUMS"
        submissions, assessments = [], []
        failure = ""
        with zipfile.ZipFile(source, "w") as z:
            z.writestr(f"{source.stem}/../oops", "")
        sums.write_text(f"{helper['digest'](source)}  ./{source.name}\n")
        attempt("Unexpected ZIP entry")
        def package(meta):
            with zipfile.ZipFile(source, "w") as z:
                for doc in ("LICENSE", "NOTICE", "THIRD_PARTY_NOTICES.md",
                            "Bunla-Play.md" if play else "Bunla-Audio.md" if audio else "Art/example.txt"):
                    z.writestr(f"{source.stem}/{doc}", "test")
                z.writestr(f"{source.stem}/{bundle}/Contents/Info.plist", plistlib.dumps(meta))
                z.writestr(f"{source.stem}/{bundle}/{executable}", b"fixture")
                if play:
                    for asset in ("AppIcon.icns", "PrivacyInfo.xcprivacy", "Bundle/index.html",
                                  "Bundle/LICENSE", "Bundle/NOTICE.txt", "Bundle/FluidR3-License.txt"):
                        z.writestr(f"{source.stem}/{bundle}/Contents/Resources/{asset}", "fixture")

        package(info)
        attempt("Internal checksum")
        other = "studio.rebuilt.bandroom3" + ("" if audio else ".audio")
        mismatches = [dict(CFBundleIdentifier=other), dict(CFBundleShortVersionString="3.2.4")]
        if play:
            package(dict(info, NSMicrophoneUsageDescription="Unexpected"))
            sums.write_text(f"{helper['digest'](source)}  ./{source.name}\n")
            attempt("Unexpected capture")
        else:
            mismatches.append(dict(BunlaReleaseVersion="3.2.3-beta.99"))
        for mismatch in mismatches:
            package(dict(info, **mismatch))
            sums.write_text(f"{helper['digest'](source)}  ./{source.name}\n")
            attempt("Mismatched app or version")
        package(info)
        sums.write_text(f"{helper['digest'](source)}  ./{source.name}\n")
        for failure in ("Timestamp", "TeamIdentifier", "runtime", "entitlements"):
            attempt("hardened runtime")
        if events:
            failure = "missing_events"
            attempt("hardened runtime")
        if play:
            for failure in ("missing_client", "missing_picker", "server"):
                attempt("hardened runtime")
        assert not submissions
        failure = "timeout"
        attempt("timeout")
        state = out / ".notary/request.json"
        request = json.loads(state.read_text())
        assert request == {"file": final.name, "inputSHA256": helper["digest"](source),
                           "submissionSHA256": submissions[0], "id": job}
        attempt("empty output directory")
        state.write_text(json.dumps(dict(request, inputSHA256="")))
        attempt("checkpoint mismatch", resume=True)
        state.write_text(json.dumps(request))
        os.environ["DEVELOPER_ID_SHA1"] = "0" * 40
        attempt("Unexpected Developer ID certificate", resume=True)
        os.environ["DEVELOPER_ID_SHA1"] = identity
        for failure in ("wrong ZIP", "rejected"):
            attempt("Notarization failed", resume=True)
        for failure in ("spctl", "syspolicy_check"):
            attempt(failure, resume=True)
        failure = ""
        assessments.clear()
        attempt(resume=True)
        receipt = out / "macOS-notarization.json"
        assert assessments == ["spctl", "syspolicy_check"] and len(submissions) == 1
        assert set(out.iterdir()) == {final, receipt}
        assert json.loads(receipt.read_text()) == {
            "file": final.name, "sha256": helper["digest"](final), "version": version,
            "teamID": "5H73P267XH", "status": "Accepted"}
        with zipfile.ZipFile(final) as z:
            assert z.read(f"{final.stem}/{bundle}/Contents/CodeResources") == b"ticket"
        print("PASS", bundle, version, "offline notarization, rejection and resume fixtures")
PY
