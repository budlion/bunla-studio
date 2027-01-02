#if os(macOS)
import SwiftUI

private struct OutputChoices3: View {
  @ObservedObject var session: LoopSession3
  var skip = Set<PlaybackBusDestination3>()
  let select: (PlaybackBusDestination3) -> Void

  var body: some View {
    if session.stereoPorts3.isEmpty { Text(tr("没有可用的立体声设备", "No stereo devices")) }
    ForEach(session.stereoPorts3) { port in
      let name = session.outputName3(port)
      let count = min(port.channels, 96) / 2
      if count > 1 {
        Menu(name) {
          ForEach(0..<count, id: \.self) { pair in
            item(port, pair, name + " · " + outputPairTitle3(pair))
          }
        }
      } else { item(port, 0, name) }
    }
  }

  private func item(_ port: AudioPort3, _ pair: Int, _ name: String) -> some View {
    let target = PlaybackBusDestination3(uid: port.id, pair: pair)
    return Button(name) {
      guard session.availableDestination(target), !skip.contains(target) else { return }
      select(target)
    }.disabled(skip.contains(target))
  }
}

private struct OutputPill3: View {
  let icon: String
  let label: String
  @Environment(\.studioSkin) private var skin

  var body: some View {
    HStack(spacing: 4) {
      Image(systemName: icon).foregroundStyle(skin.audioTint)
      Text(label).lineLimit(1).truncationMode(.middle)
      Spacer(minLength: 0)
      Image(systemName: "chevron.down").font(.system(size: 9, weight: .bold))
    }.font(.system(size: 11, weight: .semibold)).foregroundStyle(skin.text)
      .padding(.horizontal, 8).frame(height: 26)
      .background(skin.grid.opacity(0.08), in: Capsule())
      .overlay { Capsule().strokeBorder(skin.outline.opacity(0.34)) }
      .contentShape(Capsule())
  }
}

struct NewAppOutput3: View {
  @ObservedObject var session: LoopSession3
  var body: some View {
    let label = tr("新建应用输出", "New app output")
    Menu {
      Text(label)
      OutputChoices3(session: session, skip: Set(session.playback.registry.added)) { session.createAppOutput($0) }
    } label: {
      AudioCircle3(symbol: "hifispeaker.2", selected: false, size: 30)
        .overlay(alignment: .bottomTrailing) {
          Image(systemName: "plus.circle.fill").font(.system(size: 12, weight: .bold))
        }
    }.menuStyle(.button).menuIndicator(.hidden).buttonStyle(.plain)
      .disabled(!session.canAdjustPlayback || session.playback.registry.added.count >= 48)
      .accessibilityLabel(label).help(label).accessibilityIdentifier("audio.outputs.add")
  }
}

struct OutputNodeMenu3: View {
  @ObservedObject var session: LoopSession3
  let output: AppOutput3
  var body: some View {
    Menu {
      Text(output.detail)
      if output.isMain {
        if !session.canSetAppMain {
          Text(tr("先还原使用主输出的应用", "Restore apps using the main output first"))
        }
        Button(tr("跟随系统输出", "Follow system output")) { session.setAppMain(nil) }
          .disabled(!session.canSetAppMain || session.playback.registry.main == nil)
        OutputChoices3(session: session) { session.setAppMain($0) }.disabled(!session.canSetAppMain)
      } else {
        if !session.canRemoveAppOutput(output) {
          Text(tr("先还原或改派使用此输出的应用", "Restore or reassign apps using this output first"))
        }
        Button(tr("移除并返回主输出", "Remove and return to main"), role: .destructive) {
          session.removeAppOutput(output)
        }.disabled(!session.canRemoveAppOutput(output))
      }
      Divider()
      Button(tr("输出设置…", "Output settings…")) { session.showOutputDesk = true }
    } label: {
      OutputPill3(icon: output.available ? "hifispeaker.2" : "exclamationmark.triangle", label: output.detail)
    }.menuStyle(.button).menuIndicator(.hidden).buttonStyle(.plain)
      .help(output.detail + tr(" · 同一设备声道对共用音量", " · Level shared by this hardware pair"))
      .accessibilityLabel(output.name + " · " + output.detail)
      .accessibilityIdentifier(output.isMain ? "audio.output.main" : "audio.output.device")
  }
}

struct AppDestinationPicker3: View {
  @ObservedObject var session: LoopSession3
  let appID: String
  var body: some View {
    if let rack = session.playback.rack(appID) {
      let desk = session.playback
      let routeID = desk.routeID(appID)
      let action = ConsoleRoute3.current(rack, in: session)
      let label = rack.profile.followsMain ? tr("主输出", "Main") : session.outputLabel3(rack)
      Menu {
        Text(desk.name(appID) + " · " + session.outputLabel3(rack))
        Button(action.title, systemImage: "arrow.up.right") {
          action.perform(rack, routeID: routeID, in: session)
        }.disabled(!action.enabled)
        Divider()
        if !rack.outputLocked {
          Button(tr("应用主输出", "App main output")) { session.selectOutput(rack, uid: "") }
            .disabled(rack.profile.followsMain)
          OutputChoices3(session: session) {
            session.selectOutput(rack, uid: $0.uid, pair: $0.pair)
          }
          Divider()
          Menu(tr("更多输出选项", "More output options")) {
            PlayerOutputOptions3(session: session, rack: rack)
          }
        } else {
          Text(tr("还原此应用后可改派", "Restore this app to reassign it"))
        }
      } label: {
        OutputPill3(icon: "arrow.triangle.branch", label: label)
      }.buttonStyle(.plain).menuStyle(.button).menuIndicator(.hidden)
        .help(session.outputLabel3(rack)).accessibilityLabel(desk.name(appID) + " · " + label)
        .accessibilityIdentifier("audio.output.assign." + appID)
    }
  }
}
#endif
