#include "TempoDSP.h"
#include <stdatomic.h>
#include <math.h>
#include <stdlib.h>

// Main thread publishes commands via a bounded single-producer/single-consumer
// queue. The audio callback never waits, allocates, or calls the UI.
enum { CAP = 64 };
typedef struct { BTConfig value; bool full; } Command;
struct BTClock {
    double rate, edge, frequency, ratio, anchor, offset;
    int anchorBpm;
    int64_t frame;
    int index, next, bar, cycle, remaining, duration, kind;
    bool pending, quiet, started, finished;
    BTConfig active, future;
    Command messages[CAP];
    _Atomic unsigned read, write;
    // The audio and UI threads each own one private buffer. The third
    // is exchanged atomically, so neither reader nor writer needs to spin.
    unsigned readIndex, writeIndex;
    atomic_uint shared;
    BTStatus slots[3];
};

static bool gain(double x) { return x >= 0 && x <= 1; }

static bool valid(const BTConfig *c) {
    if (!c || c->bpm < 40 || c->bpm > 208 || c->length < 1 || c->length > 12 ||
        c->count < 1 || c->count > 48 || c->voice < 0 || c->voice > 3 ||
        c->playBars < 1 || c->playBars > 32 || c->quietBars < 0 || c->quietBars > 32 ||
        c->rampEvery < 0 || c->rampEvery > 64 ||
        (c->rampEvery && (c->rampTarget < 40 || c->rampTarget > 208 ||
                          c->rampStep < 1 || c->rampStep > 24)) ||
        !gain(c->volume) || !gain(c->accentGain) || !gain(c->normalGain) ||
        !gain(c->subGain) || c->pulses[0].phase != 0) return false;
    for (int i=0; i<c->count; i++) {
        BTPulse p = c->pulses[i];
        if (!isfinite(p.phase) || p.kind<0 || p.kind>3 || p.index<0 || p.index>=12 ||
            c->length - p.phase < .01 ||
            (i && p.phase - c->pulses[i-1].phase < .01)) return false;
    }
    return true;
}

BTClock *bt_create(double rate) {
    if (!(rate >= 8000 && rate <= 384000)) return NULL;
    BTClock *b = calloc(1,sizeof(*b));
    if (b) {
        b->rate=rate;
        b->writeIndex=2;
        atomic_init(&b->shared,1);
        atomic_init(&b->read,0);
        atomic_init(&b->write,0);
    }
    return b;
}
void bt_destroy(BTClock *b) { free(b); }

enum { BT_SLOT_MASK=3u, BT_DIRTY=4u };
static void publish(BTClock *c) {
    c->slots[c->writeIndex]=(BTStatus){c->bar,c->index,c->active.bpm,c->active.revision,
        c->frame/c->rate,c->quiet,c->finished};
    c->writeIndex = atomic_exchange_explicit(&c->shared, c->writeIndex | BT_DIRTY,
                                             memory_order_acq_rel) &
                    BT_SLOT_MASK;
}

/* Control thread only. */
BTStatus bt_status(BTClock *c) {
    if (!c) return (BTStatus){.index=-1,.finished=true};
    if (atomic_load_explicit(&c->shared, memory_order_acquire) & BT_DIRTY)
        c->readIndex =
            atomic_exchange_explicit(&c->shared, c->readIndex, memory_order_acq_rel) &
            BT_SLOT_MASK;
    return c->slots[c->readIndex];
}

// Call only before connecting to the audio device, or after the callback stops.
bool bt_start(BTClock *b,const BTConfig *c) {
    if (!b || !valid(c)) return false;
    b->active=*c; b->frame=0; b->index=-1; b->edge=0;
    b->read=0; b->write=0;
    b->next=b->bar=b->cycle=b->remaining=0;
    b->pending=b->finished=b->quiet=false;
    b->started=true;
    publish(b);
    return true;
}

