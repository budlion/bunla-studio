#!/bin/bash
# Local Developer ID signing, notarization and Gatekeeper checks for one verified Mac kit.
# Provide NOTARY_PROFILE (Keychain profile) and DEVELOPER_ID_SHA1 (public certificate).
# Usage: bash scripts/notarize-mac.sh [--resume] INTERNAL_ZIP OUTPUT_DIRECTORY
set -euo pipefail
unset CDPATH
umask 077
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
repo=$(cd "$(dirname "$0")/.." && pwd -P)
exec python3 -IB "$repo/scripts/mac_artifact.py" "$repo" "$@"
