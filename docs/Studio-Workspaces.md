# Studio workspaces

Use the title bar grid to move between tools. Return to Studio for the arrangement. The [scope and design decision](https://github.com/budlion/bunla-studio/issues/70#issuecomment-8195594190) separates publishing the companion pages from shipping native builds.

![Simplified Chinese tablet layout, browser at 1024 by 768](images/companions/suite-zh-picker-1024.png)

[English desktop layout at 1280 by 800](images/companions/suite-en-picker-1280.png)

| Workspace | What stays in this session | Boundary |
| --- | --- | --- |
| Studio | Project, selection and edit history | End recording or finish the current operation before leaving |
| Play | Performance controls | Stop sounding notes on departure |
| Audio | Mac routing desk | Restore protected outputs and address pending takes before leaving. Web links to the project mixer. iPad explains the Mac requirement |
| Sketch | Local takes and selected frames | Finish or cancel capture before switching |
| Set | Rehearsal handout and cues | Save replies as files |
| Sessions | Practice and stem selections | Preview pauses when hidden |
| Reel | Current score and display controls | Finish or cancel an export |
| Remote | Pairing in the current session | Capture into a Mac Studio project uses separate, explicit host authorization |
| Review | Local mixes and notes | Export notes before quitting |

## Ownership and recovery

The Apple view keeps one native project owner. The six bundled pages have private WebKit data stores. Their activity handler accepts a Boolean from the loaded main frame and has no transport or project mutation commands. The dedicated Studio recording host still owns the recording capability. Play and Studio keep their existing music models. The project format is unchanged.

The web launcher retains each visited same-origin frame. Only the active frame can report recording or export state. It checks sender and origin. The Studio document and two capture pages have same-origin microphone policy. Selecting a cell never requests media. A failed load offers a retry. A new session does not restore unsaved buffers. Set, Sessions, Reel, Remote and Review still use Chinese text inside the bilingual navigation.

Use the locally served ZIP or hosted app for the launcher. The portable single HTML remains an arrangement editor. To roll back the launcher, revert the Studio integration while preserving the individual pages. Projects need no migration.

## Verification

- Local Apple silicon Mac, Xcode 27.2. Debug builds of Bunla and BunlaMobile for the iOS simulator compiled with Swift warnings as errors. Compared all six files in both bundles. The Mac development seal passed. No distribution credentials were used.
- Build Tests/SuiteNativeCheck.swift with compile_app_test in Tests/support.sh. Fourteen assertions cover activity, permission, render, menu, protection and project history. Compile Tests/SuiteWebKitCheck.swift with swiftc -parse-as-library, then pass the Mac app Resources directory to the executable. All six pages loaded with no permission request. A Set selection survived other page loads.
- On a built website run node checks/suite-hub.cjs. English and Chinese runs used the Worker header implementation with local assets and simulated touch and permissions. The tests cover the grid at eight widths, navigation, mixer context, history, load failure, retry, hidden state and sender checks. Test ZIP routing separately with checks/offline.cjs. No physical iPad, real microphone or audio routing was used for these checks.
- This evidence covers the development candidate. Production download, protected branch and TestFlight results must be recorded separately.
