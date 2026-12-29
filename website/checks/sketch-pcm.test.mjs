// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import '../studio/sketch-pcm.js'

const { wav, peaks } = globalThis.SketchPCM
const makeBuf = (chs, sr = 8000, extra = {}) => {
  const data = chs.map((c) => (c instanceof Float32Array ? c : Float32Array.from(c)))
  return {
    sampleRate: sr,
    numberOfChannels: data.length,
    length: data[0]?.length ?? 0,
    getChannelData: (i) => data[i],
    ...extra,
  }
}
const pcm16 = (u8) => {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength)
  return Array.from({ length: (u8.byteLength - 44) / 2 }, (_, i) => dv.getInt16(44 + i * 2, true))
}

test('WAV 44-byte header, zero metadata, and privacy slice boundary', () => {
  const secret = 'PRIVATE_MEMO_2026'
  const out = wav(
    makeBuf([[-1, -1, 0, 0.5, 1, 0, -1, -1]], 8000, { name: secret, metadata: { secret } }),
    2.4 / 8000,
    5.6 / 8000,
  )
  assert.ok(out instanceof Uint8Array)
  assert.equal(out.byteLength, 52)
  const dv = new DataView(out.buffer, out.byteOffset, out.byteLength)
  const tag = (o) => Buffer.from(out.subarray(o, o + 4)).toString('ascii')
  assert.deepEqual([tag(0), tag(8), tag(12), tag(36)], ['RIFF', 'WAVE', 'fmt ', 'data'])
  assert.deepEqual(
    [
      dv.getUint32(4, true),
      dv.getUint32(16, true),
      dv.getUint16(20, true),
      dv.getUint16(22, true),
      dv.getUint32(24, true),
      dv.getUint32(28, true),
      dv.getUint16(32, true),
      dv.getUint16(34, true),
      dv.getUint32(40, true),
    ],
    [44, 16, 1, 1, 8000, 16000, 2, 16, 8],
  )
  assert.equal(Buffer.from(out.buffer, out.byteOffset, out.byteLength).includes(secret), false)
  const s = pcm16(out)
  assert.equal(s.length, 4)
  assert.ok(Math.abs(s[1] - 16384) <= 1)
  assert.deepEqual([s[0], s[2], s[3], s.includes(-32768)], [0, 32767, 0, false])
})

test('stereo interleaving, saturation, and NaN/Infinity zeroing', () => {
  const out = wav(
    makeBuf(
      [
        [1.5, -1.5, NaN, Infinity, -Infinity, 0],
        [-1, 1, 0, -0.5, 0.5, -2],
      ],
      48000,
    ),
    0,
    6 / 48000,
  )
  assert.equal(out.byteLength, 68)
  const dv = new DataView(out.buffer, out.byteOffset, out.byteLength)
  assert.deepEqual([dv.getUint16(22, true), dv.getUint32(28, true), dv.getUint16(32, true)], [2, 192000, 4])
  const s = pcm16(out)
  assert.deepEqual(s.slice(0, 6), [32767, -32768, -32768, 32767, 0, 0])
  assert.ok(s[6] === 0 && Math.abs(s[7] + 16384) <= 1 && s[8] === 0 && Math.abs(s[9] - 16384) <= 1)
  assert.deepEqual(s.slice(10), [0, -32768])
})

test('wav rejects invalid format, non-finite/out-of-range/empty, and >90s', () => {
  const ok = makeBuf([[0, 0, 0, 0]], 8000)
  const longBuf = makeBuf([new Float32Array(8000 * 95)], 8000)
  for (const fn of [
    () =>
      wav(
        makeBuf(
          [
            [0, 0],
            [0, 0],
            [0, 0],
          ],
          8000,
        ),
        0,
        1 / 8000,
      ),
    () =>
      wav(
        { sampleRate: 8000, numberOfChannels: 0, length: 4, getChannelData: () => new Float32Array(4) },
        0,
        1 / 8000,
      ),
    () => wav(makeBuf([[0, 0]], 7999), 0, 1 / 7999),
    () => wav(makeBuf([[0, 0]], 96001), 0, 1 / 96001),
    () => wav(makeBuf([[0, 0]], 44100.5), 0, 1 / 44100),
    () => wav(ok, NaN, 2 / 8000),
    () => wav(ok, 0, Infinity),
    () => wav(ok, -0.001, 2 / 8000),
    () => wav(ok, 0, 5 / 8000),
    () => wav(ok, 2 / 8000, 2 / 8000),
    () => wav(ok, 3 / 8000, 1 / 8000),
    () => wav(ok, 1.4 / 8000, 1.49 / 8000),
    () => wav(longBuf, 0, 90.1),
  ])
    assert.throws(fn)
  assert.equal(wav(longBuf, 0, 90).byteLength, 44 + 8000 * 90 * 2)
})

test('peaks computes clamped cross-channel envelope and allows >90s audio', () => {
  const buf = makeBuf(
    [
      [0, -0.25, NaN, -1.5],
      [0.5, 0.75, NaN, 0.1],
    ],
    8000,
  )
  const full = peaks(buf, 2)
  assert.ok(full instanceof Float32Array)
  assert.deepEqual([...full], [0.75, 1])
  assert.deepEqual([...peaks(buf, 2, 1 / 8000, 3 / 8000)], [0.75, 0])
  for (const fn of [
    () => peaks(buf, 0),
    () => peaks(buf, 2049),
    () => peaks(buf, 2.5),
    () => peaks(buf, 4, -0.1, 2 / 8000),
    () => peaks(buf, 4, 0, 1),
    () => peaks(buf, 4, 2 / 8000, 2 / 8000),
  ])
    assert.throws(fn)
  const long = new Float32Array(8000 * 120)
  long[8000 * 105] = -0.5
  const longBuf = makeBuf([long], 8000)
  assert.deepEqual([...peaks(longBuf, 4)], [0, 0, 0, 0.5])
  assert.equal(peaks(longBuf, 2048).length, 2048)
})
