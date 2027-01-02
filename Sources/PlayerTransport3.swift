#if os(macOS)
import AppKit
import Combine

enum PlayerAction3: Sendable { case previous, toggle, next }

struct PlayerStatus3: Equatable {
  var playing: Bool?
  var busy = false
  fileprivate var failure: PlayerFailure3?

  var message: String? {
    switch failure {
    case nil: nil
    case .missing: tr("请先打开播放器。", "Open the player first.")
    case .changed: tr("播放器已重启，请重试。", "The player restarted. Try again.")
    case .denied: tr("请在「系统设置」的「隐私与安全性」→「自动化」中允许控制播放器。",
      "Allow player control in System Settings → Privacy & Security → Automation.")
    case .timeout: tr("请求超时，请检查播放器。", "Request timed out. Check the player.")
    case .failed: tr("播放器无法完成请求。", "The player couldn’t complete the request.")
    }
  }
}

fileprivate enum PlayerFailure3: Error {
  case missing, changed, denied, timeout, failed

  init(_ code: Int) {
    switch code {
    case Int(errAEEventNotPermitted), Int(errAEEventWouldRequireUserConsent), Int(userCanceledErr): self = .denied
    case Int(procNotFound): self = .missing
    case Int(errAETimeout): self = .timeout
    default: self = .failed
    }
  }
}

/// Compare the original NSRunningApplication as well as its captured PID. The PID alone
/// can be reused while a system consent panel is open.
struct PlayerTarget3: Equatable, Sendable {
  let id: String
  let pid: pid_t
  let launch: Date?
  var application: NSRunningApplication?

  static func running(_ id: String) -> Self? {
    let matches = NSRunningApplication.runningApplications(withBundleIdentifier: id).filter {
      !$0.isTerminated && $0.bundleIdentifier == id && $0.processIdentifier > 0 && $0.activationPolicy == .regular
    }
    guard matches.count == 1, let app = matches.first else { return nil }
    let pid = app.processIdentifier
    guard pid > 0, NSRunningApplication(processIdentifier: pid) == app, !app.isTerminated else { return nil }
    return Self(id: id, pid: pid, launch: app.launchDate, application: app)
  }
}

/// Only these three calls touch the system. Tests inject an in-memory process table
/// and an event recorder, exercising the same addressing and protocol as the app.
struct PlayerEvents3: Sendable {
  typealias Descriptor = NSAppleEventDescriptor
  let lookup: @Sendable (String) -> PlayerTarget3?
  let authorize: @Sendable (PlayerTarget3, AEEventClass, AEEventID) -> OSStatus
  let send: @Sendable (Descriptor, Descriptor.SendOptions, TimeInterval) throws -> Descriptor

  fileprivate static let live = Self(lookup: { PlayerTarget3.running($0) }, authorize: { target, suite, command in
    let address = Descriptor(processIdentifier: target.pid)
    return withExtendedLifetime(address) {
      guard let desc = address.aeDesc else { return OSStatus(procNotFound) }
      return AEDeterminePermissionToAutomateTarget(desc, suite, command, true)
    }
  }, send: { try $0.sendEvent(options: $1, timeout: $2) })

  private static func code(_ value: String) -> FourCharCode {
    value.utf8.reduce(0) { ($0 << 8) | FourCharCode($1) }
  }

