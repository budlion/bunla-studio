# Tempo and suite development builds

This follow-up to #82 covers #70 and #77. All device work used development bundle identifiers. Existing releases, the App Store and TestFlight were outside this test.

## Reproduction and checks

- **Icons**. The Mac set mixed full-bleed art and inset tiles. Tempo had a central glow, the Studio shadow extended beyond two corners, and some mobile art carried transparency. Verify the 98 px inset, 828 px tile and 188 px radius at 1024 px. Run `Products/Mac/check-icons.cjs` as described in the [build notes](../Products/README.md#suite-icon-builds). Ten extracted 128 px Mac images each have a 104 px body, with no scanline more than one pixel from the expected edge at 50% opacity. The nine iPhone and nine iPad assets are opaque RGB at 120 and 152 px respectively. The offline site checks used 390, 1024 and 1440 px viewports.
- **Device names**. Read back the development identifiers, build numbers and spaced labels on both an iPhone and iPad. Both returned all nine products. The ten local Mac installations passed signature and bundle comparisons. Audio remains Mac-only.
- **Meter selection**. On Tempo's main screen, swipe through 32 meters or edit both values directly. Select 4/16, try 32/32, reload, then change meter while playing. The next bar uses the new settings. All 192 combinations preserve the first twelve stored IDs. Chrome touch emulation covered Chinese and English, seven viewport widths and 144 existing layout cases. The Cancel label fits on narrow phones and keyboard focus remains visible.
- **Sound**. Native C and Web rendering matched across 24 combinations of four voices, three levels and two rates (44.1 and 48 kHz) within 2e-15 maximum sample error. The C clock test checked 20,640 onsets in six accelerated 30-minute runs. No sample offset was observed. These are synthesized sounds. Renderer parity does not measure perceptual similarity to physical instruments.
- **Apple builds**. Compiled for arm64 macOS, iOS device and iOS simulator. Offline tests exercised 142 Web-to-Apple patterns, a 128-pulse bar and practice recovery. Studio's full Tempo workspace uses the updated local Web files. Its project transport stays separate.

Run the focused JavaScript checks from `Tempo` with Playwright on the module search path, local Chrome and the C compiler available.

```sh
node Tests/model.cjs
node Tests/voices.cjs
node Tests/cancel.cjs
node Tests/meter-strip.cjs
```

## Visual evidence

The Mac comparison is a contact sheet of the installed icons at their original 128 px size. It has no extra CSS mask. The two Tempo images are 390 × 844 offline Chromium captures. Physical Home Screen rendering, touch and listening on actual speakers were not inspected.

![Installed Mac icons at 800 × 390](suite-dev/Mac-icons.png)

[Chinese main screen](suite-dev/zh-CN-home.png) · [English beat settings](suite-dev/en-US-cancel.png)
