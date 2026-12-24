# Packaging the web studio

Run from `website/` in the Bunla Studio repository. Use Python 3.11+ and Node.js 22+. The project pins esbuild for the portable HTML bundle. The ZIP, local launcher and worker builder use the Python standard library.

```sh
npm ci --ignore-scripts
node scripts/canon-library.mjs --check
python3 scripts/offline.py build
python3 scripts/offline.py check
python3 sync.py --fixture
```

Run `build` after editing any runtime asset in `studio/` or rebuilding the instrument bank, workers or WebAssembly. Commit `studio/sw.js` with the changed files. Its revision covers both the asset digests and worker source. The check fails when a generated entry is missing or stale. The site build stages only the indexed runtime files and worker under `out/studio/`. Both packages are generated under `out/downloads/` and stay outside the cache. Keep generated output out of version control.

## Browser checks

Use Node.js with Playwright and its Chromium browser available. Set `BROWSER_PATH` to a local Chromium or Chrome executable to run with that installation. Set `PYTHON` when your Python 3 interpreter has a different command name.

```sh
node --test checks/score.mjs checks/*.test.mjs
node checks/engine.mjs
node checks/tempo-engine.mjs
node checks/fx-engine.mjs
node checks/fx-graph.cjs
node checks/automation.cjs
node checks/engine-browser.cjs
node checks/offline.cjs --html out/downloads/Bunla-Studio-Web.html
node checks/studio.cjs
```

The suite uses temporary profiles, muted audio and loopback listeners. It tests the following cases.

- A broken initial install and a stale update never replace a working release. A partial cache is detected and repaired after reconnecting.
- A verified update applies when the launcher or a loaded editor requests activation. Pass the delayed-start regression before shipping changes to worker or editor startup. Active tabs can finish playing and saving on their original build. Test both automatic and manual refresh with a second tab open for the manual case.
- A prefixed site that redirects `index.html` to a directory works offline with either language query. Caches from a different scope survive.
- The ZIP is built, extracted and served by its own launcher. Chromium checks installability. The server and browser then stop, and a new browser process opens the same profile offline. Playback, undo, redo, project persistence and stereo WAV output must still work.
- The optional `--html` case opens the supplied file in a clean offline profile. The bank is compressed with gzip in this file and restored with DecompressionStream before Studio starts. The test compares its byte length and SHA-256 with the original and checks the editor image, credits, playback and non-silent export without a server.

Omit `--html` to test only the worker and ZIP. Use `--fixture` for a quick worker-only lifecycle check while editing.

## Hosting

Serve `out/studio/`, including extensionless engine licenses, with HTTPS or loopback HTTP. Preserve the asset bytes, including line endings. The worker checks each downloaded body after transport decompression. Disable asset rewriting for this directory. Provide JavaScript modules as `text/javascript`, the manifest as `application/manifest+json` and the engine as `application/wasm`. Avoid immutable caching for `studio/sw.js`. The worker controls only its own directory and never forces a running editor to reload.

See [the offline guide](../studio/Offline.md) for installation and backups.

## Building the two files independently

The distribution includes license text from `public/`, instrument credits in `public/Art/` and the engine notices in `studio/engine/`. Build outside the repository when you need a local copy without the rest of the site.

```sh
python3 scripts/offline.py check
python3 scripts/offline.py pack "$HOME/Downloads/Bunla-Studio-Web.zip"
python3 scripts/offline-portable.py "$HOME/Downloads/Bunla-Studio-Web.html"
```

The portable builder uses the local esbuild executable by default. Supply `--esbuild /path/to/esbuild` to override it.

## Integration and release checks

`node checks/studio.cjs` serves `out/`, checks the bilingual listening room and duet handoff, exercises the editor and verifies the two download URLs. Set `QA_DIR` to an existing directory to save screenshots, a mix and the editable exports. After publishing, run `BASE=https://bunla-studio.app/studio/ node checks/studio.cjs` against the deployment. This check uses the HTTPS download links in Studio and compares the bytes against the matching artifacts in `out/downloads/`.
