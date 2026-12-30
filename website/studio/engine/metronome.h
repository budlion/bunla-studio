// SPDX-License-Identifier: Apache-2.0
// Tempo monitor. Pulse locations always use the transport's absolute frame,
// including sub-beats within a ramp. No separate timer or accumulated delay.
static int click, clickVoice, division, accents[4] = {2, 1, 1, 1};
static float clickGain = .7f;
static u32 quarter, slot, pulseAt;
static struct {
    u32 age, length;
    float frequency, ratio, level, decay;
    int wood;
} pulse;

static inline u32 slots(void) { return division == 4 ? 2 : division + 1; }

static inline u32 pulseFrame(void) {
    double beat = quarter + (division == 4 ? .75 * slot : (double)slot / slots());
    if (!bars) return (u32)(beat * framesPerBeat + .5);
    if (quarter >= 4 * bars) return length;
    if (!slot) return ticks[quarter];
    // Find the nearest sample by inverting the existing beat clock. The
    // half-frame test keeps subdivisions on their own absolute boundaries,
    // even when a bar accelerates from 40 to 220 BPM.
    u32 lo = ticks[quarter], hi = ticks[quarter+1];
    while (lo < hi) {
        u32 mid = (lo + hi) >> 1;
        if (beatInBar(quarter / 4, mid + .5) <= beat) lo = mid + 1;
        else hi = mid;
    }
    return lo;
}

static inline void nextPulse(void) {
    if (++slot == slots()) {
        slot = 0;
        ++quarter;
    }
    pulseAt = pulseFrame();
}

static inline void seekClick(void) {
    pulse.length = 0;
    if (!click || position >= length) return;
    quarter = nextTick(position);
    slot = 0;
    // On a seek or a live subdivision edit the very next pulse may still
    // belong to the previous quarter. Never retrigger a passed attack.
    if (quarter && division) --quarter;
    pulseAt = pulseFrame();
    while (pulseAt < position) nextPulse();
}

API void metronome(int enabled) {
    if (click == enabled) return;
    click = enabled;
    if (playing) seekClick();
}

API void click_settings(int voice, int subdiv, float gain, int a, int b, int c, int d) {
    clickVoice = clamp(voice, 0, 3);
    clickGain = gain > 0 ? min(gain, 1) : 0;
    accents[0] = clamp(a, 0, 2);
    accents[1] = clamp(b, 0, 2);
    accents[2] = clamp(c, 0, 2);
    accents[3] = clamp(d, 0, 2);
    int next = clamp(subdiv, 0, 4);
    if (division != next) {
        division = next;
        if (playing) seekClick();
    }
}

// Match Tempo/Web/clock.js. Fold cycles into [-pi/2, pi/2] so the WASM
// renderer can synthesize both partials without libm imports.
static inline float clickSine(float cycles) {
    float x = cycles - __builtin_floorf(cycles + .5f);
    if (x > .25f) x = .5f - x;
    if (x < -.25f) x = -.5f - x;
    x *= 6.283185307f;
    float y = x*x;
    return x * (1 + y * (-1.f/6 + y * (1.f/120 + y * (-1.f/5040 + y/362880))));
}

static inline float nextClick(void) {
    if (position == pulseAt) {
        static const float hz[] = {860, 1240, 1380, 610};
        static const float ratio[] = {1.52f, 2, 2.71f, 2.16f};
        static const float seconds[] = {.062f, .062f, .17f, .032f};
        int kind = accents[quarter & 3];
        if (kind && slot) kind = 3;
        nextPulse();
        pulse.length = 0;
        if (!kind) return 0;
        pulse.age = 0;
        pulse.wood = clickVoice == 0;
        pulse.frequency = hz[clickVoice] * (kind == 2 ? 1.28f : kind == 3 ? .81f : 1);
        pulse.ratio = ratio[clickVoice];
        pulse.level = .42f * (kind == 2 ? 1 : kind == 3 ? .42f : .68f);
        pulse.length = (u32)(rate * seconds[clickVoice] + .5f);
        if (pulse.length > pulseAt - position) pulse.length = pulseAt - position;
        // Per-sample multiplier for exp(-7t) over this pulse's lifetime.
        double x = -7. / pulse.length;
        pulse.decay = (float)(1 + x * (1 + x * (.5 + x / 6)));
    }
    if (pulse.age >= pulse.length) return 0;
    float t = (float)pulse.age++ / rate;
    float cycles = t * pulse.frequency;
    float env = min(1, t * 1800) * pulse.level;
    pulse.level *= pulse.decay;
    return clickGain * env * (clickSine(pulse.wood ? cycles * (1 - 1.9f*t) : cycles)
        + .32f * clickSine(pulse.ratio * cycles));
}
