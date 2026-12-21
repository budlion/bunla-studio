#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Pack Bunla's native regions into a 4-bit, delta-coded sample bank."""
import json
from pathlib import Path
import struct
import sys
import wave

ART = Path(sys.argv[1])
native = (ART / "Ensemble.dat").open("rb")
regions = json.loads((ART / "Ensemble.json").read_text())
zones = bytearray()
audio = bytearray()
offsets = {}
lengths = {}
STEPS = [round(7 * 1.1**i) for i in range(90)]
# The predictor resets at each recording. These steps match unpack() in engine.c.
ADJUST = (-1, -1, -1, -1, 2, 4, 6, 8)


def encode(key, pcm):
    if key in offsets:
        return offsets[key]
    offsets[key] = len(audio) * 2
    lengths[key] = len(pcm) // 2
    x, index, lo = 0, 0, None
    for (sample,) in struct.iter_unpack("<h", pcm):
        step = STEPS[index]
        delta = sample - x
        size = min(7, (abs(delta) << 2) // step)
        amount = ((size * 2 + 1) * step) >> 3
        x = max(-32768, min(32767, x + (amount if delta >= 0 else -amount)))
        index = max(0, min(89, index + ADJUST[size]))
        code = size | (8 if delta < 0 else 0)
        if lo is None:
            lo = code
        else:
            audio.append(lo | (code << 4))
            lo = None
    if lo is not None:
        audio.append(lo)
    return offsets[key]


GM = [36, 38, 42, 47, 49, 46, 50, 41, 51, 37, 44]
PERCUSSION = {35: 36, 39: 38, 40: 38, 43: 41, 45: 47, 48: 50, 52: 49,
              53: 51, 55: 49, 57: 49, 59: 51}
# Order matches core.js. Each region holds an offset in *decoded* samples,
# frame count, loop boundaries, 44.1 kHz playback ratio, and linear gain.
for bank in (0, 134, 7, 1, 2, 6, 3):
    keys = sorted(int(k) % 128 for k in regions if int(k) // 128 == bank)
    if bank == 7:
        keys = sorted(int(f.stem[5:]) for f in ART.glob("Zheng*.wav"))
        assert len(keys) == 16
    for pitch in range(128):
        root = min(keys, key=lambda k: abs(pitch - k))
        if bank == 7:
            key = ("zheng", root)
            if key not in offsets:
                with wave.open(str(ART / f"Zheng{root}.wav"), "rb") as wav:
                    assert (wav.getnchannels(), wav.getsampwidth(), wav.getframerate()) == (1, 2, 44100)
                    frames = wav.readframes(wav.getnframes())
                    encode(key, frames)
            offset = offsets[key]
            length, loop_a, loop_b, speed, gain = lengths[key], 0, 0, 1, 1
        else:
            if bank == 3:
                drum = PERCUSSION.get(pitch, pitch)
                root = GM.index(min(GM, key=lambda n: abs(n - drum)))
            z = regions[str(bank * 128 + root)]
            start, length = z["start"], z["count"]
            key = (start, length)
            if key not in offsets:
                native.seek(start * 2)
                frames = native.read(length * 2)
                assert len(frames) == length * 2
                encode(key, frames)
            offset = offsets[key]
            loop_a, loop_b = z["loopStart"], z["loopEnd"]
            speed, gain = z["speed"], z["gain"]
            if bank == 3:
                gain *= (0.79, 0.72, 0.29, 0.63, 0.44, 0.31, 0.63, 0.65, 0.31, 0.48, 0.3)[root]
        if bank != 3:
            speed *= 2 ** ((pitch - root) / 12)
        zones.extend(struct.pack("<IIIIff", offset, length, loop_a, loop_b, speed, gain))

# Adjacent pitches can share the same recording. The offsets follow first use.
assert len(zones) == 896 * 24
assert len(audio) * 2 < 7400000
header = struct.pack("<4sIII", b"BUN1", len(zones), len(audio), len(offsets))
Path("bank.bin").write_bytes(header + zones + audio)
print(len(offsets), "source regions,", len(audio) * 2, "decoded frames")
