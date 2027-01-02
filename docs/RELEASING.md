# Builds, releases and website delivery

Build Bunla.app and BunlaMobile.app from Bunla.xcodeproj. Preserve the existing bundle IDs so updates keep local projects and preferences. The offline kit includes bunla-studio/scripts/bunla. Old PDF filenames refer to dated editions.

GitHub runs the [repository checks](../.github/workflows/ci.yml) on Linux. In parallel, the private Mac mini runner executes [the merge gate](../scripts/merge-gate.sh) and checks the installer fixtures and downloaded archives. Check the commit status on the pull request. The maintainer can inspect the private job log and artifacts. For iPhone and iPad lifecycle tests, select the private lifecycle lane.

| Event | Checks | Delivery |
| --- | --- | --- |
| Approved pull request to `main` | Repository, documentation diff, builds, tests, packaging and download integrity | Unsigned candidate and test artifacts |
| Push to `main` or manual run | Same checks and packaging | Private preview for seven days |
| Push a version tag such as `v3.2.0-rc.1` | Same checks plus main-branch ancestry | Test artifacts only. Never publish a CI build |

## Companion web tools

Run the website checks from `website/` with the locked Node dependencies installed. The four generated pages use external scripts and styles. Sketch and Set use their Studio sources. Run `python3 -B ../Products/build.py "$out"` with an empty temporary output directory and compare Remote.html with Products/StudioRemote.html before packaging. The isolated build and verification scripts stage this resource explicitly.

Publishing website assets does not update the Worker. Check the deployed microphone policy on the Sketch and Remote documents. Deploy an approved Worker change separately using the site configuration if the existing policy prevents explicit capture. Test with a denied permission and a temporary fixture, never a musician's microphone. Leave all downloads pinned to verified releases until the native release gate passes.

## Studio companion resources

After rebuilding the six standalone pages in an empty folder, copy each page to `Products/Studio<Name>.html`. Both native targets carry all six pages. The Python website tests compare the resources with a clean build. In the packaged web version, Studio can delegate microphone permission to its same-origin Sketch and Remote frames. Verify that the other tools still deny capture. On Apple platforms, launch the bundled tools without a network connection and check that the permission dialog only follows an explicit recording action.

## Shared score assets

Keep the [Live Score](Live-Score.md) scripts, styles and PDF.js license in both products. Rebuild the Studio worker with `python3 website/scripts/offline.py build` and the Play HTML with `python3 Play/package.py`. Check that `live-score-follow.js` and `live-score-repertoire.js` load before `live-score.js` in each offline document and the Studio WebKit shell. Compare the packaged score assets against those inputs and verify a PDF and MXL pair offline. Audiveris is an optional local application. Keep its distribution separate. Validate manual linking on sandboxed hosts. A simulated CLI pass covers the handoff only.

## Bunla Play

Before distributing a Mac build, verify the sandbox, outgoing client and user-selected file read/write entitlements on the signed app. Keep the allowlist in `scripts/mac_artifact.py` in sync with the Mac target and `Play/Apple/DeveloperID.entitlements`. Launch the extracted build on a Mac, confirm the four instrument controls appear and relaunch it with the same store. A valid signature alone cannot detect a WebKit startup failure.

Play uses an independent `play-vX.Y.Z` tag on the verified main commit. Record the approved channels before signing. The web product ships under `/play/`. Changes to the Worker routes require a separate deployment from the website directory with production assets. Run `python3 sync.py` with read access to releases and review the diff before deploying. Never deploy the fixture output. Confirm the production URL and all service worker file hashes after publication.

1. Run [the Play suite](../Play/Validation.md) and the normal merge checks. Build in an isolated checkout. Run `bash Play/Apple/package-mac.sh "$work/internal"` and test its ZIP with `python3 -IB scripts/mac-installer.py --local "$work/internal"/Bunla-Play-*.zip "$work/test"`. The locally sealed ZIP and test Installer stay private.
2. Use the same Developer ID identity checks and Keychain profile described below. Run `bash scripts/notarize-mac.sh "$work/internal"/Bunla-Play-*.zip "$work/signed"`. Record the resulting ZIP checksum in its own SHA256SUMS. Run `python3 -IB scripts/mac-installer.py --release "$work/signed"/Bunla-Play-*.zip "$work/installer"`. Preserve interrupted requests and inspect the original submission before using the corresponding resume flag.
3. Run `python3 -IB Play/Apple/release-files.py "$work/signed" "$work/installer" "$work/public"`. Verify a fresh download from the draft against this folder before publishing. Leave Studio as the repository’s latest release. Rebuild the website after publication and test both Play links. Neither Studio nor Audio update feeds should change.
4. For separately authorized TestFlight testing, generate the [Apple project](../Play/Apple/README.md) and archive both schemes for generic devices. Inspect a distribution export from each archive, then upload the same archive to App Store Connect. Confirm processing and encryption answers. Submit both builds to the approved external group for beta review only. Report processing, beta review and availability separately.
5. Keep signed packages, archive symbols and review receipts. For a regression, restore the prior complete website, withhold the bad candidate and issue a new version or build number. Never replace a published package in place.

