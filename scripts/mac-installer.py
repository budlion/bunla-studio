"""Make a script-free Mac Installer from a verified Bunla ZIP. Never install it."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import plistlib
import re
import shutil
import sys
import tempfile
import uuid
import xml.etree.ElementTree as XML
import zipfile

REPO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO / "scripts"))
from mac_artifact import TEAM, PLAY_ID, TEMPO_ID, executable, check_native, check_signed, digest, input_digest, require, run as run_tool, unpack


def run(*args):
    # Apple verification and timestamp services can stall on a remote desktop.
    if args[:3] == ("xcrun", "notarytool", "wait"):
        timeout = 960
    elif args[:2] == ("xcrun", "stapler") or args[0] == "spctl":
        timeout = 45
    else:
        timeout = 180
    return run_tool(*args, timeout=timeout)


def describe(name, release):
    number = r"(?:0|[1-9][0-9]*)"
    version = rf"({number}\.{number}\.{number})(?:-(dev|preview|beta|rc)\.({number})(?:\.({number}))?)?"
    match = re.fullmatch(rf"Bunla-(Audio|Studio|Play|Tempo)-{version}-macOS-arm64(?:-(un)?signed)?\.zip", name)
    require(match, "Unexpected Mac archive name")
    product, base, stage, build, attempt, unsigned = match.groups()
    audio = product == "Audio"
    require((product in ("Audio", "Play", "Tempo") and name.endswith("arm64.zip")) or
            (product == "Studio" and not name.endswith("arm64.zip") and (not release or not unsigned)),
            "Wrong ZIP channel for this product")
    tag = name[len("Bunla-" + product + "-"):name.index("-macOS-")]
    require(len(tag) <= 64, "Invalid release version")
    suffix = {None: 4, "dev": 0, "preview": 1, "beta": 2, "rc": 3}[stage]
    receipt = f"{base}.{suffix}.{build or '0'}" + (f".{attempt}" if attempt else "")
    require(product not in ("Play", "Tempo") or not stage, "Expected a stable Play or Tempo release")
    bundle = {"Play": PLAY_ID, "Tempo": TEMPO_ID}.get(product, "studio.rebuilt.bandroom3" + (".audio" if audio else ""))
    app = "Bunla.app" if product == "Studio" else f"Bunla {product}.app"
    filename = f"Bunla-{product}-{tag}-macOS-arm64" + ("" if release else "-local") + ".pkg"
    return tag, receipt, app, bundle, filename


def verify_release_app(app, version, bundle, work):
    prefix = work / "signer-"
    run("codesign", "--display", f"--extract-certificates={prefix}", app)
    leaf = (work / "signer-0").read_bytes()
    # The identity here is public. check_signed verifies Apple's chain, team and entitlements.
    check_signed(REPO, app, version, bundle, hashlib.sha1(leaf).hexdigest().upper())
    run("xcrun", "stapler", "validate", app)
    run("spctl", "--assess", "--type", "execute", app)


def build(app, bundle, receipt, work, output, signer):
    source = work / "root"
    source.mkdir()
    # Installer writes root-owned files. The ZIP owner's private ticket must
    # remain readable by every user after installation. Only adjust staging.
    source.chmod(0o755)
    staged = source / app.name
    run("ditto", app, staged)
    binary = staged / "Contents/MacOS" / executable(bundle)
    for path in [staged, *staged.rglob("*")]:
        require(not path.is_symlink() and (path.is_dir() or path.is_file()), "Invalid payload entry")
        path.chmod(0o755 if path.is_dir() or path == binary else 0o644)
    props = work / "components.plist"
    props.write_bytes(plistlib.dumps([dict(RootRelativeBundlePath=app.name, BundleIsRelocatable=False,
        BundleHasStrictIdentifier=True, BundleIsVersionChecked=True, BundleOverwriteAction="upgrade")]))
    run("pkgbuild", "--root", source, "--component-plist", props, "--identifier", bundle + ".pkg",
        "--version", receipt, "--install-location", "/Applications", "--ownership", "recommended",
        work / "Payload.pkg")
    resources = work / "resources"
    resources.mkdir()
    parts = [app.parent / name for name in ("LICENSE", "NOTICE", "THIRD_PARTY_NOTICES.md")]
    if (app.parent / "Art").is_dir():
        parts += sorted((app.parent / "Art").glob("*.txt"))
    (resources / "Notices.txt").write_text("\n\n".join(path.read_text() for path in parts))
    title = "Bunla Studio" if app.name == "Bunla.app" else app.stem
    dist = work / "Distribution.xml"
    dist.write_text(f'''<?xml version="1.0" encoding="utf-8"?>
<installer-gui-script minSpecVersion="2">
  <title>{title}</title>
  <options customize="never" require-scripts="false" hostArchitectures="arm64"/>
  <domains enable_localSystem="true" enable_currentUserHome="false" enable_anywhere="false"/>
  <volume-check><allowed-os-versions><os-version min="14.0"/></allowed-os-versions></volume-check>
  <license file="Notices.txt"/>
  <choices-outline><line choice="app"/></choices-outline>
  <choice id="app" visible="false"><pkg-ref id="{bundle}.pkg"/></choice>
  <pkg-ref id="{bundle}.pkg" version="{receipt}" onConclusion="none">Payload.pkg</pkg-ref>
  <pkg-ref id="{bundle}.pkg"><must-close><app id="{bundle}"/></must-close></pkg-ref>
</installer-gui-script>
''')
    args = ["productbuild", "--distribution", dist, "--package-path", work, "--resources", resources]
    if signer:
        args.extend(["--sign", signer, "--timestamp"])
    run(*args, output)


def verify_package(pkg, original, bundle, version, receipt, work, release):
    if release:
        chain = run("pkgutil", "--check-signature", pkg).decode()
        require(re.search(rf"^\s*1\.\s+Developer ID Installer: .+ \({TEAM}\)\s*$", chain, re.M),
                "Unexpected Installer signer")
    expanded = work / "expanded"
    run("pkgutil", "--expand-full", pkg, expanded)
    dist = XML.parse(expanded / "Distribution").getroot()
    require(dist.find("options").get("hostArchitectures") == "arm64"
            and dist.find(".//os-version").get("min") == "14.0"
            and dist.find(".//must-close/app").get("id") == bundle
            and dist.find("script") is None and len(list(expanded.glob("*.pkg"))) == 1,
            "Wrong Installer constraints")
    contents = expanded / "Payload.pkg"
    info = XML.parse(contents / "PackageInfo").getroot()
    require(info.get("identifier") == bundle + ".pkg" and info.get("version") == receipt
            and info.get("install-location") == "/Applications" and info.get("relocatable") == "false"
            and not (contents / "Scripts").exists(), "Wrong package metadata")
    # Inspect the install receipt, independent of the extracting user's umask.
    modes = run("lsbom", "-p", "fm", contents / "Bom").decode().splitlines()
    require(modes, "Empty Installer bill of materials")
    binary = executable(bundle)
    for record in modes:
        name, mode = record.rsplit("\t", 1)
        expected = 0o40755 if mode.startswith("4") else (
            0o100755 if name.endswith((f"/Contents/MacOS/{binary}", f"/Contents/MacOS/._{binary}")) else 0o100644)
        require(int(mode, 8) == expected, "Unexpected Installer permissions for " + name)
    folder = contents / "Payload"
    require([f.name for f in folder.iterdir()] == [original.name], "Unexpected payload")
    app = folder / original.name
    check_native(REPO, app, version, bundle)

    def inventory(root):
        result = {}
        for item in root.rglob("*"):
            require(not item.is_symlink(), "Linked payload")
            if item.is_file():
                result[item.relative_to(root)] = digest(item)
        return result

    require(inventory(original) == inventory(app), "App changed inside Installer")
    if release:
        run("xcrun", "stapler", "validate", app)


def notarize(pkg, profile, checksum, resume):
    pending = pkg.parent
    state = pending / "request.json"
    auth = ("--keychain-profile", profile, "--output-format", "json")
    if not resume:
        request = {"file": pkg.name, "inputSHA256": checksum, "submissionSHA256": digest(pkg)}
        response = json.loads(run("xcrun", "notarytool", "submit", pkg, "--no-wait", *auth))
        request["id"] = str(uuid.UUID(response["id"]))
        print("Apple submission", request["id"], flush=True)
        with state.open("x") as file:
            json.dump(request, file)
    require(state.is_file() and not state.is_symlink(), "Missing Installer checkpoint")
    request = json.loads(state.read_text())
    job = str(uuid.UUID(request["id"]))
    require(request["file"] == pkg.name and request["inputSHA256"] == checksum and
            request["submissionSHA256"] == digest(pkg), "Invalid Installer checkpoint")
    run("xcrun", "notarytool", "wait", job, *auth, "--timeout", "15m")
    log = json.loads(run("xcrun", "notarytool", "log", job, *auth))
    require(str(uuid.UUID(log["jobId"])) == job and log["status"] == "Accepted"
            and log["statusCode"] == 0 and log["sha256"].lower() == request["submissionSHA256"],
            "Apple has not accepted this exact package")


def main():
    os.environ["PATH"] = "/usr/bin:/bin:/usr/sbin:/sbin"
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--local", action="store_true", help="Unsigned isolated test only")
    mode.add_argument("--release", action="store_true", help="Sign and notarize an additional Installer package")
    parser.add_argument("--revision", type=int, default=1, help="Installer rebuild number, independent of the app version")
    parser.add_argument("--resume", action="store_true")
    parser.add_argument("zip", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    archive, out = args.zip.absolute(), args.output.absolute()
    version, receipt, app_name, identifier, filename = describe(archive.name, args.release)
    require(1 <= args.revision <= 999, "Invalid Installer revision")
    if args.revision > 1:
        filename = filename[:-4] + f"-r{args.revision}.pkg"
        receipt += (".0" if receipt.count(".") == 4 else "") + f".{args.revision}"
    checksum = input_digest(archive)
    signer = None
    if args.release:
        signer = os.environ.get("DEVELOPER_ID_INSTALLER_SHA1", "").upper()
        profile = os.environ.get("NOTARY_PROFILE", "")
        require(re.fullmatch("[0-9A-F]{40}", signer) and profile.strip(), "Missing Installer signing settings")
        manifest = archive.with_name("macOS-notarization.json")
        require(manifest.is_file() and not manifest.is_symlink() and
                json.loads(manifest.read_text()) == {"version": version, "file": archive.name,
                "sha256": checksum, "status": "Accepted", "teamID": TEAM}, "Unexpected ZIP notarization record")
    pending = out / ".pending"
    submitted = pending / filename
    if args.resume:
        require(args.release and out.is_dir() and not out.is_symlink() and set(out.iterdir()) == {pending}
                and pending.is_dir() and not pending.is_symlink()
                and set(pending.iterdir()) == {submitted, pending / "request.json"}, "Invalid resume directory")
    else:
        require(not out.exists() and not out.is_symlink(), "Use a new output directory")
    with tempfile.TemporaryDirectory(dir=out.parent, prefix=".installer-") as tmp:
        work = Path(tmp)
        copy = work / archive.name
        shutil.copyfile(archive, copy)
        require(digest(copy) == checksum, "ZIP changed")
        app = unpack(copy, work / "unzipped", copy.stem, app_name)
        check_native(REPO, app, version, identifier)
        if args.release:
            verify_release_app(app, version, identifier, work)
        result = work / "result"
        result.mkdir()
        pkg = result / filename
        if not args.resume:
            build(app, identifier, receipt, work, pkg, signer)
        if args.release:
            if not args.resume:
                out.mkdir()
                pending.mkdir()
                pkg.rename(submitted)
            verify_package(submitted, app, identifier, version, receipt, work, True)
            notarize(submitted, profile, checksum, args.resume)
            shutil.copyfile(submitted, pkg)
            run("xcrun", "stapler", "staple", pkg)
            run("xcrun", "stapler", "validate", pkg)
            run("spctl", "--assess", "--type", "install", "--verbose=4", pkg)
        verify_package(pkg, app, identifier, version, receipt, result, args.release)
        shutil.rmtree(result / "expanded")
        checksums = result / "SHA256SUMS"
        checksums.write_text(f"{digest(pkg)}  {filename}\n")
        if not args.release:
            out.mkdir()
        os.link(pkg, out / filename)
        os.link(checksums, out / checksums.name)
        if args.release:
            submitted.unlink()
            (pending / "request.json").unlink()
            pending.rmdir()
        print("Notarized Installer" if args.release else "Unsigned test only", filename)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, KeyError, TypeError, AttributeError, XML.ParseError,
            zipfile.BadZipFile, plistlib.InvalidFileException) as error:
        sys.exit(f"Installer stopped. {error}")
