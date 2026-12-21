# Bunla Studio guide

Bunla Studio keeps your project library, lessons, drafts, plug-ins and chosen skin. New installs start in Candy Purple. Screenshots and PDFs from December 19, 2026 and earlier may still show the former name, Bandroom.

[Home](../README.md) · [Simplified Chinese](Getting-Started.zh-CN.md) · [Release notes](../RELEASE_NOTES.md) · [Development roadmap](https://github.com/budlion/bunla-studio/issues/1)

**Browser edition.** [Start Web Studio](https://bunla-studio.app/studio.html?lang=en). Select the keyboard badge in the site header, choose **Web Studio** beside the Mac download, or finish a duet and edit a copy. Select **Add track**, search for an instrument in English or Chinese and listen to the preview. The 40 sounds include recorded and synthesized voices. The first eight bars of the Canon make a short listening exercise. Solo the guzheng, then try the same notes on erhu. Wait for **Offline ready** before disconnecting. The cloud menu also offers a single HTML file and a local server ZIP. Export Web JSON to transfer your mix between browsers or sites. Choose Bunla v3 JSON to continue on Mac. Audio tracks, plug-ins and tempo changes can be simplified on import. Keep the original project. For microphone recordings, plug-ins and system audio routing, use the Mac app.

**Mix the band.** Open **Project → Parallel Canon in D** and confirm **Open a copy**. In [Mixer](https://bunla-studio.app/studio/?lang=en&mix=1), select the guitar and open **FX**. Play the mix. The upper path adds drive and an amp. The lower path adds chorus and delay. Select one cable and mute it. Listen for the change, then undo once. Open **Rooms** to compare two spaces. In **Sidechain**, the kit triggers a brief dip in the bass. The corner button expands the console.

Use **Automation** to draw a pan move. Drag one point or set its beat and value. Choose hold for a step, linear for a ramp or smooth for a softer transition. The seven lanes cover volume, pan, sends A and B, expression, pitch and sustain. A curve takes precedence over its static control. Clear it to use the knob again.

Under **Master**, choose **Analyze mix**. The report measures a stereo render including its tail. Applying a suggested gain changes the project and can be undone. Recheck the result after compression. Live meters show sample peaks. The report also estimates intersample peaks at four times the sample rate. Use Web JSON to retain the exact web mix. For impulse responses, Audio Units and timed rig or room changes, keep the Mac project.

**Playing on Stage.** Choose [Stage](https://bunla-studio.app/studio/?lang=en&stage=1) beside **Keys**. On a fresh project the link opens the guzheng in the Canon. With an existing draft, it keeps the music and selects a guzheng if available. Try a sweep near the bridge. On guitar, hold a fret and strum over the sound hole. Play the pads of the kit, move the accordion bellows or turn on two keyboard rows. The hint below each instrument explains the gesture. Expand the instrument with the corner button and use the track menu to switch parts.

Choose **Record**, play, then press **Stop**. Open **Notes** to adjust the timing or velocity. Undo removes the take in one step. The score stores notes snapped to sixteenths. Continuous bow motion and breath curves are not stored. In a compatible browser, choose **MIDI** to allow input from a controller. Leaving Stage ends the connection. No controller is required.

**Mac updates.** Install 3.2.0 Preview 2 or later once. Open **Bunla Studio → Check for Updates** to pick a channel and set your checking and download preferences. Preview builds start on the preview channel. Stable can be empty until a stable version ships. The app checks the file size and SHA-256 digest of the downloaded ZIP. For an unsigned preview, use Finder to extract the ZIP. Save your work and quit before replacing the old app. Keep the previous copy until you have opened your projects successfully. macOS may prevent an unsigned app from launching. The iOS Simulator package has no Mac updater.

Press **Space** to play or stop a project on the Mac. Choose **Project → Settings → Language** in Studio. The production desk and the performance desk keep separate projects. On a wide window, the number under BUNLA shows the installed app version.

[Play and arrange](#play-and-arrange) · [Record four bars](#record-four-bars-with-the-project) · [Compare rigs](#compare-two-rigs-in-the-mix) · [Strudel](#turn-a-strudel-pattern-into-tracks) · [Audio and MIDI](#connect-an-audio-interface-or-midi-keyboard) · [Themes](#pick-a-theme) · [Terminal](#render-a-project-from-the-terminal) · [Audio engine](#how-the-audio-travels)

[User guide in English](pdf/Bunla-Studio-Guide-en.pdf) · [User guide in Chinese](pdf/Bunla-Studio-Guide-zh-CN.pdf) · [Architecture report in Chinese](pdf/Bandroom-Studio-Architecture-zh-CN.pdf)

Both PDF guides use the same page numbers. Start on page 3 to export your first mix, page 10 to route two guitars, page 12 to blend room and hall reverb, or page 17 to preview and apply agent edits. The architecture report covers project data, timing, signal flow, recovery and test coverage.

Studio 3.2 runs on Apple silicon Macs with macOS 14 or later, and on iOS or iPadOS 17 or later. Use a native arm64 terminal for the Mac command line. Builds made with Xcode 26 keep the audio connection and playback methods available in that SDK. With Xcode 27 and system version 27 or later, Bunla selects the newer methods automatically. No project conversion or audio setting is required. Existing projects keep the same format. On iPad the Strudel editor restores its selection using the native text cursor. On Mac, paths containing spaces or a percent sign can be passed to the CLI in quotes. The PDF guides and screenshots in the 2026-12-18 repository snapshot show earlier controls. Follow the steps below for the current workspace, recording and previews.

## Find a tool

In Studio, open **All tools** (the four squares on a compact screen). Search in either language. For example, “reverb” finds **Space**, “MIDI” finds recording and file tools, and “Strudel” finds the workspace from either page. An unavailable tool explains what it needs. Select a guitar or audio track to compare rigs.

- The Mac **Studio** menu follows the app language and current track. Effects are grouped together. Insert take appears only when a take is ready. Use **All tools** for Loop, Import audio and Versions. macOS supplies the language for system commands.
- **Mac** — Open the **Studio** menu or press **⌘K**. Use **Bunla Studio → Settings** (**⌘,**) for language, themes, tips, track density, mixer width and the current session’s output and WAV settings. The output controls also appear in **Master**.
- **iPad and iPhone** — Tap **All tools → Settings** or **Project → Settings**. The directory scrolls and adapts to rotation and Split View. The four squares stay in the top row when the window is short. No external keyboard is required.
- **Try a tip** — Tap the light bulb beside the track name for one thing to listen for. The suggestion follows the editor. Hide it with **Hide tips** or the × in the directory. To bring it back, turn on **Show tips for the current tool** in Settings.
- **Advanced** — Use **Advanced** at the top of All tools for Strudel, JavaScript and AI Arrange. Select **Essentials** to return. On Mac a long list has a draggable scrollbar beside the grid. Drag the thumb or use the trackpad. The header and search field stay in place. The Studio menu remains active while the directory is open. The same three tools are under **Project → Advanced**. On Mac this submenu also holds local agent control. Opening the directory does not start an agent.

The 3.0.0 download uses the older header with separate language and theme controls. Its script editor is directly under **Project**. Its **AI Arrange** button is in the toolbar.

## Practice without changing a project

These instructions cover the current source build. The public 3.2 Preview 1 and the December 18 PDF guides predate the in-app duet. With that preview, try [A little duet in a browser](https://budlion.github.io/bunla-studio/duet.html?lang=en), select **Save duet · JSON**, save your present project and use **All tools → Open project** to open Bunla-Duet.json. No microphone is needed. Save before reloading the page.

Choose **Learn** (the book on a narrow screen), **Project → Learning center**, or **⇧⌘L** on Mac. On first use the app follows the first preferred language, Chinese for Chinese and English otherwise. Your own choice takes precedence.

### Play with a partner

1. Open **A little duet**. On a new desk with enough room, you can also use the invitation or dismiss it. Count along with **Hear four beats**. To choose quietly, turn off automatic playback with the speaker button. Play still works when you ask for it.
2. Pick Do, Fa or a rest on beat three. Listen to **Original** and your choice. Press **Add a reply**, trade places and let your partner choose the last beat. A rest can be the answer.
3. Press **Play my duet**. Point to the moment the guzheng answers the piano. Try two pianos and compare. **Change ending**, Undo and Redo work inside the duet.
4. Press **Save a copy**. To keep arranging, confirm **Open in Studio**. There are [four more games and a printable page](Family-Music.md) for pairs and groups.

### Follow a sound through sixteen lessons

Choose **Start**, **For this tool** when offered, or any lesson. **Next practice** reopens a fresh exercise. Each four-bar score has piano and nylon guitar. Completed checks and the last lesson are shared locally on this device. Earlier checks survive the new order.

| Stage | Try these four things |
| --- | --- |
| Hear the pulse | Count one bar. Solo the guitar and play one bar. Change piano voice and play one bar. Slow bar 1 with Constant. |
| Play an answer | Undo the extra note. Add a note on beat 3 of bar 1 with C4, D4 or the grid. Record a four-bar response. Lower the guitar fader. |
| Shape the sound | Pan the guitar right. Adjust piano send A. Draw two volume points at different times and heights. Lower master gain. |
| Studio explorations | Turn an existing pedal knob. Compare and keep a rig. Add a Strudel rhythm. Prepare Chamber Pulse and listen to the full variation. |

**Keep original** and **Keep variation** both count after that audition. Keeping the original leaves the notes and history alone. Try **Show hint**, compare **Original** with **Play**, and try the Studio shortcut after closing Learn. Listening checks require working audio output. They check playback, never your hearing. **Restart** starts fresh. **Next lesson** finds the first unfinished exercise.

**Save a copy** keeps a separate local score in **Learn → My pieces**. Edited exercises prompt before leaving, restarting or advancing. A checkmark by itself never stores your music. Each confirmed opening creates a new project identity and preserves a version of the current project. Undo once to return. If a save fails, stay in the exercise and try again. Other users of the same device can see these copies. Spaces, Unicode and percent signs in the library path are supported. My pieces reads only its own folder.

### Echo a piano phrase

Choose **Ear practice** in Learn or **All tools → Play and practice**. Search for “piano echo” to find it. Stop recording and playback first. Echo three to five notes, change the last note or rest, and compare endings. Use **Export MIDI** before starting over, changing length or octave, or quitting. When leaving with an unexported ending you can export, discard or keep practicing. After export, tap back again. **Learn** or **Studio** returns to the entry point. If you started on Stage, **Done** returns to the instrument.

## Try an arrangement plug-in

Open **Project → Advanced → AI Arrange**, select bars and instrument tracks with notes, then expand **Arrangement plug-ins**. Try **Preview example · Chamber Pulse**. It accents every fourth onset starting with the first and softens and shortens alternating notes. Listen to the whole candidate and keep it, then undo once. The built-in example needs no installation.

To add a recipe, choose **Install JSON plug-in**. Use the switch to disable or re-enable it and **Remove** to uninstall it. Remove the old ID before replacing it. A kept take retains its notes. These recipes transform selected notes. For audio effects and instrument plug-ins use Audio Units. See [format and limits](Agent-Capabilities.md#arrangement-plug-ins).

## Listen and explore

These 30-second excerpts were rendered locally with the included sounds. Open the matching project to follow each part of Pachelbel’s Canon in D.

| Arrangement | Listen | What to try |
| --- | --- | --- |
| [Jiangyue](../Examples/Canon-Jiangyue.json) | [Chamber and Chinese instruments](audio/Jiangyue.mp3) | At bar 25, solo the guzheng. Bring back the erhu and listen to the space between them. |
| [Twin Echoes](../Examples/Canon-Twin.json) | [Rock ensemble](audio/Twin.mp3) | Mute both rhythm guitars. Compare the leads and their rig changes. |
| [Three Violins](../Examples/Canon-Classical.json) | [Classical](audio/Classical.mp3) | Follow the violin entries in bars 3, 5 and 7. Jump to bar 19 for the excerpt. |

Play with a computer keyboard or touch controls on the [performance desk](images/Stage.png). Choose from ten keyboard voices including concert grand, bright grand and electric pianos, or try accordion, harmonica, pipa, erhu and guzheng. On the production desk you can layer several tracks of the same instrument, each with its own [pedal routing](images/BlueprintEN.png) and [automation](images/Automation.png).

Choose piano on the performance desk and enable [Key hints](images/PianoHints.png) to see physical key labels. Use Z and X to change the computer keyboard octave. K and Q play the same note.

With very large text, the bar picker can show the number alone. Tap it to jump to another bar. Tap the status or info button beside the selected track to read the full meter values and messages.

## Record into an arrangement

### Record four bars with the project

1. In Studio, place the playhead in the first bar of the phrase. Leave four full bars in the project. An active **Loop** takes priority and must span exactly four bars. For example, set a loop over bars 19–22.
2. Open **Record → 4-bar take**. Pick a sound under **New track** and choose **On-screen keys** or a MIDI input. Use **−** and **+** to change octaves before recording. The screen keys also work with MIDI connected.
3. Press **Record**. Wait for one bar of clicks at the starting meter and tempo. Notes played during the count-in are ignored. The backing follows the project tempo map. MIDI velocity and sustain affect the recorded notes. Held notes end at the last barline. Use **Stop** to finish early.
4. Press **Listen** to hear the new part with the backing. Let it finish to enable **Insert track**. **Retry** starts a fresh pass and **Discard** clears the take. Only insertion changes the project. One undo removes the new track.

If other tracks are soloed, the new track joins the solo group. If the project, selected track, playhead or loop changes, reopen **Record** to start again. Use **MIDI** to overdub an existing track or **Audio** for a microphone or interface. Finish or discard pending recordings there before starting a four-bar take.

### Bring in a performance from the other desk

1. Move the playhead to the entry point. Select **Play instruments**, record a phrase and stop. Return to **Studio**.
2. Choose **Insert take** at the bottom or **Project → Insert take on new tracks**. Choose **Cursor** or **Bar start**, then **Add tracks**. The original parts stay in place. One undo removes the insert and any extra bars. Play another take only after inserting the one you want. [Timing and recovery](Take-Transfer.md)

Switching to an instrument queues the current project for saving. Backgrounding the app flushes pending work even on the performance desk. A manual version remains useful before a long recording session.

Use [capabilities and comparisons](Agent-Capabilities.md) to check what an agent can do, interpret a request in English or Chinese and audition two proposals offline. A preview never grants permission to apply it.

### Move between desks

From the Mac performance desk, choose **Studio → Editors → Notes** to return directly to the piano roll. Finish recording or close the active dialog first. If the recovery save fails, the performance stays open. When replacing an arrangement, Studio archives the previous project first. A write failure or a new edit while saving cancels the switch.

Inside a blueprint, **Test** plays the draft. Use the arrows to compare edits, then choose **Done** to record the net change in the parent project. Revert all changes before leaving to preserve its redo history. If the target track or project changed, the draft stays open for review.

## Undo and redo

Release a control before undoing. The active editor owns the next undo. Stage, a lesson, a text field and the arrangement each have a separate history. Undo in a lesson also clears its current preview. Finish or dismiss a panel to return to the exercise.

Add a track, then choose **Edit → Undo Add tracks** (⌘Z) and **Redo Add tracks** (⇧⌘Z). On touch screens use the two arrows or the overflow menu. In Studio an undo restores the music, selected track, playhead and loop. A take, an accepted arrangement, a script or a Strudel write is one edit. Redo restores the accepted result without running the script or recording again.

History follows the active editor. Finish recording first. Each performance style, the current Studio session, a practice exercise, the open pedal graph and the Settings panel keep separate histories. Use Settings to undo a change to language, theme, tips, layout or WAV options. In Strudel use the draft arrows for draft operations and the system text commands for typing. Return to the arrangement to undo a write.

Keep up to 40 steps in memory per history. A new edit after undo clears that history’s redo branch. Save a version for a lasting checkpoint. Navigation, auditioning, hardware routing, live sound, file writes and external effects cannot be reversed with these commands.

## Motion and direct control

On first playback the clock shows rendering progress, then the elapsed time in the same space. Press Space on Mac or tap Stop to cancel. The Stage count-in uses the same width as the beat counter.

The tools palette opens in place. Press **⇧⌘J** to move between the arrangement and Strudel. The editor keeps your draft and caret when you hide the file browser or inspector. In the pedal graph, grab the canvas during a zoom to take control immediately. Keys, faders, recording and the playhead follow your input and the audio clock.

On Mac, **Learning center**, **Loop**, **Project versions** and the **JavaScript editor** open over your arrangement. Press Escape or use the close or cancel button to return. The learning center keeps its own practice score. Recording and file dialogs still use system sheets. On iPad, use the close button on the sheet.

Tool panels take slightly longer to open than to close. You can reverse direction while a panel is moving. Changing a waveform clip or automation lane blends the drawing in place. Fold the editor, open a Strudel side panel or reveal a lesson hint to see which part of the screen changed. A mixer handle lifts when you grab it. The value follows the pointer. After a successful undo or redo, the corresponding visible arrow responds even when you used ⌘Z or ⇧⌘Z.

For immediate transitions, enable **Reduce Motion** in Accessibility settings on Mac or iPad. Pressed buttons still change brightness. [Interaction checks](Interaction-Motion.md) cover both settings.

## Play and arrange

Stage exports mixes and individual tracks as 44.1 kHz, 16-bit WAV files. Each export reserves space for its audio up front. A longer or stereo bounce still needs more memory.

Choose **Play instruments** at the top right or under **Tone & FX**. You land on the instrument itself. Use **Library** to change instruments, **Studio** to return and the diagonal arrows to show the timeline. The performance desk has its own song. If the production instrument is already in that song it is selected automatically.

- **Piano → Double** starts with [large keys](images/LargeKeys.png). Each row covers an octave and both rows include the middle pitch. Use the octave arrows to reach all 88 notes. **Smaller** shows 48 notes or, with 1,716 usable points, all 88. **Larger** restores the 25-note range. Single and double rows remember their key sizes independently.
- **Piano** → **Practice** plays a three- to five-note phrase. Answer by pitch, ask for a hint, try it an octave higher or change the ending. Listen to both endings or export the answer as MIDI. Practice stays in memory. Pitch order determines completion. The demo never counts as an answer.
- **Practice → Length / BPM → Note timing hints** is optional. Release each key before the next note. Sustained sound can continue under the pedal. The first correct note sets a reference. Each new gap is compared to one quarter note at 80 BPM (750 ms) or 60 BPM (1,000 ms). A difference within 10% counts as close. A wrong note, different input, tempo change, demonstration or gap longer than two beats restarts the comparison. It cannot measure whether you entered early against a backing track. Exit practice to turn it off.
- **Notes → Scale** starts off. Choose **Follow key signature** to use the most recent key declaration at each bar, including changes within the page. For a piece without a key, choose a tonic under Major, Natural minor, Major pentatonic or Minor pentatonic. Try D major pentatonic for guzheng or A minor pentatonic for guitar. A diamond marks the tonic and a dot marks another scale tone. Paging keeps the selected note’s original key in the inspector. Changing tracks resets the guide. The guide leaves every pitch playable, saves no score changes and is absent on drum and audio tracks.
- **Blueprint** opens the selected track’s pedal graph. [Edit a chain](#edit-a-pedal-blueprint) or [compare two presets on the same passage](#compare-two-rigs-in-the-mix).
- **Notes → Bar edits** previews multi-track quantization, repeats and key changes. Repeats require equal beat lengths and copy whole notes with new IDs. Audio, automation and crossing sustains stay put. MIDI and MusicXML preserve major/minor declarations at barlines.
- **Loop** repeats a bar range from the cached mix, with a hard cut and no overlapping tails. Edits clear the loop. Exports keep the entire song. **Versions** shows project and backup sizes.

### Arrange across a wide screen

Choose **Notes** and select a part. Click the active tab again to hide or restore the editor. The chevron beside **Layout** does the same. Look under **More tools** or **More** for hidden tabs. Use these controls to change the view without editing the project.

| Task | Control |
| --- | --- |
| See the whole arrangement | Hide the editor with **⌘E** on Mac. Open the bar number and choose **Fit song** to see the full timeline. |
| Give the editor more room | Drag the handle in the tab row, or adjust **Editor height** with VoiceOver. Double-click the handle or use **Layout → Reset height** for automatic sizing. Narrow, desktop and panoramic windows remember separate heights. |
| Work on one part | Choose **Layout → Maximize editor** and return with **Show tracks**. On Mac, **⇧⌘E** switches between them. |
| Fit more tracks or channels on Mac | Turn on **Layout → Compact tracks** for 32-point rows. The **Slim mixer strips** option keeps the fader, pan, mute and solo at hand. Use **Details** for EQ, sends and sidechain, or turn off slim strips for full channels. |

On wide screens, **Split mixer** places the channels beside the editor. This option appears at 1,500 × 640 usable points or larger with an aspect ratio of at least 2.05. Choose **Single pane** to reclaim the width. **Tone & FX** adapts to its own available width. Below 600 points choose **Play**, **Samples** or **Scenes**. From 600 to 867 points the performance controls stay on the left. At 868 points all three sections appear together.

On a narrow touch screen, tap a track name, then use **M** or **S** above the ruler to mute or solo that track. On a short landscape screen, switch between **Tracks** and **Editor** in the top row. The **Editor** menu also has **Select track**. Swipe across the note tools for additional commands.

### Make room for keys and strings

Small screens default to double rows. Choose **Single** or **Double**, or open the row button’s context menu and choose **Auto**. On a wide piano, the tone dials move out of the way if hiding them makes all 88 keys fit. Use **Tone** to edit them or the pin button **Pin tone dials** to keep them beside the keys.

In **Play instruments**, select Harp, Guqin or Guzheng. **Keys** gives you the chromatic range. **Strings** returns to the instrument. On small screens look in **More**.

- **Concert harp**. Brush sideways across the sounding lengths. The 47 natural strings run from C1 to G7. C is red and F is blue. Magnify for a two-octave window, then change octave to move it. The foot pedals are decorative.
- **Guzheng**. Sweep up or down near the right bridge to reach all 21 strings in D pentatonic. Try a slower return sweep for a softer attack.
- **Guqin**. Play the seven open strings on the right. Tap the marked +5, +7 or +12 stops on the left. On a multitouch screen, keep a stop pressed and pluck the same string on the right to repeat the stopped note.
- **Guitar and bass**. Tap a fret or brush the body. On a multitouch screen, keep the fret down and pick the same string above it. A wide guitar shows up to 24 frets. On a short display, **Pedals** opens separately for guitar.

Stroke direction, speed and position affect the visible motion. Reduce Motion uses contact color. The animation slows the vibrations so you can follow them. Recorded pitches and MIDI light a matching string when available. When several fingerings share a pitch, playback may choose an open string.

### Edit a pedal blueprint

1. Select a track and open **Blueprint** in Studio. On the performance desk choose guitar, then **Pedals → Blueprint**. **Test** plays a short guitar chord through the chain. Use **Compare rigs** in Studio for your own material. On narrow screens, **Test**, **Add node**, **Undo** and **Done** stay visible. Look under **…** for zoom, routing and redo when those controls are hidden.
2. Drag the grid to pan. Press **Fit all** to see the chain. Below 100% zoom, tap a node to open it at editing size. Tap **Parameters** or its title for the three dials. Drag a dial vertically and double-tap to reset. Drag the title to move the node.
3. Drag an output to an input or tap the ports in sequence. Use the location menu to focus a distant node between taps. Tap a cable or use **Select cable** in that menu. Numbered endpoints distinguish identical pedals. Set gain from −60 to +12 dB, mute or cut the cable. On narrow screens open **Cable tools** beside the gain. Muted cables still count toward parallel mix normalization.
4. **Serial** rewires the current pedals and retains hand-placed positions. **Arrange** recalculates positions. Use **Undo** for a mistake, then **Done** to return. The window remembers the last manual view when the same nodes and positions reopen.

### Compare two rigs in the mix

1. Select a guitar or audio track and choose **Project → Compare rigs**. The command is also in **Track** or **More**. Start in a bar where the track plays. The comparison covers up to four bars, ending earlier at the end of the song.
2. Pick two different built-in presets and press **Prepare comparison**. Play **Original**, **A** and **B** to hear the same passage with the backing. Each version uses the original instrument and recordings. The displayed gain matches listening levels for preview only.
3. Finish listening to the version you want, then choose **Keep A** or **Keep B**. This adds a rig scene on that track at the start of the passage. At the end, the previous chain resumes unless another scene already starts there. One undo restores the original. **Close** without keeping to leave the project unchanged.

The selected bars must be free of existing rig scenes, including at the start. Check mute, solo, levels and the notes or clips in the range. Use a project without Audio Units and a passage of at most 90 seconds. A silent or unchanged version cannot be kept. Prepare again after changing the project, track, playhead, start bar or presets.

### Record and find your way back

- On a compact screen choose **Instruments**. When playback and recording are stopped, use **Focus** on the full-screen piano or strings to hide controls. Choose **Controls** to bring them back. Open the piano’s **More** (…) for key hints and practice.
- Stop recording to queue a recovery draft. Use the down-arrow save button to update the saved performance. **Studio** checks the draft before leaving. If saving fails, stay on the performance desk and retry. Reopening that style restores the draft first. To bring the whole song across, choose **Project → Copy current song from the performance desk**. This saves a version of the current project and opens the performance in its place. To record notes directly into the production project, use **Record → MIDI** or [record four bars with the project](#record-four-bars-with-the-project).
- Tap the bar number to jump to a bar or adjust zoom. On a narrow screen, extra track actions are under **More**.

### Audition a phrase with AI Arrange

1. Open **Project → Demos → Jade Steps**. Choose **Project → Advanced →** [AI Arrange](images/Arrange.png), then **Zheng & erhu · 49–52**. Unchecked tracks and notes crossing the selection are locked.
2. Choose **More space** and press **Prepare alternatives**. A thins the guzheng. B moves the erhu into gaps in the flute line. The combined take has its own render because the parts share effects. Conflicting changes cannot be combined.
3. Inspect the note changes, loudness and true peak. Listen to the original and the takes. Monitoring only attenuates. WAV exports retain the measured levels. Finish playback or confirm listening to that exact WAV externally before **Keep this take**. One undo restores the source. **Discard all** leaves the project untouched.

Local rules work offline. Optional requests can select space, call and response, a softer touch or a crescendo. On supported devices with an available Apple on-device model, opt in to classify the request text only. The app identifies the planner actually used.

Check the bars and tracks first. An empty circle marks an available track. A lock marks a track you cannot select. Type one positive request, such as “softer”, or leave the field empty to use the picker. If the app asks you to clarify, rephrase or choose **Clear text and use the picker**.

Set **Compare at bar**, select a take and press **Listen from this bar**. Switch takes and press it again. These short comparisons do not qualify a take for acceptance. Choose **Listen in full** for the take you want to keep, or listen to its exact exported WAV and confirm.

If preview is blocked, check mute, solo and faders. Remove Audio Units in a copy of the project. Try a phrase under 85 seconds to allow for the 90-second limit with context. A nearly silent take or one that matches the original audio sample for sample cannot be kept.

On Mac, **Invite a local agent** opens a separate five-minute, one-proposal session. Any process under your account can read the authorized note data while it is open. The session cannot run scripts, play, save or apply. Keep full local control off during this handoff. See the [proposal protocol](../bunla-studio/references/production.md) and [evaluation plan](https://github.com/budlion/bunla-studio/issues/7).

### Check the destination tracks

Older and imported drafts default to **New tracks** until you explicitly choose **Update linked** and preview. The editor remembers the last committed source, ordered track IDs, placement and cycles locally. Restoring an earlier project version can change these links even when the text looks identical.

### Turn a Strudel pattern into tracks

The [Strudel workspace](Strudel.md) fills the Studio window. Small Mac windows expand on entry and return to their previous size unless you resize or move them. On iPad, tap the four squares and search for Strudel. Use the side buttons to show the track list, local drafts or inspector. On Mac, use **Studio → Advanced → Strudel workspace**. After the first visit, **Strudel** and **Arrange** switch views in the same project (⇧⌘J). Returning stops the preview and leaves your music untouched.

Use the document button by the tabs to create, rename, import or export a draft. Each project can have eight local drafts. The editor remembers the active tab, selection, scroll position, bar and cycles on this device. Find text with ⌘F, step through matches with ⌘G or ⇧⌘G, jump to a line with ⌘L and preview with ⌘Return. On touch screens, use the magnifying glass and line number. Export a draft before moving to another device.

**Update linked** applies a revised pattern to the most recently linked tracks. Keep the same start, cycles, layer count and instruments. If someone edited notes in that region, choose **New tracks** to preserve both takes. Adding a new set moves the link there. One undo restores the previous notes, source and link. To start from a compatible arrangement, choose **Copy from project notes**. This makes a separate draft. Save the complete project for its audio, automation, effects and mix.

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

Try `note("{d4 e4 f4, a4 b4}%4").s("gm_oboe")` for two independent lines. Try `note("d4 _ a4!2").s("guqin")` to compare a tied D with two separate attacks.

The [supported subset](Strudel.md) reads patterns as data. Use 1–64 cycles within the song, up to 8,192 expanded notes and 90 seconds for an in-app preview. Files must be UTF-8 and at most 256 KiB. Above 32,768 UTF-16 units the editor switches to plain text. Suggestions pause beyond that position. Editing and validation still work. Current-note export requires mapped instruments, constant-tempo 4/4, up to 64 bars and 2,048 notes, with no audio clips or unsupported articulations.

## Turn a recorded melody into notes

Choose **Record → Audio**. Choose **Mic** for a shotgun mic connected by USB or an interface, or **Guitar** for a pedal output. Pick the device and the input that actually carries the signal. For stereo pedals use **Multi-in → Stereo pair**. A pedal's sound is already in the incoming signal. To keep a clean guitar track too, route a separate physical split to another input and use **Separate mono**.

1. Play one melody. Check peaks, stop and audition the WAV. Add it to the project. The first channel opens in **Audio**. On an existing audio track, select a clip and drag across the phrase.
2. Choose **Transcribe**. Tap a note or use the previous and next arrows. Compare **Original** and **Notes** from up to 350 ms before that note, for at most 30 seconds. Use **−** and **+** to correct a semitone. **Reset** restores that note and switches to piano if necessary. Pale notes have less stable pitch. Change the preview instrument if desired. A disabled voice cannot cover the whole pitch range.
3. **Add track** creates an editable melody beside the recording. Solo the track to compare. Edit in Notes, undo in one step or export MIDI or MusicXML. The project retains the original WAV. Cancel to keep just the WAV.

Detection runs locally on selections of at least 80 ms. The stronger stereo channel is analyzed. Use a solo between E1 and E7, with minimal distortion, echo or accompaniment. This mode estimates pitch, timing and velocity. It does not separate chords, infer fingerings or produce exact notation for every ornament. A sustained note may need joining. If no stable notes are found, select a shorter, clearer phrase.

## Patch an app and an interface on Mac

Open **Record → Audio → Loopback** in Studio, or launch the separate **Bunla Audio** preview. Only one routing window and one active capture session can own audio per Mac login. Close the other window and retry if it is in use. Standalone mode opens without an arrangement and includes a small menu bar mixer.

1. Select the interface. **Add input** lists its reported channels. Pick the driver return by its name. A device without a return cannot supply one here. **Add app** lists running applications. Connect a chosen app or **System audio**, which can include alerts and calls. The latter and individual apps are mutually exclusive. Review every connected source, including muted ones, before starting.
2. The first connection goes to Mix. Add another stereo bus for a separate stem. Drag a port to a destination, or select the two ends in order. Select a cable to change gain or pan. Its menu can disconnect the cable, reset it or remove its source. **Quick mix** shows one row per connection. Left and right start hard-panned. The wiring and quick controls change the same patch.
3. Choose **Record** on each bus you want to keep. For a headphone return choose a separate stereo output and turn on **Monitor**. A shared input and monitor device is refused to reduce feedback risk. Leave software monitoring off for live playing. It adds an 80 ms alignment buffer. Check any external routing for additional feedback paths.
4. **Start** requests only the applicable permissions. Allow the microphone for physical inputs and Screen & System Audio Recording for apps. A macOS relaunch may be required. Only audio is retained. Monitor levels, gain, mute and pan while running. Stop to rewire. Undo and redo stay local to the patch. Saving or loading a named preset never starts capture.
5. **Stop**. Both apps block Quit during routing or with pending takes. Export each 48 kHz stereo WAV, check it, then clear the takes. **Add to project** inserts and clears all takes in one edit. Monitor-only buses produce no file. Limits are eight buses, 128 cables and 96 MiB per session, subject to available project space and time.

In **Quick mix → Sources · All connected buses**, drag one source to change both sides of a captured app or system feed on every bus. Each hardware input stays independent. Click the dB value to return to unity. A source mute leaves cable mutes and pan in place. A drag takes one undo step. Bunla Audio also has source controls in its menu bar panel.

This Mac preview mixes a captured copy. It leaves the original application's playback and volume intact. It does not install a virtual audio device. On iPhone and iPad, use **Record → Audio** with the current input route. App capture and the standalone mixer are Mac-only.

## Connect an audio interface or MIDI keyboard

1. On Mac, choose **Master → Audio output** on the production desk. Select the interface or keep the system default. This changes the app's stereo output without rewriting the system default. On iPhone and iPad, audio output follows the system route.
2. For a guitar or line input, open **Record → Audio**. Select the device, then **Separate mono** for individual tracks or **Stereo pair** for one linked track. On a MOTU M4, try IN 1 for guitar or IN 3–4 for a stereo line source. Extra channels labeled **Loopback** can carry sound from the computer. Check the driver's channel names before recording. Software monitoring sums to mono. The recorded stereo file keeps both channels.
3. For live keys, open **Play instruments → MIDI** on an instrument track. Select the keyboard's musical port and **All** or a channel, then **Connect**. For a five-pin cable, connect keyboard MIDI OUT to the interface MIDI IN and select the interface's MIDI source. A DAW control surface port may send different messages. Use **All notes off** to clear held voices. Reconnect explicitly after unplugging.
4. To edit a performance as notes, use **Record → MIDI** on the production desk. Choose an instrument track, source and channel, then connect, record, stop and select **Add to project**. The recorder supports velocity, CC64 sustain, CC11 expression and pitch bend. Each track has one sustain curve. Use separate passes for independent pedal parts.

On Mac, run `"$BR" studio --devices` for a read-only inventory of channel names, sample rates and MIDI sources. See [MOTU's M Series manual](https://cdn-data.motu.com/manuals/usb-c-audio/M_Series_User_Guide.pdf) and [Apple MIDI Studio](https://support.apple.com/guide/audio-midi-setup/ams1001/mac) for cabling and device discovery. Connection tests cover enumeration and port setup. See [preview limitations](../RELEASE_NOTES.md#compatibility-and-limits) for hardware checks still pending.

## Pick a theme

Candy Purple is the default for new installations. Your saved choice takes priority. The project title follows the palette in Studio, on Stage and in Strudel. On Mac, the window title, title bar and the background behind the headphone rabbit in the Dock change together. The Mac window shows a single colored title on launch and when switching between Studio and Stage. Finder keeps the purple rabbit. On iPhone or iPad, enable **Match Home Screen icon** in **Themes** to change the icon with the theme. Turning it off restores purple. Short transitions distinguish changes in selection and workspace. Turn on the system **Reduce Motion** setting for immediate changes. See the [interaction review and test plan](Interaction-Motion.md).

In Studio use **Settings → Themes**. On the performance desk use the palette button. Your theme and language stay on this device. Sharing a project leaves the recipient's preferences alone.

| [Candy Purple](images/CandyPurple.png) | [Candy Pink](images/CandyPink.png) |
| --- | --- |
| ![Purple piano with solfege labels](images/CandyPurple.png) | ![Pink piano with the same scale labels](images/CandyPink.png) |
| [Candy Blue](images/CandyBlue.png) | [Candy Green](images/CandyGreen.png) |
| ![Blue piano](images/CandyBlue.png) | ![Green piano](images/CandyGreen.png) |

The four Candy themes pair each white key with a fixed-do syllable and a color. Try playing **C, D, E** and following **Do, Re, Mi**. The other options are [Classic](images/Mixer.png), [Moonlit Celadon](images/Celadon.png), [Pink & White](images/Rose.png), [Blue & White](images/Sky.png) and [Green & White](images/Mint.png).

## Build and run

Use a Mac with the full Xcode toolchain. The Xcode project, sample bank and scripts are checked in. A normal clone is enough. The largest file, `Art/Ensemble.dat`, is about 78 MiB.

```sh
git clone https://github.com/budlion/bunla-studio.git
cd bunla-studio
open Bunla.xcodeproj
```

Select **Bunla** for macOS or **BunlaMobile** for an iPhone or iPad simulator. For a physical device, select your signing team and a unique bundle identifier. XcodeGen is only needed when regenerating the project from [project.yml](../project.yml).

On first launch, click the ruler to choose a start point and press **Space**. Use **Project → Demos** to reopen a demo. Choose **Export → Project JSON** to save an editable copy. To import a performance, return via **Studio** and select **Project → Copy current song from the performance desk**.

### Build on a local Mac

From a checkout you trust, run `./scripts/build-local.sh` for the Mac app, `./scripts/build-local.sh sim` for iOS Simulator, or `./scripts/build-local.sh both`. The script prints the path to each Debug app. It keeps Xcode’s DerivedData in a per-checkout temporary directory. To retain it across restarts, set `BANDROOM_DERIVED_DATA` to a private local directory. Keep the checkout and cache outside cloud-synced folders for faster builds.

This command runs on demand and does not register a GitHub runner. Public pull requests run on GitHub-hosted machines. Use the [release process](RELEASING.md) for clean builds, offline audio checks and unsigned archives.

## Render a project from the terminal

Run these commands from the repository root on macOS. Each export requires a new destination. Omitting `--out` validates the project and prints a change summary without writing a mix.

```sh
xcodebuild -quiet -project Bunla.xcodeproj -scheme Bunla \
  -configuration Release -destination 'platform=macOS' \
  -derivedDataPath "$PWD/build" CODE_SIGNING_ALLOWED=NO build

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

Save the [piano and drum pattern](#turn-a-strudel-pattern-into-tracks) as `phrase.strudel`. Try either command with a fresh output folder. The second starts at bar 5 because the CLI counts from zero.

```sh
"$BR" studio --from phrase.strudel --cycles 2 --only mix --out exports/pattern
"$BR" studio --from project.json --strudel phrase.strudel --start-bar 4 --cycles 2 --only project --out exports/layered
```

### Write your own part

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

- [Two guitars and a piano](../Examples/duet.js) uses two different pedal presets and a meter change.
- [Production scripting reference in Chinese](../bunla-studio/references/production.md) documents sample layers, wet sends, control points and revision checks. Run `"$BR" studio --help` for CLI options.
- [Agent skill](../bunla-studio/SKILL.md) includes examples and a launcher. Offline operation requires no socket. Live control is opt-in and limited to the same macOS user. Read `studioStatus`, preview with `studioPreview`, then submit the same edits and revision with `studioApply`.

## How the audio travels

![Two parallel guitar paths merging into a single reverb pedal](images/BlueprintEN.png)

| Stage | Implementation |
| --- | --- |
| Project and timing | [Opus](../Sources/Opus.swift) separates instrument selection from track identity. Tempo ramps, meter changes and fractional beats map to seconds through BeatClock3. |
| Sound and effects | [Render3](../Sources/Render3.swift) combines internal voices or an AU instrument with audio regions. Each channel has a [pedal graph](../Sources/Routing.swift), EQ and an optional AU effect. |
| Mix and master | Seven automation lanes, a sidechain detector and two reverb returns feed [Master3](../Sources/Master3.swift). The internal rate is 44.1 kHz. WAV output supports 44.1, 48 and 96 kHz, with 16-bit or 24-bit PCM and 32-bit float. |
| Capture and exchange | [Devices3](../Sources/Devices3.swift) handles MIDI and audio input. [Exchange3](../Sources/Exchange3.swift) handles SMF 0/1 with PPQ timing and uncompressed score-partwise MusicXML. |
| Storage and automation | [Desk3](../Sources/Desk3.swift) manages revisions, undo and recovery. [Bridge3](../Sources/Bridge3.swift) applies bounded data edits to the open session. |

## Scope and verification

The production desk renders before playback and caches the result. Editing invalidates that cache. The performance desk handles live playing in its own session. Projects can contain up to 96 tracks, 512 bars, 100,000 notes and 15 minutes of material, subject to memory and the 180 MiB media budget.

Run `./scripts/verify.sh --with-ios` for the [CI checks](../.github/workflows/ci.yml), including macOS and simulator builds, a 96-track export, malformed input tests, score round trips and DSP tests. See [CONTRIBUTING.md](../CONTRIBUTING.md) for individual checks.

**Device status.** Offline rendering is tested. Default and built-in audio output timed out on the development Mac, including a separate test with the system player. Physical recording, keyboard latency, third-party Audio Units and iOS device playback still need hardware validation. The built-in samples use one recorded velocity layer per root note.

**Privacy.** Project JSON embeds source recordings, including audio outside visible cuts. Inspect projects before sharing. Review scripts and Audio Units before loading them. The JavaScript loop guard is cooperative.

## Continuous delivery

Open [Actions](https://github.com/budlion/bunla-studio/actions/workflows/ci.yml) and select a successful main-branch run. Its artifacts include a stress report, an unsigned arm64 Mac build for Apple silicon, an arm64 iOS Simulator build and a documentation bundle with the agent skill. See the [release guide](RELEASING.md) for checksum verification and the version-tag workflow. The simulator package cannot run on a physical iPhone.

## Licensing

The original code, documentation and artwork are licensed under the [Apache License, Version 2.0](../LICENSE). Section 3 covers the patent grant. See [NOTICE](../NOTICE) for attribution. See [third-party notices](../THIRD_PARTY_NOTICES.md) for the FluidR3-derived bank, the recorded instruments, the Detmold impulse response, abcjs, sprintf and Acorn. Preserve their credits when redistributing the assets. The reference handbook and its extracted artwork are excluded.
