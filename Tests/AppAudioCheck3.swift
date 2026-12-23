#if os(macOS)
  import AVFoundation
  import ScreenCaptureKit

  /// Generated PCM only. Never enumerate apps, request permission or start a stream.
  struct AppAudioCheck3 {
    private static let origin = CMTime(value: 9_876_543_210, timescale: 1_000_000_000)

    private static func packet(
      interleaved: Bool, rate: Double = 48_000, channels: AVAudioChannelCount = 2,
      encoding: AVAudioCommonFormat = .pcmFormatFloat32, time: CMTime = origin
    ) throws -> CMSampleBuffer {
      let format = AVAudioFormat(commonFormat: encoding, sampleRate: rate, channels: channels,
        interleaved: interleaved)!
      let audio = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 4)!
      audio.frameLength = 4
      if let planes = audio.floatChannelData {
        let values: [[Float]] = [[0.25, -0.375, .nan, 0.5], [-0.25, .infinity, 0.125, -0.75]]
        for channel in 0..<Int(channels) {
          for i in 0..<4 {
            planes[interleaved ? 0 : channel][i * audio.stride + (interleaved ? channel : 0)] =
              values[channel][i]
          }
        }
      }
      let timing = CMSampleTimingInfo(duration: CMTime(value: 1, timescale: Int32(rate)),
        presentationTimeStamp: time, decodeTimeStamp: .invalid)
      let sample = try CMSampleBuffer(dataBuffer: nil, formatDescription: format.formatDescription,
        numSamples: 4, sampleTimings: [timing], sampleSizes: [])
      try sample.setDataBuffer(fromAudioBufferList: audio.audioBufferList)
      return sample
    }

    static func run(_ check: (Bool, String) throws -> Void) throws {
      let declined = NSError(domain: SCStreamErrorDomain, code: -3801)
      let service = NSError(domain: SCStreamErrorDomain, code: -3811)
      let refusal = AppAudioCapture3.discoveryFailure(declined, app: true)
      let retry = AppAudioCapture3.discoveryFailure(service, app: true)
      try check(refusal.contains("-3801") && retry.contains("-3811") &&
        retry != AppAudioCapture3.discoveryFailure(service, app: false) &&
        refusal != AppAudioCapture3.discoveryFailure(NSError(domain: "test", code: -3801), app: true),
        "Only explicit ScreenCaptureKit denial reports denied access, preserving the native code")
      if #available(macOS 14.2, *) {
        let tap = try AppPlayback3.tapDescription([22, 71], recording: true)
        try check(tap.isPrivate && tap.processes == [22, 71] && !tap.isExclusive &&
          tap.isMixdown && !tap.isMono && tap.muteBehavior == .unmuted,
          "Recording uses only the selected clients and leaves the original output audible")
      }
      for packed in [false, true] {
        let sample = try packet(interleaved: packed)
        let result = AppAudioCapture3.decode(sample)
        try sample.withAudioBufferList { list, _ in
          guard let stereo = TapStereo3(UnsafePointer(list.unsafeMutablePointer)), stereo.frames == 4,
            let buffer = AVAudioPCMBuffer(pcmFormat: AVAudioFormat(standardFormatWithSampleRate: 48000,
              channels: 2)!, frameCapacity: 4) else { throw Failure.invalid }
          stereo.copy(offset: 1, count: 3, into: buffer.floatChannelData!)
          let left = Array(UnsafeBufferPointer(start: buffer.floatChannelData![0], count: 3))
          let right = Array(UnsafeBufferPointer(start: buffer.floatChannelData![1], count: 3))
          try check(left == [-0.375, 0, 0.5] && right == [0, 0.125, -0.75],
            "Tap preserves stereo offsets and rejects non-finite floats")
          list[0].mDataByteSize -= 1
          try check(TapStereo3(UnsafePointer(list.unsafeMutablePointer)) == nil,
            "Truncated application tap buffers are refused")
        }
        let layout = packed ? "interleaved" : "planar"
        try check(result?.0 == AVAudioTime.hostTime(forSeconds: origin.seconds),
          "App audio preserves host presentation time for \(layout) PCM")
        try check(result?.1 == [0.25, -0.375, 0, 0.5] && result?.2 == [-0.25, 0, 0.125, -0.75],
          "App audio preserves \(layout) stereo order and silences non-finite samples")
      }
      let wrongRate = try packet(interleaved: false, rate: 44_100)
      let mono = try packet(interleaved: false, channels: 1)
      let integer = try packet(interleaved: true, encoding: .pcmFormatInt16)
      let negativeTime = try packet(interleaved: false, time: CMTime(value: -1, timescale: 1))
      try check(AppAudioCapture3.decode(wrongRate) == nil && AppAudioCapture3.decode(mono) == nil
        && AppAudioCapture3.decode(integer) == nil && AppAudioCapture3.decode(negativeTime) == nil,
        "App audio rejects mismatched rate, mono, integer PCM and invalid host time")
      try check(!AppAudioCapture3.eligible("test.source", getpid())
        && !AppAudioCapture3.eligible("", 1) && !AppAudioCapture3.eligible("test.source", 0),
        "App audio excludes its own process and invalid application identities")
    }
  }
#endif
