# The missing beat

Bandroom Studio · Teaching and arranging software · 20 December 2026

## 01　What should we build first?

Play C, E, a rest and G. Now put a D in the gap. A beginner can hear the difference long before they can explain a passing tone. An experienced player might want to try a chromatic note there. Both should be able to hear their choice, change it and keep writing.

**Build three small tools that help people decide what to try next.** Each one answers a question at the moment it comes up. Keep the score editable, leave guidance optional outside a lesson and avoid recording personal practice data.

| Question | First change | Observable result |
| --- | --- | --- |
| Did I put the note in the right place? | Give specific feedback in lesson 3. | A C or D within beat three can complete the task. A note placed on beat two prompts a correction. |
| Which notes could I try? | Add a key or pentatonic guide in the piano roll. | Learners can locate the tonic. Musicians can still enter accidentals without switching modes. |
| Where did I hesitate? | Offer timing hints for the equal-note piano exercise. | A long gap followed by a steady one produces two different responses. |

### Scope and evidence

Three reviewers looked at teaching, professional production and engineering. The comparisons use vendor manuals and [Bandroom source at b7c5a5b](https://github.com/budlion/bandroom-studio/tree/b7c5a5b). The original decision was recorded before implementation. This English edition includes the acceptance criteria from cross-review.

Product editions matter. We did not buy every subscription, benchmark competing audio engines or measure learning outcomes with children. The estimates describe proposed engineering work. The validation record distinguishes tests that actually ran from planned learner studies.

## 02　How teaching tools invite another attempt

| Product and evidence | What a learner does | A useful Bandroom adaptation |
| --- | --- | --- |
| [Ableton Learning Music](https://learningmusic.ableton.com/) · [Keys and scales](https://learningmusic.ableton.com/notes-and-scales/keys-and-scales.html) | Mixes short drum, bass, chord and melody ideas. A separate activity makes the tonic visible. | Let the learner change one part at a time. Compare an untouched example with their own response. |
| [Hookpad](https://www.hooktheory.com/support/hookpad) | Tries suggested next chords in the context of a progression and exports MIDI or notation. | Offer two audible alternatives. Explain which notes stay the same and which way the bass moves. |
| [MakeMusic Practice](https://www.makemusic.com/practice/) · [Assessment](https://help.makemusic.com/hc/en-us/articles/360026370553-Grading) | Reviews individual pitch and rhythm errors and can practise rhythm by clapping. | Locate one difficult interval between notes. Without a backing pulse, describe spacing and avoid claiming absolute beat accuracy. |
| [Flat for Education](https://help.flat.io/en/education/assignment-types/) | Starts from a blank score or a template. Teachers can choose which tools appear in an assignment. | Keep the lesson small. Later, let the learner continue from a copy in the full arrangement. |
| [Soundtrap for Education](https://www.soundtrap.com/edu/) · [Assignments](https://support.soundtrap.com/hc/en-us/articles/115000180033-How-to-create-and-send-assignments-in-Soundtrap) | Receives an assigned project and creates music with others in a shared studio. | Start with a local lesson copy, a reference performance and a student export. Classroom identities and real-time sync need a separate design. |

### Different starting points

A child can listen to two endings and pick the one that feels finished. An adult may bring a song, check the notes available in a new key and dismiss the guide. Both use the same notes, tempo and playback engine. A learner's grade has no place in the arrangement.

## 03　How professional tools preserve choices

| Product and evidence | Production workflow | Gap and practical next step |
| --- | --- | --- |
| [Ableton Live 12](https://www.ableton.com/en/live-manual/12/editing-midi/) | Display notes in the scale and optionally fold the note lanes. | Bandroom stores key changes. Start with a visual guide and preserve the full chromatic grid and its drag coordinates. |
| [Cubase Pro 15](https://www.steinberg.help/r/cubase-pro/15.0/en/cubase_nuendo/topics/chord_pads/chord_pads_c.html) | Audition, play and record harmony with chord pads. | Notes and section labels already exist. Chord playback needs a separate representation for root, quality, inversion, bass and duration. |
| [Logic Pro for iPad](https://support.apple.com/guide/logicpro-ipad/intro-to-session-players-lpip87ac9913/ipados) | Shape accompaniment with Session Players and project chords. | Reuse Bandroom's preview and acceptance flow. Start with a four-bar bass or string part, retaining the original track. |
| [Logic Pro for Mac](https://support.apple.com/guide/logicpro/preview-take-recordings-lgcp317d76de/mac) · [Live comping](https://www.ableton.com/en/live-manual/12/comping/) | Audition repeated takes and choose passages from different performances. | Keep two takes over one selection. Validate alignment before adding take lanes, phrase assembly and crossfades. |
| [MuseScore Studio 4](https://handbook.musescore.org/en_gb/basics/parts) | Generate instrumental parts from a full score and adjust their layout. | Test MusicXML handoff with key changes and transposing instruments before building a full engraving system. |

### A production exercise

Give the bass line of a four-bar canon to a cello. Let a guitar and a guzheng answer it. Listen to the bass alone, then the ensemble, then the original and the revision. Deliver an editable MIDI file and a listening mix. The musical decisions remain with the player.

## 04　Where Bandroom stands

| Area | At the review baseline | Missing step | Code or evidence |
| --- | --- | --- | --- |
| Lessons | 16 exercises, a four-bar scratch score, A/B listening and local completion | Align the prompt with the actual assessment. Identify the next edit. | LessonAttempt3, LessonExercise3 |
| Ear practice | Three to five notes, slow playback, hints, alternate endings and MIDI export | Pitch order is assessed. Consecutive note spacing is missing. | Practice3, Studio, Devices3 |
| Melody | Barline keys, notes, duration edits and transposition | Resolve keys across page boundaries. Separate a temporary guide from a saved key. | Opus, NoteEdit3, Exchange3 |
| Harmony | Editable notes and arrangement proposals with undo | Section labels cannot reliably drive chord playback or analysis. | Opus, IdeaDesk3 |
| Recording | Four-bar note capture, separate audio takes and waveform edits | Align count-in, audio and MIDI. Retain alternatives and test hardware disconnects. | PhraseRecording3, [Device issue](https://github.com/budlion/bandroom-studio/issues/6) |
| Mixing | Pedal graph, mixer, ambience, mastering and export | Verify stem alignment, take choices and round trips with other tools. | Blueprint, Mixer3, Master3 |
| Automation | CLI, agent skill, JavaScript and Strudel editing | Expose practice to agents. Document non-reversible script conversions. | [Interchange](https://github.com/budlion/bandroom-studio/issues/9), capability map |

The guzheng on Stage already has a limited string set. The missing reference is for the chromatic Studio editor.

**Ownership.** A key signature belongs to the score. A scale guide belongs to the view. Timing belongs to one practice session. Looking and listening must not create document history. Accepting a musical proposal goes through a reversible edit.

## 05　Where the reviewers disagreed

### Does beat three have a single right answer?

The teaching reviewer wanted to preserve progress. Engineering found that the old test accepted an additional note anywhere in bar one, even on top of another attack. The producer asked whether a subdivision within the beat should count.

**Decision**  Keep all lesson IDs and previous completions. Accept a new piano onset from beat position 2 up to, but excluding, 3. Any pitch is valid. Preserve original notes. Allow a correction after an attempt in another bar. Undo refreshes the prompt for the current score.

### Does scale guidance discourage experimentation?

The producer proposed highlighting notes first. The teacher pointed out that the four-bar example has chord labels but no explicit key. Engineering flagged key changes within a page and selections that remain active after paging.

**Decision**  Start with the guide off. Follow the most recent explicit key or let the player choose a tonic. Keep every semitone available. Use the selected note's onset for its inspector, even offscreen. D major pentatonic is one useful palette for guzheng, among many possible Chinese musical traditions.

### Can we tell whether a player is rushing?

The engineer recommended retaining MIDI timestamps. The teacher worried about adding time pressure while children search for keys. The producer challenged any universal score for swing, syncopation or free time.

**Decision**  Offer optional interval feedback in one exercise with evenly spaced quarter notes. Compare successive correct onsets. Reset after an interruption. Leave free playing ungraded. A change in spacing says nothing about absolute latency or the player's position against an unheard metronome.

## 06　Implementation and acceptance

| Feature branch | Scope | Required cases |
| --- | --- | --- |
| fix/lesson-beat-feedback | Lesson 3, classification, prompts and progress | Wrong bar, existing attack, altered source note, 2.5 versus 3.0 beats, correction and undo. Keep the user's actual score untouched. |
| feat/scale-guide | Optional key and pentatonic references | Flats, sharps, no key, modulations, paging with a selected note, drum and audio exclusion, chromatic input and unchanged history. |
| feat/practice-intervals | Practice settings, input timestamps and hints | 60 and 80 BPM, recovery after a slow note, wrong notes, demo exclusion, input switches, duplicate MIDI packets, pedal retriggers and retries. |

### A result a musician can check

At 80 BPM a quarter note takes 750 ms. Play at 0, 920 and 1,670 ms. The first note provides the reference. The next gap lasts 920 ms, 170 ms longer than a beat. The final gap is exactly 750 ms. Measuring every note against the first would wrongly penalize the third note for the previous hesitation.

### Verification sequence

1. Reproduce the old behavior. Test boundaries with the project model and verify undo. Use both UI languages. Never rely on red and green alone.
2. Check narrow, wide and rotated windows, larger text, reduced motion, focus, cancellation and save recovery. Keep simulator checks separate from physical MIDI, Bluetooth and touch testing.
3. Before integration run the full merge checks. For a learner study, ask first-time users to fill a beat and explain the difference. Record time, requests for help and whether they can repeat the task unaided. No such study has run yet.

## 07　What to build after the first three changes

| Priority | Work and rough effort | Smallest useful result and decision point |
| --- | --- | --- |
| First | Beat feedback, scales and spacing · 1 to 4 days each | No score migration. Stop if guidance interferes with playing, undo or the saved project. |
| Next | Audition the ensemble · 3 to 5 days | Switch among bass, harmony and full ensemble in four bars. Keep the user's solo states intact. |
| Next | Try a chord progression · 5 to 10 days | Enter four chords and compare two bass lines. Write ordinary notes on acceptance. Define harmony and conflict rules first. |
| Next | Practice skill and scripting · 3 to 5 days | Read goals and progress. Distinguish answering from editing. Document permissions, stale project handling and rejected calls. |
| Validate | Multiple takes and stem exchange · 2 to 4 weeks | Keep two takes, audition each and insert one. Test timing and disconnects on an audio interface before extending the workflow. |
| Explore | In-song lessons, notation and sampled instruments | Test one isolated bar, one part round trip and one instrument with several velocity layers. Decide after player feedback. |

These planning estimates assume one engineer familiar with the code and include automated tests. Hardware scheduling, licensing and user research are separate.

### Deferred work

Classroom accounts and real-time collaboration require a privacy and conflict-resolution design. Time stretching, complete engraving and arbitrary script interchange need independent feasibility work. Start AI assistance with one audible, reversible edit and a short explanation. Let the musician decline it.

## 08　Three listening tests

| Style | Try this | Listen for |
| --- | --- | --- |
| Classical | Fill beat three with C4, then with D4. Return to the original and replay the changes. | How the rest makes room for the next note and how each pitch leads toward G. |
| Chinese instruments | Write two bars for guzheng with D major pentatonic. Replace the last note with a rest on the second pass. | Whether the answer in the other part becomes clearer. |
| Rock | Add E-flat, shown as D-sharp in the editor, to an A minor pentatonic guitar line. Compare clean tone and mild drive. | Tension from a note outside the reference and how the pedal changes the attack. |

### Source and decision index

Pages 2 and 3 link to the vendor documentation. These references pin the Bandroom evidence to the review baseline.

- [Lesson model](https://github.com/budlion/bandroom-studio/blob/b7c5a5b/Sources/LessonAttempt3.swift) · [Regression cases](https://github.com/budlion/bandroom-studio/blob/b7c5a5b/Tests/LearningCheck.swift)
- [Ear training](https://github.com/budlion/bandroom-studio/blob/b7c5a5b/Sources/Practice3.swift) · [Performance events](https://github.com/budlion/bandroom-studio/blob/b7c5a5b/Sources/Studio.swift) · [MIDI](https://github.com/budlion/bandroom-studio/blob/b7c5a5b/Sources/Devices3.swift)
- [Key signatures](https://github.com/budlion/bandroom-studio/blob/b7c5a5b/Sources/Opus.swift) · [Piano roll](https://github.com/budlion/bandroom-studio/blob/b7c5a5b/Sources/NoteEdit3.swift)
- [Learning roadmap](https://github.com/budlion/bandroom-studio/issues/1) · [Arrangement assistance](https://github.com/budlion/bandroom-studio/issues/7) · [Architecture](https://github.com/budlion/bandroom-studio/issues/12) · [Review decisions](https://github.com/budlion/bandroom-studio/issues/13)

**The learner test**  With the hints off, can the player change a note, describe the difference and finish the phrase independently?
