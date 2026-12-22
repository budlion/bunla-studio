#!/bin/bash
# Opt-in, read-only production acceptance. Supply the exact expected version without a leading v.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $# == 1 || ( $# == 2 && ( $2 == studio || $2 == audio ) ) ]] ||
  { echo 'Usage: bash Tests/mac-update-cdn.sh VERSION [studio|audio]' >&2; exit 2; }
scratch=$(mktemp -d "${TMPDIR:-/tmp}/bunla-update-qa.XXXXXXXX")
trap 'rm -rf -- "$scratch"' EXIT
mkdir -p "$scratch/home/Library/Caches" "$scratch/tmp"
export HOME="$scratch/home" CFFIXED_USER_HOME="$scratch/home" TMPDIR="$scratch/tmp/"
cat > "$scratch/LiveUpdate.swift" <<'SWIFT'
import Foundation

@main struct LiveUpdate {
  static func main() async throws {
    guard let version = MacVersion3(CommandLine.arguments[1]),
          let product = MacUpdateProduct3(rawValue: CommandLine.arguments[2]),
          let (release, asset) = try await MacUpdateTransfer3.release(version.channel, product: product),
          release.version == product.tagPrefix + version.name else { throw UpdateIssue3.feed }
    guard try release.candidate(for: version.channel, after: version, product: product) == nil
      else { throw UpdateIssue3.feed }
    let privateHome = URL(filePath: ProcessInfo.processInfo.environment["HOME"]!).resolvingSymlinksInPath()
    let path = asset.cache.resolvingSymlinksInPath().path(percentEncoded: false)
    guard path.hasPrefix(privateHome.path(percentEncoded: false) + "/") else { throw UpdateIssue3.file }
    print("PASS selected", release.version, version.channel.rawValue, "and ignored the installed version")
    try await MacUpdateTransfer3(limit: asset.bytes).download(asset)
    try asset.verify(asset.cache)
    guard try asset.cache.resourceValues(forKeys:[.quarantinePropertiesKey]).quarantineProperties != nil
      else { throw UpdateIssue3.integrity }
    print("PASS public download, digest and macOS quarantine", asset.name, asset.bytes, asset.sha256)
  }
}
SWIFT
xcrun swiftc -module-cache-path "$scratch/cache" Sources/MacUpdate3.swift "$scratch/LiveUpdate.swift" -o "$scratch/probe"
"$scratch/probe" "$1" "${2:-studio}"
