# Bunla local development builds · 30 December 2026

Related work in #70 and #77. Baseline `7fddeef`, Mac UI `4289ded`, tested implementation `713f4e1`. Apple silicon, macOS 27.4 and Xcode 27.2. This report covers local checks and installation only.

## Decisions

Keep the native Mac title bar, window controls and drag region. The Mac hosts blend the top of each local page into the window color before it appears. In Studio an embedded tool can temporarily request the suite color without writing to the selected Studio theme. Returning to the editor restores its palette. The browser and mobile pages do not opt into the Mac treatment.

The six [mobile schemes](../Products/README.md#standalone-iphone-and-ipad-development-builds) each bundle one page. This gives them separate launch icons and development containers alongside Studio. A shared UIKit host limits navigation to local content and offers a retry if it cannot open the page. It presents the system share sheet for exports. Save work to Files before leaving because the web session is temporary. Microphone access requires a foreground request from Sketch or Remote and system consent. Only Remote declares local network use for pairing. No background recording or camera entitlement is needed. To roll back, save exports and remove only the development copies. Production apps and update channels are unchanged.

## Local checks

- The Studio theme run logged 702 passing assertions, including 11 workspace transitions. Native WebKit probes covered Tempo and all six tools with inactive windows. The six standalone Mac checks exercised controls, audio, import and blob export. Tempo also built for Mac, generic iOS and the simulator.
- After packaging, verified all six mobile identities, scene delegates, assets, privacy manifests, permission descriptions and exact page contents. A repeat offline Chrome run exercised taps and return paths across 320 × 568, 390 × 844, 1024 × 1366 and their landscape equivalents. All 36 cases passed.
- Ten separately signed Mac copies matched their installed files. Device inventories on one iPhone and one iPad each matched all nine expected bundle IDs, versions and build numbers. Audio remains Mac-only. Development packages were installed directly.
- Physical touch, accessory input, microphone prompts, pairing, sharing and full-screen transitions still need hands-on coverage. Independent review and release checks remain separate.

## Screenshots from the bundled pages

These offline Chromium captures use built-in example content. They show the web content area without native device chrome.

![Set at 390 × 844](suite-dev/Set.png)

![Sketch at 1024 × 768](suite-dev/Sketch.png)
