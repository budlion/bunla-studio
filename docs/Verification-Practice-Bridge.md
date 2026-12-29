# Repertoire practice and arrangement

The tested code is `7ca4d74b78e20491c6839ec2153612a611a232e6` on top of the 200-study catalog in #66 (`55c8cfe`). Play owns the sending action, the reader owns the practice bookmark and Studio owns the document change.

## Boundaries and recovery

- **P1**. Store one local bookmark per product. Allow a known edition, instrument, written bar, loop length and supported speed. Unknown or corrupt entries are ignored. A blocked store degrades to in-memory use. No MIDI input history, source documents or account sync.
- **P2**. Transfer a small, inspectable catalog reference instead of serializing the user's project. The hosted player uses a URL fragment. Offline bundles and Apple apps show a copyable code without an outbound link. Studio validates the code against its own catalog and reconstructs notes locally. Reusing an ID for a different edition would break old bookmarks, so retire changed IDs or version the format.
- **S1**. The previous score remains available until a separate, explicit track confirmation. A loop clips the melody at written bar boundaries. Otherwise the complete study is proposed. No practice speed, instrument effects or player preferences replace the arrangement's settings. The host extends its own bars only when necessary.
- **S2**. Reuse the existing Web Studio track edit or the native desk’s validated commit with persistence first. Invalid notes, incompatible limits, recording and stale revisions are rejected. Undo and redo operate on the project, with no external actions. Removing the feature leaves added parts as ordinary tracks and the optional bookmark unused.

## Local verification on Apple silicon

- `node --test Tests/score-repertoire.cjs Tests/score-follow.cjs website/checks/score.mjs` passed 31 tests. Both instruments round-trip across all 200 works. Tests include invalid codes, pickup bars and an out-of-bounds loop.
- The offline and hosted browser tests exercised both readers and all five piano and guitar tiers. `website/checks/study-resume.cjs` covers local recovery, clearing, independent products, simulated touch and returning to the previous score. `website/checks/study-bridge.cjs` opens a real Web Studio draft from Play, cancels, confirms, checks existing tracks and tempo, undoes the edit and retries with a pasted code offline. The full-height share dialog found on inspection was corrected and retested at 320 and 1200 pixels.
- Inspected [Play’s 398 × 240 dialog](images/Play-Transfer.png) and [Studio’s 560 × 680 picker](images/Studio-Resume.png). These are cropped local renders with test data. Both 37-page guides were rebuilt. A layout check caught an English overflow. The revised last pages passed layout and visual review.
- `bash Tests/editor.sh` passed 1,547 checks, including stale drafts, recording and export refusal, nonuniform bar timing, undo and redo. An additional offscreen WKWebView probe used an exercise project and disabled MIDI input in a temporary copy. It drove the real two-bar request through WebKit and invoked the prompt callbacks for cancel and confirm, then verified undo.
- Unsigned macOS arm64 and iOS Simulator builds passed for Play and Studio. `bash Play/Apple/Tests/check.sh` verified local code sharing, no external link, resume in WebKit and the sandbox test store. No physical iPad, MIDI keyboard, system clipboard transfer between devices or signed distribution was tested.
