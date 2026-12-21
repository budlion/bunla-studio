# The Canon sessions

[Listen to the chamber version](https://bunla-studio.app/?lang=en&take=full) · [Listen to the band](https://bunla-studio.app/?lang=en&side=B&take=full) · [Follow the three violins](https://bunla-studio.app/?lang=en&side=C&take=full)

Start with the **full recording** to hear how each player enters. The thirty-second excerpts begin later in the piece. Select a title below to open the corresponding native score. If you prefer to play in a browser, open [Web Studio](https://bunla-studio.app/studio.html?lang=en) and choose **Project → Canon in D** for a shorter, five-part exercise.

Use **Edit** under any recording to open its full Web Studio score. A new editor starts with **Twin Echoes**. The **Project** menu holds all three scores offline. Four native sounds use related web instruments. [File formats](../website/studio/Formats.md) explains how to carry those parts back to the native app.

## Choose a recording

The first two sessions are new arrangements of Pachelbel’s Canon in D. The eight bass notes fit into four bars. The cello plays them nine times before the final chord. Both scores use a two-beat harmonic rhythm, staggered entries and a small lift in tempo on the way out of bar 24.

| Session | Full take | Parts | Notes | What to listen for |
| --- | ---: | ---: | ---: | --- |
| [Jiangyue](../Examples/Canon-Jiangyue.json) | 1:38 | 17 | 2,211 | A guzheng run crosses the long erhu line. The pipa descends just before the last return. |
| [Twin Echoes](../Examples/Canon-Twin.json) | 1:26 | 17 | 2,822 | Separate rhythm guitars flank the lead and its answer. The rhythm pair drops out before bar 33. |
| [Three Violins](../Examples/Canon-Classical.json) | 4:09 | 5 | 2,894 | Three violins enter two bars apart. At bar 19 the first violin breaks into thirty-second notes. |

## Play from the printed music

The [Berlin State Library manuscript](https://digital.staatsbibliothek-berlin.de/werkansicht/?PPN=PPN728499177), Mus.ms. 16481/8, gives the three violin parts and bass. For this performance we transcribed the [Seiffert edition listed by IMSLP](https://imslp.org/wiki/Canon_and_Gigue_in_D_Major_%28Pachelbel%2C_Johann%29), scan 44549, Organum III/24, plate 28367, pages 3–9. This is the Kanon, without the following Gigue. The keyboard part follows Seiffert’s realization of the continuo.

Open [the score script](../Examples/ThreeViolins.js) beside the print. Each row is a numbered measure. The leading violin starts at bar 3, the others at 5 and 7. The cello repeats eight quarter notes 28 times. Listen for the tied notes in bars 47–48 and the rolled chords leading into the last D major chord in bar 57. Three beats of written rest follow.

Bunla Studio renders all five parts with its own instruments. We chose the seating, note releases, small timing offsets, expression curves, reverb and ritardando. The opening follows the printed quarter note at 56. Written trills retain the principal note. No concert recording or audio from the source edition is embedded.

## Explore the arrangements

The original 13-part demo in the app and the earlier [guitar exercise](../Examples/Twin.js) remain available. The [pipa exercise](../Examples/Canon-Pipa.json) is an independent eight-bar Strudel project.

### Compare Jiangyue and Twin Echoes in Studio

> **Before opening a score**  Save a version of your current project. Choose **All tools → Open project** and select the downloaded JSON file.

Start at a low level. The first two versions build from a smaller ensemble into the last three turns.

1. At bar 1, solo the cellos. Sing the eight bass notes. Turn off solo and follow them under the upper voices.
2. Jump to bar 21. The texture thins. Watch how the tempo picks up before bar 25, where the website excerpts begin.
3. At bar 29, listen for the answering line. In Twin Echoes, open the two lead guitar tracks and compare the changes of rig. Mute the left and right rhythm parts together, then restore them.
4. At bar 33, compare the first and second violins. The intervals move under a slower solo line. Listen through the release of the final D.
5. Use **Undo** after an edit and **Redo** to bring it back. The project contains notes, mix settings and automation. These sessions use the included sounds.

## Render from a checkout

Set `BUNLA_BIN` to the Mac executable described in the [guide](Studio-Guide.md#render-a-project-from-the-terminal). Choose an output directory that does not already exist.

```sh
BR=./bunla-studio/scripts/bunla
"$BR" studio --from Examples/Canon-Jiangyue.json --only audio --rate 48000 --bits 24 --tail 3 --out Jiangyue
"$BR" studio --from Examples/Canon-Twin.json --only audio --rate 48000 --bits 24 --tail 3 --out Twin
"$BR" studio --from Examples/Canon-Classical.json --only audio --rate 48000 --bits 24 --tail 3 --out Classical
```

The [source](../Examples/CanonSessions.js) starts from a blank template. Set `const rock = true` in a copy for the band. A nonempty template is rejected. Each script run assigns new track IDs. The score files preserve the IDs used on the site.

```sh
"$BR" studio --from blank --js Examples/CanonSessions.js --only audio --rate 48000 --bits 24 --tail 3 --out NewTake
python3 -I Tests/CanonSessions.py --binary "$BUNLA_BIN"
```

The check compares each script render to its saved score in the same build. The site uses 256 kbps stereo MP3s. Jiangyue and Twin Echoes start their excerpts at 65.33 and 54.78 seconds, just before bar 25. Three Violins starts its excerpt at 76.88 seconds, just before bar 19. Each has a 120 ms fade in, a 400 ms fade out and 1.2 dB of extra headroom. The full files retain the app’s mix levels and a three-second effects tail.
