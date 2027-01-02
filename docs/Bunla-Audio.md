# Bunla Audio on Mac

For Apple silicon Macs running macOS 14 or later. No driver comes with the app. Use the Studio window or open Bunla Audio separately. Both share patches, playback settings and a single routing workspace. A busy window never takes over a recording.

On macOS 14.2 and later, standalone Bunla Audio opens in **Mixer**. Use **Routing** (⌘1) to patch sources, **Mixer** (⌘2) to adjust individual players and **Overview** (⌘3) to see both paths together. Switching views leaves audio and pending takes in place. In Studio, the back arrow returns to Record once you stop audio and handle pending takes.

In the standalone window, a gold note follows a bus with signal or an active, unmuted player with its fader above zero. The player symbol indicates routing state. Use the bus meter to judge signal level. Reduce Motion hides the note. Reduce Transparency gives round controls an opaque fill. The title bar softly blurs the desktop through the selected skin. The canvas stays solid. For a solid title bar, use Reduce Transparency or Increase Contrast.

## Record guitar while hearing a backing track

![A guitar feeds the WAV bus while two players feed headphones. Native window with simulated audio.](../website/public/assets/audio-overview.png)

In standalone Audio 3.3.0 on macOS 14.2 or later, use **Overview** to check which sounds will reach the WAV. For this exercise, plug the guitar into an interface and use headphones on a separate output.

1. In **Routing**, connect just the guitar input to the recording bus. The default name is **Main mix**. Turn on **Record** for that bus. Leave **System audio** and the backing track out of the patch.
2. In **Mixer**, play the backing track in Music. Select the headphone output, lower the fader and click **Route**.
3. Press **⌘3**. Click the recording bus heading to highlight the guitar connection. Click the headphone heading to trace Music, marked **Playback only**. You can also click a cable or a round port. In a busy patch, select a source or destination to reveal its cables. Tracing leaves the wiring and undo history untouched.
4. If you need software monitoring, choose **Monitor output** in the title bar, then turn on **Monitor** at the bottom. Monitoring starts with capture. A dotted line to the same headphones marks a separate monitor feed. For multiple buses, **Bus monitors** opens **Routing** so you can choose which buses to hear.
5. Click **Record**. Play a phrase, click **Stop** and select the bus under **Export WAV**. Listen for the guitar alone. After checking the file, click **Done**. Music stays routed until you choose **Restore** in **Mixer**.

In this guitar-only patch the guitar fader changes the recording. The Music fader and **App master** adjust headphone playback. Click a source’s dB value to reset its gain. Use **…** to undo or redo an edit to the patch, a player or the master. The last control you edited determines which history applies.

### Record the sound in your headphones

In the next Mac build, both hosts can record an app that is already routed. This requires macOS 14.2 or later.

1. In **Mixer**, route a player to headphones. Turn down the fader and check the sound.
2. In **Routing**, connect the same player to a bus and enable **Record**. Leave **Monitor** off for every bus carrying that player. The mixer already plays it. An independent guitar bus can still have its own monitor.
3. Start recording. In standalone **Overview**, follow the single player card to the headphones and the recording bus. The card changes from **Wired** to **Recording**. Try moving the app fader. Use **… → Open in Routing** to trim the take without changing headphone playback.
4. Click **Stop** and export the WAV. The player keeps going. **Restore** or loss of a linked player stops the whole take and any send. Check the retained take before continuing. In Studio, restore app outputs before **Add to project**.

An explicitly shared bus also receives the processed app. App effects, balance, gain, mute, solo and Master affect the linked sound. A system volume change stays local. For a private backing track, leave it disconnected. To record a separate dry signal, restore the player before starting. To move a player from independent capture to Mixer, stop the take first. Restore all players before capturing the whole system.

Use **+** to add a capture source or favorite app. A favorite alone adds no cables. The input and output lists refresh when you connect or disconnect hardware. If a device is slow to appear, use **… → Output settings… → Refresh devices**. Return to **Routing** to change cables, arm buses or set up a virtual send.

## Listen to a quieter lesson

