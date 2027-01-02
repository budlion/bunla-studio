# Freeform effects on Mac

Approved design v1 · [Application playback](https://github.com/budlion/bunla-studio/issues/23) · [Send inserts](https://github.com/budlion/bunla-studio/issues/51)

## Decision

The existing two-slot racks are still the quick editors. Use Graph for repeated processors, explicit wiring and parallel mixing. The chosen app or source-to-bus send owns a single graph. Both Mac hosts use the same controls, history boundaries and offline-safe engine. No extra permission, capture path, system extension or third-party host is involved.

One input can feed many nodes. An ordinary node has one inlet and a Blend has two. A Blend at 35% returns 65% of A and 35% of B. Equal signals at its inputs retain their level. Effects with gain can still overload the destination. Nested blends can return additional branches. No automatic phase or onset correction is applied. None of the processors has hidden lookahead and intentional echo times remain audible.

The editable value has a maximum of 16 typed nodes with distinct stable IDs, bounded controls, bypass and canvas positions. An incomplete draft is local to the editor. Only valid, fully reachable graphs may become live. A compiler assigns one sample slot to each node in dependency order. A slot is evaluated once per stereo frame, regardless of fan-out. Scratch storage and effect state are per graph, prepared on the control side. A delay line is allocated only for a time effect and scales with rate. Reset invalidates history without clearing a whole buffer in the render callback.

The send uses aligned 48 kHz frames before the cable fader. Each side owns its own state. Linked channels share only the downstream stereo insert, never across buses. The app runs at its playback rate before balance, gain and the safety ceiling. Existing send and playback EQ and compression differ, so each graph retains its host's transfer functions. Recording blocks structural activation, including history. The editor can hold a separate draft during that interval. Other controls use the existing owning transactions. An invalid graph, stale owner or failed save must leave the last accepted graph available. Keep the original legacy files before migration and use a separate copy for older applications. Returning to an older binary cannot provide graph editing.

## Channel boards on Mac

Keep a stereo board per app or source-to-bus send. Add optional L and R boards ahead of it. An isolated side supplies its sample to the existing processor and reads only that side’s output. Two identical graphs have separate histories. A stereo board can couple channels intentionally. Splitting the entire signal into two unrelated racks would break a linked detector. Duplicating a stereo board on each cable would run it twice.

The control queue prepares changed playback boards. During a transition each unchanged board runs only once per frame. A silent route drops audio after the gain ramp and clears histories before becoming audible. A muted send clears its side and common tail, preserving the opposite side unless the timeline itself jumps. The send memory limit accounts for all three boards. Invalid plans and stale edits keep the last working graph.

Only banks or profiles with side inserts require schema 3. Before upgrading an existing file, preserve the first copy with its -v1 or -v2 suffix. To go back, quit Audio, save a copy of the new file, then restore the compatible backup. Removing the last side and saving also returns to the earliest compatible format. Individual exported pedalboard files still contain one graph.

The menu bar opens a floating workspace using the same session as the main window. Only one visible workspace scans for players. The active host owns the sheet and closing one host keeps the other running. A second audio session would compete for the same taps and risk losing pending recordings.

## Controls you can recognize from across the board

The player should be able to find a pedal by silhouette and reach its most important control before reading the inspector. The case, ornament, indicator and active controls are drawn separately. All knobs, faders, footswitches and the amp rocker read and update the same node as the inspector. Only the case moves the node. Drag vertically and hold Shift for fine control. A board can be zoomed and panned without changing the signal.

![Auto wah, fuzz, overdrive and combo amp in the native editor](images/FX-Rig.png)

The [Cry Baby](https://www.jimdunlop.com/cry-baby-standard-wah/) and [Fuzz Face Mini](https://www.jimdunlop.com/germanium-fuzz-face-mini-distortion/) informed the long rubber tread and circular enclosure. The auto wah has a rate control. Its tread switches bypass. The amp has a handle, a woven grille and a brass control panel. Its gain, cabinet filtering and master level shape the signal. This is an original simplified processor with no impulse response files or model of a specific amplifier.

![Noise gate, compression, three-band EQ and distortion](images/FX-Dynamics.png)

Compare the sliding controls on the [GE-7](https://www.boss.info/us/products/ge-7/) and the pedal switch on the [DS-1](https://www.boss.info/ca/products/ds-1/). The Bunla EQ uses three working faders. The wide compressor fits all four controls on one row. Its copper finish helps distinguish it from the orange distortion pedal when the board is zoomed out.

![Tremolo, flanger, delay and reverb](images/FX-Space.png)

The [El Capistan](https://www.strymon.net/product/elcapistan/) and [Dispatch Master](https://www.earthquakerdevices.com/dispatch-master) were references for spacing controls on time effects. Delay gives the largest dial to time. Reverb places decay at the top center. Marks around the switches distinguish the modulation effects.

![Parallel modulation with a Blend return](images/FX-Parallel.png)

Two generated hardware study sheets guided the design review with Antigravity and Claude Code. Codex chose the final layouts and tested native controls. All four views above are native editor captures. The application bundles no reference photographs, generated mockups or manufacturer graphics. See [one performance mode](Play-Performance-Design.md) for the separate proposal for Play and Studio instruments.

## Review and verification

Codex owns integration. Claude Code proposed immutable compiled plans and deferred retirement. Antigravity proposed preallocated kernel slots and atomic controls. Independent per-field writes cannot safely publish a topology. Replacing a latency-compensated graph can shift time alignment and lose tails. The chosen approach publishes whole topologies through the hosts and uses their respective playback transition and send serialization. A rebuild can fade out a previous time effect's tail. Revisit compensation before admitting processors with hidden latency.

Test old and new persistence, failed edits with redo, recording guards, repeat instances, stereo isolation, branch identity, impulse tails and reset, UI recovery, and 44.1/48 kHz operation. Hardware listening, CPU limits with many simultaneous applications and accessibility on physical devices require separate evidence. No release is authorized.
