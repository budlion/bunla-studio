// SPDX-License-Identifier: Apache-2.0
#pragma once
#include <stdint.h>

// Studio's freestanding WebAssembly renderer has no libm imports. Evaluate
// only at an attack. The 8 kHz minimum and partial cutoff bound both domains.
#if defined(__wasm__)
static inline double bt_decay(double x) {
    // exp(x), -0.2 <= x <= 0, through x^12.
    double p=1;
    for (int n=12; n>0; --n) p=1+x*p/n;
    return p;
}

static inline void bt_sincos(double x, double *sn, double *cs) {
    // 0 <= x < 0.94 pi. Reduce to [-pi/4, pi/4] before evaluating
    // the odd and even series through orders 17 and 16 respectively.
    const double halfPi=1.5707963267948966;
    int q=(x>.5*halfPi)+(x>1.5*halfPi);
    double r=(x-q*halfPi)-q*6.123233995736766e-17;
    double z=r*r, s=1, c=1;
    for (int n=16; n>=2; n-=2) {
        s=1-z*s/(n*(n+1));
        c=1-z*c/(n*(n-1));
    }
    s*=r;
    *sn=q==0 ? s : q==1 ? c : -s;
    *cs=q==0 ? c : q==1 ? -s : -c;
}
#else
#include <math.h>
static inline double bt_decay(double x) { return exp(x); }
static inline void bt_sincos(double x, double *sn, double *cs) {
    *sn=sin(x);
    *cs=cos(x);
}
#endif

// Both hosts own their clocks. Each supplies the exact sample count up to
// the next pulse, including subdivisions, loop boundaries and tempo ramps.
typedef struct {
    // Two state values per damped resonator. No tables or allocation on the audio thread.
    struct { double previous, now, a, b; } mode[7];
    double attack, stick, stickDecay, previousNoise;
    uint32_t seed;
    int remaining, duration;
} BTStrike;

// Parameters mirror TempoRenderer in Tempo/Web/clock.js.
static inline void bt_strike(BTStrike *b, double rate, int voice, int kind, int available) {
    static const double modes[4][7][3] = {
        {{790,.53,68},{1193,.14,106},{2180,.17,158},{4266,.06,315}}, // hollow block
        {{1100,.72,185},{2200,.15,322},{3300,.05,490}}, // quartz
        {{580,.12,15},{1160,.36,17},{1167,.15,19},{1390,.09,24},
         {2328,.14,29},{3168,.09,40},{4690,.04,72}}, // beating bronze partials
        {{408,.17,130},{1625,.29,214},{2388,.16,295},{3440,.11,415},{4850,.04,490}}
    };
    static const double accent[]={1.32,1.5,1.25,1.18}, lengths[]={.108,.045,.42,.065};
    static const double rise[]={.00031,.00020,.00050,.00013};
    static const double attack[]={.17,.018,.07,.41}, decay[]={530,1250,840,675};
    double pitch=kind==2?accent[voice]:kind==3?.86:1;
    int frames=(int)(rate*lengths[voice]+.5);
    b->duration=b->remaining=available<frames ? available : frames;
    b->attack=1/(rise[voice]*rate);
    b->seed=123456789u;
    b->previousNoise=0;
    b->stick=attack[voice];
    b->stickDecay=bt_decay(-decay[voice]/rate);
    for (int i=0; i<7; i++) {
        const double *m=modes[voice][i];
        double hz=m[0]*pitch;
        b->mode[i].now=0;
        if (!hz || hz>=rate*.47) {
            b->mode[i].a=b->mode[i].b=b->mode[i].previous=0;
            continue;
        }
        double angle=6.283185307179586*hz/rate;
        double r=bt_decay(-m[2]*(kind==3?1.3:1)/rate);
        double sn,cs;
        bt_sincos(angle,&sn,&cs);
        b->mode[i].a=2*r*cs;
        b->mode[i].b=r*r;
        b->mode[i].previous=-m[1]*sn/r;
    }
}

static inline double bt_sample_strike(BTStrike *b, double rate) {
    double body=0;
    for (int i=0; i<7; i++) {
        double now=b->mode[i].now;
        body+=now;
        b->mode[i].now=b->mode[i].a*now-b->mode[i].b*b->mode[i].previous;
        b->mode[i].previous=now;
    }
    // A very brief high-passed stick impact. Native and Web use the same seed.
    b->seed=1664525u*b->seed+1013904223u;
    double noise=(double)b->seed/4294967296.;
    body+=b->stick*(noise-b->previousNoise);
    b->previousNoise=noise;
    b->stick*=b->stickDecay;
    double onset=(b->duration-b->remaining)*b->attack;
    double release=(b->remaining-1)/(rate*.003);
    b->remaining--;
    return body*(onset<1 ? onset : 1)*(release<1 ? release : 1);
}
