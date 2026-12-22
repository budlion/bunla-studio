# Mac updates for Studio and standalone Audio

[Issue #38](https://github.com/budlion/bunla-studio/issues/38) · December 22, 2026 · Apple silicon · macOS 27.4 · Xcode 27.2

Baseline `63bb43f2717dddee5e89d054cf50c53dee37882b` launched Audio before creating an updater. Studio could follow one channel and miss a newer final release. The tests below cover implementation `25e0bb85f9653d51e3c6ac47e85feca7a1ea7e70`. The accompanying documentation commit adds this evidence. See the pull request for the full gate and CI results at the submitted revision.

## What changed

One client handles both applications. The local bundle identifier and Audio flag determine the product. Its preferences, URLs, accepted names, cached packages and next-launch approval are separate. The Studio audio workspace and its `--audio` shortcut leave installation to Studio. A second installer would duplicate signature and recovery logic. An editable feed could route a user to the wrong app.

Beta adds the preview feed to the stable feed. Stable builds start with Beta off. Prerelease builds start with it on. A saved preference wins, including the old Studio channel setting. The client ignores older or equal versions. It can still use a verified offer when the other feed times out. An incomplete check without an offer reports failure. Opting out removes preview approval and invalidates responses still in flight.

## Verification

| Case | Reproduction | Result |
| --- | --- | --- |
| U1 | Run `bash Tests/audio-window.sh` in a Mac desktop session. Make a test take, close the workspace, invoke Check for Updates and reopen. | 22 assertions passed. The update window opened without reopening the workspace. Audio retained the same pending take. This used an injected response and a simulated source. |
| U1 | Run `bash Tests/editor.sh`. Inspect Studio and Audio at 490 × 540 in English and 430 × 540 in Chinese. | 897 assertions passed. Both languages fit the compact panel with the version, Beta switch, daily checks and download choice visible. |
| U2, U3 | Run `bash Tests/mac-updates.sh`. Use both caches, an unavailable channel, late responses, a changed ZIP, failed launch and two bundle names in one fixture. | 72 checks passed. The newest eligible version wins. Stable approval survives a toggle. A queued preview is removed. The original app is restored on simulated launch failure. |
| U3 | Run `bash Tests/notarize-mac.sh` and package Audio with `bash scripts/package-audio.sh 3.2.4-beta.1 NEW_DIRECTORY`. | Ten product and version combinations passed the offline signing, rejection and recovery tests. A separate locally signed arm64 build passed extracted bundle, version stamp, seal and checksum checks. |
| U4 | In `website`, run `node --test checks/*.test.mjs` and `python3 -B -m unittest discover -s checks -p 'test_*.py'`. | 46 Node and 8 Python tests passed, including channel isolation, missing metadata, incomplete uploads, invalid proofs and protection against publishing an older channel. |
| U5 | Replay the two released Mac ZIPs through sync, an in-memory distribution Worker, the Swift decoder and selective extraction. Run stapler validation and Gatekeeper assessment on both extracted apps. | Studio 3.2.3 (99,200,576 bytes) and Audio 3.2.3-dev.1 (7,916,990 bytes) matched their records. Both were accepted as notarized Developer ID apps. Missing Audio stable returned 404. The site built 127 files. |
| U5 | Run `node checks/site.cjs` against that local build and `Tests/manuals.py` on regenerated guides. | Chromium checked eight widths in both languages. Both 36-page guides passed. Page 6 was inspected in each. |

The first cache test reused a file already moved by the Studio download. The corrected test gives Audio its own transfer. A local stream adapter also needed to accept the Worker's byte count. Both reruns passed. The UI and packaging review identified the Studio shortcut, a possible hidden update during a timeout and an obsolete first-install link. The fixes are included in the implementation above.

## Native panel captures

These are offscreen renders with test offers. The development host stamp and fixture versions are intentional. The Studio fixture exercises the historical manual-install warning.

![Studio software update panel at 490 × 540](images/Studio-Updates-EN.png)

![Audio software update panel at 490 × 540](images/Audio-Updates-EN.png)

## Delivery boundary

No running app, real project or recording was replaced. The installer exchange used temporary fixtures. The released Audio 3.2.3-dev.1 needs one manual upgrade. This test does not establish an in-place upgrade between two shipping Audio builds or a production deployment.

Before syncing Audio keys, deploy distribution, then website publishing. Preserve the bootstrap and immutable downloads. If deployment fails, pause sync, keep the previous live manifest and restore a compatible Worker pair. Check both live channels with [the release procedure](RELEASING.md#updating-the-mac-apps). Developer ID signing and publication require a separate decision.
