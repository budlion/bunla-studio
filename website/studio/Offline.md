# Use Web Studio offline

[中文离线说明](#中文离线说明) · [Web Studio](https://bunla-studio.app/studio.html?lang=en)

If you can connect before you travel, prepare your browser using the steps below. To set up a second computer without an internet connection, copy the **portable HTML file** or the **local server ZIP** to it first.

> **Protect your project**  Export **Web JSON** before switching browsers, changing addresses or deleting site data. The downloaded editor includes the instruments and example pieces. Your saved music stays in its original browser profile.

No sign-in or external sound library is required. The web edition uses WebAssembly for its local audio engine. A compatible browser needs JavaScript, WebAssembly and Web Audio with AudioWorklet support.

## Prepare a browser

1. Visit Studio over HTTPS while connected. Give the browser time to download and verify the app, instruments and audio engine. Wait for **Offline ready**. If it says **Retry offline**, select it and choose **Check for updates** while connected.
2. If the browser offers installation, use its install menu. On a touch device you can also look for Add to Home Screen. Open the installed copy once while connected and check its own indicator before travelling.
3. Disconnect and reload the same Studio address. Try a note and export a short mix. The wider website, downloads and GitHub links need a connection.

## Update Web Studio

Select the cloud in the toolbar to see the build number and **Check for updates**. Studio checks on opening, on returning to the tab, on reconnection and every 15 minutes in the foreground. It downloads and verifies a complete release before switching. If a download fails, the previous offline copy stays available.

An untouched, idle tab can refresh automatically when it is the only Studio tab. Otherwise, choose **Update ready → Update now** when you have finished playing or recording and your changes are saved. Only that tab reloads. Saved music and the Pattern draft stay in this browser. Reloading clears Undo history. Choose **Later** to keep working. If saves failed or another tab changed your project, export Web JSON and the Pattern draft before reloading manually.

If your old version has no update button, save your work and open the [online update link](https://bunla-studio.app/studio.html?lang=en&update=1). You can leave other tabs open. Portable HTML and ZIP copies use the files you downloaded. Download a new copy to update them.

The offline check verifies the installed assets. It does not guarantee permanent storage. Browser settings, private browsing, low disk space, cache eviction and clearing site data may affect availability. If a file is missing, reconnect and reopen Studio. On a metered connection, prepare the browser or take the portable file with you in advance.

## First use without a connection

### Open the portable HTML file

Open `Bunla-Studio-Web.html` in a recent desktop browser with local audio worklet support. The file embeds the engine, instruments, styles and audio workers. Some file viewers and browsers restrict local audio or storage. Export your score before closing or moving this file. If local files are restricted, use the ZIP method below.

### Run the local server from the ZIP

Use the ZIP for the full workspace grid. The single HTML file opens the arrangement only. Keep the ZIP server running while you use the other tools. System audio routing requires Studio for Mac.

Extract the whole archive on a computer with Python 3.9 or later already installed. Open a terminal in the folder containing `run.py`.

- macOS or Linux — run `python3 run.py`.
- Windows — run `py -3 run.py` or open `Start.cmd`.

The browser should open [Studio on this computer](http://127.0.0.1:8732/studio/). If it does not, use the address printed in the terminal. Keep the terminal open while working. Press Ctrl+C there when finished. Use `--no-open` to suppress the browser launch, or `--port 8733` if 8732 is busy. The server binds to IPv4 loopback only. It serves packaged Studio files and never accepts uploads. It does not contact an online service.

> **If the screen is blank**  Opening the extracted `studio/index.html` directly skips the local server and will not load browser modules reliably. Use `run.py` or the separate portable HTML file.

## Move work between devices

Files saved in the browser stay in the browser profile and origin where they were created. A different hostname, port, installed app or portable file may have separate storage. Choose **Export → Web JSON** to save an editable project. The Pattern draft has its own export option. Choose **Export → Stereo WAV** for a listening copy. Keep a separate native project when importing music that uses features outside the compact editor.

The ZIP includes licensing and recording credits in `LICENSE`, `NOTICE`, `THIRD_PARTY_NOTICES.md`, `Art/` and `studio/engine/`. Keep these files with the distribution. The single-file version carries the same notices inline.

## 中文离线说明

### 出发前可以联网

1. 在准备使用的设备上打开[网页编曲](https://bunla-studio.app/studio.html?lang=zh)。点击云朵图标，等到 **已可离线** 出现后再断网。
2. 如果浏览器支持安装，请在安装后联网打开一次，确认安装版也显示 **已可离线**。
3. 断开网络，重新打开相同地址。试弹一个音，再导出一小段 WAV。官网其他页面及外部链接仍需联网。

### 更新网页编曲

点击工具栏中的云朵可查看版本号并 **检查更新**。打开页面、返回页面、恢复联网时会自动检查，页面在前台时每 15 分钟也会检查一次。新版所有文件校验通过后才会启用。下载失败时，原来的离线副本仍可使用。

只有一个网页编曲页面、还没操作且处于空闲状态时，页面可以自动刷新。其他情况下，结束播放或录制并等待保存完成后，点 **有新版本 → 立即更新**。只会刷新当前页面，已保存的工程和脚本草稿会保留，撤销记录会清空。选 **稍后** 可继续工作。如果保存失败或有其他页面改动了工程，请先导出网页版 JSON 和脚本草稿，再手动刷新。

旧版没有更新按钮时，保存后打开[网页版更新入口](https://bunla-studio.app/studio.html?lang=zh&update=1)。无需关闭其他页面。单文件 HTML 和 ZIP 版请重新下载新版。

### 目标电脑无法联网

提前将下载的 HTML 文件或 ZIP 压缩包复制到目标电脑。使用支持本地音频处理的桌面浏览器打开 `Bunla-Studio-Web.html`。如果浏览器限制本地文件，请改用以下方法。

使用九宫格时请选择 ZIP，并保持本地服务运行。单文件 HTML 只提供编曲，系统音频路由需要 Mac 原生版。

1. 在已装有 Python 3.9 或更高版本的电脑上完整解压 ZIP。打开终端，进入包含 `run.py` 的文件夹。
2. 在 macOS 或 Linux 上运行 `python3 run.py`。在 Windows 上运行 `py -3 run.py`，也可以打开 `Start.cmd`。
3. 如果浏览器没有自动打开，请访问终端中显示的本机地址。使用期间保持终端打开。保存工程后，按 **Ctrl+C** 停止本地服务。

> **备份提醒**　离线安装只会保存编辑器和内置资源。请另行导出 **网页版 JSON** 与 **脚本草稿**。切换浏览器、端口或本地文件后，原有草稿可能不会出现。
