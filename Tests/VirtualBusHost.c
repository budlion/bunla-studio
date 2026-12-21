// Synthetic HAL host and two clients. PCM crosses anonymous pipes only.
// The test loads a privately staged plug-in, never the system audio service.
#include <CoreAudio/AudioServerPlugIn.h>
#include <assert.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

enum { Sender = 17, Reader = 29, Caller = 53, Samples = 48000 * 4, Maximum = 2048 };
static AudioServerPlugInDriverRef driver;
static AudioObjectID bus, input, output;
static unsigned changes;
static OSStatus changed(AudioServerPlugInHostRef instance, AudioObjectID id, UInt32 n,
                        const AudioObjectPropertyAddress *addresses) {
  assert(instance && id == output && n == 1 && addresses[0].mSelector == kAudioStreamPropertyIsActive);
  ++changes;
  return noErr;
}
static AudioServerPlugInHostInterface mock = { .PropertiesChanged = changed };
static AudioServerPlugInClientInfo publisher = {
  .mClientID = Sender, .mProcessID = 1, .mIsNativeEndian = true
};
#define HAL(op, ...) (*driver)->op(driver, __VA_ARGS__)
#define OK(op, ...) assert(HAL(op, __VA_ARGS__) == noErr)

static void get(AudioObjectID id, UInt32 selector, UInt32 scope, UInt32 bytes, void *data) {
  AudioObjectPropertyAddress a = { selector, scope, kAudioObjectPropertyElementMain };
  assert(HAL(HasProperty, id, 0, &a));
  UInt32 length = 0;
  OK(GetPropertyDataSize, id, 0, &a, 0, NULL, &length);
  assert(length == bytes);
  OK(GetPropertyData, id, 0, &a, 0, NULL, bytes, &length, data);
  assert(length == bytes);
}

static CFPlugInRef openBundle(const char *path) {
  CFURLRef url = CFURLCreateFromFileSystemRepresentation(NULL, (const UInt8 *)path, strlen(path), true);
  CFPlugInRef bundle = CFPlugInCreate(NULL, url);
  CFRelease(url);
  assert(bundle);
  CFArrayRef factories = CFPlugInFindFactoriesForPlugInTypeInPlugIn(kAudioServerPlugInTypeUUID, bundle);
  assert(factories && CFArrayGetCount(factories) == 1);
  driver = CFPlugInInstanceCreate(NULL, CFArrayGetValueAtIndex(factories, 0), kAudioServerPlugInTypeUUID);
  CFRelease(factories);
  assert(driver);
  LPVOID ptr;
  OK(QueryInterface, CFUUIDGetUUIDBytes(kAudioServerPlugInDriverInterfaceUUID), &ptr);
  assert(ptr == driver);
  (*driver)->Release(ptr);
  OK(Initialize, &mock);
  return bundle;
}

