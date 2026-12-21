# Bunla Studio Web

[Open Web Studio](https://bunla-studio.app/studio.html?lang=en) · [Offline instructions](Offline.md) · [File formats](Formats.md) · [Audio engine](engine/README.md)

## Try an arrangement

Start **Canon in D** and press **S** beside Guzheng. Release Solo and listen for the piano answering it. Select Guitar, open **Mixer** and move the reverb send while the last notes ring out. Export a stereo WAV to take the mix with you.

For a first lesson, open **Learn → Find the missing beat**. Start playback, clap the missing beat at the end of bar two, then play it. Select the guzheng track and bar two. In **Notes**, tap a cell on beat four. Press **Hear bar** and compare it with the original using Undo.

## Choose a sound

Choose **Add track** and type a name in English or Chinese. Press the triangle to hear a single note without changing the score. Press the instrument name to add it. With one search result, press Enter to add it from the keyboard. To keep a melody and change its sound, choose the track, open **Play** and use the instrument menu above the keys. Try the same line on erhu, flute and harmonica. Undo returns to the previous sound.

The [instrument list](Formats.md#bunla-projects) gives the native range for each of the 40 sounds. All seven families travel with the offline editor. **Chinese instruments** includes recorded guzheng and erhu and modeled guqin, pipa, yangqin, xiao, sheng and suona.

## Play and edit

- **Project** opens a file, a new four-bar piece, one of three arrangements or a saved version. You can also continue a [duet](https://bunla-studio.app/duet.html?lang=en) from the listening room. Review the copy before opening it.
- **Play** uses the virtual keys, drum pads or computer keyboard. Try A S D F for white keys and W E for black keys. Hold more than one key to play a chord. Change octave beside the instrument name.
- **Record** captures virtual and computer keys on the selected track. Timing snaps to sixteenths. Press Stop to commit a take. One undo removes that take. A single pass stops at the end of the piece.
- **Notes** edits one bar at a time. Tap a cell to add a note, drag it to move, select a length or set velocity. Delete removes the selection. Copy and Paste replace notes starting in the destination bar. Change the number of bars in the timeline header.
- **Mixer** adjusts volume, pan, room send and drive. M mutes a part and S solos it. The three-dot button renames, duplicates, clears or deletes a track.
- **Pattern** previews a supported Strudel pattern on one track. Replace track writes notes to the score. Use Project to import a supported multi-part file. Export a Pattern draft separately to retain the text. The editor never evaluates arbitrary JavaScript.
- **Space** starts and stops. **Home** returns to the beginning. **⌘/Ctrl Z** undoes an edit and **Shift ⌘/Ctrl Z** redoes it. Text fields use the browser's editing history. The score keeps up to 48 edits for this session.

**Web JSON** keeps the editable mix and parts. Save a file to move between browsers. A local draft is restored after reopening in the same browser profile. Versions are explicit snapshots. If two tabs edit the same draft, the older tab prompts you to export its copy. Storage is local and can be cleared by the browser. No account or server stores your work.

## What fits in the browser

Work with 1–24 tracks, up to 64 bars in 4/4, 40–220 BPM and up to 16,384 notes. Forty instruments share an 80-voice engine. The worklet plays live audio while a separate worker renders a 48 kHz stereo PCM16 WAV. Mute and Solo affect the WAV. The metronome stays out of the export.

Live playback requires a working Web Audio output and a user gesture. If output stays suspended, **Render & listen** generates a copy that can be opened in the browser's audio player. WAV export remains available without starting a live output device.

Use the native app for recording microphones or interfaces, external MIDI controllers, application routing, plug-ins, the full instrument library, variable tempo, detailed effects and the complete script workspace. An imported score can simplify these parts. Keep the original files.

## Maintainers

The standalone editor is built from `website/studio/` in the app repository. The page and editors live in `app.js`, `views.js` and `ui.js`. The file boundary in `score.js` and `pattern.js` validates scores before changes. The versioned browser draft and history live in `library.js`. `engine/` contains the C sources, WebAssembly, instrument bank and browser adapters. The service worker is scoped to this directory. It verifies each file against a generated SHA-256 manifest, keeps updates waiting while a project is open and never caches project data.

Follow [the packaging and test steps](../scripts/offline-build.md) after a code or bank change. [Recording credits](engine/NOTICE.txt) travel with each distribution.
