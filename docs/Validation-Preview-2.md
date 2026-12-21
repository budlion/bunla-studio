# Web Studio and Mac Preview 2 acceptance

## Reproduction

The editor in `1e38b58` offered seven instruments, the string track played a harp sample, and the homepage lacked a clear trial button in its navigation. A download link alone could not notify a Mac user about the next release.

## Cross-feature checks

The integrated browser candidate on December 21, 2026 included the [entry refinement](../website/checks/Web-Studio-Entry.md) and the 40-voice bank. Chromium 159 on Apple silicon passed all 28 layout cases, both languages, current and previous Worker policies, duet transfer, audition without an edit, instrument replacement and undo. The browser tests exercised seven editor sizes, offline playback, a byte-identical WAV after a disconnected reload and two-tab conflicts. The standalone HTML launched in a fresh browser with networking disabled. The ZIP started locally and reopened offline. The distinct-voice test checks signal output, not acoustic realism.

The [Mac tests](Validation-Mac-Updates.md) cover the embedded full version, update state, rejected files and manual installation of unsigned previews. The production readback used the existing Preview 1 CDN package. Both the website client and the Swift probe verified its 98,214,370 bytes and digest. The Swift probe used temporary storage, confirmed quarantine and did not run the downloaded app.

The first offline kit check caught a missing format guide linked from the release notes. The kit now includes that document. The isolated bundle check was rerun before restarting the full gate.

## Repeat

Run the full merge gate with `BANDROOM_GATE_VERSION=3.2.0-preview.2` and the merge base on main. Run the [website suite](../website/README.md), including the two-origin launcher and offline tests. After publication run `bash Tests/mac-update-cdn.sh 3.2.0-preview.2` and check both trial buttons on a phone-sized viewport. Retain the published ZIP digests and compare the studio service worker with the tested build.

A real Developer ID replacement still needs a signed, notarized build. The preview deliberately stops at Finder. The phone layout uses browser emulation. Physical iPhone, iPad and Safari audio need separate checks.
