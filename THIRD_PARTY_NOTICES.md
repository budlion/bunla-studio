# Third-party notices

Bunla Studio's own source code is covered by the [Apache License, Version 2.0](LICENSE).
The following files retain their upstream terms. When distributing the app or
a standalone runtime, include [LICENSE](LICENSE), [NOTICE](NOTICE), this file
and the license and credit files in `Art/` alongside the corresponding assets.

## JavaScript libraries

| Bundled file | Upstream component | Copyright and terms |
| --- | --- | --- |
| `website/studio/pdf-engine.js` | [PDF.js 6.5.438](https://www.npmjs.com/package/pdfjs-dist/v/6.5.438) · legacy viewer and worker bundled locally for Play and Studio | © 2024 Mozilla Foundation · [Apache 2.0](LICENSE), license and changes in the file header |
| `Art/notation.js` | [abcjs 6.5.2](https://www.npmjs.com/package/abcjs/v/6.5.2), `dist/abcjs-basic-min.js` | © 2009–2024 Paul Rosen and Gregory Dyke · [MIT](Art/abcjs-License.txt) |
| Within `Art/notation.js` | `sprintf()` for JavaScript 0.4, included as `src/write/draw/sprintf.js` in abcjs | © 2007–present Alexandru Mărășteanu · [BSD three-clause notice](Art/sprintf-License.txt) |
| `Art/syntax.js` | [Acorn 8.14.1](https://www.npmjs.com/package/acorn/v/8.14.1), `dist/acorn.js` | © 2012–2022 [Acorn contributors](https://github.com/acornjs/acorn/blob/master/AUTHORS) · [MIT](Art/acorn-License.txt) |

The abcjs and Acorn distribution files have been renamed. The abcjs license
referenced in the minified header is included here as `abcjs-License.txt`.

## Instrument bank

`Art/Ensemble.dat` and `Art/Ensemble.json` contain selected samples and playback
parameters adapted from FluidR3 GM 3.1, distributed in Debian's
[fluid-soundfont-gm 3.1-6](https://deb.debian.org/debian/pool/main/f/fluid-soundfont/).
Bunla packs the audio as mono 16-bit PCM and indexes sample regions, loops,
tuning and gain separately. © 2000–2002, 2008 Frank Wen and © 2008 Toby Smithe.
See the [FluidR3 MIT license](Art/FluidR3-License.txt).

## Recorded instruments

Both sources use the [CC0 1.0 Universal dedication](https://creativecommons.org/publicdomain/zero/).
The [recording credits](Art/RecordingCredits.txt) document the edits. The
bundled samples use one velocity layer per instrument, with mono 44.1 kHz
16-bit PCM audio.

- **Guzheng** — `Art/Zheng*.wav` contains 16 plucks extracted from the MP3
  preview of Pufermufin's [LOVELY CHINESE GUZHENG PLUCKED.wav](https://freesound.org/people/Pufermufin/sounds/396868/)
  (2017). Edits include noise reduction, tuning, level matching and fades.
- **Erhu** — `Art/Erhu*.wav` contains nine bowed notes from
  [sfzinstruments/aliexpress-erhu](https://github.com/sfzinstruments/aliexpress-erhu)
  ([upstream dedication](https://github.com/sfzinstruments/aliexpress-erhu/blob/main/LICENSE)).
  The notes were retuned and level-matched, with crossfaded loops to lengthen
  the sustained portion.

## Detmold Konzerthaus impulse response

`Art/SpaceIR.wav` is licensed under
[Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/).
The measurement comes from S. V. Amengual Garí, B. Sahin, D. Eddy and M. Kob,
[*Open Database of Spatial Room Impulse Responses at Detmold University of Music*](https://doi.org/10.5281/zenodo.4007388),
149th AES Convention (2020). The hall's electronic enhancement system was active
for this measurement (Set A, source S1, audience receiver R2, RevC4).

[Leonxlnx / Afterglow](https://github.com/Leonxlnx/afterglow/blob/main/docs/CREDITS.md)
made the [stereo adaptation](https://github.com/Leonxlnx/afterglow/tree/main/music/ir)
using microphones 4 and 3 for left and right. The edit starts 5 ms before
the direct arrival, fades out over the final 0.5 s and uses peak normalization.
Bunla renamed the file without changing its audio. The
[impulse response credits](Art/ImpulseCredits.txt) include the original filename
and checksum.

## Music

The arrangements in `Sources/Canon.swift`, `Art/Jade.json` and `Art/Yanyu.json`
draw on Johann Pachelbel's [*Canon in D major*, P.37](https://imslp.org/wiki/Canon_and_Gigue_in_D_%28Pachelbel%2C_Johann%29).
The underlying composition is in the public domain. These files contain
note and arrangement data.

The score for 星河 (*Starlight*) in `Art/Stars.csv` is an original Bunla
miniature. Run `python3 scripts/compose_stars.py` to regenerate it from the
[annotated parts](scripts/compose_stars.py).

## Three Violins

The music in `Examples/ThreeViolins.js`, `Examples/Canon-Classical.json` and
`docs/audio/Classical.mp3` follows Johann Pachelbel, *Kanon und Gigue für
3 Violinen mit Generalbaß*, ed. Max Seiffert, Organum III/24, Kistner &
Siegel, plate 28367, pp. 3–9. [IMSLP](https://imslp.org/wiki/Canon_and_Gigue_in_D_Major_%28Pachelbel%2C_Johann%29) lists this public-domain score as
scan 44549. [Staatsbibliothek zu Berlin](https://digital.staatsbibliothek-berlin.de/werkansicht/?PPN=PPN728499177) holds the manuscript under
Mus.ms. 16481/8. The audio is a new render of the notes in Bunla Studio.

The cover in `docs/images/Classical.webp` is Johannes Vermeer,
[*Young Woman with a Lute*](https://www.metmuseum.org/art/collection/search/437880),
ca. 1662–63. The Metropolitan Museum of Art, New York. Bequest of Collis P.
Huntington, 1900, accession 25.110.24. [The Met Open Access](https://www.metmuseum.org/policies/image-resources)
provides the image under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

## Audio product references

[Loopback](https://rogueamoeba.com/loopback/) and [SoundSource](https://rogueamoeba.com/soundsource/) are products of Rogue Amoeba. Bunla is independently developed. References to those products identify audio workflows.

An audio interface can also supply a channel named “loopback”. Bunla uses the channel names supplied by the driver.

## Live Score practice melodies

The offline [repertoire and source register](docs/Repertoire.md) identifies the historical editions, the public-domain Mutopia and Project Gutenberg transcriptions, the CC0 OpenScore Lieder transcriptions and Bunla's own reductions. Only the selected notation is embedded. The reader synthesizes the practice sound locally.

## Bunla Tempo

Tempo bundles Plus Jakarta Sans. Its SIL Open Font License and copyright notice are in `Tempo/Web/jakarta-OFL.txt` and in the Web resources of each standalone app.