## Bunla Tempo

Use the independent `tempo-vX.Y.Z` tag and the [Tempo checks](https://github.com/budlion/bunla-studio/blob/main/docs/Tempo-1.0.md). The Play procedure above also applies to Tempo with `Tempo/Apple/package-mac.sh`, `Bunla-Tempo-*.zip` and `Tempo/Apple/release-files.py`. Test the extracted app stopped, verify its six faces and confirm that relaunch retains settings. Require exactly the sandbox and outgoing WebKit client grants. Reject recording and user file entitlements. Publish the verified ZIP, PKG, checksums and notarization receipt together. The site exposes the web app at `/tempo/index.html` and adds download links only after verifying that complete set. Keep the Studio latest tag and both update feeds intact.

For approved beta testing generate `Tempo/project.yml` with XcodeGen in an isolated copy and archive TempoMac and TempoMobile using the same `app.bunla-studio.tempo` identifier. Verify the archive, icons, device families, privacy manifest, signatures and distribution profiles before upload. Submit to TestFlight only when authorized.

## Verify a preview

1. In the private controller, open **Project CI** for the exact revision. A maintainer can request another run from the local dispatcher.
2. Download the successful run's Bunla Studio artifact. Extract it to a new folder.
3. Run `shasum -a 256 -c SHA256SUMS`. All three ZIP checks must succeed. Stop if a checksum differs.

The verification run checks the supported deployment targets and the installed SDK versions. Review any compiler notice about unavailable soft deprecation diagnostics. The Mac ZIP contains an unsigned Apple silicon app for macOS 14+. Package on a native arm64 host. The Mac binary must contain exactly one arm64 slice and its Info.plist must set `LSRequiresNativeExecution` to true. The package script checks both before and after archiving. Run `bash Tests/native-mac.sh /path/to/Bunla.app` on the extracted copy. The mobile ZIP targets an arm64 iOS Simulator only. The documentation ZIP includes the [family games](Family-Music.md) and [printable worksheet](pdf/Family-Music.pdf), both PDF guides, the architecture report, the dated engineering supplement, the agent skill, examples and audio excerpts. The runner keeps the uploaded diagnostics for seven days. **Merge gate** requires repository validation, Apple tests, theme tests, packaging and download verification. If any required stage fails or is skipped, the gate stays closed. The clean-up step removes the job workspace even after a failure. Main is verified again after a merge.

The test builds have no Developer ID signature, notarization or App Store provisioning. macOS may block an unsigned downloaded app. For local development, [build from source](../README.md#build-and-run) with Xcode. Only load audio, scripts and plug-ins that you trust.

## Mac bundle integrity

The original 3.2.0 Mac ZIP contained an arm64 executable with a linker signature but no resource seal. It could pass the CPU and rendering checks while macOS reported a damaged app. Preserve that archive for comparison. Do not advise anyone to bypass a damaged-app warning.

The local, verification and package scripts now ask Xcode to sign the complete Mac bundle with **Sign to Run Locally**. Run `bash Tests/native-mac.sh --sealed "/path/to/Bunla.app"` on a fresh extraction. The package job runs this check on both sides of the ZIP. The iOS Simulator setting and the unsigned source required by the optional audio companion are separate.

The `unsigned` filename and update metadata mean no Developer ID signature. A local signature establishes file integrity only. For public distribution, follow [Apple’s notarization requirements](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution), test the downloaded archive on a separate Mac and check the result with `syspolicy_check distribution`. Do not claim a local build is notarized. If macOS blocks a download, offer [Web Studio](https://bunla-studio.app/studio/?lang=en) or a build from trusted source.

## Before merging

Use [the verification cases](Verification.md). For routine integration, check the successful private job for the current PR head and merge revision. Keep work in draft during iteration. If the base changes, verify the new merge revision. For a release or gate change also run `./scripts/merge-gate.sh "$(git merge-base HEAD origin/main)"` from a clean checkout. Set `BANDROOM_GATE_VERSION` to the approved version on that run. Compare the candidate tree with the merged tree and verify the main checks. If either the source or version changes, build again. Use the verified packages from this run for signing. Keep independent signing, notarization, TestFlight and public download checks. Inspect both language guides, review the saved UI frames and record hardware or accessibility checks that still need an operator. The kit checks the shipped documentation links and verifies the extracted launcher against the Canon pattern.

## Extra device checks

The **Run workflow** form can also launch the Stage lifecycle test on temporary iPhone and iPad simulators. Inspect both separate lifecycle jobs and retain their result bundles for rotation and background transitions. Both are optional and run outside the five required jobs. The normal generic SDK build cannot exercise these transitions. See [3.0.0 validation](Validation-3.0.0.md) for the separate physical device check. Recheck `draft`, `prerelease`, latest-tag resolution and the individual public asset URLs after publishing a stable release.

## Reproduce locally

From a clean checkout on a Mac with Xcode selected, Python 3 and Git installed, run the commands below. Use an empty destination. Install qpdf for the full PDF checks.

```sh
python3 -I scripts/check-repository.py
./scripts/verify.sh --with-ios
./Tests/studio3.sh --themes
./scripts/package.sh 3.2.0-rc.1 dist
(cd dist && shasum -a 256 -c SHA256SUMS)
```

The packaging script checks the CPU slices, bundled resources, ZIP integrity and launcher permissions. It renders the demo with the unpacked app. The delivery job downloads those assets and verifies all three ZIPs again.

## Publish a version

The release operator works from a clean, verified checkout. Review the main commit and matching CI run. If the integrated commit is a merge, compare its tree with the tested tree. Version tags only verify code. The CI identity has read access and cannot publish an ad hoc build. A public GitHub release dispatches the site workflow from main. Do not move a published tag or replace its assets.

### Sign and notarize the Mac apps

On a trusted Apple silicon Mac with Xcode, use a valid Developer ID Application identity and an existing notarytool Keychain profile. Run `security find-identity -v -p codesigning` to identify the public certificate fingerprint. Set `DEVELOPER_ID_SHA1` to that fingerprint and `NOTARY_PROFILE` to the profile name. Set up a missing profile interactively with `xcrun notarytool store-credentials`. Never paste the app-specific password into a command, issue, log or CI variable.

Run the native merge gate with `BANDROOM_GATE_VERSION=3.2.3` and set `PACKAGES` to its absolute packages path. Set `OUT` to an empty private folder outside the checkout. Run the Audio commands only when a separate Audio release is authorized. For a joint stable release, use the same numeric version in both commands, including the Audio input ZIP filename. Use separate draft tags (for example, v3.2.5 and audio-v3.2.5). Mark both stable and keep Studio as Latest. Never publish the local ad hoc ZIP.

```sh
bash Tests/notarize-mac.sh
bash scripts/notarize-mac.sh "$PACKAGES/Bunla-Studio-3.2.3-macOS-arm64-unsigned.zip" "$OUT/studio"
bash scripts/package-audio.sh 3.2.3-dev.1 "$OUT/audio-input"
bash scripts/notarize-mac.sh "$OUT/audio-input/Bunla-Audio-3.2.3-dev.1-macOS-arm64.zip" "$OUT/audio"
```

Studio and legacy Audio archives receive only the audio input entitlement. Standalone Audio with a player-control usage description also requires the Apple Events grant in `Config/AudioDeveloperID.entitlements`. Verify both grants and keep Studio unchanged. The tool checks the source ZIP, arm64 slice, bundle identity, hardened runtime, signing team and timestamp. It compares Apple's accepted submission digest with the original submission, staples the app, then checks a fresh extraction with Gatekeeper and `syspolicy_check`. For a wait timeout, insert `--resume` before the same input and output paths. Never publish the private checkpoint. Investigate a rejected submission or a missing request ID before retrying.

### Prepare a draft

Copy the Simulator and documentation archives from the same verified gate into the Studio output. In each successful output, run `shasum -a 256 ./*.zip ./macOS-notarization.json > SHA256SUMS`. The JSON records the final ZIP digest after stapling. It is a release manifest, not Apple's ticket. The actual ticket travels inside the app.

Create a new GitHub draft at the reviewed main SHA. Include only the final ZIPs, the manifest and SHA256SUMS. Use `v3.2.3` for stable Studio and `audio-v3.2.3-dev.1` for the separate prerelease. Leave Audio out of Latest. Download each draft to a new directory, compare all files byte for byte, run `shasum -a 256 -c SHA256SUMS` and repeat the extraction, ticket and Gatekeeper checks. Check the project opens and the channel is correct before publishing. Keep the prior public version available for recovery. If distribution fails, pause promotion, investigate the exact revision and retry the site sync from main after correction.

The [website workflow](https://github.com/budlion/bunla-studio/actions/workflows/site.yml) runs independently on hosted Linux. It tests both languages, verifies the GitHub release assets and delivers the website and downloads with its existing short-lived identity. The iOS Simulator build stays on GitHub. Inspect the [live revision](https://bunla-studio.app/build.json) and check the Mac and offline links against the release checksums. Retry from main after correcting a failure. Stable takes precedence over preview on the download page. The Mac updater reads the channel metadata from the distribution service.

The workflow does not publish to TestFlight or the App Store. Keep signing identities and profiles out of the repository. The [contribution guide](../CONTRIBUTING.md) lists the component checks.

For a release candidate, set `BANDROOM_GATE_VERSION=3.2.0` (substitute the intended tag without the v) on `scripts/merge-gate.sh`. Its packages folder then holds the exact named archives produced in the final stage. Ordinary merge runs default to a development version.

For 3.2 previews, the documentation archive includes [the command architecture](Architecture-3.2.md). It also includes the [Studio 3.2 validation report](Validation-Studio-3.2.md). Run `bash Tests/offline-kit.sh` after adding any link, including links in a report-only commit. CI uses the same `scripts/stage-docs.sh` file list as packaging and checks the offline copy before compilation. Use the current Bunla Studio PDF guides for the three scores and Loopback controls. The older Bandroom PDFs are historical editions. Set MARKETING_VERSION in project.yml to the full release version. The workflow preserves an explicit patch and appends .0 only for older two-part versions. Studio and the Audio fixture use the same base.

### Separate Bunla Audio builds

Run `bash Tests/offline-kit.sh` to compare the Overview screenshot with the copy in the Studio documentation ZIP. The standalone ZIP carries only its guide and notices alongside the app. Its guide uses a readable caption and a link to the same screenshot on the website. Verify that the deployed image matches the source before promotion.

For a separate local Mac preview, run `bash Tests/audio-companion.sh`, then `bash scripts/audio-companion.sh "/path/to/Bunla.app" "/new/path/Bunla Audio.app"` on an unsigned arm64 Release build with the companion entry. The helper checks native execution and refuses to overwrite a bundle. The companion keeps the executable and uses a distinct bundle ID. The helper renders every icon size from `scripts/BunlaAudio.svg` before signing. Keep it beside the license and notices. Check independent startup, menu bar controls and mutual exclusion with the embedded workspace. The three standard release archives remain unchanged. Keep the companion out of stable distribution until physical capture and signing tests are complete.

For the isolated, locally signed menu-bar preview, use `bash scripts/package-audio.sh 3.2.3-dev.1 /absolute/new-directory`. This builds the arm64 companion, includes its guide, verifies the extracted resource seal and generates SHA256SUMS. See [Bunla Audio](Bunla-Audio.md). The optional virtual device has an independent build. Run `bash Tests/VirtualBusCheck.sh` without installing it. Check physical capture, login, recovery and signing before promoting standalone Audio. Keep the experimental Virtual Bus out of the stable feed. Verify both stable updater feeds after the site refresh with Tests/mac-update-cdn.sh and the corresponding product name.

The merge gate checks the standalone companion bundle before the app tests. Each test suite uses a private Swift module cache. It discards completed build products and keeps screenshots and live logs for review.

The offline kit includes the Bunla Studio guides, the three Canon projects and their score scripts, excerpt audio, feature coverage and verification cases. Open the README offline and follow the nine-workspace picker to the workspace notes. Check the English and Chinese companion guides, icons and screen captures in the extracted kit. The six applications ship separately from the guides. Check a score export with the packaged executable before releasing a new recording.

Open the Bunla Audio verification report inside the staged folder. Check the Start button screenshot with networking disabled. The offline kit test compares its bytes to the original.

Follow the [rehearsal report](Validation-Rehearsal.md) to the part import check and open the bundled two-note JSON example offline. The file must resolve inside the kit. The staging script includes only that named fixture from the tests.

## Print and verify the manuals

Update the two Markdown guides together. Both editions follow the same chapter sequence. A level-two heading starts a task page. Use level-three headings to split a long operation, bold the control names and use a block quote beginning with **Tip** or **Important** for an action that readers might otherwise miss. Keep the archived Bandroom editions with their original release.

On a Mac with PingFang SC, Pandoc 3.14, Node and Chrome, run the following commands from the repository root. Playwright uses the local edition of Plus Jakarta Sans. The print job blocks external requests.

```sh
cd website
npm ci --ignore-scripts
BROWSER_PATH='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' node scripts/guides.cjs
python3 sync.py --fixture
cd ..
python3 Tests/manuals.py
bash Tests/offline-kit.sh
```

The print script checks heading anchors, page fit and image loading. Install PyMuPDF in an isolated Python environment for the additional PDF checks in `Tests/manuals.py`. Inspect the page images, verify that the example matches the running editor, and check both worksheet downloads in the duet. Commit the PDFs with the sources. The website publishes the new editions when the verified change reaches main. Existing release archives retain the editions they shipped with.

## Web Studio

Web Studio ships in the Website and downloads workflow. From website, check the three bundled projects with `node scripts/canon-library.mjs --check` and run `node checks/tempo-engine.mjs`. Check the upgrade from the previous release with a saved draft and a second open tab. Generate both offline copies during the build. Check the meter worker in the standalone HTML with the network disconnected. For mixer changes also render the bundled Parallel Canon fixture through the packaged Mac executable using `node Tests/web-mixer-native.mjs`. Repeat with `--scenes` for a project with three guitar cues and two room changes. Run `node checks/scene-engine.mjs` in website to verify playback timing. After a Worker routing change, use Wrangler to dry-run and deploy the updated main website Worker. Verify the live Studio URL, offline refresh, both browser downloads and the native release links. The companion distribution Worker is independent.

## Updating the Mac apps

Studio has an updater from 3.2.0-preview.2. Audio 3.2.3-dev.1 requires a manual upgrade to the first build with an updater. A packaged build reads its full version from `BunlaReleaseVersion`. Verify the extracted Info.plist against the tag and archive name, including any prerelease suffix. Keep the marketing version numeric. For Audio, use `audio-vX.Y.Z` or append `-dev.N`, `-beta.N`, `-preview.N` or `-rc.N`. Use one prerelease prefix per release line and increase the number. Mark prereleases on GitHub. Keep stable Audio releases out of GitHub’s Latest slot so Studio remains the main download.

Under `https://update.bunla-studio.app/`, Studio reads `stable.json` and `preview.json`. Audio reads `audio-stable.json` and `audio-preview.json`. A missing channel returns 404. Never fill an empty stable feed with a preview. The user-facing Beta switch includes both feeds for the selected product and chooses the highest eligible version. Off means stable only. Disabling Beta revokes approval for a pending preview without changing the installed app.

Deploy the distribution Worker first and the website publisher second, **before** the first sync with Audio keys. Retain bootstrap data. The old publisher rejects the new keys. Confirm both old Studio URLs, then check the new feeds and the matching files on `https://download.bunla-studio.app/`. To roll back, promote the last verified site revision before restoring older Workers. Preserve immutable archive URLs. A missing Audio feed must never resolve to Studio.

Studio 3.2.3 is the first notarized stable Mac release. Users upgrading from locally signed copies replace the app manually once. Later automatic installation requires a notarized update from the same team. Keep the old unsigned channels accurate. The site verifies both the signed ZIP and its release manifest before changing the feed. Deploy updated distribution and website Workers in this order before the first signed promotion. See [Apple's notarization guide](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution).

Before tagging, run the full merge gate with the exact version. Exercise a newer preview, a later stable build, a same-version feed, unavailable metadata, a failed download and a damaged archive. After the site job, compare `version`, `channel`, `bytes` and `sha256` with the published archive. Recheck an older URL. Never replace the contents of an existing version.

After publishing, run `bash Tests/mac-update-cdn.sh 3.2.3 studio` and `bash Tests/mac-update-cdn.sh 3.2.3-dev.1 audio` with the expected live versions. Studio is the default when the product argument is omitted. This read-only check uses the Swift client in an isolated home, verifies the digest, size and macOS quarantine flag and never launches the downloaded app.

## Additional Mac Installer packages

An Installer is an optional download attached to the same GitHub release as the original Mac ZIP. It installs one arm64 application in /Applications, checks for macOS 14 or newer, asks the user to close that app and carries the notices in Installer. It adds no scripts, drivers or login items. Studio and Audio have distinct receipt identifiers. A receipt orders development, preview, beta, release candidate and stable builds for each version. Keep the original signed ZIP, its manifest, checksums, updater feed and tag unchanged.

1. Confirm approval for the product, version, Installer certificate, Apple submission and publication. Verify the tag, existing archive and its release checksums. Use a separate private working directory for each product.
2. Run `bash Tests/mac-installer.sh "$STUDIO_ZIP" "$AUDIO_ZIP"` and `bash Tests/notarize-mac.sh`. These checks neither install software nor use a signing identity. A package marked `-local.pkg` is disposable and must never be uploaded.
3. On the authorized Mac, use the existing trusted team's Developer ID Installer identity with its private key. Set `DEVELOPER_ID_INSTALLER_SHA1` to the public fingerprint and `NOTARY_PROFILE` to the name of the existing notarytool profile. Keep these values out of Git. Keep the accepted ZIP manifest and SHA256SUMS beside the release archive.
4. Run `python3 -IB scripts/mac-installer.py --release "$SIGNED_ZIP" "$NEW_INSTALLER_OUTPUT"`. The output must be new. The builder checks the original app, assembles a component and signs the distribution package with a timestamp. It verifies the payload, submits it for notarization, checks the exact submission digest, staples the package, validates Gatekeeper and rechecks every installed file before exporting the final package and SHA256SUMS.
5. A timeout after the submission ID is saved can be retried with `--release --resume` and the same paths. Preserve the private .pending directory. With a missing ID, check Apple's submission history before any new upload. Never distribute a pending, untrusted, rejected or unverified file.
6. Run `shasum -a 256 -c SHA256SUMS` in the separate Installer output. Repeat `pkgutil --check-signature`, `xcrun stapler validate` and `spctl --assess --type install` on the package. Inspect the payload in an isolated directory. Test installation and upgrade on a disposable Mac when authorized.
7. Upload only the new .pkg to the matching release with no replacement flag. Do not overwrite existing release checksums. Download the new asset and independently compare its hash and signature before sharing a link. Record the digest in the verification report. If a download fails, withhold its link and continue to offer the verified ZIP. Do not replace a published file in place.

The builder keeps staging private and normalizes the payload for a system install. The payload root, directories and executable must have mode 0755. All regular resources, including the app's stapled ticket and signature index, must have mode 0644. Inspect the receipt with `lsbom -p fm` because a successful signature check by the build owner cannot prove access by another account.

For an Installer-only correction to a published package, use `--revision 2` (or the next unused revision) with the same original signed ZIP and a new output directory. This adds a filename suffix and advances the receipt independently of the app. Use the same revision for a resume. Sign, notarize, verify and publish the new asset separately. Mark the earlier asset superseded. Preserve its URL and the ZIP update channel.

### Mac disk images

Use the approved release app without modifying its contents. For a new standalone companion build from verified main with the recipe in CONTRIBUTING.md. Sign each app with Developer ID Application, hardened runtime, timestamp and the corresponding entitlements in Products/Mac. Notarize, staple, verify Gatekeeper and repeat the companion launch checks. Set DEVELOPER_ID_SHA1 and NOTARY_PROFILE for the approved identity and keychain profile. Run `python3 scripts/mac-dmg.py APP DESTINATION.dmg "Bunla Product"` with distinct paths. Keep the submission receipt private. Check the read-only image, Applications link and signed payload before publishing.

Publish each companion under its own lowercase product-vVERSION tag, without changing Latest. Attach its DMG, SHA256SUMS and DMG-notarization.json with product, version, file, sha256, teamID and status. Match the schema checked by website/sync.py. For existing releases append only the approved disk image and pin its verified hash separately. Preserve immutable checksums and ZIP update feeds. Check public download hashes and rerun Website and downloads on main after publication.
