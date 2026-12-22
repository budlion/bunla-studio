# Bunla Audio on Mac

Developer preview for Apple silicon. No driver comes with the app. Use the Studio window or open Bunla Audio separately. Both share patches, playback settings and a single routing workspace. A busy window never takes over a recording.

Click the title at the top left to switch between **Audio routing** and **App mixer** without losing the patch. The line below counts sources and buses or listed apps. Use **…** for undo and redo in the current view. In the standalone window, press **⌘1** for routing or **⌘2** for the mixer. In Studio, the back arrow returns to Record once you stop audio and handle pending takes.

In the standalone window, a gold note follows a bus with signal or an active, unmuted player with its fader above zero. The player symbol indicates routing state. Use the bus meter to judge signal level. Reduce Motion hides the note. Reduce Transparency gives round controls an opaque fill. The title bar softly blurs the desktop through the selected skin. The canvas stays solid. For a solid title bar, use Reduce Transparency or Increase Contrast.

## Listen to a quieter lesson

Open **App mixer** from the Bunla Audio menu or click the title in Studio’s **Record → Audio → Audio routing** window. On first use, the mixer shows up to four familiar players or browsers installed on your Mac, even when they are silent.

1. Click the star beside a player to keep or remove it. **Add favorite** lets you pick an installed app without opening it. Each host remembers up to 32 favorites. While the mixer is open, it checks for playing apps every three seconds. Removing a favorite keeps its settings and leaves the row visible during playback.
2. On an **Idle** row, set a low volume and choose a stereo output. Start a lesson in that app. When Bunla detects its audio, click **Route** and grant system audio recording access if prompted. **Ready** means the settings are waiting. **Active** confirms the route. Check the first two output channels in your headphones before turning up the level.
3. Expand **FX** on the right of the row to add the three-band EQ or compressor. Try moving the compressor above the EQ, then use **Bypass all** to compare. The output fader and mute follow the inserts. Undo and redo operate on the selected app. Moving a fader once is a single edit.
4. **Restore** stops the route. Restore before switching outputs or unplugging. On a failure the original app can resume on speakers. Pause private material in that app first. A redirected app cannot simultaneously be captured in the same mix.

App playback requires macOS 14.2 or later and a matching Core Audio process. Some browsers, helpers, protected media and devices may be unavailable. Refresh after restarting a source. The previous settings belong to its bundle identifier. No playback route starts from a saved profile, login or undo. If permission is denied, check Privacy & Security, then retry. Use the original player if a source cannot be identified.

## Send a mix to a call

In **Audio routing**, choose **Add source**, select an interface and open **Input channels**. Pick the destination bus, select individual inputs or pair adjacent channels with **Stereo**, then choose **Apply**. For example, send guitar input 1 on one interface and keys 3–4 on another to the same bus. For separate recordings, choose **… → Add bus** and send the keys there.

The waveform button adds another device or app without replacing earlier connections. To change a device’s channels on one bus, open **… → Input channels** on its source card. One undo reverses the change. Drag between ports to connect channels individually or use **… → Send to**. Press Escape to cancel a cable. Select a cable for gain, pan or disconnect. **… → Presets** saves or recalls a patch.

Choose a stereo monitor and playback destination separate from every input device in the patch. If a device goes offline, reconnect it and refresh or choose another device. Bunla will not silently substitute a different interface.

Keep the caller on a separate local path. The app playback EQ and compressor affect only local playback. In Bunla Audio, choose **Monitor** on the first bus and pick a separate stereo output. Switch on any other buses you want to hear. The device at the bottom changes the destination for all monitored buses. In Studio, use the headphone menu on a bus. Both windows share the same routing rules. For live playing, prefer hardware direct monitoring.