In **Mixer**, choose **Console** for a channel strip per app or **List** for compact rows. Bunla remembers the layout and keeps your routes and settings. In Studio, open **Record → Audio → Audio routing**, click the title and choose **App mixer**. Studio keeps the list layout.

1. Find your player. On first use, the mixer shows up to four installed players or browsers even while silent. Use **+** to add a favorite. Right-click a strip or click the star in a row to change a favorite. Each host remembers up to 32. Removing a favorite keeps its settings and leaves it visible during playback.
2. Choose a stereo output and lower the fader. Start the lesson in the player. Bunla checks for audio every three seconds. Once it detects the player, click the round **Route** button beside the output and grant system audio recording access if prompted. Mixer changes affect only apps you route. Check the selected output pair in your headphones before raising the level.
3. Click the EQ graph in Console or **FX** in a row to open the effects rack. Add the three-band EQ and compressor. Move the compressor above the EQ, then use **Bypass all** to compare. The fader and mute follow the effects.
4. Pause private material before clicking **Restore**, unplugging or changing device priority. Playback can briefly return to the Mac’s speakers when switching outputs. Restoring a player or losing its route stops a linked recording or send.

### Control a player and choose its output

In standalone Audio, use the three buttons beside a running Spotify or Music in Mixer, Routing, Overview or the menu bar window. The center button plays or pauses. The side buttons move one track. **M** mutes a channel while playback continues. The diagonal arrow next to a device routes audio. Opening the window sends no playback command. The first control you press may ask for Automation access to that player. If denied, check **System Settings → Privacy & Security → Automation**. You can still mix without granting playback control.

In **Overview**, unassigned players point to **App main output**. A dim line shows an assignment. To hear adjustments, play the app and choose **Route** from its output menu. A pink dashed line shows a separate send. An empty recording bus stays hidden until you connect a source in Routing.

- Leave the main output on **Follow system output** or choose a stereo pair. This does not change the macOS default. Restore affected players before changing a live destination.
- Use **New app output** to add an empty device pair, or pick a device on an app to pin that player. Removing that output returns its assigned strips to main. A disconnected fixed device stays offline until you reconnect or reassign it.
- The output fader and mute apply to the physical pair for this session, including other strips using that same pair. The Console master still controls every routed app. For simultaneous output to multiple devices, see Shared outputs below.

### Check a quiet app

In Console or List, click the output name on the app and choose **Audio path…**. The same menu is available in Studio’s Mac app mixer. You can inspect a player without starting a route or changing the current mix.

- Before routing, the panel shows the selected output. During routing, check the active device and stereo pair. A disconnected or changed device can leave the route unverified.
- Compare the tap rate with the output rate. Clock compensation can be normal even at matching rates. These numbers describe the live path, not the source file.
- Check app mute, the master fader and Solo. A recent peak means signal reached the software meter before channel trims. If it is present but you hear nothing, check channel trims, hardware volume and the physical connection.
- The effects list marks bypassed processors and parallel branches. Open the graph to inspect the wiring.

### Choose a USB output

Choose the DAC on the player’s strip. Studio and Audio wait briefly for the output channels at the DAC’s current sample rate. The next Mac build checks the stream format and fades in playback over about 5 ms at startup and after a detected gap in the output clock. These changes leave the DAC’s sample rate alone.

If you hear digital noise, pause the player and choose **Restore**. Check the output, channel count and sample rate in Audio MIDI Setup. Compare direct playback with **Route** at low volume. If noise appears only with Bunla, note the device, format and whether the noise persists beyond startup. While routed, open the app’s output menu to see **Device clock** or **Clock compensation** and the output rate. Device clock applies only when the player already uses the same output-only USB DAC with one stereo stream at 44.1 or 48 kHz. Listening tests on the Mojo 2 are still pending.

### Remember headphones and speakers

In the next Mac build, open **… → Output settings…** in either host. Standalone Audio also supports **⌘,**.

