# Web Studio file formats

[中文格式说明](#中文格式说明) · [Project limits](#limits) · [MIDI](#midi) · [Strudel](#strudel)

Choose **Project → Open file** to import a score. The **Export** menu creates a copy in the format you choose. To listen without an editor, export **Stereo WAV**. To continue editing, keep **Web JSON** as your master copy.

A **Board** preset is a separate JSON document. Import it through **Board → ••• → Import**. It contains only version 1, a name, board bypass and a validated graph of up to 16 nodes. Maximum file size is 65,536 bytes. To exchange a full project including these boards, use **Web JSON** (version 4 envelope with a `webScore`) or **Bunla v4 JSON** (native parts). Original rigs and cues are retained. Older editors cannot play the boards. To make a v3 copy, export the boards separately and choose **Use original rack** on each affected track. Keep native audio-only tracks with boards in Studio on Mac or iOS. Web import rejects those documents. Delay, chorus, flanger and reverb together have a 64-node limit per project.

> **Before converting a native project**, save the original file. Recorded audio, custom samples and plug-ins stay in the native file. Export a separate **Pattern draft** to preserve the source text.

## Choose an exchange format

| File | What travels with it | What changes |
| --- | --- | --- |
| Web score JSON | Title, tempo map, all notes and tracks, instruments, inserts, mixer, rooms, master, automation and scenes | This is the full editable web score. Editor selection, undo history and text drafts sit outside the score. |
| Bunla Studio v3 / v4 JSON | Bar tempos and ramps, section labels, key signatures, tracks, notes, two sends, channel EQ, sidechain, insert graphs, rooms, master, automation and scenes | Native instruments map to the 40 web voices. The web timeline uses 4/4 and 40–220 BPM. |
| Play take · v1 | One performed instrument, note velocities, sustain and the applied effects board in a `.bunla-take.json` file | Opens as a proposed new track at the project tempo. Choose its start bar. Up to 1 MiB, 4,096 notes and 256 beats. |
| Last take · v3 | One v3 note track from a recording or an accepted Learn answer. Leading rests start at the recording origin. | No backing, source mix or audio. Download before changing projects or reloading. Native **Insert part from JSON** plays at the destination tempo. |
| Standard MIDI | Tempo steps, track names, notes, velocities, initial program, volume, pan and reverb send | Playback depends on the receiving instrument. Editing a MIDI file does not preserve arbitrary controller data. |
| Strudel | Note events, instrument assignments, tempo and cycles in Bunla's supported notation | Generated code contains the rendered events. Save a separate copy of your source to keep comments and musical structure. |

## Limits

A web score has 1–24 tracks, 1–64 four-beat bars, tempos from 40 to 220 BPM and up to 16,384 notes. Project JSON and MIDI files may be up to 8 MiB. The studio rejects oversized scores before editing. A long piece can be split into shorter sections in the source application.

The score contains `title`, `bpm`, `bars` and `tracks`. A score with a single tempo needs only `bpm` for timing. An optional `tempoMap` lists the starting BPM of every bar. Its first entry must equal `bpm`. Add `tempoEnds` to specify the ending BPM of every bar. Both lists use one number per bar, from 40 through 220. A ramp changes the tempo linearly in quarter-note beats.

For example, the following three bars start at 78 BPM, accelerate from 85 to 110 BPM in the second bar and hold 110 BPM in the third.

```json
{"bars":3,"bpm":78,"tempoMap":[78,85,110],"tempoEnds":[78,110,110]}
```

Each track contains `name`, `voice`, `volume`, `pan`, `reverb`, `drive`, `mute`, `solo` and `notes`. Volume runs from 0 to 1.5. Reverb and drive use 0–1. Pan runs from −1 to 1, with 0 in the centre. Titles and track names allow 1–128 UTF-16 code units.

For each note, `pitch` is an integer from 0 to 127 and `velocity` is an integer from 1 to 127. Middle C is 60. Both `start` and `duration` use quarter-note beats. The first beat starts at 0. The minimum duration is 1/3840 beat. Notes must end inside the piece. The web and v3 formats also preserve optional `style`, `bend` (−24 to 24 semitones) and `lag` (0 to 0.3 seconds). Defaults are `normal`, 0 and 0. Playback of individual articulations can differ between instruments.

## Bunla projects

Export creates a new project with a fresh identifier for each project, part and note. Projects without instrument boards use version 3. A track with a board requires version 4, including when bypassed. A native instrument can have a narrower register than a web voice.

| Web voice | Native part | Native MIDI keys | General MIDI program, zero-based |
| --- | --- | --- | --- |
| piano | Concert grand | 21–108 | 0 |
| epiano | Tines | 21–108 | 4 |
| guzheng | Guzheng | 38–86 | 107 |
| guitar | Guitar | 40–88 | 27 |
| bass | Bass | 28–67 | 33 |
| strings | Strings | 36–96 | 48 |
| drums | Eleven-piece kit | See below | Channel 10 |
| organ | Pipe organ | 24–108 | 19 |
| harp | Harp | 24–103 | 46 |
| erhu | Erhu | 62–93 | 110 |
| violin | Violin | 55–103 | 40 |
| viola | Viola | 48–93 | 41 |
| cello | Cello | 36–84 | 42 |
| contrabass | Double bass | 28–67 | 43 |
| flute | Flute | 60–96 | 73 |
| oboe | Oboe | 58–91 | 68 |
| clarinet | Clarinet | 50–94 | 71 |
| bassoon | Bassoon | 34–76 | 70 |
| horn | French horn | 35–77 | 60 |
| trumpet | Trumpet | 52–82 | 56 |
| trombone | Trombone | 40–72 | 57 |
| tuba | Tuba | 28–58 | 58 |
| timpani | Timpani | 38–57 | 47 |
| accordion | Accordion | 41–93 | 21 |
| harmonica | Harmonica | 55–91 | 22 |
| harpsichord | Harpsichord | 29–89 | 6 |
| celesta | Celesta | 48–96 | 8 |
| nylon | Nylon guitar | 40–88 | 24 |
| overdrive | Overdrive guitar | 40–88 | 29 |
| distortion | Distorted guitar | 40–88 | 30 |
| sax | Alto sax | 49–80 | 65 |
| vibraphone | Vibraphone | 53–89 | 11 |
| marimba | Marimba | 36–96 | 12 |
| kalimba | Kalimba | 48–86 | 108 |
| guqin | Guqin | 36–79 | 25 |
| pipa | Pipa | 45–93 | 107 |
| yangqin | Yangqin | 40–96 | 15 |
| xiao | Xiao | 50–84 | 77 |
| sheng | Sheng | 48–88 | 20 |
| suona | Suona | 55–92 | 111 |

If any melodic note exceeds the native instrument's register, the entire part switches to piano to keep its pitches. A pitch outside 21–108 requires a web score or MIDI. Native kit slots 0–10 correspond to MIDI keys 36, 38, 42, 47, 49, 46, 50, 41, 51, 37 and 44. Other drum keys use a nearby kit sound on native export.

The three full Canon arrangements retain their native tempo changes, section names, key signatures and note expression in Web JSON and v3 JSON. The optional `barMarks` list stores section labels and key declarations in increasing order by zero-based `bar`. Each entry has a `label` and can include a `keySignature` with `fifths` (−7 to 7) and `mode` (`major` or `minor`).

| Arrangement | Bars | Parts | Notes |
| --- | ---: | ---: | ---: |
| Classical | 57 | 5 | 2,894 |
| Jiangyue | 37 | 17 | 2,211 |
| Twin Echoes | 37 | 17 | 2,822 |

Four native instruments use related sounds in the browser. The optional `nativeInstrument` field keeps the source instrument number for v3 export while the web voice stays the same and all pitches remain in the original register.

| Native instrument | Web voice | Native MIDI keys | GM program |
| --- | --- | --- | --- |
| Slow Strings (33) | strings | 36–96 | 49 |
| Pick Bass (44) | bass | 28–62 | 34 |
| Qudi (93) | flute | 55–90 | 73 |
| Bianzhong (105) | vibraphone | 36–86 | 14 |

For other meters, musical beat positions remain intact. The studio samples the tempo at each four-beat boundary, keeps ramps in aligned four-beat bars and fills out the final bar. Values outside 40–220 BPM move to the nearest limit. The importer warns when the meter or tempo needs adjustment. Up to 24 source parts and 256 quarter-note beats fit.

The browser keeps room A in `reverb` and room B in `sendB`. The `sidechain` field points to a zero-based track slot. A v3 export translates it to a part UUID. Removing the source clears that assignment. The channel EQ fields `lowDB`, `midDB`, `highDB` range from −18 to +18 dB. Optional `master` and `halls` use the v3 keys.

Each optional `rig` contains up to 12 pedals, their positions, output and bypass state. Omitting `links` gives a serial chain. An empty list means no connection. A cable carries a gain in dB and a mute flag. A cyclic route is rejected before the score changes. The separate Drive slider is a web color control. A guitar without an insert graph can carry that setting as a single overdrive pedal on Mac. The web copy retains extra metadata for quick drive and implicit bus defaults. Other readers can ignore it.

The optional `curves` dictionary accepts volume, pan, sendA, sendB, expression, pitch and sustain. Points are ordered by beat and use linear, smooth or hold segments. Each lane accepts up to 8,192 points, subject to the project size limit. MIDI channel volume is capped at 127. Keep Web JSON for the mix and automation.

Keep the original project for impulse responses, Audio Units, other meters, custom samples and recorded audio.

### Pedal and Room A scenes

Web and v3 JSON preserve these two optional lists. A scene takes effect at its beat and lasts until the next scene in that list. Editing the initial settings leaves saved scenes intact.

| List | Entry | What changes |
| --- | --- | --- |
| Each track’s `rigCues` | `{beat, rig}` | A complete pedal graph replaces the initial `rig` or the preceding graph on that track. |
| The project’s `rooms` | `{beat, hall}` | A complete Room A setting replaces `halls[0]` or the preceding Room A setting. Room B and track sends keep their own settings. |

Each list accepts up to 512 scenes in strictly increasing order, within the 8 MiB project limit. Beat 0 is the start of the piece. Fractional beats are allowed. For example, in a two-bar web score, beat 4 starts the second bar and beat 8 is outside the piece. Shortening the song removes scenes at or past the new end.

The separate web Drive control can sound different on Mac when a scene replaces its overdrive pedal. MIDI and Strudel omit scenes. Export Stereo WAV to share the sound.

## MIDI

The reader opens beat-based Standard MIDI files of type 0 or 1. Each track and channel combination forms its own web part. A type 0 chord or drum rhythm can therefore become multiple tracks. Up to 128 input chunks and 500,000 MIDI events can be read before applying the web score limits. MIDI time code and type 2 sequences are unsupported.

The writer creates a type 1 file at 3,840 ticks per quarter note. A conductor track holds the title, tempo and meter. Every part is written, including muted parts. The last event preserves any silence at the end. Playback controls such as solo, mute and drive stay in the web score. Additional ports separate more than 15 melodic parts or multiple kits. Some players ignore port assignments.

The conductor uses standard tempo events at bar changes. Each linear ramp uses 32 steps with changes halfway between adjacent samples. The reader recognizes these ramps and restores their endpoints. MIDI rounds tempo to integer microseconds per quarter note. For other changes inside a bar the reader warns and uses the latest tempo at each bar boundary. Files without an initial tempo begin at 120 BPM.

The writer includes each instrument’s name as MIDI meta event 04. General MIDI has no dedicated pipa, so pipa and guzheng share program 107. A track marked Pipa returns to that voice on import. An unlabelled track with program 107 plays guzheng. Other MIDI players may use different sounds for Chinese instruments.

The reader pairs repeated attacks of the same key and channel with releases in arrival order. A short note nested inside a longer note of the same pitch can therefore change their durations. Preserve the web score for exact timing. Missing releases end at the track boundary. Only the initial program, volume, pan and reverb are used. Continuous controllers, sustain, pressure, pitch bends and system messages do not carry over.

## Strudel

For a long arrangement, select a track and choose **Export → Strudel · Selected track**. The review shows the part, note count, tempo range, replacement instruments and omitted mix data. Check the changes before choosing **Download**. Cancel to keep editing. The full score and each separate file have a 2,048-note limit. An empty or oversized selection produces no file. **Pattern draft** still saves the text in your editor.

One cycle covers one 4/4 bar. Generated Strudel uses the opening tempo throughout. The selected-track editor follows the current song length and tempo. Layers in that editor share one instrument. Opening a pattern file creates a track per outer layer. File defaults are four cycles at 120 BPM. Use a cycle comment and `setcpm` to set the file length and speed.

```js
// Bunla cycles 4
setcpm(24)
stack(
  note("d4 f#4 [a4 b4] ~").s("guzheng").velocity(0.78),
  note("<[d4,f#4,a4] [a3,c#4,e4] [b3,d4,f#4] [g3,b3,d4]>").s("piano").clip(0.91),
  s("bd hh sd hh")
)
```

Use `~` for a rest, square brackets for subdivisions, commas for simultaneous notes and angle brackets to alternate over cycles. A standalone `_` extends a preceding slice. The reader accepts `note`, `s`, `sound`, `stack`, `velocity`, `slow`, `fast`, `late` and `clip`. Kit names in native slot order are `bd sd hh mt cr oh ht lt ride rim phh`.

The reader parses text locally and never runs it as JavaScript. It accepts up to 256 KiB of source, 24 parts and 8,192 expanded notes, with limits on nesting and expansion work. The exporter supports up to 2,048 notes, every track needs at least one note, and drum keys must match the kit. An explicit sound such as `.s("erhu")` or `.s("gm_accordion")` changes the selected track on Apply. Unassigned melodies keep its current sound. Export uses the native pattern vocabulary. Strings use a violin, viola or cello within range. Electric piano, alto sax, vibraphone, marimba, kalimba, yangqin, xiao, sheng and suona map to piano with a warning. Web JSON, MIDI and in-range native projects preserve these choices. Generated code is read back to check pitch, velocity and timing before export.

## 中文格式说明

从 Play 转入实弹时，选择 `.bunla-take.json` 文件，指定起始小节后确认。Studio 按当前工程速度加入一条新轨，保留音符、力度、延音踏板和已应用的效果器板。文件上限为 1 MiB、4,096 个音符和 256 拍。取消后原工程保持不变，加入后可以一次撤销。

在 **工程 → 打开文件** 中选择源文件。导出时，请先根据下一步的用途选择格式。

- **网页版 JSON** 保留音轨、音符、音色和混音参数，适合备份和跨设备继续编辑。脚本草稿和撤销记录不包含在内。
- **效果板 → ••• → 导入** 读取单独的效果板 JSON，最多 16 个节点，文件不超过 64 KiB。请在原生 Studio 打开带效果板的纯音频轨工程。
- **Bunla v3 / v4 JSON** 用于在 Mac 上继续编曲。工程带有乐器效果板时会保存为 v4。先分别另存各轨效果板，切回原效果链，再导出 v3 副本供旧版使用。打开后请核对音色与音域。部分超出目标乐器音域的声部会改用钢琴。
- **本次演奏 · v3** 只保存刚录下或在学习中保留的单轨音符，保留开头的休止。伴奏、原混音和音频不会写入。请在切换工程或刷新前下载。原生版 **从 JSON 插入声部** 跟随目标工程速度。
- **MIDI** 适合把音符交给其他音乐软件。导出的声音取决于接收方使用的音源。要发送固定的试听效果，请使用 **立体声 WAV**。
- **Strudel** 导出转换后的音符事件。要保留注释和原来的乐句结构，请另存 **脚本草稿**。
- 选中一条音轨后，点 **导出 → Strudel · 当前轨**。下载前可以查看音符数、变速范围、替换的音色和省略的混音信息。每个文件最多 2,048 个音符。超限或空白音轨不会生成残缺文件。

### 导入前核对工程规模

网页版支持 1 至 24 条音轨、最多 64 个四四拍小节和 16,384 个音符。速度范围为 40 至 220 BPM。JSON 和 MIDI 文件上限为 8 MiB，Strudel 源文件上限为 256 KiB。超出限制时，请先在原软件中拆分乐段。

> **请保留原稿**　网页版 JSON 和 v3 JSON 可保留逐小节速度与渐变。录音、自定义采样、插件和其他拍号请保留在原生工程中。

## Regression checks

Run `node --test checks/score.mjs checks/mix-score.test.mjs checks/tempo-score.test.mjs` with Node 22.12 or later in `website/`. Tests cover bundled scores, site examples, scene edits and round trips, the limits above, MIDI event ordering, unsupported input and pattern expansion. No network connection or dependencies are required.
