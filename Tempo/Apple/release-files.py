"""Create a fresh, verified set of Tempo assets for a GitHub release draft."""
import json
import os
from pathlib import Path
import re
import shutil
import sys
import tempfile

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "scripts"))
from mac_artifact import TEMPO_ID, TEAM, check_signed, digest, input_digest, require, run, unpack


def assemble(signed, installer, output):
    require(not output.exists() and not output.is_symlink(), "Expected a new output directory")
    record = json.loads((signed / "macOS-notarization.json").read_bytes())
    version = record["version"]
    require(re.fullmatch(r"(?:0|[1-9][0-9]*)(?:\.(?:0|[1-9][0-9]*)){2}", version), "Invalid Tempo version")
    base = f"Bunla-Tempo-{version}-macOS-arm64"
    archive = signed / (base + ".zip")
    package = installer / (base + ".pkg")
    hashes = {}
    for file in (archive, package):
        require(file.is_file() and not file.is_symlink(), "Invalid candidate")
        hashes[file.name] = input_digest(file)
    require(record == dict(version=version, status="Accepted", teamID=TEAM, file=archive.name,
                           sha256=hashes[archive.name]), "ZIP notarization record does not match")
    identity = os.environ["DEVELOPER_ID_SHA1"].upper()
    require(re.fullmatch("[A-F0-9]{40}", identity), "Missing public signer identity")
    with tempfile.TemporaryDirectory(dir=output.parent) as tmp:
        work = Path(tmp)
        stage = work / "assets"
        stage.mkdir()
        for file in (archive, package):
            shutil.copyfile(file, stage / file.name)
            require(digest(stage / file.name) == hashes[file.name], "Candidate changed")
        app = unpack(stage / archive.name, work / "zip", base, "Bunla Tempo.app")
        pkg = stage / package.name
        chain = run("pkgutil", "--check-signature", pkg).decode()
        require(re.search(rf"^\s*1\.\s+Developer ID Installer: .+ \({TEAM}\)\s*$", chain, re.M),
                "Unexpected Installer signer")
        run("xcrun", "stapler", "validate", pkg)
        run("spctl", "--assess", "--type", "install", pkg)
        run("pkgutil", "--expand-full", pkg, work / "pkg")
        installed = work / "pkg/Payload.pkg/Payload" / app.name
        for candidate in (app, installed):
            check_signed(REPO, candidate, version, TEMPO_ID, identity)
            run("xcrun", "stapler", "validate", candidate)
            run("spctl", "--assess", "--type", "execute", candidate)

        def inventory(root):
            files = {}
            for path in root.rglob("*"):
                require(not path.is_symlink(), "Unexpected link")
                if path.is_file():
                    files[path.relative_to(root)] = digest(path)
            return files

        require(inventory(app) == inventory(installed), "ZIP and PKG contain different apps")
        proof = stage / "macOS-notarization.json"
        proof.write_text(json.dumps(dict(version=version, status="Accepted", teamID=TEAM,
                                         files=hashes), indent=2) + "\n")
        hashes[proof.name] = digest(proof)
        (stage / "SHA256SUMS").write_text("".join(f"{value}  {name}\n" for name, value in hashes.items()))
        stage.rename(output)


if __name__ == "__main__":
    os.environ["PATH"] = "/usr/bin:/bin:/usr/sbin:/sbin"
    assemble(*(Path(arg).absolute() for arg in sys.argv[1:]))
