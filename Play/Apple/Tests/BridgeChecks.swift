import CoreMIDI
import Foundation

// Feed synthetic UMPs to the same decoder as the input port. No client or device is opened.
@main
struct BridgeChecks {
  static func main() {
    let page = URL(fileURLWithPath: "/app/Bundle/index.html")
    precondition(PlayPage.accepts(page, mainFrame: true, page: page))
    for url in ["file:///app/Bundle/index.html?x", "file:///app/index.html", "https://example.invalid/"] {
      precondition(!PlayPage.accepts(URL(string: url), mainFrame: true, page: page))
    }
    precondition(!PlayPage.accepts(page, mainFrame: false, page: page))
    precondition(!PlayPage.accepts(nil, mainFrame: true, page: nil))

    precondition(MIDIRequest(["type": "connect", "id": "midi:-25"]) == .connect("midi:-25"))
    precondition(MIDIRequest(["type": "connect", "id": ""]) == .connect(""))
    precondition(MIDIRequest(["type": "list"]) == .list)
    precondition(MIDIRequest(["type": "disconnect"]) == .disconnect)
    precondition(MIDIRequest(["type": "connect", "id": "Piano"]) == nil)
    precondition(MIDIRequest(["type": "connect"]) == nil)
    precondition(MIDIRequest(["type": "send"]) == nil)

    let a = InputSource(endpoint: 5, uid: -25, name: "Keys")
    let b = InputSource(endpoint: 5, uid: 5, name: "Keys")
    let c = InputSource(endpoint: 6, uid: -25, name: "Keys 2")
    precondition(InputSource.select(a.id, from: [a, b]) == a)
    precondition(InputSource.select(a.id, from: [b]) == nil)
    precondition(InputSource.select(a.id, from: [c, b]) == c)
    precondition(InputSource.select(a.id, from: [a, c]) == nil)

    let words: [UInt32] = [
      0x209F_207F, 0x2090_2000, 0x2081_200A, 0x20B1_4040, 0x20E4_0440,
      0x10F8_0000, 0x20A0_207F, 0x20C0_1000, 0x20D0_6000, 0x3000_0000, 0
    ]
    var list = MIDIEventList()
    withUnsafeMutablePointer(to: &list) { ptr in
      let start = MIDIEventListInit(ptr, ._1_0)
      _ = MIDIEventListAdd(ptr, MemoryLayout<MIDIEventList>.size, start, 0, words.count, words)
      precondition(ptr.pointee.numPackets == 1)
      let bytes = MIDIBytes.decode(ptr)
      precondition(bytes == [
        [0x9F, 32, 127], [0x90, 32, 0], [0x81, 32, 10], [0xB1, 64, 64], [0xE4, 4, 64]
      ], "Wrong channel, velocity, bend or filtering")
    }
    print("PASS main frame, file URL, bridge requests, identity, UMP decoding and filtering")
  }
}