static bool push(BTClock *b,const BTConfig *c,bool full) {
    if (!b || !b->started || !valid(c)) return false;
    unsigned i=b->write, next=(i+1)%CAP;
    if (next==b->read) return false;
    b->messages[i]=(Command){*c,full};
    b->write=next;
    return true;
}
bool bt_update(BTClock *b,const BTConfig *c) { return push(b,c,true); }
bool bt_adjust(BTClock *b,const BTConfig *c) { return push(b,c,false); }

static void adjust(BTConfig *out,const BTConfig *in) {
    out->bpm=in->bpm; out->volume=in->volume;
    out->normalGain=in->normalGain; out->accentGain=in->accentGain; out->subGain=in->subGain;
}
static void receive(BTClock *b) {
    unsigned stop=b->write, i=b->read;
    for (;i!=stop;i=(i+1)%CAP) {
        const Command *cmd=b->messages+i;
        if (cmd->full) { b->future=cmd->value; b->pending=true; }
        else {
            adjust(&b->active,&cmd->value);
            if (b->pending) adjust(&b->future,&cmd->value);
        }
    }
    b->read=stop;
}

static void pulse(BTClock *b) {
    BTConfig *c=&b->active;
    if (b->next==c->count) {
        if (c->preview) { b->finished=true; return; }
        b->bar++; b->cycle++; b->next=0;
        if (b->pending) { *c=b->future; b->pending=false; b->cycle=0; }
        if (b->cycle && c->rampEvery && b->cycle%c->rampEvery==0 && c->bpm<c->rampTarget) {
            c->bpm+=c->rampStep;
            if (c->bpm>c->rampTarget) c->bpm=c->rampTarget;
        }
        b->quiet=b->cycle%(c->playBars+c->quietBars)>=c->playBars;
    }
    BTPulse p=c->pulses[b->next++];
    double end=b->next<c->count ? c->pulses[b->next].phase : c->length;
    b->index=p.index;
    // Match Web/clock.js. Never accumulate rounded subdivision lengths.
    if (b->next==1 || b->anchorBpm!=c->bpm) {
        b->anchor=b->edge;
        b->anchorBpm=c->bpm;
        b->offset=p.phase;
    }
    b->edge=b->anchor+(end-b->offset)*b->rate*60/c->bpm;
    b->remaining=0; b->kind=p.kind;
    if (b->quiet || !p.kind) return;
    static const double hz[]={860,1240,1380,610}, ratio[]={1.52,2,2.71,2.16}, len[]={.062,.062,.17,.032};
    b->frequency=hz[c->voice]*(p.kind==2?1.28:p.kind==3?.81:1);
    b->ratio=ratio[c->voice];
    b->duration=b->remaining=(int)fmin(round(b->edge)-b->frame,round(b->rate*len[c->voice]));
}

void bt_render(BTClock *b,float *out,int32_t frames) {
    if (!out || frames<=0) return;
    if (!b || !b->started) { for (int i=0;i<frames;i++)out[i]=0; return; }
    receive(b);
    const BTConfig *c=&b->active;
    for (int i=0;i<frames;i++) {
        out[i]=0;
        if (b->finished) continue;
        if (b->frame>=llround(b->edge)) pulse(b);
        if (b->finished) continue;
        if (b->remaining>0) {
            double t=(b->duration-b->remaining)/b->rate;
            double phase=6.283185307179586*t*b->frequency;
            double a=c->voice==0?phase*(1-1.9*t):phase;
            double env=fmin(1,t*1800)*exp(-7*(1-(double)b->remaining/b->duration));
            double gain=b->kind==2?c->accentGain:b->kind==1?.68*c->normalGain:.42*c->subGain;
            out[i]=(float)(.42*c->volume*gain*env*(sin(a)+.32*sin(b->ratio*phase)));
            b->remaining--;
        }
        b->frame++;
    }
    publish(b);
}
