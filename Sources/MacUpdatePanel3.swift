#if os(macOS)
import SwiftUI

struct MacUpdateCommands3: SwiftUI.Commands {
  @ObservedObject var updates: MacUpdates3
  @Environment(\.openWindow) private var open
  @AppStorage("english") private var english = StudioLanguage.shared.english

  private var title: String {
    if updates.phase == .failed(.install) { return english ? "Review update…" : "查看更新问题…" }
    if let version = updates.offered?.release.version {
      return english ? "Update to \(version)…" : "更新至 \(version)…"
    }
    return english ? "Check for Updates…" : "检查更新…"
  }
  var body: some SwiftUI.Commands {
    CommandGroup(after: .appInfo) {
      Button(title) {
        open(id: MacUpdates3.window)
        if updates.offered == nil && updates.phase != .failed(.install) { updates.check() }
      }
    }
  }
}

struct MacUpdatePanel3: View {
  @ObservedObject var updates: MacUpdates3
  @StateObject private var history = PreferenceHistory3()
  @AppStorage(StudioSkin.key) private var skin = StudioSkin.initial
  @State private var confirming = false

  private var message: String {
    switch updates.phase {
    case .idle: return tr("可随时手动检查。", "You can check at any time.")
    case .checking: return tr("正在检查更新…", "Checking for updates…")
    case .current: return tr("此频道暂无更高版本。", "No newer release on this channel.")
    case .available: return tr("发现新版本。", "An update is available.")
    case .downloading: return tr("正在下载并校验…", "Downloading and checking the package…")
    case .verifying: return tr("正在复查文件…", "Rechecking the file…")
    case .ready: return tr("大小及 SHA-256 校验通过。", "Size and SHA-256 verified.")
    case .scheduled: return tr("下次打开制作台时将再次验证签名并安装。", "Will recheck the signature and install at the next Studio launch.")
    case .failed(.feed): return tr("更新清单与此频道或设备不匹配。", "The feed did not match this channel or Mac.")
    case .failed(.integrity): return tr("文件不完整或已改变，请重新下载。", "The archive is incomplete or changed. Download it again.")
    case .failed(.signature): return tr("无法验证开发者签名。", "Could not verify the developer signature.")
    case .failed(.install): return tr("未能完成上次更新。请检查应用位置和签名。", "Could not finish the update. Check the app location and signature.")
    case .failed(.network): return tr("无法连接更新服务，请稍后重试。", "The update service is unavailable. Try again later.")
    case .failed(.file): return tr("无法读取或保存安装包，请检查可用空间。", "Cannot read or save the package. Check available storage.")
    }
  }
  private var action: String {
    updates.canSchedule ? tr("下次启动时安装", "Install on Next Launch") : tr("在访达中显示 ZIP", "Show ZIP in Finder")
  }
  private var explanation: String {
    if updates.canSchedule {
      return tr("无需立即退出。下次打开时仅安装同一开发者签名并通过公证的版本。",
        "Keep working. At next launch, only a notarized build from the same developer can replace this app.")
    }
    if updates.offered?.release.signed == false {
      return tr("这是未签名的安装包，只能手动安装。请先保存作品并保留旧版本。",
        "This package is unsigned. Installation is manual. Save your music and keep your current copy.")
    }
    return tr("当前版本需手动安装，请先保存作品。", "This build needs a manual install. Save your work first.")
  }
  var body: some View {
    Form {
      Section {
        Label("Bunla Studio   \(MacVersion3.installed.name)", systemImage: "arrow.down.app")
          .font(.headline).foregroundStyle(skin.accent).accessibilityIdentifier("updates.installed")
        Text(message).fixedSize(horizontal: false, vertical: true).accessibilityIdentifier("updates.status")
        if updates.phase == .downloading {
          ProgressView(value: updates.progress)
        }
        HStack {
          if updates.phase.busy || updates.phase == .scheduled {
            Button(tr("取消", "Cancel")) { updates.cancel() }
          } else {
            Button(tr("检查更新", "Check for Updates")) { updates.check() }
              .accessibilityIdentifier("updates.check")
          }
          Spacer()
          if let date = updates.lastCheck {
            let locale = Locale(identifier: StudioLanguage.shared.english ? "en_US" : "zh_CN")
            Text(date.formatted(Date.FormatStyle(date: .abbreviated, time: .shortened).locale(locale)))
              .foregroundStyle(.secondary)
          }
        }
      }
      if let (release, asset) = updates.offered {
        Section {
          HStack {
            Text(release.version).font(.headline)
            Text(ByteCountFormatter.string(fromByteCount: asset.bytes, countStyle: .file)).foregroundStyle(.secondary)
            Spacer()
            Link(tr("版本说明", "Release Notes"), destination: release.notes)
          }
          if updates.phase != .scheduled {
            if !release.signed || updates.phase == .ready {
              Text(explanation).fixedSize(horizontal: false, vertical: true)
            }
            if updates.phase == .ready {
              Button(action) { confirming = true }.buttonStyle(.borderedProminent)
                .confirmationDialog(action, isPresented: $confirming, titleVisibility: .visible) {
                  Button(action) { updates.confirm() }
                  Button(tr("取消", "Cancel"), role: .cancel) {}
                } message: { Text(explanation) }
            } else if !updates.phase.busy {
              Button(tr("下载并校验", "Download and Verify")) { updates.download() }.buttonStyle(.borderedProminent).buttonStyle(.borderedProminent)
            }
          }
        }
      }
      Section {
        Picker(tr("更新频道", "Channel"), selection: history.track($updates.channel)) {
          Text(tr("正式版", "Stable")).tag(UpdateChannel3.stable)
          Text(tr("预览版", "Preview")).tag(UpdateChannel3.preview)
        }.disabled(updates.phase == .scheduled)
        Toggle(tr("每天自动检查更新", "Check daily for updates"), isOn: history.track($updates.autoCheck))
        Toggle(tr("自动下载并校验新版本", "Download and verify updates automatically"),
          isOn: history.track($updates.autoDownload)).disabled(!updates.autoCheck)
      } footer: {
        Text(tr("自动下载只在本机缓存安装包，安装需你确认。", "Automatic downloads are cached on this Mac. Installation requires your confirmation."))
      }
    }.formStyle(.grouped).frame(minWidth: 430, idealWidth: 490, minHeight: 370, idealHeight: 540)
      .tint(skin.accent).preferredColorScheme(skin.scheme).focusedSceneValue(\.musicEdits3, history.target)
  }
}
#endif
