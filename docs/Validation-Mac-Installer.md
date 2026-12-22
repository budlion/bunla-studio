# Mac Installer checkpoint

December 22, 2026. Tested implementation `4d0a15f5e05cbdde9c239856f957346922c98e7b` on Apple silicon. The baseline is `032254538bf32f7d64316d8fbb106c44adef546f`. This work covers the additional Studio 3.2.4 and Audio 3.2.4-beta.1 Installer assets only. No public asset, feed, website, tag or installation changed.

## Evidence

- **PASS** Local SHA256SUMS matched both original Mac releases and accompanying files. Studio ZIP SHA-256 is `beea8811dd6441da0ea0f133923fef9a44741366d1afca125e0471587d441baf`. Audio ZIP SHA-256 is `b960081208b0963a43a772cac9eaeda379ae91e42efa8aa87047b4836859a581`.
- **PASS** The [tag workflow](https://github.com/budlion/bunla-studio/actions/runs/50999641335) shows six successful jobs including the merge gate. The optional simulator matrix was skipped. This is evidence for the original ZIP release only.
- **PASS** `bash Tests/mac-installer.sh "$STUDIO_ZIP" "$AUDIO_ZIP"` built and expanded both temporary packages. Both specify arm64 and macOS 14, require closing the correct application, target /Applications, contain no install scripts and preserve the exact files and seals. Existing outputs and damaged inputs were rejected.
- **PASS** Isolated Installer fixtures covered version ordering, timeouts, rejection, accepted and incorrect digests, and retry without a second submission. All 11 existing ZIP packaging and notarization fixture groups passed. These fixtures do not contact Apple.
- **PASS** Repository and documentation checks passed. The proposed CI step runs against both temporary archives and publishes no package.
- **BLOCKED** The fresh release preflight verified the Audio signature and team, then stalled in Apple ticket validation. It was stopped after more than two minutes. The Installer now bounds this tool to 45 seconds. The single local Installer identity lookup timed out after 30 seconds. No identity was confirmed. No second lookup, certificate creation, signing or notarization submission was attempted.
- **BLOCKED** The GitHub connector returned HTTP 403 for creating the branch. No remote candidate CI or integration gate has run. The website had no saved package changes. It continues to offer the original downloads.
- **NOT RUN** Actual installation, upgrade, final Installer trust checks, public delivery and independent download verification remain open.

## Resume

After local Keychain access and repository write access are available, verify the matching Installer identity and existing notarytool profile on the authorized Mac. Recheck both ZIPs and app tickets. Push and review the candidate, run its CI and merge gate before integration, then follow the [Installer procedure](RELEASING.md#additional-mac-installer-packages). No submission checkpoint exists yet. Leave the original releases and update channels untouched.