1. Hover over the device name for the current order. Click it to open **Output priority**. Add devices with **+**, then drag the handles or focus a row and press Option–↑ or Option–↓. The row menu also moves or removes a device. Offline devices keep their places. Check the proposed Auto output and click **Apply**. If the devices change, check again and click **Reviewed**. **Cancel** leaves the saved order intact.
2. Click **Done** and return to **Mixer**. In the player’s output menu, choose **Auto · Priority order** and click **Route**. Bunla uses the first connected device with the selected stereo pair. To keep one destination, select its name instead. Choose **Restore** before changing an active player’s selection. Bunla remembers the choice but requires **Route** again after relaunch.
3. Connect the higher-priority device. An audible Auto player can move to it while the same app is playing. Bunla defers automatic moves during recording or sharing. Muted or silent strips and an active Solo can also delay a move. If the destination disappears and the route stops, check the output and click **Route** again.

**Follow order for macOS output** is a separate switch, off by default. Enable it only if other apps should use the same device order. It changes the Mac’s default playback destination without adjusting volume, mute, input or alert settings. Turn it off to manage the default yourself. The last system selection stays in place. If macOS declines a change, check the device and toggle Follow off and on to retry.

### Recover from a disconnect

Pause sensitive playback first. When a pinned output disappears, Bunla keeps the app tap until **Restore**. If macOS cannot confirm mute, the player may be audible. **Review** opens device settings. Check the output and stereo pair before routing again.

If the input disappears or changes format, recording stops. **Review take** lets you check the audio already captured. An interruption before the first buffer leaves no file. Reconnect the device, check the inputs and use **Retry** for a new take. Sharing stays off.

### Adjust a stereo pair

On a MOTU M4, select **M4** in the player’s output menu. Under **Output pair**, choose **1–2** or **3–4** before routing. Hardware inputs and loopback channels stay out of this signal. A saved pair must be available on the destination. Auto skips devices without that pair.

In **Output settings…**, choose the device beside **Channels**. Selecting a bank lets you inspect it without redirecting a player. Scroll sideways for more channels. Each fader trims one physical playback channel from 0 to −60 dB, across all Bunla players using that channel. This leaves hardware volume, recordings and virtual sends unchanged.

Pairs start linked. Click the chain below a pair to adjust left and right independently. Relink to keep the difference as you move either fader. **Link all channels** moves the entire bank until one channel reaches a limit. The sheet’s undo and redo arrows cover trims and links. One drag counts as one edit. **Reset all to 0 dB** restores the bank’s original levels and pair links.

### From a cable to a playback channel

To change what you hear from Spotify, start a song. In **Audio routing**, open **… → Open in App mixer** on the Spotify card. Pick the destination in that strip, then click the round **Route** button. An idle app stays visible while you wait for playback. Opening the strip leaves your cables and favorites alone.

For a dry recording, restore the player, return to **Audio routing**, arm a bus and press **Start**. The original playback stays audible. On macOS 14.2 and later an active, identifiable player can use a private audio tap without listing windows. A paused or unidentified player, earlier systems and **System audio** use ScreenCaptureKit. If app discovery fails, play the source before retrying. A failed app capture never switches to the whole system.

### Balance several players in Console

In a narrow window, use the circular arrows or **⌘⌥← / ⌘⌥→** to move through the strips. Click the app range to jump to a named player. Horizontal trackpad scrolling also works. Master stays on the right.

Click **No routes** under **Master**. If your player says **Waiting for playback**, start the lesson. If it says **Choose output**, pick a device and reopen the menu. Select **Route** beside the player to start. You can also use the round button on its strip.

The menu now shows the output name or the number of outputs in use. Pause the player, click that label and choose **Restore** for that app. Other routes stay active.

**System** beside Master controls the Mac’s current default output, even if an app uses a different device. The slider follows changes from the keyboard and Control Center. Fixed-volume devices show a disabled slider. Hardware volume changes stay outside Undo. A gold note by Master follows the processed signal and disappears on mute. Reduce Motion hides it.

