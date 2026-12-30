# Bunla website

Edit the bilingual product pages in `public/`. The homepage follows Night Crossing through ten products. The ten links live on one map at `#journey`. Each opens a page under /products/. The original #products bookmark still reaches the map. Choosing a route highlights the relevant apps without hiding the rest. Only an explicit selection triggers the single light sweep, which respects reduced motion. Keep /audio.html and /play.html as aliases for old bookmarks. Edit `products.json` and `product.html` for the eight pages rendered by `suite.py` during sync. Existing listening links with `?side=B` or `?take=full` still open at the player. A new track selection uses `#listen` so shared links return to the player.

- `/products/tempo.html` introduces silent-bar training and opens the metronome at `/tempo/index.html`. The product count includes Tempo. The Studio picker still has nine workspaces.
- `/products/studio.html` introduces Studio and opens the arranger at `/studio.html`.
- Sketch, Set, Sessions, Remote, Review and Reel open directly at `/studio/<name>.html` with lowercase names. Their introduction pages keep the selected language. Sketch also has an English interface. The other five tools currently use Chinese.
- `/products/audio.html` shows the Mac mixer, routing, overview and effects supported by the verified release.
- `/products/play.html` introduces the instruments, Live Score and pedalboard. Keep `/play/` for direct entry into the instrument. The home and Play pages share a lazy-loaded Live Score view. The silent animation runs only while visible. Playback follows the existing player clock.

Use `?lang=zh` or `?lang=en` on any of these pages. The build copies the canonical PDF guides, score JSON and audio excerpts from the app repository. Only `out/` becomes public. Never add ZIPs, private credentials or personal recordings.

Sketch and Set live in `studio/`. During sync, `../Products/build.py --web out/studio` adds the other four applications with external scripts and styles. Use [the standalone build](../Products/README.md) for six self-contained local files. Recording requires microphone access on the host. Remote needs a direct WebRTC connection for device pairing. Reel needs a supported video encoder. Save local work before closing a tab.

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

## Product artwork

Use the same tile for a product on the map, its page, the download dialog and its Web tool. Run the following commands from the repository root to refresh Audio and Play from Mac artwork and the two offline Studio tool icons from their public WebP files. Set BROWSER_PATH for local Chrome. After changing any of the six companion icons, rebuild the matching standalone HTML files with Products/build.py. Keep the macOS outer margin out of the site tiles.

    node website/scripts/product-icons.cjs
    python3 Play/package.py
    python3 website/scripts/offline.py build

Tempo generates its Web icon alongside the Apple catalogs in Tempo/Tools/assets.cjs. The site checks compare site tiles with the native sources and follow the icons through the map and product pages.

## Studio artwork

The website, the Studio launcher, the README and the PDF guides share the same rabbit. The Web tiles keep the desktop rounding without the Dock margin. The offline record sleeve embeds the Mac artwork with its margin. From the repository root on macOS, after updating the native icons, run the following with the same Chromium setup as above.

```sh
swift scripts/art.swift --web-icons
cd website
python3 scripts/offline.py build
node scripts/guides.cjs --banner-only
node scripts/guides.cjs
python3 sync.py --fixture
node checks/site.cjs
```

The local site test compares each size with the corresponding full or simplified Mac image. Keep the public asset paths stable for GitHub profile and README links.

## Bunla Audio

Open `/products/audio.html` from the home navigation or the Audio section. Both links and the return path carry the current language. The page shares the menu, typefaces, icon source and instrument samples with the other Bunla pages.

The two-track demo waits for a gesture, then renders a 16-second guitar and piano loop in the browser. Drag a dial or use the arrow keys. Double-click a dial to restore it or choose **Reset** for all three. Starting the tour video or leaving the tab pauses the demo. The browser never taps Mac apps or asks for input access.

All ten product pages and the homepage have one #download entry each. The build renders the same links in the HTML and enhances them into a dialog when JavaScript is available. Each product keeps its own version. The Studio and Audio installers are optional. Include their checksums in SHA256SUMS for new releases. The two 3.4.0 installer hashes are pinned because the original checksum files cover only the ZIPs and metadata. The site checks each installer against GitHub and includes the verified digest in the corresponding product checksum file. The updater continues to use the ZIPs.

The product pages prefer the verified stable Audio release, even when a newer beta exists. The Audio download button links to the matching notarized ZIP on GitHub. The release notes link uses the same tag. When only previews are available, the checked 3.2.4-beta.1 release links to its r2 Installer. Other previews open their GitHub release. The Console screenshot uses simulated sources. The Overview tour and native screenshot appear for stable Audio 3.3.0 and later.

The build checks both homepage links, the release notes and the download against the same selected Audio tag. Publishing requires the Audio page, its scripts, style sheet, icon and captures. The verification step compares the live manifest and the bytes served at both entry points in both languages, then checks the supporting files. A stale homepage or a missing Audio page fails verification even when the Studio download is current.

## Browser studio

The [editor](studio/README.md) and [audio engine](studio/engine/README.md) live here with the listening room. The same build stages the service worker, sound bank and both downloads. The worker handles the studio directory, serves the correct media types and limits WebAssembly to the studio. The offline menu downloads a self-contained HTML or a local server ZIP. Both files are generated in `out/downloads/` and stay out of source control.

