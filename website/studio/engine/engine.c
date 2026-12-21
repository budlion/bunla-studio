// SPDX-License-Identifier: Apache-2.0
// Bunla Studio Web. Shared by the real-time worklet and the offline renderer.
// All frame indices are absolute within one pass. No allocation or host calls
// are made on the render path.
typedef unsigned int u32;
typedef unsigned char u8;
typedef signed short pcm16;
#define API __attribute__((visibility("default")))
#define BLOCK 2048
#define BANK_FRAMES 17400000
#define TRACKS 24
#define VOICES 80
#define NOTES 16384
#define TAPS 8
#define DELAY 12288

enum { DRUMS = 6, INSTRUMENTS = 40 };

static inline float min(float a, float b) { return a < b ? a : b; }
static inline int clamp(int v, int lo, int hi) { return v < lo ? lo : v > hi ? hi : v; }
static inline float absf(float v) { return __builtin_fabsf(v); }

typedef struct {
    u32 first, count, loopStart, loopEnd;
    float speed, gain;
} Zone;
typedef struct {
    float gain, attack, release, decay, cutoff;
} Patch;
typedef struct {
    u32 magic, tableSize, bytes, regions;
    Patch patches[INSTRUMENTS];
    Zone zones[INSTRUMENTS * 128];
    u8 packed[BANK_FRAMES / 2];
} Bank;
static Bank bank;
static pcm16 samples[BANK_FRAMES];

API void *bank_ptr(void) { return &bank; }
API u32 bank_limit(void) { return sizeof(bank); }

// Each recording starts from predictor = index = 0. Magnitude occupies three
// bits, direction one bit. The table is round(7 * 1.1 ^ index).
static void unpack(const u8 *in, pcm16 *out, u32 count) {
    static const u32 stepSize[90] = {
        7,8,8,9,10,11,12,14,15,17,18,20,22,24,27,29,32,35,39,43,47,52,57,63,69,76,83,92,
        101,111,122,134,148,163,179,197,216,238,262,288,317,348,383,422,464,510,561,617,679,
        747,822,904,994,1094,1203,1323,1456,1601,1761,1938,2131,2345,2579,2837,3121,3433,
        3776,4153,4569,5026,5528,6081,6689,7358,8094,8903,9794,10773,11850,13035,14339,
        15773,17350,19085,20993,23093,25402,27942,30736,33810
    };
    static const int adjust[8] = {-1,-1,-1,-1,2,4,6,8};
    int predictor = 0, index = 0;
    for (u32 j = 0; j < count; ++j) {
        int code = (in[j >> 1] >> ((j & 1) * 4)) & 15;
        int level = code & 7;
        int delta = ((2 * level + 1) * stepSize[index]) >> 3;
        predictor = clamp(predictor + ((code & 8) ? -delta : delta), -32768, 32767);
        out[j] = (pcm16)predictor;
        index = clamp(index + adjust[level], 0, 89);
    }
}
static u32 rate;
static float smoothing;
static u32 delaySize[TAPS];
static float room[TAPS][DELAY], damp[TAPS];
static u32 cursor[TAPS];

