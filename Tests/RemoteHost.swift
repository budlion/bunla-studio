import Foundation

@main struct TestRemoteHost {
  static func main() {
    var gate = StudioTakePermit3()
    precondition(gate.arm(at: 0) == nil)
    gate.link(true)
    precondition(!gate.consume("", at: 0))
    let expired = gate.arm(at: 0)!
    precondition(!gate.consume(expired, at: 60))
    gate.link(false)
    gate.link(true)
    let permit = gate.arm(at: 11)!
    precondition(!gate.consume(expired, at: 12))
    precondition(!gate.owns(permit))
    precondition(gate.consume(permit, at: 14))
    precondition(!gate.consume(permit, at: 14))
    precondition(gate.owns(permit))
    gate.link(false)
    precondition(!gate.owns(permit))
    gate.link(true)
    precondition(gate.token.isEmpty && !gate.owns(permit))
    print("PASS Studio Remote · local arm / timeout / stale / single use / reconnect")
  }
}
