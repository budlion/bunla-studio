# Set and Sketch · local development delivery

[Implementation and file boundaries](Set-Sketch.md) · [Set #71](https://github.com/budlion/bunla-studio/issues/71) · [Sketch #72](https://github.com/budlion/bunla-studio/issues/72)

Tested code `46e8c8941060329ebf3544e90ab2df1aef879624` on main baseline `1e984329f97d56e16316a4055c2f06afc68a121f`. macOS 27.4 on Apple silicon, Xcode 27.2, browser regression in muted local Chrome 159 with Playwright and synthetic data. The follow-up commit adds only this report and captures.

| View | Phone width | Desktop width |
| --- | --- | --- |
| Set | [390 px](images/companions/set390.png) | [1180 px](images/companions/set1180.png) |
| Sketch | [390 px](images/companions/sketch390.png) | [1180 px](images/companions/sketch1180.png) |
| Excerpt review | [390 px](images/companions/review390.png) | |

## Results

- SET-01/02. In the example, entry and rehearsal start were 21/19, 17/15 and 20/18. Changing parts stopped playback. Opening the revision comparison kept the same handout. The offline version warning and saved time are visible.
- SET-03/04/05. Checked the seconds fallback, optional reference WAV and refusal of malformed input. The one-player file omitted the other player's private cue and the name of the separately selected PDF. The PDF attachment check exercised a synthetic header and detachment on handout change, not a PDF viewer. Real PDF reading, physical touch and rehearsal trials remain open.
- SK-01/02. Switched away and back, adjusted by touch drag, keyboard and fine controls, cancelled the review, interrupted playback, delayed decoding and attempted a competing import. Reselecting a file after reload restored the range in the same tab. A corrupt input kept earlier takes.
- SK-03/04. Four PCM tests passed. Even from full-take audition, the exported selection from take 2 at 0.1–0.9 seconds contained exactly 38,400 stereo frames at 48 kHz. Compared every channel against synthetic source frames with at most one quantization unit of tolerance. A fresh header omitted source metadata. Checked the local save path. System share targets and cancellation on physical devices remain untested.
- SK-05. All 26 native assertions passed, including three using the browser download. The import preview left the project unchanged. Inserting at bar 4 preserved the bytes, and undo restored the original. Checked duplicate filenames, stale drafts, ordinary WAVs, tempo changes, malformed headers and redo.

## Host integration and corrections

Web and standalone browser checks passed at widths 320, 390, 820 and 1180 pixels. Opened Set from Web Studio with a real draft and both tools from Web Play. Repeated navigation and PCM decode through the extracted local server ZIP. The website fixture build, both manifest checks and Studio offline tests passed, including cache upgrade, recording guard, ZIP startup and recovery.

The Mac debug build passed the repository's native checks. A loose copy picked up Finder metadata, so the final ZIP was created directly from the build and extracted to an isolated folder. Strict verification and the sealed bundle checks passed on that extraction. No installation or production signature. iOS source typechecking was run before a final filename suffix change. No device, simulator UI, audio hardware or microphone sessions.

The English guide initially exceeded the page layout limit. Shortened the copy and reran both manuals, layout checks and PDF checks. Inspected page 5 in both languages.

## Limits and next decision

This is a local development build. The code is based on main without unrelated pending work. It has no hosted deployment, release approval or protected-branch CI result. The coordinator should run the normal PR checks after the pending quota hold clears. Compare rehearsal accuracy and excerpt handoff effort against the existing file workflow in the user trials described in the two issues before expanding either product.
