#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Pack Bunla's native regions into a 4-bit, delta-coded sample bank."""
import json
import subprocess
from array import array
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


# Gain, attack, release, decay time and low-pass corner. Times in seconds.
profiles = {
    "piano": (.47,.0009,.19,3.8,5100), "epiano": (.48,.0012,.22,3.1,5400),
    "guzheng": (.64,.0009,.34,8,7600), "guitar": (.51,.0009,.115,3,4700),
    "bass": (.56,.001,.075,2.6,3200), "strings": (.39,.043,.32,48,5300),
    "drums": (1.1,.00018,.045,8,12600), "organ": (.37,.01,.2,60,6800),
    "harp": (.52,.001,.38,3,5900), "erhu": (.46,.023,.26,38,5300),
    "violin": (.39,.022,.22,60,6600), "viola": (.41,.026,.24,60,5300),
    "cello": (.36,.032,.26,60,4800), "contrabass": (.35,.03,.2,60,3900),
    "flute": (.41,.027,.15,40,7100), "oboe": (.38,.016,.17,42,6100),
    "clarinet": (.42,.018,.15,40,5600), "bassoon": (.43,.016,.16,42,4700),
    "horn": (.43,.036,.24,47,4700), "trumpet": (.37,.011,.15,46,7100),
    "trombone": (.43,.019,.19,52,5700), "tuba": (.395,.022,.16,52,3800),
    "timpani": (.61,.0008,.42,3.5,5500), "accordion": (.37,.018,.16,48,6000),
    "harmonica": (.38,.014,.13,36,6600), "harpsichord": (.46,.0007,.11,2.1,8600),
    "celesta": (.51,.0008,.49,3.4,7800), "nylon": (.51,.001,.15,3.2,5800),
    "overdrive": (.4,.001,.12,4.3,5300), "distortion": (.36,.001,.11,4.5,4700),
    "sax": (.39,.018,.19,41,5800), "vibraphone": (.49,.001,.46,4,7300),
    "marimba": (.55,.0008,.27,2.3,6400), "kalimba": (.52,.0008,.22,2,6200),
    "guqin": (.54,.0014,.29,1.9,3300), "pipa": (.5,.0005,.11,1.1,8900),
    "yangqin": (.48,.0006,.26,2,8400), "xiao": (.41,.03,.28,35,4800),
    "sheng": (.38,.017,.19,48,6100), "suona": (.34,.01,.16,43,7900),
}


def reduce_rate(pcm, a, b):
    # Half-band FIR before decimation. Repeat odd-length sustain loops once
    # so their wrap point still lands on a sample at 22.05 kHz.
    data = array('h')
    data.frombytes(pcm)
    if sys.byteorder != 'little':
        data.byteswap()
    if (b - a) % 2:
        data[b:b] = data[a:b]
        b += b - a
    data.extend([0, 0, 0])
    output = array('h')
    for i in range(0, len(data)-3, 2):
        x = 16*data[i] + 9*(data[i-1]+data[i+1]) - data[i-3] - data[i+3]
        output.append(max(-32768, min(32767, (x + 16) >> 5)))
    if sys.byteorder != 'little':
        output.byteswap()
    return output.tobytes(), a//2, b//2


def bowed(pcm):
    # Keep the onset and crossfade the bow into the next pass, avoiding
    # the long repeated tail of the native library's sustained notes.
    data = list(struct.unpack('<' + str(len(pcm)//2) + 'h', pcm))
    a, b, fade = 44100, 123480, 7056
    for i in range(fade):
        data[b-fade+i] = round((data[b-fade+i]*(fade-i) + data[a-fade+i]*i) / fade)
    return struct.pack('<' + str(b) + 'h', *data[:b]), a, b


GM = [36, 38, 42, 47, 49, 46, 50, 41, 51, 37, 44]
PERCUSSION = {35: 36, 39: 38, 40: 38, 43: 41, 45: 47, 48: 50, 52: 49,
              53: 51, 55: 49, 57: 49, 59: 51}
# Read the same catalog as the picker, score reader and real-time engine.
catalog = json.loads(subprocess.check_output([
    "node", "--input-type=module", "--eval",
    'import {instruments} from "./instruments.js"; console.log(JSON.stringify(instruments))'
]))
assert profiles.keys() == catalog.keys()
patches = bytearray()
loops = {}
for voice, info in catalog.items():
    part = info[0]
    bank = 134 if voice == "epiano" else part + 10 if part >= 22 else part
    patches.extend(struct.pack("<5f", *profiles[voice]))
    half = bank not in (0, 134, 7, 1, 2, 3)
    keys = sorted(int(k) % 128 for k in regions if int(k) // 128 == bank)
    if bank in (7, 8):
        prefix = 'Zheng' if bank == 7 else 'Erhu'
        keys = sorted(int(f.stem[len(prefix):]) for f in ART.glob(prefix + "*.wav"))
        assert len(keys) == (16 if bank == 7 else 9)
    for pitch in range(128):
        root = min(keys, key=lambda k: abs(pitch - k))
        if bank in (7, 8):
            key = (prefix, root)
            if key not in offsets:
                with wave.open(str(ART / f"{prefix}{root}.wav"), "rb") as wav:
                    assert (wav.getnchannels(), wav.getsampwidth(), wav.getframerate()) == (1, 2, 44100)
                    frames = wav.readframes(wav.getnframes())
                if bank == 8:
                    frames, a, b = reduce_rate(*bowed(frames))
                    loops[key] = a, b
                else:
                    loops[key] = 0, 0
                encode(key, frames)
            speed, gain = 1, 1
        else:
            if bank == 3:
                drum = PERCUSSION.get(pitch, pitch)
                root = GM.index(min(GM, key=lambda n: abs(n - drum)))
            z = regions[str(bank * 128 + root)]
            start, length = z["start"], z["count"]
            a, b = z["loopStart"], z["loopEnd"]
            key = (start, length, a, b, half)
            if key not in offsets:
                native.seek(start * 2)
                frames = native.read(length * 2)
                assert len(frames) == length * 2
                if half:
                    frames, a, b = reduce_rate(frames, a, b)
                loops[key] = a, b
                encode(key, frames)
            speed, gain = z["speed"], z["gain"]
            if bank == 3:
                gain *= (0.79, 0.72, 0.29, 0.63, 0.44, 0.31, 0.63, 0.65, 0.31, 0.48, 0.3)[root]
        if bank != 3:
            speed *= 2 ** ((pitch - root) / 12)
        if half:
            speed /= 2
        zones.extend(struct.pack("<IIIIff", offsets[key], lengths[key], *loops[key], speed, gain))

assert len(zones) == 40 * 128 * 24 and list(catalog)[6] == 'drums'
print(len(offsets), "source regions,", len(audio) * 2, "decoded frames")
assert len(audio) * 2 <= 17400000
header = struct.pack("<4sIII", b"BUN2", len(zones), len(audio), len(offsets))
Path("bank.bin").write_bytes(header + patches + zones + audio)
