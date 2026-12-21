# Bunla Studio Web · Offline guide

Play and arrange on this device. No sign-in, external sound library or server account is needed. The web edition uses WebAssembly for its local audio engine. A compatible browser needs JavaScript, WebAssembly and Web Audio with AudioWorklet support.

## Prepare a browser

1. Visit Studio over HTTPS while connected. Give the browser time to download and verify the app, instruments and audio engine. Wait for **Offline ready**. If it says **Retry offline**, select it and choose **Check again** while connected.
2. If the browser offers installation, use its install menu. On a touch device you can also look for Add to Home Screen. Open the installed copy once while connected and check its own indicator before travelling.
3. Disconnect and reload the same Studio address. Try a note and export a short mix. The wider website, downloads and GitHub links need a connection.
4. If an update is waiting, export any work you want to keep, close **all** Studio tabs and windows, then reopen. The worker never reloads a playing or edited piece on its own.

The offline check verifies the installed assets. It does not guarantee permanent storage. Browser settings, private browsing, low disk space, cache eviction and clearing site data may affect availability. If a file is missing, reconnect and reopen Studio. On a metered connection, prepare the browser or take the portable file with you in advance.

## First use without a connection

**Portable HTML.** Open `Bunla-Studio-Web.html` in a recent desktop browser with local audio worklet support. The file embeds the engine, instruments, styles and audio workers. Some file viewers and browsers restrict local audio or storage. Export your score before closing or moving this file. If local files are restricted, use the ZIP method below.

**ZIP with local server.** Extract the whole archive on a computer with Python 3.9 or later already installed. Open a terminal in the folder containing `run.py`.

- macOS or Linux — run `python3 run.py`.
- Windows — run `py -3 run.py` or open `Start.cmd`.

The browser should open [Studio on this computer](http://127.0.0.1:8732/studio/). If it does not, use the address printed in the terminal. Keep the terminal open while working. Press Ctrl+C there when finished. Use `--no-open` to suppress the browser launch, or `--port 8733` if 8732 is busy. The server binds to IPv4 loopback only. It serves packaged Studio files and never accepts uploads. It does not contact an online service.

Opening the extracted `studio/index.html` directly skips the local server and will not load browser modules reliably. Use `run.py` or the separate portable HTML file.

## Move work between devices

Files saved in the browser stay in the browser profile and origin where they were created. A different hostname, port, installed app or portable file may have separate storage. Choose **Export → Web JSON** to save an editable project. The Pattern draft has its own export option. Choose **Export → Stereo WAV** for a listening copy. Keep a separate native project when importing music that uses features outside the compact editor.

The ZIP includes licensing and recording credits in `LICENSE`, `NOTICE`, `THIRD_PARTY_NOTICES.md`, `Art/` and `studio/engine/`. Keep these files with the distribution. The single-file version carries the same notices inline.