The optional **Bunla Virtual Bus** audio device needs separate installation on a disposable test Mac. Read the [component setup and removal guide](https://github.com/budlion/bunla-studio/blob/feat/bunla-audio-routing/AudioDriver/README.md) before testing. A local developer signature may be refused. Keep platform protections enabled.

1. Open the receiver and select **Bunla Virtual Bus** as its input. Choose **… → Refresh devices** in Bunla. Clear **Record** on buses you do not intend to save.
2. Select **Virtual bus**, choose one connected bus and identify the receiving app under **Exclude return**. Remove any cable carrying that app from the shared bus, including muted cables. The selector checks the wiring. It does not restrict which authorized apps can listen. Confirm the physical sources, particularly when channel labels are missing. Do not use a whole-system source, hardware returns or an external loop.
3. Choose **Start and share**. Check the receiver meters first. The input is stereo at 48 kHz. Other apps with microphone access can also listen. The alignment buffer adds about 80 ms before device and receiver latency. Post-mix changes can take time to propagate. **Stop** cuts the send, stops capture and retains completed recordings. A receiving device may still drain its own buffer.

## Check the inputs and recording time

For a soundcheck, switch off **Record** on every bus. Choose a separate monitor output, start at low volume and press **Start**. Play one instrument at a time. Each connected hardware input shows a brief peak in dBFS before gain and mute. **Silent** means the interface is delivering zero samples. **No data** means no new frames arrived for half a second. Check the interface and channel before raising the gain. Stop before changing connections.

Turn **Record** back on for the buses you need. With the full 96 MiB available, the clock shows up to 08:44 for one stereo bus, 02:11 for four or 01:05 for eight. Studio also checks the space left in the project and the time left after the cursor. The countdown highlights its last ten seconds.

Recording and virtual sharing stop together. Handle pending takes and confirm **Start and share** again to resume. For a longer call without a recording, turn off **Record** on every bus before sharing. In that mode there is no recording timer and no WAV. Use **Stop** when finished.

## Standalone preview

### Software updates in 3.2.4-beta.1

In the standalone app, use **Bunla Audio → Check for Updates** or the waveform menu in the menu bar. The item shows the version when an update is available. The Audio copy inside Studio follows Studio. Audio 3.2.3-dev.1 predates this menu. Save any takes and install the first build with the updater manually.

A packaged build checks daily by default. Automatic downloads are optional. Turn on **Beta updates** to check both stable and prerelease builds. This starts on for a new preview installation and off for a new stable installation. A saved choice takes precedence. Turn it off to cancel a queued preview and wait for a newer stable release. You can still check manually with daily checks off.

Choose **Install on Next Launch** and confirm. The app keeps running until you quit. Closing the routing window alone leaves the menu bar app active. **Cancel Installation** withdraws approval before you quit. When the app can only show a ZIP in Finder, save your takes, quit and install the verified download manually.

### Controls

The mint headphones icon opens the companion. The round waveform button adds a source in Audio routing. In App mixer that button refreshes the list. A floating note marks active playback or a bus with a signal. Turn on Reduce Motion in macOS to hide it.

After connecting a source, press the triangle at the lower right to start routing. Press the square in the same spot to stop. Hover to see the action name. Only buses with **Record** enabled produce a take.

For a local build, run `bash scripts/package-audio.sh 3.2.4-beta.1 /absolute/new-folder`. Verify the ZIP against SHA256SUMS. The local signature has no Developer ID or Apple notarization. The menu offers playback and capture controls, patch recall, Stop all, and opening Studio if installed. **Open Bunla Audio at login** is off by default in the standalone build. macOS may request approval in Login Items. The Studio launch argument `--audio` does not offer login registration.

The red close button and **⌘W** stop capture. Active playback routes remain accessible from the menu bar. Choose **Review takes** there to return to pending recordings. Export each WAV to its own file, check the files and choose **Done** to release the temporary takes. **Clear** discards them after confirmation. In Studio, restore playback and choose **Add to project**, or export the WAVs and clear them.

If only pending takes remain, **Quit** offers **Review takes**, **Cancel** or **Discard takes and quit**. Discarding leaves exported WAVs in place. Before switching hosts, stop capture, restore active apps, finish your takes and close the window.

To remove the companion, switch off login, quit, and remove only Bunla Audio.app. Preserve Application Support/Bunla Audio for the other host. Remove an optional driver separately. Back up settings before rolling back. Keep a copy of the earlier patches if you need to reopen them in an older build.

## Test status

The test fixtures exercise the app tap adapter, stereo routing, the virtual device callbacks, effects, history and packaging without capturing a desktop. A real listener, an independent receiving app, hot-plug recovery and login after restart need separate acceptance on macOS. This preview is for testing, outside the stable update channel.
