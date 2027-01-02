#if os(macOS)
import Foundation

@MainActor final class DeviceControl3 {
  var url = URL.applicationSupportDirectory.appending(path: "Bunla Audio/Outputs.json")
  var settings = DevicePreferences3()
  var notice = ""
  var invalidFile = false
  var quitting = false
  typealias Inventory = ([AudioPort3], [AudioPort3], Bool)
  var inventory: (scope: DeviceWatch3.Scope, read: Task<Inventory, Never>)?
  var pendingScope = DeviceWatch3.Scope.inputs
  var lastSystem: (String, UInt32)?
  var watch: DeviceWatch3?
  var timer: Task<Void, Never>?
  var debounce: Task<Void, Never>?
  var systemChange: Task<Void, Never>?
  var generation = UUID()
  typealias Levels = [String: OutputTrims3]
  var history = CommandHistory3<Levels, String>(limit: 24, equivalent: ==)
  var origin: DevicePreferences3?
  var revision = 0

  func load() {
    history = .init(limit: 24, equivalent: ==)
    revision &+= 1
    origin = nil
    do {
      settings = try DevicePreferences3.load(url)
      invalidFile = false
      notice = ""
    } catch {
      invalidFile = true
      settings = DevicePreferences3()
      notice = tr("无法读取设备偏好。原文件已保留。", "Couldn’t read output preferences. The original file was kept.")
    }
  }

  func invalidate() {
    watch = nil
    timer?.cancel()
    timer = nil
    debounce?.cancel()
    pendingScope = .inputs
    inventory?.read.cancel()
    inventory = nil
    cancelChange()
    lastSystem = nil
  }

  func cancelChange() {
    systemChange?.cancel()
    systemChange = nil
    generation = UUID()
  }

  deinit {
    timer?.cancel()
    debounce?.cancel()
    systemChange?.cancel()
  }
}

extension LoopSession3 {
  var outputOrder: [PreferredOutput3] { devices.settings.order }
  var followSystem: Bool { devices.settings.system }
  var outputNotice: String { devices.notice }

  func outputUID(_ rack: PlaybackRack3) -> String {
    if let active = playback.activeUID(rack.bundleID) { return active }
    let value = rack.profile
    return value.automaticOutput
      ? devices.settings.preferred(in: outputs, pair: value.outputPair)?.id ?? ""
      : value.outputUID
  }

  func selectOutput(_ rack: PlaybackRack3, uid: String, automatic: Bool = false, pair: Int = 0) {
    guard canAdjustPlayback, playback.rack(rack.bundleID) === rack, !rack.outputLocked, (0..<48).contains(pair)
    else { return }
    if automatic {
      guard !playback.sharedOutputs, uid.isEmpty, !outputOrder.isEmpty,
        pair == 0 || devices.settings.preferred(in: outputs, pair: pair) != nil else { return }
    } else if !uid.isEmpty {
      guard DevicePreferences3.eligible(uid), outputs.contains(where: { $0.id == uid && $0.channels >= (pair + 1) * 2 })
      else { return }
    }
    playback.select(rack.bundleID)
    rack.drag(false)
    let previous = rack.profile
    rack.edit { $0.outputUID = uid; $0.automaticOutput = automatic; $0.outputPair = pair }
    if !rack.profile.sameOutput(as: previous) { playback.clearDestinations(rack) }
  }

  func addOutput(_ port: AudioPort3) {
    guard let live = outputs.first(where: { $0.id == port.id && $0.channels >= 2 }),
      DevicePreferences3.eligible(live.id), !outputOrder.contains(where: { $0.id == live.id }) else { return }
    changeOrder { $0.order.append(PreferredOutput3(id: live.id, name: live.name)) }
  }

  func removeOutput(_ uid: String) {
    changeOrder {
      $0.order.removeAll { $0.id == uid }
      if $0.order.isEmpty { $0.system = false }
    }
  }

  func moveOutput(_ uid: String, by offset: Int) {
    guard offset == -1 || offset == 1, let index = outputOrder.firstIndex(where: { $0.id == uid }),
      outputOrder.indices.contains(index + offset) else { return }
    changeOrder { $0.order.swapAt(index, index + offset) }
  }

  func setSystemFollow(_ enabled: Bool) {
    guard !enabled || !outputOrder.isEmpty else { return }
    changeOrder { $0.system = enabled }
  }

  /// Save the whole order once. The draft cannot change unrelated channel trims.
  func commitPriority(_ draft: PriorityDraft3) -> Bool {
    guard canAdjustPlayback else { return false }
    trimDrag(false)
    let old = devices.settings
    guard let next = draft.candidate(old, ports: outputs),
      !next.system || !next.order.isEmpty,
      write(next, replacing: old) else { return false }
    devices.settings = next
    objectWillChange.send()
    applyOutputOrder()
    return true
  }

  private func changeOrder(_ edit: (inout DevicePreferences3) -> Void) {
    guard canAdjustPlayback else { return }
    trimDrag(false)
    let old = devices.settings
    var next = old
    edit(&next)
    guard next != old, write(next, replacing: old) else { return }
    devices.settings = next
    objectWillChange.send()
    applyOutputOrder()
  }

  @discardableResult private func write(_ next: DevicePreferences3, replacing old: DevicePreferences3) -> Bool {
    do {
      try next.save(devices.url, replacing: old)
      devices.notice = ""
      return true
    } catch {
      devices.notice = tr("无法保存设备偏好，请重新打开工作区。", "Couldn’t save device preferences. Reopen the workspace.")
      objectWillChange.send()
      return false
    }
  }

  func trims(_ uid: String) -> OutputTrims3 { devices.settings.channels[uid] ?? OutputTrims3() }

