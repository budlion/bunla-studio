# Bunla Studio Web

[Open Web Studio](https://bunla-studio.app/studio.html?lang=en) · [Offline instructions](Offline.md) · [File formats](Formats.md) · [Audio engine](engine/README.md)

## Try an arrangement

Start **Canon in D** and press **S** beside Guzheng. Release Solo and listen for the piano answering it. Select Guitar, open **Mixer** and move the reverb send while the last notes ring out. Export a stereo WAV to take the mix with you.

For a first lesson, open **Learn → Find the missing beat**. Start playback, clap the missing beat at the end of bar two, then play it. Select the guzheng track and bar two. In **Notes**, tap a cell on beat four. Press **Hear bar** and compare it with the original using Undo.

## Choose a sound

Choose **Add track** and type a name in English or Chinese. Press the triangle to hear a single note without changing the score. Press the instrument name to add it. With one search result, press Enter to add it from the keyboard. To keep a melody and change its sound, choose the track, open **Keys** or **Stage** and use the instrument menu above the keys. Try the same line on erhu, flute and harmonica. Undo returns to the previous sound.

The [instrument list](Formats.md#bunla-projects) gives the native range for each of the 40 sounds. All seven families travel with the offline editor. **Chinese instruments** includes recorded guzheng and erhu and modeled guqin, pipa, yangqin, xiao, sheng and suona.

## Play and edit

- **Project** opens a file, a new four-bar piece, one of the included arrangements or a saved version. You can also continue a [duet](https://bunla-studio.app/duet.html?lang=en) from the listening room. Review the copy before opening it.
- **Keys** uses the virtual keys, drum pads or computer keyboard. Try A S D F for white keys and W E for black keys. Hold more than one key to play a chord. Change octave beside the instrument name.
- **Stage** opens the instrument itself. Expand it with the corner button. Choose a track from the menu in the expanded view, or return to the arrangement with the same button.
- **MIDI** connects available inputs on demand in supported browsers. Play notes, use a sustain pedal or unplug the device. Leave Stage or press MIDI again to disconnect. Keyboard and touch controls remain available without permission.
- **Record** captures key presses, gestures and incoming MIDI notes on the selected track. Timing snaps to sixteenths. Press Stop to commit a take. One undo removes that take. A single pass stops at the end of the piece.
- **Notes** edits one bar at a time. Tap a cell to add a note, drag it to move, select a length or set velocity. Delete removes the selection. Copy and Paste replace notes starting in the destination bar. Change the number of bars in the timeline header.
- **Mixer** has channel strips, sidechains, two room returns, a master strip and an expandable view. M mutes a part and S solos it. The three-dot button renames, duplicates, clears or deletes a track.
- **Pattern** previews a supported Strudel pattern on one track. Replace track writes notes to the score. Use Project to import a supported multi-part file. Export a Pattern draft separately to retain the text. The editor never evaluates arbitrary JavaScript.
- **Space** starts and stops. **Home** returns to the beginning. **⌘/Ctrl Z** undoes an edit and **Shift ⌘/Ctrl Z** redoes it. Text fields use the browser's editing history. The score keeps up to 48 edits for this session.

**Web JSON** keeps the editable mix and parts. Save a file to move between browsers. A local draft is restored after reopening in the same browser profile. Versions are explicit snapshots. If two tabs edit the same draft, the older tab prompts you to export its copy. Storage is local and can be cleared by the browser. No account or server stores your work.

## Try four gestures

1. Turn on **Two rows** at the piano. Hold a low note while the other hand plays a chord. On a touch screen, use **Sustain** to keep the bass ringing.
2. On guitar, hold a fret and strum over the sound hole. Try a broad sweep on the 21 strings of the guzheng. On the harp, red strings mark C and blue strings mark F. Use the range menu to spread the strings out.
3. On the accordion, play the keys and change the bellows. Try another open pitch on trumpet, then press valves together. A small hint under the instrument explains each playing area.
4. Tap two parts of the drum kit together, strike a bar on the marimba or pluck a kalimba tine. Record a short phrase and undo it after listening.

Stage maps gestures to pitched or percussive notes with velocity and duration. Woodwind touch points follow a simplified concert-pitch scale. Bellows and breath change the next attack. The bowed instruments use semitone steps. The 47 harp strings play natural notes. A take does not store continuous bends, breath curves or bow pressure. The controls work offline with the same local sound bank as Keys.

## Mix the parallel Canon

Open **Project → Parallel Canon in D**. The four parts make it easy to isolate a change. Pick the guitar, press **FX** and play the mix. Test plays a short phrase without adding notes. The upper path runs through overdrive and an amp. The lower one runs through chorus and delay. Both meet at the reverb pedal. Select a cable to adjust its gain, mute it or cut it. Connect an output to an input by tapping both or dragging between them. The editor rejects feedback loops.

Choose **Add pedal** for gate, compressor, wah, overdrive, distortion, fuzz, amp, EQ, chorus, flanger, tremolo, delay and reverb. Drag titles, turn dials or use arrow keys on a focused dial. Use the A and B slots for temporary comparisons within an editing session. Save the chosen rig with the project before leaving. The mixer’s independent Drive control is separate from a pedal.

In the **Mixer**, move one fader while listening to its channel meter. Each strip has pan, three bands of EQ, two independent sends, mute, solo and Drive. Try **Sidechain** on the bass with the kit as its source. Compare the two room returns. Turn either off to hear its contribution. The master offers gain, EQ, threshold, ratio and a linked limiter. **Analyze mix** measures the stereo render and proposes gain against a target LUFS value. Check again after applying gain. The meter estimates true peaks, while the real-time limiter controls sample peaks.

Open **Automation** on the selected track. Tap or draw, edit beat and value, select hold, smooth or linear, and undo a stroke in one step. Curves override volume, pan, send A, send B, expression, pitch and sustain. Clear the lane to use the static setting. Sustain extends programmed notes. Physical releases and the MIDI pedal control live notes.

## What fits in the browser

Work with 1–24 tracks, up to 64 bars in 4/4, 40–220 BPM and up to 16,384 notes. Forty instruments share an 80-voice engine. The worklet plays live audio while a separate worker renders a 48 kHz stereo PCM16 WAV. Mute and Solo affect the WAV. Releases have a 1.5-second tail that can extend to nine seconds for longer effects. The metronome stays out of the export.

Live playback requires a working Web Audio output and a user gesture. If output stays suspended, **Render & listen** generates a copy that can be opened in the browser's audio player. WAV export remains available without starting a live output device.

Use the native app for recording microphones or interfaces, advanced MIDI routing, application routing, plug-ins, the full instrument library, variable tempo, timed rig or room changes, convolution reverb and the complete script workspace. An imported score can simplify these parts. Keep the original files.

## Maintainers

The standalone editor is built from `website/studio/` in the app repository. The page and editors live in `app.js`, `views.js` and `ui.js`. The file boundary in `score.js` and `pattern.js` validates scores before changes. The versioned browser draft and history live in `library.js`. `engine/` contains the C sources, WebAssembly, instrument bank and browser adapters. The service worker is scoped to this directory. It verifies each file against a generated SHA-256 manifest, keeps updates waiting while a project is open and never caches project data.

Follow [the packaging and test steps](../scripts/offline-build.md) after a code or bank change. [Recording credits](engine/NOTICE.txt) travel with each distribution.
