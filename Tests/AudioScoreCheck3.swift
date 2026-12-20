import Foundation

@MainActor enum AudioScoreCheck3 {
  static func run(_ check: (Bool, String) throws -> Void) throws {
    let desk = Desk3(vault: nil)
    var score = Opus()
    score.bars[0] = Bar3(bpm: 90, endBPM: 145)
    score.bars[1] = Bar3(n: 7, d: 8, bpm: 145, endBPM: 106)
    let right: [Float] = (0..<88200).map { i in
      let t = Double(i) / 44100
      return t >= 0.4 && t < 1.2 ? Float(0.18 * sin(440 * Double.pi * t)) : 0
    }
    let wav = try Bounce3(left: right.map { _ in 0 }, right: right, lufs: -15, peakDB: -2)
      .wav(rate: 48000, bits: 16)
    let clip = Clip3(name: "Right channel", audio: wav, start: 3.2, offset: 0.15, duration: 1.6)
    score.parts[0] = Part3(name: "Input", instrument: 4, clips: [clip])
    desk.install(score)
    let before = desk.undo.count
    let selection = try AudioSelection3(desk, clip: clip, left: 0.15, right: 1.35)
    let events = try selection.detect()
    try check(events.map(\.pitch) == [57] && abs(events[0].start - 0.1) < 0.035,
      "a 48 kHz stereo take with a silent left input retains the offset A3")
    let repeated = try selection.detect()
    var review = MelodyReview3(events)
    review.adjust(1, instrument: 1)
    let edited = review.events[0]
    try check(repeated == events && edited.pitch == 58 && edited.velocity == events[0].velocity
      && edited.start == events[0].start && edited.duration == events[0].duration
      && edited.confidence == events[0].confidence && desk.score == score && desk.undo.count == before,
      "repeatable analysis and local pitch correction preserve timing, dynamics, score and history")
    review.reset()
    try check(review.events == events && !review.corrected, "reset restores the detected pitch")
    let audition = try selection.preview(review, instrument: 1)
    try check(audition.starts(with: Data("RIFF".utf8)) && desk.undo.count == before,
      "guitar preview renders without changing history")
    try selection.insert(events, instrument: 1, into: desk)
    let result = desk.score
    let note = desk.part.notes[0]
    let base = result.clock.seconds(3.2) + 0.15
    try check(desk.undo.count == before + 1 && result.parts[0].clips == [clip]
      && abs(result.clock.seconds(note.start) - base - events[0].start) < 1e-6
      && abs(result.clock.seconds(note.start + note.duration) - base - events[0].end) < 1e-6,
      "one insertion preserves source bytes, rest and release across a tempo ramp")
    let reopened = try Opus.read(JSONEncoder().encode(result))
    let midi = try Exchange3.midi(reopened)
    let xml = try Exchange3.xml(reopened)
    try check(reopened == result && midi.starts(with: Data("MThd".utf8))
      && String(decoding: xml, as: UTF8.self).contains("<step>A</step>"),
      "transcribed notes survive project reopen, MIDI and MusicXML")
    desk.history(false)
    try check(desk.score == score && (try? selection.insert(events, instrument: 1, into: desk)) == nil,
      "undo restores the audio track and rejects a stale transcription")
    desk.history(true)
    try check(desk.score == result, "redo restores the accepted notes without recapturing")
    desk.history(false)
    let silent = try AudioSelection3(desk, clip: clip, left: 1.22, right: 1.55)
    try check((try? silent.detect()) == nil && desk.score == score, "silent input leaves the score intact")
    let cut = try AudioSelection3(desk, clip: clip, left: 0.1, right: 1.5)
    try check((try? cut.insert(events, instrument: 8, into: desk)) == nil && desk.canRedo,
      "out-of-range timbre refuses insertion without consuming redo")
    review.adjust(1, instrument: 1)
    review.adjust(1, instrument: 1)
    desk.progress = 0.5
    try check((try? cut.insert(review.events, instrument: 1, into: desk)) == nil && desk.canRedo,
      "a busy desk rejects corrections without overwriting redo")
    desk.progress = nil
    let fresh = try AudioSelection3(desk, clip: clip, left: 0.15, right: 1.35)
    try fresh.insert(review.events, instrument: 1, into: desk)
    let corrected = try Opus.read(JSONEncoder().encode(desk.score))
    let correctedXML = try Exchange3.xml(corrected)
    try check(corrected.parts[0].clips == [clip] && corrected.parts[1].notes.first?.pitch == 59
      && String(decoding: correctedXML, as: UTF8.self).contains("<step>B</step>"),
      "the reviewed B3 reaches the saved score and MusicXML with original audio intact")
    desk.history(false)
    try check(desk.score == score, "one undo removes the entire corrected take")
    desk.history(true)
    try check(desk.score == corrected, "redo restores corrections without rerunning detection")

    var long = Bounce3.wavHeader(frames: 33 * 48000, rate: 48000, bits: 16)
    long.append(Data(count: 31 * 48000 * 4))
    long.append(wav.dropFirst(44))
    let late = Clip3(name: "Late entry", audio: long, start: 0, offset: 0.15, duration: 32.8)
    score.bars = Array(repeating: Bar3(), count: 24)
    score.parts[0].clips = [late]
    desk.install(score)
    let tail = try AudioSelection3(desk, clip: late, left: 0.15, right: 32.65)
    let phrase = try tail.detect()
    try check(phrase.count == 1 && abs(phrase[0].start - 31.1) < 0.035, "late entrance after 31 s")
    let first = AudioTranscription3.Event(start: 0, duration: 0.2, pitch: 40, velocity: 90, confidence: 0.8)
    var both = MelodyReview3([first] + phrase)
    both.adjust(-1, instrument: 1)
    both.select(-1)
    try check(both.current == first && both.window(length: tail.length) == 0..<30,
      "guitar range and first-note navigation boundaries hold")
    both.pick(at: 31.12)
    both.adjust(1, instrument: 1)
    both.select(2)
    let window = both.window(length: tail.length)
    let rendered = try tail.preview(both, instrument: 1)
    let heard = try decode(rendered, hz: 12000)
    try check(both.index == 1 && both.events.first == first && both.current?.pitch == 58
      && abs(tail.fileStart + window.lowerBound - 31.05) < 0.035 && window.upperBound == tail.length
      && heard.prefix(2400).allSatisfy { abs($0) < 0.001 } && heard.contains { abs($0) > 0.001 },
      "both previews use the late note and its 350 ms lead-in, bounded by the selection")
  }
}