  fileprivate func execute(_ action: PlayerAction3?, target: PlayerTarget3, job: Operation)
    -> Result<Bool?, PlayerFailure3> {
    guard !job.isCancelled, target.pid > 0, lookup(target.id) == target else { return .failure(.changed) }
    let suite: AEEventClass
    switch target.id {
    case "com.apple.Music": suite = Self.code("hook")
    case "com.spotify.client": suite = Self.code("spfy")
    default: return .failure(.missing)
    }
    let command: AEEventID = switch action {
    case .previous: Self.code("Prev")
    case .toggle: Self.code("PlPs")
    case .next: Self.code("Next")
    case nil: AEEventID(kAEGetData)
    }

    if action != nil {
      let permission = authorize(target, suite, command)
      guard permission == noErr else { return .failure(PlayerFailure3(Int(permission))) }
    }
    let event = Descriptor(eventClass: action == nil ? AEEventClass(kAECoreSuite) : suite,
      eventID: command, targetDescriptor: Descriptor(processIdentifier: target.pid),
      returnID: AEReturnID(kAutoGenerateReturnID), transactionID: AETransactionID(kAnyTransactionID))
    if action == nil {
      // core/getd with the one property common to both scripting dictionaries.
      let property = Descriptor.record()
      property.setDescriptor(.init(typeCode: OSType(cProperty)), forKeyword: AEKeyword(keyAEDesiredClass))
      property.setDescriptor(.init(enumCode: OSType(formPropertyID)), forKeyword: AEKeyword(keyAEKeyForm))
      property.setDescriptor(.init(typeCode: Self.code("pPlS")), forKeyword: AEKeyword(keyAEKeyData))
      property.setDescriptor(.null(), forKeyword: AEKeyword(keyAEContainer))
      guard let object = property.coerce(toDescriptorType: DescType(typeObjectSpecifier)) else {
        return .failure(.failed)
      }
      event.setParam(object, forKeyword: AEKeyword(keyDirectObject))
    }

    // Consent can take arbitrarily long. Revalidate the original instance just before
    // sending. Never let a read (or a race with revocation) open a permission dialog.
    let options: Descriptor.SendOptions = [.waitForReply, .neverInteract,
      .init(rawValue: UInt(kAEDoNotPromptForUserConsent) | UInt(kAEDontReconnect))]
    guard lookup(target.id) == target, !job.isCancelled else { return .failure(.changed) }
    do {
      let reply = try send(event, options, 1.5)
      if let error = reply.paramDescriptor(forKeyword: AEKeyword(keyErrorNumber))?.int32Value, error != 0 {
        return .failure(PlayerFailure3(Int(error)))
      }
      guard action == nil else { return .success(nil) }
      guard let state = reply.paramDescriptor(forKeyword: AEKeyword(keyDirectObject)) else { return .failure(.failed) }
      switch state.descriptorType == DescType(typeType) ? state.typeCodeValue : state.enumCodeValue {
      case Self.code("kPSP"), Self.code("kPSF"), Self.code("kPSR"): return .success(true)
      case Self.code("kPSS"), Self.code("kPSp"): return .success(false)
      default: return .failure(.failed)
      }
    } catch {
      return .failure(PlayerFailure3((error as NSError).code))
    }
  }
}

@MainActor final class PlayerTransport3: ObservableObject {
  private static let players = ["com.apple.Music", "com.spotify.client"]
  static func supported(_ id: String) -> Bool { players.contains(id) }

  @Published private(set) var available = Set<String>()
  @Published private var states = [String: PlayerStatus3]()
  private var targets = [String: PlayerTarget3]()
  private var observers = [String: Int]()
  private var granted = Set<String>()
  private var polls = [String: Task<Void, Never>]()
  private var requests = [String: BlockOperation]()
  private var asleep = false
  private var subscriptions = Set<AnyCancellable>()
  private let queue = OperationQueue()
  private let events: PlayerEvents3?
  private let interval: Duration

  convenience init(preview: Bool = false) {
    let enabled = !preview && Bundle.main.object(forInfoDictionaryKey: "BunlaAudioOnly") as? Bool == true
    self.init(events: enabled ? .live : nil, interval: .seconds(1))
    if preview {
      available = Set(Self.players)
      states = [Self.players[0]: PlayerStatus3(playing: false), Self.players[1]: PlayerStatus3(playing: true)]
    }
    guard enabled else { return }
    let center = NSWorkspace.shared.notificationCenter
    center.publisher(for: NSWorkspace.didLaunchApplicationNotification)
      .merge(with: center.publisher(for: NSWorkspace.didTerminateApplicationNotification))
      .sink { [weak self] _ in Task { @MainActor in self?.refresh() } }
      .store(in: &subscriptions)
    center.publisher(for: NSWorkspace.willSleepNotification)
      .merge(with: center.publisher(for: NSWorkspace.didWakeNotification))
      .sink { [weak self] note in
        let sleeping = note.name == NSWorkspace.willSleepNotification
        Task { @MainActor in
          self?.asleep = sleeping
          self?.refresh()
        }
      }.store(in: &subscriptions)
  }

