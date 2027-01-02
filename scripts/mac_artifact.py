"""Shared verification of Mac release archives and the ZIP notarization command."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import plistlib
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import unicodedata
import uuid
import zipfile

TEAM = "5H73P267XH"
GRANTS = {"com.apple.security.device.audio-input": True}
PLAY_ID = "app.bunla-studio.play"
TEMPO_ID = "app.bunla-studio.tempo"


def has_player_control(identifier, app):
    # A signed legacy Audio build is still verifiable with its original grants.
    if identifier != "studio.rebuilt.bandroom3.audio":
        return False
    info = plistlib.loads((app / "Contents/Info.plist").read_bytes())
    return (info.get("BunlaAudioOnly") is True
            and isinstance(info.get("NSAppleEventsUsageDescription"), str)
            and bool(info["NSAppleEventsUsageDescription"].strip()))


def capabilities(identifier, app):
    if has_player_control(identifier, app):
        return {**GRANTS, "com.apple.security.automation.apple-events": True}
    if identifier == TEMPO_ID:
        return {"com.apple.security.app-sandbox": True,
                "com.apple.security.network.client": True}
    if identifier == PLAY_ID:
        # WebKit starts its networking process even for the local file URL.
        # Import and export use the system picker. No unrestricted file access.
        return {"com.apple.security.app-sandbox": True,
                "com.apple.security.network.client": True,
                "com.apple.security.files.user-selected.read-write": True}
    return GRANTS


def executable(identifier):
    if identifier == TEMPO_ID:
        return "Bunla Tempo"
    return "Bunla Play" if identifier == PLAY_ID else "Bunla"


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def run(*args, details=False, timeout=None):
    try:
        proc = subprocess.run(args, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                              timeout=timeout)
    except subprocess.TimeoutExpired:
        raise ValueError(f"{args[0]} exceeded the time limit") from None
    if proc.returncode:
        sys.stderr.buffer.write(proc.stderr)
        raise ValueError(f"{args[0]} failed ({proc.returncode})")
    return proc.stderr if details else proc.stdout


def digest(path):
    require(path.is_file() and not path.is_symlink(), "Expected a regular file")
    h = hashlib.sha256()
    with path.open("rb") as source:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            h.update(block)
    return h.hexdigest()


def input_digest(path):
    listing = path.with_name("SHA256SUMS")
    require(listing.is_file() and not listing.is_symlink(), "Missing SHA256SUMS next to internal ZIP")
    pattern = r"([0-9a-fA-F]{64}) [ *](?:\./)?" + re.escape(path.name)
    matches = re.findall("^" + pattern + "$", listing.read_text(), re.M)
    require(len(matches) == 1 and digest(path) == matches[0].lower(), "Internal checksum missing, duplicate or incorrect")
    return matches[0].lower()


def unpack(archive, directory, root, bundle):
    # Only the packaging scripts' single-root, link-free layout is eligible.
    seen = set()
    size = 0
    with zipfile.ZipFile(archive) as z:
        for item in z.infolist():
            path = item.filename.rstrip("/")
            parts = path.split("/")
            key = unicodedata.normalize("NFD", path).casefold()
            size += item.file_size
            require(parts[0] == root and not {"", ".", ".."}.intersection(parts)
                    and not any(c in path for c in "\\:\0") and key not in seen
                    and stat.S_IFMT(item.external_attr >> 16) in (stat.S_IFDIR, stat.S_IFREG, 0)
                    and size <= 512 * 1024 * 1024 and len(seen) < 4096, "Unexpected ZIP entry")
            seen.add(key)
    run("unzip", "-tq", archive)
    run("ditto", "-x", "-k", archive, directory)
    folder = directory / root
    allowed = {bundle, "LICENSE", "NOTICE", "THIRD_PARTY_NOTICES.md",
               {"Bunla.app": "Art", "Bunla Audio.app": "Bunla-Audio.md", "Bunla Play.app": "Bunla-Play.md",
                "Bunla Tempo.app": "Bunla-Tempo.md"}[bundle]}
    require({f.name for f in folder.iterdir()} == allowed, "Unexpected package contents")
    app = folder / bundle
    for entry in folder.rglob("*"):
        require(not entry.is_symlink(), "Refusing linked package content")
        if entry != app:
            require(entry.suffix.lower() not in (".app", ".xpc", ".appex", ".framework", ".dylib"),
                    "Nested code requires a separate signing review")
    require([p.name for p in (app / "Contents/MacOS").iterdir()] == [bundle[:-4] if bundle in ("Bunla Play.app", "Bunla Tempo.app") else "Bunla"], "Unexpected executable")
    return app


def check_native(repo, app, version, identifier):
    run("bash", repo / "Tests/native-mac.sh", "--sealed", app)
    info = plistlib.loads((app / "Contents/Info.plist").read_bytes())
    require(info.get("CFBundleIdentifier") == identifier
            and (version.isascii() and "-" not in version if identifier in (PLAY_ID, TEMPO_ID) else info.get("BunlaReleaseVersion") == version)
            and info.get("CFBundleShortVersionString") == version.split("-")[0]
            and re.fullmatch(r"[0-9]+", info.get("CFBundleVersion", "")), "Mismatched app or version")
    for key in ("NSMicrophoneUsageDescription", "NSAudioCaptureUsageDescription"):
        if identifier in (PLAY_ID, TEMPO_ID):
            require(key not in info, f"Unexpected capture capability {key}")
        else:
            require(isinstance(info.get(key), str) and info[key].strip(), f"Missing {key}")
    if identifier == TEMPO_ID:
        resources = app / "Contents/Resources"
        for asset in ("AppIcon.icns", "PrivacyInfo.xcprivacy", "Web/index.html", "Web/clock.js", "Web/jakarta-OFL.txt"):
            require((resources / asset).is_file() and (resources / asset).stat().st_size, f"Missing {asset}")
        run("diff", "-qr", repo / "Tempo/Web", resources / "Web")
    if identifier == PLAY_ID:
        resources = app / "Contents/Resources"
        for asset in ("AppIcon.icns", "PrivacyInfo.xcprivacy", "Bundle/index.html",
                      "Bundle/LICENSE", "Bundle/NOTICE.txt", "Bundle/FluidR3-License.txt"):
            require((resources / asset).is_file() and (resources / asset).stat().st_size, f"Missing {asset}")


def check_signed(repo, app, version, identifier, identity):
    check_native(repo, app, version, identifier)
    requirement = (f'=anchor apple generic and identifier "{identifier}" and '
                   'certificate 1[field.1.2.840.113635.100.6.2.6] exists and '
                   'certificate leaf[field.1.2.840.113635.100.6.1.13] exists and '
                   f'certificate leaf[subject.OU] = "{TEAM}" and certificate leaf = H"{identity}"')
    run("codesign", "--verify", "--strict", "-R", requirement, app)
    info = run("codesign", "-dvvv", app, details=True).decode()
    require(f"TeamIdentifier={TEAM}" in info.splitlines()
            and re.search(r"^Authority=Developer ID Application: .+", info, re.M)
            and re.search(r"^Timestamp=.+", info, re.M)
            and re.search(r"^CodeDirectory .*flags=0x[0-9a-fA-F]+\([^)]*\bruntime\b", info, re.M),
            "Expected a timestamped Developer ID signature with hardened runtime")
    grants = plistlib.loads(run("codesign", "-d", "--xml", "--entitlements", "-", app))
    require(grants == capabilities(identifier, app), "Unexpected hardened runtime capabilities")


def archive(root, target):
    run("ditto", "-c", "-k", "--keepParent", "--noacl", "--norsrc", "--noextattr", root, target)


def submit(repo, source, version, identifier, bundle, identity, profile, work, pending, submitted, checksum):
    internal = work / source.name
    shutil.copyfile(source, internal)
    require(digest(internal) == checksum, "Internal ZIP changed")
    app = unpack(internal, work / "original", source.stem, bundle)
    check_native(repo, app, version, identifier)
    require(b"Signature=adhoc" in run("codesign", "-dvvv", app, details=True),
            "Only locally sealed internal builds may be signed")
    entitlements = repo / {PLAY_ID: "Play/Apple", TEMPO_ID: "Tempo/Apple"}.get(identifier, "Config") / "DeveloperID.entitlements"
    if has_player_control(identifier, app):
        entitlements = repo / "Config/AudioDeveloperID.entitlements"
    require(plistlib.loads(entitlements.read_bytes()) == capabilities(identifier, app), "Unexpected signing entitlements")
    identities = run("security", "find-identity", "-v", "-p", "codesigning").decode()
    require(re.search(rf'^\s*\d+\)\s+{identity}\s+"Developer ID Application: .+ \({TEAM}\)"\s*$',
                      identities, re.M | re.I), "Developer ID identity unavailable for the expected team")
    folder = work / submitted.stem
    app.parent.rename(folder)
    app = folder / bundle
    run("codesign", "--force", "--options", "runtime", "--timestamp", "--sign", identity,
        "--entitlements", entitlements, app)
    check_signed(repo, app, version, identifier, identity)
    pending.mkdir(mode=0o700)
    archive(folder, submitted)
    run("unzip", "-tq", submitted)
    request = {"file": submitted.name, "inputSHA256": checksum, "submissionSHA256": digest(submitted)}
    # Submit and wait separately so a timeout never requires a second upload.
    response = json.loads(run("xcrun", "notarytool", "submit", submitted, "--no-wait",
                              "--keychain-profile", profile, "--output-format", "json"))
    request["id"] = str(uuid.UUID(response["id"]))
    print("Apple submission", request["id"], flush=True)
    temp = pending / "request.tmp"
    temp.write_text(json.dumps(request) + "\n")
    temp.rename(pending / "request.json")


def finish(repo, version, identifier, bundle, identity, profile, work, pending, submitted, checksum):
    state = pending / "request.json"
    require(state.is_file() and not state.is_symlink(), "Missing submission checkpoint")
    request = json.loads(state.read_text())
    job = str(uuid.UUID(request["id"]))
    require(request["file"] == submitted.name and request["inputSHA256"] == checksum
            and request["submissionSHA256"] == digest(submitted), "Submission checkpoint mismatch")
    print("Checking Apple submission", job, flush=True)
    app = unpack(submitted, work / "staple", submitted.stem, bundle)
    check_signed(repo, app, version, identifier, identity)
    auth = ("--keychain-profile", profile, "--output-format", "json")
    run("xcrun", "notarytool", "wait", job, *auth, "--timeout", "15m")
    log = json.loads(run("xcrun", "notarytool", "log", job, *auth))
    require(str(uuid.UUID(log["jobId"])) == job and log.get("status") == "Accepted"
            and log.get("statusCode") == 0 and log.get("sha256", "").lower() == request["submissionSHA256"],
            "Notarization failed or the accepted archive does not match this submission")
    run("xcrun", "stapler", "staple", app)
    run("xcrun", "stapler", "validate", app)
    final = work / submitted.name
    archive(app.parent, final)
    extracted = unpack(final, work / "verified", submitted.stem, bundle)
    check_signed(repo, extracted, version, identifier, identity)
    run("xcrun", "stapler", "validate", extracted)
    run("spctl", "--assess", "--type", "execute", "--verbose=4", extracted)
    run("syspolicy_check", "distribution", extracted)
    metadata = {"version": version, "file": final.name, "sha256": digest(final),
                "teamID": TEAM, "status": "Accepted"}
    receipt = work / "macOS-notarization.json"
    receipt.write_text(json.dumps(metadata, indent=2) + "\n")
    # Publish locally only after verifying a fresh extraction. Never replace an existing output.
    out = pending.parent
    os.link(final, out / final.name)
    os.link(receipt, out / receipt.name)
    print(json.dumps(metadata))
    submitted.unlink()
    state.unlink()
    pending.rmdir()


def main(repo, argv):
    parser = argparse.ArgumentParser(prog="scripts/notarize-mac.sh")
    parser.add_argument("--resume", action="store_true")
    parser.add_argument("input", type=Path)
    parser.add_argument("out", type=Path)
    args = parser.parse_args(argv)
    source, out = args.input.absolute(), args.out.absolute()
    name = source.name
    number = r"(?:0|[1-9][0-9]*)"
    pattern = rf"{number}\.{number}\.{number}(?:-(?:dev|preview|beta|rc)\.{number})?"
    studio = re.fullmatch(rf"Bunla-Studio-({pattern})-macOS-arm64-unsigned\.zip", name)
    audio = re.fullmatch(rf"Bunla-Audio-({pattern})-macOS-arm64\.zip", name)
    play = re.fullmatch(rf"Bunla-Play-({number}\.{number}\.{number})-macOS-arm64\.zip", name)
    tempo = re.fullmatch(rf"Bunla-Tempo-({number}\.{number}\.{number})-macOS-arm64\.zip", name)
    match = studio or audio or play or tempo
    require(match and len(match[1]) <= 64, "Expected an internal Bunla Studio, Audio, Play or Tempo Mac ZIP")
    version = match[1]
    bundle, identifier = (("Bunla.app", "studio.rebuilt.bandroom3") if studio else
                          ("Bunla Audio.app", "studio.rebuilt.bandroom3.audio") if audio else
                          ("Bunla Play.app", PLAY_ID) if play else ("Bunla Tempo.app", TEMPO_ID))
    profile = os.environ.get("NOTARY_PROFILE", "")
    identity = os.environ.get("DEVELOPER_ID_SHA1", "").upper()
    require(profile.strip() and re.fullmatch("[A-F0-9]{40}", identity),
            "Set NOTARY_PROFILE and a 40-character DEVELOPER_ID_SHA1")
    checksum = input_digest(source)
    require(not out.is_symlink(), "Output must not be a symlink")
    out.mkdir(parents=True, exist_ok=True)
    pending = out / ".notary"
    submitted = pending / name.replace("-unsigned.zip", "-signed.zip")
    if args.resume:
        require(set(out.iterdir()) == {pending} and pending.is_dir() and not pending.is_symlink()
                and set(pending.iterdir()) == {submitted, pending / "request.json"}, "Unexpected resume directory")
    else:
        require(not any(out.iterdir()), "Use an empty output directory or --resume")
    with tempfile.TemporaryDirectory(dir=out, prefix=".verify-") as scratch:
        params = (repo, version, identifier, bundle, identity, profile, Path(scratch), pending, submitted, checksum)
        if not args.resume:
            submit(repo, source, *params[1:])
        try:
            finish(*params)
        except Exception:
            print("Retaining the submission checkpoint. Check the request before retrying with --resume.", file=sys.stderr)
            raise


if __name__ == "__main__":
    try:
        main(Path(sys.argv[1]), sys.argv[2:])
    except (ValueError, OSError, KeyError, TypeError, zipfile.BadZipFile, plistlib.InvalidFileException) as error:
        sys.exit(f"Mac notarization stopped. {error}")
