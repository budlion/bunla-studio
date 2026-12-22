#!/bin/bash
# Run on two Mac ZIPs from the release kit or the arm64 CI builds. Never install.
set -euo pipefail
unset CDPATH
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
[[ $# == 2 ]] || { echo "Usage: $0 STUDIO_ZIP AUDIO_ZIP" >&2; exit 2; }
repo=$(cd "$(dirname "$0")/.." && pwd -P)
work=$(mktemp -d "${TMPDIR:-/tmp}/bunla-install-test.XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
build() { python3 -IB "$repo/scripts/mac-installer.py" "$@"; }
reject() {
  if build "$@" > "$work/rejection" 2>&1; then
    echo "Unexpected acceptance: $*" >&2
    exit 1
  fi
  grep -q 'Installer stopped' "$work/rejection"
}
test_one() {
  local input=$1 product=$2 app=$3 bundle=$4 out="$work/$2 package"
  build --local "$input" "$out"
  (cd "$out"; shasum -a 256 -c SHA256SUMS)
  local files=("$out"/Bunla-"$product"-*-macOS-arm64-local.pkg)
  [[ ${#files[@]} == 1 && -s "${files[0]}" ]]
  pkgutil --expand-full "${files[0]}" "$work/$product-expanded"
  local root="$work/$product-expanded"
  grep -q 'hostArchitectures="arm64"' "$root/Distribution"
  grep -q 'min="14.0"' "$root/Distribution"
  grep -q "app id=\"$bundle\"" "$root/Distribution"
  grep -q 'install-location="/Applications"' "$root"/Payload.pkg/PackageInfo
  [[ ! -e "$root"/Payload.pkg/Scripts ]]
  lsbom -p fm "$root/Payload.pkg/Bom" | awk '$NF !~ /^(40755|100755|100644)$/ { bad=1 } END { exit bad || !NR }'
  bash "$repo/Tests/native-mac.sh" --sealed "$root/Payload.pkg/Payload/$app"
  reject --local "$input" "$out"
  (cd "$out"; shasum -a 256 -c SHA256SUMS)
  echo "PASS $product local Installer package and no replacement"
}
test_one "$1" Studio Bunla.app studio.rebuilt.bandroom3
test_one "$2" Audio "Bunla Audio.app" studio.rebuilt.bandroom3.audio
reject --local --revision 0 "$2" "$work/bad-revision"
build --local --revision 2 "$2" "$work/revision"
(cd "$work/revision"; shasum -a 256 -c SHA256SUMS)
pkgutil --expand "$work"/revision/*-r2.pkg "$work/rebuilt"
grep -Eq 'version="[0-9.]+[.]2"' "$work/rebuilt/Payload.pkg/PackageInfo"
echo "PASS readable payload modes and independent Installer revisions"
unset NOTARY_PROFILE DEVELOPER_ID_INSTALLER_SHA1
reject --release "$2" "$work/no-signing"
reject --local "$work/not-an-app.zip" "$work/bad-name"
cp "$2" "$work/"
audio="$work/${2##*/}"
reject --local "$audio" "$work/no-checksum"
(cd "$work"; shasum -a 256 "${2##*/}" > SHA256SUMS)
printf 'changed' >> "$audio"
reject --local "$audio" "$work/tampered"
[[ ! -e "$work/tampered" && ! -e "$work/no-signing" ]]
echo "PASS missing signature settings, unexpected input and damaged ZIP rejected"

# No network or Keychain calls. The Apple mock accepts only the exact submitted bytes.
python3 -IB - "$repo" "$work" <<'PY'
import hashlib
import json
from pathlib import Path
import runpy
import sys
import uuid

repo, work = map(Path, sys.argv[1:])
module = runpy.run_path(str(repo / "scripts/mac-installer.py"))
describe, submit = module["describe"], module["notarize"]
assert describe("Bunla-Studio-3.2.0-dev.400.1-macOS-arm64-unsigned.zip", False)[1] == "3.2.0.0.400.1"
assert describe("Bunla-Audio-3.2.4-beta.1-macOS-arm64.zip", True)[1] == "3.2.4.2.1"
assert describe("Bunla-Studio-3.2.4-macOS-arm64-signed.zip", True)[1] == "3.2.4.4.0"
pkg = work / "checkpoint.pkg"
pkg.write_bytes(b"fixture")
job = str(uuid.uuid4())
checksum = hashlib.sha256(pkg.read_bytes()).hexdigest()
status = "timeout"
requests = []


def apple(tool, service, action, *args):
    assert (tool, service) == ("xcrun", "notarytool")
    requests.append(action)
    if action == "submit":
        return json.dumps({"id": job})
    assert args[0] == job
    if action == "wait":
        if status == "timeout":
            raise ValueError("Timeout")
        return b""
    assert action == "log"
    return json.dumps({"jobId": job, "statusCode": 0, "status": "Invalid" if status == "reject" else "Accepted",
                       "sha256": checksum if status != "mismatch" else "0" * 64})


def reject(resume=True):
    try:
        submit(pkg, "test", "source", resume)
    except ValueError:
        return
    raise AssertionError("Unexpected notarization acceptance")


submit.__globals__["run"] = apple
reject(False)
assert (work / "request.json").is_file()
for status in ["reject", "mismatch"]:
    reject()
status = "accepted"
submit(pkg, "test", "source", True)
assert requests.count("submit") == 1
pkg.write_bytes(b"changed")
previous = len(requests)
reject()
assert len(requests) == previous
print("PASS Installer receipt versions, Apple rejection, resume and digest binding")
PY
