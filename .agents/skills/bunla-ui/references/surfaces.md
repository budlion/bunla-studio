# 工作区与复用路径

下列路径相对于 Bunla 仓库根。在其他检出版本按符号搜索。找不到时说明版本差异，别假定新界面已上线。官网产品图可用来对照整体语气，细节应复核当前页面。

## Studio · 创作

- 从 `Sources/Rack.swift` 的 `StudioSkin`、`Sources/StudioView3.swift` 的 `WindowPalette3` 和 `StudioTitle3`、`Sources/StudioMotion3.swift` 找窗口、字体、颜色和播放反馈。Web 工作台先看 `website/studio/style.css`。独立 Audio 的标题栏控件不要直接移进 Studio 的主工具栏。
- 编辑器保留轨道、时间线和播放位置的视觉主次。新增入口靠近作用对象，切换编曲、演奏、Strudel 时保留编辑、选区和合理焦点。输入代码、命名、搜索时禁止全局演奏快捷键截走空格和字母。回到画布后检查快捷键恢复。
- 把演奏结果送入工程时，明确会改变的轨道与位置。预览和取消不写入工程，有撤销的编辑应保持原粒度。独立工具可以关闭窗口，内嵌工具应返回宿主，未保存内容按工程现有策略处理。

## Audio · 路由与混音

- `Sources/LoopWorkspace3.swift` 中找 `AudioWorkspaces3`、`AudioWindowSurface3`、`AudioCircle3`、`AudioFader3`、`AudioTransport3`。路由、混音、总览属于同一层级，列表和调音台属于混音的下一层。切换视图不重连设备、不重置参数。工具栏保持系统窗口键和可拖动空白。
- 调音台查 `Sources/MixerConsole3.swift` 的 `ConsoleChannels3`、`ConsoleMaster3`、`MasterNote3`。主控常驻，窄窗给通道留可发现的横向浏览入口。待机应用保留身份，明确当前不可接管的原因。独奏、静音和旁通不能只靠亮灯区分。
- 设备已选 → 正在接管 → 已接管 → 还原。每一步都能识别对象及可用动作。失败说明是哪一项失败并给出实际可行的恢复操作。主控若外观像按钮，则按下应有明确操作或说明。纯读数去掉按钮外观。主控增益用 dB，系统音量用百分比。设备只读时给出原因。
- 主控和各通道依据各自的接管、静音、信号和短暂间隙决定音符反馈。用模拟电平和假设备验证。仅做界面评审时不接管真实应用、不切默认输出、不申请录音权限。

## Play · 演奏

- Apple 外壳先查 `Play/Apple/Sources/PlayApp.swift`，再看 `website/play/play.css` 的 `data-host`。Mac 和 iPad 应用内让乐器铺满可用区域，保留安全区。浏览器独立版允许器材外壳。Mac 退出控件不搬到 iPad 或 Studio 内嵌页。
- `website/play/library.js` 负责乐器库相关交互，配合 `surfaces.js` 和 `performance.js`。保留四个快捷乐器，其余由分类、搜索、收藏进入。Mac 支持键盘定位和 Esc，iPad 用手指能选到并回到原乐器位置。默认让出演奏面或乐谱，未进入教学时不固定占用整行练习指令。
- 输入先查 `website/play/devices.js` 和 `website/play/performance.js`。在已有权限下优先上次可用设备，首次选第一台可用输入。展示设备名、切换入口和断开状态，允许继续触屏演奏。区分「全停」清除悬挂音和延音、「停止」结束当前播放、「退出」离开应用。按钮提示讲后果，用户不必懂 MIDI 术语。

## 共享组件

### 效果板

- 原生从 `Sources/FXPedal3.swift` 的 `FXPedalFace3`、`FXPedal3`、`FXKnob3` 开始，再看 `Sources/FXGraphBoard3.swift`、`FXGraphEditor3.swift`、`FXGraphTouch3.swift`。Web 查 `website/studio/board-editor.js`、`board.js`、`fx-graph.css`。Play 的声音衔接另查 `website/play/board-audio.js`。
- 按机型安排大小、材质、旋钮、拨杆、脚钉和灯，输入输出也要有真实插孔和设备身份。保持光向一致，端口、线缆、标识和读数比纹理清楚。缩小时保留名称、旁通状态、端口和进入参数的路径。避免退回只有标题和「调节参数」的通用卡片。
- 明确三种命中区域。旋钮只调值，面板空白可拖动，插孔负责连线。连线中标记有效目标，点空处或 Esc 取消且保留原接线。拖移节点不得重置效果参数。跨端共享动作语义与数据含义，不为统一外观改写音频处理。

### 灵动乐谱

- 查 `website/studio/live-score.js`、`live-score.css`、`live-score-follow.js` 和 `Sources/LiveScorePanel3.swift`。对照 `website/public/assets/play-score.webp`。浅色雾蓝底 #EDF3FC、墨色 #263751、强调 #08796E。深色沿用紫底 #211F40、文字 #F8F7FF。作用域内的渐变与叠层需看渲染结果。
- 正面、水平五线谱。音头用窄椭圆、半透明磨砂和短边缘高光，谱线、符干、符尾应能分辨。以谱线间距为尺度检查密集和弦与缩放，避免加宽音头填满空白。当前拍局部发光，下一个落点用较轻的空心标记，已过音退到次层。键盘与指板同拍显示，音名层不能挡住指位或触控。
- 欣赏可选分声部跳跃轨迹或连续匀速竖线，同一时刻只显示一种。轨迹跟随实际起音，竖线按播放时间平滑推进。切换不重启、不跳拍。纯谱隐藏装饰，跟弹保留可辨识的目标。暂停、变速、定位和循环边界分别检查，减少动态时保留当前位置。

## 新产品怎么继承

先写下「主要对象、主要操作、不可丢失的状态」。选一个最相近的现有工作区借用控件、配色和反馈，再描述仅属于新产品的差异。例如谱架以谱页和翻页为主，可复用纯谱与输入选择。翻页可针对脚踏板设计，不必带入混音主控和完整编曲工具栏。示例不是发布承诺。
