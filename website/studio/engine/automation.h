// SPDX-License-Identifier: Apache-2.0
// Score curves share the inactive bank decode buffer. The seek and loop
// paths use absolute frame numbers, independent of the render block size.
enum { VOLUME, PAN, SEND_A, SEND_B, EXPRESSION, PITCH, CONTROLS };
enum { LINEAR, HOLD, SMOOTH };
typedef struct { u32 begin, end, current; } Lane;
typedef struct {
    Lane lanes[CONTROLS];
    u32 mask;
    double speed;
} Automation;

static u32 ends[TRACKS][CONTROLS];
static Automation automation[TRACKS];
static u32 animated;
static float enabled[STRIPS], panControl[STRIPS];

API void *points_ptr(void) { return bank.points; }
API void *ends_ptr(void) { return ends; }
API void automate(u32 size) {
    animated=0;
    if (!size || size>MAX_POINTS) return;
    u32 begin=0;
    for (u32 i=0;i<lanes;i++) {
        Automation *a=automation+i;
        a->mask=0;
        a->speed=1;
        for (u32 j=0;j<CONTROLS;j++) {
            u32 end=ends[i][j];
            if (end<begin || end>size) { animated=0; return; }
            a->lanes[j]=(Lane){begin,end,begin};
            if (end>begin) a->mask|=1u<<j;
            begin=end;
        }
        if (a->mask) animated|=1u<<i;
    }
}

// Fast path keeps the cursor within a segment. Seek or loop uses a bounded
// binary search, including for points that quantize onto the same sample.
static inline u32 knotIndex(const Lane *lane,u32 frame) {
    u32 low=lane->begin,high=lane->end;
    if (frame<bank.points[low].frame) return low;
    while (high-low>1) {
        u32 mid=(low+high)>>1;
        if (bank.points[mid].frame<=frame) low=mid;
        else high=mid;
    }
    return low;
}
static inline double interpolate(const Knot *p,double t) {
    if (p->shape==HOLD) return p->value;
    if (p->shape==SMOOTH) t=t*t*(3-2*t);
    return p->value+(p[1].value-p->value)*t;
}
static inline double beatValue(const Knot *p,double beat) {
    if (beat<=p->beat) return p->value;
    if (beat>=p[1].beat) return p[1].value;
    return interpolate(p,(beat-p->beat)/(p[1].beat-p->beat));
}
static inline double control(Automation *a,u32 id,double fallback) {
    if (!(a->mask & (1u<<id))) return fallback;
    // A bar preview keeps the last audible mix through the release.
    u32 frame=excerpt && position>=length ? length-1 : position;
    Lane *lane=a->lanes+id;
    const Knot *p=bank.points+lane->current;
    if ((frame<p->frame && lane->current>lane->begin) ||
        (lane->current+1<lane->end && frame>=p[1].frame)) {
        lane->current=knotIndex(lane,frame);
        p=bank.points+lane->current;
    }
    if (frame<=p->frame || lane->current+1==lane->end) return p->value;
    if (bars) return beatValue(p,currentBeat);
    return interpolate(p,(double)(frame-p->frame)/(p[1].frame-p->frame));
}

// Range-reduced exp2, within 24 semitones of the sample's normal speed.
static inline double transpose(double semitones) {
    double y=semitones/12+2;
    int octave=(int)__builtin_floor(y+.5);
    double t=(y-octave)*.6931471805599453;
    double e=1+t*(1+t*(.5+t*(1./6+t*(1./24+t*(1./120+t*(1./720+t*(1./5040+t/40320)))))));
    return .25*(1u<<octave)*e;
}

// The page precomputes the integral at knot boundaries. Integrate only
// the partial segment touched by a seek, splitting it at tempo changes.
static inline double pitchAt(const Knot *p,u32 i,double frame) {
    return transpose(bars ? beatValue(p,beatInBar(i,frame)) :
        interpolate(p,(frame-p->frame)/(p[1].frame-p->frame)));
}
static const double offsets[4]={.1834346425,.5255324099,.7966664774,.9602898565};
static const double weights[4]={.3626837834,.3137066459,.2223810345,.1012285363};
static double pitchSpan(const Knot *p,u32 i,u32 from,u32 to) {
    if (to-from<=32) {
        double area=0;
        for (u32 frame=from;frame<to;frame++) area+=pitchAt(p,i,frame);
        return area;
    }
    double half=.5*(to-from),sum=0;
    for (u32 j=0;j<4;j++) {
        double x=pitchAt(p,i,from+half*(1-offsets[j]));
        double y=pitchAt(p,i,from+half*(1+offsets[j]));
        sum+=weights[j]*(x+y);
    }
    return half*sum+.5*(pitchAt(p,i,from)-pitchAt(p,i,to));
}

static double pitchArea(const Lane *lane,u32 frame) {
    u32 index=knotIndex(lane,frame);
    const Knot *p=bank.points+index;
    if (frame<=p->frame || index+1==lane->end || p->shape==HOLD)
        return p->area+((double)frame-p->frame)*transpose(p->value);
    if (!bars) return p->area+pitchSpan(p,0,p->frame,frame);
    double area=p->area;
    u32 start=p->frame;
    for (u32 i=(u32)(p->beat/4);start<frame && i<bars;i++) {
        u32 stop=frame<ticks[4*i+4] ? frame : ticks[4*i+4];
        area+=pitchSpan(p,i,start,stop);
        start=stop;
    }
    return area;
}

static inline double elapsedPhase(u32 index,u32 age) {
    if (!age || !(animated & (1u<<index)) || !(automation[index].mask & (1u<<PITCH))) return age;
    const Lane *p=automation[index].lanes+PITCH;
    double phase=pitchArea(p,position)-pitchArea(p,position-age);
    return phase>0 ? phase : 0;
}

static inline void pitchFrame(void) {
    for (u32 bits=animated;bits;bits&=bits-1) {
        Automation *a=automation+__builtin_ctz(bits);
        if (a->mask & (1u<<PITCH)) a->speed=transpose(control(a,PITCH,0));
    }
}

static inline void automateLevel(u32 index,u32 lane,Level *value,float *sendB) {
    const Channel *c=channels+index;
    Automation *a=automation+lane;
    enabled[index]+=smoothing*(c->audible-enabled[index]);
    panControl[index]+=smoothing*(c->pan-panControl[index]);
    if (a->mask & ((1u<<VOLUME)|(1u<<PAN)|(1u<<EXPRESSION))) {
        float gain=(a->mask & (1u<<VOLUME)) ? control(a,VOLUME,0)*enabled[index] : value->gain;
        gain*=control(a,EXPRESSION,1);
        float pan=control(a,PAN,panControl[index]);
        value->left=gain*__builtin_sqrtf(1-pan);
        value->right=gain*__builtin_sqrtf(1+pan);
        value->gain=gain;
    }
    value->wet=control(a,SEND_A,value->wet);
    *sendB=control(a,SEND_B,*sendB);
}