API int init(u32 length, u32 hz) {
    if (hz < 8000 || hz > 192000 || bank.magic != 0x324e5542 ||
        bank.tableSize != sizeof(bank.zones) || bank.bytes > BANK_FRAMES / 2 ||
        length != 16 + sizeof(bank.patches) + bank.tableSize + bank.bytes) return 0;
    for (u32 i = 0; i < INSTRUMENTS; ++i) {
        const Patch *p = &bank.patches[i];
        if (!(p->gain > 0 && p->gain <= 2 && p->attack >= .0001f && p->attack <= 1 &&
              p->release > 0 && p->release <= 2 && p->decay >= .1f && p->decay <= 60 &&
              p->cutoff > 0 && p->cutoff <= 20000)) return 0;
    }

    u32 next = 0, regions = 0;
    for (u32 i = 0; i < INSTRUMENTS * 128; ++i) {
        const Zone *z = &bank.zones[i];
        if (z->first >= 2 * bank.bytes || z->first > next || z->count < 2 ||
            z->count > 2 * bank.bytes - z->first || z->loopEnd > z->count ||
            (z->loopEnd && (z->loopStart >= z->loopEnd || z->loopEnd - z->loopStart < 4)) ||
            !(z->gain >= 0 && z->gain <= 8 && z->speed >= 0.001f && z->speed <= 64)) return 0;
        if (z->first == next) {
            unpack(bank.packed + next / 2, samples + next, z->count);
            next += (z->count + 1) & ~1u;
            ++regions;
        }
    }
    if (next != 2 * bank.bytes || regions != bank.regions) return 0;
    rate = hz;
    smoothing = 1.f / (.006f * hz);
    static const u32 lengths[TAPS] = {1213,1429,1559,1823,1999,2153,2459,2671};
    for (u32 i = 0; i < TAPS; ++i) delaySize[i] = (lengths[i] * hz / 48000) | 1;
    return 1;
}

typedef struct { u32 start, end, lane, pitch, velocity; } Event;
typedef struct { float instrument, volume, pan, wet, drive, audible; } Channel;
typedef struct { float left, right, wet, drive; } Level;
typedef struct {
    const Zone *zone;
    double phase, step;
    float gain, decay, lowpass, filter, attack, release;
    u32 lane, age, sustain, key;
    // Preview notes have their own gain so touching a muted track still works.
    Level preview;
} Voice;
static Channel channels[TRACKS];
static Level levels[TRACKS], targets[TRACKS];
static Event events[NOTES];
static Voice active[VOICES];
static u32 count, lanes, voices, nextEvent, position, length, tail, silentFrames;
static int playing, looping, click;
static float output[2][BLOCK];
static double framesPerBeat;
static u32 tick;
static float clockPhase, clockHz, clockVolume;

API void *events_ptr(void) { return events; }
API void *channels_ptr(void) { return channels; }
API void *output_ptr(void) { return output; }
API u32 frame(void) { return position; }
API int running(void) { return playing; }
API void metronome(int enabled) {
    if (click != enabled) {
        click = enabled;
        clockVolume = 0;
        if (playing) tick = (u32)__builtin_ceil((position - .5) / framesPerBeat);
    }
}
API void loop(int enabled) { looping = enabled; }

static Level level(float volume, float pan, float wet, float drive) {
    return (Level){volume * __builtin_sqrtf(1 - pan), volume * __builtin_sqrtf(1 + pan), wet, drive};
}
API void mix(int immediate) {
    for (u32 i = 0; i < lanes; ++i) {
        Channel *c = &channels[i];
        targets[i] = level(c->volume * c->audible, c->pan, c->wet, c->drive);
        if (immediate) levels[i] = targets[i];
    }
}

static inline double wrap(const Zone *z, double p) {
    if (z->loopEnd && p >= z->loopEnd) {
        double span = z->loopEnd - z->loopStart;
        p -= __builtin_floor((p - z->loopStart) / span) * span;
    }
    return p;
}

static void start(u32 instrument, u32 pitch, u32 velocity, u32 lane,
                  u32 age, u32 sustain, Level preview, u32 key) {
    if (instrument >= INSTRUMENTS || pitch >= 128 || !velocity) return;
    const Zone *z = &bank.zones[instrument * 128 + pitch];
    const Patch *patch = &bank.patches[instrument];
    const double step = z->speed * 44100.0 / rate;
    const double phase = wrap(z, step * age);
    if (phase >= z->count - 1) return;
    if (instrument == DRUMS) sustain = z->count / step;
    if (age >= sustain + patch->release * rate) return;

    // Propagate gain and sample position when seeking into a held note.
    const float vel = velocity / 100.f;
    const float invTime = 1.f / (patch->decay * rate);
    const float freq = patch->cutoff * (.42f + .62f * vel);
    const float brightness = min(.97f, (6.28318f * freq) / (rate + 3.14f * freq));
    const float gain = patch->gain * z->gain * vel * (.72f + .28f * vel) / 32768;
    u32 index = voices;
    if (index < VOICES) ++voices;
    else {
        // Steal a releasing note first, or the oldest sounding note.
        index = 0;
        for (u32 i = 1; i < VOICES; ++i) {
            const Voice *a = active + i, *b = active + index;
            if ((a->age >= a->sustain) != (b->age >= b->sustain) ?
                a->age >= a->sustain : a->age > b->age) index = i;
        }
    }
    active[index] = (Voice){
        .zone = z, .phase = phase, .step = step,
        .gain = gain / (1.f + age * invTime), .decay = 1.f - invTime,
        .filter = brightness, .attack = 1.f / (patch->attack * rate),
        .release = 1.f / (patch->release * rate),
        .sustain = sustain, .lane = lane, .age = age, .preview = preview,
        .key = instrument == DRUMS ? 0 : key
    };
}

