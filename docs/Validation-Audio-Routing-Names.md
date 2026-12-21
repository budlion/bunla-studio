# Mac audio routing terminology

Tested on 21 December 2026 with the changes in `5e99562`, based on `47330c9`. The test checkout used the same source, guides, images and site files as the commit. The Mac ran macOS 27.3 on Apple silicon with Swift 6.4.2. No project data, routing identifiers or signal processing changed.

## Reproduction

In Studio 3.2 Preview 2, open Record → Audio in English, then repeat in Chinese. The entry said **Loopback** or **回环蓝图**, while the window already said **Audio routing** or **音频路由**. The feature index also skipped the Audio step. This could make an internal mixer look like an external device.

## Results

- **Native editor.** `Tests/editor.sh` finished with 662 passing checks across the suite. The new checks switch language in-process and render the embedded workspace with simulated state at its 764 × 600 minimum. Inspected both images below. The title, canvas tab, Quick mix tab, presets and Done button fit. The first sandboxed run could not start the Swift macro plug-in. The rerun used the same test script and an isolated test home with Xcode plug-in access.
- **Website.** `node website/checks/site.cjs` passed in Chromium 159 using the existing local preview build with the new routing section, guides and notices. The bilingual lookup found Audio routing, Routing canvas, 音频路由, 路由画布 and both earlier entry labels. The test also covered eight viewport widths in both languages. No site was deployed.
- **Guides.** The repository print script produced 36 pages per language. The page fit checks passed. Reviewed page 19 in [English](pdf/Bunla-Studio-Guide-en.pdf) and [Chinese](pdf/Bunla-Studio-Guide-zh-CN.pdf) against the native layouts. Both include the Preview 1 and 2 instructions. Local browser checks used an isolated headless profile after the sandbox blocked browser startup.
- **Repository.** The documentation coverage check, repository checks including qpdf, and Git whitespace check passed.

## Checks after upstream changes

Tested the combined branch at `2fbc0e1` against `6b10d39`. The editor suite passed 663 checks after the additional upstream test. The bilingual workspace images were identical to the first run. The site suite passed after rebuilding the local site with the updated Stage and mixer chapters and a Preview 1 download fixture. No live installation package was tested.

Both regenerated PDFs contain 36 pages. Compared with the new main branch, only the English text on page 19 and Chinese text on pages 17, 19 and 20 changed. Both routing pages matched the reviewed renders pixel for pixel.

## Screenshots

![English audio routing workspace at minimum size](images/EditorRouting-en.png)

![Chinese audio routing workspace at minimum size](images/EditorRouting-zh.png)

## Scope and remaining checks

These renders use a fixture. They do not establish physical capture, USB routing, virtual microphone support or legal clearance. Before integration, run the full merge gate and walk through [ROUTE-01](Verification.md) from the recording panel with a real interface. Track device acceptance in [#6](https://github.com/budlion/bunla-studio/issues/6) and the product review in [#20](https://github.com/budlion/bunla-studio/issues/20).
