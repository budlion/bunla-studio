# Night Crossing · Website verification

## Refining the routes

This pass keeps the navigation and scope of #84. Baseline `2663771bfcd4cdeac77fc7f6ea7fd2bc2257a7fc`. Tested implementation `171198ea69ef5252691e8e652aec3a7f956abf30`.

### Visual decision

Claude Code and Antigravity proposed rounded corners and open arrows. Comparing the elbow prototype with the curves at actual size showed that short runs left little room for arrowheads. Codex chose tapered curves inspired by the five lines of a staff. Straight runs and short hops use one stroke. A hollow start and a luminous end indicate direction. Dotted links still distinguish monitoring and control. A single light follows each selected route, with timing based on path length. Reduced motion keeps the static selection.

### Browser verification

- macOS and Chromium 159 with the fixture build. Both design and site checks passed, alongside 52 Node and 23 Python tests. The previous offline restart results below cover the unchanged tools.
- **Geometry** — In both languages, sampled all nine routes and their outer strokes at intervals of at most two CSS pixels. No intersection with the ten icons, names or captions at widths of 320, 390, 700, 701, 768 and 1440. Checked endpoint alignment within half a pixel and a minimum route length of 16 pixels.
- **Corrective runs** — The first resize check caught a misplaced Studio to Review path at 701 pixels. Only the artwork now scales on hover. A later keyboard check caught an unrelated highlight during scrolling. The regression check now focuses Tempo, simulates a stationary pointer entering Review and verifies the two Tempo paths. Moving the mouse over Review then highlights its single path.
- Mobile and tablet results use browser viewports. Device Safari, the protected merge gate and production deployment remain outside this draft. Codex owns follow-up.

[Desktop view, 1440 × 940](night-crossing/Signal-Desktop.png) · [Rehearsal view, 390 × 844](night-crossing/Signal-Mobile.png)

## Ten products on one map

This iteration follows #70 and #77 on the artwork in #83. Baseline `136c414fc96e4ff7744dab5fc81e57b29a2d3482`. Tested implementation `26696bfa64e1d2e013d031bed84a78b94da45da1`. The evidence commit only adds this report and screenshots.

- **Navigation**. The home page shows each product icon once in the map. The earlier #products bookmark reaches the same links as #journey. All ten product introductions stay accessible in every route. Writing, recording, rehearsal and sharing each have a short bilingual cue. Studio, Audio, Play and Tempo have illustrated trial links after the three journal entries.
- **Motion**. Selecting a route highlights its edges once. Recording uses shorter glints on dashed control lines. Hover and keyboard focus light adjacent paths. Switching routes clears the previous animation. Reduced motion leaves the static highlights in place. None of these actions start playback or transfer files.
- **Icons**. Compared all ten tiles with local Mac development artwork. The four core site tiles use the current Mac artwork without the Finder margin. Six companion tools use the approved WebP artwork for the page header and browser tab. Their offline HTML embeds the same image. The two Studio offline tools also include their assets inside the worker scope.

### Verification on macOS

Chromium 159 rendered the site assembled by `python3 sync.py --fixture`. All 52 Node tests and 23 Python tests passed. The Play and Studio offline manifests matched their packaged bytes.

- Both site checks passed, with and without `DESIGN_ONLY=1`. They exercise both languages, ten distinct destinations, keyboard focus, rapid selection changes, reduced motion, product identities, trial links, playback, search and the fixture download links. A browser process stopped responding during one concurrent run. The final sequential runs completed successfully.
- At 320, 390, 768 and 1440 CSS pixels, checked the paths against the icon and text bounds. Rerouted the two mobile inputs from the inner edges of Sketch and Play to leave room for labels. Checked the six self-contained tools offline at widths of 390, 768 and 1280. Corrected a narrow-screen height override that stretched square icons.
- `node checks/offline.cjs` passed, including cold start, repair, two tabs, saved edits, project export, ZIP verification and offline restart. No native app builds, physical device tests, release uploads or production deployment were part of this change.

[Desktop map, 1440 × 940](night-crossing/Guide-Desktop.png) · [Rehearsal, 390 × 844](night-crossing/Guide-Rehearsal.png)

## Previous nine-product site


Baseline 1e984329f97d56e16316a4055c2f06afc68a121f. Website source d16fc70ad78a16c33c7f21774adde513d6b037fe. The pull request on #70 tracks the final candidate and required checks. The release scope is website content only.

The revised home page follows a single fictional song. The artist can enter any of the nine product pages under the same /products/ path. Solid arrows show suggested next steps. The dotted lines connect Audio and Remote to Studio during recording. The map does not transfer or upload a project. Studio, Audio and Play have working web destinations. The other six introductions are labelled as previews.

## Checks on macOS

- Python sync tests and Node website and score suites passed. The verified site build uses the existing release catalogue. Both legacy pages share their rendered HTML with the canonical paths. Studio and Play retain their direct workspace links.
- Chrome 159 tested both languages, real DOM clicks and keyboard navigation, simulated touch, exclusive media playback, retry, downloads, first screen links, language preferences and Live Score. The diagram test checks the nine images, eight connectors and collisions at 320, 768 and 1440 CSS pixels.
- Fixed a mobile Audio illustration overflow and a video poster resolving under the product path. Repeated layout and media checks. Separated the two incoming arrows, adjusted the Review branch and removed a line crossing on small screens.
- No physical phone or tablet session. These screenshots show simulated viewports. Native packaging, TestFlight, signing, installed apps, update feeds and the Worker are outside this change. A content rollback can revert the scoped pull request and use the regular site workflow.

[Desktop map, 1440 × 900](night-crossing/Map.png) · [Mobile map, 390 × 990](night-crossing/Mobile-Map.png) · [Remote, 390 × 844](night-crossing/Remote.png)
