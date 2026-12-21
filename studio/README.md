# Web Studio user guide

[Open Web Studio](https://budlion.github.io/bunla-studio/studio.html?lang=en) · [Offline instructions](Offline.md) · [File formats](Formats.md) · [Audio engine](engine/README.md)

[中文版](#网页编曲操作指南) · [Illustrated user guide](https://bunla-studio.app/Bunla-Studio-Guide-en.pdf)

## Make your first mix

Open **Web Studio** from the navigation bar on the [Bunla website](https://bunla-studio.app/?lang=en). The **Open Web Studio** button beside the Mac download opens the same editor.

A new editor opens [Twin Echoes](https://budlion.github.io/bunla-studio/studio.html?lang=en&canon=twin) with all 17 tracks and 37 bars. The editor restores a saved draft first. Select **Project** for [Jiangyue](https://budlion.github.io/bunla-studio/studio.html?lang=en&canon=jiangyue) (17 tracks, 37 bars) and [Three Violins](https://budlion.github.io/bunla-studio/studio.html?lang=en&canon=classical) (5 tracks, 57 bars). The **Edit** link beneath each recording opens the same score. The browser plays the parts with its own instruments, so the sound can differ from the recording. Changing the opening BPM scales the whole tempo map within 40–220 BPM.

1. If you have work in progress, choose **Export → Web JSON** before opening a copy. Select **Project → Canon · Eight bars** for this exercise.
2. Start playback. Press **S** on the guzheng track to hear it in isolation. Press **S** again to hear the piano answer.
3. Select the guitar and open **Mixer**. Raise **Send A** a little and listen to the decay after the last note.
4. Clear any unwanted Solo or Mute settings. Choose **Export → Stereo WAV** to save the mix. Export **Web JSON** separately to keep editing.

> **If playback is silent**, check your output device and the browser tab’s mute setting. If the audio prompt appears, select **Render & listen** to hear a rendered copy.

## Practice a missing beat

Select **Learn → Find the missing beat**. Start playback and clap on the last beat of bar two. Select the guzheng track and bar two. In **Notes**, tap an empty cell on beat four. Choose **Hear bar**, undo the edit and play the bar again.

## Choose a sound

Choose **Add track** and type a name in English or Chinese. Press the triangle to hear a single note without changing the score. Press the instrument name to add it. With one search result, press Enter to add it from the keyboard. To keep a melody and change its sound, choose the track, open **Keys** or **Stage** and use the instrument menu above the keys. Try the same line on erhu, flute and harmonica. Undo returns to the previous sound.

The [instrument list](Formats.md#bunla-projects) gives the native range for each of the 40 sounds. All seven families travel with the offline editor. **Chinese instruments** includes recorded guzheng and erhu and modeled guqin, pipa, yangqin, xiao, sheng and suona.

## Play and edit

- **Project** opens a file, a new four-bar piece, one of the included arrangements or a saved version. You can also continue a [duet](https://bunla-studio.app/duet.html?lang=en) from the listening room. Review the copy before opening it.
- **Keys** uses the virtual keys, drum pads or computer keyboard. Try A S D F for white keys and W E for black keys. Hold more than one key to play a chord. Change octave beside the instrument name.
- **Stage** opens the instrument itself. Expand it with the corner button. Choose a track from the menu in the expanded view, or return to the arrangement with the same button.
- **Stage → MIDI** connects a MIDI keyboard on demand. Open the HTTPS site with Chrome or Edge and grant MIDI access. The editor receives notes, velocity and sustain. It never sends MIDI. Safari users can play the on-screen instruments. Play notes, use a sustain pedal or unplug the device. Leave Stage or press MIDI again to disconnect. Keyboard and touch controls remain available without permission.
- **Record** captures key presses, gestures and incoming MIDI notes on the selected track. Timing snaps to sixteenths. Press Stop to commit a take. One undo removes that take. A single pass stops at the end of the piece.
- **Notes** edits one bar at a time. Tap a cell to add a note, drag it to move, select a length or set velocity. Delete removes the selection. Copy and Paste replace notes starting in the destination bar. Change the number of bars in the timeline header.
- **Mixer** has channel strips, sidechains, two room returns, a master strip and an expandable view. M mutes a part and S solos it. The three-dot button renames, duplicates, clears or deletes a track.
- **Pattern** previews a supported Strudel pattern on one track. Replace track writes notes to the score. Use Project to import a supported multi-part file. Export a Pattern draft separately to retain the text. The editor never evaluates arbitrary JavaScript.
- **Space** starts and stops. **Home** returns to the beginning. **⌘/Ctrl Z** undoes an edit and **Shift ⌘/Ctrl Z** redoes it. Text fields use the browser's editing history. The score keeps up to 48 edits for this session.

### Save and reopen a piece

**Web JSON** keeps the editable mix and parts. Save a file to move between browsers. A local draft is restored after reopening in the same browser profile. Versions are explicit snapshots. If two tabs edit the same draft, the older tab prompts you to export its copy. Storage is local and can be cleared by the browser. No account or server stores your work.

## Try four gestures

1. Turn on **Two rows** at the piano. Hold a low note while the other hand plays a chord. On a touch screen, use **Sustain** to keep the bass ringing.
2. On guitar, hold a fret and strum over the sound hole. Try a broad sweep on the 21 strings of the guzheng. On the harp, red strings mark C and blue strings mark F. Use the range menu to spread the strings out.
3. On the accordion, play the keys and change the bellows. Try another open pitch on trumpet, then press valves together. A small hint under the instrument explains each playing area.
4. Tap two parts of the drum kit together, strike a bar on the marimba or pluck a kalimba tine. Record a short phrase and undo it after listening.

Stage maps gestures to pitched or percussive notes with velocity and duration. Woodwind touch points follow a simplified concert-pitch scale. Bellows and breath change the next attack. The bowed instruments use semitone steps. The 47 harp strings play natural notes. A take does not store continuous bends, breath curves or bow pressure. The controls work offline with the same local sound bank as Keys.

## Mix the parallel Canon

Open **Project → Parallel Canon in D**. The four parts make it easy to isolate a change. Pick the guitar, press **FX** and play the mix. Test plays a short phrase without adding notes. The upper path runs through overdrive and an amp. The lower one runs through chorus and delay. Both meet at the reverb pedal. Select a cable to adjust its gain, mute it or cut it. Connect an output to an input by tapping both or dragging between them. The editor rejects feedback loops.

Choose **Add pedal** for gate, compressor, wah, overdrive, distortion, fuzz, amp, EQ, chorus, flanger, tremolo, delay and reverb. Drag titles, turn dials or use arrow keys on a focused dial. Use the A and B slots for temporary comparisons within an editing session. Save the chosen rig with the project before leaving. The mixer’s independent Drive control is separate from a pedal.

In the **Mixer**, move one fader while listening to its channel meter. Each strip has pan, three bands of EQ, two independent sends, mute, solo and Drive. Try **Sidechain** on the bass with the kit as its source. Compare the two room returns. Turn either off to hear its contribution. The master offers gain, EQ, threshold, ratio and a linked limiter. **Analyze mix** measures the stereo render and proposes gain against a target LUFS value. Check again after applying gain. The meter estimates true peaks, while the real-time limiter controls sample peaks.

Open **Automation** on the selected track. Tap or draw, edit beat and value, select hold, smooth or linear, and undo a stroke in one step. Curves override volume, pan, send A, send B, expression, pitch and sustain. Clear the lane to use the static setting. Sustain extends programmed notes. Physical releases and the MIDI pedal control live notes.

## Change a sound during playback

Open [Four guitar sounds](https://bunla-studio.app/studio/?lang=en&scenes=1). If another project opens, save it and choose **Project → Canon in D · Four guitar sounds**. At bar 3 the strings are muted. At bar 5 the guitar breaks up and the hall opens out. Listen to the two branches in the final two bars.

1. Select **FX** on the guitar and open the flag. Choose **Base** or a change in the list to edit its settings. The flag shows the selected position. Changes to that patch take effect from its beat to the next scene.
2. Choose a destination bar and beat. **Add scene** copies your settings there. **Replace** overwrites one existing change. Use the trash button to remove it, or Undo to go back. A beat of 2.25 means one sixteenth after beat 2.
3. In **Mixer → Rooms**, repeat with Room A. Room B stays fixed. With **Notes → Hear bar**, the bar starts with its active room, pedals and automation.
4. Use Web JSON or Bunla v3 JSON to take the changes with you. Each part holds up to 512 rig changes and the song holds up to 512 room changes, within the 8 MiB file limit.

## What fits in the browser

Work with 1–24 tracks, up to 64 bars in 4/4, 40–220 BPM and up to 16,384 notes. Forty instruments share an 80-voice engine. The worklet plays live audio while a separate worker renders a 48 kHz stereo PCM16 WAV. Mute and Solo affect the WAV. Releases have a 1.5-second tail that can extend to nine seconds for longer effects. The metronome stays out of the export.

Live playback requires a working Web Audio output and a user gesture. If output stays suspended, **Render & listen** generates a copy that can be opened in the browser's audio player. WAV export remains available without starting a live output device.

Use the native app for recording microphones or interfaces, advanced MIDI routing, application routing, plug-ins, the full instrument library, convolution reverb and the complete script workspace. An imported score can simplify these parts. Keep the original files.

## 网页编曲操作指南

在[官网](https://bunla-studio.app/?lang=zh)导航栏选择 **网页编曲**，或点击首页的 **打开网页编曲**。如果当前工程已有修改，请先导出 **网页版 JSON**。详细步骤和示例截图请参阅[中文使用手册](https://bunla-studio.app/Bunla-Studio-Guide-zh-CN.pdf)。

首次进入默认打开《双弦回声》，再次进入会优先恢复已有草稿。**工程** 中有三套完整卡农。摇滚版《双弦回声》和国风版《江月》各有 17 轨、37 小节，古典版《三把小提琴》有 5 轨、57 小节。修改起始速度会在 40 至 220 BPM 的范围内按比例缩放全曲速度。网页版用内置音色演奏各声部，音色可能和官网录音不同。

### 搜索和试听音色

点击 **添加音轨**，输入中文或英文乐器名。点击三角按钮可以试听，点击名称才会添加音轨。网页版的 40 种音色分为七组。如果要保留原有旋律，请选中一轨，在 **键盘** 中打开键盘上方的乐器菜单。例如，把第 5 小节的古筝换成二胡，听完再撤销，比较两种音色。

### 录制第一条旋律

1. 选择 **工程 → 卡农 · 八小节**，点击 **播放**。在古筝轨上点击 **S** 可以单独听古筝，再点一次即可恢复合奏。
2. 选择 **添加音轨 → 钢琴**，按 **Home** 回到开头。点击 **录制**，用屏幕琴键或电脑键盘弹奏。点击 **停止** 后，本次演奏将写入所选音轨。
3. 在 **音符** 中选择一个小节，点击空格子可以添加音符。拖动音符可改变位置。点击 **听本小节** 检查节奏。
4. 选择 **混音台**，调整音量、声像和发送 A。要试试并联效果，先保存当前作品，再选 **工程 → D 大调卡农 · 并联效果**，点吉他轨上的 **FX**。取消不需要的静音和独奏，再选择 **导出 → 立体声 WAV**。

### 让吉他在副歌换音色

打开 **工程 → D 大调卡农 · 四种吉他音色**，留意第 3、5、7 小节。点击吉他轨的 **FX**，打开小旗，选择要调整的场景。先选小节和拍，再点 **添加场景**，就能把设置复制到新位置。拍数 2.25 表示第 2 拍后一个十六分音符。**空间** 里的 A 路也可以切换场景，B 路保持固定。用 **听本小节** 检查切换位置。

### 继续编辑与备份

**工程 → 保存版本** 会在本机浏览器中保存一个版本。如果需要在别的设备继续编曲，请导出 **网页版 JSON**，再从另一台设备上的 **工程 → 打开文件** 载入。脚本草稿需要单独导出。

> 在 **乐器** 中可拨弦、扫弦、击鼓或切换双层键盘。用 Chrome 或 Edge 打开 HTTPS 官网，选择 **乐器 → MIDI** 并授权即可接入键盘，支持力度和延音踏板。离开乐器页会断开连接。需要录制麦克风或外置声卡时，请使用原生应用。请保留原生工程，网页版会简化部分音色和效果器。

## Maintainers

The web studio is a standalone application on the website branch. The page and editors live in `app.js`, `views.js` and `ui.js`. The file boundary in `score.js` and `pattern.js` validates scores before changes. The versioned browser draft and history live in `library.js`. `engine/` contains the C sources, WebAssembly, instrument bank and browser adapters. The service worker is scoped to this directory. It verifies each file against a generated SHA-256 manifest, keeps updates waiting while a project is open and never caches project data.

Follow [the packaging and test steps](../scripts/offline-build.md) after a code or bank change. [Recording credits](engine/NOTICE.txt) travel with each distribution.