  func trimDrag(_ active: Bool) {
    if active {
      guard canAdjustPlayback, devices.origin == nil else { return }
      devices.origin = devices.settings
    } else if let old = devices.origin {
      devices.origin = nil
      let next = devices.settings
      if old != next {
        if write(next, replacing: old) {
          devices.history.record(from: old.channels, to: next.channels, label: "Trim")
        } else {
          devices.settings = old
          playback.updateTrims()
        }
      }
    } else { return }
    devices.revision &+= 1
    objectWillChange.send()
  }

  func trim(_ uid: String, channel: Int, db: Double) {
    editTrims(uid) { value, count in value.trim(channel, db: db, count: count) }
  }

  func link(_ uid: String, pair: Int?, enabled: Bool) {
    trimDrag(false)
    editTrims(uid) { value, count in
      if let pair, !(0..<(count / 2)).contains(pair) { return }
      value.link(pair, enabled: enabled)
    }
  }

  func resetTrims(_ uid: String) {
    trimDrag(false)
    editTrims(uid) { value, _ in value = OutputTrims3() }
  }

  private func editTrims(_ uid: String, _ edit: (inout OutputTrims3, Int) -> Void) {
    guard canAdjustPlayback, let port = outputs.first(where: { $0.id == uid && $0.channels >= 2 }) else { return }
    let old = devices.settings
    var next = old, levels = trims(uid)
    edit(&levels, min(96, port.channels))
    guard levels != trims(uid) else { return }
    next.channels[uid] = levels == OutputTrims3() ? nil : levels
    if devices.origin == nil {
      guard write(next, replacing: old) else { return }
      devices.history.record(from: old.channels, to: next.channels, label: "Trim")
    }
    devices.settings = next
    devices.revision &+= 1
    playback.updateTrims()
    objectWillChange.send()
  }

  var trimTarget: EditTarget3 {
    let revision = devices.revision
    let active = canAdjustPlayback && devices.origin == nil
    return EditTarget3(undoTitle: tr("撤销通道调整", "Undo output trim"), redoTitle: tr("重做通道调整", "Redo output trim"),
      canUndo: active && devices.history.undoAction != nil, canRedo: active && devices.history.redoAction != nil,
      step: { [weak self] redo in
        guard let self, active, canAdjustPlayback, revision == devices.revision,
          let levels = devices.history.next(forward: redo) else { return }
        let old = devices.settings
        var next = old
        next.channels = levels
        guard write(next, replacing: old) else { return }
        _ = devices.history.step(forward: redo, current: old.channels, validate: { _ in })
        devices.settings = next
        devices.revision &+= 1
        playback.updateTrims()
        objectWillChange.send()
      })
  }

  func deviceChanged(_ scope: DeviceWatch3.Scope) {
    guard canAdjustPlayback else { return }
    // A later microphone notification must not hide a pending unplug.
    if scope == .all { devices.pendingScope = .all }
    devices.debounce?.cancel()
    devices.debounce = Task { [weak self] in
      do { try await Task.sleep(for: .milliseconds(135)) } catch { return }
      guard let self, !Task.isCancelled else { return }
      let pending = devices.pendingScope
      devices.pendingScope = .inputs
      await refreshInventory(pending)
    }
  }

  func watchDevices() {
    #if !BANDROOM_TESTING
    guard devices.watch == nil else { return }
    devices.watch = DeviceWatch3 { [weak self] scope in self?.deviceChanged(scope) }
    // A rate or channel-label change need not add/remove a device.
    devices.timer = Task { [weak self] in
      while !Task.isCancelled {
        do { try await Task.sleep(for: .seconds(5)) } catch { return }
        guard let self, self.canAdjustPlayback else { return }
        await self.refreshInventory()
      }
    }
    #endif
  }

  /// Only a change of the winning device triggers a system write. An unrelated
  /// scan must not fight a manual change in Control Center or retry a refusal.
  func applyOutputOrder() {
    guard canAdjustPlayback, !devices.quitting, !locked else { return }
    playback.reconcileOutputs()
    let port = followSystem ? devices.settings.preferred(in: outputs) : nil
    if let port, let last = devices.lastSystem, last == (port.id, port.objectID) { return }
    devices.cancelChange()
    devices.lastSystem = nil
    guard let port else { return }
    if port.isDefault {
      devices.lastSystem = (port.id, port.objectID)
      return
    }
    let generation = devices.generation
    #if !BANDROOM_TESTING
      let ports = outputs
    #endif
    devices.systemChange = Task { [weak self] in
      do { try await Task.sleep(for: .milliseconds(200)) } catch { return }
      guard let self, self.canAdjustPlayback, !self.locked, !self.devices.quitting,
        self.devices.generation == generation else { return }
      #if BANDROOM_TESTING
        let ok = self.testDefaultOutput?(port.id) ?? false
      #else
        let ok = await SystemOutputQueue3.shared.apply(port.id, ports: ports)
      #endif
      guard !Task.isCancelled, self.devices.generation == generation else { return }
      self.devices.lastSystem = (port.id, port.objectID)
      if !ok { self.defaultFailed() }
    }
  }

  private func defaultFailed() {
    devices.notice = tr("macOS 未切换输出，请检查设备或重新开启跟随。", "macOS couldn’t switch outputs. Check the device or toggle Follow again.")
    objectWillChange.send()
  }
}

#if !BANDROOM_TESTING
private actor SystemOutputQueue3 {
  static let shared = SystemOutputQueue3()
  func apply(_ uid: String, ports: [AudioPort3]) -> Bool {
    !Task.isCancelled && SystemOutputWriter3.choose(uid, ports: ports)
  }
}
#endif
#endif