Drag a vertical fader to adjust volume. Double-click it for unity gain (0 dB). Double-click the pan knob to center it. **M** mutes an app. **S** lets you hear one or more routed apps together while silencing the other routes. Restoring a route clears its solo.

**Master** changes gain or mutes all routed apps for this session. In the default mode, its **Limiter** processes each route separately. These controls affect linked recordings and sends. Independent inputs and hardware volume keep their own levels. Undo and redo apply to the selected app or Master. One fader drag counts as one edit.

Each channel meter shows the level after processing. The Master meter summarizes route peaks. Check the output device itself for the combined level of everything playing through it.

App playback requires macOS 14.2 or later and a matching Core Audio process. Some browsers, helpers, protected media and devices may be unavailable. Refresh after restarting a source. The previous settings belong to its bundle identifier. No playback route starts from a saved profile, login or undo. If permission is denied, check Privacy & Security, then retry. Use the original player if a source cannot be identified.

### Listen through headphones and speakers at the same time

Pause playback and choose **Restore** for all routed apps. Open an app’s output menu and enable **Shared outputs · This session**. Choose a fixed primary device and stereo pair. Open **Also play through…** and check another pair. Start routing the app and play at a low listening level. You can send each of up to eight apps to four stereo pairs including the primary.

In this mode, apps sharing a physical output pair feed one mix. Each device uses its own clock. The mixer resamples the sources, adds them, applies the output trims, then limits both channels together. **Limiter** sets the peak ceiling to −1 dBFS. With it off, a full-scale safety ceiling remains. The Master meter summarizes route peaks, so it cannot measure the final sum at the device. Different devices can have different latency.

Restore an app before editing its destinations. If an output disappears, pause playback and check **Audio path** before routing again. To return to automatic selection, restore all apps and switch off shared outputs. Extra destinations clear when you leave shared mode or end the session. Primary device preferences remain available.

## Record dry and listen through effects

In **Routing**, connect the same input to two buses. Enable **Record** on the first and **Monitor** on the second. Leave the other switch on each bus off. Select a separate headphone output.

1. Click the cable to the headphones and open **+ FX**. Check the source, destination and recording warning. If the bus records, its WAV will contain these effects. A virtual send also carries the bus mix.
2. Add **EQ** and **Compressor**. Both start neutral. Adjust the bands or bring the ratio above 1 and lower the threshold. Drag a handle or choose **Swap** to reverse the order.
3. Click the power symbol on the FX badge to bypass this send. Use the switches in the inspector to compare individual stages. A bypassed chain keeps its settings. During capture you can adjust and bypass. Stop to insert, remove or reorder.
4. Save a routing preset. Reconnect its sources and monitor before opening it again. Older presets open dry. Keep a separate copy before using an older app version.

A player’s connected left and right channels share one chain per bus. A lone channel stays on its own. Each hardware input has its own effects. The chain precedes cable gain and pan. Bypassing it leaves any processing in the player mixer intact.

One player fader controls both channels across buses. Click a dB value for unity. A gold note in Audio marks signal or unmuted playback. Reduce Motion hides it.

## Bring a sound over from Play or Studio

Open **Graph** on a send or an app, then **… → Load board**. Load [Practice room](../Examples/Practice-room.bunla.json) or a JSON copy saved in Play. Check the destination before applying. **Save a copy** includes pedal and cable settings within the board. Your app list, input devices, bus routing and recording choices stay here. See [the shared pedalboard](Play-Performance-Design.md) for the same setup on an instrument.

## Wire a parallel effect

In Console click the EQ display or graph on a player. In List open **FX**. In Routing click the L or R cable and **+ FX**. In Overview open the source’s **FX** and choose **App playback** or the named bus. Check the destination before applying. The same controls work in Studio’s Mac audio workspace.

**Left L** and **Right R** process just their own inputs. **Stereo L+R** follows both and processes the pair once. All three can be active. To delay just the left channel for one recording, open that bus’s left board, add Delay, and apply the draft. A compressor on the stereo board will then hear the delayed left and dry right together. Bypassing Delay leaves the compressor in place. An app board feeds the player and its linked sends. A send board only affects that destination. A missing cable leaves its side unavailable. A mono hardware cable keeps its single board.

