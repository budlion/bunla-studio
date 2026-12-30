#pragma once
#include <stdbool.h>
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif
// Four subdivisions per pad at the largest supported custom meter.
#define BT_MAX_BEATS 32
#define BT_MAX_PULSES 128
typedef struct { double phase; int32_t index, kind; } BTPulse;
typedef struct {
    int32_t bpm,length,voice,rampEvery,rampStep,rampTarget,playBars,quietBars,revision;
    double volume,accentGain,normalGain,subGain;
    bool preview;
    int32_t count;
    BTPulse pulses[BT_MAX_PULSES];
} BTConfig;
typedef struct {
    int32_t bar,index,bpm,revision;
    double seconds;
    bool quiet,finished;
} BTStatus;
typedef struct BTClock BTClock;
BTClock *bt_create(double sampleRate);
void bt_destroy(BTClock *clock);
bool bt_start(BTClock *clock,const BTConfig *config);
bool bt_update(BTClock *clock,const BTConfig *config);
bool bt_adjust(BTClock *clock,const BTConfig *config);
void bt_render(BTClock *clock,float *mono,int32_t frames);
BTStatus bt_status(BTClock *clock);
#ifdef __cplusplus
}
#endif