After changing a Canon project, run `node scripts/canon-library.mjs` and `node checks/tempo-engine.mjs`. After runtime changes, run `python3 scripts/offline.py build` before `python3 sync.py --fixture`. Run `node --test checks/score.mjs`, `node checks/engine.mjs`, `node checks/fx-engine.mjs`, `node checks/fx-graph.cjs`, `node checks/automation.cjs`, `node checks/engine-browser.cjs`, `node checks/offline.cjs --html out/downloads/Bunla-Studio-Web.html`, `node checks/launch.cjs`, `node checks/stage-strings.cjs`, `node checks/stage-winds.cjs`, `node checks/stage-drums.cjs` and `node checks/studio.cjs`. Once the Worker serves WebAssembly, repeat the last command with `BASE=https://bunla-studio.app/studio/` for live verification. The desktop app is a separate download. Preserve its versioned routes.

Share https://bunla-studio.app/studio.html as the launch URL. If a host still runs the old Worker, the launcher opens the verified GitHub Pages mirror. On the new Worker it stays on the custom domain. A two-bar duet can travel with the link in its fragment, which the launcher removes from history before the editor asks for confirmation. Project storage is separate on each origin. Install or bookmark the editor after it has opened. The launcher itself needs a connection.

## Production

The standalone Bunla Audio preview links to the verified Audio preview on GitHub. Until a verified preview exists, the newest complete legacy development preview is used. The publisher refuses to replace a live channel with an older version.

### Audio update channels

The existing publisher and distribution Worker serve both products. Separate manifest keys keep their release histories independent while preserving the Studio bootstrap and stored releases. The Studio keys remain `stable` and `preview`. Optional `audio-stable` and `audio-preview` keys serve [Audio stable](https://update.bunla-studio.app/audio-stable.json) and [Audio preview](https://update.bunla-studio.app/audio-preview.json). The JSON `channel` is always `stable` or `preview`. A missing Audio channel returns 404, including on a Studio-only deployment.

Use a tag such as `audio-v3.2.3` or `audio-v3.2.3-dev.1`. Mark prereleases on GitHub and use a numbered `dev`, `preview`, `beta` or `rc` suffix. Stick to one label for each version line since SemVer compares different labels alphabetically. Upload the final `Bunla-Audio-3.2.3-dev.1-macOS-arm64.zip`, `macOS-notarization.json` and `SHA256SUMS`. Use the same signing team and record format as Studio below, with the Audio filename and bare version `3.2.3-dev.1`. Only the Audio ZIP appears in this feed, with both trust flags set to `true`.

Sync skips incomplete Audio releases and older previews without a record. A failed digest or record check stops promotion before changing the live manifest. The previous revision remains available. Restore the missing files or publish a corrected build under a new tag and retry. Previously published channels must remain present.

### Mac downloads

DMG is the primary download for every app with a verified disk image. Check the release tag and the DMG digest in `sync.py`. Original ZIPs remain the update payloads. For new images, attach a matching `DMG-notarization.json` to the product release. Drafts and prereleases must not create public buttons.


Stable Studio releases from 3.2.3 require a Developer ID signature and Apple notarization. For 3.2.3, publish `Bunla-Studio-3.2.3-macOS-arm64-signed.zip`, the offline kit and `macOS-notarization.json` with their digests in `SHA256SUMS`. Keep the unsigned input ZIP private. Use the record generated by [the signing script](../scripts/notarize-mac.sh) after stapling and verifying a fresh extraction. Its `sha256` must match the **final ZIP**.

```json
{
  "version": "3.2.3",
  "file": "Bunla-Studio-3.2.3-macOS-arm64-signed.zip",
  "sha256": "<64 lowercase hexadecimal characters>",
  "teamID": "5H73P267XH",
  "status": "Accepted"
}
```

The signing Mac verifies Apple's response. The website checks the release record against GitHub asset digests, the checksum list, the selected tag, team and ZIP. Both Workers validate the record against the versioned manifest before publishing or serving it. A missing or inconsistent record prevents a signed update. The two mirrored files remain the Studio ZIP and offline kit. The complete release record is available on GitHub.

After publishing 3.2.3, check [the stable feed](https://update.bunla-studio.app/stable.json) for the exact versioned ZIP URL and both `signed` and `notarized` set to `true`. Legacy unsigned downloads through 3.2.2 and unsigned previews retain both flags set to `false`. To install manually, unzip and move `Bunla.app` into Applications.

### Deployment

Website and downloads runs on main for site and shared content changes, on a successful version release through workflow dispatch, and once a day to catch manually published releases. Use the manual run on main to retry. A failed upload leaves the preceding manifest active. Blob keys are SHA-256 digests. The manifest selects a revision, with separate stable and preview channels. A stable Mac release takes priority on the home page. The Mac app reads the update channel metadata, then downloads the versioned ZIP from the Cloudflare distribution host. Each deployment compares that public URL, filename, length and digest with the verified release. The unsigned preview still requires manual installation. Previously published artifacts are immutable. Never remove a version still referenced by a channel.

Only the GitHub-hosted website job on main can request a short-lived GitHub identity for the publisher. Changes to Worker logic require a separate operator deployment. Rebuild the seed with `python3 sync.py --fixture`, put the original verified v3.2.0-preview.1 archives in the seed folder and run `python3 seed.py SEED_FOLDER` to prepare the distribution bootstrap. Preview with `wrangler deploy --dry-run` in each Worker directory.

Deploy distribution first, then web, before the first sync with Audio channels. An old publisher rejects the new keys. An old distribution Worker returns 404 for Audio. To roll back, pause sync before restoring prior Worker versions. Keep the immutable archives and resume publishing with a compatible publisher and sync script. For a content-only rollback, revert the website content on main and run the workflow again.

Check [live metadata](https://bunla-studio.app/build.json) and monitor KV capacity before each release. Old blobs remain available. If free storage is exhausted, pause deployment and plan retention or migrate storage. No billing changes are automatic.