API void audition(u32 instrument, u32 pitch, u32 velocity,
                  float volume, float pan, float wet, float drive) {
    start(instrument, pitch, velocity, TRACKS, 0, rate * .56f, level(volume, pan, wet, drive), 0);
    silentFrames = 0;
}

// Assign each press a distinct key so two fingers can play the same pitch.
// A one-minute cap bounds missed releases even if an input device disappears.
API void key_down(u32 key, u32 instrument, u32 pitch, u32 velocity,
                  float volume, float pan, float wet, float drive) {
    start(instrument, pitch, velocity, TRACKS, 0, rate * 60, level(volume, pan, wet, drive), key);
    silentFrames = 0;
}

API void key_up(u32 key) {
    if (!key) return;
    for (u32 i = 0; i < voices; ++i) {
        Voice *v = active + i;
        if (v->key != key) continue;
        // Even a press and release in the same render block gets an attack.
        v->sustain = v->age < rate / 16 ? rate / 16 : v->age;
        v->key = 0;
    }
}

static void trigger(const Event *e) {
    if (e->lane >= lanes || e->end <= position) return;
    const Channel *ch = channels + e->lane;
    if (ch->audible) start((u32)ch->instrument, e->pitch, e->velocity, e->lane,
        position - e->start, e->end - e->start, (Level){0}, 0);
}

// Muted events do not use the voice pool. On unmute recover held notes
// without resetting the room or changing the timing of the other channels.
API void restore(u32 lane) {
    if (lane >= lanes || position >= length) return;
    for (u32 i = 0; i < voices;) {
        if (active[i].lane == lane) active[i] = active[--voices];
        else ++i;
    }
    for (u32 i = 0; i < nextEvent; ++i)
        if (events[i].lane == lane) trigger(events + i);
}

static void due(void) {
    while (nextEvent < count && events[nextEvent].start <= position) {
        trigger(events + nextEvent++);
    }
}
API void stop(void) {
    playing = 0;
    voices = 0;
    lanes = 0;
    position = 0;
    clockVolume = 0;
    silentFrames = rate * 2;
    for (u32 i = 0; i < TAPS; ++i) {
        cursor[i] = 0;
        damp[i] = 0;
        for (u32 j = 0; j < delaySize[i]; ++j) room[i][j] = 0;
    }
}
API int play(u32 tracks, u32 notes, u32 offset, u32 frames, double beat, int repeat) {
    if (!rate || tracks > TRACKS || notes > NOTES || !frames || offset >= frames || beat < 1) return 0;
    stop();
    length = frames;
    lanes = tracks;
    count = notes;
    nextEvent = 0;
    looping = repeat;
    position = offset;
    framesPerBeat = beat;
    tick = (u32)__builtin_ceil((offset - .5) / beat);
    tail = rate * 3 / 2;
    silentFrames = 0;
    mix(1);
    playing = 1;
    return 1;
}

// Parallel mix of a soft-clipped branch. No gain compensation on the dry lane.
static inline float overdrive(float x, float blend) {
    if (blend <= 0) return x;
    float hot = x * (1.f + blend * 15.f);
    return x + blend * (.43f * hot / (1 + absf(hot)) - x);
}
static inline float limit(float x) {
    float excess = absf(x) - .68f;
    if (excess <= 0) return x;
    float y = .68f + .28f * excess / (.28f + excess);
    return x < 0 ? -y : y;
}

