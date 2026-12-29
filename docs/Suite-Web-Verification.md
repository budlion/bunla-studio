# Independent web tools

The release order and session boundaries are recorded in [the suite decision](https://github.com/budlion/bunla-studio/issues/70#issuecomment-8195594190). The website candidate builds on the nine product pages and the existing standalone tools. Public app paths use the website origin. No additional store identities are involved.

From the repository root, build the offline pages with `python3 -B Products/build.py "$out"` into an empty temporary directory. From website, run the Python and Node suites, sync the site, then run `DESIGN_ONLY=1 node checks/site.cjs` and `node checks/site.cjs`. The tests exercise the individual launch links, language, CSP, keyboard and touch. Sketch uses a generated WAV and Remote denies microphone permission. The first Reel end-frame check missed the highlighted key during concurrent tests. A separate run passed the original decoded-frame and audio checks. Physical recording and real peer networks were not tested.

The hosted scripts must match the single-file applications. Preserve the download integrity checks and require the protected branch gate before publishing. Follow the Worker policy checks in [release instructions](RELEASING.md).
