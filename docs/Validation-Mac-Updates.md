# Mac package update verification

On December 21, 2026 the release client was added to the Apple silicon app on top of `1e38b58`. Earlier archives had no update client. Install the first update-capable version manually.

## Initial Studio behavior

Open **Bunla Studio → Check for Updates…**. When an offer is pending, the menu shows the new version. **Settings → Software Update → Update Settings…** opens the same panel. Stamped packages check daily while Studio is open. Automatic downloading is optional. A network failure leaves the current app and project untouched. Developers can check manually from an unstamped build.

The [stable feed](https://update.bunla-studio.app/stable.json) and [preview feed](https://update.bunla-studio.app/preview.json) are separate. A tagged preview defaults to Preview. A final release defaults to Stable. A saved preference wins. Neither a channel change nor an old manifest can downgrade an installed version. In a build tagged `v3.2.0-preview.2`, **3.2.0-preview.1** and **3.2.0-preview.2** are ignored, **3.2.0-preview.3** is eligible on Preview, and **3.2.0** is eligible on Stable. A missing channel offers no package.

The client only accepts the exact versioned arm64 ZIP on `download.bunla-studio.app`. It rejects redirects and wrong response types. It compares the byte count and SHA-256 before caching and before handoff. The digest checks file integrity against the same delivery service. It does not establish the developer's identity.

- **Unsigned builds** require a manual install. Confirm **Show ZIP in Finder** to locate the verified cached archive. Keep the old copy, save your work and quit before replacing it. Normal macOS download quarantine remains in force.
- **Future signed releases** can offer **Install on Next Launch** only from a notarized Developer ID host. At the next normal GUI launch, before loading any documents, the installer checks the staged archive, a [code signing requirement](https://developer.apple.com/documentation/technotes/tn3127-inside-code-signing-requirements), team identity, notarization, bundled version and native architecture. A writable installation directory is required. No elevation is requested. The exchange uses an atomic same-volume swap and attempts rollback if the relaunch command fails. The app never forces a quit. Audio-only sessions, command-line runs, iPhone and iPad do not install Mac updates.

## Reproduction

Run `bash Tests/mac-updates.sh` on an Apple silicon Mac. This suite is part of `scripts/verify.sh`. It uses a private loopback origin, a synthetic archive and isolated preferences. Run `bash Tests/editor.sh` for the English and Chinese panel frames. Run `bash Tests/current-api.sh --with-ios` to check API availability and warnings. Release packaging also verifies the complete version stamp in the archive.

| Check | Result |
| --- | --- |
| Xcode 27.2, release build for macOS arm64 | Native execution required, numeric version 3.2.0, full update stamp 3.2.0-preview.2 |
| Swift warnings including soft deprecations | Passed on macOS and iOS Simulator SDK 27.2 |
| Update policy, transfer and lifecycle | 43 assertions passed, including invalid feeds, loopback HTTP, mismatched and truncated data, quarantine, cache reuse, cancellation and manual-only enforcement |
| Editor regression and visual review | English at 490 × 540 and Chinese at 430 × 540 passed. The synthetic test host uses a development version. The update timestamp follows the selected language. |
| Synthetic installer | Expected bundle extracted from a ditto ZIP. Successful swap and simulated launch-error rollback both passed. |

An initial test reused cached URL attributes after a file changed. The verifier now refreshes file metadata before each check. The corrected suite passed. Real Developer ID installation and relaunch require two signed, notarized builds on a test Mac and remain unverified. The current unsigned preview always takes the manual path.
