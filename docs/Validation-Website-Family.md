# Bunla product website verification

[Website PR 64](https://github.com/budlion/bunla-studio/pull/64) covers the public site and offline website resources. The published Mac apps, release tags and TestFlight builds stay unchanged.

The initial comparison used main 499c559 and branch bb35b6f. The 18 Python checks and 47 Node tests passed. Chrome on macOS exercised direct links, language switching, mobile touch navigation, the arranger launcher, media recovery, and the shared download panel. Visual checks used 1280 × 930 and 390 × 844. A separate browser context verified the static download links with JavaScript disabled.

The first full layout run and GitHub job found a four-pixel horizontal overflow at 741 pixels in both languages. Reducing the right inset of the listening section's star field resolved it. The desktop and mobile layout suite finished successfully after the change, including 741 pixels and a sweep of nearby widths. The success message now follows the final assertion.

Check the exact final head, merge tree and hosted results on the PR. Production verification compares the live manifest, page bytes, updater feeds and existing downloads after the merge. Local results alone do not establish deployment.
