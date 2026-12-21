# Website and delivery verification

The December 21, 2026 checks covered the listening room and publishing changes based on `e2272bf`. The implementation at `c9543e8` passed the website checks below. GitHub's rendered README showed unequal heights on three differently proportioned covers. Adjusted their display widths and grouped the mobile links by action without changing the artwork.

## Cases

- Run the browser checks in [website](../website/README.md) on a loopback address. In both languages, inspect the primary download, secondary duet link, playback bar and project help across the 14 widths from 320 through 1440 pixels. Verify that the controls stay reachable. Switch across all five gallery panels. Inspect harp, guzheng, guqin, electric guitar and bass. Expand, advance, close with Escape and check focus. Toggle the four tape groups. Stop playback, search across languages, then clear the query and check that the active group returns.
- Run the browser suite for all three arrangements, six waveforms, instrument samples, the short film, duet scores and media recovery. Trigger an empty search and open the advanced tools through a result. Keep audio silent on initial load.
- Exercise the [publisher](../website/checks/worker.test.mjs) with valid and invalid job claims. Try publishing an incomplete set, a damaged block, a stale revision and a valid fixture. Inspect the live pointer after each attempt. Verify [channel selection](../website/checks/test_sync.py) for stable, draft and prerelease records, numeric prerelease ordering and mismatched digests.
- Run a local two-Worker test with a synthetic ZIP spanning two chunks. Check full GET (200), byte ranges crossing the chunk boundary (206), out-of-range reads (416) and missing publisher authorization (401). Compare the bytes and make sure the original preview still serves its ZIP header.

## Results and limits

Local Chromium on Apple silicon and [GitHub's Linux browser run](https://github.com/budlion/bunla-studio/actions/runs/50725926649) passed. The two-Worker simulation passed. On the public domain all 69 generated files matched the local build, the two preview ZIPs matched the release checksums, and the stable feed returned 404 as expected. The first download comparison rejected the leading ./ in the release checksums. Both supported path spellings now verify against the exact expected name. The initial accordion test attempted to expand an already open item after changing viewport. It now exercises a closed item. A new browser session passed the public interaction checks after a stalled launch.

These tests used synthetic and public data. No tag, real stable release, physical device installation, signing, notarization or mainland ISP speed test is part of this change. The Apple build workflow and local merge gate record their own outcomes. Confirm the first post-merge deployment by matching the commit at the [production manifest](https://bunla-studio.app/build.json) with the [website job](https://github.com/budlion/bunla-studio/actions/workflows/site.yml).

## First production sync

The first push reached the website job. The default urllib client received HTTP 403 (Cloudflare 1010) on the initial manifest read before it requested a GitHub identity. The release client now identifies itself on every request, labels binary and JSON uploads separately and allows time for changes to reach the update host. The client regression case checks that public reads have no credentials. The domain security settings are unchanged.
