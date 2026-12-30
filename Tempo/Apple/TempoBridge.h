#ifndef BUNLA_TEMPO_BRIDGE_H
#define BUNLA_TEMPO_BRIDGE_H
#include "../Engine/TempoDSP.h"
#include <CoreMIDI/CoreMIDI.h>

// MIDIEventList and each event packet are variable-sized. Use the SDK walker
// rather than copying the list or assuming 64 words fit inside a Swift tuple.
typedef void (^TempoPedalEvent)(uint8_t channel, uint8_t slot, bool down);
static inline void tempo_pedal_visit(void *ctx, MIDITimeStamp time, MIDIUniversalMessage message) {
    if (message.type != kMIDIMessageTypeChannelVoice1) return;
    const uint8_t channel = message.channelVoice1.channel;
    const MIDICVStatus status = message.channelVoice1.status;
    TempoPedalEvent event = *(__unsafe_unretained TempoPedalEvent *)ctx;
    if (status == kMIDICVStatusControlChange) {
        const uint8_t cc = message.channelVoice1.controlChange.index;
        const uint8_t slot = cc == 64 ? 0 : cc == 66 ? 1 : cc == 67 ? 2 : cc == 80 ? 3 : 255;
        if (slot < 4) event(channel, slot, message.channelVoice1.controlChange.data >= 64);
    } else if (status == kMIDICVStatusNoteOn || status == kMIDICVStatusNoteOff) {
        const uint8_t note = message.channelVoice1.note.number;
        if (note >= 60 && note <= 63)
            event(channel, note - 60 + 4, status == kMIDICVStatusNoteOn && message.channelVoice1.note.velocity > 0);
    }
}
static inline void tempo_pedals(const MIDIEventList * _Nonnull list, TempoPedalEvent _Nonnull event) {
    MIDIEventListForEachEvent(list, tempo_pedal_visit, (void *)&event);
}
#endif
