// SPDX-License-Identifier: Apache-2.0
// Like BeatClock3, tempo varies linearly in quarter notes within a bar.
// The same clock works in seconds (rate=1) or unrounded sample frames.
export function clockFor({bars,bpm,tempoMap,tempoEnds},rate) {
  const valid=x=>Number.isFinite(x) && x>=40 && x<=220;
  if (!Number.isInteger(bars) || bars<1 || bars>64 || !valid(bpm))
    throw RangeError("Invalid score timing");
  const period=60*rate/bpm;
  if (tempoMap===undefined && tempoEnds===undefined) return {period,tempo:null};
  if (!Array.isArray(tempoMap) || tempoMap.length!==bars || tempoMap[0]!==bpm ||
      (tempoEnds!==undefined && (!Array.isArray(tempoEnds) || tempoEnds.length!==bars)))
    throw RangeError("Expected one tempo per bar");
  // Each row holds the start time, beats per frame and the BPM slope
  // divided by 60 * rate. Keep the final time as a sentinel.
  const tempo=new Float64Array(3*bars+1);
  let changing=false;
  for (let i=0;i<bars;i++) {
    const start=tempoMap[i], end=tempoEnds===undefined ? start : tempoEnds[i];
    if (!valid(start) || !valid(end)) throw RangeError("Invalid bar tempo");
    if (start!==bpm || end!==bpm) changing=true;
    const speed=start/(60*rate), slope=Math.abs(end-start)<1e-8 ? 0 : (end-start)/(240*rate);
    tempo[3*i+1]=speed;
    tempo[3*i+2]=slope;
    tempo[3*i+3]=tempo[3*i]+elapsed(speed,slope,4);
  }
  return {period,tempo:changing ? tempo : null};
}

function elapsed(speed,slope,beats) {
  return slope ? Math.log1p(beats*slope/speed)/slope : beats/speed;
}

export function frameAtBeat({period,tempo},beat) {
  if (!tempo) return beat*period;
  if (beat<=0) return 0;
  const bar=Math.floor(beat/4), i=3*bar;
  if (i>=tempo.length-1) return tempo.at(-1);
  return tempo[i]+elapsed(tempo[i+1],tempo[i+2],beat-4*bar);
}

export function beatAtFrame({period,tempo},frame) {
  if (!tempo) return frame/period;
  if (frame<=0) return 0;
  let lo=0,hi=(tempo.length-1)/3;
  if (frame>=tempo[3*hi]) return hi*4;
  while (hi-lo>1) {
    const mid=(hi+lo)>>1;
    if (tempo[3*mid]<=frame) lo=mid;
    else hi=mid;
  }
  const t=frame-tempo[3*lo], speed=tempo[3*lo+1], slope=tempo[3*lo+2];
  return 4*lo+speed*(slope ? Math.expm1(t*slope)/slope : t);
}

export function secondsAtBeat(score,beat) {
  return frameAtBeat(clockFor(score,1),Math.max(0,Math.min(beat,score.bars*4)));
}

export function beatAtSeconds(score,seconds) {
  return Math.max(0,Math.min(beatAtFrame(clockFor(score,1),seconds),score.bars*4));
}
