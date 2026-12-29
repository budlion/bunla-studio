// SPDX-License-Identifier: Apache-2.0
/* Sketch PCM: offline selection -> brand-new 16-bit PCM WAV, plus waveform peaks.
   Classic script and CommonJS; pure and stateless, so source audio is never retained. */
;(function (root) {
  'use strict'
  const MAX_EXPORT_SECONDS = 90
  const MAX_PEAK_BUCKETS = 2048
  const fail = (ErrorType, message) => {
    throw new ErrorType('SketchPCM: ' + message)
  }

  // Validates the AudioBuffer-like input and returns its channel arrays.
  function channelsOf(buffer) {
    if (!buffer || typeof buffer.getChannelData !== 'function') fail(TypeError, 'not an AudioBuffer')
    const { sampleRate, numberOfChannels, length } = buffer
    if (!Number.isInteger(sampleRate) || sampleRate < 8000 || sampleRate > 96000) {
      fail(RangeError, 'sampleRate must be an integer in 8000..96000')
    }
    if (numberOfChannels !== 1 && numberOfChannels !== 2) fail(RangeError, 'need 1 or 2 channels')
    if (!Number.isInteger(length) || length < 1) fail(RangeError, 'buffer is empty')
    const channels = []
    for (let c = 0; c < numberOfChannels; c++) {
      const data = buffer.getChannelData(c)
      if (!(data instanceof Float32Array) || data.length < length) {
        fail(TypeError, 'channel ' + c + ' is not a Float32Array of buffer length')
      }
      channels.push(data)
    }
    return channels
  }

  // Maps [fromSec, toSec) to frames [start, end), rounding each endpoint to the nearest frame.
  function frameRange(buffer, fromSec, toSec, maxSeconds) {
    const { sampleRate, length } = buffer
    if (!Number.isFinite(fromSec) || !Number.isFinite(toSec)) fail(TypeError, 'bounds must be finite')
    if (fromSec < 0 || toSec > length / sampleRate) fail(RangeError, 'selection is outside the audio')
    const start = Math.round(fromSec * sampleRate)
    const end = Math.round(toSec * sampleRate)
    if (end <= start) fail(RangeError, 'selection is empty')
    if (end - start > maxSeconds * sampleRate) fail(RangeError, 'selection exceeds ' + maxSeconds + ' s')
    return { start, end }
  }

  // NaN/Infinity become silence; everything else saturates into the int16 range.
  function toInt16(sample) {
    if (!Number.isFinite(sample)) return 0
    if (sample <= -1) return -32768
    if (sample >= 1) return 32767
    return Math.round(sample * (sample < 0 ? 32768 : 32767))
  }

  function wav(buffer, fromSec, toSec) {
    const channels = channelsOf(buffer)
    const { start, end } = frameRange(buffer, fromSec, toSec, MAX_EXPORT_SECONDS)
    const blockAlign = channels.length * 2
    const dataBytes = (end - start) * blockAlign
    const view = new DataView(new ArrayBuffer(44 + dataBytes))
    const ascii = (offset, text) => {
      for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i))
    }
    ascii(0, 'RIFF')
    view.setUint32(4, 36 + dataBytes, true)
    ascii(8, 'WAVEfmt ')
    view.setUint32(16, 16, true) // fmt chunk size
    view.setUint16(20, 1, true) // format: integer PCM
    view.setUint16(22, channels.length, true)
    view.setUint32(24, buffer.sampleRate, true)
    view.setUint32(28, buffer.sampleRate * blockAlign, true) // byte rate
    view.setUint16(32, blockAlign, true)
    view.setUint16(34, 16, true) // bits per sample
    ascii(36, 'data')
    view.setUint32(40, dataBytes, true)
    let offset = 44
    for (let i = start; i < end; i++) {
      for (let c = 0; c < channels.length; c++, offset += 2) {
        view.setInt16(offset, toInt16(channels[c][i]), true)
      }
    }
    return new Uint8Array(view.buffer)
  }

  // Each bucket covers at least one frame, so selections shorter than `count` frames still draw.
  function peaks(buffer, count, fromSec = 0, toSec) {
    const channels = channelsOf(buffer)
    if (!Number.isInteger(count) || count < 1 || count > MAX_PEAK_BUCKETS) fail(RangeError, 'bad count')
    if (toSec === undefined) toSec = buffer.length / buffer.sampleRate
    const { start, end } = frameRange(buffer, fromSec, toSec, Infinity)
    const out = new Float32Array(count)
    const span = end - start
    for (let b = 0; b < count; b++) {
      const lo = start + Math.floor((b * span) / count)
      const hi = Math.max(lo + 1, start + Math.floor(((b + 1) * span) / count))
      let peak = 0
      for (const data of channels) {
        for (let i = lo; i < hi; i++) {
          const magnitude = Math.abs(data[i])
          if (magnitude > peak && magnitude !== Infinity) peak = magnitude // NaN/Infinity count as 0
        }
      }
      out[b] = Math.min(peak, 1)
    }
    return out
  }

  const api = Object.freeze({ wav, peaks })
  root.SketchPCM = api
  if (typeof module === 'object' && module && module.exports) module.exports = api
})(globalThis)
