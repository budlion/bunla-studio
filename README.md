# Bunla Studio · Listening Room and Web Studio

Bunla Studio uses the Candy Purple palette from the app. The player, keyboard and navigation share its dark violet background, gold selection and mint playback controls. Both languages use the same product name and the same project-relative links.

[Open the listening room](https://budlion.github.io/bunla-studio/) · [English](https://budlion.github.io/bunla-studio/?lang=en) · [简体中文](https://budlion.github.io/bunla-studio/?lang=zh) · [Application source](https://github.com/budlion/bunla-studio/tree/main)

## Play and edit in a browser

[Launch Web Studio](https://budlion.github.io/bunla-studio/studio/?lang=en) · [Quick start](studio/README.md) · [Offline guide](studio/Offline.md)

Solo the guzheng in the eight-bar Canon, record a new answer on the keys and bring the strings back in. You can also carry a two-bar duet from the listening room into the editor. The browser handles all sound and editing on your device.

The web edition combines 40 instruments, a piano roll, a mixer, three listening exercises and a bounded Strudel editor. Save an editable web score, move a part to native Bunla or MIDI, or mix down a 48 kHz stereo WAV. Choose **Add track** to search in English or Chinese and preview a sound before adding it. See [file limits and differences](studio/Formats.md) before importing a large arrangement.

Wait for **Offline ready** once, then reopen the same address without a connection. For a computer that will start offline, use the **Portable HTML** download in the cloud menu or the [local server package](https://budlion.github.io/bunla-studio/downloads/Bunla-Studio-Web.zip). Keep a Web JSON backup when switching devices.

The [audio engine](studio/engine/README.md) runs in WebAssembly. The [maintainer guide](scripts/offline-build.md) covers the worker manifest, offline packages and browser tests.


## Three performances

Pachelbel’s eight bass notes run through all three versions of the Canon in D. Listen for the erhu above the guzheng in **Jiangyue**, then follow the guitars in **Twin Echoes**. In the classical version, **Three Violins**, the solo violins enter in bars 3, 5 and 7 over cello and harpsichord.

| Arrangement | 30-second excerpt | Full performance | Editable score |
| --- | --- | --- | --- |
| A · Jiangyue | [Chamber](https://budlion.github.io/bunla-studio/?lang=en) | [1:38](https://budlion.github.io/bunla-studio/?lang=en&take=full) | [17 tracks](examples/Canon-Jiangyue.json) |
| B · Twin Echoes | [Rock](https://budlion.github.io/bunla-studio/?lang=en&side=B) | [1:26](https://budlion.github.io/bunla-studio/?lang=en&side=B&take=full) | [17 tracks](examples/Canon-Twin.json) |
| C · Three Violins | [Classical](https://budlion.github.io/bunla-studio/?lang=en&side=C) | [4:09](https://budlion.github.io/bunla-studio/?lang=en&side=C&take=full) | [5 tracks](examples/Canon-Classical.json) |

Each link opens paused. Choose A, B or C to hear an arrangement. Switch between the excerpt and full performance, then copy the address to share that take. The project download always includes the complete arrangement.

Below the record, try a different third beat on piano, guzheng or electric guitar. The separate [Three replies study](https://budlion.github.io/bunla-studio/#string-film) pairs a 15-second film with its [six-bar project](examples/Bunla-Three-Replies.bandroom).

The site lives on the `gh-pages` branch, separate from the native project. Serve the committed files directly. The studio also uses WebAssembly, Web Audio and a service worker. The site has no remote fonts, analytics, sign-in or microphone access.

## A little duet

[Play in English](https://budlion.github.io/bunla-studio/duet.html?lang=en) · [简体中文](https://budlion.github.io/bunla-studio/duet.html?lang=zh)

For a class, [print four music games on one page](assets/Family-Music.pdf) or open **For families and teachers** under the duet. Keep the PDF identical to `docs/pdf/Family-Music.pdf` in the app repository.

Take turns on one screen. Clap on beat three, try Do or Fa and compare with the original. A rest works too. Pass the screen to a second player to finish the reply. Play both phrases, then change the second instrument and listen for what stayed the same. **Choose without sound** lets you finish without audio. Press Play to enable sound. Escape stops playback and the arrow buttons undo and redo changes. The family and teacher notes include a listening prompt for the Three replies film.

The link under the listening room headline starts with a piano. **Use these four beats in a duet** below the keyboard carries the current bar and its instrument. The address fragment can include that starting bar, for example [a guitar call](https://budlion.github.io/bunla-studio/duet.html?lang=en#bar=12.8.10.7&voice=guitar). The four values are semitone offsets from middle C (0 through 12) or `r` for a rest. The fragment travels with a copied link and stays out of HTTP requests. The instrument can be piano, guzheng or guitar. Both pages use the same relative MP3 files, loaded only on demand.

**Save duet · JSON** downloads `Bunla-Duet.json` with two editable parts in 4/4 at 100 BPM. The reply starts on the fifth beat. Save any other work in Bunla Studio, then choose **All tools → Open project** and select the file. The browser uses short audio samples, so playback in Studio can sound different. This is a score file. It contains no recorded audio. Reloading the listening room resets the keyboard. Reloading a duet restores its starting bar and discards later changes. Save the score before leaving.

## Language selection

Links with `?lang=en` or `?lang=zh` open in the chosen language for that visit. The language button saves a preference on this browser. Without a valid URL override, the site checks the saved choice, including a preference from before the rename. New visitors see Simplified Chinese when the browser’s primary language is `zh` or a `zh-*` locale. All other browser languages default to English. The same browser defaults apply when local storage is disabled.

## Editorial decisions

- **Music** — Give listeners one detail to follow in each recording. Switching arrangements starts the new recording at its own beginning and preserves the choice of excerpt or full track.
- **Teaching** — Leave beat three open. Try several answers or keep the silence. The browser exercise is independent of the application’s four-bar curriculum.
- **Design** — Give each arrangement its own sleeve. Keep the fixed-do keyboard and the mobile shortcut for playing. Place the installation files after the musical examples.
- **Release review** — Label the native 3.2 features as a development preview. Availability depends on the build. The feature index covers plucked strings, single-melody transcription, interface recording and optional Mac routing. Link to the published preview and its offline kit. The unsigned Mac archive requires Apple silicon and macOS 14+. The mobile archive targets the arm64 simulator. Match each link to the published SHA256SUMS when updating versions.

## Feature index and navigation

The [index](https://budlion.github.io/bunla-studio/#features) covers practice, recording, editing, mixing and sharing. Each entry can be found in English or Chinese. A matching search exposes advanced tools. Clearing the search restores the previous disclosure state. The Strudel workspace image shows [the eight-bar Canon exercise](examples/Canon-Pipa.json) in the Mac preview. Its source begins with the parser directive `// Bunla cycles 8`.

The narrow navigation uses the same anchors as the wide header. On a tablet or phone, open it with the menu button. The practice shortcut remains in the header when space permits. Use Escape to close the menu with a keyboard.

## Preview and verify

Serve the checkout over HTTP so that module imports and audio requests have a normal origin. From its parent directory run `python3 -m http.server 8080 --bind 127.0.0.1 --directory bunla-studio`. Open [localhost](http://127.0.0.1:8080/).

The automated check starts its own loopback server under the GitHub Pages subpath. Run these commands from the checkout with Node.js and npm. Test dependencies stay outside the published directory.

```sh
test_dir=$(mktemp -d)
npm install --prefix "$test_dir" playwright@1.57.0
"$test_dir/node_modules/.bin/playwright" install chromium
export NODE_PATH="$test_dir/node_modules"
SCREENSHOTS="$test_dir/screens" node checks/site.cjs
node checks/site.cjs https://budlion.github.io/bunla-studio/
```

Set `BROWSER_PATH` to use an existing Chrome executable. The suite mutes the browser and checks actual playback position, decoded sample peaks, note offsets and timing. It also covers browser language defaults, saved choices, URL overrides, blocked storage, two languages across eight viewport sizes, seeking, switching instruments, touch, keyboard shortcuts, seven galleries, bilingual feature lookup, advanced disclosures, the touch menu, dialog dismissal and local failure recovery. See [the test cases](checks/site.cjs).

The [duet checks](checks/duet.cjs) run with the same command. They cover four stages in both languages at 320, 390, 768 and 1140 pixels, transfer from the keyboard, accidental notes, rests, instrument changes, undo, redo, silent use and audio recovery. When `SCREENSHOTS` is set, that directory also receives five downloaded scores. Open them in Studio or render them with the native CLI to verify the handoff.

Before publishing, listen on headphones and phone speakers. Check that all three arrangements start at the beginning and changing languages keeps the audio moving. Try the [classical full track](https://budlion.github.io/bunla-studio/?side=C&take=full) on a narrow phone screen. Check that filling beat three closes the two-beat gap between Mi and Sol. Verify the preview and build links, and keep the limitations next to each download.

## Publish

GitHub Pages publishes the root of `gh-pages` with `.nojekyll`. Only push reviewed static files. Inspect the Pages deployment for that revision and rerun the check against the public URL. Use a revert commit to restore a previous version. Changes to the app on `main` do not republish this site.

## Sources and credits

[Apache License 2.0](LICENSE) · [Notice](NOTICE) · [Third-party licenses and recording credits](THIRD_PARTY_NOTICES.md)

Jiangyue and Twin Echoes use original illustrations created for this site. The Three Violins sleeve shows Johannes Vermeer’s [*Young Woman with a Lute*](https://www.metmuseum.org/art/collection/search/437880), ca. 1662–63, from The Metropolitan Museum of Art, New York, [CC0](https://www.metmuseum.org/policies/image-resources). The app screenshots show actual Bunla Studio controls.

The Jiangyue and Twin Echoes excerpts come from the [application audio examples](https://github.com/budlion/bunla-studio/tree/main/docs/audio). Their [score script](https://github.com/budlion/bunla-studio/blob/main/Examples/CanonSessions.js) builds the two 37-bar arrangements.

Bunla Studio renders all five parts of the [classical score](examples/Canon-Classical.json) from Johann Pachelbel’s *Canon in D major*, edited by Max Seiffert (1929), [IMSLP #44549](https://imslp.org/wiki/Canon_and_Gigue_in_D_%28Pachelbel%2C_Johann%29#Full_Scores). The 57-bar performance opens at 56 quarter notes per minute. The excerpt begins at 1:16.88, just before the run of 32nd notes in bar 19. Each waveform uses 110 RMS windows scaled to the range of its recording.

The keyboard samples were rendered locally in Bunla Studio at 120 BPM. Each of the three mono MP3s contains MIDI notes 60–72 in chromatic order, one onset every two seconds. The site plays a 1.65-second slice at each offset and schedules the exercise at 100 BPM. The guzheng uses the recorded bank in Bunla Studio. The [recording credits](Art/RecordingCredits.txt) and [instrument bank license](Art/FluidR3-License.txt) accompany the derivatives.

The site uses the same headphone rabbit as the Mac app. When the default icon changes, copy `icon_128x128.png` and `icon_32x32.png` from `Icons.xcassets/AppIcon.appiconset` on main into `assets/rabbit.png` and `assets/rabbit-small.png`. The smaller drawing omits the floating note.
