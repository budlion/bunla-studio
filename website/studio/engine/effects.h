// SPDX-License-Identifier: Apache-2.0
// Packed by engine.js before transmission. The last strip is for the selected
// instrument, independent of sequencer mute, solo and the track's existing take.
#define MONITOR TRACKS
#define STRIPS (TRACKS + 1)
#define LEGACY_PEDALS 12
#define PEDALS 16
#define RING 21632
#define BOARD_RING (RING*LEGACY_PEDALS/PEDALS)
#define PREDELAY 23041

enum { THRU, GATE, COMP, WAH, OVERDRIVE, DISTORTION, FUZZ, AMP, EQ, CHORUS,
       FLANGER, TREMOLO, DELAY_FX, REVERB, BLEND };
typedef struct { float b0,b1,b2,a1,a2; } Filter;
typedef struct { float enabled; Filter filter[3]; } Equalizer;
typedef struct { float from, gain; } Wire;
typedef struct {
    float kind, p[8], tag, count;
    union {
        Wire inputs[LEGACY_PEDALS+1];
        struct { Wire ports[2]; float pad; Equalizer eq; } board;
    };
    float highTag, bypass, reserved;
} Node;
typedef struct {
    float level, sendB, ducking, sidechain, source;
    Equalizer eq;
    float count, monitorSpeed, board;
    Node nodes[PEDALS];
} Strip;
typedef struct { float custom, level, damping, predelay, gain[TAPS]; } Hall;
typedef struct {
    float enabled, gain, knee, slope, ceiling;
    Equalizer eq;
    float tail, reserved[2];
    Hall hall[2];
} Buses;
_Static_assert(sizeof(Strip) == 664*sizeof(float), "check STRIP in core.js");
_Static_assert(sizeof(Buses) == 48*sizeof(float), "check BUSES in core.js");

typedef struct { double d1, d2; } History;
typedef struct {
    float low, high, env, filter, prev, phase, sum, damping[4];
    u32 hold, pos, written, partial, head[4];
    float kind;
    u32 tag;
    union { History eq[3]; float coefficients[8]; };
    float wet;
    u32 steps;
} Stage;
typedef struct {
    Stage stages[PEDALS];
    u32 slot[PEDALS];
    History eq[3];
    float envelope, sendB, level;
    u32 remaining, board;
} Path;
typedef struct {
    float line[13][16384], dark[TAPS], pre[PREDELAY], level, damping, gain[TAPS];
    u32 cursor[TAPS], position, oldDelay, delay, remaining;
    float blend;
    float dc, phase[2], delta[2];
    u32 head;
    int custom, configured;
} Room;

static Strip strip[STRIPS], cueStrip;
static Buses buses;
static Path path[STRIPS];
static Room halls[2];
// The two insert types are exclusive per strip. Repartition the same pool
// for a 16-node board without growing the AudioWorklet's existing heap.
static float ring[STRIPS][LEGACY_PEDALS*RING];
static History masterEq[2][3];
static float peaks[TRACKS+2], envelope, reduction;
static u32 sources, monitorIndex;
static int monitoring;
static float timeScale;
static u32 delays[24];
static u32 echoStride, roomStride, roomLength[4];
API void *cue_ptr(void) { return &cueStrip; }
API void *strips_ptr(void) { return strip; }
API void *buses_ptr(void) { return &buses; }
API void *meters_ptr(void) { return peaks; }

static inline float clip(float x, float a, float b) { return x < a ? a : x > b ? b : x; }
static inline float peak(float x, float y) {
    x = absf(x); y = absf(y);
    return x > y ? x : y;
}

