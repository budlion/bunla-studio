// SPDX-License-Identifier: Apache-2.0
// The portable board follows FXGraphDSP3's parameter units. Studio Web
// processes a mono track before panning, including the independent monitor.
static u32 boardEchoStride, boardRoomStride, lateTap[4], earlyTap[4];
static float boardDecay[4];

static void resetBoardRate(void) {
    boardEchoStride = 1 + (rate*9/10)/(BOARD_RING-2);
    // At 102 kHz these four lines need fewer than 15,500 samples in total.
    boardRoomStride = 1 + rate/102000;
    const float hz = (float)rate / boardRoomStride;
    static const float delay[4] = {.0297f,.0371f,.0411f,.0437f};
    static const float tap[4] = {.41f,.23f,.67f,.53f};
    for (int i=0;i<4;i++) {
        lateTap[i] = (u32)(delay[i]*hz) | 1;
        earlyTap[i] = (u32)(delay[i]*hz*tap[i]) | 1;
        boardDecay[i] = lateTap[i]*6.91f/hz;
    }
}

// The native time effects use a continuously adjustable delay. Preserve the
// 40–900 ms range within the fixed arena, with a fractional read position.
static inline float boardEcho(float x, const float *p, Stage *s, float *buf, int fixed) {
    u32 stride = fixed ? boardEchoStride : 1;
    float lag;
    if (fixed) {
        if (!s->filter) s->filter=p[3];
        s->filter += (20.f/rate)*(p[3]-s->filter);
        lag = (s->filter-s->partial)/stride;
    } else {
        s->phase += p[0];
        if (s->phase >= .5f) s->phase -= 1;
        lag = p[3]+p[1]*8*s->phase*(1-2*absf(s->phase));
    }
    float position = s->pos+BOARD_RING-lag;
    u32 i = (u32)position;
    float fraction = position-i;
    if (i>=BOARD_RING) i-=BOARD_RING;
    u32 j = i+1==BOARD_RING ? 0 : i+1;
    float a = i<s->written ? buf[i] : 0;
    float b = j<s->written ? buf[j] : 0;
    float wet = a+(b-a)*fraction;
    s->sum += x+wet*p[4];
    if (++s->partial==stride) {
        buf[s->pos]=s->sum/stride;
        if (++s->pos==BOARD_RING) s->pos=0;
        if (s->written<BOARD_RING) ++s->written;
        s->sum=0;
        s->partial=0;
    }
    return x+(wet-x)*p[2];
}

static inline float boardRoom(float x, const float *p, Stage *s, float *buf) {
    s->sum += x;
    if (++s->partial==boardRoomStride) {
        u32 offset=0;
        float sum=0, wet=0, line[4];
        for (int i=0;i<4;i++) {
            u32 early=s->head[i]+lateTap[i]-earlyTap[i];
            if (early>=lateTap[i]) early-=lateTap[i];
            float a=s->written<earlyTap[i] ? 0 : buf[offset+early];
            float b=s->written<lateTap[i] ? 0 : buf[offset+s->head[i]];
            wet += b+(i%2 ? -a : a);
            s->damping[i] += p[1]*(b-s->damping[i]);
            float u=boardDecay[i]/p[0];
            line[i]=s->damping[i]/(1+u*(1+.5f*u));
            sum+=line[i];
            offset+=lateTap[i];
        }
        offset=0;
        for (int i=0;i<4;i++) {
            buf[offset+s->head[i]]=s->sum/boardRoomStride+line[i]-.5f*sum;
            if (++s->head[i]==lateTap[i]) s->head[i]=0;
            offset+=lateTap[i];
        }
        if (s->written<BOARD_RING) ++s->written;
        s->prev=.25f*wet;
        s->partial=0;
        s->sum=0;
    }
    return x+(s->prev-x)*p[2];
}

// Hold the instantaneous control values in the same state slot as its delay
// history. Moving a pedal must not restart a ramp or click on a held key.
static inline void boardTarget(const Node *n, Stage *s, int immediate) {
    const float wet=1-n->bypass;
    if (immediate) {
        s->wet=wet;
        s->steps=0;
        if (n->kind!=EQ) __builtin_memcpy(s->coefficients,n->p,sizeof(n->p));
    } else {
        int changed=s->wet!=wet;
        if (n->kind!=EQ)
            for (int i=0;i<8;i++) changed|=s->coefficients[i]!=n->p[i];
        if (changed && !s->steps) s->steps=rate/200;
    }
    if (n->kind==EQ && !n->board.eq.enabled) __builtin_memset(s->eq,0,sizeof(s->eq));
}

static inline float boardWet(float x, float other, const Node *n, Stage *s, float *buf) {
    const float *p=s->coefficients;
    int kind=(int)n->kind;
    switch (kind) {
        case BLEND: return x+(other-x)*p[0];
        case EQ: return equalize(x,&n->board.eq,s->eq);
        case COMP: return compress(x,p,s);
        case GATE:
            if (absf(x)>=p[0]) s->hold=(u32)p[1];
            if (s->hold) { --s->hold; s->env+=(1-s->env)*p[3]; }
            else s->env-=s->env*p[2];
            return x*s->env;
        case WAH: {
            float hz=360+1300*p[1]*(1+sine(s,p[0]));
            float t=min(1.2f,hz*p[3]), t2=t*t;
            // A bounded continued fraction for tan(pi*frequency/rate).
            float g=t/(1-t2/(3-t2/(5-t2/7)));
            float band=(s->high+g*(x-s->low))/(1+g*(g+p[2]));
            s->low+=2*g*band;
            s->high=2*band-s->high;
            return x*.24f+band*.76f;
        }
        case OVERDRIVE: case DISTORTION: case AMP: case FUZZ: {
            float y=x*p[0];
            float dirty=kind==OVERDRIVE ? y/(1+absf(y)) :
                kind==DISTORTION ? clip(y,-.78f,.78f) : saturate(y+p[4])-saturate(p[4]);
            s->prev+=(dirty-s->prev)*p[1];
            s->low+=(dirty-s->prev-s->low)*p[2];
            return s->low*p[3];
        }
        case TREMOLO: {
            float wave=sine(s,p[0]);
            float shaped=wave+(saturate(8*wave)-wave)*p[2];
            return x*(1-p[1]*(1-shaped));
        }
        case CHORUS: case FLANGER: case DELAY_FX:
            return boardEcho(x,p,s,buf,kind==DELAY_FX);
        case REVERB: return boardRoom(x,p,s,buf);
        default: return x;
    }
}

static inline float boardEffect(float x, float other, const Node *n, Stage *s, float *buf) {
    if (s->steps) {
        float t=1.f/s->steps;
        s->wet+=(1-n->bypass-s->wet)*t;
        if (n->kind!=EQ)
            for (int i=0;i<8;i++) s->coefficients[i]+=(n->p[i]-s->coefficients[i])*t;
        if (!--s->steps) {
            // Discard stale echoes when a bypassed pedal is switched back on.
            if (n->bypass) *s=(Stage){.kind=n->kind,.tag=s->tag};
            boardTarget(n,s,1);
        }
    }
    if (!s->wet) return x;
    float wet=boardWet(x,other,n,s,buf);
    return s->wet==1 ? wet : x+(wet-x)*s->wet;
}