Drag a knob or EQ fader up or down. Hold Shift for finer adjustments. Click a footswitch, tread or amp power switch to compare the sound with that effect bypassed. Drag the case to move a pedal. Use **Actual size** to read a crowded board, or use the controls below the board to set precise values.

![Native pedalboard with four different enclosures](images/FX-Rig.png)

1. Click the **+** on a cable and choose **Blend**. Path A keeps the current sound. B starts with a neutral EQ at 0% of the mix. Insert a compressor before B, select Blend and raise B to 35%. A now contributes 65%. Use another Blend to combine more paths.
2. Repeat effects or use the selected node’s menu to replace, duplicate or move a processor. Drag the card to arrange it. Drop it on another cable’s **+** to change the order. Click an inlet to disconnect. Drag from an outlet to an open inlet, or click the ports in that order. Escape cancels. Loops and incomplete paths cannot be applied.
3. Use **Apply draft** when ready. Live controls and bypass affect the current path when there is no draft. During capture, stop before applying new wiring. **Done** can keep a draft for this session. Undo and redo distinguish draft edits from applying them. Clearing to dry removes effects only after you apply.
4. Each graph has 16 slots. Blend insertion needs two free slots. Across one routing patch, delay, chorus, flanger and reverb together can occupy up to 64 slots. An app saves its own settings. Use **Save a copy** for a send preset. Keep the previous library for older builds. Files containing graphs require this version or later.

## Send a mix to a call

In **Audio routing**, choose **Add source**, select an interface and open **Input channels**. Pick the destination bus, select individual inputs or pair adjacent channels with **Stereo**, then choose **Apply**. For example, send guitar input 1 on one interface and keys 3–4 on another to the same bus. For separate recordings, choose **… → Add bus** and send the keys there.

The waveform button adds another device or app without replacing earlier connections. To change a device’s channels on one bus, open **… → Input channels** on its source card. One undo reverses the change. Drag between ports to connect channels individually or use **… → Send to**. Press Escape to cancel a cable. Select a cable for gain, pan or disconnect. **… → Presets** saves or recalls a patch.

Choose a stereo monitor and playback destination separate from every input device in the patch. If a device goes offline, reconnect it and refresh or choose another device. Bunla will not silently substitute a different interface.

Keep the caller on a separate local path. A bus carrying a routed player already has playback. For other sources, choose **Monitor** and a separate stereo output. In Studio use the headphone menu on a bus. The device at the bottom changes the destination for all monitored buses. For live playing, prefer hardware direct monitoring. If the wiring or playback owner changes during share setup, select the bus again.

