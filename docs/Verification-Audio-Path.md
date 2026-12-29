# Per-app audio path on Mac

Tested code `997feb79aa600812fae02589696986de69a8f99e`, based on `1e98432`. This change stands alone from the practice catalog.

## Decision

An app can remember a preferred device even after the actual connection has failed. A player’s output menu in Audio and Studio opens the same read-only sheet. The connection owns its stereo pair and negotiated tap rate. A live route must match a unique device UID, object, rate and channel pair in the latest device list. An incomplete match is shown as unverified. The panel never reroutes a player to diagnose it.

A dedicated settings page would separate the explanation from the affected strip. Reopening the device to test sound could interrupt playback. The panel instead observes the existing meter and profile. It distinguishes application mute, master mute, solo exclusion and recent quiet. A software peak does not establish that hardware produced sound. No new permissions, saved fields, background capture or DSP changes. Removing the sheet and metadata readers restores the previous UI.

## Verification

- On Apple silicon, `bash Tests/editor.sh` passed 1,539 checks including synthetic clock and sample-rate combinations, replacement devices, invalid pairs, mute, solo, quiet and parallel graph labels. Inspecting an idle rack preserved its settings and focus and created no connection.
- Inspected the [456 × 362 offscreen Mac render](images/Audio-App-Path.png) with fixture names. The selected output is distinct from the idle state. The effects summary and master limiter remained visible.
- `bash Tests/audio-companion.sh` passed on a disposable binary fixture. The offline documentation bundle, both updated PDF pages and repository checks passed.
- Outstanding checks include real output changes during playback, a physical interface and direct use of the menu with VoiceOver. No hardware was routed, muted or changed. No signed build was installed.
