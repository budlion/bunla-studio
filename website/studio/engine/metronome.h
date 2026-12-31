// SPDX-License-Identifier: Apache-2.0
#include "../../../Tempo/Engine/TempoStrike.h"

// Tempo monitor. Pulse locations always use the transport's absolute frame,
// including sub-beats within a ramp. No separate timer or accumulated delay.
static int click, clickVoice, division, accents[4] = {2, 1, 1, 1};
static float clickGain = .7f;
static u32 quarter, slot, pulseAt;
static BTStrike pulse;
static double pulseLevel;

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
    pulse.remaining = 0;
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

static inline float nextClick(void) {
    if (position == pulseAt) {
        int kind = accents[quarter & 3];
        if (kind && slot) kind = 3;
        nextPulse();
        pulse.remaining = 0;
        if (!kind) return 0;
        pulseLevel = .59 * (kind == 2 ? 1 : kind == 3 ? .42 : .68);
        bt_strike(&pulse, rate, clickVoice, kind, (int)(pulseAt - position));
    }
    if (pulse.remaining <= 0) return 0;
    return (float)(clickGain * pulseLevel * bt_sample_strike(&pulse, rate));
}
