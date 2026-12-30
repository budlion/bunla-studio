// Offline regression tests for the C clock. No sound device or wall clock.
#include "TempoDSP.h"
#include <math.h>
#include <stdio.h>
#include <stdlib.h>

#define CHECK(expr) do { \
    if (!(expr)) { \
        fprintf(stderr, "%s:%d: failed: %s\n", __FILE__, __LINE__, #expr); \
        exit(EXIT_FAILURE); \
    } \
} while (0)

static BTConfig regular(int bpm) {
    return (BTConfig){
        .bpm=bpm, .length=4, .playBars=1, .revision=1,
        .volume=0.8, .accentGain=1, .normalGain=1, .subGain=1,
        .count=4, .pulses={{0,0,2}, {1,1,1}, {2,2,1}, {3,3,1}}
    };
}

// Measure the actual waveform. Each attack starts at zero, so the first
// nonzero sample is one frame after the scheduled edge. Compute the reference
// for each beat independently to catch drift from rounded sample intervals.
static void long_render(int rate, int bpm) {
    BTClock *clock=bt_create(rate);
    BTConfig c=regular(bpm);
    CHECK(bt_start(clock, &c));
    const int sizes[]={127, 256, 511, 480, 1024, 193};
    const int frames=rate*60*30;
    float block[1024];
    int rendered=0, beats=0, last=-rate, max_error=0;
    unsigned block_index=0;
    while (rendered < frames) {
        int count=sizes[block_index++ % (sizeof sizes / sizeof sizes[0])];
        if (count > frames-rendered) count=frames-rendered;
        bt_render(clock, block, count);
        for (int i=0; i<count; ++i) {
            CHECK(fabsf(block[i]) <= 1);
            if (block[i] == 0) continue;
            int sample=rendered+i;
            if (sample-last > rate/20) {
                int ref=(int)llround((double)beats*60*rate/bpm);
                int error=abs(sample-1-ref);
                if (error > max_error) max_error=error;
                if (error > 1) {
                    fprintf(stderr, "%d Hz %d BPM beat %d: edge %d, expected %d\n",
                            rate, bpm, beats, sample-1, ref);
                    exit(EXIT_FAILURE);
                }
                ++beats;
            }
            last=sample;
        }
        rendered+=count;
    }
    BTStatus s=bt_status(clock);
    CHECK(beats == bpm*30);
    CHECK(s.bar == beats/4-1 && s.index == 3 && s.bpm == bpm);
    CHECK(s.seconds == 1800 && !s.finished);
    printf("PASS %d Hz %d BPM: 30 min, %d onsets, max error %d samples\n",
           rate, bpm, beats, max_error);
    bt_destroy(clock);
}

// For a single expected pulse, check for a prompt attack or absolute silence
// across every sample, including the end of the preceding click's envelope.
static void pulse(BTClock *clock, int frames, bool audible) {
    float block[256];
    int first=-1;
    for (int n=0; n<frames;) {
        int count=frames-n < 256 ? frames-n : 256;
        bt_render(clock, block, count);
        for (int i=0; i<count; ++i) {
            CHECK(fabsf(block[i]) <= 1);
            if (block[i] != 0 && first < 0) first=n+i;
        }
        n+=count;
    }
    if (audible) CHECK(first >= 0 && first <= 2);
    else CHECK(first == -1);
}

static void rest_and_preview(int rate) {
    BTClock *clock=bt_create(rate);
    // Compound time: six slots in two BPM units. Mute slots 2 & 3.
    BTConfig c=regular(120);
    c.length=2;
    c.count=6;
    c.preview=true;
    c.voice=2;
    for (int i=0; i<6; ++i)
        c.pulses[i]=(BTPulse){i/3.0, i, i==0 ? 2 : i==2 || i==3 ? 0 : 3};
    CHECK(bt_start(clock, &c));
    for (int i=0; i<6; ++i) {
        pulse(clock, rate/6, i!=2 && i!=3);
        BTStatus s=bt_status(clock);
        CHECK(s.index == i && s.bar == 0 && !s.quiet);
    }
    pulse(clock, 1, false);
    CHECK(bt_status(clock).finished);
    pulse(clock, rate, false);
    CHECK(bt_status(clock).seconds == 1);
    CHECK(bt_start(clock, &c));
    CHECK(!bt_status(clock).finished && bt_status(clock).seconds == 0);
    pulse(clock, rate/6, true);
    bt_destroy(clock);
}

static void gap_and_ramp(int rate) {
    BTClock *clock=bt_create(rate);
    BTConfig c=regular(96);
    c.playBars=2;
    c.quietBars=1;
    c.rampEvery=2;
    c.rampStep=12;
    c.rampTarget=115;
    CHECK(bt_start(clock, &c));
    const int speeds[]={96,96,108,108,115,115,115};
    double position=0;
    int frames=0;
    for (int bar=0; bar<7; ++bar) {
        bool quiet=bar==2 || bar==5;
        for (int i=0; i<4; ++i) {
            position+=60.0*rate/speeds[bar];
            int edge=(int)llround(position);
            pulse(clock, edge-frames, !quiet);
            frames=edge;
            BTStatus s=bt_status(clock);
            CHECK(s.bar == bar && s.index == i && s.quiet == quiet);
            CHECK(s.bpm == speeds[bar]);
        }
    }
    bt_destroy(clock);
}

