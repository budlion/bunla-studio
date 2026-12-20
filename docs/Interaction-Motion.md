# Interaction motion review

## 交互分析与实现

Studio 3.2 · 以同一首曲子在两个工作区来回切换时，先保证光标、滚动位置和选轨不变，再给变化的区域加过渡。按压时只缩小按钮表面，松手后平滑恢复。打开 Strudel 时保留底下的编曲布局，避免跟着代码窗口反复改变轨道尺寸。蓝图只在缩放期间监听显示器刷新。直接拖动、捏合或接线会接管当前画面。

设计参考 [Apple Motion](https://developer.apple.com/design/human-interface-guidelines/motion) 和 [Explore SwiftUI animation](https://developer.apple.com/videos/play/wwdc2023/10156/)。下表的时长是 Bandroom 的选择。

| 模块 | 用户动作和视觉反馈 | 保持实时的操作 |
| --- | --- | --- |
| 制作台、演奏台 | 切换工作台时新界面轻微上移并渐显。按住按钮时只有按钮表面收缩 | 触键、MIDI、演奏和释放 |
| 皮肤、窗口 | 同一套皮肤内的工作区底色平滑过渡，原生标题栏立即对齐新底色 | 系统窗口操作及浅深色对比 |
| 时间线、混音 | 轨头、静音与独奏状态、所选通道的边框平滑改变。混音台滚动定位 | 播放头、拖动推子和旋钮 |
| 音符、曲线、音频 | 切换编辑页、音符属性、自动化通道、波形片段与录音来源时，仅更新相应区域 | 绘制、裁剪、录音和电平采集 |
| 双排钢琴、练习 | 切换排数时仅交叠键盘绘图层。判音结果和提示在原位更新 | 琴键亮灭、滑奏、判音和播放节拍 |
| 踏板与蓝图 | 增删、重排和定位踏板有短过渡。蓝图缩放、适配共用同一时钟重绘端口与线路 | 平移、捏合、拖节点和接线会接管视图 |
| AI 编曲 | 提案准备完成、切换原稿与候选时，差异与电平读数分别更新 | 试听开始、停止、取消、授权和采纳 |

启用系统「减少动态效果」后，自定义过渡即时完成，按压仍有明暗反馈。原生系统菜单和弹窗遵循系统设置。读屏标签、乐谱版本、撤销栈和试听资格独立于动画。切换工作台或录音来源不等待视觉效果结束。

## Timing and invariants

| Event | Duration | Reason |
| --- | ---: | --- |
| Press and release | 120 / 300 ms | The face contracts by 1.8% while the hit target stays fixed |
| Selection | 260 ms | Track, pedal, practice and comparison feedback |
| Open | 440 ms | Ease into a tool, editor or Strudel inspector |
| Close | 340 ms | Use less travel and return control to the desk immediately |
| Navigation | 500 ms | Desk change and explicit scroll to selection |
| Graph camera | 420 ms | Zoom and pan with zero endpoint velocity sampled on the same display refresh |
| Palette | 480 ms | Background color while the native window updates |

The release spring uses a perceptual duration. Panels follow separate entry and exit curves. A card rises 14 points and grows from 98.2% of its final size. On dismissal it travels 9.1 points and shrinks to 99.1%. Only the incoming drawing and the outgoing drawing overlap on a piano layout, automation lane or clip change. Input remains on a single surface. Recording, playback, live edits and text input do not wait for it. During a switch, the old workspace relinquishes keyboard commands immediately. The Mac tool grid reads scrolling geometry in the scrollbar view. Moving the playhead within a page keeps the note drawing and mixer snapshot. Score revision, selected track, page, size, language and palette remain separate invalidation inputs where needed.

The graph uses elapsed monotonic time. A late redraw skips to the current fraction. Zoom buttons accumulate against the pending target, while pointer input interrupts at the displayed transform. Resizing and first layout fit synchronously. An explicit **Fit all** animates. When Reduce Motion is enabled mid-flight the camera goes straight to its destination.

Avoid implicit animation on an entire project or a changing playback time. A keyed visual effect must leave the underlying controls mounted. Never gate note-on, note-off, recording, preview approval or project edits on a visual completion callback.

## Transport stability

The Studio clock reserves separate space for the bar, clock and time signature. The compact clock shares the same fixed time slot. The render percentage temporarily replaces elapsed time while the playback button keeps its normal size. The Stage count-in and beat position also share one slot. These numbers follow the audio or rendering clock directly, without scrolling digits or fading the header.

Run `bash Tests/editor.sh` on a Mac. `TransportCheck` measures six live SwiftUI frames at 420, 936, 990, 1180, 1700 and 2500 points, including both languages, centered controls and the combined toolbar. Verify 0%, 9%, 10%, 11%, 99% and 100%, resume the clock, move from 4/4 to 12/16 and stop. Require zero movement and no desk-wide render broadcasts. The readout must actually update. Separately press Space twice during a cold render, replay, and watch for a stale callback or a shifted title.

## Panel and gesture cases · 20 December 2026

| Case | Action | Expected result |
| --- | --- | --- |
| Panel | At 1000 × 660, open and close All tools, Learning center and the effects blueprint three times. Repeat with Loop, JavaScript and Project versions. | In-window tools leave the document unchanged. No detached or invisible sheet captures input. |
| Reversal | Close after 70 ms and reopen after 55 ms three times. Open All tools again. | Only the last action wins. The search field and scrollbar belong to the visible directory. |
| Focus | Use ⌘K, search, open the mixer and switch to Strudel. Return and undo with ⌘Z and ⇧⌘Z. | The editor keeps its text and selection. Each valid history command signals one direction. Rejections do not trigger a second edit. |
| Layout | Fold and reopen the dock, switch Studio tabs, expand a Strudel rail and the output, open the hint on a lesson. | The affected surface moves a short distance. The native text view gets its final size without animating the layout of each line. |
| Drag | Hold a mixer fader, dial, dock divider or patch control. Interrupt a zoom and drag a cable to a port. | The handle responds to contact. The pointer, parameter, hit test and cable stay aligned. |
| Access | Repeat in both languages with Reduce Motion enabled and a keyboard or VoiceOver. | No custom travel or bounce. Focus returns to the active panel. Check real hardware separately. |

Mac uses the same card for the directory and four short tasks. An iPad keeps native sheets for the four tasks. Recording, confirmations and file panels retain their system lifecycle. On either platform an outgoing full editor must release its command target immediately. The visible replacement owns the entrance transition.

Run `bash Tests/workspace-switch.sh --panels` for the first two rows and a separate sample of mixer and note tabs. The first callback series includes the initial construction, repeated changes and rapid reversals. The second covers the three utilities. Screen captures run afterward. Compare builds on the same display, with the same refresh setting and no competing foreground test. The gaps measure delivery of callbacks to the main window, including periods when a native sheet may have its own display activity. Use Instruments for compositor hitches and input-to-display latency.

## Reproduce the checks

- In a logged-in Mac session run `bash Tests/workspace-switch.sh`. Keep the same window size, display and load for comparisons. During 20 Mixer → Strudel → Mixer round trips, read UI callback gaps and counts above 50 ms. These include menu dispatch and layout. They cannot certify display FPS or audio latency.
- `./Tests/ideas3.sh` exercises sampling at 30, 60, 90 and 120 Hz, dropped ticks, reduced timings, the zoom anchor and inverse transform over 121 frames, 100 rapid reversals, graph containment at three sizes, two-row pitch mapping, audition and undo.
- `./Tests/studio3.sh --themes` cycles nine palettes in the same titled window on both desks and checks restoration, score and cursor. It also covers held notes and practice isolation.
- `./scripts/verify.sh --with-ios` builds macOS and iOS Simulator, renders a 96-track project and checks the devices, render paths, notation and proposal boundaries.

For device testing, hold a chord during input, drag a cable halfway through a zoom, switch repeatedly between two takes, and repeat with Reduce Motion enabled. Verify the last action wins and no note remains held. Offscreen layout checks do not measure frame pacing, audible latency or screen reader focus.
