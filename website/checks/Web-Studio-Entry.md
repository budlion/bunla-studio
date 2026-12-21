# Web Studio homepage checks

On the homepage at `1e38b58`, the editor appeared beside the listening room label. The header and second section offered no path to it. The revised header opens the editor at desktop and phone widths. The first two actions are the Mac download and Web Studio. The next section offers a short listening exercise with the keyboard illustration. Each route follows the reader’s language.

## Local verification

December 21, 2026 · Apple silicon · Chromium 159.0.8154.110 · source tree `e4f0213` before this report. Build with `python3 sync.py --fixture` from the website directory. Use a fresh browser profile.

| Check | Result |
| --- | --- |
| `DESIGN_ONLY=1 node checks/site.cjs` | Passed all 28 language and width combinations from 320 to 1440 pixels, including action order, header clearances, keyboard focus and reduced motion. Desktop and phone images were inspected. |
| `node checks/site.cjs` | Passed language changes for all three links, mobile navigation to four-beat practice, playback, duets, downloads and gallery checks. |
| `node checks/launch.cjs` | Passed a tap on the Chinese keyboard badge and Enter on the English invitation. Both a same-origin editor and a mirror opened the Canon and accepted a duet copy with undo. |
| `node checks/studio.cjs` | Passed the second main action in both languages, editor checks, seven viewport sizes and offline reload with identical WAV output. |
| Website worker and publisher tests | Five Node tests and three Python tests passed. |

The exercise uses the expanded instrument bank. The combined browser check opened the Canon in both languages, selected bar five on the guzheng track, switched to erhu and restored the guzheng with Undo. The first simulated-host check waited for offline readiness despite intentionally blocking service workers. The corrected check waits for the WebAssembly engine. The separate offline test uses a running service worker.

These checks used local fixtures and touch emulation. Verify the public route after deployment. Physical phones and tablets still need a device pass.
