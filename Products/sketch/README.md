# Bunla Sketch on iOS

This development target runs on iOS and iPadOS 17 or later. XcodeGen bundles the local Sketch editor and its four dependencies from `website/studio`. Keep that directory beside `Products` in the source tree. It needs no website, account, companion app or network connection to edit audio.

## Build an unsigned simulator app

From the repository root, use XcodeGen and Xcode. This example keeps generated project files and build output in a temporary directory.

```sh
work=$(mktemp -d)
mkdir -p "$work/Products/sketch" "$work/website/studio"
cp Products/sketch/Sketch.swift Products/sketch/project.yml "$work/Products/sketch/"
cp website/studio/suite-child.js website/studio/sketch.html website/studio/sketch.css website/studio/sketch.js \
  website/studio/sketch-pcm.js website/studio/suite.css "$work/website/studio/"
xcodegen generate --spec "$work/Products/sketch/project.yml"
xcodebuild -project "$work/Products/sketch/BunlaSketch.xcodeproj" \
  -scheme BunlaSketch -configuration Debug -sdk iphonesimulator \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath "$work/Derived" \
  CODE_SIGNING_ALLOWED=NO build
echo "$work/Derived/Build/Products/Debug-iphonesimulator/BunlaSketch.app"
```

## Record and recover

- **Record** requests microphone permission on demand. The Apple app uses AVAudioRecorder for a foreground mono 48 kHz PCM take. A browser uses its own MediaRecorder codec in a secure context when the page and device allow microphone access. The file picker remains available without permission.
- **Stop** adds the take to the same editor. **Cancel take** discards the pending recording. Leaving the foreground or reaching two minutes ends capture. Sketch tries to keep usable partial audio after interruption. A recording must contain at least 0.1 seconds. Previous takes and selections remain in place on failure.
- **Selection** previews the highlighted region. **Full take** previews the original recording. A new microphone take initially selects up to the first 90 seconds. Drag either endpoint or use the start and end buttons to adjust it.
- **Send to Studio** reviews the selection and start bar. **Share** presents the system share sheet where supported. **Save WAV** exports through Files on iOS or downloads in a browser. Only the selection leaves Sketch, as 16-bit 48 kHz PCM in `Bunla-Sketch-T<n>-B<bar>.wav`. Studio import is a separate step.
- Keep up to three takes in this session. Save clips before closing, refreshing or removing a take. Unsaved audio cannot be recovered after process loss. Native temporary recording and export files are removed when their operations finish. Choose a destination you trust when sharing or saving.

## Local checks

With the website's Playwright dependency installed and Chrome available, run from the repository root.

```sh
export NODE_PATH="$PWD/website/node_modules"
node --test website/checks/sketch-pcm.test.mjs
node website/checks/sketch-capture.cjs
```

Set `BUNLA_TEST_LONG=1` for the two-minute recording check. Pass the path to an assembled Sketch HTML file as the first argument to check that build. Chrome is muted and receives generated input. The native bridge, permission response and sharing destination are simulated. The simulator build checks compilation and bundling only. Real device permission, playback, interruptions, Files and system sharing require separate hardware verification.
