# Bunla Audio product page verification

Related to #20. The website changes start at 0322545. The tested implementation is 535e14f. Review used Chromium 159 on an Apple silicon Mac, with the local fixture and audio output muted.

## What visitors can do

The home navigation and the Audio section lead to the same bilingual page. The page opens silently. Starting the two-track mix uses the existing guitar and piano samples. A second gesture pauses or resumes playback. The Mac demo film and the sample player are mutually exclusive. The Console image shows the native development build using simulated sources. The linked public beta predates Console.

![English Audio page at 1440 by 900](images/Bunla-Audio-Site.png)

## Repeatable checks

Follow [Preview and test](../website/README.md#preview-and-test). The Audio cases run from [the browser suite](../website/checks/audio-page.cjs).

| Area | Observed result |
| --- | --- |
| Home and Audio navigation | 40 page, language and width combinations passed from 320 to 1440 CSS pixels. Mobile menu dismissal, a touch entry and language-preserving return passed. |
| Mixing | Both buffers lasted 16 seconds, with normalized peaks between 0.40 and 0.45. Touch drag, mouse drag, keyboard mute, reset, pause, resume and automatic pause on video start passed. |
| Recovery | A deliberately failed piano request produced a retry prompt. The next play loaded both tracks. No live sources were requested. |
| Content | The six-strip Console image decoded at 1220 × 708. The FAQ expanded. The current tag selected the r2 Installer. A different tag led to its own release page. |
| Existing pages | 28 design and help checks passed. The full browser suite also passed the duet, all arrangements, instrument practice, language, touch, dialog and media recovery cases. |
| Build | 9 Python and 46 Node tests passed. The site fixture, local links and PDF checks passed. |

This is local self-review. The downloadable preview HTML was also opened offline to check playback, language switching and the Console image. Production deployment, Safari on a physical phone and a public release are outside this verification.
