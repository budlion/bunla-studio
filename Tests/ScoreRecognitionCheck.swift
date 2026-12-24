import CoreGraphics
// The child process emulates the CLI contract. No installed application or user files are used.
import Foundation

@main
struct ScoreRecognitionCheck {
  @MainActor static var tests = 0
  struct Wrong: Error { var test: String }
  @MainActor static func verify(_ test: String, _ run: () throws -> Bool) rethrows {
    do {
      if try run() {
        tests += 1
        print("PASS \(test)")
      } else {
        print("FAIL \(test)")
      }
    } catch {
      print("FAIL \(test) [\(error)]")
    }
  }
  @MainActor static func reject<T>(_ name: String, _ block: () throws -> T) {
    verify(name) {
      do {
        _ = try block()
        return false
      } catch { return true }
    }
  }
  @MainActor static func main() throws {
    let manager = FileManager.default
    if CommandLine.arguments.count > 1 {
      let args = Array(CommandLine.arguments.dropFirst())
      let cwd = URL(fileURLWithPath: manager.currentDirectoryPath, isDirectory: true)
      let source = cwd.appendingPathComponent("source.pdf")
      let expected = ["-batch", "-export", "-output", cwd.path, "--", source.path]
      let props = try manager.attributesOfItem(atPath: cwd.path)
      guard args == expected, cwd.lastPathComponent.hasPrefix("BunlaOMR-"),
        ProcessInfo.processInfo.environment["TMPDIR"] == cwd.path + "/",
        (props[.posixPermissions] as? NSNumber)?.intValue == 0o700
      else { exit(9) }
      let fake = try Data(contentsOf: source)
      guard fake.starts(with: "%PDF-".utf8) else { exit(11) }
      let nested = cwd.appendingPathComponent("source", isDirectory: true)
      try manager.createDirectory(at: nested, withIntermediateDirectories: false)
      let xml = Data("<score-partwise><part-list/></score-partwise>".utf8)
      try xml.write(to: nested.appendingPathComponent("source.musicxml"))
      if fake.suffix(5) == Data("error".utf8) { exit(2) }
      if fake.suffix(5) == Data("multi".utf8) {
        try xml.write(to: nested.appendingPathComponent("source2.musicxml"))
      }
      return
    }
    let base = manager.temporaryDirectory
      .appendingPathComponent("PDF-Probe-" + UUID().uuidString)
    let folder = base.appendingPathComponent("output", isDirectory: true)
    try manager.createDirectory(at: folder, withIntermediateDirectories: true)
    defer { try? manager.removeItem(at: base) }

    let pdfFile = base.appendingPathComponent("blank.pdf")
    var box = CGRect(x: 0, y: 0, width: 200, height: 140)
    guard let doc = CGContext(pdfFile as CFURL, mediaBox: &box, nil) else {
      throw Wrong(test: "construct blank PDF")
    }
    doc.beginPDFPage(nil)
    doc.fill(CGRect(x: 14, y: 14, width: 6, height: 6))
    doc.endPDFPage()
    doc.closePDF()
    let pdf = try Data(contentsOf: pdfFile)
    try verify("valid PDF roundtrip") {
      try ScoreRecognitionFiles3.pdf(pdf.base64EncodedString()) == pdf
    }
    reject("no PDF data") { try ScoreRecognitionFiles3.pdf("") }
    reject("invalid base64") { try ScoreRecognitionFiles3.pdf("*\n$%__") }
    reject("non-PDF magic") {
      try ScoreRecognitionFiles3.pdf(Data("not a pdf".utf8).base64EncodedString())
    }
    reject("PDF >32 MiB") {
      let bytes = pdf + Data(count: 32 * 1024 * 1024 + 1 - pdf.count)
      return try ScoreRecognitionFiles3.pdf(bytes.base64EncodedString())
    }

    func result() throws -> [String: String] { try ScoreRecognitionFiles3.result(in: folder) }
    let xml = Data(
      #"<?xml version="1.0" encoding="utf-8"?><score-partwise version="4.0"><part-list/></score-partwise>"#
        .utf8)
    reject("no output") { try result() }
    try xml.write(to: folder.appendingPathComponent("report.log"))
    reject("unrelated output only") { try result() }
    let target = folder.appendingPathComponent("recognition.musicxml")
    try xml.write(to: target)
    try verify("single XML output") {
      let out = try result()
      return out["base64"] == xml.base64EncodedString() && out["name"] == "score.musicxml"
    }
    let other = folder.appendingPathComponent("movement-02.xml")
    try xml.write(to: other)
    reject("two movements") { try result() }
    try manager.removeItem(at: other)
    try Data().write(to: target)
    reject("empty XML") { try result() }
    try Data("not musicxml".utf8).write(to: target)
    reject("not XML") { try result() }
    try xml.write(to: target)
    let file = try FileHandle(forWritingTo: target)
    try file.truncate(atOffset: 8 * 1024 * 1024 + 1)
    try file.close()
    reject("XML >8 MiB") { try result() }
    try manager.removeItem(at: target)
    let unrelated = base.appendingPathComponent("outside.xml")
    try xml.write(to: unrelated)
    try manager.createSymbolicLink(at: target, withDestinationURL: unrelated)
    reject("symlink") { try result() }
    try manager.removeItem(at: target)
    let badZip = folder.appendingPathComponent("wrong.mxl")
    try xml.write(to: badZip)
    reject("nonzip MXL") { try result() }
    let mxlHeader = Data([0x50, 0x4b, 0x03, 0x04] + Array(repeating: 0, count: 33))
    try mxlHeader.write(to: badZip)
    try verify("MXL header passthrough to web validator") {
      let out = try result()
      return out["name"] == "score.mxl" && out["base64"] == mxlHeader.base64EncodedString()
    }
    try xml.write(to: target)
    reject("XML plus MXL") { try result() }
    try manager.removeItem(at: target)
    try manager.removeItem(at: badZip)
    try Data("<miscellaneous/>".utf8).write(to: target)
    reject("unrelated XML") { try result() }
    let timewise = Data("<score-timewise><part-list/></score-timewise>".utf8)
    try timewise.write(to: target)
    try verify("timewise passthrough to web validator") {
      try result()["base64"] == timewise.base64EncodedString()
    }
    try manager.removeItem(at: target)
    let nested = folder.appendingPathComponent("score")
    try manager.createDirectory(at: nested, withIntermediateDirectories: true)
    try xml.write(to: nested.appendingPathComponent("output.xml"))
    try verify("nested XML result") { try result()["base64"] == xml.base64EncodedString() }
    let exe = URL(fileURLWithPath: CommandLine.arguments[0]).standardizedFileURL
    for mode in ["success", "error", "multi"] {
      let child = Process()
      let input = (pdf + Data(mode.utf8)).base64EncodedString()
      verify("isolated runner " + mode) {
        do {
          let out = try ScoreRecognitionFiles3.run(input, executable: exe, process: child)
          return mode == "success" && out["name"] == "score.musicxml"
        } catch ScoreRecognitionFiles3.Failure.multiple {
          return mode == "multi" && child.terminationStatus == 0
        } catch ScoreRecognitionFiles3.Failure.failed {
          return mode == "error" && child.terminationStatus == 2
        } catch { return false }
      }
      verify("runner cleanup " + mode) {
        guard let url = child.currentDirectoryURL else { return false }
        return url.lastPathComponent.hasPrefix("BunlaOMR-") && !manager.fileExists(atPath: url.path)
      }
    }
    print("PASSED \(tests)/25")
    if tests != 25 { exit(1) }
  }
}