  init(events: PlayerEvents3?, interval: Duration) {
    self.events = events
    self.interval = interval
    queue.maxConcurrentOperationCount = Self.players.count
    refresh()
  }

  deinit { queue.cancelAllOperations() }

  func status(_ id: String) -> PlayerStatus3 { states[id] ?? PlayerStatus3() }

  /// Workspace notifications and visibility changes only refresh the running process
  /// list. Authorization and playback state are scoped to a single player instance.
  func refresh() {
    guard let events else { return }
    for id in Self.players {
      let current = asleep ? nil : events.lookup(id).flatMap { $0.id == id && $0.pid > 0 ? $0 : nil }
      guard current != targets[id] else { continue }
      requests.removeValue(forKey: id)?.cancel()
      polls.removeValue(forKey: id)?.cancel()
      granted.remove(id)
      targets[id] = current
      states[id] = nil
    }
    let running = Set(targets.keys)
    if running != available { available = running }
  }

  func observe(_ id: String) {
    guard Self.supported(id) else { return }
    refresh()
    observers[id, default: 0] += 1
    if observers[id] == 1 { poll(id) }
  }

  func unobserve(_ id: String) {
    guard let count = observers[id] else { return }
    if count > 1 {
      observers[id] = count - 1
      return
    }
    observers[id] = nil
    polls.removeValue(forKey: id)?.cancel()
    if !status(id).busy { requests.removeValue(forKey: id)?.cancel() }
  }

  func perform(_ action: PlayerAction3, for id: String) {
    guard Self.supported(id) else { return }
    guard events != nil else {
      guard available.contains(id) else { return }
      states[id] = PlayerStatus3(playing: action == .toggle ? status(id).playing != true : true)
      return
    }
    let previous = targets[id]
    refresh()
    guard let target = targets[id], previous == target else {
      states[id] = PlayerStatus3(failure: targets[id] == nil ? .missing : .changed)
      return
    }
    guard !status(id).busy else { return }
    polls.removeValue(forKey: id)?.cancel()
    // A background read never disables buttons or supersedes a newer command.
    requests.removeValue(forKey: id)?.cancel()
    states[id] = PlayerStatus3(playing: status(id).playing, busy: true)
    request(action, target: target)
  }

  private func poll(_ id: String) {
    guard observers[id] != nil, granted.contains(id), requests[id] == nil, let target = targets[id] else { return }
    request(nil, target: target)
  }

  private func request(_ action: PlayerAction3?, target: PlayerTarget3) {
    guard let events else { return }
    let id = target.id
    let job = BlockOperation()
    requests[id] = job
    job.addExecutionBlock { [weak self, weak job] in
      guard let job else { return }
      let result = events.execute(action, target: target, job: job)
      DispatchQueue.main.async {
        self?.complete(job, target: target, action: action, result: result)
      }
    }
    queue.addOperation(job)
    if action != nil {
      DispatchQueue.main.asyncAfter(deadline: .now() + 30) { [weak self, weak job] in
        guard let self, let job, requests[id] === job else { return }
        job.cancel()
        complete(job, target: target, action: action, result: .failure(.timeout))
      }
    }
  }

  private func complete(_ job: Operation, target: PlayerTarget3, action: PlayerAction3?,
                        result: Result<Bool?, PlayerFailure3>) {
    let id = target.id
    guard requests[id] === job else { return }
    refresh()
    guard requests[id] === job else { return }
    requests[id] = nil
    switch result {
    case .failure(let failure):
      granted.remove(id)
      states[id] = PlayerStatus3(failure: failure)
    case .success(let playing):
      granted.insert(id)
      let next = PlayerStatus3(playing: playing)
      if status(id) != next { states[id] = next }
      if action != nil {
        poll(id)
      } else {
        polls[id] = Task { [weak self, interval] in
          do { try await Task.sleep(for: interval) } catch { return }
          self?.poll(id)
        }
      }
    }
  }
}
#endif