// x in (0,1], exponent in [0,1]. Split off the binary exponent, then
// approximate log and exp on a single octave without a libm host import.
static inline float curve(float x, float exponent) {
    union { float f; u32 u; } v = {.f = x};
    int octave = (v.u >> 23) - 127;
    v.u = (v.u & 0x7fffff) | (127u<<23);
    float a = (v.f-1)/(v.f+1), b = a*a;
    float y = exponent*(octave+2.88539008f*a*(1+b*(.3333333f+b*(.2f+b*.1428571f))));
    float floor = __builtin_floorf(y), u = (y-floor)*.69314718f;
    v.u = (u32)(127+(int)floor)<<23;
    return v.f*(1+u*(1+u*(.5f+u*(.1666667f+u*(.04166667f+u*.00833333f)))));
}
static inline float saturate(float x) {
    x = clip(x,-4,4);
    float t = x*x;
    return x*(135135+t*(17325+t*(378+t)))/(135135+t*(62370+t*(3150+28*t)));
}
static inline float sine(Stage *s, float delta) {
    float x = s->phase;
    s->phase = x+delta;
    if (s->phase >= .5f) s->phase -= 1;
    float a = 8*x*(1-2*absf(x));
    return a*(.775f+.225f*absf(a));
}
static inline float equalize(float value, const Equalizer *eq, History *h) {
    if (!eq->enabled) return value;
    double x = value;
    for (int j=0;j<3;j++) {
        const Filter *f = eq->filter+j;
        double y = x*f->b0+h[j].d1;
        h[j].d1 = x*f->b1 - y*f->a1 + h[j].d2;
        h[j].d2 = x*f->b2 - y*f->a2;
        x = y;
    }
    return (float)x;
}

// Each node owns a fixed ring. Only long delays need a lower internal
// sample rate. Average each group of writes and interpolate the read point
// at the output rate. No memory growth even with 24 x 12 delay pedals.
static inline float echo(float x, const float *p, Stage *s, float *buf, int fixed) {
    u32 stride = fixed ? echoStride : 1;
    float lag;
    if (fixed) {
        if (!s->filter) s->filter = p[3];
        s->filter += .001f*timeScale*(p[3]-s->filter);
        lag = (s->filter-s->partial)/stride;
    } else {
        lag = p[3]+p[1]*sine(s,p[0]);
    }
    float position = s->pos+RING-lag;
    u32 index = (u32)position;
    float frac = position-index;
    if (index >= RING) index -= RING;
    u32 next = index+1 == RING ? 0 : index+1;
    float a = index < s->written ? buf[index] : 0;
    float b = next < s->written ? buf[next] : 0;
    float delayed = a+(b-a)*frac;
    s->high += min(1,.58f*timeScale)*(delayed-s->high);
    s->sum += x+s->high*p[4];
    if (++s->partial == stride) {
        buf[s->pos] = s->sum/stride;
        if (++s->pos == RING) s->pos = 0;
        if (s->written < RING) ++s->written;
        s->sum = 0;
        s->partial = 0;
    }
    return x*p[5]+delayed*p[2];
}

// Guitar.swift's four-line reflection matrix with rate-scaled taps.
static inline float pedalRoom(float x, const float *p, Stage *s, float *buf) {
    s->sum += x;
    if (++s->partial == roomStride) {
        u32 offset = 0;
        float sum = 0;
        for (u32 i=0;i<4;i++) {
            float y = s->written < roomLength[i] ? 0 : buf[offset+s->head[i]];
            s->damping[i] += p[1]*(y-s->damping[i]);
            sum += s->damping[i];
            offset += roomLength[i];
        }
        sum *= .5f;
        offset = 0;
        for (u32 i=0;i<4;i++) {
            buf[offset+s->head[i]] = s->sum/roomStride+(sum-s->damping[i])*p[0];
            if (++s->head[i] == roomLength[i]) s->head[i] = 0;
            offset += roomLength[i];
        }
        if (s->written < RING) ++s->written;
        s->prev = .47f*sum;
        s->partial = 0;
        s->sum = 0;
    }
    return x*(1-.5f*p[2])+s->prev*p[2];
}