The optional **Bunla Virtual Bus** audio device needs separate installation on a disposable test Mac. Read the [component setup and removal guide](https://github.com/budlion/bunla-studio/blob/feat/bunla-audio-routing/AudioDriver/README.md) before testing. A local developer signature may be refused. Keep platform protections enabled.

1. Open the receiver and select **Bunla Virtual Bus** as its input. Choose **… → Refresh devices** in Bunla. Clear **Record** on buses you do not intend to save.
2. Select **Virtual bus**, choose one connected bus and identify the receiving app under **Exclude return**. Remove any cable carrying that app from the shared bus, including muted cables. The selector checks the wiring. It does not restrict which authorized apps can listen. Confirm the physical sources, particularly when channel labels are missing. Do not use a whole-system source, hardware returns or an external loop.
3. Choose **Start and share**. Check the receiver meters first. The input is stereo at 48 kHz. Other apps with microphone access can also listen. The alignment buffer adds about 80 ms before device and receiver latency. Post-mix changes can take time to propagate. **Stop** cuts the send, stops capture and retains completed recordings. A receiving device may still drain its own buffer.

## Check the inputs and recording time

For a soundcheck, switch off **Record** on every bus. Choose a separate monitor output, start at low volume and press **Start**. Play one instrument at a time. Each connected hardware input shows a brief peak in dBFS before gain and mute. **Silent** means the interface is delivering zero samples. **No data** means no new frames arrived for half a second. Check the interface and channel before raising the gain. Stop before changing connections.

Turn **Record** back on for the buses you need. With the full 96 MiB available, the clock shows up to 08:44 for one stereo bus, 02:11 for four or 01:05 for eight. Studio also checks the space left in the project and the time left after the cursor. The countdown highlights its last ten seconds.

Recording and virtual sharing stop together. Handle pending takes and confirm **Start and share** again to resume. For a longer call without a recording, turn off **Record** on every bus before sharing. In that mode there is no recording timer and no WAV. Use **Stop** when finished.

## Standalone Bunla Audio

### Software updates

In the standalone app, use **Bunla Audio → Check for Updates** or click the menu bar waveform → **Quick controls → More options**. Audio inside Studio follows Studio. Audio 3.2.3-dev.1 predates the updater.

A packaged build checks daily by default. Automatic downloads are optional. Turn on **Beta updates** to check both stable and prerelease builds. This starts on for a new preview installation and off for a new stable installation. A saved choice takes precedence. Turn it off to cancel a queued preview and wait for a newer stable release. You can still check manually with daily checks off.

Choose **Install on Next Launch** and confirm. The app keeps running until you quit. Closing the routing window alone leaves the menu bar app active. **Cancel Installation** withdraws approval before you quit. When the app can only show a ZIP in Finder, save your takes, quit and install the verified download manually.

### Controls

The mint headphones icon opens the companion. The round waveform button adds a source in Audio routing. In App mixer, use **… → Refresh apps** to scan again. A floating note marks active playback or a bus with a signal. Turn on Reduce Motion in macOS to hide it.

In **Routing**, press the triangle at the lower right to start capture and the square to stop. Hover to see the action name. In **Overview** the button reads **Record** when any bus is armed, or **Start** for monitoring alone. Only armed buses produce a take.

For a local build, run `bash scripts/package-audio.sh 3.3.0 /absolute/new-folder`. Verify the ZIP against SHA256SUMS. The local signature has no Developer ID or Apple notarization. The menu offers playback and capture controls, patch recall, Stop all, and opening Studio if installed. **Open Bunla Audio at login** is off by default in the standalone build. macOS may request approval in Login Items. The Studio launch argument `--audio` does not offer login registration.

Click the menu bar waveform for a floating workspace with Routing, Mixer and Overview. Edit pedals there even with the main window closed. Both windows use the same session. A second click hides the floating workspace, or brings its open editor forward. Use the window icon to continue in the main window.

Closing the last workspace stops capture and sharing. Active playback routes remain accessible from the menu bar. Open **Routing** to review pending recordings. Export each WAV to its own file, check the files and choose **Done** to release the temporary takes. **Clear** discards them after confirmation. In Studio, restore playback and choose **Add to project**, or export the WAVs and clear them.

In the next Mac build, closing the window also leaves **Follow order for macOS output** running if enabled. To release the workspace for Studio, choose **Quit Bunla Audio** from the waveform menu or press **⌘Q**. Pause private material first. Quit stops capture and sharing, restores routed apps to normal playback and waits for recordings to finish.

When every take has a matching exported WAV, Audio can quit without another prompt. For missing, changed or unsaved files, choose **Review takes** to return to Routing, **Cancel** to stay in Audio, or **Discard takes and quit** to remove temporary takes. Exported files stay in place. Cancelling leaves routing stopped. If cleanup takes more than 15 seconds, Audio stays open so you can retry.

To remove the companion, switch off login, quit, and remove only Bunla Audio.app. Preserve Application Support/Bunla Audio for the other host. Remove an optional driver separately. Back up settings before rolling back. Keep a copy of the earlier patches if you need to reopen them in an older build.

## Test status

The test fixtures exercise the app tap adapter, stereo routing, the virtual device callbacks, effects, history and packaging without capturing a desktop. A real listener, an independent receiving app, hot-plug recovery and login after restart need separate acceptance on macOS. The optional Virtual Bus remains experimental and ships separately.
