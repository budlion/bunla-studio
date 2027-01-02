# Bunla Studio user guide

[Open Web Studio](https://bunla-studio.app/studio.html?lang=en) · [English PDF](pdf/Bunla-Studio-Guide-en.pdf) · [简体中文](Getting-Started.zh-CN.md) · [Release notes](../RELEASE_NOTES.md)

This guide covers Web Studio and Bunla Studio 3.4.1 for Mac, iPad and iPhone. Chapter 4 explains system requirements and updates. Each chapter identifies the workspace and explains how to keep your edits.

**Start here** · [First mix](#your-first-mix) · [Live Score](#live-score) · [Record a part](#record-four-bars-with-the-project) · [Connect a keyboard](#connect-an-audio-interface-or-midi-keyboard) · [Save and export](#save-and-export) · [Solve playback problems](#troubleshooting)

## Your first mix

On the [Bunla home page](https://bunla-studio.app/?lang=en), choose **Open Web Studio** beside the Mac download, or **Web Studio** in the navigation bar. The editor opens in your browser. You can play the example without an account or a microphone.

1. A fresh editor opens **Twin Echoes**, the 17-track rock arrangement. Returning players resume their drafts. **Three Violins** is the classical version. For this exercise, save your work and choose **Project → Jiangyue**.
2. Press **Space** to play. Select **S** on the guzheng track to hear it alone. Select **S** again and listen for the piano between its notes.
3. Press **Space** to stop. Open **Export → Stereo WAV**. Play the downloaded file and check that both instruments are audible.

![Twin Echoes opens with 17 tracks. Scroll down to reach the guitars and drums.](images/Web-Studio-en.png)

> **Tip**  A WAV file contains the sound you heard. Export **Web JSON** as well if you want to edit individual notes later.

## Record and edit a phrase

Use **Add track** to search 40 sampled and synthesized sounds in English or Chinese. Press the triangle to audition the sound or select the name to add a track. To keep the notes and change the sound, select the guzheng, open **Keys** and choose erhu above the keys. Listen again at bar 5.

### Record on the keyboard

1. Select **Add track → Piano**. Press **Home** to return to the first beat. Open **Keys** and try the white keys **A S D F**. The **W** and **E** keys play the black keys between them.
2. Keep **1/16** to line up notes, or tap it for **As played** to keep the timing of a strum. Press **Record**, play four notes, then press **Stop** to add them to the track.
3. Open **Notes** and select bar 1. Tap a blank cell to add a note. Drag an existing note to move it. Adjust the length or velocity, then select **Hear bar**.

### Answer a phrase

Try **Learn → Four beats** or **Three Violins**. Enter at bar 7 in the Canon with **H G F D S A S D**. Compare A and B. **Keep a copy** saves the previous draft in **My versions**. Close to leave it unchanged.

### Play on Stage

Open [Stage](https://bunla-studio.app/studio/?lang=en&stage=1) beside **Keys**. First visit opens Jiangyue on guzheng. Existing drafts stay intact. Choose **Expand instrument**. Try a sweep across the strings, fret and strum on a touch screen, or switch to piano for **Two rows**.

**Record** and **Stop** capture pitch, length and velocity. Continuous bow and breath changes are lost. For MIDI, allow **Stage → MIDI** on the HTTPS site in Chrome or Edge. Velocity and sustain work until you leave Stage.

### Compare two versions

One undo removes a completed take. Press **⌘Z** on Mac or **Ctrl+Z** on Windows, then play the bar again. Hold **Shift** with the same shortcut to restore the change. A text field has its own history. Click the score before undoing a musical edit.

Open **Mixer** and turn down **A** on the guitar. Compare the decay after its last note. For a parallel effects exercise, see chapter 20.

> **Important**  Use the native app to record a microphone or an audio interface. System audio routing and audio plug-ins require the Mac app.

## Save, transfer and work offline

**Project → Save a version** creates a snapshot in the current browser. Open **My versions** in the same menu to return to a saved point. Undo history lasts for the current session and holds up to 48 edits.

### Choose a file for the next step

- **Web JSON** keeps notes, wiring, mix, scenes and automation curves. On another device, choose **Project → Open file** and select the exported file.
- **Bunla v3 JSON** transfers compatible parts to the native app. Open a copy and check the instrument assignments and pitch ranges.
- **Stereo WAV** exports a 48 kHz, 16-bit mix. Mute and Solo affect this file. The metronome stays out of the mix. **MIDI** includes every track.
- **Last take · v3** saves just your recording or the answer you kept. Download it before you switch projects or reload. See chapter 13 to add it to a native project.
- **Strudel · Selected track** previews tempo, sound and mix changes. **Pattern draft** saves your source text and comments separately.

### Switch workspaces

Use the title bar grid to switch tools without closing the arrangement. Finish recording first. Save files before quitting. **Audio** routes Mac apps. **Remote** needs pairing and host approval.

Send one part from **Set** and share the PDF separately. Trim a WAV in **Sketch**, keep its name and use **Import audio** in native Studio to add a track at the chosen bar.

Use **Tempo** beside the click for accents, subdivision, sound and volume. **Workspaces → Tempo** opens independent training and history. Returning stops the click.

### Prepare for a trip

1. Open the editor while connected. Select the cloud and wait for **Offline ready**. Disconnect, reopen the same address and play a bar.
2. If you need a portable copy, download the HTML file or the local server ZIP. The [offline guide](https://github.com/budlion/bunla-studio/blob/main/website/studio/Offline.md) explains both options.
3. Check **Cloud → Check for updates**. Save your work before **Update now**. Reloading clears Undo. Keep site data for drafts and export a backup if tabs disagree.

> **Important**  Allow 1–24 tracks and up to 64 bars of 4/4. Changing the opening BPM scales tempo changes and ramps within 40–220 BPM. Keep the native file for recordings and plug-ins.

## Choose a workspace

Use **Studio** to edit a multitrack project and **Play instruments** to perform on the full keyboard or strings. Each workspace keeps its own music. To record over the arrangement you hear in Studio, use **Record → 4-bar take**.

### Check the edition

The Mac build requires **Apple silicon and macOS 14 or later**. The iPhone and iPad builds require iOS or iPadOS 17 or later. The iOS Simulator archive runs inside Xcode on a Mac. The [download page](https://bunla-studio.app/?lang=en#download) identifies the public build.

The examples use Studio 3.4.1. You can also [play the duet online](https://bunla-studio.app/duet.html?lang=en), save its JSON file and open it in Studio.

### Update Studio and Audio on Mac

Open **Check for Updates** in the Studio or Audio app menu. Each app remembers its own settings. Turn on **Beta updates** to include previews. Turning it off cancels a pending preview without downgrading. Daily checks can download and verify updates. Confirm to install on the next launch.

If you use Audio 3.2.3-dev.1, install Audio 3.3.0 manually once. For locally signed copies, save your work, quit and replace the app in Applications with the notarized download.

### Start with a demo

Choose **Project → Demos** and load a piece. Click the ruler to set the playhead. Press **Space** to play from that point. The clock shows rendering progress on first playback. Edits cause Studio to render the mix again.

Before making changes, choose **Export → Project JSON** to keep an editable original. A saved version is useful for comparing edits on the same device.

> **Important**  If macOS says the original 3.2.0 app is damaged, use Web Studio or build from trusted source. Local signing protects the app files. It does not provide Developer ID or Apple notarization.

## Find a tool

Open **All tools**. On a small screen, look for the four squares. Search in English or Chinese. For example, type “reverb” to find **Space**. If a command is unavailable, read the text below its name. To compare two guitar rigs, first select a guitar or audio track.

### Mac

Press **⌘K** to search. While the directory is open, you can also use the **Studio** menu. It lists commands for the current track. **Insert take** appears when you have a recording to insert. Use **All tools** for looping, importing audio and opening the version library.

### iPhone and iPad

Open **All tools → Settings** or **Project → Settings**. The tool list scrolls under the search field. In Split View or landscape orientation, the four squares remain in the top row.

### Scripts and arrangement tools

In **All tools**, select **Advanced** to open Strudel, JavaScript or AI Arrange. Select **Essentials** to return. The same tools appear under **Project → Advanced**. On Mac, this menu also includes local agent controls. Opening the list leaves those controls off.

> **Tip**  Select the light bulb beside a track name for a listening exercise. To bring back hidden tips, turn on **Show tips for the current tool** in Settings.

## Arrange across a wide screen

Choose **Notes** and select a part. Click the active tab again to hide or restore the editor. The chevron beside **Layout** does the same. Look under **More tools** or **More** for hidden tabs. Use these controls to change the view without editing the project.

| Task | Control |
| --- | --- |
| See the whole arrangement | Hide the editor with **⌘E** on Mac. Open the bar number and choose **Fit song** to see the full timeline. |
| Give the editor more room | Drag the handle in the tab row, or adjust **Editor height** with VoiceOver. Double-click the handle or use **Layout → Reset height** for automatic sizing. Narrow, desktop and panoramic windows remember separate heights. |
| Work on one part | Choose **Layout → Maximize editor** and return with **Show tracks**. On Mac, **⇧⌘E** switches between them. |
| Fit more tracks or channels on Mac | Turn on **Layout → Compact tracks** for 32-point rows. The **Slim mixer strips** option keeps the fader, pan, mute and solo at hand. Use **Details** for EQ, sends and sidechain, or turn off slim strips for full channels. |

On wide screens, **Split mixer** places the channels beside the editor. This option appears at 1,500 × 640 usable points or larger with an aspect ratio of at least 2.05. Choose **Single pane** to reclaim the width. **Tone & FX** adapts to its own available width. Below 600 points choose **Play**, **Samples** or **Scenes**. From 600 to 867 points the performance controls stay on the left. At 868 points all three sections appear together.

On a narrow touch screen, tap a track name, then use **M** or **S** above the ruler to mute or solo that track. On a short landscape screen, switch between **Tracks** and **Editor** in the top row. The **Editor** menu also has **Select track**. Swipe across the note tools for additional commands.

With very large text, the bar picker can show the number alone. Tap it to jump to another bar. Tap the status or info button beside the selected track to read the full meter values and messages.

## Listen and explore

Start with [the full recording](https://bunla-studio.app/?lang=en&side=C&take=full). The website excerpts start partway through the music. To hear each entrance in order, move the playhead to the beginning. Open the matching project in Studio to follow the notes.

| Arrangement | Listen | What to try |
| --- | --- | --- |
| [Jiangyue](../Examples/Canon-Jiangyue.json) | [Chamber and Chinese instruments](audio/Jiangyue.mp3) | At bar 25, solo the guzheng. Bring back the erhu and listen to the space between them. |
| [Twin Echoes](../Examples/Canon-Twin.json) | [Rock ensemble](audio/Twin.mp3) | Mute both rhythm guitars. Compare the leads and their rig changes. |
| [Three Violins](../Examples/Canon-Classical.json) | [Classical](audio/Classical.mp3) | Follow the violin entries in bars 3, 5 and 7. Jump to bar 19 for the excerpt. |

### Follow the bass line

1. In **Three Violins**, solo the cello. Count eight notes, then listen for the first note of the next repetition.
2. Add each violin to the solo group in turn. The first starts in bar 3, the second in bar 5 and the third in bar 7.
3. Clear Solo. Follow the cello through the first violin’s faster passage in bar 19. The bass still marks the start of each repetition.

The [listening notes](Canon-Sessions.md) identify the source edition and explain the differences between the three arrangements.

> **Tip**  All three full scores are in **Project**. For the five-part study, choose **Canon · Eight bars**.

## Practice without changing a project

Choose **Learn** (the book on a narrow screen), **Project → Learning center**, or **⇧⌘L** on Mac. On first use the app follows the first preferred language, Chinese for Chinese and English otherwise. Your own choice takes precedence.

### Play with a partner

1. Open **A little duet**. On a new desk with enough room, you can also use the invitation or dismiss it. Count along with **Hear four beats**. To choose quietly, turn off automatic playback with the speaker button. Play still works when you ask for it.
2. Pick Do, Fa or a rest on beat three. Listen to **Original** and your choice. Press **Add a reply**, trade places and let your partner choose the last beat. A rest can be the answer.
3. Press **Play my duet**. Point to the moment the guzheng answers the piano. Try two pianos and compare. **Change ending**, Undo and Redo work inside the duet.
4. Press **Save a copy**. To keep arranging, confirm **Open in Studio**. There are [four more games and a printable page](Family-Music.md) for pairs and groups.

### Save the exercise

**Save a copy** keeps a separate local score in **Learn → My pieces**. Edited exercises prompt before leaving, restarting or advancing. A checkmark by itself never stores your music. Each confirmed opening creates a new project identity and preserves a version of the current project. Undo once to return. If a save fails, stay in the exercise and try again. Other users of the same device can see these copies. Spaces, Unicode and percent signs in the library path are supported. My pieces reads only its own folder.

> **Tip**  The [one-page worksheet](pdf/Family-Music.pdf) has a place for both players to mark their choices. The [family guide](Family-Music.md) includes a silent version of each game.

## Follow a sound through sixteen lessons

Choose **Start**, **For this tool** when offered, or any lesson. **Next practice** reopens a fresh exercise. Each four-bar score has piano and nylon guitar. Completed checks and the last lesson are shared locally on this device. Earlier checks survive the new order.

| Stage | Try these four things |
| --- | --- |
| Hear the pulse | Count one bar. Solo the guitar and play one bar. Change piano voice and play one bar. Slow bar 1 with Constant. |
| Play an answer | Undo the extra note. Add a note on beat 3 of bar 1 with C4, D4 or the grid. Record a four-bar response. Lower the guitar fader. |
| Shape the sound | Pan the guitar right. Adjust piano send A. Draw two volume points at different times and heights. Lower master gain. |
| Studio explorations | Turn an existing pedal knob. Compare and keep a rig. Add a Strudel rhythm. Prepare Chamber Pulse and listen to the full variation. |

**Keep original** and **Keep variation** both count after that audition. Keeping the original leaves the notes and history alone. Try **Show hint**, compare **Original** with **Play**, and try the Studio shortcut after closing Learn. Listening checks require working audio output. They check playback, never your hearing. **Restart** starts fresh. **Next lesson** finds the first unfinished exercise.

### Echo a piano phrase

Choose **Ear practice** in Learn or **All tools → Play and practice**. Search for “piano echo” to find it. Stop recording and playback first. Echo three to five notes, change the last note or rest, and compare endings. Use **Export MIDI** before starting over, changing length or octave, or quitting. When leaving with an unexported ending you can export, discard or keep practicing. After export, tap back again. **Learn** or **Studio** returns to the entry point. If you started on Stage, **Done** returns to the instrument.

## Play and arrange

Choose **Play instruments** at the top right or under **Tone & FX**. You land on the instrument itself. Use **Library** to change instruments, **Studio** to return and the diagonal arrows to show the timeline. The performance desk has its own song. If the production instrument is already in that song it is selected automatically.

Open **FX Board** on the instrument or **Instrument board** on a Studio track. Load a JSON board saved in Play, preview it, then apply. Each destination keeps its own copy. Use **Blend** to combine two paths. Undo restores the previous sound.

![The two key rows overlap at the middle note.](images/LargeKeys.png)

**Piano → Double** starts with [large keys](images/LargeKeys.png). Each row covers an octave and both rows include the middle pitch. Use the octave arrows to reach all 88 notes. **Smaller** shows 48 notes or, with 1,716 usable points, all 88. **Larger** restores the 25-note range. Single and double rows remember their key sizes independently.

Choose piano on the performance desk and enable [Key hints](images/PianoHints.png) to see physical key labels. Use Z and X to change the computer keyboard octave. K and Q play the same note.

Small screens default to double rows. Choose **Single** or **Double**, or open the row button’s context menu and choose **Auto**. On a wide piano, the tone dials move out of the way if hiding them makes all 88 keys fit. Use **Tone** to edit them or the pin button **Pin tone dials** to keep them beside the keys.

## Make room for keys and strings

In **Play instruments**, select Harp, Guqin or Guzheng. **Keys** gives you the chromatic range. **Strings** returns to the instrument. On small screens look in **More**.

- **Concert harp**. Brush sideways across the sounding lengths. The 47 natural strings run from C1 to G7. C is red and F is blue. Magnify for a two-octave window, then change octave to move it. The foot pedals are decorative.
- **Guzheng**. Sweep up or down near the right bridge to reach all 21 strings in D pentatonic. Try a slower return sweep for a softer attack.
- **Guqin**. Play the seven open strings on the right. Tap the marked +5, +7 or +12 stops on the left. On a multitouch screen, keep a stop pressed and pluck the same string on the right to repeat the stopped note.
- **Guitar and bass**. Tap a fret or brush the body. On a multitouch screen, keep the fret down and pick the same string above it. A wide guitar shows up to 24 frets. On a short display, **Pedals** opens separately for guitar.

Stroke direction, speed and position affect the visible motion. Reduce Motion uses contact color. The animation slows the vibrations so you can follow them. Recorded pitches and MIDI light a matching string when available. When several fingerings share a pitch, playback may choose an open string.

### Practice a response

- **Piano** → **Practice** plays a three- to five-note phrase. Answer by pitch, ask for a hint, try it an octave higher or change the ending. Listen to both endings or export the answer as MIDI. Practice stays in memory. Pitch order determines completion. The demo never counts as an answer.
- **Practice → Length / BPM → Note timing hints** is optional. Release each key before the next note. Sustained sound can continue under the pedal. The first correct note sets a reference. Each new gap is compared to one quarter note at 80 BPM (750 ms) or 60 BPM (1,000 ms). A difference within 10% counts as close. A wrong note, different input, tempo change, demonstration or gap longer than two beats restarts the comparison. It cannot measure whether you entered early against a backing track. Exit practice to turn it off.

## Edit notes and repeat a passage

1. Select a track, open **Notes** and choose the first bar of a phrase. Play it once before changing the grid.
2. Add a note in an empty cell on beat three. Play the bar again and compare it with the original by choosing **Undo**.
3. When the start of the phrase sounds right, select the complete bars you want to repeat. Check the destination before committing the edit.

- **Notes → Scale** starts off. Choose **Follow key signature** to use the most recent key declaration at each bar, including changes within the page. For a piece without a key, choose a tonic under Major, Natural minor, Major pentatonic or Minor pentatonic. Try D major pentatonic for guzheng or A minor pentatonic for guitar. A diamond marks the tonic and a dot marks another scale tone. Paging keeps the selected note’s original key in the inspector. Changing tracks resets the guide. The guide leaves every pitch playable, saves no score changes and is absent on drum and audio tracks.
- **Blueprint** opens the selected track’s pedal graph. [Edit a chain](#edit-a-pedal-blueprint) or [compare two presets on the same passage](#compare-two-rigs-in-the-mix).
- **Notes → Bar edits** previews multi-track quantization, repeats and key changes. Repeats require equal beat lengths and copy whole notes with new IDs. Audio, automation and crossing sustains stay put. MIDI and MusicXML preserve major/minor declarations at barlines.
- **Loop** repeats a bar range from the cached mix, with a hard cut and no overlapping tails. Edits clear the loop. Exports keep the entire song. **Versions** shows project and backup sizes.

### Return to a specific editor

From the Mac performance desk, choose **Studio → Editors → Notes** to return directly to the piano roll. Finish recording or close the active dialog first. If the recovery save fails, the performance stays open. When replacing an arrangement, Studio archives the previous project first. A write failure or a new edit while saving cancels the switch.

## Record four bars with the project

1. Allow four full bars from the playhead. An active **Loop** takes priority and must span four bars, such as bars 19–22.
2. Choose **Record → 4-bar take**, a **New track** sound and either **On-screen keys** or MIDI. Set the octave with **−** or **+**. The screen keys also work with MIDI connected.
3. Press **Record**. The first bar of clicks sets the starting meter and tempo. Play after it. The backing follows tempo changes. MIDI captures velocity and sustain. Held notes end at the last barline. Press **Stop** to finish early.
4. Let **Listen** finish to enable **Insert track**. **Retry** starts over. **Discard** clears the take. Only insertion edits the project. The new track joins any solo group. Undo removes it.

Reopen **Record** after changing the project, track, playhead or loop. Use **MIDI** to overdub or **Audio** for a mic or interface. Finish any pending takes there first.

### Bring in a performance from the other desk

Place the playhead. Choose **Play instruments**, record, stop and return to **Studio**. Choose **Project → Insert take on new tracks**, then **Cursor** or **Bar start** and **Add tracks**. Do this before recording again. One undo removes the new tracks and extra bars.

Switching desks queues a save. Going to the background flushes pending work. Save a version before a long session. [Timing and recovery](Take-Transfer.md)

### Add a Web Studio take on Mac or iPad

1. Choose **Export → Last take · v3** in the browser. In your arrangement choose **Project → Insert part from JSON** and select the file.
2. Pick a bar. **Listen to part** plays the solo at your project tempo, including leading rests. If the project changes, select the file again.
3. **Cancel** leaves the song alone. **Insert track** keeps existing audio and tempo changes. Extra bars use the final tempo. Undo removes the new track and extra bars.

Use a single v3 note track up to 8 MiB without clips, custom samples or Audio Units. Only the instrument and notes transfer. Preview lasts up to 90 seconds including the final bar. Longer parts still import in full within project limits.

## Undo and redo

Finish recording or release the control you are dragging. The next undo applies to the active editor. Look at the name of the command in the Mac **Edit** menu before you use it.

Add a track, then choose **Edit → Undo Add tracks** (⌘Z) and **Redo Add tracks** (⇧⌘Z). On touch screens use the two arrows or the overflow menu. In Studio an undo restores the music, selected track, playhead and loop. A take, an accepted arrangement, a script or a Strudel write is one edit. Redo restores the accepted result without running the script or recording again.

### Check which history is active

History follows the active editor. Finish recording first. Each performance style, the current Studio session, a practice exercise, the open pedal graph and the Settings panel keep separate histories. Use Settings to undo a change to language, theme, tips, layout or WAV options. In Strudel use the draft arrows for draft operations and the system text commands for typing. Return to the arrangement to undo a write.

### Record and find your way back

- On a compact screen choose **Instruments**. When playback and recording are stopped, use **Focus** on the full-screen piano or strings to hide controls. Choose **Controls** to bring them back. Open the piano’s **More** (…) for key hints and practice.
- Stop recording to queue a recovery draft. Use the down-arrow save button to update the saved performance. **Studio** checks the draft before leaving. If saving fails, stay on the performance desk and retry. Reopening that style restores the draft first. To bring the whole song across, choose **Project → Copy current song from the performance desk**. This saves a version of the current project and opens the performance in its place. To record notes directly into the production project, use **Record → MIDI** or [record four bars with the project](#record-four-bars-with-the-project).
- Tap the bar number to jump to a bar or adjust zoom. On a narrow screen, extra track actions are under **More**.

> **Tip**  Each editor keeps up to 40 steps in memory. A new edit after undo clears that history’s redo branch. Save a version for a lasting checkpoint. Navigation, auditioning, hardware routing, live sound, file writes and external effects cannot be reversed with these commands.

## Connect an audio interface or MIDI keyboard

Standalone **Bunla Play** prepares the current sound when a MIDI keyboard connects. If every key feels late, compare direct wired playback with bus monitoring off in Bunla Audio.

1. On Mac, choose **Master → Audio output** on the production desk. Select the interface or keep the system default. This changes the app's stereo output without rewriting the system default. On iPhone and iPad, audio output follows the system route.
2. For a guitar or line input, open **Record → Audio**. Select the device, then **Separate mono** for individual tracks or **Stereo pair** for one linked track. On a MOTU M4, try IN 1 for guitar or IN 3–4 for a stereo line source. Extra channels labeled **Loopback** can carry sound from the computer. Check the driver's channel names before recording. Software monitoring sums to mono. The recorded stereo file keeps both channels.
3. On iPad or iPhone, open **Play instruments** and play. Bunla connects to the first available hardware input for notes, skipping DAW, ALV, MCU/HUI and DINTHRU ports. Leaving the stage or switching apps releases held notes and closes the connection. Return to the stage, even after restarting Bunla, to reconnect to the last working port and channel. If the keyboard is missing, Bunla waits for it.
4. On Mac or after tapping **Disconnect**, open **Play instruments → MIDI**. Select the note port (e.g. **KL Essential mk3 MIDI**) and **All** or a channel, then tap **Connect**. This resumes automatic connection on iPad and iPhone. With a five-pin cable, route keyboard MIDI OUT to interface MIDI IN and select the interface. Use **All notes off** to release stuck notes.
5. In **Record → MIDI**, select the instrument track, input and channel manually. Connect, record, stop and select **Add to project**. The recorder supports velocity, CC64 sustain, CC11 expression and pitch bend. Each track has one sustain curve. Use separate passes for independent pedal parts.

On Mac, run `"$BR" studio --devices` for a read-only inventory of channel names, sample rates and MIDI sources. See [MOTU's M Series manual](https://cdn-data.motu.com/manuals/usb-c-audio/M_Series_User_Guide.pdf) and [Apple MIDI Studio](https://support.apple.com/guide/audio-midi-setup/ams1001/mac) for cabling and device discovery. Connection tests cover enumeration and port setup. See [preview limitations](../RELEASE_NOTES.md#compatibility-and-limits) for hardware checks still pending.

## Turn a recorded melody into notes

Open **Record → Audio**. Select **Mic** for a USB or interface microphone, or **Guitar** for a pedal output. Confirm that the input meter responds to your playing. For stereo pedals use **Multi-in → Stereo pair**. A pedal's sound is already in the incoming signal. To keep a clean guitar track too, route a separate physical split to another input and use **Separate mono**.

1. Play one melody. Check peaks, stop and audition the WAV. Add it to the project. The first channel opens in **Audio**. On an existing audio track, select a clip and drag across the phrase.
2. Choose **Transcribe**. Tap a note or use the previous and next arrows. Compare **Original** and **Notes** from up to 350 ms before that note, for at most 30 seconds. Use **−** and **+** to correct a semitone. **Reset** restores that note and switches to piano if necessary. Pale notes have less stable pitch. Change the preview instrument if desired. A disabled voice cannot cover the whole pitch range.
3. **Add track** creates an editable melody beside the recording. Solo the track to compare. Edit in Notes, undo in one step or export MIDI or MusicXML. The project retains the original WAV. Cancel to keep just the WAV.

### If pitches are missing

Detection runs locally on selections of at least 80 ms. The stronger stereo channel is analyzed. Use a solo between E1 and E7, with minimal distortion, echo or accompaniment. This mode estimates pitch, timing and velocity. It does not separate chords, infer fingerings or produce exact notation for every ornament. A sustained note may need joining. If no stable notes are found, select a shorter, clearer phrase.

## Patch an app and an interface on Mac

Studio uses **Record → Audio → Audio routing**, Audio uses **Routing** (⌘1). Use one at a time. In 3.2 Previews 1–2, look for **Loopback → Blueprint**. Studio’s **Guided setup** records dry with a reference or splits two parts. Check the source app for double monitoring. Stop and **Review takes** before insertion. If disconnected, review the partial take before **Retry**.

1. Choose **Add source** and an interface. In **Input channels**, pick a bus and inputs. Pair adjacent inputs with **Stereo**, then click **Apply**. Use the waveform button for more interfaces, apps or **System audio**.
2. Mix guitar and keys together or choose **… → Add bus** to record separately. On a hardware card, edit **… → Input channels**. Audio also offers **… → Send to**. Drag cables or click both ends. Escape cancels. Select a cable to adjust or disconnect it.

Select a cable → **+ FX → Graph**, or open **Graph** in an app’s rack. Click **+** on any cable for a repeatable effect or **Blend** for a parallel path. Set the B percentage, then **Apply draft**. Use a separate monitor bus to record dry. Adjust or bypass live. Stop capture to change connections.

### Change what you hear

On macOS 14.2+, open **Mixer** (⌘2) in Audio or **App mixer** in Studio’s title menu. Audio remembers **List** or **Console**. Pin up to 32 apps with **+**. Page with the arrows. Choose a stereo pair and click **Route** at low volume. If the device or rate changes, pause before **Restore**. Speakers may play. For silence, choose the app’s output → **Audio path**. Check the pair, clock and signal before trims. Route again after relaunch. Routing a player uses System Audio Recording. Only add a microphone if you want to record it.

Open **… → Output settings**. Click the device name, add devices with **+**, drag to rank and click **Apply**. Check again if devices change. **Auto · Priority order** uses the first device with that pair per app. Switching pauses during capture. **Follow order for macOS output** also changes the system default. Pause private audio before switching, restoring or unplugging. Speakers may resume.

Under **Channels**, select a device. Click the chain below L/R to trim separately. The top chain links all channels and preserves level differences. Trims affect routed playback only. Recordings, sends and system volume stay unchanged.

Click EQ or **FX** for effects. **M** mutes and **S** solos. Double-click a console fader for 0 dB. **Master** limits each route separately. **System** follows the Mac volume keys where supported.

> **Important**  System audio can include alerts and calls. Check sources before recording. To capture one app, select it individually.

## Monitor and save a routed recording

On macOS 14.2+, trace players in **Overview** (⌘3). For private backing, choose headphones and leave it off the recording bus.

In either Mac app, route the player first. Wire it to a recording bus with **Monitor** off. Mixer levels, effects, mute and solo affect takes and sends. **Stop** keeps playback. **Restore** or a lost route ends the session. Stop independent capture before routing the same app.

1. In **Routing**, arm buses with **Record**. Monitor independent inputs via **Monitor output** or **Bus monitors** in Overview, or the bus headphone menu in Studio. Use outputs separate from inputs. Direct monitoring avoids the 80 ms buffer.
2. Play the source. Click **Record** in Overview or **Start** in Routing. Allow microphone access for hardware or system audio for active apps. Other sources may need Screen & System Audio Recording. Only audio is kept. Adjust levels, mute and pan live. Stop before rewiring. Loading presets never starts capture.
3. **Stop**, export each stereo 48 kHz WAV and listen before **Done** in Bunla Audio or **Clear** in Studio. **Add to project** inserts the set in one edit. Limits are eight buses, 128 cables and 96 MiB per session.

Time left reflects armed buses, project space and time after the cursor. At the limit, recording and sharing stop together. Review takes and confirm before sharing again. With **Record** off on every bus, monitoring and sharing have no recording deadline and save no WAV.

Input peaks precede gain and mute. **Silent** means all zeros. **No data** means no frames for half a second. Check cables. If sound doubles, use just one monitor path.

In Audio, **⌘W** stops capture and sharing. Playback and **Review takes** stay in the menu bar. **⌘Q** also restores apps and checks exports. Review, cancel or discard pending takes. Exported WAVs are kept.

Routing faders trim recordings and sends independently of playback. In Overview, Undo follows the last patch, player or master control edited. On iPad or iPhone use **Record → Audio** with the current input.

### Share one bus on Mac

Install the optional **Bunla Virtual Bus** driver. Select it in the receiving app. Connect mic and backing, excluding caller, interface returns and system mix. Choose **Virtual bus**, a bus and **Exclude return** for the receiver. Check sources, then **Start and share**. Other authorized apps can hear this input. **Stop** ends sharing.

## Edit a pedal blueprint

![Drag from an output on the right of a pedal to an input on the next pedal.](images/GraphWorkspace.png)

1. Select a track and open **Blueprint** in Studio. On the performance desk choose guitar, then **Pedals → Blueprint**. **Test** plays a short guitar chord through the chain. Use **Compare rigs** in Studio for your own material. On narrow screens, **Test**, **Add node**, **Undo** and **Done** stay visible. Look under **…** for zoom, routing and redo when those controls are hidden.
2. Drag the grid to pan. Press **Fit all** to see the chain. Below 100% zoom, tap a node to open it at editing size. Tap **Parameters** or its title for the three dials. Drag a dial vertically and double-tap to reset. Drag the title to move the node.
3. Drag an output to an input or tap the ports in sequence. Use the location menu to focus a distant node between taps. Tap a cable or use **Select cable** in that menu. Numbered endpoints distinguish identical pedals. Set gain from −60 to +12 dB, mute or cut the cable. On narrow screens open **Cable tools** beside the gain. Muted cables still count toward parallel mix normalization.
4. **Serial** rewires the current pedals and retains hand-placed positions. **Arrange** recalculates positions. Use **Undo** for a mistake, then **Done** to return. The window remembers the last manual view when the same nodes and positions reopen.

Inside a blueprint, **Test** plays the draft. Use the arrows to compare edits, then choose **Done** to record the net change in the parent project. Revert all changes before leaving to preserve its redo history. If the target track or project changed, the draft stays open for review.

## Compare two rigs in the mix

1. Select a guitar or audio track and choose **Project → Compare rigs**. The command is also in **Track** or **More**. Start in a bar where the track plays. The comparison covers up to four bars, ending earlier at the end of the song.
2. Pick two different built-in presets and press **Prepare comparison**. Play **Original**, **A** and **B** to hear the same passage with the backing. Each version uses the original instrument and recordings. The displayed gain matches listening levels for preview only.
3. Finish listening to the version you want, then choose **Keep A** or **Keep B**. This adds a rig scene on that track at the start of the passage. At the end, the previous chain resumes unless another scene already starts there. One undo restores the original. **Close** without keeping to leave the project unchanged.

The selected bars must be free of existing rig scenes, including at the start. Check mute, solo, levels and the notes or clips in the range. Use a project without Audio Units and a passage of at most 90 seconds. A silent or unchanged version cannot be kept. Prepare again after changing the project, track, playhead, start bar or presets.

### Listen for the attack

Hold a chord. Compare the pick attack and decay in each chain. Bring in the piano. Can you still hear it behind the guitar?

### Hear a parallel guitar in Web Studio

1. Open [Web Studio](https://bunla-studio.app/studio/?lang=en&fx=1). If a draft opens, export **Web JSON** first, then choose **Project → Parallel Canon in D → Open a copy**.
2. In **Mixer**, select **FX** on the **Split lead** guitar. Press **Play mix**. One path runs through overdrive and an amp, the other through chorus and delay. Both feed the reverb.
3. Select the cable from delay to reverb and press **Mute**. Listen for the change in the echoes, then **Undo**. Use **Test** for a short phrase or **Bypass** for the dry sound.
4. Drag from an output to an input to connect pedals. Choose up to 12 pedals from 13 types. The editor rejects feedback loops. A and B are temporary comparisons. Select the version to keep before leaving.

### Change the sound at a beat

Choose [Four guitar sounds](https://bunla-studio.app/studio/?lang=en&scenes=1) from **Project**. Listen at bars 3, 5 and 7. In **FX**, open the flag, choose a scene and change its preset. Pick a bar and beat, then **Add scene**. Try it in **Rooms** on return A.

## Balance two reverbs

Start with a short phrase that ends in silence. A plucked instrument works well because its attack and the following reflections are easy to distinguish.

### Set the space for one instrument

1. Select the piano in **Mixer**. Note its volume, then lower **Send A** and **Send B** to hear the dry signal.
2. In **Space**, check which reverb is assigned to each return. Raise **Send A** gradually. Stop when you can hear the room between two notes without losing the attack.
3. Raise **Send B** just enough to hear the longer decay, if that return has a longer setting. Return to the beginning of the phrase for each comparison.
4. Listen to the complete arrangement. If the melody loses definition, lower the send on that track before reducing the shared return. Changing the return affects every track that feeds it.

### Keep the last chord intact

A loop restarts at the bar line. To evaluate the final decay, turn off the loop and listen through the end. Under **Master → WAV tail**, leave enough time after the final bar and check the exported WAV.

> **Tip**  The native app can add up to 12 seconds of tail within the 15-minute render limit. Web Studio allows up to nine seconds automatically.

### Listen for changes in the web mixer

In the parallel example from chapter 20, open **Mixer** and choose **Expand mixer**. Each strip has a fader, pan, three bands of EQ and two sends. In **Rooms**, switch off each return in turn. Which one rings longer? In **Sidechain**, change **Depth** on **Bass** and listen for the dip when **Kit** plays.

Select **Split lead** and open **Automation → Pan**. Drag a point or enter its beat and value. Try **Hold**, **Linear** and **Smooth**, or use **Draw**. Other lanes cover volume, sends A and B, expression, pitch and sustain. A curve overrides the knob. Choose **Presets → Clear curve** to restore the fixed setting.

**Master → Analyze mix** renders the stereo mix with its tail. The report estimates integrated loudness and true peaks and shows sample peaks. The limiter follows sample peaks. Measure again after compression or **Apply gain**. You can undo the gain change.

## Save and export

### Keep an editable master

Save a version before replacing tracks. Choose **Export → Project JSON** to transfer the arrangement, recordings and mix to another installation. Reopen the exported copy and check the track count and the last bar before deleting any original material.

### Send a listening copy

1. Clear **Solo** and check the muted tracks. Play the loudest section and inspect the master meter.
2. Check the WAV output settings in **Master**. Export a stereo mix, then listen to the beginning and end of the file in another player.
3. For a musician who wants to edit notes, include MIDI or MusicXML. These formats do not reproduce the sound of your instruments and effects.

Stage exports mixes and individual tracks as 44.1 kHz, 16-bit WAV files. Each export reserves space for its audio up front. A longer or stereo bounce still needs more memory.

> **Important**  Project JSON can include entire source recordings, even audio outside visible cuts. Check the contents before sharing a project. Send a rendered mix if the recipient only needs to listen.

## Audition a phrase with AI Arrange

1. Open **Project → Demos → Jade Steps**. Choose **Project → Advanced →** [AI Arrange](images/Arrange.png), then **Zheng & erhu · 49–52**. Unchecked tracks and notes crossing the selection are locked.
2. Choose **More space** and press **Prepare alternatives**. A thins the guzheng. B moves the erhu into gaps in the flute line. The combined take has its own render because the parts share effects. Conflicting changes cannot be combined.
3. Inspect the note changes, loudness and true peak. Listen to the original and the takes. Monitoring only attenuates. WAV exports retain the measured levels. Finish playback or confirm listening to that exact WAV externally before **Keep this take**. One undo restores the source. **Discard all** leaves the project untouched.

### Check the destination tracks

Check the bars and tracks first. An empty circle marks an available track. A lock marks a track you cannot select. Type one positive request, such as “softer”, or leave the field empty to use the picker. If the app asks you to clarify, rephrase or choose **Clear text and use the picker**.

Set **Compare at bar**, select a take and press **Listen from this bar**. Switch takes and press it again. These short comparisons do not qualify a take for acceptance. Choose **Listen in full** for the take you want to keep, or listen to its exact exported WAV and confirm.

If preview is blocked, check mute, solo and faders. Remove Audio Units in a copy of the project. Try a phrase under 85 seconds to allow for the 90-second limit with context. A nearly silent take or one that matches the original audio sample for sample cannot be kept.

## Try an arrangement plug-in

Open **Project → Advanced → AI Arrange**, select bars and instrument tracks with notes, then expand **Arrangement plug-ins**. Try **Preview example · Chamber Pulse**. It accents every fourth onset starting with the first and softens and shortens alternating notes. Listen to the whole candidate and keep it, then undo once. The built-in example needs no installation.

To add a recipe, choose **Install JSON plug-in**. Use the switch to disable or re-enable it and **Remove** to uninstall it. Remove the old ID before replacing it. A kept take retains its notes. These recipes transform selected notes. For audio effects and instrument plug-ins use Audio Units. See [format and limits](Agent-Capabilities.md#arrangement-plug-ins).

### Choose how a request is processed

Local rules work offline. Optional requests can select space, call and response, a softer touch or a crescendo. On supported devices with an available Apple on-device model, opt in to classify the request text only. The app identifies the planner actually used.

On Mac, **Invite a local agent** opens a separate five-minute, one-proposal session. Any process under your account can read the authorized note data while it is open. The session cannot run scripts, play, save or apply. Keep full local control off during this handoff. See the [proposal protocol](../bunla-studio/references/production.md) and [evaluation plan](https://github.com/budlion/bunla-studio/issues/7).

## Turn a Strudel pattern into tracks

Open **Project → Advanced → Strudel workspace**. Try the included example. Set **Bar** to 1 and **cycles** to 2 in a project with at least eight quarter notes available.

```js
stack(
  note("d4 ~ [f#4 a4] <e4 g4>").s("piano"),
  s("bd [hh hh] sd hh")
)
```

1. Press **Preview**, then **Listen** with **Pattern** selected. The piano ends on E the first time and G the second. Each cycle spans four quarter notes in any meter. Omit `setcpm` to follow project tempo.
2. Select **Original** and press **Listen**. Switch to **Mix** and press **Listen** again. The first comparison renders both complete versions for the same passage and matches listening levels. Projects with Audio Units can still use **Pattern**. Check solo settings if the mix sounds unchanged.
3. To try another sound, type inside the quotes after `.s(` and choose a suggestion. Preview again after changing the draft, project, bar or cycle count. **Add tracks** inserts the previewed parts in one undoable step. The comparison is optional.
4. **Export → Pattern WAV** always saves the isolated parts. You can also export the draft, the last imported source or the project’s current notes. Keep project JSON for recordings, effects and mix settings.

> **Tip**  This example adds two layers. Previewing is temporary. Use **Add tracks** to hear them as part of your saved arrangement.

## Manage Strudel drafts

The [Strudel workspace](Strudel.md) fills the Studio window. Small Mac windows expand on entry and return to their previous size unless you resize or move them. On iPad, tap the four squares and search for Strudel. Use the side buttons to show the track list, local drafts or inspector. On Mac, use **Studio → Advanced → Strudel workspace**. After the first visit, **Strudel** and **Arrange** switch views in the same project (⇧⌘J). Returning stops the preview and leaves your music untouched.

Use the document button by the tabs to create, rename, import or export a draft. Each project can have eight local drafts. The editor remembers the active tab, selection, scroll position, bar and cycles on this device. Find text with ⌘F, step through matches with ⌘G or ⇧⌘G, jump to a line with ⌘L and preview silently with ⌘Return. **Listen** renders and plays the current draft. On touch screens, use the magnifying glass and line number. Export a draft before moving to another device.

### Update the parts you wrote

Older and imported drafts default to **New tracks** until you explicitly choose **Update linked** and preview. The editor remembers the last committed source, ordered track IDs, placement and cycles locally. Restoring an earlier project version can change these links even when the text looks identical.

**Update linked** applies a revised pattern to the most recently linked tracks. Keep the same start, cycles, layer count and instruments. If someone edited notes in that region, choose **New tracks** to preserve both takes. Adding a new set moves the link there. One undo restores the previous notes, source and link. To start from a compatible arrangement, choose **Copy from project notes**. This makes a separate draft. Save the complete project for its audio, automation, effects and mix.

The [supported subset](Strudel.md) reads patterns as data. Use 1–64 cycles within the song, up to 8,192 expanded notes and 90 seconds for an in-app preview. Files must be UTF-8 and at most 256 KiB. Above 32,768 UTF-16 units the editor switches to plain text. Suggestions pause beyond that position. Editing and validation still work. Current-note export requires mapped instruments, constant-tempo 4/4, up to 64 bars and 2,048 notes, with no audio clips or unsupported articulations.

## Pick a theme

Open **Bunla Studio → Settings** on Mac with **⌘,**. On iPhone or iPad choose **All tools → Settings**. Select the language, then open **Themes**. On the performance desk, use the palette button. These preferences stay on your device when you send someone a project.

New installations start in **Candy Purple**. Changing the theme updates the project title in Studio, on Stage and in Strudel. On Mac the title bar and Dock icon follow the theme. Finder keeps the purple icon. On iPhone or iPad, enable **Match Home Screen icon** if you want the icon to change too.

![Each white key has a colour and a fixed-do syllable.](images/CandyPurple.png)

Compare [Purple](images/CandyPurple.png), [Pink](images/CandyPink.png), [Blue](images/CandyBlue.png) and [Green](images/CandyGreen.png) using the same passage. Play C, D and E and follow the labels Do, Re and Mi. You can also choose [Classic](images/Mixer.png), [Celadon](images/Celadon.png), [Pink & White](images/Rose.png), [Blue & White](images/Sky.png) or [Green & White](images/Mint.png).

## Motion and direct control

On first playback the clock shows rendering progress, then the elapsed time in the same space. Press Space on Mac or tap Stop to cancel. The Stage count-in uses the same width as the beat counter.

The tools palette opens in place. Press **⇧⌘J** to move between the arrangement and Strudel. The editor keeps your draft and caret when you hide the file browser or inspector. In the pedal graph, grab the canvas during a zoom to take control immediately. Keys, faders, recording and the playhead follow your input and the audio clock.

On Mac, **Learning center**, **Loop**, **Project versions** and the **JavaScript editor** open over your arrangement. Press Escape or use the close or cancel button to return. The learning center keeps its own practice score. Recording and file dialogs still use system sheets. On iPad, use the close button on the sheet.

### Reduce motion

On the home page, **Web Studio** and **Open Web Studio** take turns lifting a gold note. In the editor, the note floats beside Play throughout playback, including loops. It disappears when the music stops. Turn on **Reduce Motion** in Accessibility settings to hide the notes. Buttons still change brightness when pressed. [Interaction checks](Interaction-Motion.md)

## Troubleshooting

### The browser is silent

Click **Play** once to let the browser start audio. Check the tab’s mute setting, your output device and the track’s **M** and **S** buttons. If the audio prompt offers **Render & listen**, select it to hear a rendered copy. WAV export remains available if live playback cannot start.

### The imported arrangement sounds different

Open the original in the native app. The web editor uses the first tempo and can simplify instruments. Keep the Mac project for audio recordings, impulse responses and Audio Units. For an exact listening copy, export WAV from the original.

### A project appears to be missing

Check the address and the browser profile you used. The web app, a downloaded HTML file and a local server can keep different drafts. Open **Project → My versions**. If you saved an external backup, choose **Project → Open file** and select your Web JSON.

### A recorded part is silent

Stop recording and check the source and channel. Confirm that the input meter responds. Clear Solo on other tracks. If you unplugged a keyboard, reconnect its note port in **Record → MIDI**.

> **Important**  If a save fails, keep the editor open and export a copy before reloading. Clearing site data may remove the only remaining copy.

## Build and run

Use a Mac with the full Xcode toolchain. The Xcode project, sample bank and scripts are checked in. A normal clone is enough. The largest file, `Art/Ensemble.dat`, is about 78 MiB.

```sh
git clone https://github.com/budlion/bunla-studio.git
cd bunla-studio
open Bunla.xcodeproj
```

Select **Bunla** for macOS or **BunlaMobile** for an iPhone or iPad simulator. For a physical device, select your signing team and a unique bundle identifier. XcodeGen is only needed when regenerating the project from [project.yml](../project.yml).

### Build on a local Mac

From a checkout you trust, run `./scripts/build-local.sh` for the Mac app, `./scripts/build-local.sh sim` for iOS Simulator, or `./scripts/build-local.sh both`. The script prints the path to each Debug app. It keeps Xcode’s DerivedData in a per-checkout temporary directory. To retain it across restarts, set `BANDROOM_DERIVED_DATA` to a private local directory. Keep the checkout and cache outside cloud-synced folders for faster builds.

This command runs on demand and does not register a GitHub runner. Public pull requests run on GitHub-hosted machines. Use the [release process](RELEASING.md) for clean builds, offline audio checks and unsigned archives.

## Render a project from the terminal

Run these commands from the repository root on macOS. Each export requires a new destination. Omitting `--out` validates the project and prints a change summary without writing a mix.

```sh
xcodebuild -quiet -project Bunla.xcodeproj -scheme Bunla \
  -configuration Release -destination 'platform=macOS' \
  -derivedDataPath "$PWD/build" CODE_SIGN_IDENTITY=- build

export BUNLA_BIN="$PWD/build/Build/Products/Release/Bunla.app/Contents/MacOS/Bunla"
BR="$PWD/bunla-studio/scripts/bunla"
"$BR" studio --from demo
"$BR" studio --from demo --rate 48000 --bits 24 --out exports/jiangyue
"$BR" studio --from demo --only mix --tail 3 --out exports/listen
"$BR" studio --from canon --js Examples/Twin.js --stems 1,7 --out exports/twin
```

Open `mix.wav` to listen or load `project.json` to keep editing. The default export also includes a JSON report, MIDI, MusicXML and printable HTML scores. Track exports keep the channel and master processing, so summing them will not necessarily recreate the mix.

For a listening copy, `--only mix` creates just `mix.wav`. Use **Master → WAV tail** or `--tail` to let effects decay for up to 12 seconds after the final bar, within the 15-minute limit. With `--only audio` the folder also contains the editable project, including embedded media.

For remixing, run `"$BR" studio --from rock --only audio --remix --tail 3 --out exports/remix`. The `remix/` subdirectory includes aligned stereo 44.1 kHz float32 dry stems, shared A/B wet returns, a pre-master reference and a manifest. Sum the dry files and both returns at unity gain to compare with the reference. Do not include the reference or mastered mix in the sum. Use a new destination. The project and manifest can include private material.

## Write your own part

To slow a four-bar phrase from 96 to 72 BPM, use **Meter & Tempo → Tempo ramp** or call `studio.tempoRamp(0, 4, 96, 72)`. It keeps the meters and markers in place.

Save this snippet as `phrase.js` and run `"$BR" studio --from blank --js phrase.js --out exports/phrase`. Track indices and bar numbers start at zero. One beat in the API always means a quarter note.

```js
score.title = "Two voices"
studio.bar(0, 72, 84, 4, 4)
studio.note(0, [50, 57, 66], 0, 3, 70)
const violin = studio.add("Violin", "Answer")
for (const [i, key] of [69, 71, 74].entries()) {
  studio.note(violin, key, 1 + i / 3, 1 / 3, 84, "legato")
}
studio.curve(violin, "expression", [[0, 0.45], [3, 1]], "smooth")
```

### Render a Strudel part

Save the [piano and drum pattern](#turn-a-strudel-pattern-into-tracks) as `phrase.strudel`. Try either command with a fresh output folder. The second starts at bar 5 because the CLI counts from zero.

```sh
"$BR" studio --from phrase.strudel --cycles 2 --only mix --out exports/pattern
"$BR" studio --from project.json --strudel phrase.strudel --start-bar 4 --cycles 2 --only project --out exports/layered
```

## How the audio travels

The production desk renders before playback and caches the result. Editing invalidates that cache. The performance desk handles live playing in its own session. Projects can contain up to 96 tracks, 512 bars, 100,000 notes and 15 minutes of material, subject to memory and the 180 MiB media budget.

| Stage | Implementation |
| --- | --- |
| Project and timing | [Opus](../Sources/Opus.swift) separates instrument selection from track identity. Tempo ramps, meter changes and fractional beats map to seconds through BeatClock3. |
| Sound and effects | [Render3](../Sources/Render3.swift) combines internal voices or an AU instrument with audio regions. Each channel has a [pedal graph](../Sources/Routing.swift), EQ and an optional AU effect. |
| Mix and master | Seven automation lanes, a sidechain detector and two reverb returns feed [Master3](../Sources/Master3.swift). The internal rate is 44.1 kHz. WAV output supports 44.1, 48 and 96 kHz, with 16-bit or 24-bit PCM and 32-bit float. |
| Capture and exchange | [Devices3](../Sources/Devices3.swift) handles MIDI and audio input. [Exchange3](../Sources/Exchange3.swift) handles SMF 0/1 with PPQ timing and uncompressed score-partwise MusicXML. |
| Storage and automation | [Desk3](../Sources/Desk3.swift) manages revisions, undo and recovery. [Bridge3](../Sources/Bridge3.swift) applies bounded data edits to the open session. |

### Script references

- [Two guitars and a piano](../Examples/duet.js) uses two different pedal presets and a meter change.
- [Production scripting reference in Chinese](../bunla-studio/references/production.md) documents sample layers, wet sends, control points and revision checks. Run `"$BR" studio --help` for CLI options.
- [Agent skill](../bunla-studio/SKILL.md) includes examples and a launcher. Offline operation requires no socket. Live control is opt-in and limited to the same macOS user. Read `studioStatus`, preview with `studioPreview`, then submit the same edits and revision with `studioApply`.

## Scope and verification

Run `./scripts/verify.sh --with-ios` for the [CI checks](RELEASING.md), including macOS and simulator builds, a 96-track export, malformed input tests, score round trips and DSP tests. See [CONTRIBUTING.md](../CONTRIBUTING.md) for individual checks.

**Device status.** Offline rendering is tested. Default and built-in audio output timed out on the development Mac, including a separate test with the system player. Physical recording, keyboard latency, third-party Audio Units and iOS device playback still need hardware validation. The built-in samples use one recorded velocity layer per root note.

### Continuous delivery

The private [CI runner](RELEASING.md) gives maintainers stress reports, local builds, the iOS Simulator and an offline kit. Use [Releases](https://github.com/budlion/bunla-studio/releases) for the notarized Mac ZIP. The simulator build cannot run on a physical iPhone. See the [release guide](RELEASING.md) to check downloads.

### Licensing

The original code, documentation and artwork are licensed under the [Apache License, Version 2.0](../LICENSE). Section 3 covers the patent grant. See [NOTICE](../NOTICE) for attribution. See [third-party notices](../THIRD_PARTY_NOTICES.md) for the FluidR3-derived bank, the recorded instruments, the Detmold impulse response, abcjs, sprintf and Acorn. Preserve their credits when redistributing the assets. The reference handbook and its extracted artwork are excluded.

## Live Score

Open PDF, MIDI or MusicXML in Play’s **Score** or Studio’s **Live score**. Select a part. In **Options → Edit imported score**, tap a note to change pitch, duration or rest. Undo is local to this preview. Studio can add the corrected part as a new track.

Search **Repertoire** for 200 offline melodies, graded for piano and guitar. **Continue** recalls each piece’s bar, instrument, speed and loop, paused. × clears just that piece.

In Play, **Options → Open in Studio** shares a practice code. For your own performance, record in free play and choose **Save take**. Open it in Studio’s score importer or Web Studio’s project picker. Choose a start bar and confirm. Undo removes the track.

### Playback and practice

In **Listen**, tap the bottom-right guide to switch between **Steady line** and **Three trails** during playback. Options saves the guide and Candy Purple or Mist Blue locally. Tap a part at left to highlight it. The list below reaches later parts.

**Score** keeps a simple position line. In **Practice**, choose a part and tap **Piano** or **Guitar** to switch surfaces. Mint marks the current note, violet the next. Tap the layers button or press **N** to change note names. Guitar positions are suggestions unless the file supplies matching string and fret numbers.

**Wait for me** advances after all pitches in the chord arrive by touch or MIDI. Tap it to switch to **Follow**, then press Play. Set first and last bars in **A–B loop** or repeat one or two bars. Standalone previews use the first tempo. Complex notation may differ from the original.

### Compare a PDF with the transcription

Open the original PDF (up to 32 MiB). Turn pages with the arrows or swipe when fitted. Use **+** and **−** to zoom. Tap the percentage to fit the page again.

If **Recognize** appears on Mac, it sends a temporary copy to the separately installed [Audiveris](https://github.com/Audiveris/audiveris) on this Mac. Otherwise, open the PDF in Audiveris on a computer, export MusicXML, then use **Link score** in Bunla. Select a single .mxl, .musicxml or .xml file (up to 8 MiB). This works in the browser, Play for Mac, iPad and iPhone too.

**Compare** shows both versions. Check pitches, rhythms and parts against **PDF** before practicing. Choose **Live** for the animated score. PDF page turns are manual. If recognition fails, the original stays open. Use **Relink** to select a corrected file. Keep both files on your device. Closing the reader ends the comparison.
