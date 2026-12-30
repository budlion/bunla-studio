// SPDX-License-Identifier: Apache-2.0
// Render the suite's square art onto native icon canvases before signing.
// The tile geometry is shared with scripts/BunlaAudio.svg.
import Foundation
import CoreGraphics
import ImageIO

guard CommandLine.arguments.count == 4 else { throw CocoaError(.fileReadInvalidFileName) }
let mode = CommandLine.arguments[1]
let input = URL(fileURLWithPath: CommandLine.arguments[2])
let output = URL(fileURLWithPath: CommandLine.arguments[3])
guard let source = CGImageSourceCreateWithURL(input as CFURL, nil),
      let art = CGImageSourceCreateImageAtIndex(source, 0, nil),
      art.width == art.height else { throw CocoaError(.fileReadCorruptFile) }

func write(_ path: URL, _ pixels: Int, mobile: Bool) throws {
    let alpha: CGImageAlphaInfo = mobile ? .noneSkipLast : .premultipliedLast
    let space = CGColorSpace(name: CGColorSpace.sRGB)!
    guard let ctx = CGContext(data: nil, width: pixels, height: pixels, bitsPerComponent: 8,
                              bytesPerRow: 0, space: space, bitmapInfo: alpha.rawValue)
    else { throw CocoaError(.fileWriteUnknown) }
    let scale = CGFloat(pixels) / 1024
    ctx.scaleBy(x: scale, y: scale)
    let tile = mobile ? CGRect(x: 0, y: 0, width: 1024, height: 1024)
                      : CGRect(x: 98, y: 98, width: 828, height: 828)
    if !mobile {
        ctx.addPath(CGPath(roundedRect: tile, cornerWidth: 188, cornerHeight: 188, transform: nil))
        ctx.clip()
    }
    // Web artwork may already have transparent corners. Fill those to the
    // edges so iOS alone defines the mask and Finder gets one consistent tile.
    let base = CGGradient(colorSpace: space, colorComponents: [
        0.53, 0.41, 0.84, 1, 0.36, 0.25, 0.64, 1, 0.25, 0.17, 0.47, 1,
    ], locations: [0, 0.58, 1], count: 3)!
    ctx.drawLinearGradient(base, start: CGPoint(x: 512, y: tile.maxY),
                           end: CGPoint(x: 512, y: tile.minY), options: [.drawsBeforeStartLocation, .drawsAfterEndLocation])
    // Keep the same alpha silhouette for both opaque and translucent artwork.
    if !mobile { ctx.setBlendMode(.sourceAtop) }
    ctx.interpolationQuality = .high
    ctx.draw(art, in: tile)
    guard let image = ctx.makeImage(),
          let destination = CGImageDestinationCreateWithURL(path as CFURL, "public.png" as CFString, 1, nil)
    else { throw CocoaError(.fileWriteUnknown) }
    CGImageDestinationAddImage(destination, image, nil)
    guard CGImageDestinationFinalize(destination) else { throw CocoaError(.fileWriteUnknown) }
}

if mode == "mobile" {
    try write(output, 1024, mobile: true)
} else if mode == "mac" {
    for size in [16, 32, 128, 256, 512] {
        for factor in [1, 2] {
            let name = "icon_\(size)x\(size)" + (factor == 2 ? "@2x" : "") + ".png"
            try write(output.appendingPathComponent(name), size * factor, mobile: false)
        }
    }
} else {
    throw CocoaError(.fileReadUnknown)
}
