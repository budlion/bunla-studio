import Foundation

/// A portable board is a value, never a reference to a device, project or another session.
/// Node positions are in board coordinates, independent of the host window and zoom.
struct FXPreset3: Codable, Equatable, Sendable {
  var version = 1
  var name: String
  var graph: FXGraph3
  var bypass: Bool

  static let maxBytes = 65_536

  var valid: Bool {
    version == 1 && !name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
      && name.utf8.count <= 256
      && !name.unicodeScalars.contains(where: { $0.value < 32 || (127...159).contains($0.value) })
      && graph.valid && graph.nodes.allSatisfy { $0.id <= 2_147_483_647 }
  }

  func encoded() throws -> Data {
    guard valid else { throw FXGraph3.Issue.invalid }
    let encoder = JSONEncoder()
    encoder.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
    let data = try encoder.encode(self)
    guard data.count <= Self.maxBytes else { throw FXGraph3.Issue.limit }
    return data
  }

  static func decode(_ data: Data) throws -> Self {
    guard data.count <= maxBytes else { throw FXGraph3.Issue.limit }
    let preset = try JSONDecoder().decode(Self.self, from: data)
    guard preset.valid else { throw FXGraph3.Issue.invalid }
    return preset
  }
}
