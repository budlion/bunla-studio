[![Bunla Studio](docs/images/Bunla-Studio.png)](https://budlion.github.io/bunla-studio/?lang=en)

<p align="center">
  <a href="https://budlion.github.io/bunla-studio/?lang=en"><strong>Listen and play</strong></a> &nbsp; · &nbsp;
  <a href="https://github.com/budlion/bunla-studio/releases/tag/v3.2.0-preview.1">Get the preview</a> &nbsp; · &nbsp;
  <a href="docs/Studio-Guide.md">Guide</a> &nbsp; · &nbsp;
  <a href="docs/Getting-Started.zh-CN.md">Simplified Chinese</a> &nbsp; · &nbsp;
  <a href="RELEASE_NOTES.md">Release notes</a>
</p>

Bunla Studio is an open-source music workstation for Mac, iPad and iPhone. Pick out a melody, record a real instrument and arrange the parts on a timeline. The instruments, lessons and mix engine run on your device.

## One canon, three ensembles

Start with the cello in *Three Violins*. Its eight notes repeat 28 times. Follow the same bass under a pipa, then listen for the moment a pair of rhythm guitars drops out and leaves the strings playing alone.

[![Pines above a river at sunset](docs/images/Jiangyue.webp)](https://budlion.github.io/bunla-studio/?lang=en&take=full) | [![Electric guitar at sunset](docs/images/Twin.webp)](https://budlion.github.io/bunla-studio/?lang=en&side=B&take=full) | [![Vermeer’s Young Woman with a Lute](docs/images/Classical.webp)](https://budlion.github.io/bunla-studio/?lang=en&side=C&take=full)
:--- | :--- | :---
**A · Jiangyue** &nbsp; 1:38 | **B · Twin Echoes** &nbsp; 1:26 | **C · Three Violins** &nbsp; 4:09
Erhu above a guzheng run, with pipa and chamber strings. | Two guitar lines trade phrases over bass and drums. | Pachelbel’s Canon in D from the Seiffert score, with cello and harpsichord.
[Listen](https://budlion.github.io/bunla-studio/?lang=en&take=full) · [30 seconds](docs/audio/Jiangyue.mp3) · [17 tracks](Examples/Canon-Jiangyue.json) | [Listen](https://budlion.github.io/bunla-studio/?lang=en&side=B&take=full) · [30 seconds](docs/audio/Twin.mp3) · [17 tracks](Examples/Canon-Twin.json) | [Listen](https://budlion.github.io/bunla-studio/?lang=en&side=C&take=full) · [30 seconds](docs/audio/Classical.mp3) · [5 tracks](Examples/Canon-Classical.json)

Download any score and choose **All tools → Open project**. In *Three Violins*, solo the first violin at bar 3. Bring in the second at bar 5 and the third at bar 7. [Read the session notes](docs/Canon-Sessions.md)

## Start with one bar

[Play the four-beat exercise in your browser](https://budlion.github.io/bunla-studio/?lang=en#playground). The third beat is empty. Try two answers on the piano, then play the same bar on guzheng. There’s no account to set up.

[Take turns in a little duet](https://budlion.github.io/bunla-studio/duet.html?lang=en). One player fills the gap. The other gets the last word. What happens if you both choose silence? Save the two bars and open the score in Studio. [Four games for home or class](docs/Family-Music.md) · [Print the worksheet](docs/pdf/Family-Music.pdf)

In the app, **Learn** opens [16 short lessons](docs/Studio-Guide.md#practice-without-changing-a-project) on a separate practice score. You can try an ending, compare it with the original and return to your own song.

[![The built-in Jiangyue demo in Candy Purple. Thirteen parts above the mixer.](docs/images/Session.png)](docs/Studio-Guide.md#play-and-arrange)

*The built-in Jiangyue demo at bar 24. The listening room scores above are separate projects.*

## Under your fingers

[![A two-row piano with key hints](docs/images/LargeKeys.png)](docs/Studio-Guide.md#make-room-for-keys-and-strings) | [![Two parallel guitar paths in the pedal editor](docs/images/GraphWorkspace.png)](docs/Studio-Guide.md#edit-a-pedal-blueprint)
:--- | :---
**Play a part.** Use a MIDI controller or two rows of keys. Sweep across a concert harp, stop a guitar string or pluck a guqin. [Watch three phrases in 15 seconds](https://budlion.github.io/bunla-studio/?lang=en#string-film). | **Shape a guitar sound.** Split the signal, put a clean path beside an overdriven amp and change scenes at the chorus. [Compare both rigs in the mix](docs/Studio-Guide.md#compare-two-rigs-in-the-mix).

**Record a phrase.** Plug a mic or a pedalboard into an interface. [Transcribe a solo](docs/Studio-Guide.md#turn-a-recorded-melody-into-notes), compare each note with the recording and correct its pitch. One undo removes the new part and keeps the original take.

**Mix and share.** Draw automation, send parts to two reverbs and export a stereo WAV or stems. Exchange notes through MIDI or MusicXML. Editable projects retain the original audio, including trimmed material.

On Mac, the [routing preview](docs/Studio-Guide.md#patch-an-app-and-an-interface-on-mac) lets you record an app alongside interface channels. Bunla Audio is an optional standalone mixer. Its controls affect the captured sound only.

<details>
<summary><strong>Patterns, arrangement tools and scripting</strong></summary>

- Open the [Strudel workspace](docs/Strudel.md) with ⇧⌘J. Edit a finite pattern and update its linked tracks. The supported subset and round-trip limits are documented.
- [Audition an arrangement](docs/Studio-Guide.md#audition-a-phrase-with-ai-arrange) over a few bars. Compare the original and the alternate take before keeping it.
- Read the [Canon score script](Examples/CanonSessions.js), run the [Agent Skill](bunla-studio/SKILL.md) or inspect [available commands](docs/Agent-Capabilities.md). [Arrangement plug-ins](docs/Studio-Guide.md#try-an-arrangement-plug-in) operate on a project copy.

</details>

## Build and run

[Download 3.2 Preview 1](https://github.com/budlion/bunla-studio/releases/tag/v3.2.0-preview.1) and [check the SHA-256 sums](docs/RELEASING.md#verify-a-preview). The unsigned Mac build runs on Apple silicon with macOS 14 or later. The mobile archive is for the arm64 iOS Simulator. No GitHub account is needed.

Preview 1 opens scores saved by the web duet. Build from the current source for the in-app duet, the revised lesson order, the Ear practice shortcut and My pieces.

```sh
git clone https://github.com/budlion/bunla-studio.git
cd bunla-studio
open Bunla.xcodeproj
```

Choose **Bunla** for Mac or **BunlaMobile** for iOS, then press **⌘R**. For an iPhone or iPad, select a signing team in Xcode and a device running iOS 17 or later. [Local build instructions](docs/Studio-Guide.md#build-on-a-local-mac)

**Guides** &nbsp; [English PDF](docs/pdf/Bunla-Studio-Guide-en.pdf) · [Simplified Chinese PDF](docs/pdf/Bunla-Studio-Guide-zh-CN.pdf) · [Features and limits](docs/Feature-Delivery.md) · [Test report](docs/Validation-Studio-3.2.md)

**Project** &nbsp; [Architecture](docs/Architecture-3.2.md) · [Contributing](CONTRIBUTING.md) · [Roadmap](https://github.com/budlion/bunla-studio/issues/1) · [Apache 2.0](LICENSE) · [Credits](NOTICE) · [Third-party licenses](THIRD_PARTY_NOTICES.md)
