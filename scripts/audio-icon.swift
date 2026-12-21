// Render the standalone artwork at each Finder and Dock scale before signing.
import AppKit

let source = URL(fileURLWithPath: #filePath).deletingLastPathComponent().appending(path: "BunlaAudio.svg")
guard let artwork = NSImage(contentsOf: source), artwork.size == NSSize(width: 1024, height: 1024)
else { throw CocoaError(.fileReadCorruptFile) }

private func draw(_ pixels: Int) -> Data {
  let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: pixels, pixelsHigh: pixels,
    bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
    colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
  let context = NSGraphicsContext(bitmapImageRep: rep)!
  NSGraphicsContext.saveGraphicsState()
  defer { NSGraphicsContext.restoreGraphicsState() }
  NSGraphicsContext.current = context
  artwork.draw(in: NSRect(x: 0, y: 0, width: pixels, height: pixels))
  return rep.representation(using: .png, properties: [:])!
}

let destination = URL(filePath: CommandLine.arguments[1], directoryHint: .isDirectory)
for size in [16, 32, 128, 256, 512] {
  for scale in [1, 2] {
    let name = "icon_\(size)x\(size)" + (scale == 2 ? "@2x.png" : ".png")
    try draw(size * scale).write(to: destination.appending(path: name))
  }
}