static inline float compress(float x, const float *p, Stage *s) {
    s->env += (absf(x)-s->env)*(absf(x)>s->env?p[1]:p[4]);
    return x*p[2]*(s->env>p[0]?curve(p[0]/s->env,p[3]):1);
}

static inline float effect(float x, const Node *n, Stage *s, float *buf) {
    const float *p = n->p;
    const int kind = (int)n->kind;
    switch (kind) {
        case GATE:
            if (absf(x)>p[0]) s->hold = (u32)p[1];
            if (s->hold) { --s->hold; s->env = min(1,s->env+p[3]); }
            else s->env = clip(s->env-p[2],0,1);
            return x*s->env;
        case COMP: return compress(x,p,s);
        case EQ:
            s->low += p[3]*(x-s->low);
            s->high += p[4]*(x-s->high);
            return s->low*p[0]+(s->high-s->low)*p[1]+(x-s->high)*p[2];
        case OVERDRIVE: case DISTORTION: case AMP: case FUZZ: {
            s->low += p[1]*(x-s->low);
            float v = (x-s->low*(kind==OVERDRIVE ? .74f : 1))*p[0];
            float y = kind==DISTORTION ? clip(v,-.94f,.94f) :
                kind==FUZZ ? clip(v+p[4],-1,1)-p[4] : saturate(v+p[4])-saturate(p[4]);
            s->high += p[2]*(y-s->high);
            s->filter += p[2]*(s->high-s->filter);
            float out = kind==AMP?s->filter:s->high;
            s->prev += p[5]*(out-s->prev);
            return (out-s->prev)*p[3];
        }
        case WAH: {
            float f = min(.67f,(.186f+.15f*p[1]*sine(s,p[0]))*p[3]);
            s->low += f*s->high;
            s->high += f*(x-s->low-p[2]*s->high);
            return x*.25f+s->high*.78f;
        }
        case TREMOLO: return x*(1-p[1]*(1+clip(sine(s,p[0])*p[2],-1,1)));
        case CHORUS: case FLANGER: case DELAY_FX: return echo(x,p,s,buf,kind==DELAY_FX);
        case REVERB: return pedalRoom(x,p,s,buf);
        default: return x;
    }
}

#include "board.h"

static inline float processStrip(float x, u32 lane) {
    Strip *f = strip+lane;
    Path *state = path+lane;
    if (x) state->remaining = rate*9;
    else if (!state->remaining) return 0;
    else --state->remaining;
    if (f->count) {
        float samples[PEDALS+1];
        samples[0] = x;
        for (u32 i=0;i<(u32)f->count;i++) {
            const Node *node = f->nodes+i;
            float y = 0;
            if (f->board) {
                y = samples[(u32)node->board.ports[0].from];
                if (node->kind) {
                    u32 slot = state->slot[i];
                    float b = samples[(u32)node->board.ports[1].from];
                    y = boardEffect(y,b,node,state->stages+slot,ring[lane]+slot*BOARD_RING);
                }
            } else {
                for (u32 j=0;j<(u32)node->count;j++) {
                    const Wire *edge = node->inputs+j;
                    y += samples[(u32)edge->from]*edge->gain;
                }
                if (node->kind && i<LEGACY_PEDALS) {
                    u32 slot = state->slot[i];
                    y = effect(y,node,state->stages+slot,ring[lane]+slot*RING);
                }
            }
            // Keep extreme legal combinations of +12 dB fan-ins finite.
            x = samples[i+1] = clip(y,-128,128);
        }
    }
    state->level += smoothing*(f->level-state->level);
    return equalize(x*state->level,&f->eq,state->eq);
}

static inline float duck(float x, u32 lane, const float *source) {
    const Strip *f = strip+lane;
    if (!f->sidechain || !f->ducking) return x;
    u32 key = (u32)f->sidechain-1;
    float amp = key < lanes ? source[key] : 0;
    if (monitoring && monitorIndex == key) amp += source[MONITOR];
    float *detector = &path[lane].envelope;
    *detector += (absf(amp)-*detector)*(absf(amp)>*detector ? .009f : .00015f)*timeScale;
    return x/(1+f->ducking*min(9,*detector*18));
}

