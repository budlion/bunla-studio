// SPDX-License-Identifier: Apache-2.0
// Player3 pitch gestures multiply the channel pitch ratio. The low two
// flag bits select the gesture. Bit 2 shortens the note release.
enum { BEND=1, SLIDE=2, VIBRATO=3 };
static inline double vibrato(double seconds) {
    const double pi=3.141592653589793;
    double x=seconds*34.56;
    x-=2*pi*__builtin_floor(x/(2*pi)+.5);
    if (x>pi*.5) x=pi-x;
    if (x<-pi*.5) x=-pi-x;
    double y=-x*x;
    return x*(1+y*(1./6+y*(1./120+y*(1./5040+y*(1./362880+y*(1./39916800+y/6227020800))))));
}
static inline double noteSpeed(Gesture g,double frame,double gate) {
    double t=frame/rate,q=frame/gate,depth=g.depth;
    switch ((u32)g.flags&3) {
    case VIBRATO:
        return transpose(depth*(t<.2 ? 5*t : 1)*vibrato(t));
    case SLIDE: {
        double f=1-(q*1.4>t/.24 ? q*1.4 : t/.24);
        return f<=0 ? 1 : transpose(-depth*f*f);
    }
    default:
        if (q<=.1) return 1;
        if (q>=.6) return transpose(depth);
        q=2*(q-.1);
        return transpose(depth*q*q*(3-2*q));
    }
}

static double noteArea(Gesture g,double gate,double start,double end) {
    double sum=0,half=.5*(end-start);
    for (u32 j=0;j<4;j++) {
        double a=noteSpeed(g,start+half*(1-offsets[j]),gate);
        double b=noteSpeed(g,start+half*(1+offsets[j]),gate);
        sum+=weights[j]*(a+b);
    }
    return half*sum;
}

// A seek estimates the average rate of the individual gesture separately
// from the channel bend. Bound the work even for a long vibrato by reusing
// its periodic integral once the 200 ms attack ends.
static double meanSpeed(Gesture g,double age,double gate) {
    double sum=0;
    switch ((u32)g.flags&3) {
    case VIBRATO: {
        double t=0,step=rate*.05;
        for (u32 j=0;j<4 && t<age;j++) {
            double stop=t+step<age ? t+step : age;
            sum+=noteArea(g,gate,t,stop);
            t=stop;
        }
        double cycle=rate*(6.283185307179586/34.56);
        double count=__builtin_floor((age-t)/cycle);
        for (u32 j=0;j<4;j++) {
            double a=t+j*cycle/4,b=a+cycle/4;
            if (count) sum+=count*noteArea(g,gate,a,b);
            double remaining=age-count*cycle;
            if (remaining>a) sum+=noteArea(g,gate,a,b<remaining ? b : remaining);
        }
        break;
    }
    case SLIDE: {
        double stop=gate/1.4<rate*.24 ? gate/1.4 : rate*.24;
        if (stop>age) stop=age;
        sum=noteArea(g,gate,0,stop)+(age-stop);
        break;
    }
    default: {
        double start=gate*.1,stop=gate*.6;
        if (age<=start) return 1;
        if (stop>age) stop=age;
        sum=start+noteArea(g,gate,start,stop)+(age-stop)*transpose(g.depth);
    }
    }
    return (sum+.5*(noteSpeed(g,0,gate)-noteSpeed(g,age,gate)))/age;
}
