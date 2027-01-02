# Contributing to Bunla Studio

Use Bunla.xcodeproj and the Bunla or BunlaMobile scheme. Preserve earlier preference keys and application support paths. Run Tests/StrudelCheck.py against the Mac executable to cover both generations of cycle headers.

For Bunla Play, start with [the Play checks](Play/Validation.md). Keep the shared bank and its notices together. After changing Play assets run `python3 Play/package.py`, commit the refreshed service worker and check both language settings. Leave generated app bundles and Xcode projects outside Git.

When changing the shared pedalboard, run `node website/checks/board-engine.mjs` and the Play board test in [Play validation](Play/Validation.md). Regenerate both offline manifests with `python3 Play/package.py` and `python3 website/scripts/offline.py build`. Run `bash Tests/offline-kit.sh` to check the preset, browser screenshots and guides in the offline kit.

Run `bash Play/Apple/Tests/check.sh` from a Mac desktop session. Its sandboxed test app uses a dedicated test identifier and the Play entitlements. Check both the first load and recovery after a simulated WebKit termination.

For the [practice repertoire](docs/Repertoire.md), run `node --test Tests/score-repertoire.cjs` and rebuild both offline manifests. Run `node website/checks/study-resume.cjs` and `node website/checks/study-bridge.cjs` with a local Chromium browser. Verify that the two portable documents open a study without network access and that Back restores the previous score. Include the source edition for every new tune. Keep `docs/Repertoire.md` in `scripts/stage-docs.sh` so the offline handbook includes the edition register. Run `bash Tests/offline-kit.sh` to compare the staged register with the original.

For [Live Score](docs/Live-Score.md) changes, run the shared reader and PDF checks on the web entries and portable bundles. Run `node Tests/score-follow.cjs` for the mapping and pagination fixtures. The reader check includes `website/checks/score-follow.cjs` for touch, input lifetimes, looping and string annotations. The pinned PDF.js runtime is checked in. To reproduce it, use the npm tarball named in `website/scripts/build-score-pdf.py` and run `python3 website/scripts/build-score-pdf.py /path/to/pdfjs-dist-6.5.438.tgz --esbuild /path/to/esbuild` with esbuild 0.27.2. The script verifies the tarball before reading the selected entries. Rebuild both offline manifests after asset changes. Run `node website/scripts/guides.cjs --manuals-only` to refresh the two handbooks.

## Reproduce an issue

Tell us which platform, OS version and build you used. Include the smallest set of steps that reproduces the problem, what you expected and what happened. For audio issues, mention the sample rate, affected track and whether you hear the problem during playback, in the exported mix or both.

A short script or a few bars of MIDI often make a useful test case. Project files can embed recordings and samples. Remove private audio and local paths before sharing a project or log.

## Referencing another product

Describe the task in your own words. Give an issue a title that explains what a musician wants to do. When comparing workflows, name the product in the references and link to the publisher's documentation. Keep device names exactly as the driver reports them.

Use original code, wording, icons and artwork. Explain the design choices and tests in the change record. For any material you redistribute, document its source and permission in [the third-party notices](THIRD_PARTY_NOTICES.md). Avoid implying a partnership or endorsement.

## Before merging

Read [the test cases](docs/Verification.md). Run the focused suite while editing. Mark a pull request ready when its commits are complete. For routine changes use the private Mac mini **Merge gate** on the current merge revision as the full run and link the exact report. If you need local evidence or a release package, run `./scripts/merge-gate.sh "$(git merge-base HEAD origin/main)"` from a clean candidate. The gate already runs packaging, themes and both SDK checks. The commands below let you reproduce individual checks. Preserve a summary of failures, their fixes and any manual checks still pending. The editor suite is available separately with `./Tests/editor.sh`. The Strudel reference comparison is optional and runs outside the app build.

## Build and test

