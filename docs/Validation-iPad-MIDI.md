# iPad MIDI keyboard reconnection

**Candidate** — `28ebec9` on `fix/ipad-midi-discovery`, based on `a430ef3`. Bunla Studio 3.2.0, local device build 33. No public release.

## User observation

A KeyLab Essential 49 mk3 played in GarageBand on an iPad Pro M4. In Bunla the input list was initially empty. The user subsequently connected manually but lost the selection after leaving Stage. The old Stage view owned its own temporary selection, scanned on opening the MIDI panel and shut down when removed. A simulated late USB source also reproduced a separate empty-list failure without a second notification. The original hardware enumeration failure was not captured.

## Behavior under test

On iPad and iPhone, Stage scans on entry and foregrounding. The first eligible hardware input wins on first use. MIDI control, display and thru ports are excluded from automatic selection. The working port identity and channel are stored on the device after a successful connection. Restoration prefers the CoreMIDI unique ID and accepts an unambiguous name within the same type of input if the ID changed. A missing keyboard is never replaced by a different model. Identical devices with changing IDs can require a manual selection.

Closing Stage and backgrounding release held notes and the input connection. Pressing **Disconnect** explicitly suspends automatic connections until a successful manual connection. The Mac and the dedicated MIDI recording panel retain manual input selection.

## Checks

- Before the fix the delayed enumeration fixture failed in `Tests/Devices3Test.swift`. After the fix `bash Tests/check-modules.sh` passed. Coverage includes late enumeration with another device present, retry cancellation, errors, channel persistence, control ports, virtual sources, identity changes, renaming, ambiguous names, unplug, held notes and stale callbacks.
- The persistence tests reopen an isolated defaults suite. MIDI inputs and timing events in these tests are synthetic.
- Both 36-page user guides passed the manual checks. The updated text on page 17 was visually inspected in each language. The offline kit, guide links and repository checks passed.
- An Apple silicon macOS type check of all Swift sources with warnings treated as errors passed. Code review identified two additional cases before installation. An automatic reconnect must keep its saved channel in sync with the picker. A display-name change with the same ID must leave the connection intact. Both changes are in the tested build.
- Xcode compiled the Release device target with the existing development profile. The bundle passed strict signature verification and the profile covered the test iPad. Wireless installation on the paired iPad Pro 13-inch (M4) reported version 3.2.0, build 33. Launch succeeded and the same app process was running on a later check.

## Player feedback and repeatable device check

After the update the player reported no remaining issues and approved a patch release. The host independently confirmed installation and launch. This feedback covers the reported use case. Individual reconnect paths below remain a manual checklist. The host did not find a stored MIDI preference during the initial check.

1. With the KeyLab connected, open **Play instruments** and choose piano. Play a chord. Check the active input in **MIDI**. Expect the music port and all channels on first use.
2. Return to the production desk, then open Stage again. Play without touching **MIDI**. Repeat after switching apps and after a cold launch.
3. Disconnect, select the keyboard and a known transmitting channel, then connect. Play again after leaving Stage and returning. The channel and input should match.
4. Hold a note, unplug, then reattach. Confirm silence on removal and a single voice on the next press. Tap **Disconnect**, leave Stage and return. Confirm silence until manually connecting again.

Scope excludes the full merge gate, production publishing and physical latency measurements.
