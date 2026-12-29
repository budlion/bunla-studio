// SPDX-License-Identifier: Apache-2.0
// A comment file identifies a normalized score, never an editable project or command.
import {validate, webDocument} from './score.js'
import {secondsAtBeat, beatAtSeconds} from './engine/tempo.js'

export async function reviewID(score) {
  const bytes = new TextEncoder().encode(JSON.stringify(validate(webDocument(score))))
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2,'0')).join('')
}

export async function reviewLocations(file, score) {
  if (!file?.size || file.size > 1048576) throw Error()
  const doc = JSON.parse(await file.text())
  const hex = s => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s)
  if (doc?.format !== 'bunla-review/2' || !hex(doc.project) || doc.project !== await reviewID(score) ||
      !Array.isArray(doc.pair) || doc.pair.length !== 2 || !doc.pair.every(hex) ||
      !Number.isInteger(doc.base) || doc.base < 1 || doc.base > score.bars ||
      !Array.isArray(doc.notes) || !doc.notes.length || doc.notes.length > 400) throw Error()
  const beginning = secondsAtBeat(score, (doc.base - 1) * 4)
  const end = secondsAtBeat(score, score.bars * 4)
  return doc.notes.map(({side,author='',text,seconds}) => {
    if (![0,1].includes(side) || !Number.isFinite(seconds) || seconds < 0 || seconds >= 180 ||
        typeof author !== 'string' || author.length > 40 || typeof text !== 'string' ||
        !text.trim() || text.length > 240) throw Error()
    const t = beginning + seconds
    // A manually suggested revision offset never silently moves the original comment.
    return {side:side ? 'B':'A', author, text, beat:t < end ? beatAtSeconds(score,t) : null}
  })
}
