# Mac Installer verification

December 22, 2026. Tested implementation `4d0a15f5e05cbdde9c239856f957346922c98e7b` on Apple silicon. The baseline is `032254538bf32f7d64316d8fbb106c44adef546f`. This work covers the additional Studio 3.2.4 and Audio 3.2.4-beta.1 Installer assets only. The two public packages supplement the original downloads. The ZIPs, update feeds, website, release tags and local installations are unchanged.

## Evidence

- **PASS** Local SHA256SUMS matched both original Mac releases and accompanying files. Studio ZIP SHA-256 is `beea8811dd6441da0ea0f133923fef9a44741366d1afca125e0471587d441baf`. Audio ZIP SHA-256 is `b960081208b0963a43a772cac9eaeda379ae91e42efa8aa87047b4836859a581`.
- **PASS** The [tag workflow](https://github.com/budlion/bunla-studio/actions/runs/50999641335) shows six successful jobs including the merge gate. The optional simulator matrix was skipped. This is evidence for the original ZIP release only.
- **PASS** `bash Tests/mac-installer.sh "$STUDIO_ZIP" "$AUDIO_ZIP"` built and expanded both temporary packages. Both specify arm64 and macOS 14, require closing the correct application, target /Applications, contain no install scripts and preserve the exact files and seals. Existing outputs and damaged inputs were rejected.
- **PASS** Isolated Installer fixtures covered version ordering, timeouts, rejection, accepted and incorrect digests, and retry without a second submission. All 11 existing ZIP packaging and notarization fixture groups passed. These fixtures do not contact Apple.
- **PASS** Repository and documentation checks passed. The branch CI step runs against both temporary archives and publishes no package.
- **PASS** With the signing keychain available, both packages were signed with the existing Developer ID Installer identity, accepted by Apple, stapled and verified. The release builder checked the expanded payloads against the signed applications.
- **PASS** Each asset was added to its existing release without replacement. Fresh GitHub downloads matched the local packages byte for byte. Both passed Installer signature and team checks, ticket validation and Gatekeeper assessment for installation.
- **NOT RUN** A fresh installation and an upgrade on a disposable Mac remain untested. No package was installed on the signing machine.

## Recommended installers

Revision 2 fixes install permissions. The original ZIP preserved a private mode on the app's stapled ticket. After a system install the owner may be root, so the original user's read permission is insufficient. Both corrective packages keep the same app versions and signed bytes. The regression checks cover modes in the bill of materials, independent revision numbering, invalid revisions and refusal to overwrite a package. Use the r2 downloads below.

| Download | SHA-256 |
| --- | --- |
| [Studio 3.2.4](https://github.com/budlion/bunla-studio/releases/download/v3.2.4/Bunla-Studio-3.2.4-macOS-arm64-r2.pkg) | `003fcc56228e1bab8e033e184e95ed06ba31f2db82d07e8f6df5dc0b7a2280c3` |
| [Audio 3.2.4-beta.1](https://github.com/budlion/bunla-studio/releases/download/audio-v3.2.4-beta.1/Bunla-Audio-3.2.4-beta.1-macOS-arm64-r2.pkg) | `8db3c6d2fa41821fcb423a1cff8377386cd1c1d36b569c5c6884b3676a0ecc1f` |

## Superseded downloads

The original digests are retained for identification only. Use revision 2 for installation.

| Download | SHA-256 |
| --- | --- |
| [Studio 3.2.4](https://github.com/budlion/bunla-studio/releases/download/v3.2.4/Bunla-Studio-3.2.4-macOS-arm64.pkg) | `45c20e88b04df34321cab79a78de1fbf074e4db08dac818e94d0c464069b112f` |
| [Audio 3.2.4-beta.1](https://github.com/budlion/bunla-studio/releases/download/audio-v3.2.4-beta.1/Bunla-Audio-3.2.4-beta.1-macOS-arm64.pkg) | `a0f3c9f959344219ed6307cfb4764d37f43739e8271e38e859af88f6373223cb` |

For subsequent releases use the [Installer procedure](RELEASING.md#additional-mac-installer-packages). Keep the original ZIPs available if a package fails verification.
