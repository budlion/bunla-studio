# Bunla Virtual Bus

[Issue 22](https://github.com/budlion/bunla-studio/issues/22) · Developer preview · Apple silicon · macOS 14 or later

## Decision

An app must be able to subscribe to a live mix while the performer keeps listening to a separate monitor. A system-visible input requires a device provider. ScreenCaptureKit and a Core Audio process tap can supply source audio but neither publishes a microphone to another process. An existing third-party return can depend on the user's hardware or on an extra installation with different channel and feedback rules.

The opt-in component uses the [Apple Audio Server plug-in interface](https://developer.apple.com/documentation/coreaudio/audioserverplugindriverinterface). It publishes one fixed device and two stereo streams. Core Audio supplies the cross-process transport and a common device clock. There is no shared file, socket service, network connection or kernel extension. Both directions decline default-device selection. The device name stays **Bunla Virtual Bus** when a musician changes the source bus in the app. Existing projects and saved patches require no migration.

```text
selected sources → routing canvas → one chosen stereo bus → output-only AUHAL
                  ↘ monitor mix → headphones                   ↓
                              Bunla Virtual Bus output → timestamped PCM
                                                               ↓
              receiving app ← Bunla Virtual Bus input ← live frames or silence
```

The output stream exists to transport the selected mix. It is not a general playback destination. The driver filters publisher clients by their host-supplied Bunla bundle identifier. This guards against accidental sends. Bundle identifiers do not establish a trusted code signature. Treat the input as a shared microphone. Any application that can open that input can receive the live mix. Keep private sources and the call return out of the published bus. A stable release requires a separate review of client identity, physical isolation and installation.

The driver reads only matching frame times for the active publisher. A stopped publisher invalidates its generation even with a receiver open. A missing or stale frame becomes silence. Input and output are fixed at 48,000 Hz, two interleaved 32-bit float channels. Client software may resample or downmix that format. No timing or format settings change on the actual interface.

## Build and verify without installation

From the repository root on an Apple silicon Mac with Xcode, run

```sh
bash Tests/VirtualBusCheck.sh
```

This compiles the driver in a private directory, verifies its local signature and opens that exact bundle with Core Foundation. A test process enumerates the factory, translates the UID, checks both streams, then calls the actual device callbacks in a simulated HAL cycle. Synthetic sender and receiver processes use anonymous pipes to exercise that host. No microphone, live application audio, installed device or administrator access is used.

A local run on macOS 27.3 passed these checks. A second run compiled the staged C plug-in and fixture with AddressSanitizer and UndefinedBehaviorSanitizer (`-fsanitize=address,undefined`) and passed without diagnostics.

| Check | Result |
| --- | --- |
| Factory, properties and formats | One device, stereo input and output, correct UID, no default eligibility, invalid buffer sizes and rate changes rejected |
| VIRT-01 · sample identity | 192,000 synthetic stereo frames at 48 kHz, 64–2,048 frames per block, every left and right sample matched exactly |
| VIRT-02 · isolation | Two fixture readers received the same samples. A third-party sender and the system's mixed output could not overwrite them. A competing Bunla publisher was refused. |
| VIRT-03 · time and bounds | Ring wrap, expired frames, missing frames, infinities and NaNs checked. The fixed ring holds 16,384 frames in 512 KiB. Frames older than 250 ms are silent. |
| VIRT-04 · stop and recovery | A test found stale audio after stream reactivation. Rotating the publisher generation on activation changes fixed it. Stop, reactivation, simulated client removal without StopIO and transfer to the companion all passed. |

The synthetic host caught an invalid factory UUID before deployment. This evidence covers the actual plug-in code under a mock host. The system HAL, AUHAL connection, receiver permissions, call-app selection, mono downmix, measured latency, clock drift, process crashes, upgrades and removal still require a dedicated test Mac. Do not infer those results from the fixture.

## Optional system test

Installing a HAL plug-in affects all users on the Mac. This developer build is locally signed. It has no Developer ID signature, notarization or signed installer. Use a dedicated development machine only, with an administrator's approval. Ordinary Studio, the companion and the test command above do not install anything.

1. Create a private staging folder and build a fresh bundle. The destination must not exist.

   ```sh
   stage=$(mktemp -d)
   bash scripts/virtual-bus-build.sh "$stage/BunlaVirtualBus.driver"
   codesign --verify --strict "$stage/BunlaVirtualBus.driver"
   ```

2. Save open work. Check and record the Mac's current input and output. Quit audio applications. An administrator can copy just that verified local bundle into `/Library/Audio/Plug-Ins/HAL/` as `BunlaVirtualBus.driver` with root ownership, group wheel and no write access for other users. Avoid merging bundles. Restart the test Mac using [Apple's plug-in installation procedure](https://developer.apple.com/documentation/coreaudio/creating-an-audio-server-driver-plug-in).
3. In Audio MIDI Setup, check for **Bunla Virtual Bus** at 48 kHz. The previous defaults should be unchanged. If loading is blocked, leave security settings in place. Remove the test bundle and use the internal mixer.
4. Choose a named bus with a test microphone on the left and a test backing source on the right. Keep the receiving application's return on a separate local monitor. Exclude hardware loopback and whole-system capture. Publish once from the routing workspace and select **Bunla Virtual Bus** as the receiver's input. Allow access only when the test requires it. Check both channels, gain, mute, mono compatibility and a second receiver. Verify no caller return or duplicate monitoring. End publication and confirm silence while both receivers remain open.
5. On the test machine, record the block size, actual sample rates, end-to-end latency, drift, dropouts and recovery after denial, sleep, unplugging a source, quitting the sender, relaunching a receiver and closing the host. Retain only synthetic fixture measurements.

To remove, stop publishing, return receivers to their prior inputs and quit audio applications. An administrator can move just `/Library/Audio/Plug-Ins/HAL/BunlaVirtualBus.driver` outside the HAL folder. Restart and verify the device is gone and the prior defaults and Studio recordings remain intact. For an upgrade or rollback, preserve the removed version separately, install the selected complete bundle, restart and repeat the device checks. Do not modify any other driver.
