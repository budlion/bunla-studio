# Bunla Studio release notes

## Unreleased · Audio playback and outputs

- Play and pause now stand out in the center of the Audio controls. Both skip buttons keep their original target width in narrow windows.
- Control running Spotify and Music from a channel, including in the menu bar panel. Playback control asks for Automation only after a direct action.
- Trace assigned and routed players separately. Follow the system output, pin a player to a stereo pair, or add empty outputs. Overview shows only wired recording buses.

## Unreleased · Mac channel effects

- Set independent left and right effects, then process the stereo pair once. Edit an app or one send from Routing, Mixer and Overview. The standalone Audio menu bar opens the full workspace. Close the last workspace to stop capture and sharing.
- Muted playback no longer stores delay echoes for the next unmute. Per-channel settings need the new build. Older settings are backed up on first upgrade.

## Unreleased · Studio, practice tools and Mac downloads

- Mac title bars now follow the window theme. The six companion tools have separate iPhone and iPad development targets. Product names use consistent spacing across devices.
- In Tempo, swipe through 32 common meters or set both values on the main screen. Changes during playback take effect at the next bar. The settings sheet keeps Cancel visible on small phones.

- Use the Tempo panel for click accents, quiet beats, subdivisions, sound and level. The Studio rack, four-bar take, Set and Sessions keep their own clock. Open the full Tempo trainer below the workspace grid. Leaving it stops practice without changing project speed.
- Sketch, Sessions, Set, Remote, Review and Reel each have a standalone Apple silicon application. DMG downloads appear after notarization and release verification. Existing Studio, Play and Audio update feeds keep their original ZIPs.

## Unreleased · Bunla Tempo 1.0.0

- Practice with six metronomes, editable accents, mixed groupings, subdivision and silent bars. Save presets and review local practice history. The standalone targets do not change Studio project formats or the existing apps’ updates.

## Bunla Play 1.0.0

- Choose keyboard, guitar, drums or guzheng. Play on screen or connect one MIDI input. Practice starts with a visible target and ends with a controlled gesture.
- Compare a three-slot effects chain with the dry instrument. Drag to change order or use the arrow buttons. Undo restores the previous settings.
- The web edition works offline after a complete first load. The Mac, iPhone and iPad editions carry their own instrument bank. English and Simplified Chinese are available in each edition.

## Unreleased

- Use the title bar grid in Studio on Mac, iPad or the web. Switch between nine workspaces and return to the same arrangement. Studio keeps open companion drafts during this session. Finish active recordings and exports before switching. System routing requires a Mac.

- Launch Sketch, Set, Sessions, Reel, Remote and Review from their individual website pages. Work in one browser tab per tool. Save a local copy of each take, export or handout before closing it.

- Open Bunla Set from Web Studio or Web Play. Prepare a Chinese rehearsal handout for one part with a revision, personal cue and optional reference mix. Practice from two bars before entry or use elapsed time.
- In Bunla Sketch, compare up to three local recordings and export only the selected frames as PCM WAV. The matching Mac and iOS Studio builds preview named Sketch files under **Import audio** and insert one new track with one-step undo.

- Play and Studio can repeat a custom range of bars, edit imported notes in place and undo corrections. A practice code shares a repertoire position and settings.
- Record a single instrument in Play and save the performance with velocity, sustain and the applied effects board. In Studio, choose a starting bar for a take or an imported part. Undo removes the new track in one step.
- On Mac, Audio and Studio can play one app through several fixed stereo outputs. In shared mode, Master limits the combined signal of each output pair.

## Studio and Audio 3.4.1 · Play 1.1.1

- Play and Studio remember progress for each repertoire piece locally. Open a passage in Studio with a practice code or a web link. Choose where a new track starts and undo the insertion in one step.
- On Apple devices, Play waits for the foreground before opening a newly selected MIDI keyboard. Disconnecting cancels the pending switch.

- Play and Studio share 200 offline single-line studies in Live Score. Search in Chinese or English, choose a piano or guitar level and return to your original score after practicing. The [catalog notes](docs/Repertoire.md) explain excerpts and editions.

- A late route start now checks the latest outputs before reporting playback. If a device disappears, is replaced or changes rate, check the interruption notice before restoring.

- On Mac, open **Audio path…** on a player's output in Audio or Studio. Check the active device and channels, clock, sample rates, mute and solo state, recent level and effects without changing playback.

- Live Score practice in Play and Studio now pairs a wrapping score with a playable guitar neck or piano. Switch surfaces at the same beat, reveal note names, or loop a short passage with fewer hints on each pass.

