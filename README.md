# Bunla Studio listening room

Bunla Studio uses the Candy Purple palette from the app. The player, keyboard and navigation share its dark violet background, gold selection and mint playback controls. Both languages use the same product name and the same project-relative links.

[Open the listening room](https://budlion.github.io/bunla-studio/) · [English](https://budlion.github.io/bunla-studio/?lang=en) · [简体中文](https://budlion.github.io/bunla-studio/?lang=zh) · [Application source](https://github.com/budlion/bunla-studio/tree/main)

Pachelbel’s eight bass notes run through all three versions of the Canon in D. Listen for the erhu above the guzheng in **Jiangyue**, then follow the guitars in **Twin Echoes**. In the classical version, **Three Violins**, the solo violins enter in bars 3, 5 and 7 over cello and harpsichord.

| Arrangement | 30-second excerpt | Full performance | Editable score |
| --- | --- | --- | --- |
| A · Jiangyue | [Chamber](https://budlion.github.io/bunla-studio/?lang=en) | [1:38](https://budlion.github.io/bunla-studio/?lang=en&take=full) | [17 tracks](examples/Canon-Jiangyue.json) |
| B · Twin Echoes | [Rock](https://budlion.github.io/bunla-studio/?lang=en&side=B) | [1:26](https://budlion.github.io/bunla-studio/?lang=en&side=B&take=full) | [17 tracks](examples/Canon-Twin.json) |
| C · Three Violins | [Classical](https://budlion.github.io/bunla-studio/?lang=en&side=C) | [4:09](https://budlion.github.io/bunla-studio/?lang=en&side=C&take=full) | [5 tracks](examples/Canon-Classical.json) |

Each link opens paused. Choose A, B or C to hear an arrangement. Switch between the excerpt and full performance, then copy the address to share that take. The project download always includes the complete arrangement.

Below the record, try a different third beat on piano, guzheng or electric guitar. The separate [Three replies study](https://budlion.github.io/bunla-studio/#string-film) pairs a 15-second film with its [six-bar project](examples/Bunla-Three-Replies.bandroom).

The site lives on the `gh-pages` branch, separate from the native project. It uses HTML, CSS, ES modules and Web Audio. It has no build step, remote fonts, analytics, sign-in or microphone access. Reloading clears the four notes.

## Language selection

Links with `?lang=en` or `?lang=zh` open in the chosen language for that visit. The language button saves a preference on this browser. Without a valid URL override, the site checks the saved choice, including a preference from before the rename. New visitors see Simplified Chinese when the browser’s primary language is `zh` or a `zh-*` locale. All other browser languages default to English. The same browser defaults apply when local storage is disabled.

## Editorial decisions

- **Music** — Give listeners one detail to follow in each recording. Switching arrangements starts the new recording at its own beginning and preserves the choice of excerpt or full track.
- **Teaching** — Leave beat three open. Try several answers or keep the silence. The browser exercise is independent of the application’s four-bar curriculum.
- **Design** — Give each arrangement its own sleeve. Keep the fixed-do keyboard and the mobile shortcut for playing. Place the installation files after the musical examples.
- **Release review** — Label the native 3.2 features as a development preview. Availability depends on the build. The feature index covers plucked strings, single-melody transcription, interface recording and optional Mac routing. Link to successful 3.2 builds on main and the current guides. The unsigned Mac archive requires Apple silicon and macOS 14+. The mobile archive targets the arm64 simulator. Give the sign-in requirement and the seven-day retention period next to the link.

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
