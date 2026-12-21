# Bunla Studio · Mac bundle verification

**Decision** — Keep this candidate local. The rebuilt app passes the integrity checks and launches on the build Mac. The exported ZIP fails the standard macOS distribution assessment. The original 3.2.0 Mac download remains unchanged.

| Scope | Result |
| --- | --- |
| Baseline | 3.2.0, `5d01ae4` |
| Tested source | `e1a46b9`, local branch `fix/mac-bundle-seal` |
| Host | Apple silicon, macOS 27.3, Xcode 27.2 |
| Test archive | `Bunla-Studio-3.2.0-macOS-arm64-local-test.zip` |
| Test SHA-256 | `8972752b898faa6efbd2cc7411987a2565b8936eb180bf13ccaa1f03db53984d` |

## Reproduction

The 58 files in the downloaded app matched the original release archive byte for byte. Its ZIP SHA-256 was `d5f9c161a8809e70988fcd925aa36d8d81515c322ce28944498d97f5a05f1485`. The native architecture check passed. The Mach-O executable had a linker signature, the Info.plist was unbound and the bundle had no CodeResources file. Strict signature verification failed. A correct download hash cannot detect this packaging defect.

## Checks

1. Build a fresh arm64 Mac Release with Xcode's Sign to Run Locally. Verify the entire bundle with `codesign --verify --deep --strict`. Copy directly into the user's Applications folder, verify again and launch with Launch Services. **Passed** on this host. A separate copy staged as a loose app in Documents acquired Finder metadata and failed strict verification. Use the ZIP to transport the app.
2. Run `bash scripts/package.sh 3.2.0 "$empty_directory"` from the tested source. **Passed** for the Mac, arm64 iOS Simulator and documentation archives, including all three hashes, demo audio rendering, Strudel source round trip and proposal checks.
3. Extract the separately named test ZIP using `ditto -x -k`. Run `bash Tests/native-mac.sh --sealed "$app"` on the extracted app. **Passed** with arm64 only, native execution required, 27 Info.plist entries and 55 sealed resources.
4. Run `bash Tests/mac-resource-seal.sh "$app"`. **Passed** on both the installation and the extracted build. The test rejected changed artwork on a disposable copy, accepted its restoration and rejected removal of the resource seal. The new guard also rejected the original release.
5. Run `spctl --assess --type execute -vv "$app"` and `syspolicy_check distribution "$app"` on the extraction. **Blocked for distribution**. The assessment rejected the app. The policy check reported ad hoc signing and a missing notarization ticket. No system security settings or download quarantine flags were changed.
6. Repository and documentation checks, the offline kit, manual validation and the source ZIP integrity check **passed**. The updated opening instructions were inspected in both PDF guides.

## Limits

This is a local packaging regression check and self-review. It excludes the full merge gate, an independent review and a downloaded first launch on a second Mac. No tag, public asset, update feed or website was changed. Before broad distribution, validate a Developer ID Application build with Apple notarization and a stapled ticket, then test the downloaded archive on a separate Mac. See [Mac bundle integrity](RELEASING.md#mac-bundle-integrity).
