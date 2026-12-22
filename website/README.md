# Bunla Studio website

Edit the bilingual listening room in `public/`. The build copies the canonical PDF guides, score JSON and audio excerpts from the app repository. Only `out/` becomes public. Never add ZIPs, private credentials or personal recordings.

## Preview and test

Run these commands here using Node 22+, Python 3.11+ and Chromium. Set BROWSER_PATH to use a local Chrome installation. The fixture uses a checked-in public release descriptor and requires no GitHub login.

```sh
npm ci --ignore-scripts
npx playwright install chromium
python3 sync.py --fixture
node --test checks/*.test.mjs
python3 -m unittest discover -s checks -p 'test_*.py'
DESIGN_ONLY=1 node checks/site.cjs
node checks/site.cjs
python3 -m http.server 8080 --directory out --bind 127.0.0.1
```

## Browser studio

The [editor](studio/README.md) and [audio engine](studio/engine/README.md) live here with the listening room. The same build stages the service worker, sound bank and both downloads. The worker handles the studio directory, serves the correct media types and limits WebAssembly to the studio. The offline menu downloads a self-contained HTML or a local server ZIP. Both files are generated in `out/downloads/` and stay out of source control.

After changing a Canon project, run `node scripts/canon-library.mjs` and `node checks/tempo-engine.mjs`. After runtime changes, run `python3 scripts/offline.py build` before `python3 sync.py --fixture`. Run `node --test checks/score.mjs`, `node checks/engine.mjs`, `node checks/fx-engine.mjs`, `node checks/fx-graph.cjs`, `node checks/automation.cjs`, `node checks/engine-browser.cjs`, `node checks/offline.cjs --html out/downloads/Bunla-Studio-Web.html`, `node checks/launch.cjs`, `node checks/stage-strings.cjs`, `node checks/stage-winds.cjs`, `node checks/stage-drums.cjs` and `node checks/studio.cjs`. Once the Worker serves WebAssembly, repeat the last command with `BASE=https://bunla-studio.app/studio/` for live verification. The desktop app is a separate download. Preserve its versioned routes.

Share https://bunla-studio.app/studio.html as the launch URL. If a host still runs the old Worker, the launcher opens the verified GitHub Pages mirror. On the new Worker it stays on the custom domain. A two-bar duet can travel with the link in its fragment, which the launcher removes from history before the editor asks for confirmation. Project storage is separate on each origin. Install or bookmark the editor after it has opened. The launcher itself needs a connection.

## Production

The standalone Bunla Audio preview has its own GitHub link. Each sync chooses the newest public Audio development preview with an uploaded arm64 ZIP and checksum file. An unfinished upload leaves the preceding preview visible. The companion stays out of the Studio updater.

Website and downloads runs on main for site and shared content changes, on a successful version release through workflow dispatch, and once a day to catch manually published releases. Use the manual run on main to retry. A failed upload leaves the preceding manifest active. Blob keys are SHA-256 digests. The manifest selects a revision, with separate stable and preview channels. A stable Mac release takes priority on the home page. The Mac app reads the update channel metadata, then downloads the versioned ZIP from the Cloudflare distribution host. Each deployment compares that public URL, filename, length and digest with the verified release. The unsigned preview still requires manual installation. Previously published artifacts are immutable. Never remove a version still referenced by a channel.

Only the GitHub-hosted website job on main can request a short-lived GitHub identity for the publisher. Changes to Worker logic require a separate operator deployment. Rebuild the seed with `python3 sync.py --fixture`, put the original verified v3.2.0-preview.1 archives in the seed folder and run `python3 seed.py SEED_FOLDER` to prepare the distribution bootstrap. Preview with `wrangler deploy --dry-run` in each Worker directory. Deploy distribution first, then web. Roll back code via the prior Cloudflare Worker versions or revert website content on main and run the workflow again.

Check [live metadata](https://bunla-studio.app/build.json) and monitor KV capacity before each release. Old blobs remain available. If free storage is exhausted, pause deployment and plan retention or migrate storage. No billing changes are automatic.
