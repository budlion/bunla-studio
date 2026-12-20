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
    let audition = try selection.preview(events, instrument: 1)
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
  }
}
