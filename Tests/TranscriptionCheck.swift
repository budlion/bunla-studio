import Foundation

/// Deterministic mono fixtures. Runs with the same decode path as recording import.
enum TranscriptionCheck3 {
  static func run(_ check: (Bool, String) throws -> Void) throws {
    let hz = 12000.0
    func tone(_ pitch: Int, _ seconds: Double, level: Double = 0.3, vibrato: Double = 0,
      harmonic: Double = 0, decay: Double = 0, rate: Double = 12000) -> [Float]
    {
      var phase = 0.0
      return (0..<Int(rate * seconds)).map { i in
        let t = Double(i) / rate
        let midi = Double(pitch) + vibrato * sin(2 * .pi * 5.2 * t)
        phase += 2 * .pi * 440 * pow(2, (midi - 69) / 12) / rate
        return Float((level * sin(phase) + harmonic * sin(phase * 2)) * exp(-decay * t))
      }
    }
    let rest = [Float](repeating: 0, count: 1200)
    let notes = rest + tone(40, 0.23, level: 0.04) + rest + tone(57, 0.31) + rest
    let result = AudioTranscription3.analyze(notes, sampleRate: hz)
    try check(result.map(\.pitch) == [40, 57], "guitar low E and A detected in order")
    if result.count == 2 {
      try check(abs(result[0].start - 0.10) < 0.025 && abs(result[0].duration - 0.23) < 0.035
        && abs(result[1].start - 0.43) < 0.025 && abs(result[1].end - 0.74) < 0.035,
        "seconds preserve leading silence, off-grid timing and the rest")
      try check(result[0].velocity < result[1].velocity && result.allSatisfy {
        (1...127).contains($0.velocity) && (0.8...1).contains($0.confidence)
      }, "dynamic levels and bounded periodicity confidence")
    }
    let pluck = tone(45, 0.22, harmonic: 0.13, decay: 10)
    let repeated = AudioTranscription3.analyze(pluck + pluck + rest + pluck, sampleRate: hz)
    try check(repeated.map(\.pitch) == [45, 45, 45] && abs(repeated[1].start - 0.22) < 0.03,
      "same-string re-attacks with and without silence")
    let held = tone(64, 1.2, level: 0.08, vibrato: 0.55, harmonic: 0.30)
    let bowed = AudioTranscription3.analyze(held, sampleRate: hz)
    try check(bowed.map(\.pitch) == [64] && bowed[0].duration > 1.1,
      "vibrato and a louder second harmonic stay on one fundamental")
    var seed: UInt32 = 94
    let noise = held.map { _ -> Float in
      seed = seed &* 1664525 &+ 1013904223
      return (Float(seed) / Float(UInt32.max) - 0.5) * 0.12 + 0.023
    }
    var noisy = tone(52, 1.2)
    for i in noisy.indices { noisy[i] += noise[i] }
    try check(AudioTranscription3.analyze(noisy, sampleRate: hz).map(\.pitch) == [52]
      && AudioTranscription3.analyze(noise, sampleRate: hz).isEmpty
      && AudioTranscription3.analyze(rest, sampleRate: hz).isEmpty
      && AudioTranscription3.analyze(tone(60, 0.4, level: 0.0001), sampleRate: hz).isEmpty,
      "mic noise and DC are tolerated without turning silence into notes")
    for rate in [12000.0, 44100.0, 48000.0, 96000.0] {
      let line = [28, 40, 52, 64, 88, 99]
      let pcm = line.flatMap { tone($0, 0.2, rate: rate) + [Float](repeating: 0, count: Int(rate * 0.08)) }
      try check(AudioTranscription3.analyze(pcm, sampleRate: rate).map(\.pitch) == line,
        "bass, guitar and treble pitches at \(Int(rate)) Hz")
    }
    try check(AudioTranscription3.analyze(notes, sampleRate: hz, range: 41...60).map(\.pitch) == [57]
      && AudioTranscription3.analyze(notes, sampleRate: hz, maxNotes: 1).isEmpty
      && AudioTranscription3.analyze(notes, sampleRate: .nan).isEmpty
      && AudioTranscription3.analyze(notes + [.infinity], sampleRate: hz).isEmpty
      && AudioTranscription3.analyze([], sampleRate: hz).isEmpty,
      "pitch range, full-result note cap and invalid samples")
    // Test scripts stage the original recording WAVs in their working directory.
    for (file, pitch) in [("Zheng45.wav", 45), ("Zheng55.wav", 55), ("Erhu62.wav", 62)] {
      let name = FileManager.default.fileExists(atPath: file) ? file : "Art/" + file
      let pcm = try decode(Data(contentsOf: URL(fileURLWithPath: name)), hz: hz)
      let events = AudioTranscription3.analyze(pcm, sampleRate: hz)
      try check(events.map(\.pitch) == [pitch] && events[0].confidence > 0.8,
        "recorded instrument \(file) retains its fundamental through the tail")
    }
  }
}
