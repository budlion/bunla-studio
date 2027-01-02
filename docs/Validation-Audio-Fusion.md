# Audio player controls and app outputs

## Scope

Standalone macOS Audio, local development build `3.4.2-dev.3`. Baseline `3f23e64531a502fb1d72b36372ff015f53fefc59`. Release configuration built from `b57e6e7ed3ad50aba601ce971644b28de98fad52`. Final editor run at `29d0f53fca76fe779d6bf50fb401ecd588eb3f60` changed only the output test since packaging. Apple silicon, macOS 27.4, Xcode 27.2.

## Try it

1. In Overview with four unassigned apps and no sends, look for one main output and four dim assignments. Add another device, pin one player, and verify the other apps stay on main. Connect a recording send in Routing and check that its bus appears.
2. In Mixer, Routing, Overview and the floating workspace, distinguish the transport from mute, FX and the route action. The first transport action for a running Spotify or Music instance can ask for permission. Denial must leave audio controls available.
3. With two pairs on one device, leave an extra send in place. A connected output cannot be deleted. After restoring the player, removing its primary pin must leave the other send and level intact.

## Evidence

- `bash Tests/editor.sh` passed 1,725 checks. The added two-pair scenario initially expected a primary ID alone before and after removal. Both assertions now check the full ordered list, the lock and unrelated assignments. A fresh run passed. The player tests use simulated processes, permission responses and event dispatch, including denial, timeout and stale targets.
- The native Audio window host passed 176 general checks, 35 channel and panel checks and 18 player and destination checks. It ran directly in an isolated home. The fixture waits for the synthetic pointer release and inspector presentation. Reviewed the 1220 pt and 720 pt native captures, the toolbar seam, pending takes and the floating FX editor with the main window closed.
- The companion packaging and offline notarization fixtures passed, including prior versions. Checked both regenerated guides and their rendered pages 19–20. The standalone arm64 archive passed signature, notarization, stapling, Gatekeeper and checksum checks. The only additional entitlement is automation for player controls.
- Local update verified. The prior build quit normally. The installed app matched the notarized archive and reopened from its original path. The previous notarized build was retained separately for recovery.

## Limits

Window checks used simulated players and devices. No commands were sent to a real player. Interactive consent, physical sound and live device changes remain untested. No public distribution or TestFlight change.