static void inspect(void) {
  UInt32 global = kAudioObjectPropertyScopeGlobal;
  get(kAudioObjectPlugInObject, kAudioPlugInPropertyDeviceList, global, sizeof(bus), &bus);
  assert(bus);
  CFStringRef uid;
  get(bus, kAudioDevicePropertyDeviceUID, global, sizeof(uid), &uid);
  assert(CFEqual(uid, CFSTR("app.bunla-studio.virtualbus.v1")));
  AudioObjectPropertyAddress address = { kAudioPlugInPropertyTranslateUIDToDevice, global, 0 };
  UInt32 used, id;
  OK(GetPropertyData, kAudioObjectPlugInObject, 0, &address, sizeof(uid), &uid, sizeof(id), &used, &id);
  assert(id == bus && used == sizeof(id));
  CFRelease(uid);
  uid = CFSTR("absent");
  OK(GetPropertyData, kAudioObjectPlugInObject, 0, &address, sizeof(uid), &uid, sizeof(id), &used, &id);
  assert(id == kAudioObjectUnknown);
  get(bus, kAudioObjectPropertyName, global, sizeof(uid), &uid);
  assert(CFEqual(uid, CFSTR("Bunla Virtual Bus")));
  CFRelease(uid);
  get(bus, kAudioDevicePropertyModelUID, global, sizeof(uid), &uid);
  assert(CFEqual(uid, CFSTR("app.bunla-studio.virtualbus.stereo48")));
  CFRelease(uid);
  address.mSelector = kAudioDevicePropertyNominalSampleRate;
  double hz = 44100;
  assert(HAL(SetPropertyData, bus, 0, &address, 0, NULL, sizeof(hz), &hz) != noErr);
  assert(HAL(GetPropertyData, bus, 0, &address, 0, NULL, 4, &used, &hz) == kAudioHardwareBadPropertySizeError);
  get(bus, address.mSelector, global, sizeof(hz), &hz);
  assert(hz == 48000);
  AudioObjectID streams[2];
  get(bus, kAudioDevicePropertyStreams, global, sizeof(streams), streams);
  input = streams[0];
  output = streams[1];
  for (UInt32 i = 0; i < 2; i++) {
    UInt32 scope = i ? kAudioObjectPropertyScopeOutput : kAudioObjectPropertyScopeInput;
    UInt32 value;
    get(bus, kAudioDevicePropertyStreams, scope, sizeof(value), &value);
    assert(value == streams[i]);
    get(bus, kAudioDevicePropertyDeviceCanBeDefaultDevice, scope, sizeof(value), &value);
    assert(value == 0);
    get(bus, kAudioDevicePropertyDeviceCanBeDefaultSystemDevice, scope, sizeof(value), &value);
    assert(value == 0);
    AudioStreamBasicDescription f;
    get(streams[i], kAudioStreamPropertyPhysicalFormat, global, sizeof(f), &f);
    assert(f.mSampleRate == hz && f.mChannelsPerFrame == 2 && f.mBytesPerFrame == 8);
    assert(f.mFormatID == kAudioFormatLinearPCM && f.mFormatFlags == kAudioFormatFlagsNativeFloatPacked);
    get(streams[i], kAudioStreamPropertyDirection, global, sizeof(value), &value);
    assert(value == (i == 0));
  }
  fprintf(stderr, "PASS staged CFPlugIn factory, UID, non-default input/output, 48 kHz stereo, invalid requests\n");
}

static void io(UInt32 client, UInt32 op, double frame, UInt32 count, float *data) {
  AudioServerPlugInIOCycleInfo cycle = {0};
  cycle.mInputTime.mSampleTime = cycle.mOutputTime.mSampleTime = frame;
  UInt32 stream = op == kAudioServerPlugInIOOperationReadInput ? input : output;
  Boolean yes = false, inPlace = false;
  OK(WillDoIOOperation, bus, client, op, &yes, &inPlace);
  assert(yes && inPlace);
  OK(BeginIOOperation, bus, client, op, count, &cycle);
  OK(DoIOOperation, bus, stream, client, op, count, &cycle, data, NULL);
  OK(EndIOOperation, bus, client, op, count, &cycle);
}

static void silence(double frame) {
  float values[] = { -1, 1, 1, -1 };
  io(Reader, kAudioServerPlugInIOOperationReadInput, frame, 2, values);
  for (int i = 0; i < 4; i++) assert(values[i] == 0);
}

