[![Bunla Studio — Play a phrase. Make it your own.](docs/images/Listening-Room.svg)](https://bunla-studio.app/?lang=en)

<p align="center">
  <a href="https://bunla-studio.app/?lang=en#download"><strong>Download&nbsp;for&nbsp;Mac</strong></a> &nbsp;·&nbsp;
  <a href="https://bunla-studio.app/studio.html?lang=en"><strong>Web&nbsp;Studio</strong></a> &nbsp;·&nbsp;
  <a href="https://bunla-studio.app/?lang=en#playground">Play&nbsp;a&nbsp;bar</a> &nbsp;·&nbsp;
  <a href="https://bunla-studio.app/duet.html?lang=en">Try&nbsp;a&nbsp;duet</a>
</p>

Bunla Studio is an open-source music workstation for Mac, iPad and iPhone. Play an instrument, record a take and arrange the parts on a timeline. Your recordings, lessons and mixes stay on your device.

[Bunla Play](https://bunla-studio.app/play.html?lang=en) turns your computer keyboard or MIDI controller into an instrument. [Play in your browser](https://bunla-studio.app/play/?lang=en), choose from 40 sounds or follow a score. [Explore the controls](Play/README.md).

[Bunla Audio](https://bunla-studio.app/audio.html?lang=en) lets you mix Mac apps and microphones. Listen to the band in headphones while recording just your guitar, or build parallel effects paths on the pedalboard.

In [Web Studio](https://bunla-studio.app/studio.html?lang=en), a new session opens with 17 tracks of rock guitar and orchestra. Solo the lead in **Twin Echoes**, then listen for the reply. Open **Project** to switch to **Jiangyue** or **Three Violins**. Open [Stage](https://bunla-studio.app/studio/?lang=en&stage=1) to sweep across 21 strings, pick out a chord on the guitar or tap a beat on the kit. Connect a keyboard with **Stage → MIDI** in Chrome or Edge, record an answer and export your mix. All 40 sounds work offline once **Offline ready** appears.

[Listen to the guitar in the mix](https://bunla-studio.app/studio/?lang=en&fx=1). In **Project → Parallel Canon in D**, one cable takes the lead through an amp. Another passes through chorus and delay. Mute one cable, bring it back and draw a pan curve. The [mixer](https://bunla-studio.app/studio/?lang=en&mix=1) lets you hear the result against piano, bass and drums.

[Hear four guitar sounds in eight bars](https://bunla-studio.app/studio/?lang=en&scenes=1). The melody moves from nylon strings to muted funk, then crunch. The last two bars bring back the parallel rig. Move the changes to different beats in **FX → Scenes**.

## One canon, three ensembles

Pick a cover to open the listening room. Listen for the eight bass notes that keep coming back. Then try muting the cello in the project.

<p align="center">
  <a href="https://bunla-studio.app/?lang=en&amp;side=A&amp;take=full"><img width="31%" alt="Jiangyue · Chinese instruments and strings" src="docs/images/Jiangyue.webp"></a>&nbsp;
  <a href="https://bunla-studio.app/?lang=en&amp;side=B&amp;take=full"><img width="31%" alt="Twin Echoes · two electric guitars" src="docs/images/Twin.webp"></a>&nbsp;
  <a href="https://bunla-studio.app/?lang=en&amp;side=C&amp;take=full"><img width="27%" alt="Three Violins · baroque chamber ensemble" src="docs/images/Classical.webp"></a>
</p>

- **[Jiangyue](https://bunla-studio.app/?lang=en&side=A&take=full)** · 1:38 &nbsp; The erhu holds a long note above a ripple of guzheng. [17 tracks](Examples/Canon-Jiangyue.json)
- **[Twin Echoes](https://bunla-studio.app/?lang=en&side=B&take=full)** · 1:26 &nbsp; Two electric guitars trade lines, then leave the strings alone. [17 tracks](Examples/Canon-Twin.json)
- **[Three Violins](https://bunla-studio.app/?lang=en&side=C&take=full)** · 4:09 &nbsp; The violins enter at bars 3, 5 and 7. [5 tracks](Examples/Canon-Classical.json)

Download a score and choose **All tools → Open project**. [Session notes](docs/Canon-Sessions.md) · [Offline recordings](docs/audio)

## Your first eight beats

[Play a duet in the browser](https://bunla-studio.app/duet.html?lang=en). One person fills the silence on beat three. The other answers in the next bar. Save both bars, open the score in Studio and give the second player a different instrument.

[![The purple studio with a playable piano below the arrangement](docs/images/CandyPurple.png)](https://bunla-studio.app/?lang=en#screens)

**Learn** opens a separate practice score. Try [16 short lessons](docs/Studio-Guide.md#practice-without-changing-a-project), or take turns with [four games for home or class](docs/Family-Music.md) and a [printable worksheet](docs/pdf/Family-Music.pdf).

## From a live take to a mix

<p>
  <a href="https://bunla-studio.app/?lang=en#instruments"><img width="44%" src="docs/images/Concert-Harp.webp" alt="Concert harp in Play instruments"></a>
  <a href="https://bunla-studio.app/?lang=en#instruments"><img width="53.5%" src="docs/images/Guitar.webp" alt="Electric guitar strings and fretboard"></a>
</p>

**Play** a concert harp, bend a guzheng note or plug in a MIDI keyboard. [Watch the strings](https://bunla-studio.app/?lang=en#string-film) · [Explore instruments](https://bunla-studio.app/?lang=en#instruments)

**Record** from a mic or interface. [Turn a solo into notes](docs/Studio-Guide.md#turn-a-recorded-melody-into-notes) and correct the pitches against the original take. On Mac, [capture app audio alongside an interface](docs/Studio-Guide.md#patch-an-app-and-an-interface-on-mac).

**Mix** a clean guitar with an overdriven amp in the [pedal graph](docs/Studio-Guide.md#edit-a-pedal-blueprint). Draw automation, blend two reverbs and export a stereo WAV or stems. Exchange scores via MIDI or MusicXML.

<details>
<summary><strong>Patterns, arrangement tools and scripting</strong></summary>

- Open the [Strudel workspace](docs/Strudel.md) with ⇧⌘J. Edit a finite pattern and update its linked tracks. The supported subset and round-trip limits are documented.
- [Audition an arrangement](docs/Studio-Guide.md#audition-a-phrase-with-ai-arrange) over a few bars. Compare the original and the alternate take before keeping it.
- Read the [Canon score script](Examples/CanonSessions.js), run the [Agent Skill](bunla-studio/SKILL.md) or inspect [available commands](docs/Agent-Capabilities.md). [Arrangement plug-ins](docs/Studio-Guide.md#try-an-arrangement-plug-in) operate on a project copy.

</details>

## Build and run

[Mac download and offline kit](https://bunla-studio.app/?lang=en#download) · [All releases](https://github.com/budlion/bunla-studio/releases) · [Verify a download](docs/RELEASING.md#verify-a-preview)

**Take the third violin** · Open [Web Studio](https://bunla-studio.app/studio.html?lang=en) and choose **Learn → Three Violins**. Listen to the first two entrances, then join at bar seven. Keep your favorite answer and export **Last take · v3**. Use **Project → Insert part from JSON** in Studio to try it over a different backing.

**On Mac** · Keep the click in your headphones and record just the guitar. In [Bunla Audio](docs/Bunla-Audio.md), press **⌘1** to wire the input, **⌘2** to set the backing track and **⌘3** to [see both paths](website/public/assets/audio-overview.png). In Studio, start with [Record → Audio → Audio routing](docs/Studio-Guide.md#patch-an-app-and-an-interface-on-mac).

**Installing on Mac** · Choose a notarized Apple silicon download. The Installer places the app in Applications. A ZIP is also available. Coming from a locally signed build? Save your projects, quit Studio, unzip the signed download and drag Bunla to Applications. Keep the old copy until you have opened a project. [Verify the release](docs/RELEASING.md#mac-bundle-integrity)

**Mac updates** · In Studio and [Bunla Audio](docs/Bunla-Audio.md), choose **Check for Updates**. You can follow Beta builds in one app and keep the other on stable releases. Install the first upgrade from Audio 3.2.3-dev.1 manually.

Studio requires macOS 14 or later. Local and CI builds use **Sign to Run Locally**. The iOS archive runs in the arm64 Simulator.

```sh
git clone https://github.com/budlion/bunla-studio.git
cd bunla-studio
open Bunla.xcodeproj
```

Choose **Bunla** for Mac or **BunlaMobile** for iOS, then press **⌘R**. For an iPhone or iPad, select a signing team in Xcode and a device running iOS 17 or later. [Local build instructions](docs/Studio-Guide.md#build-on-a-local-mac)

**Guides** &nbsp; [English](docs/Studio-Guide.md) · [Simplified Chinese](docs/Getting-Started.zh-CN.md) · [English PDF](docs/pdf/Bunla-Studio-Guide-en.pdf) · [Simplified Chinese PDF](docs/pdf/Bunla-Studio-Guide-zh-CN.pdf) · [Features and limits](docs/Feature-Delivery.md) · [Test report](docs/Validation-Studio-3.2.md)

**Project** &nbsp; [Architecture](docs/Architecture-3.2.md) · [Contributing](CONTRIBUTING.md) · [Roadmap](https://github.com/budlion/bunla-studio/issues/1) · [Apache 2.0](LICENSE) · [Credits](NOTICE) · [Third-party licenses](THIRD_PARTY_NOTICES.md)
