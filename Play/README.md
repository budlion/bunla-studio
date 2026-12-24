# Bunla Play

Start with the highlighted key. Press and release it once. Then hide the guide and find the next key without help. Switch to guitar, drums or guzheng for a different surface and a different task. You can play on screen from the first launch.

Play lives beside Studio and Audio in the same repository. It shares Studio’s instrument bank. It opens its own window and keeps practice progress separate from Studio projects.

## Choose where to play

[Open Play in your browser](https://bunla-studio.app/play/) or [get the Mac edition](https://github.com/budlion/bunla-studio/releases/tag/play-v1.0.0). On an Apple silicon Mac running macOS 14 or later, open the signed Installer or unzip the archive and drag Bunla Play to Applications. You only need one download.

## Run locally

From the repository root run `python3 Play/package.py` and open `Play/Bundle/index.html`. This single page includes the instrument bank, UI and licensing notices. Tap an instrument to activate sound. No installation, microphone permission or server is needed to play on screen.

To exercise the installed web experience, serve the entire `website` folder with `python3 -m http.server --bind 127.0.0.1 --directory website 8080` and open [Play on localhost](http://127.0.0.1:8080/play/). Allow the first visit to finish downloading the instrument bank before disconnecting. A complete update activates after the last Play tab closes. Run the package command when assets change to update the cache revision.

For macOS 14+ on Apple silicon and iOS or iPadOS 17+, see [Build and verify](Apple/README.md). Both targets open the same offline page inside WebKit. Native Core MIDI supplies input. An iOS Simulator build only runs in the simulator.

## Play

- Open **Instruments** to search 40 offline sounds by English or Chinese name. Filter by family or tap a star to save a favorite on this device. After choosing another sound, its name replaces the library label. The four original shortcuts stay in place.
- On Mac, press **⌘K**, search, then use the arrow keys and Return. Esc closes the picker. The picker pauses practice and ignores new notes. After choosing a sound, hold Space to sustain notes on the computer keyboard. The power button quits Play. On iPad, tap the library to open a panel beside the controls in wide landscape or a sheet in portrait and Split View. Tap the search field to bring up the software keyboard.
- On iPad, tap a menu label or its arrow to choose a MIDI port, channel, keyboard range or effect. Tap outside to cancel. Touch the playing surface to return to the instrument before using letter keys again.
- Use **Keyboard** for 25, 32, 37, 49, 61, 76 or 88 keys. Play starts in free play with performance controls and pads visible. **Controls** collapses or reopens them. Choose **Practice** to see drills and start tracking progress. **Free play** closes the drills and keeps your badges. **Score** opens sheet music directly. The octagonal **Stop all notes** button or Esc outside a dialog clears stuck notes, releases sustain and resets pitch bend and modulation. Your MIDI connection and practice progress stay intact.
- On **Guitar**, pick the open end or fret a string. The kit has nine targets. The 21-string **Guzheng** shows a marked target string. A MIDI pitch can correspond to several fingerings.
- Nylon, overdrive and distorted guitars share the guitar fretboard. The other new sounds use the keyboard. Each sound keeps separate practice badges and a separate effects rack for the session.
- Mac and iPad start listening when the panel becomes active. Play remembers the selected input ID and falls back to the first available port on a fresh connection. Use the MIDI menu to pick a device, or the two arrows to cycle through connected devices. Unplugging pauses that input until the same device returns or you choose another. **Disconnect** stops discovery until you reconnect or reopen Play.
- On iPhone and the web, choose **Connect**. Browser hardware input needs Web MIDI in a supported secure context. Use the native apps when a browser does not expose it.
- **Sound** mutes or enables the local instrument. External MIDI output, DAW transport and controller-specific light feedback are outside this build.

## Take a pedalboard to Studio

Choose **Board** above the instrument. Start with **Add pedal** or open **••• → Import** and select [Practice room](../Examples/Practice-room.bunla.json). Tap **Fit** to see the whole board. The yellow cable keeps the direct amp sound. The second path passes through EQ and reverb. Move Blend toward B to hear more of that path. Tap the footswitch to compare.

Choose **Audition** to play the draft. Collapse the canvas to expose more keys. **Apply** remembers the board for this instrument on this device when local storage is available. **••• → Save a copy** writes a JSON file you can load in Studio or Audio. To practice on the three-slot chain again, choose **Use original rack**. You can undo the switch in **FX**.

## Compare effects

Open **FX** and choose **Try preset**. Follow the cue to move an effect by dragging its handle or using the arrows. Enable both stages and play one gesture with **Chain** and one with **Dry**. Changing parameters clears the comparison. Undo and redo are independent for each rack.

Each instrument has three slots. Choose from EQ, compression, drive, room reflections and delay. Each slot has one adjustable parameter. Only player input enters the chain. No song starts on load. Rack settings last for this session. Practice completion and the preferred input ID use local storage when available.

The [verification record](Validation.md) lists the checks and their limits. A completed activity describes what the player did on the device. An instructor still needs to check physical technique and listening skills.
