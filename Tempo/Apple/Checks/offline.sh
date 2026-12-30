#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work="${1:?Supply a scratch directory for the offline host checks}"
mkdir -p "$work"
fixture="$(mktemp -d "$work/tempo-test.XXXXXXXX")"
xcrun clang -O2 -std=c11 -c Engine/TempoDSP.c -o "$work/dsp.o"
xcrun swiftc -swift-version 5 -module-cache-path "$work/swift-cache" \
  -import-objc-header Apple/TempoBridge.h Apple/AudioTransport.swift \
  Apple/Practice.swift Apple/PedalInput.swift Apple/DeferredEvents.swift \
  Apple/Checks/main.swift "$work/dsp.o" -o "$work/offline"
node <<'JS' | "$work/offline" "$fixture"
require('./Web/model.js')
require('./Web/library.js')
require('./Web/reconcile.js')
const M = globalThis.TempoModel
const cases = M.order.flatMap(m => Array.from({length:M.isCompound(m) ? 3 : 5},
    (_,d) => M.wire({m, d, bpm:96, v:m%4}, true, 42)))
const start = {...TempoLibrary.record(1700000000123, 0, M.defaults()), unit: M.unit(2)}
const update = {settings: M.normalize({m:4, bpm:120}), unit: M.unit(4)}
const adjust = {settings: M.normalize({volume:0.25, gains:[1,0.5,0.2]}), unit: M.unit(2)}
console.log(JSON.stringify({cases,start,update,adjust}))
JS
node - "$fixture" <<'JS'
const assert = require('node:assert/strict')
require('./Web/model.js')
require('./Web/library.js')
require('./Web/reconcile.js')
let raw = null
globalThis.localStorage = { getItem: () => raw, setItem: (_, text) => raw = text }
const recovery = JSON.parse(require('node:fs').readFileSync(process.argv[2] + '/roundtrip.json'))
TempoLibrary.save({...TempoLibrary.load(), draft:recovery})
const draft = TempoLibrary.load().draft
assert.equal(draft.start,1700000000123)
assert.equal(draft.seconds,73)
assert.equal(draft.settings.bpm,132)
assert.equal(draft.settings.skin,5)
assert.deepEqual(draft.segments.map(x => x.unit), [2,4,4].map(TempoModel.unit))
assert.deepEqual(draft.segments.map(x => x.bpm), [96,120,132])
console.log('PASS: recovered native practice loads in the Web journal')
JS