static inline void master(float *l, float *r) {
    *l = equalize(*l,&buses.eq,masterEq[0]);
    *r = equalize(*r,&buses.eq,masterEq[1]);
    float detector = peak(*l,*r);
    envelope += (detector-envelope)*(detector>envelope ? .00283f : .000189f)*timeScale;
    float gain = buses.gain;
    if (envelope>buses.knee && buses.slope) gain *= curve(buses.knee/envelope,buses.slope);
    // Stereo-linked sample limiter. No additional latency on live notes.
    float top = detector*gain;
    float ceiling = top>buses.ceiling ? buses.ceiling/top : 1;
    reduction = min(ceiling,reduction+(1-reduction)*(.00028f*timeScale));
    *l = clip(*l*gain*reduction,-buses.ceiling,buses.ceiling);
    *r = clip(*r*gain*reduction,-buses.ceiling,buses.ceiling);
}

static void resetMixer(void) {
    __builtin_memset(halls,0,sizeof(halls));
    __builtin_memset(&buses,0,sizeof(buses));
    __builtin_memset(strip,0,sizeof(strip));
    __builtin_memset(path,0,sizeof(path));
    __builtin_memset(masterEq,0,sizeof(masterEq));
    __builtin_memset(peaks,0,sizeof(peaks));
    // Don't clear the rings. Each reader checks its write count after a reset.
    for (u32 i=0;i<STRIPS;i++) strip[i].level = 1;
    sources = 0;
    monitoring = 0;
    monitorIndex = TRACKS;
    envelope = 0;
    reduction = 1;
    tail = rate*3/2;
    timeScale = 44100.f/rate;
    static const u32 taps[24] = {
        733,1649,313,953,1319,1961,2477,419,811,1469,1823,2621,
        113,251,433,719,1213,1499,1723,1999,2281,2593,2837,3253
    };
    for (u32 i=0;i<24;i++) delays[i] = (taps[i]*rate+22050)/44100;
    echoStride = 1 + (rate*9/10)/(RING-2);
    resetBoardRate();
    roomStride = 1 + rate/140000;
    static const u32 sizes[4] = {1297,1543,1789,2063};
    for (u32 i=0;i<4;i++) roomLength[i] = sizes[i]*rate/(44100*roomStride);
}

static inline u32 nodeTag(const Node *n) {
    return (u32)n->tag | ((u32)n->highTag << 16);
}

static void configureStrip(u32 i, int immediate) {
    const Strip *f = strip+i;
    Path *state = path+i;
    if (state->board != (u32)f->board) {
        state->board = (u32)f->board;
        __builtin_memset(state->stages,0,sizeof(state->stages));
    }
    if (immediate) state->sendB = f->sendB;
    if (immediate || !state->remaining) state->level = f->level;
    if (!f->eq.enabled) __builtin_memset(state->eq,0,sizeof(state->eq));
    if (!f->ducking || !f->sidechain) state->envelope = 0;
    // A cable edit or a new scene can change the topological order. Keep
    // matching pedals in their old rings without moving any sample data.
    u32 free = (1u<<(f->board ? PEDALS : LEGACY_PEDALS))-1;
    for (u32 n=0;n<PEDALS;n++) {
        const Node *node = f->nodes+n;
        if (n>=f->count || !node->kind) continue;
        state->slot[n] = PEDALS;
        for (u32 bits=free;bits;bits&=bits-1) {
            u32 j = __builtin_ctz(bits);
            Stage *s = state->stages+j;
            if (s->kind != node->kind || s->tag != nodeTag(node)) continue;
            if (f->board) boardTarget(node,s,!state->remaining);
            state->slot[n] = j;
            free &= ~(1u<<j);
            break;
        }
    }
    for (u32 bits=free;bits;bits&=bits-1) state->stages[__builtin_ctz(bits)].kind = 0;
    for (u32 n=0;n<PEDALS;n++) {
        const Node *node = f->nodes+n;
        if (n>=f->count || !node->kind || state->slot[n]!=PEDALS) continue;
        u32 j = __builtin_ctz(free);
        free &= free-1;
        state->slot[n] = j;
        state->stages[j] = (Stage){.kind=node->kind,.tag=nodeTag(node)};
        if (f->board) boardTarget(node,state->stages+j,1);
    }
}