- The website now opens with Studio, Audio and Play side by side. [Explore Play](https://bunla-studio.app/play.html?lang=en) or [try the Audio mixer](https://bunla-studio.app/audio.html?lang=en#mixer). Existing performance and listening links still open directly.

## Studio and Audio 3.4.0 · Play 1.1.0

- Play opens in free performance. Choose Practice for guided steps, or open Live Score directly.
- The Studio guitar blueprint now uses the same hardware-style controls as the Mac Audio board. Instrument jacks and monitor speakers show where a cable connects. Connection lights do not indicate signal level.

- Open a local PDF in Live Score, then link MusicXML or MXL to compare the original page with the playable score. Compatible Mac builds can request recognition from an independently installed Audiveris. The original stays available while the reader is open.

- Open Live Score in Play and Studio. Follow up to three parts with independent trails or switch to a steady line during playback. Read a local MIDI or MusicXML file in Mist Blue or Candy Purple, or practice one part with touch or MIDI.

- In Play on iPad, tap the label or arrow to choose a MIDI input, channel, keyboard range or effect. The menu keeps focus until you make a choice or dismiss it. Touch the instrument to resume playing.

- Carry a pedalboard from Play to Studio or to an Audio send. Use up to 16 nodes with repeated effects and parallel branches. Save a JSON copy, preview it on the destination and apply it as one instrument edit. Studio keeps the previous rack and uses v4 projects only when a board is present.

- Bunla Audio and Studio on Mac now let you wire effects for one app or one send. Open **Graph** in the effects rack to combine 13 built-in effects, repeat a processor or blend parallel branches. The editor keeps incomplete wiring in a draft. Recording locks structural changes. Keep a separate copy of older presets before upgrading.

- Bunla Play offers 40 offline sounds. Search in English or Chinese, filter by instrument family and star favorites. Open the picker with ⌘K on Mac or tap the instrument name on iPad.
- Mac and iPad remember your MIDI input and start listening when Play opens. Use the arrow button to switch keyboards. The separate stop button clears sustained notes without disconnecting. Mac adds an edge-to-edge window and a separate round Quit button.

- Bunla Play for Mac opens its offline instrument panel again on systems where the sandbox prevented WebKit from starting. The instruments and lessons remain available offline.
- In Studio on Mac, open **Audio routing → Guided setup** to record a dry part against a reference or record two parts on separate tracks. Check the takes together before adding them to the project.
- In **Output settings**, click the device name to drag devices into order. Check the proposed destination before applying. Option–↑ and Option–↓ also move a focused row.
- When a recording device disappears, review the captured part before starting another take. Check the warning if macOS cannot confirm a disconnected player is muted.

- On Mac, select a routing cable and click **+ FX** to apply EQ and compression on the way to one bus. Keep a dry recording on a second bus, bypass either processor while running and save the chain in a routing preset.

- On Mac, open **… → Output settings…** to rank devices and choose **Auto · Priority order** for individual players. The device list refreshes as hardware changes. A separate opt-in switch lets the macOS default output follow the same order.
- Choose a stereo pair on a multichannel interface. Adjust left and right separately, link a pair or move all channels together. Output trims affect routed playback only. Recordings and virtual sends keep their levels.
- On Mac, routing an app to an interface with microphone inputs now keeps the hardware inputs outside the app tap. Recording from a microphone remains a separate choice. Repeated or backward USB timestamps no longer trigger a second fade when playback catches up.
- When a player already uses the selected stereo USB DAC at 44.1 or 48 kHz, Bunla can use the device clock directly. Check the active player’s output menu for the clock mode and rate. Listening tests on the Mojo 2 are still pending.
- In standalone Bunla Audio, **⌘Q** stops capture and sharing, restores routed players and checks exported WAVs before quitting. You can review or discard unsaved takes. **⌘W** keeps player routes and optional system output switching active in the menu bar.
- On macOS 14.2 or later, route a player in Mixer, wire it to a recording bus and leave Monitor off. Studio and Audio can record the processed sound while you listen. Mixer effects, levels, mute and solo also affect linked sends. Stop keeps playback running. Restore ends the linked session.

## 3.3.0

- In the Bunla Audio console, click **No routes** under **Master** to open routing controls for individual apps. Once connected, click the output name or count to restore a single player.
- Studio and Audio on Mac now wait for stereo USB outputs to become ready, including DACs with no input channels. If routing fails, the message identifies where startup stopped.
- In standalone Bunla Audio on macOS 14.2 and later, open **Overview** (⌘3) to see recording buses and app playback together. Click a source or destination to trace its cables, adjust levels and export a take. **Routing** (⌘1) and **Mixer** (⌘2) keep the same session open.
- Adjust the backing track or mute the app master without changing the input recorded to WAV. Undo follows the last edited control. A pending take keeps its recording patch locked while playback remains adjustable.
- Open Bunla Audio from the website navigation to try the mix, see the native console and find the stable Mac download. Both apps keep their own update channel.

## 3.2.5

- Jump from an app’s routing card to its mixer strip. Recording a playing app on macOS 14.2+ uses a private audio tap when its process can be identified. Discovery errors now show the macOS code.
- In Bunla Audio, page through a narrow console or click its range to find any app. Master stays visible and shows a note when signal passes. The separate System slider follows the default Mac output and keyboard volume controls.

- Fixed app playback to the MOTU M4 on Mac. The mixer checks clock synchronization and keeps the disabled eight-channel input separate from the app signal on outputs 1–2.

- Standalone Bunla Audio keeps **Routing** (⌘1) and **Mixer** (⌘2) in the title bar. On macOS 14.2+, it opens in **Mixer** and remembers your choice of **Console** or **List**. Studio keeps its existing list.
- Choose a stereo output and click **Route** to mix a player. Use the fader, pan, mute and solo, or click the EQ graph to edit effects. **Master** controls routed apps only. Its optional limiter works per route, and its meter shows an overview of processed levels.

## 3.2.4

Studio 3.2.4 is the stable Mac release. Bunla Audio 3.2.4-beta.1 is a separate public beta. Both Mac apps are for Apple silicon.

- On Mac, choose **Check for Updates** in Studio or standalone Audio. Each app remembers its own **Beta updates** setting. Turn it on to follow the newest stable or prerelease build. Turn it off to cancel a queued beta without downgrading.
- Audio can check daily and download verified updates while its window is closed. Confirm installation for the next launch or cancel before quitting. Audio 3.2.3-dev.1 needs one manual upgrade to get this menu.

## 3.2.3

- The Studio Mac release and the separate Bunla Audio 3.2.3-dev.1 preview have Developer ID signatures and stapled Apple notarization tickets. Install this first signed update manually if your current copy was signed locally. CI archives remain development builds.

- In Web Studio, open **Learn** to answer four beats or enter with the third violin in the Canon. Compare your part with the original before keeping a copy. Recover the previous draft from **Project → My versions**, even after a reload. Listen for the pipa in *Jiangyue* or compare the two rhythm guitars in *Twin Echoes*.
- Tap **1/16** before recording to keep the spacing of a strum. **Export → Last take · v3** saves just your part. **Strudel · Selected track** previews what changes in the pattern before you save it.
- In the standalone Bunla Audio preview, a round Start button turns into Stop in the same spot. The button uses Liquid Glass on macOS 26 and later. Hover for the action name. A translucent title bar blends into the solid canvas on both desks.
- Mac audio routing shows how much recording time is left and warns when a virtual send will stop with the take. Monitor without a recording deadline by switching off **Record** on all buses. Each connected hardware channel shows the input peak and distinguishes silence from a stalled stream.
- On Mac and iPad, use **Project → Insert part from JSON** to hear a single v3 note track at the chosen bar and add it in one undoable edit. Leading rests follow the destination tempo, and existing vocal recordings stay in place.

## 3.2.2

Record an instrument and a backing app on separate buses, then bring the takes into the score together. On Mac, open **Record → Audio → Audio routing**.

- Choose channels from several interfaces at once. Pair adjacent inputs in stereo or send them independently. Reopen **Input channels** on the source card to change a bus.
- Star a player in App mixer to keep its settings within reach while it is silent.
- **Strudel** keeps your draft when you return to Arrange. **Listen** builds the current pattern and plays it in one step.
- Add interface inputs or an app with the waveform button. Choose **… → Add bus** for a second stereo mix. Adjust a cable’s gain or pan. Undo and redo stay with the patch.
- Click the title to open **App mixer** on macOS 14.2 or later. Choose a stereo destination, lower the level and click **Route**. The playback preview includes per-app mute, volume, EQ and compression. Restore the output before disconnecting headphones.
- **Virtual bus** requires a separate optional driver. The release does not install a driver. System capture can include notifications and calls.
- On iPad and iPhone, output follows the system route. A saved Mac output identifier no longer appears as a selectable mobile device.

### Separate Bunla Audio preview

The [standalone Mac companion](docs/Bunla-Audio.md) has its own preview download. Press **⌘1** for routing or **⌘2** for mixing. Pick one shared monitor output, check which players are routed and export each take to a different WAV. **Done** checks the files before releasing the temporary recordings. Closing the window stops capture and keeps pending audio in the menu bar under **Review takes**. Close one host before opening the other.

## 3.2.1

- On iPad and iPhone, **Play instruments** connects to the first available hardware MIDI input for notes. Returning to the stage restores the last working port and channel, even after a restart. Tap **Disconnect** to pause automatic connection until you connect manually.
- The MIDI panel refreshes as USB ports appear and reports scan errors. Bunla skips controller ports such as MCU/HUI when choosing a keyboard. The recording desk still lets you choose the input for each take.
- The Mac ZIP fixes the missing resource signature in 3.2.0. Packaging now checks the entire app before archiving and after extraction. The Apple silicon build uses a local signature. It has no Developer ID or Apple notarization, so macOS may still block the download.

## 3.2.0

- The two Web Studio buttons on the home page take turns lifting a gold note. In Web Studio and the Apple app, the note floats beside Play for the entire song, including loops. It disappears when playback stops. Reduce Motion keeps the controls still.

- Returning players can open Web Studio while it checks for updates. The launch button stays centered on phones and wide screens. A slow connection keeps you on the site where you saved your work.

- Open Web Studio on a fresh browser to play the rock version of **Twin Echoes**. All 7,927 notes across the three full arrangements are editable offline. **Project** also contains **Jiangyue**, **Three Violins** and the original short studies. Saved drafts take priority.
- The browser follows bar tempos, ramps and note timing through playback and WAV export. Use **Stage → MIDI** in Chrome or Edge over HTTPS to record keyboard velocity and sustain.

- Web Studio checks for updates when you reconnect. Keep playing in open tabs and choose **Update now** from the cloud menu after saving. A failed download leaves the previous offline editor available.

- Open **Parallel Canon in D** in Web Studio to try the effects blueprint. Route 13 pedal types, compare A and B, change a cable's level or mute one branch.
- Mix with channel EQ, two independent rooms, sidechains, master compression and limiting. Analyze an exported mix for integrated loudness and true peak.
- Draw or type seven automation lanes, then transfer settings to the Mac app using v3 JSON. Convolution and Audio Units still require the native project.
- Place pedal and Room A scenes on the timeline. Listen for the changes in **Canon in D · Four guitar sounds**. Single-bar playback now follows the mix at that bar.

- Web Studio has a [Stage](https://bunla-studio.app/studio/?lang=en&stage=1) beside Keys. Sweep across strings, finger a melody, play two manuals or drum with both hands. All 40 instruments are available offline. A take becomes editable notes with one-step undo and redo.
- On supported browsers, choose **MIDI** in Stage to play the selected track from a controller. Leaving Stage disconnects the input.

## 3.2.0 Preview 2

- [Try Web Studio](https://bunla-studio.app/studio.html?lang=en) from the keyboard button in the header or the second section on the homepage. Finish a duet, open a copy and arrange it offline.
- Switch among 40 sounds, including erhu, accordion, harmonica and electric guitars. The string ensemble now plays its own sound.
- Open **Bunla Studio → Check for Updates** on Mac. Pick a channel and let the app check for newer versions and download a verified ZIP. Install Preview 2 manually to get the updater. This Apple silicon preview remains unsigned and requires manual installation.
- Export your score as Web JSON, Bunla v3 JSON, MIDI or a supported Strudel pattern. Export stereo WAV for listening. See [format limits](website/studio/Formats.md).

- [Play a two-bar duet](https://bunla-studio.app/duet.html?lang=en) with a partner. Export both parts to a project that Preview 1 can open. Take the [printable music games](docs/Family-Music.md) to a lesson.
- The practice library accepts folder paths with spaces and percent signs, with or without a trailing slash. Copies in other folders stay separate.
- The current source build adds a skippable invitation, a quiet option in the native duet, separate practice copies and a direct way into piano ear practice from Learn or All tools. A custom ear-practice ending can be exported before leaving.
- The sixteen lessons start with listening. Hear the guitar and a new piano voice before moving on. Choose an original or an auditioned variation. Earlier checks and language preferences carry over. New installs use Chinese when it is the first preferred language, English otherwise.

- [Open the listening room](https://bunla-studio.app/?lang=en). The new Jiangyue and Twin Echoes scores each contain 17 tracks and 37 bars. Follow the public-domain score in Three Violins, a 57-bar performance with cello and harpsichord. Switch between highlights and full performances, then download the editable projects. The three-string study includes jump points and its own score.

- Audition any detected note, including a note beyond the first 30 seconds. Correct its pitch before adding the track.
- Adjust one captured app across every connected bus in Quick mix or the Bunla Audio menu. Active routing and pending Loopback takes block normal Quit in both Mac hosts. After a WAV export, verify it and clear the pending take.
- Undo follows the focused editor. The arrangement, lesson and Stage histories reject delayed shortcuts after a revision change.

- The app is now Bunla Studio. Existing libraries, plug-ins, preferences and unfinished patterns stay in place. Exports use the Bunla name. Strudel imports accept both cycle headers.
- Bunla Studio 沿用原工程库、插件、偏好和草稿。新导出使用 Bunla 名称，旧版 Strudel 周期标记仍可读取。

### Studio 3.2 development preview

- Play a 47-string concert harp, a 21-string guzheng or a seven-string guqin on Stage. Fast sweeps reach every crossed string. Guitar, bass and guqin support holding a stop and plucking with a second finger. String movement follows the attack and settles at rest. Reduce Motion keeps a static highlight.

- Stage reserves the WAV buffer once per export to reduce memory growth across repeated mixes and stems.

- Record a mic or a guitar through pedals on the selected interface channel. Audition the incoming take and transcribe a single melody from a waveform selection. The new note track follows the tempo map. Undo removes it without touching the original audio.

- In lesson 3, fill beat three with any pitch. Notes offers optional key and pentatonic guides. Piano practice can show the gap between two correct notes. A selected note retains its original key when you page across a modulation. A duplicate MIDI Note On for a held key no longer counts as a second practice answer. On iOS the Stage audio engine starts on demand.

- The clock displays rendering progress without moving the project title or transport controls. The Instruments button has a larger touch target.

- The Mac Studio menu updates with language and track changes. Effects share a submenu. All tools keeps the full catalog.

- On Mac, All tools, Learning center, Loop, Project versions and JavaScript open inside Studio. Drag handles respond to contact. Undo and Redo signal a successful edit, including a keyboard command. The Strudel side panels move independently of the text view.

- On Mac, Record → Audio → Loopback combines driver inputs with selected application audio. A separate Bunla Audio preview shares the same exclusive workspace and recording locks. The patch and quick mixer use the current theme. This preview does not change system playback or install a virtual microphone.

- Each skin has its own window and project title colors. The Mac title bar keeps a single colored title and its background when you switch desks. A rabbit wearing headphones appears in the Dock and on the Home Screen. Purple stays the default.
- 九款皮肤各有对应的窗口标题和工程名颜色。切换工作台时，Mac 标题栏保留皮肤底色，只显示一个彩色标题。应用图标换成戴耳机的小兔，默认保留糖果紫。

- Tools and Strudel panels enter gradually and close with a shorter movement. Changing a clip or automation lane blends the two drawings in place. Blueprint zoom follows the display and yields to gestures. Moving the playhead reuses unchanged note drawings.

- The Studio header reads the installed app version. 制作台顶部的版本号跟随安装包更新。

- Mac builds now require Apple silicon and macOS 14+. Run the Skill and CLI in an arm64 terminal. Existing Studio projects remain readable. Playback, monitoring and recording share one audio adapter. The current SDK uses the new audio calls on version 27 and later.
- Mac 版仅提供原生 arm64 包，最低支持 macOS 14。命令行与 Skill 使用原生终端，旧工程格式不变。界面更新了滚动、文字样式和确认对话框，播放、监听和录制统一按系统版本调用音频接口。

- Xcode 26 builds use the audio APIs bundled with that SDK. Xcode 27 builds select newer methods on supported systems. Both builds use the same project format.
- Updated native file export, drag and drop, text selection and command-line paths. The SDK check now includes early deprecation notices on supported compilers.
- In the performance desk, choose a Studio editor from the Mac menu. Recording and open dialogs protect the current task. Finishing a blueprint commits only the final change.
- Switching projects waits for a checkpoint. Strudel drafts with uncertain links default to new tracks. Live requests use a fresh control revision after undo, redo and loop changes. [Design and compatibility](docs/Architecture-3.2.md)
- 现在可从演奏台通过菜单切回指定编辑器。蓝图只提交最终变化。切换工程前等待存档，Strudel 来源变化后默认写入新轨。

- The Advanced button stays at the top of All tools. On Mac, use a dedicated scrollbar beside the last column when the list overflows and switch tools from the menu bar without closing the directory first.

- **Strudel workspace** fills the Studio window. Switch between code and the arrangement with ⇧⌘J. Use up to eight local drafts per project, search, go to line and preview before writing. Update linked tracks in one undoable edit, or keep both versions on separate tracks. A manual note change blocks an in-place update.
- **Strudel 工作区**可铺满窗口，与编曲视图双向切换。每个工程可保留八份本机草稿，支持查找、跳行和试听。更新关联轨前检查手动编辑，写入后可一步撤销。

- **All tools** groups playing, recording, editing, effects, file actions and settings in one bilingual, searchable directory. On Mac, open the Studio menu or press ⌘K. On iPad, tap the four squares in any orientation.
- The light bulb shows a listening tip for the selected editor. Settings (⌘, on Mac) controls tips, language, themes and WAV options. JavaScript editor, Strudel and AI Arrange moved to Project → Advanced.

- Undo and redo show the last action in the active editor. Studio restores the selected track, playhead and loop. Performance styles, Strudel draft actions and Settings have independent histories. Local performance control now supports `redo` alongside `undo`.
- 撤销和重做跟随当前编辑器，恢复音轨选择、播放位置和循环。演奏风格、Strudel 草稿操作和设置分别保留历史。

- **Learn** opens sixteen bilingual exercises with hints, beat counting, original playback, local progress and a path back to each Studio tool. Practice uses a separate in-memory score.
- **Record → 4-bar take** counts in, follows the arrangement and lets you play on screen or via MIDI. Listen in full before inserting a new track.
- **Compare rigs** auditions the original and two pedal chains. **Strudel** can now audition the original, new tracks alone or the full ensemble.
- **AI Arrange → Arrangement plug-ins** loads versioned JSON recipes. The offline CLI can produce the same proposed edits with `--plugin`.
- Resize or focus editors, keep a compact mixer beside the workspace on panoramic displays, and give instrument keys and blueprint controls more room.

See the [English guide](docs/Studio-Guide.md), [Chinese guide](docs/Getting-Started.zh-CN.md) and [architecture review](docs/Architecture-Review-2026-12-19.md).

## Version 3.0.0

18 December 2026 · [Downloads](https://github.com/budlion/bunla-studio/releases/tag/v3.0.0) · [简体中文](#正式版-300)

Record a guitar part on the performance desk. Return to Studio, choose **Insert take** and place it on a bar or at the cursor. Your other tracks stay put. Undo removes the added parts and any extension to the timeline in one edit. [Recording guide](docs/Take-Transfer.md)

- On phones with larger text, the bar picker keeps its number visible. Full meter values are available in track details.
- The [Strudel editor](docs/Strudel.md) reads polymeters, ties, repeated notes and additional voices, including oboe, accordion, harmonica and guqin. Import is limited to finite patterns.
- Use [agent capabilities](docs/Agent-Capabilities.md) to inspect permissions, classify short requests offline and export level-matched alternatives without applying them.
- Switching to instruments queues the Studio save on the serial writer. Recovery checks changed bytes before rotating the backup.
- [Verification](docs/Validation-3.0.0.md) includes device, accessibility and deployment limits. The universal Mac build needs macOS 14 or later. It has no Developer ID signature or notarization. The iOS build is for the arm64 Simulator only. Back up existing projects before upgrading.

### 正式版 3.0.0

在演奏台录好一段，回到制作台就能把它插到当前光标或指定小节，保留原编曲。一次撤销即可移除新增轨和延长的小节。请在录下一段或退出前完成插入。

Strudel 新增复节拍、延音、重复拨弦和多种乐器。Agent 可查询权限、离线理解中英文短指令，导出等响度试听。切到演奏台时，工程保存改为后台排队。详见[中文指南](docs/Getting-Started.zh-CN.md)。

Mac 通用版未使用 Developer ID 签名或公证。iOS 包只适用于 arm64 模拟器。升级前请备份工程。

## Preview 4

**3.0.0-preview.4** · 18 December 2026 · [Downloads](https://github.com/budlion/bunla-studio/releases/tag/v3.0.0-preview.4) · [简体中文](#预览版-4) · [Compare with Preview 3](https://github.com/budlion/bunla-studio/compare/v3.0.0-preview.3...v3.0.0-preview.4)

Open **Studio → Project → Script editor → Strudel**. Load [Canon.strudel](Examples/Canon.strudel) in eight bars of 4/4 at 96 BPM. For a different tempo, remove `setcpm(24);` from the draft. Preview the three parts, listen, then choose **Add tracks**. One undo removes the new tracks together.

- **Landscape and ultrawide layouts** — Keep transport visible on short screens, work on notes beside the mixer on wide desktops and open pedal controls without crowding the fretboard. Large windows can fit 88 keys or 24 frets. The Strudel editor moves its tools beside the code when space permits.
- **Performance desk** — Stop recording to keep a recovery draft. Save directly in the full-screen instrument view. Returning to Studio leaves the production project untouched. Track exports retain the original track name if you switch tracks during rendering.
- **Small screens** — Use **More** for extra tools, tap the bar number to jump or zoom, and choose **Focus** to give the piano more room. Tap a pedal in the blueprint overview to zoom in.
- **AI Arrange** — Compare takes from the same bar. The editor asks for clarification when it detects a negative or conflicting request. It flags muted selections, Audio Units and oversized previews, and blocks silent or identical renders from acceptance.
- **Strudel** — Use syntax highlighting and suggestions to [edit finite patterns](docs/Strudel.md), audition new tracks in isolation and add them with one undo point. The Mac CLI can read and write `.strudel` files. This subset uses local instruments and does not run arbitrary JavaScript.
- **Recovery and delivery** — Oversized projects fail before backup rotation. The merge checks now retain test evidence, compare documentation changes and validate the extracted Skill and examples.

### Downloads and limits

The macOS 14+ download is a universal build for Apple silicon and Intel. It has no Developer ID signature or notarization. macOS may block it. The iOS download targets the arm64 Simulator and cannot be installed on a phone. The documentation kit contains the current guides, earlier PDF snapshots, examples and the agent Skill. Verify the three ZIPs with `shasum -a 256 -c SHA256SUMS` in their download directory.

Strudel import reads finite patterns as data. Export preserves the imported source or generates a new pattern for supported notes. See [format limits](docs/Strudel.md) before exchanging projects. Keep a copy of your project before trying the preview. Physical audio interfaces, MIDI reconnection, touch and VoiceOver still need device checks.

### 预览版 4

**3.0.0-preview.4** · 2026 年 12 月 18 日 · [下载](https://github.com/budlion/bunla-studio/releases/tag/v3.0.0-preview.4) · [与预览版 3 对比](https://github.com/budlion/bunla-studio/compare/v3.0.0-preview.3...v3.0.0-preview.4)

在留有八小节、4/4 拍、速度为 96 BPM 的工程中打开「制作台 → 工程 → 脚本编曲 → Strudel」，载入 [Canon.strudel](Examples/Canon.strudel)。如需跟随其他速度，先在草稿中删除 `setcpm(24);`。预览和试听三个声部，再点「写入新轨」。撤销一次可移除这三条新轨。

- **横屏与超宽屏**　手机横屏保留播放控制，吉他效果器可单独打开。超宽屏可并排编辑音符和混音，空间足够时能同时显示 88 键或 24 品。Strudel 编辑器在横屏时可把工具移到右侧。

- **演奏台**　停止录音后保留恢复草稿，全屏也能手动保存。返回制作台时，制作台工程保持原样。分轨渲染中切换音轨，导出文件仍沿用原轨名称。
- **小屏操作**　「更多」收纳次要工具。点小节号可跳转或缩放，钢琴「专注」模式为琴键腾出空间。在蓝图全图点节点即可放大编辑。
- **AI 编曲**　可从同一小节对比不同版本。检测到否定或冲突时会请你澄清，选轨静音、含 Audio Units 或试听超时长时会提示。近乎无声或与原版音频相同的方案无法采纳。
- **Strudel**　脚本编辑器支持语法高亮和补全，可[预览有限周期的乐句](docs/Strudel.md)，单听新增轨道，写入后可一步撤销。Mac 命令行支持读写 `.strudel`。当前子集使用本地音源，不执行任意 JavaScript。
- **恢复与交付**　编码后超过上限的工程会在轮换备份前停止保存。合并检查保留回归结果，核对文档更新并验证解压后的 Skill 和示例。

Mac 通用包支持 macOS 14 及以上，未使用 Developer ID 签名或公证，系统可能阻止打开。iOS 包仅适用于 arm64 模拟器。文档包内含本版中英说明、较早版本的 PDF、示例和 Skill。使用前请备份工程，在下载目录用 `shasum -a 256 -c SHA256SUMS` 核对三个压缩包。外置声卡、MIDI 重连、触控与读屏仍需真机验收。

[English guide](docs/Studio-Guide.md) · [中文使用说明](docs/Getting-Started.zh-CN.md) · [Engineering review](docs/Engineering-Review.md) · [Verification](docs/Verification.md)

---

# Bandroom Studio 3.0.0-preview.3

18 December 2026 · [简体中文](#简体中文) · [Previous release](https://github.com/budlion/bunla-studio/releases/tag/v3.0.0-preview.2) · [All changes](https://github.com/budlion/bunla-studio/compare/v3.0.0-preview.2...v3.0.0-preview.3)

Try a new ending for a guzheng and erhu duet, play it on two rows of large piano keys, or adjust the guitar signal path with the whole window available.

## Try AI Arrange

1. Open **Project → Demos → Jade Steps**. Choose **AI Arrange → Zheng & erhu · 49–52**.
2. Choose **More space → Prepare alternatives**. Listen to the original, the thinner guzheng line, the erhu reply and the combined arrangement. Compare their note changes and levels.
3. After listening, choose **Keep this take** to apply the changes. One undo restores the source. **Discard all** leaves the project unchanged.

Offline rules handle the edits. On supported devices, an optional on-device model can classify the request text. The app shows which planner ran. Mac users can invite a local agent to propose one edit within five minutes. Only invite trusted processes on your account. The proposal session cannot play, save or apply changes.

## Play, edit and mix

- **Play instruments → Piano → Double** opens two rows of large keys. Change octaves to reach all 88 pitches. **Practice** plays short phrases you can answer and export as MIDI.
- **Blueprint** fills the workspace. Fit the graph to the window, zoom in up to 300%, or select a cable to mute it or adjust its gain. Cables follow the nodes during zoom.
- **Notes → Bar edits** previews quantization, repeats and key changes across tracks. Loop a bar range in the app. On Mac, use `--remix` to export dry tracks, the two effects returns and the premaster.
- Buttons, track selection, recording and take comparisons share [motion settings](https://github.com/budlion/bunla-studio/blob/v3.0.0-preview.3/docs/Interaction-Motion.md). The app honors Reduce Motion. New installations start in Candy Purple. The Mac title bar and running Dock icon follow your theme. On iOS, turn on **Match Home Screen icon** in Themes to opt in.

## Downloads

| File | Contents |
| --- | --- |
| macOS universal | Unsigned app for Apple silicon and Intel, macOS 14 or later |
| iOS Simulator arm64 | Unsigned simulator app for Apple silicon, iOS 17 or later. Physical iPhones and iPads cannot install it. |
| Docs and skill | English and Chinese guides, architecture report, agent skill, examples and audio |
| SHA256SUMS | Download alongside the three ZIPs and run `shasum -a 256 -c SHA256SUMS` in that folder. |

## Compatibility and limits

macOS may block the unsigned app. [Build from source](https://github.com/budlion/bunla-studio/tree/v3.0.0-preview.3#build-and-run) if needed. The PDF guides show the earlier navigation. See the [updated quick start](https://github.com/budlion/bunla-studio/tree/v3.0.0-preview.3#play-and-arrange) for the new controls.

Local rules were tested. The optional Apple model was unavailable on the test Mac. Proposal playback excludes Audio Units. [MOTU M4 and MIDI ports](https://github.com/budlion/bunla-studio/issues/6) were detected, but a Core Audio timeout prevented end-to-end verification. Live playback, recording and hardware latency still need testing.

## 简体中文

### 先试听一段古筝与二胡

打开「工程 → 示范作品 → 玉阶听泉」，选择「AI 编曲 → 筝与二胡 · 49–52」，再点「留白 → 生成试听方案」。依次比较原曲、古筝减奏、二胡回应和组合版。听完后可以保留选中的方案，撤销一次即可恢复。放弃所有方案会保留原工程。

### 演奏、编曲与混音

- 点「乐器演奏 → 钢琴 → 双排」使用大键，移动八度可覆盖 88 个音。「练一句」支持听奏短句和导出 MIDI。
- 效果器蓝图可占满工作区，支持全图适配、最高 300% 缩放、单独调节连线增益和静音。缩放时节点和连线同步移动。
- 「音符 → 小节编辑」支持跨轨预览量化、重复和调号变更。可循环播放选定小节。Mac 命令行的 `--remix` 可分别导出干声、两路效果返回和母带处理前的混音。
- 按钮、轨道选择、录音和试听切换增加了动效，跟随系统的「减少动态效果」设置。首次启动默认使用糖果紫，保留已有的皮肤选择。Mac 标题栏和运行中的程序坞图标跟随皮肤变色。iOS 可在「皮肤」开启「同步主屏幕图标」。

### 安装与已知限制

Mac 通用版适用于 macOS 14 及以上，未签名，系统可能阻止打开。iOS 包仅供 Apple 芯片 Mac 上的 arm64 模拟器使用。文档包包含中英文手册、架构报告、Agent Skill、示例和音频。PDF 沿用旧版导航，新入口见[中文快速入门](https://github.com/budlion/bunla-studio/blob/v3.0.0-preview.3/docs/Getting-Started.zh-CN.md)。将三个 ZIP 和 SHA256SUMS 放进同一文件夹，运行 `shasum -a 256 -c SHA256SUMS` 校验下载。

已验证离线编曲规则。测试机无法启用可选的 Apple 端侧模型。方案试听暂不加载 Audio Units。Mac 可授权本机 Agent 在五分钟内提交一次建议，采纳权由用户保留。开发机已识别 MOTU M4 和 MIDI 端口，Core Audio 超时，实机出声、录音和往返延迟仍待验证。
