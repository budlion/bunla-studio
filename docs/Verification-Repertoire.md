# Repertoire v2 verification

This branch is based on the tree merged in #65. The two readers use one catalog. The [edition index](Repertoire.md) lists the 200 titles and both difficulty levels. The proposed changes do not add a service, change application versions or modify Audio.

## Offline batches

Run the following from the repository root after bootstrapping the website dependencies. Point CHROME_BIN at a local Chromium installation when the Playwright browser is unavailable.

```sh
python3 website/scripts/offline.py check
python3 Play/package.py --check-worker
python3 Play/package.py
export PLAY_HTML="$PWD/Play/Bundle/index.html"
export STUDIO_HTML="$(mktemp -d)/Studio.html"
python3 website/scripts/offline-portable.py "$STUDIO_HTML"
node --test Tests/score-repertoire.cjs Tests/score-follow.cjs website/checks/score.mjs
node website/checks/repertoire-batches.cjs
node website/checks/live-score.cjs
node website/checks/score-pdf.cjs
```

Both portable files ran offline in a muted browser. For every work, the test opened the picker, selected the instrument and grade, checked every highlighted pitch, sent press and release events, reached the end and returned to the empty reader. Each cell below counts expected note attacks for 40 different studies. The same 200 studies appear once on each surface in each product.

| Product and surface | Level 1 | Level 2 | Level 3 | Level 4 | Level 5 | Total |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Play piano | 1,274 | 1,530 | 1,873 | 1,931 | 2,761 | 9,369 |
| Play guitar | 1,321 | 1,692 | 1,670 | 2,040 | 2,646 | 9,369 |
| Studio piano | 1,274 | 1,530 | 1,873 | 1,931 | 2,761 | 9,369 |
| Studio guitar | 1,321 | 1,692 | 1,670 | 2,040 | 2,646 | 9,369 |

## Interaction and packaging

The web entries and portable builds exercised bilingual search, filters, keyboard cancellation, switching works, and returning to the original title and position. A paired two-page PDF test restored comparison mode, page two and its cursor. The resize test waits for the actual canvas dimensions before checking control hit targets. It covers 320, 390, 560, 740, 834 and 1194 pixel widths.

[Play picker, 820 × 730](images/Repertoire-Play.png) · [Studio picker, 390 × 740](images/Repertoire-Studio.png) · [Practice, 1024 × 700](images/Repertoire-Practice.png)

Local checks cover offline asset manifests, website staging, both 37-page PDFs, unsigned arm64 Mac and iOS Simulator builds, and the Play sandbox host. Claude Code contributed the picker, Antigravity contributed contract tests, and Codex integrated, reviewed and exercised the result. Review found two stale Play asset allowlists, an early return from a study on failed import and a missing chord-progress snapshot. All three were corrected.

The automated checks prove internal consistency and navigation. They cannot certify each transcription against its historical print, grade the difficulty for individual players or verify live hardware. Before release, sample the pickup in Für Elise, the end of the Mozart theme and the melody-only reductions with a musician. Physical iPad touch, MIDI hardware, signing, publication and external testing are separate from these local checks.

## Start bar field on Apple platforms

The integrated build at `9ea25f2` stopped at the strict SDK check for the start bar's retired field style. The field now uses the same compatibility wrapper and native text focus marker as the other Studio tools. The focused `bash Tests/current-api.sh --with-ios` rerun passed with soft deprecations enabled for macOS 27.2 and the iOS Simulator 27.2 SDK. This is compiler evidence only.
