# Bunla Audio on Mac

Developer preview for Apple silicon. No driver comes with the app. Use the Studio window or open Bunla Audio separately. Both share patches, playback settings and a single routing workspace. A busy window never takes over a recording.

Click the title at the top left to switch between **Audio routing** and **App mixer** without losing the patch. The line below counts sources and buses or playing apps. Use **…** for undo and redo in the current view. In the standalone window, press **⌘1** for routing or **⌘2** for the mixer. In Studio, the back arrow returns to Record once you stop audio and handle pending takes.

In the standalone window, a gold note follows a bus with signal or an active, unmuted player with its fader above zero. The player symbol indicates routing state. Use the bus meter to judge signal level. Reduce Motion hides the note. Reduce Transparency gives round controls an opaque fill. The title and both workspaces share the background of the selected skin.

## Listen to a quieter lesson

1. Play a lesson and a backing track in different apps. Open **Record → Audio → Audio routing** in Studio or **App mixer** in the Bunla Audio menu. Click the refresh arrow if the lesson is missing.
2. Pick the lesson. Choose a stereo device and start at a low level. In the standalone window, **Ready** means that the settings are waiting. **Active** confirms the route. Choose **Route** and grant the requested system audio recording access if you want to proceed. Playback uses the first two output channels. Check the headphone signal before turning it up.
3. Expand **FX** on the right of the row to add the three-band EQ or compressor. Try moving the compressor above the EQ, then use **Bypass all** to compare. The output fader and mute follow the inserts. Undo and redo operate on the selected app. Moving a fader once is a single edit.
4. **Restore** stops the route. Restore before switching outputs or unplugging. On a failure the original app can resume on speakers. Pause private material in that app first. A redirected app cannot simultaneously be captured in the same mix.

App playback requires macOS 14.2 or later and a matching Core Audio process. Some browsers, helpers, protected media and devices may be unavailable. Refresh after restarting a source. The previous settings belong to its bundle identifier. No playback route starts from a saved profile, login or undo. If permission is denied, check Privacy & Security, then retry. Use the original player if a source cannot be identified.

## Send a mix to a call

In **Audio routing**, click **Add source** to choose a microphone. Click the waveform with a plus at the top right to add a backing app. Each source has its own volume and mute. Drag the L and R ports to connect channels separately. In Bunla Audio you can also use the source’s **… → Send to** menu. Press Escape to cancel a pending cable. Select a cable for gain, pan or disconnect. Choose **… → Add bus** for a separate mix. Use **… → Presets** to save or recall a patch.

Keep the caller on a separate local path. The app playback EQ and compressor affect only local playback. In Bunla Audio, choose **Monitor** on the first bus and pick a separate stereo output. Switch on any other buses you want to hear. The device at the bottom changes the destination for all monitored buses. In Studio, use the headphone menu on a bus. Both windows share the same routing rules. For live playing, prefer hardware direct monitoring.

The optional **Bunla Virtual Bus** audio device needs separate installation on a disposable test Mac. Read the [component setup and removal guide](https://github.com/budlion/bunla-studio/blob/feat/bunla-audio-routing/AudioDriver/README.md) before testing. A local developer signature may be refused. Keep platform protections enabled.

1. Open the receiver and select **Bunla Virtual Bus** as its input. Choose **… → Refresh devices** in Bunla. Clear **Record** on buses you do not intend to save.
2. Select **Virtual bus**, choose one connected bus and identify the receiving app under **Exclude return**. Remove any cable carrying that app from the shared bus, including muted cables. The selector checks the wiring. It does not restrict which authorized apps can listen. Confirm the physical sources, particularly when channel labels are missing. Do not use a whole-system source, hardware returns or an external loop.
3. Choose **Start and share**. Check the receiver meters first. The input is stereo at 48 kHz. Other apps with microphone access can also listen. The alignment buffer adds about 80 ms before device and receiver latency. Post-mix changes can take time to propagate. **Stop** cuts the send, stops capture and retains completed recordings. A receiving device may still drain its own buffer.

## Standalone preview

Build with `bash scripts/package-audio.sh 3.2.2-dev.5 /absolute/new-folder`. Verify the ZIP against SHA256SUMS. The local signature has no Developer ID or Apple notarization. The menu offers playback and capture controls, patch recall, Stop all, and opening Studio if installed. **Open Bunla Audio at login** is off by default in the standalone build. macOS may request approval in Login Items. The Studio launch argument `--audio` does not offer login registration.

Stop and check all recordings before switching hosts. In Bunla Audio, choose **Review takes** if you are in App mixer. Export each WAV to a different file. Check the files, then choose **Done** to release the temporary recordings. **Clear** discards unfinished takes after confirmation. In Studio, restore app playback and choose **Add to project**, or export the WAVs and clear them.

Close the routing window before opening the other host. To remove the companion, switch off login, quit, and remove only Bunla Audio.app. Preserve Application Support/Bunla Audio for the other host. Remove an optional driver separately. To roll back, keep a copy of these settings and return to the previous application. Previous versions can still use the same routing patches.

## Test status

The test fixtures exercise the app tap adapter, stereo routing, the virtual device callbacks, effects, history and packaging without capturing a desktop. A real listener, an independent receiving app, hot-plug recovery and login after restart need separate acceptance on macOS. This preview is for testing, outside the stable update channel.