static void host(void) {
  inspect();
  publisher.mBundleID = CFSTR("studio.rebuilt.bandroom3");
  AudioServerPlugInClientInfo reader = { .mClientID = Reader, .mProcessID = 2 };
  AudioServerPlugInClientInfo caller = { .mClientID = Caller, .mProcessID = 3, .mBundleID = CFSTR("fixture.call") };
  AudioServerPlugInClientInfo competing = {
    .mClientID = 100, .mProcessID = 4, .mBundleID = CFSTR("studio.rebuilt.bandroom3.audio")
  };
  OK(AddDeviceClient, bus, &publisher);
  OK(AddDeviceClient, bus, &reader);
  OK(AddDeviceClient, bus, &caller);
  OK(AddDeviceClient, bus, &competing);
  OK(StartIO, bus, Reader);
  OK(StartIO, bus, Caller);
  silence(0);
  OK(StartIO, bus, Sender);
  assert(HAL(StartIO, bus, competing.mClientID) != noErr);
  double sample;
  UInt64 clock, seed;
  OK(GetZeroTimeStamp, bus, Sender, &sample, &clock, &seed);
  assert(clock > 0 && seed > 0 && sample >= 0);
  float data[Maximum * 2], copy[Maximum * 2], callerReturn[Maximum * 2];
  for (int i = 0; i < 2 * Maximum; i++) callerReturn[i] = 0.8f;
  silence(NAN);
  AudioServerPlugInIOCycleInfo invalid = {0};
  assert(HAL(DoIOOperation, bus, input, Reader, kAudioServerPlugInIOOperationReadInput,
           17000, &invalid, copy, NULL) == kAudioHardwareIllegalOperationError);
  assert(HAL(DoIOOperation, bus, output, Reader, kAudioServerPlugInIOOperationReadInput,
           1, &invalid, copy, NULL) == kAudioHardwareBadStreamError);
  silence(-1);
  for (UInt32 i = 0, block = 0; i < Samples; block++) {
    UInt32 count = 64U << (block % 6);
    if (count > Samples - i) count = Samples - i;
    assert(fread(data, 8, count, stdin) == count);
    io(Sender, kAudioServerPlugInIOOperationProcessOutput, i, count, data);
    io(Caller, kAudioServerPlugInIOOperationProcessOutput, i, count, callerReturn);
    io(0, kAudioServerPlugInIOOperationWriteMix, i, count, callerReturn);
    io(Reader, kAudioServerPlugInIOOperationReadInput, i, count, copy);
    assert(!memcmp(data, copy, count * 8));
    assert(fwrite(copy, 8, count, stdout) == count);
    io(Caller, kAudioServerPlugInIOOperationReadInput, i, count, copy);
    assert(!memcmp(data, copy, count * 8));
    i += count;
  }
  silence(0);
  silence(Samples);
  data[0] = NAN; data[1] = 8; data[2] = -2; data[3] = INFINITY;
  io(Sender, kAudioServerPlugInIOOperationProcessOutput, Samples, 2, data);
  io(Reader, kAudioServerPlugInIOOperationReadInput, Samples, 2, copy);
  assert(copy[0] == 0 && copy[1] == 1 && copy[2] == -1 && copy[3] == 0);
  AudioObjectPropertyAddress activeAddress = { kAudioStreamPropertyIsActive, kAudioObjectPropertyScopeGlobal, 0 };
  for (UInt32 state = 0; state < 2; state++) {
    OK(SetPropertyData, output, 0, &activeAddress, 0, NULL, sizeof(state), &state);
    silence(Samples);
  }
  assert(changes == 2);
  io(Sender, kAudioServerPlugInIOOperationProcessOutput, Samples, 2, data);
  OK(StopIO, bus, Sender);
  silence(Samples);
  OK(StartIO, bus, Sender);
  silence(Samples);
  io(Sender, kAudioServerPlugInIOOperationProcessOutput, Samples, 2, data);
  usleep(270000);
  silence(Samples);
  io(Sender, kAudioServerPlugInIOOperationProcessOutput, Samples, 2, data);
  OK(RemoveDeviceClient, bus, &publisher);
  silence(Samples);
  OK(StartIO, bus, competing.mClientID);
  silence(Samples);
  io(competing.mClientID, kAudioServerPlugInIOOperationProcessOutput, Samples, 2, data);
  io(Reader, kAudioServerPlugInIOOperationReadInput, Samples, 2, copy);
  assert(copy[1] == 1);
  OK(RemoveDeviceClient, bus, &competing);
  OK(RemoveDeviceClient, bus, &caller);
  OK(RemoveDeviceClient, bus, &reader);
  UInt32 active;
  get(bus, kAudioDevicePropertyDeviceIsRunning, kAudioObjectPropertyScopeGlobal, 4, &active);
  assert(active == 0);
  fprintf(stderr, "PASS two readers, foreign writer and mixed return excluded, finite PCM, wrap, stop, expiry, disconnect, ownership transfer\n");
}

static void client(bool send) {
  for (int i = 0; i < Samples; i++) {
    float pair[] = { (i % 64 - 32) / 128.f, (i % 32 - 16) / 32.f };
    if (send) {
      assert(fwrite(pair, sizeof(pair), 1, stdout) == 1);
    } else {
      float got[2];
      assert(fread(got, sizeof(got), 1, stdin) == 1);
      assert(pair[0] == got[0] && pair[1] == got[1]);
    }
  }
  if (!send) {
    assert(getchar() == EOF);
    puts("PASS three-process synthetic path, 192000 stereo frames, 64–2048 frames/block, exact left/right sample equality");
  }
}

int main(int argc, char **argv) {
  assert(argc >= 2);
  if (!strcmp(argv[1], "host")) {
    assert(argc == 3);
    CFPlugInRef bundle = openBundle(argv[2]);
    host();
    (*driver)->Release(driver);
    CFRelease(bundle);
  } else {
    client(!strcmp(argv[1], "send"));
  }
  return 0;
}
