# Night Crossing · Website verification

Baseline 1e984329f97d56e16316a4055c2f06afc68a121f. Website source d16fc70ad78a16c33c7f21774adde513d6b037fe. The pull request on #70 tracks the final candidate and required checks. The release scope is website content only.

The revised home page follows a single fictional song. The artist can enter any of the nine product pages under the same /products/ path. Solid arrows show suggested next steps. The dotted lines connect Audio and Remote to Studio during recording. The map does not transfer or upload a project. Studio, Audio and Play have working web destinations. The other six introductions are labelled as previews.

## Checks on macOS

- Python sync tests and Node website and score suites passed. The verified site build uses the existing release catalogue. Both legacy pages share their rendered HTML with the canonical paths. Studio and Play retain their direct workspace links.
- Chrome 159 tested both languages, real DOM clicks and keyboard navigation, simulated touch, exclusive media playback, retry, downloads, first screen links, language preferences and Live Score. The diagram test checks the nine images, eight connectors and collisions at 320, 768 and 1440 CSS pixels.
- Fixed a mobile Audio illustration overflow and a video poster resolving under the product path. Repeated layout and media checks. Separated the two incoming arrows, adjusted the Review branch and removed a line crossing on small screens.
- No physical phone or tablet session. These screenshots show simulated viewports. Native packaging, TestFlight, signing, installed apps, update feeds and the Worker are outside this change. A content rollback can revert the scoped pull request and use the regular site workflow.

[Desktop map, 1440 × 900](night-crossing/Map.png) · [Mobile map, 390 × 990](night-crossing/Mobile-Map.png) · [Remote, 390 × 844](night-crossing/Remote.png)
