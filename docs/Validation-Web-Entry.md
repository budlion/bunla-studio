# Starting Web Studio with a saved draft

21 December 2026 · Baseline `973fe45` · Launcher logic `f55c831` · macOS arm64, Chrome 159, Node 26. The pull request records the final tested revision. This change affects the public entry and the two user guides. The editor, its offline files and the native apps retain their existing versions.

## Decision

An installed editor already checks for updates. Its launcher used to wait for another check, for as long as 30 seconds on a Canon link. A temporary network failure could send the player to another origin, where their local score would appear missing. The launch page also inherited a two-column action row from the editor.

Look for the editor's scope-specific session cache. A current installation opens on its own origin immediately. An installation from before the update menu gets a single migration attempt. Allow up to 2.8 seconds before requesting the current editor, including when update or Canon parameters are present. The visible link can take that path at once. Download and browser navigation time are separate. A failed or slow check keeps the player on the same origin. Only a missing route or an incompatible policy on a first visit selects the mirror. Keep the original draft and active tabs. If a slow migration opens the older edition, reopen the entry once online. No site data needs to be cleared.

## Reproduction and evidence

Run from `website/` after `python3 sync.py --fixture`. Use a test profile with synthetic scores.

| Case | Exercise | Result |
| --- | --- | --- |
| ENTRY-01 | `node checks/launch.cjs` with the registration lookup returning a current editor and the network probe stalled | Same origin, no probe or redundant launcher update. English and Chinese project and duet links pass. |
| ENTRY-02 | Stall a legacy update on a normal visit, a requested update and a direct score link | Each starts local navigation within the four-second assertion. Explicit unsupported hosting still opens the mirror. |
| ENTRY-03 | Force a slow response at 320 and 2100 CSS pixels | The previous link was 79.75 and 522.75 pixels left of center. Both offsets are now zero. The button remains keyboard accessible. |
| ENTRY-04 | Keep the previous 41-file edition open with a 208-note, 89 BPM score. Install the 43-file edition and reopen offline | The first prototype could stall while posting to an installing worker. Retrying only after a worker waits gave eight consecutive passes. Both tabs retained the score, gain and pan. |
| ENTRY-05 | `node checks/offline.cjs --html out/downloads/Bunla-Studio-Web.html` | Interrupted updates, missing assets, two tabs, recording, save refusal and both portable editions passed. |

To roll back the entry, restore the two launcher files as a pair. Leave the project storage, verified audio files and other tabs intact.
