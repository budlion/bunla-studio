# Bunla Play offline launch on Mac

24 December 2026 · Apple silicon · [Play 1.0](https://github.com/budlion/bunla-studio/issues/57)

The installed 1.0.0 (1) displayed the retry screen despite passing signature and notarization checks. WebKit's networking process repeatedly exited before the local page could open. A sandboxed copy of the silent WebKit test reproduced the failure with the original sandbox grant. With outgoing client access enabled the same code opened all four instrument controls.

## Decision

Keep App Sandbox and the hardened runtime. Enable the client grant in both the Mac Xcode target and the Developer ID signing policy. It permits outbound connections at the OS level. The file-only navigation and main-frame bridge checks, WebKit content rules and bundled page policy still restrict the panel. No remote fallback, listening socket, microphone, new service, user data migration or iOS permission change is needed. Reinstalling build 1 restores its prior policy but can reproduce the failure.

## Local acceptance

Baseline `968d264`, candidate `c18572af35ff7698bc18cd36dc197fae484f8215`, Mac 1.0.0 (2). Use the [Play suite](../Play/Validation.md) and [Mac delivery checks](RELEASING.md#bunla-play).

| Check | Result |
| --- | --- |
| Native startup and retry | The bare host and sandboxed test app passed at 1024 × 768. Simulating the termination callback and constructing a new host at 680 × 480 reopened the same page without starting MIDI. The test uses its own store, mock input and disabled sound. |
| Packaging | Both unsigned Debug builds passed. An additional local Xcode Mac Release carried the sandbox and client grants. Signing fixtures rejected a missing client grant, unexpected server access and extra debugging privileges. The local Installer payload check passed. |
| Browser | Silent controls, instrument navigation, lessons, ordered effects, MIDI simulation, offline installation, rollback and cache recovery passed. |
| Local installation | The first signing attempt stopped before upload due to Finder metadata. A clean temporary build directory preserved the signed contents. Apple accepted the submission. The extracted and installed apps passed ticket validation and Gatekeeper. The signed 1180 × 800 window showed all four instruments, a keyboard, the practice prompt and Effects. The offline page and bundled licenses matched build 1 byte for byte. |

The authorization covered local installation. No public release, website deployment or TestFlight change was made. Physical MIDI input, listening quality, a manual retry click and remote merge checks were outside this run.