// A timed rig changes only the inserts and source. In particular, a cue
// cannot undo an EQ, ducking or send adjustment made during playback.
API void rig(u32 index, int timed) {
    if (index>=STRIPS || !(cueStrip.count>=0 && cueStrip.count<=LEGACY_PEDALS+1)) return;
    Strip *f = strip+index;
    f->source = cueStrip.source;
    // Legacy scene changes still select the guitar program. The independent
    // instrument board replaces those inserts until explicitly removed.
    if (f->board) return;
    f->level = cueStrip.level;
    f->count = cueStrip.count;
    __builtin_memcpy(f->nodes,cueStrip.nodes,sizeof(Node)*(u32)f->count);
    if (timed) {
        path[index].level = f->level;
        configureStrip(index,0);
    }
}

static void clearMonitor(void) {
    for (u32 i=0;i<voices;) {
        if (active[i].lane==MONITOR) active[i]=active[--voices];
        else ++i;
    }
    path[MONITOR] = (Path){0};
    monitoring = 0;
}

API void monitor(u32 index) {
    if (index != monitorIndex) clearMonitor();
    monitorIndex = index;
}

static inline float readPre(const Room *s, u32 frames) {
    return s->pre[s->position>=frames?s->position-frames:PREDELAY+s->position-frames];
}

// When a score does not select halls, retain the original web room exactly.
static inline void originalRoom(Room *s, float send, float *l, float *r) {
    float sum=0;
    for (u32 i=0;i<TAPS;i++) {
        float x=s->line[i][s->cursor[i]];
        s->dark[i]+=.61f*(x-s->dark[i]);
        sum+=s->dark[i];
    }
    for (u32 i=0;i<TAPS;i++) {
        s->line[i][s->cursor[i]]=send+.777f*(.25f*sum-s->dark[i]);
        if (++s->cursor[i]==delaySize[i]) s->cursor[i]=0;
    }
    *l+=.174f*(s->dark[0]+s->dark[2]-s->dark[4]-s->dark[6]);
    *r+=.174f*(s->dark[1]+s->dark[3]-s->dark[5]-s->dark[7]);
}

static inline float tap(const Room *s, u32 line, u32 frames) {
    return s->line[line][(s->head-frames)&16383];
}
static inline float fractionalTap(const Room *s, u32 line, float delay) {
    u32 n=(u32)delay;
    float a=tap(s,line,n);
    return a+(tap(s,line,n+1)-a)*(delay-n);
}
static inline float diffuse(Room *s, float x, u32 line, u32 delay, float k) {
    float y=tap(s,line,delay)-k*x;
    s->line[line][s->head]=x+k*y;
    return y;
}
static inline float softRoom(float x) {
    float excess=absf(x)-.8f;
    if (excess<=0) return x;
    float magnitude=.8f+excess/(1+5*excess);
    return x<0?-magnitude:magnitude;
}

