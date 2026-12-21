# Bunla Audio verification

21 December 2026 · macOS 27.3 arm64 · Xcode 27.2 (27B52)

The [routing discussion](https://github.com/budlion/bunla-studio/issues/20#issuecomment-7914522641) starts at `e6e31fd8b99895785b722c428641f341d66f85cc` (3.2.1). The tested implementation is [`c93f34b`](https://github.com/budlion/bunla-studio/commit/c93f34b18904b6cecfd083fc50e8c80ad26b71c4). The follow-up commit adds this evidence and stages the guide assets. The local package label is `3.2.2-dev.1`. No system component, login item or default device was changed.

**Decision** — Keep this in developer preview. Two independent tasks need human listening tests. One is changing what the performer hears in an application. The other is checking what a remote listener receives. An amplitude check in an isolated process cannot establish either outcome on a particular Mac.

## Repeatable checks

Start in a clean checkout on Apple silicon with Xcode and an interactive desktop. The tests below use fixtures and temporary directories.

```sh
bash Tests/editor.sh
bash Tests/check-modules.sh
bash Tests/audio-companion.sh
bash Tests/offline-kit.sh
python3 -I scripts/check-repository.py
python3 -I scripts/check-docs.py --base e6e31fd8b99895785b722c428641f341d66f85cc
```

| Path | Result | Boundary |
| --- | --- | --- |
| Editor and routing | 743 PASS lines across the editor runner, including the driver host and export fixtures. Covers destination isolation, stereo order, return exclusions, virtual-only streaming past the recording limit, mute, undo and failed route cleanup. | Synthetic buffers and native view fixtures. |
| App playback · #21 | Checks select only matched process objects, reject an unexpected physical input, stop on stream layout changes and release partially constructed routes. | No personal app audio was captured. A matching audio process is required on macOS 14.2 or later. |
| Virtual input · #22 | `bash Tests/VirtualBusCheck.sh` stages a private plug-in. Three processes exercised 192,000 stereo frames at 48 kHz in blocks of 64–2,048 frames. Two readers received exact left and right samples. Foreign writes, mixed returns, stale frames and publisher loss were checked. | A test host calls the plug-in directly. No installation into the system audio service. The bundle ID check prevents accidental writes and does not authenticate a publisher. |
| Inserts · #23 | 45 rack checks, including EQ and compression order, per-insert bypass, bypass all, mute ramps, history, stale edits and persistence. Fixtures at 32, 44.1, 48, 88.2, 96, 176.4 and 192 kHz. The legacy 44.1 kHz EQ fixture stayed byte-identical. | Built-in playback inserts only. No external Audio Unit hosting on this path. |
| Ownership and packaging · #24 | The module runner checked lock exclusion, release, MIDI, export and simulated device changes. The arm64 companion passed bundle, extraction and checksum checks. Launching the extracted app in a private home held the workspace lease, left the capture lease untouched and released ownership on termination. | Local ad hoc signing. No login registration, Developer ID, notarization or public release. |
| Compatibility | Swift warnings-as-errors type checks passed for Mac and iOS Simulator. Both 36-page Studio guides passed PDF and link checks. Offline staging passed. | No new iOS audio driver or app playback support. No physical iPad session. |

During review, controls for a non-selected app in the menu could show outdated history availability. Each row now observes its own rack. The starting and stopping phases also freeze profile edits. The editor suite was repeated after both changes, adding two pending-route assertions to the earlier 741 checks. The companion was rebuilt, extracted and launched again after the correction.

## Timing sample

A local optimized harness rendered a two-channel tone through the playback renderer, three-band EQ and compressor to channels 1–2 of a four-channel buffer. Channels 3–4 remained silent. Each combination of 44.1, 48 or 96 kHz and 128, 256 or 512 frames had 50 warm-up calls followed by 2,000 measured calls. Across 18,000 calls, per-case p99 ranged from 2.17 to 18.00 µs. The longest call took 79.96 µs. No call exceeded its block duration. This measures CPU processing time only. The harness excluded device clocks, operating system scheduling of real audio I/O and network calls.

## Native layouts

The editor harness rendered synthetic sources at 1050 × 760 points in English and 764 × 600 in Chinese. The views were checked for visible transport controls, an accessible app picker and scrollable effects at the narrower width.

![Routing canvas with the left and right channels of a lesson connected to Mix](images/Audio-Routing-Preview.png)

![App mixer with a lesson, a backing track and an ordered EQ and compressor](images/App-Mixer-Preview.png)

## Before release

1. **Mac playback QA** — Play two supported apps to headphones. Change only the lesson. Check mute, bypass, denial, pause, device loss, sleep, source exit and restore. Record the device, OS, block size, levels, delays and dropouts. Verify the original player can resume on speakers safely.
2. **Driver QA on a disposable Mac** — Follow the [driver procedure](https://github.com/budlion/bunla-studio/blob/c93f34b18904b6cecfd083fc50e8c80ad26b71c4/AudioDriver/README.md). Use a separate receiver, headphones and labeled interface returns. Confirm the caller cannot hear its own test tone. Check silence after stop or crash, uninstall and unchanged defaults. Unknown hardware or helper returns require a manual check. Any permitted listener can open the shared input.
3. **Host and release QA** — Repeat stop, pending take, undo and ownership transfer in both hosts. Check login approval and removal, then verify a signed and notarized download. Run the full [merge checks](Verification.md) before promotion. Keep #20–#24 open until those results are attached.

See the [operating and rollback guide](Bunla-Audio.md).
