// SPDX-License-Identifier: Apache-2.0
// Match tempo.js. Absolute quarter boundaries also drive the metronome.
// A constant score needs neither table.
#define BARS 64
static double tempo[3*BARS+1], currentBeat;
static u32 ticks[4*BARS+1], bars, bar;
API void *tempo_ptr(void) { return tempo; }
API void *ticks_ptr(void) { return ticks; }

static inline u32 nextTick(u32 frame) {
    if (!bars) return (u32)__builtin_ceil((frame-.5)/framesPerBeat);
    u32 lo=0,hi=4*bars;
    while (lo<hi) {
        u32 mid=(lo+hi)>>1;
        if (ticks[mid]<frame) lo=mid+1;
        else hi=mid;
    }
    return lo;
}

// expm1(x)/x for |x| <= log(220/40). Reduce the interval by eight
// and apply the doubling identity three times without losing small ramps.
static inline double rampRatio(double x) {
    double z=x*.125;
    double r=1+z*(.5+z*(1./6+z*(1./24+z*(1./120+z*(1./720+z*(1./5040+
        z*(1./40320+z*(1./362880+z/3628800))))))));
    r*=1+.5*z*r;
    r*=1+z*r;
    return r*(1+2*z*r);
}
static inline double beatInBar(u32 i,double frame) {
    const double *p=tempo+3*i;
    double t=frame-p[0], q=t*p[1];
    return 4*i+(p[2] ? q*rampRatio(t*p[2]) : q);
}

// Compute the beat once per frame, shared by every automated lane and
// the live monitor. Seeking advances at most 63 rows. Looping resets it.
static inline void advanceClock(void) {
    u32 frame=position<length ? position : length-excerpt;
    if (frame<ticks[4*bar]) bar=0;
    while (bar+1<bars && frame>=ticks[4*bar+4]) ++bar;
    currentBeat=beatInBar(bar,frame);
}
