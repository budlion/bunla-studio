# Packaging the web studio

Run these commands from the static site repository. Only the portable HTML builder calls esbuild. The ZIP and worker builder use Python 3.9+ with its standard library.

```sh
python3 scripts/offline.py build
python3 scripts/offline.py check
python3 scripts/offline.py pack ../Bunla-Studio-Web.zip
python3 scripts/offline-portable.py --esbuild esbuild ../Bunla-Studio-Web.html
```

Run `build` after editing any runtime asset in `studio/` or rebuilding the instrument bank, workers or WebAssembly. Commit `studio/sw.js` with the changed files. Its revision covers both the asset digests and worker source. The check fails when a generated entry is missing or stale. Keep both downloadable files outside `studio/` to avoid including them in the cache.

## Browser checks

Use Node.js with Playwright and its Chromium browser available. Set `BROWSER_PATH` to a local Chromium or Chrome executable to run with that installation. Set `PYTHON` when your Python 3 interpreter has a different command name.

```sh
node checks/offline.cjs --html ../Bunla-Studio-Web.html
```

The suite uses temporary profiles, muted audio and loopback listeners. It tests the following cases.

- A broken initial install and a stale update never replace a working release. A partial cache is detected and repaired after reconnecting.
- An update waits while two tabs use the previous build. The draft stays open until the user closes the editor.
- A prefixed site that redirects `index.html` to a directory works offline with either language query. Caches from a different scope survive.
- The ZIP is built, extracted and served by its own launcher. Chromium checks installability. The server and browser then stop, and a new browser process opens the same profile offline. Playback, undo, redo, project persistence and stereo WAV output must still work.
- The optional `--html` case opens the supplied file in a clean offline profile. It checks the editor image, credits, playback and non-silent export without a server.

Omit `--html` to test only the worker and ZIP. Use `--fixture` for a quick worker-only lifecycle check while editing.

## Hosting

Serve the whole `studio/` directory, including extensionless engine licenses, with HTTPS or loopback HTTP. Preserve the asset bytes, including line endings. The worker checks each downloaded body after transport decompression. Disable asset rewriting for this directory. Provide JavaScript modules as `text/javascript`, the manifest as `application/manifest+json` and the engine as `application/wasm`. Avoid immutable caching for `studio/sw.js`. The worker controls only its own directory and never forces a running editor to reload.

See [the offline guide](../studio/Offline.md) for installation and backups.

## Updating the published downloads

Run from the site root with esbuild 0.28.2 for repeatable bundling. The binary artifacts live outside the service worker scope. Commit both downloads together with the new manifest.

```sh
python3 scripts/offline.py build
python3 scripts/offline.py check
python3 scripts/offline.py pack downloads/Bunla-Studio-Web.zip
python3 scripts/offline-portable.py --esbuild esbuild downloads/Bunla-Studio-Web.html
(cd downloads && shasum -a 256 Bunla-Studio-Web.html Bunla-Studio-Web.zip > SHA256SUMS)
node --test checks/score.mjs
node checks/engine.mjs
node checks/engine-browser.cjs
node checks/offline.cjs --html downloads/Bunla-Studio-Web.html
node checks/studio.cjs
node checks/site.cjs
node checks/duet.cjs
```

Set `QA_DIR` to an existing directory to keep the Studio screenshots, mix and exported files. After publishing, run `BASE=https://budlion.github.io/bunla-studio/studio/ node checks/studio.cjs`. The HTTPS pass also compares the files downloaded through the cloud menu with the local package bytes. The language and duet tests use the parent site.

On macOS, serve the site on a loopback port, then compile and launch the WebKit check. The check uses a temporary web view and silences the live node. It reports live playback and the suspended-output fallback separately.

```sh
clang -fobjc-arc -framework Cocoa -framework WebKit checks/webkit.m -o /tmp/bunla-wk
/tmp/bunla-wk 'http://127.0.0.1:8732/studio/?lang=en'
```