static void pending_update(int rate) {
    BTClock *clock=bt_create(rate);
    BTConfig c=regular(120);
    CHECK(bt_start(clock, &c));
    pulse(clock, rate/2, true);
    BTConfig future=regular(96);
    future.revision=2;
    future.length=future.count=3;
    future.pulses[1].kind=0;
    CHECK(bt_update(clock, &future));
    // A second queued edit supersedes the first, still at the next bar.
    future.revision=3;
    future.bpm=60;
    CHECK(bt_update(clock, &future));
    for (int i=1; i<4; ++i) {
        pulse(clock, rate/2, true);
        BTStatus s=bt_status(clock);
        CHECK(s.bar == 0 && s.index == i && s.revision == 1 && s.bpm == 120);
    }
    for (int i=0; i<3; ++i) {
        pulse(clock, rate, i!=1);
        BTStatus s=bt_status(clock);
        CHECK(s.bar == 1 && s.index == i && s.revision == 3 && s.bpm == 60);
    }
    // Immediate adjustment changes gain and speed without installing c's
    // original four-beat meter or revision.
    c.volume=0;
    CHECK(bt_adjust(clock, &c));
    for (int i=0; i<3; ++i) {
        pulse(clock, rate/2, false);
        BTStatus s=bt_status(clock);
        CHECK(s.bar == 2 && s.index == i && s.revision == 3 && s.bpm == 120);
    }
    c.volume=1;
    CHECK(bt_adjust(clock, &c));
    pulse(clock, rate/2, true);
    CHECK(bt_status(clock).bar == 3 && bt_status(clock).index == 0);
    bt_destroy(clock);
}

static void custom_meter(int rate) {
    BTClock *clock=bt_create(rate);
    BTConfig c=regular(120);
    c.length=32;
    c.count=128;
    for (int i=0; i<c.count; ++i)
        c.pulses[i]=(BTPulse){i/4.0, i/4, i%4 ? 3 : 2};
    CHECK(bt_start(clock, &c));
    BTConfig next=regular(120);
    next.length=next.count=1;
    next.revision=2;
    int frames=0;
    for (int i=0; i<c.count; ++i) {
        if (i==64) CHECK(bt_update(clock, &next));
        int end=(int)llround((i+1)*rate/8.0);
        pulse(clock, end-frames, true);
        frames=end;
        BTStatus s=bt_status(clock);
        CHECK(s.bar==0 && s.index==i/4 && s.revision==1);
    }
    for (int i=1; i<=2; ++i) {
        pulse(clock, rate/2, true);
        BTStatus s=bt_status(clock);
        CHECK(s.bar==i && s.index==0 && s.revision==2);
    }
    bt_destroy(clock);
}

static void invalid_inputs(void) {
    CHECK(!bt_create(0) && !bt_create(7999) && !bt_create(384001));
    CHECK(!bt_create(NAN) && !bt_create(INFINITY));
    BTConfig good=regular(96);
    BTClock *clock=bt_create(48000);
    CHECK(clock && !bt_start(NULL, &good) && !bt_start(clock, NULL));
    CHECK(!bt_update(clock, &good) && !bt_adjust(clock, &good));
    CHECK(bt_status(NULL).finished);
    pulse(NULL, 32, false);
    pulse(clock, 32, false);
    CHECK(bt_start(clock, &good));
#define REJECT(field, value) do { \
    BTConfig bad=good; \
    bad.field=(value); \
    CHECK(!bt_start(clock, &bad)); \
    CHECK(!bt_update(clock, &bad)); \
    CHECK(!bt_adjust(clock, &bad)); \
} while (0)
    REJECT(bpm, 39); REJECT(bpm, 209);
    REJECT(count, 0); REJECT(count, 129);
    REJECT(length, 0); REJECT(length, 33);
    REJECT(voice, -1); REJECT(voice, 4);
    REJECT(volume, NAN); REJECT(normalGain, -0.01);
    REJECT(accentGain, INFINITY); REJECT(subGain, 1.01);
    REJECT(playBars, 0); REJECT(quietBars, 33);
    REJECT(rampEvery, 65); REJECT(rampEvery, 2); // missing target and step
    REJECT(pulses[0].phase, 0.25); REJECT(pulses[1].phase, NAN);
    REJECT(pulses[1].phase, 0.001); REJECT(pulses[2].phase, 1);
    REJECT(pulses[3].phase, 4); REJECT(pulses[0].index, -1); REJECT(pulses[0].index, 32);
    REJECT(pulses[1].kind, -1); REJECT(pulses[2].kind, 4);
#undef REJECT
    float sentinel=1;
    bt_render(clock, NULL, 1);
    bt_render(clock, &sentinel, -1);
    CHECK(sentinel == 1 && bt_status(clock).seconds == 0);
    pulse(clock, 512, true);
    CHECK(bt_status(clock).bpm == 96);
    bt_destroy(clock);
}

int main(void) {
    invalid_inputs();
    puts("PASS invalid inputs, idle silence");
    const int rates[]={44100,48000}, bpms[]={40,96,208};
    for (int i=0; i<2; ++i) {
        int rate=rates[i];
        rest_and_preview(rate);
        gap_and_ramp(rate);
        pending_update(rate);
        custom_meter(rate);
        printf("PASS %d Hz: 128 pulses across 32 beats, then one beat per bar\n", rate);
        printf("PASS %d Hz: rests, preview, gaps, ramp, pending edits, gain\n", rate);
        for (int j=0; j<3; ++j) long_render(rate, bpms[j]);
    }
    return EXIT_SUCCESS;
}
