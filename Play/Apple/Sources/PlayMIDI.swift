import CoreMIDI
import Foundation

protocol MIDIService {
  func update(enabled: Bool, selected: String, generation: UInt64, requestList: Bool)
}

// This queue owns discovery, port lifetime and device selection. No web view operation
// or system setup runs on Core MIDI's input thread.
final class PlayMIDI: MIDIService {
  typealias Handler = @MainActor (UInt64, Output) -> Void

  enum Output {
    case devices([InputSource])
    case input(String, [[UInt8]], timestamps: [UInt64] = [])
    case error
  }

  private let queue = DispatchQueue(label: "studio.bunla.play.midi", qos: .userInitiated)
  private let deliver: Handler
  private var client: MIDIClientRef = 0
  private var port: MIDIPortRef = 0
  private var active: InputSource?
  private var portToken = UUID()
  private var devices = [InputSource]()
  private var selected = ""
  private var enabled = false
  private var generation: UInt64 = 0

  init(deliver: @escaping Handler) {
    self.deliver = deliver
  }

  func update(enabled: Bool, selected: String, generation: UInt64, requestList: Bool) {
    queue.async { [self] in
      self.generation = generation
      self.enabled = enabled
      self.selected = selected
      guard enabled else {
        self.closePort()
        self.devices = []
        return
      }
      if self.client == 0 {
        let status = MIDIClientCreateWithBlock("Bunla Play" as CFString, &self.client) {
          [weak self] _ in self?.changed()
        }
        guard status == noErr else {
          self.fail()
          return
        }
      }
      self.scan(forceList: requestList)
    }
  }

  private func changed() {
    queue.async { [self] in
      guard self.enabled else { return }
      self.scan()
      // Some drivers announce setup changes before their endpoints appear.
      self.queue.asyncAfter(deadline: .now() + .milliseconds(250)) { [weak self] in
        self?.scan()
      }
    }
  }

  private func scan(forceList: Bool = false) {
    guard enabled else { return }
    let sources = InputSource.available()
    let next = InputSource.select(selected, from: sources)
    if let active, active.uid != next?.uid || active.endpoint != next?.endpoint {
      closePort()
      if active.uid == next?.uid {
        // The endpoint was replaced between scans. Let the page cancel held
        // contacts before this same identity returns on a fresh port.
        emit(.devices(sources.filter { $0.uid != active.uid }))
      }
    }
    if forceList || sources != devices {
      devices = sources
      emit(.devices(sources))
    }
    if let next, active == nil { open(next) }
  }

  private func open(_ source: InputSource) {
    let token = UUID()
    let status = MIDIInputPortCreateWithProtocol(client, "Play Input" as CFString, ._1_0, &port) {
      [weak self] events, _ in
      let batch = MIDIBytes.timed(events)
      guard !batch.messages.isEmpty else { return }
      self?.queue.async { [weak self] in
        guard let self, token == self.portToken else { return }
        self.emit(.input(source.id, batch.messages, timestamps: batch.timestamps))
      }
    }
    guard status == noErr, MIDIPortConnectSource(port, source.endpoint, nil) == noErr else {
      fail()
      return
    }
    active = source
    portToken = token
  }

  private func closePort() {
    portToken = UUID()
    if let active { MIDIPortDisconnectSource(port, active.endpoint) }
    if port != 0 { MIDIPortDispose(port) }
    port = 0
    active = nil
  }

  private func fail() {
    enabled = false
    closePort()
    emit(.error)
  }

  private func emit(_ output: Output) {
    DispatchQueue.main.async { [deliver, generation] in deliver(generation, output) }
  }

  deinit {
    // Disconnect stops scanning and disposes the input port. Keep the client alive
    // across retries while this web view exists.
    if client != 0 { MIDIClientDispose(client) }
  }
}