For Mac updater changes run `bash Tests/mac-updates.sh`, `bash Tests/audio-window.sh`, `bash Tests/editor.sh` and `bash Tests/notarize-mac.sh`. Run the Node and Python suites in `website` as well. The two Mac products have distinct bundle IDs and feeds. Keep signed-release tests separate from local fixtures. See [Mac update checks](docs/RELEASING.md#updating-the-mac-apps).

Use `./scripts/build-local.sh mac` for a locally signed Mac build. For packaging changes, run the [Mac bundle checks](docs/RELEASING.md#mac-bundle-integrity) on the extracted archive. Keep Developer ID material out of the checkout. Run the Audio window fixture with `--fusion` for simulated player and output checks. Never use a personal player for automated tests.

Use an Apple silicon Mac, a native arm64 terminal, full Xcode selected for command-line builds and Python 3. Run `bash Tests/native-mac.sh` to check your environment. Keep Swift warnings clean on both targets. Run `Tests/current-api.sh --with-ios` to check for deprecated APIs against the installed SDKs. Regenerate the checked-in Xcode project after changing `project.yml` and include `Config/MacInfo.plist` when staging a build. Open [Bunla.xcodeproj](Bunla.xcodeproj) and choose **Bunla** for macOS 14+ or **BunlaMobile** for iOS 17+. Both targets share [Sources](Sources) and [Art](Art).

Run the macOS checks from the repository root. If you change the family activities, update the printable page and run `bash Tests/offline-kit.sh` to compare both files against the staged kit.

When changing Studio artwork, follow the icon build steps in `website/README.md`. Regenerate the Web tiles, offline manifest, record sleeve and bilingual PDFs together. Keep the four product icons in the README relative to the checkout. The offline kit stages those exact paths, including `Tempo/Web/icon.png`. Run `bash Tests/offline-kit.sh` to compare the staged copies with their sources.

When a guide or verification report links to a new local image, include it in `scripts/stage-docs.sh` and check the staged copy with `bash Tests/offline-kit.sh`. An image can resolve on GitHub and still be missing from a download. Follow links from the README through the workspace and companion guides. Stage only the guides and their referenced images, including both picker sizes. Keep executable browser apps out of the documentation ZIP. The Audio guide uses `docs/images/FX-Rig.png` for the pedalboard. When refreshing that view, compare the native capture with the copy in the offline kit and keep the same filename in the guide and staging list.

For Mac audio changes, follow the links from [the combined workflow report](docs/Validation-Audio-Workflows.md) in a freshly staged kit. Keep the two supporting reports and five native captures in the allowlist. The offline test compares each staged copy with its source.

```sh
./scripts/verify.sh
```

The script builds the Release app, then exercises its CLI with 96 tracks, concurrent exports, malformed inputs and repeat renders. It also checks simulated audio and MIDI input, score exchange, notation and offline rendering. Build products, settings and exports live in a temporary directory that the script removes on exit.

To match the [Mac mini checks](docs/RELEASING.md), install the iOS Simulator platform in Xcode and use the following command.

```sh
./scripts/verify.sh --with-ios
```

This adds a Release build for a generic iOS Simulator. Both commands work without a signing identity, microphone or MIDI device. The generic simulator check compiles the app without launching it. To exercise an installed iPhone runtime, run `Tests/ios-smoke.sh /path/to/new/results` with XcodeGen or select the simulator option on a manual Actions run.

For a faster feedback cycle, run an individual check.

| Command | Coverage |
| --- | --- |
| `./Tests/check-modules.sh` | Synthetic input, MIDI, MusicXML and printable scores |
| `./Tests/render3.sh` | Offline mixing, sample playback, effects and WAV formats |
| `./Tests/studio3.sh` | Studio edits, undo, scripting and session recovery on a Mac desktop |
| `./Tests/recovery.sh` | Performance instruments, held notes, recovery, save errors and a stem export with a changing selection |
| `./Tests/ideas3.sh` | Proposal permissions over a private test socket, stale edits, audition, undo, recovery, loops, keyboard hit targets and graph geometry |
| `./Tests/idea-bench.sh --output /tmp/bandroom-auditions --iterations 5` | Optional Jade Steps rule-planning and four-way render benchmark with measured raw and matched WAVs |

When changing target settings or adding source files, update [project.yml](project.yml) as needed, run `xcodegen generate` and include the regenerated project in the same pull request. Ordinary builds use the checked-in project.

## Check presentation changes

For standalone Audio, run `bash Tests/audio-window.sh` in an unlocked Mac session, then `bash Tests/audio-companion.sh`. Check the toolbar seam in both appearances and reopen a pending take. Keep the test window in focus.

Run `python3 -I scripts/check-repository.py` from the checkout to validate links, scripts, samples and documentation. With qpdf installed it also checks PDF syntax. The Actions runner includes qpdf.

Optional hardware diagnostics use exact device names from `"$BR" studio --devices`. Run `./Tests/check-modules.sh --hardware` to enumerate ports. Add `--probe-midi "PORT NAME"` to open and disconnect a specific MIDI source with monitoring and recording disabled. Use `--probe-output "DEVICE NAME"` to check the output of a stopped engine. The output check has an eight-second timeout. Neither check can establish latency or confirm audible playback. Keep the default CI job independent of connected hardware.

Run `./Tests/studio3.sh --themes` on a Mac desktop to switch languages and cycle each desk through all nine palettes, including a compact layout. The test compares rendered pixels, restores the original palette and checks the score, cursor, selected track and undo history. To keep screenshots for inspection, set `DEST` to an empty temporary directory and add `--preview`. The automated checks use simulated inputs and do not cover physical device latency.

See [release builds and website delivery](docs/RELEASING.md) for downloadable artifacts and tag handling.

## Open a pull request

- Target `main`. Describe the user-visible change, link any related issue and list the checks you ran.
- Add a regression test for a bug fix. For UI changes, include a screenshot at the affected window or device size.
- Keep builds, local sessions and personal Xcode settings out of the patch.
- Contribute source under the [Apache License, Version 2.0](LICENSE). For new samples, artwork or third-party code, include the source, license and required credits alongside the files.

## Keep changes and documentation together

Read the [engineering review](docs/Engineering-Review.md) for the two session models, storage limits, test boundaries and release priorities. Compare a committed branch to its local merge base before opening a pull request. These scripts require only Python 3 and Git.

```sh
python3 -I scripts/check-docs.py --base "$(git merge-base HEAD origin/main)"
python3 -I scripts/check-docs.py --self-test
python3 -I scripts/check-bundle.py --self-test
bash Tests/offline-kit.sh
```

| Change | Include in the same comparison |
| --- | --- |
| App source or scripting behavior | Update [English](docs/Studio-Guide.md) and [Chinese](docs/Getting-Started.zh-CN.md) guides, [release notes](RELEASE_NOTES.md) and a regression check in Tests. |
| CLI, live control, scripting engine or agent launcher | Also update the [agent skill](bunla-studio/SKILL.md) and the affected [protocol reference](bunla-studio/references). Show one valid command and its failure behavior. |
| Build verification, packaging or CI | Update this file or the [release process](docs/RELEASING.md). |
| Documentation only | Review the links and translations. No app test is required by the path check. |

The check compares committed paths through HEAD. A removed test or guide never counts as an update. On GitHub it reads the event base locally. Manual runs on a feature branch check every change since its common ancestor with the default branch, so a guide and its code may land in different commits. A branch already included in the default branch still checks its last commit. With no event it uses the parent commit. A shallow history without a usable implicit base emits a warning. Passing an explicit base requires that commit to exist. The script never downloads history.

For an internal change where a rule is inapplicable, explain the reason in the pull request. A reviewer can reproduce a scoped exception with `--waive 'guides=Internal type rename with identical controls'`. Use one named rule per exception and record the result. An exception on a local run does not disable CI. Use `--help` for rule names. The script checks paths. Reviewers still verify the meaning, translation and test result.

After staging the documentation, examples, licenses and audio excerpts in a private folder outside the checkout, run `python3 -I scripts/check-bundle.py "$kit" --commit "$(git rev-parse HEAD)"` before zipping it. The check keeps local guide and image paths, converts source links to GitHub links at that commit and rejects missing local assets. It edits only the staged copy. See [release checks](docs/RELEASING.md) for the full packaging run.

## Extending lessons and arrangement tools

Keep lesson IDs stable. Add both languages, a musical goal, a hint, the listening cue and the route back to Studio in `LessonCatalog3`. Wire the actual control to the scratch desk in `LessonExercise3`. Add a failing example, a valid action and a fresh retry in `Tests/LearningCheck.swift`. Run `DEST="$work/learn" bash Tests/ideas3.sh --lessons` and inspect the images. Never require a real project or a live device to run a test.

An arrangement recipe is data. The host bounds note selection and turns the result into a proposal. When changing the format, update the [protocol](bunla-studio/references/production.md), capability tests and the bundled example. Both targets must include the same resource. Run XcodeGen after adding files. Packaging copies the example from Art to Examples in the kit and exercises it with the extracted launcher. The [architecture review](docs/Architecture-Review-2026-12-19.md) records the boundaries and open work.

Read [Studio 3.2 command ownership](docs/Architecture-3.2.md) before adding tools. Include a refusal case, an inverse operation and a scoped redo test. A tool that only navigates needs a check that the score and history stay unchanged. Keep the project marketing version in major.minor form for CI.

Edit the [website source](https://github.com/budlion/bunla-studio/tree/main/website) alongside the app. Test both languages and review screenshots before merging. Version tags run verification only. Run `bash Tests/notarize-mac.sh` for offline fixtures. The [release operator](docs/RELEASING.md#publish-a-version) signs, notarizes and checks each public Mac ZIP on a trusted Mac. Keep credentials outside CI. A published release triggers website verification and sync.

## Web Studio

After editing a Canon source or its import logic, run `node scripts/canon-library.mjs` from website/ and commit the generated scores. Rebuild the Web Studio manifest after any browser runtime change. Run the web checks in website/README.md. Commit the sources and manifest. Leave generated downloads in website/out/. After changing mixer or project exchange, run `node Tests/web-mixer-native.mjs` from the repository root with `BUNLA_BIN` set to the built macOS executable. The fixture renders an isolated copy of Parallel Canon and checks the project returned by the native engine.

### Mac Installer regression checks

Run `bash Tests/mac-installer.sh "$STUDIO_ZIP" "$AUDIO_ZIP"` on Apple silicon using the Mac archives and their adjacent SHA256SUMS files. CI exercises both layouts in disposable directories and checks payload contents, refusal of changed inputs and recovery from a simulated notarization timeout. It uploads no Installer. Keep signing and public distribution separate from CI as described in the [release guide](docs/RELEASING.md#additional-mac-installer-packages).

## Pull request checks

GitHub runs [repository checks](.github/workflows/ci.yml) and the [website suite](.github/workflows/site.yml) on hosted Linux. A private Apple silicon runner tests the proposed merge into the current main branch in parallel. The owner’s ready, same-repository pull requests enter the queue automatically. Forks and outside submissions require maintainer review and an owner-controlled branch. Drafts do not receive a passing status. If the Mac is offline, Apple checks wait for it to reconnect. Linux checks continue.

The maintainer can repeat the gate with `bash scripts/merge-gate.sh BASE_COMMIT`. Packaging in CI creates unsigned test artifacts only. Distribution, notarization and TestFlight require separate approval.

## Bunla Tempo

Use [the Tempo checks](https://github.com/budlion/bunla-studio/blob/main/docs/Tempo-1.0.md) for standalone metronome work. Keep the Web clock and Apple render path aligned and exercise the offline journal before changing its schema. Follow [the release guide](docs/RELEASING.md#bunla-tempo) for authorized distribution.

### Mac editions of the six Web tools

Install the pinned website dependencies with `npm ci --prefix website`. From the repository root, set `export NODE_PATH="$PWD/website/node_modules"` and run `bash Products/Mac/build.sh /tmp/BunlaLocalApps` with a fresh destination on an Apple silicon Mac. Run `bash Products/Mac/check.sh /tmp/BunlaLocalApps` in a desktop session to exercise the bundled pages. These builds are for local testing. Only Sketch and Remote can request microphone input.

For Studio offline builds keep the compact copies in `Tempo/Offline` in sync with the original artwork. Encode the matching faces and badges with `cwebp -q 90 -m 5 -metadata none`, then run `python3 scripts/offline.py build` and `python3 scripts/offline.py check` in website.