// HallDSP.swift. Independent early reflections, four diffusers, two moving
// taps and a normalized Hadamard feedback matrix. Scale delays to the device.
static inline void ambience(u32 index, float send, float *l, float *r) {
    Room *s = halls+index;
    const Hall *h = buses.hall+index;
    if (s->configured && s->custom != (int)h->custom) __builtin_memset(s,0,sizeof(Room));
    if (h->custom && !h->level) send = 0;
    if (send) s->remaining = rate*9;
    else if (!s->remaining) return;
    else --s->remaining;
    if (!h->custom) {
        s->configured=1;
        originalRoom(s,send,l,r);
        return;
    }
    u32 delay=(u32)h->predelay;
    if (!s->configured) {
        s->delay=delay;
        s->blend=1;
        s->level=h->level;
        s->damping=h->damping;
        s->phase[1]=.38f;
        s->delta[0]=.0000205f*timeScale;
        s->delta[1]=-.000028f*timeScale;
        for (u32 i=0;i<TAPS;i++) s->gain[i]=h->gain[i];
        s->configured=s->custom=1;
    }
    s->level+=.0018f*timeScale*(h->level-s->level);
    s->damping+=.00075f*timeScale*(h->damping-s->damping);
    send=clip(send,-8,8);
    s->dc+=.0031f*timeScale*(send-s->dc);
    if (s->blend>=1 && delay!=s->delay) {
        s->oldDelay=s->delay;
        s->delay=delay;
        s->blend=0;
    }
    s->pre[s->position]=send-s->dc;
    float pre=readPre(s,s->delay);
    if (s->blend<1) {
        float old=readPre(s,s->oldDelay);
        pre=old+(pre-old)*s->blend;
        s->blend+=timeScale/1024;
    }
    if (++s->position==PREDELAY) s->position=0;
    s->line[0][s->head]=pre;
    const u32 *d=delays;
    float center=.16f*tap(s,0,d[0])-.11f*tap(s,0,d[1]);
    float left=center+.23f*tap(s,0,d[2])+.18f*tap(s,0,d[3])-.16f*tap(s,0,d[4])
              +.12f*tap(s,0,d[5])-.09f*tap(s,0,d[6]);
    float right=center+.22f*tap(s,0,d[7])+.19f*tap(s,0,d[8])-.15f*tap(s,0,d[9])
               +.13f*tap(s,0,d[10])-.10f*tap(s,0,d[11]);
    float spread=diffuse(s,pre,1,d[12],.64f);
    spread=diffuse(s,spread,2,d[13],-.61f);
    spread=diffuse(s,spread,3,d[14],.59f);
    spread=diffuse(s,spread,4,d[15],.57f);
    for (u32 i=0;i<2;i++) {
        s->phase[i]+=s->delta[i];
        if (absf(s->phase[i])>=1) s->delta[i]=-s->delta[i];
    }
    float v[8], a[8];
    for (u32 i=0;i<8;i++) {
        v[i]=(i==2||i==6)?fractionalTap(s,5+i,d[16+i]+1.5f*s->phase[i>>2]/timeScale)
            :tap(s,5+i,d[16+i]);
        s->dark[i]+=.31f*(v[i]-s->dark[i]);
        s->gain[i]+=.00075f*timeScale*(h->gain[i]-s->gain[i]);
        a[i]=(v[i]+(s->dark[i]-v[i])*s->damping)*s->gain[i];
    }
    for (u32 distance=1;distance<=4;distance*=2) {
        for (u32 i=0;i<8;i+=distance*2) for (u32 j=i;j<i+distance;j++) {
            float b=a[j], c=a[j+distance];
            a[j]=b+c;
            a[j+distance]=b-c;
        }
    }
    for (u32 i=0;i<8;i++)
        s->line[5+i][s->head]=(a[i]+(i&1?-spread:spread))*.35355339f;
    s->head=(s->head+1)&16383;
    float wetL=v[0]-v[1]+v[2]-v[3]+v[4]-v[5]+v[6]-v[7];
    float wetR=v[0]+v[1]-v[2]-v[3]+v[4]+v[5]-v[6]-v[7];
    *l+=softRoom(s->level*(left+.4f*wetL));
    *r+=softRoom(s->level*(right+.4f*wetR));
}