static inline void add(float x, Level v, float *l, float *r, float *send) {
    float sample = overdrive(x, v.drive);
    *l += sample * v.left;
    *r += sample * v.right;
    *send += sample * (v.left + v.right) * (.5f * v.wet);
}

// Damped eight-line feedback delay network. The reflection across the mean
// preserves energy before damping. Output taps decorrelate the two sides.
static inline void ambience(float send, float *l, float *r) {
    float sum = 0;
    for (u32 i = 0; i < TAPS; ++i) {
        float x = room[i][cursor[i]];
        damp[i] += .61f * (x - damp[i]);
        sum += damp[i];
    }
    for (u32 i = 0; i < TAPS; ++i) {
        room[i][cursor[i]] = send + .777f * (.25f * sum - damp[i]);
        if (++cursor[i] == delaySize[i]) cursor[i] = 0;
    }
    *l += .174f * (damp[0] + damp[2] - damp[4] - damp[6]);
    *r += .174f * (damp[1] + damp[3] - damp[5] - damp[7]);
}

static inline float nextClick(void) {
    if (position >= (u32)(tick * framesPerBeat + .5)) {
        int first = (tick & 3) == 0;
        clockPhase = 0;
        clockHz = (first ? 1410.f : 940.f) / rate;
        clockVolume = first ? .145f : .105f;
        ++tick;
    }
    if (clockVolume < .0001f) return 0;
    float x = clockPhase * (1 - absf(clockPhase));
    clockPhase += 2 * clockHz;
    if (clockPhase >= 1) clockPhase -= 2;
    clockVolume *= 1 - 182.f / rate;
    return 4.f * x * clockVolume;
}

API int render(u32 frames) {
    if (frames > BLOCK) return 0;
    if (!playing && !voices && silentFrames > rate * 3 / 2) return 0;
    for (u32 k = 0; k < frames; ++k) {
        float mono[TRACKS], l = 0, r = 0, send = 0;
        for (u32 i = 0; i < lanes; ++i) mono[i] = 0;
        if (playing && position < length) {
            due();
            if (click) l = r = nextClick();
        }
        for (u32 i = 0; i < voices;) {
            Voice *v = active + i;
            const Zone *z = v->zone;
            float envelope = v->age < v->sustain ? 1 : 1 - (v->age - v->sustain) * v->release;
            v->phase = wrap(z, v->phase);
            u32 j = (u32)v->phase;
            if (envelope <= 0 || j >= z->count - 1) {
                active[i] = active[--voices];
                continue;
            }
            const pcm16 *pcm = samples + z->first;
            float a = pcm[j], b = pcm[j + 1 == z->loopEnd ? z->loopStart : j + 1];
            float x = a + (b - a) * (float)(v->phase - j);
            v->lowpass += (x - v->lowpass) * v->filter;
            x = v->lowpass * v->gain * envelope * envelope * min(1, v->age * v->attack);
            if (v->lane == TRACKS) add(x, v->preview, &l, &r, &send);
            else mono[v->lane] += x;
            v->phase += v->step;
            ++v->age;
            v->gain *= v->decay;
            ++i;
        }
        for (u32 i = 0; i < lanes; ++i) {
            Level *p = levels + i, *q = targets + i;
            p->left += smoothing * (q->left - p->left);
            p->right += smoothing * (q->right - p->right);
            p->wet += smoothing * (q->wet - p->wet);
            p->drive += smoothing * (q->drive - p->drive);
            if (mono[i]) add(mono[i], *p, &l, &r, &send);
        }
        ambience(send, &l, &r);
        output[0][k] = limit(l);
        output[1][k] = limit(r);
        if (playing) {
            if (++position >= length) {
                if (looping) {
                    position = 0;
                    nextEvent = 0;
                    tick = 0;
                } else if (position >= length + tail) playing = 0;
            }
        } else if (!voices) ++silentFrames;
    }
    return 1;
}
