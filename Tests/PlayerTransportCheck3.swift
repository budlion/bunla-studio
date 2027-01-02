#if os(macOS)
import AppKit
import os

/// Exercise real descriptor construction and reply decoding without talking to Launch Services,
/// asking for Automation access, sending an event, or requiring any installed players.
@MainActor enum PlayerTransportCheck3 {
  private static let music = "com.apple.Music", spotify = "com.spotify.client"
  private struct State {
    var players: [String: PlayerTarget3]
    var prompts = [pid_t]()
    var sent = [String]()
    var permitted = false
    var playing = true
    var error: Int32 = 0
    var restartOnConsent = false
    var invalidEvent = false
    var delayNextRead = false
  }

  static func run(_ check: (Bool, String) throws -> Void) throws {
    let first = PlayerTarget3(id: music, pid: 101, launch: Date(timeIntervalSince1970: 1))
    let restarted = PlayerTarget3(id: music, pid: 101, launch: Date(timeIntervalSince1970: 2))
    let second = PlayerTarget3(id: spotify, pid: 202, launch: nil)
    let state = OSAllocatedUnfairLock(initialState: State(players: [music: first]))
    let resume = DispatchSemaphore(value: 0)
    let events = PlayerEvents3(lookup: { id in state.withLock { $0.players[id] } },
      authorize: { target, _, _ in
        state.withLock { s in
          s.invalidEvent = s.invalidEvent || Thread.isMainThread
          s.prompts.append(target.pid)
          if s.restartOnConsent {
            s.players[first.id] = restarted
            s.restartOnConsent = false
          }
          return s.permitted ? 0 : OSStatus(errAEEventNotPermitted)
        }
      }, send: { event, options, timeout in
        let target = event.attributeDescriptor(forKeyword: AEKeyword(keyAddressAttr))
        let pid = target?.data.withUnsafeBytes { bytes -> pid_t in
          guard bytes.count == MemoryLayout<pid_t>.size else { return -1 }
          return bytes.loadUnaligned(as: pid_t.self)
        } ?? -1
        let parameter = event.paramDescriptor(forKeyword: AEKeyword(keyDirectObject))
        let read = event.eventClass == AEEventClass(kAECoreSuite)
        let validQuery = event.eventID == AEEventID(kAEGetData)
          && parameter?.descriptorType == DescType(typeObjectSpecifier)
          && parameter?.paramDescriptor(forKeyword: AEKeyword(keyAEKeyData))?.typeCodeValue == 0x70506C53 // pPlS
        let invalid = Thread.isMainThread || target?.descriptorType != DescType(typeKernelProcessID)
          || options.rawValue & UInt(kAEDoNotPromptForUserConsent) == 0 || timeout > 2 || timeout <= 0
          || (read ? !validQuery : parameter != nil)
        let entry = String(format: "%d-%08x-%08x", pid, event.eventClass, event.eventID)
        let (error, playing, delayed) = state.withLock { s in
          s.invalidEvent = s.invalidEvent || invalid
          s.sent.append(entry)
          let delay = read && s.delayNextRead
          if delay { s.delayNextRead = false }
          return (s.error, s.playing, delay)
        }
        if delayed { _ = resume.wait(timeout: .now() + 1) }
        let reply = NSAppleEventDescriptor(eventClass: AEEventClass(kCoreEventClass),
          eventID: AEEventID(kAEAnswer), targetDescriptor: nil, returnID: -1, transactionID: 0)
        if error != 0 {
          reply.setParam(.init(int32: error), forKeyword: AEKeyword(keyErrorNumber))
        } else if read {
          reply.setParam(.init(enumCode: playing ? 0x6B505350 : 0x6B505370), forKeyword: AEKeyword(keyDirectObject))
        }
        return reply
      })
    let desk = PlayerTransport3(events: events, interval: .milliseconds(30))
    func wait(_ done: () -> Bool) -> Bool {
      let deadline = Date().addingTimeInterval(2)
      while !done() && Date() < deadline { RunLoop.current.run(until: Date().addingTimeInterval(0.005)) }
      return done()
    }
    func pause() { RunLoop.current.run(until: Date().addingTimeInterval(0.1)) }
    desk.observe(music)
    desk.observe(music)
    desk.perform(.toggle, for: "com.spotify.client.helper")
    desk.perform(.next, for: spotify)
    pause()
    try check(desk.available == [music] && !PlayerTransport3.supported("com.apple.music")
      && desk.status(spotify).message != nil && state.withLock { $0.prompts.isEmpty && $0.sent.isEmpty },
      "Opening controls, missing players and helper IDs never prompt, launch or query")
    desk.perform(.toggle, for: music)
    desk.perform(.next, for: music)
    try check(desk.status(music).busy && wait { !desk.status(music).busy }, "An explicit action is asynchronous")
    pause()
    try check(desk.status(music).message != nil && state.withLock { $0.prompts == [101] && $0.sent.isEmpty },
      "Refusal stops all reads and duplicate clicks")
    state.withLock { $0.permitted = true }
    desk.perform(.toggle, for: music)
    try check(wait { desk.status(music).playing == true } && state.withLock {
      $0.sent.prefix(2) == ["101-686f6f6b-506c5073", "101-636f7265-67657464"]
    }, "Music sends hook/PlPs then asks only for player state")
    desk.unobserve(music)
    state.withLock { $0.playing = false }
    try check(wait { desk.status(music).playing == false }, "A second visible control keeps state fresh")
    desk.unobserve(music)
    let count = state.withLock { $0.sent.count }
    pause()
    try check(state.withLock { $0.sent.count == count && $0.prompts.count == 2 },
      "Polling never prompts and stops with the last visible control")
    state.withLock { $0.restartOnConsent = true }
    desk.perform(.previous, for: music)
    try check(wait { !desk.status(music).busy }, "Replaced target releases its pending action")
    desk.observe(music)
    pause()
    try check(desk.status(music).playing == nil && state.withLock { $0.sent.count == count },
      "A relaunched app reusing the same PID inherits no command, state or consent")
    state.withLock { $0.players = [second.id: second] }
    desk.refresh()
    desk.observe(spotify)
    desk.perform(.next, for: spotify)
    try check(desk.available == [spotify] && wait { desk.status(spotify).playing == false }
      && state.withLock { $0.sent.contains("202-73706679-4e657874") },
      "Spotify uses spfy/Next on its own PID")
    state.withLock { $0.error = Int32(errAEEventNotPermitted) }
    try check(wait { desk.status(spotify).message != nil }, "Revoked permission is surfaced")
    let stopped = state.withLock { $0.sent.count }
    pause()
    try check(state.withLock { $0.sent.count == stopped }, "Revoked permission stops polling until another action")
    state.withLock { $0.error = Int32(errAETimeout) }
    desk.perform(.previous, for: spotify)
    try check(wait { !desk.status(spotify).busy } && desk.status(spotify).message != nil
      && state.withLock { !$0.invalidEvent && $0.sent.last == "202-73706679-50726576" },
      "Previous, PID descriptors, noninteractive bounded sends and player timeout handling")
    state.withLock { s in
      s.error = 0
      s.delayNextRead = true
    }
    desk.perform(.toggle, for: spotify)
    try check(wait { state.withLock { !$0.delayNextRead } }, "A successful retry restarts status checks")
    state.withLock { $0.playing = true }
    desk.perform(.toggle, for: spotify)
    try check(wait { desk.status(spotify).playing == true }, "A slow background read never disables controls")
    desk.unobserve(spotify)
    resume.signal()
    pause()
    try check(desk.status(spotify).playing == true, "A stale read cannot supersede a newer command")
    state.withLock { $0.players = [second.id: first] }
    desk.refresh()
    try check(desk.available.isEmpty, "Mismatched process identity removes controls")
    let disabled = PlayerTransport3(events: nil, interval: .seconds(1))
    disabled.perform(.toggle, for: spotify)
    try check(disabled.available.isEmpty && disabled.status(spotify).playing == nil,
      "A disabled backend never impersonates a live player")
    let sample = PlayerTransport3(preview: true)
    let playing = sample.status(spotify).playing
    sample.perform(.toggle, for: spotify)
    try check(sample.available == [music, spotify] && sample.status(spotify).playing != playing,
      "Preview uses local state only")
  }
}
#endif
