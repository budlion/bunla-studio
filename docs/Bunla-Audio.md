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

Use **+** to add a capture source or favorite app. A favorite alone adds no cables. Use **… → Refresh apps and devices** after reconnecting hardware. Return to **Routing** to change cables, arm buses or set up a virtual send.

## Listen to a quieter lesson

In **Mixer**, choose **Console** for a channel strip per app or **List** for compact rows. Bunla remembers the layout and keeps your routes and settings. In Studio, open **Record → Audio → Audio routing**, click the title and choose **App mixer**. Studio keeps the list layout.

1. Find your player. On first use, the mixer shows up to four installed players or browsers even while silent. Use **+** to add a favorite. Right-click a strip or click the star in a row to change a favorite. Each host remembers up to 32. Removing a favorite keeps its settings and leaves it visible during playback.
2. Choose a stereo output and lower the fader. Start the lesson in the player. Bunla checks for audio every three seconds. Once it detects the player, click the round **Route** button beside the output and grant system audio recording access if prompted. Mixer changes affect only apps you route. Check the first two output channels in your headphones before raising the level.
3. Click the EQ graph in Console or **FX** in a row to open the effects rack. Add the three-band EQ and compressor. Move the compressor above the EQ, then use **Bypass all** to compare. The fader and mute follow the effects.
4. Pause private material before clicking **Restore**. Restore before switching outputs or unplugging. If a route fails, playback can resume on speakers. A linked recording or send will stop.

### Choose a USB output

For a stereo USB DAC with two outputs and no inputs, choose the DAC on the player’s strip. Both Studio and Audio wait briefly for the device’s channels to become available at its current rate, such as 44.1 or 48 kHz. Routing leaves the Mac’s default output and the DAC’s sample rate alone. If the connection fails, note the message, check that the device is still available in Audio MIDI Setup and retry **Route**.

On a MOTU M4, select **M4** as the output in the player’s channel, then click **Route**. App playback goes to outputs 1–2. Hardware inputs and loopback channels stay out of this signal. If the app reports a sync error, pause the player, refresh the device list and reconnect.

### From a cable to a playback channel

To change what you hear from Spotify, start a song. In **Audio routing**, open **… → Open in App mixer** on the Spotify card. Pick the destination in that strip, then click the round **Route** button. An idle app stays visible while you wait for playback. Opening the strip leaves your cables and favorites alone.

For a dry recording, restore the player, return to **Audio routing**, arm a bus and press **Start**. The original playback stays audible. On macOS 14.2 and later an active, identifiable player can use a private audio tap without listing windows. A paused or unidentified player, earlier systems and **System audio** use ScreenCaptureKit. If app discovery fails, play the source before retrying. A failed app capture never switches to the whole system.

### Balance several players in Console

In a narrow window, use the circular arrows or **⌘⌥← / ⌘⌥→** to move through the strips. Click the app range to jump to a named player. Horizontal trackpad scrolling also works. Master stays on the right.

Click **No routes** under **Master**. If your player says **Waiting for playback**, start the lesson. If it says **Choose output**, pick a device and reopen the menu. Select **Route** beside the player to start. You can also use the round button on its strip.

The menu now shows the output name or the number of outputs in use. Pause the player, click that label and choose **Restore** for that app. Other routes stay active.

**System** beside Master controls the Mac’s current default output, even if an app uses a different device. The slider follows changes from the keyboard and Control Center. Fixed-volume devices show a disabled slider. Hardware volume changes stay outside Undo. A gold note by Master follows the processed signal and disappears on mute. Reduce Motion hides it.

Drag a vertical fader to adjust volume. Double-click it for unity gain (0 dB). Double-click the pan knob to center it. **M** mutes an app. **S** lets you hear one or more routed apps together while silencing the other routes. Restoring a route clears its solo.

**Master** changes gain or mutes all routed apps for this session. Its **Limiter** processes each route separately. These controls affect linked recordings and sends. Independent inputs and hardware volume keep their own levels. Undo and redo apply to the selected app or Master. One fader drag counts as one edit.

Each channel meter shows the level after processing. The Master meter summarizes route peaks. Check the output device itself for the combined level of everything playing through it.

App playback requires macOS 14.2 or later and a matching Core Audio process. Some browsers, helpers, protected media and devices may be unavailable. Refresh after restarting a source. The previous settings belong to its bundle identifier. No playback route starts from a saved profile, login or undo. If permission is denied, check Privacy & Security, then retry. Use the original player if a source cannot be identified.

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

In the standalone app, use **Bunla Audio → Check for Updates** or the waveform menu in the menu bar. The item shows the version when an update is available. The Audio copy inside Studio follows Studio. Audio 3.2.3-dev.1 predates this menu. Save any takes and install the first build with the updater manually.

A packaged build checks daily by default. Automatic downloads are optional. Turn on **Beta updates** to check both stable and prerelease builds. This starts on for a new preview installation and off for a new stable installation. A saved choice takes precedence. Turn it off to cancel a queued preview and wait for a newer stable release. You can still check manually with daily checks off.

Choose **Install on Next Launch** and confirm. The app keeps running until you quit. Closing the routing window alone leaves the menu bar app active. **Cancel Installation** withdraws approval before you quit. When the app can only show a ZIP in Finder, save your takes, quit and install the verified download manually.

### Controls

The mint headphones icon opens the companion. The round waveform button adds a source in Audio routing. In App mixer, use **… → Refresh apps** to scan again. A floating note marks active playback or a bus with a signal. Turn on Reduce Motion in macOS to hide it.

In **Routing**, press the triangle at the lower right to start capture and the square to stop. Hover to see the action name. In **Overview** the button reads **Record** when any bus is armed, or **Start** for monitoring alone. Only armed buses produce a take.

For a local build, run `bash scripts/package-audio.sh 3.3.0 /absolute/new-folder`. Verify the ZIP against SHA256SUMS. The local signature has no Developer ID or Apple notarization. The menu offers playback and capture controls, patch recall, Stop all, and opening Studio if installed. **Open Bunla Audio at login** is off by default in the standalone build. macOS may request approval in Login Items. The Studio launch argument `--audio` does not offer login registration.

The red close button and **⌘W** stop capture. Active playback routes remain accessible from the menu bar. Choose **Review takes** there to return to pending recordings. Export each WAV to its own file, check the files and choose **Done** to release the temporary takes. **Clear** discards them after confirmation. In Studio, restore playback and choose **Add to project**, or export the WAVs and clear them.

If only pending takes remain, **Quit** offers **Review takes**, **Cancel** or **Discard takes and quit**. Discarding leaves exported WAVs in place. Before switching hosts, stop capture, restore active apps, finish your takes and close the window.

To remove the companion, switch off login, quit, and remove only Bunla Audio.app. Preserve Application Support/Bunla Audio for the other host. Remove an optional driver separately. Back up settings before rolling back. Keep a copy of the earlier patches if you need to reopen them in an older build.

## Test status

The test fixtures exercise the app tap adapter, stereo routing, the virtual device callbacks, effects, history and packaging without capturing a desktop. A real listener, an independent receiving app, hot-plug recovery and login after restart need separate acceptance on macOS. The optional Virtual Bus remains experimental and ships separately.
