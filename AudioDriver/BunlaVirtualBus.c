// Bunla Virtual Bus — static stereo HAL device. See README.md for the signal path.
#include <CoreAudio/AudioServerPlugIn.h>
#include <mach/mach_time.h>
#include <math.h>
#include <os/lock.h>
#include <stdatomic.h>
#include <string.h>

typedef AudioServerPlugInDriverRef Driver;
typedef AudioServerPlugInClientInfo Client;
typedef AudioObjectPropertyAddress Address;
typedef AudioServerPlugInIOCycleInfo Cycle;

enum {
  Bus = kAudioObjectPlugInObject + 1, Input, Output,
  Rate = 48000, Period = 16384, MaxClients = 64
};

static AudioServerPlugInDriverInterface interface;
static AudioServerPlugInDriverInterface *instance = &interface;
static AudioServerPlugInHostRef host;
static _Atomic UInt32 references;
static _Atomic UInt32 running;
static _Atomic UInt32 enabled[] = { 1, 1 };
static UInt64 anchor;
static double ticksPerFrame;

static ULONG addRef(void *driver) {
  if (driver != &instance) return 0;
  return atomic_fetch_add(&references, 1) + 1;
}

static ULONG release(void *driver) {
  if (driver != &instance) return 0;
  UInt32 count = references;
  while (count && !atomic_compare_exchange_weak(&references, &count, count - 1)) {}
  return count ? count - 1 : 0;
}

__attribute__((visibility("default")))
void *BunlaBusFactory(CFAllocatorRef allocator, CFUUIDRef type) {
  (void)allocator;
  if (!type || !CFEqual(type, kAudioServerPlugInTypeUUID)) return NULL;
  addRef(&instance);
  return &instance;
}

static HRESULT query(void *driver, REFIID id, LPVOID *result) {
  if (!result) return E_POINTER;
  *result = NULL;
  CFUUIDRef uuid = CFUUIDCreateFromUUIDBytes(NULL, id);
  if (!uuid) return E_NOINTERFACE;
  bool valid = driver == &instance &&
    (CFEqual(uuid, IUnknownUUID) || CFEqual(uuid, kAudioServerPlugInDriverInterfaceUUID));
  CFRelease(uuid);
  if (!valid) return E_NOINTERFACE;
  *result = driver;
  addRef(driver);
  return S_OK;
}

static OSStatus initialize(Driver driver, AudioServerPlugInHostRef server) {
  if (driver != &instance || !server) return kAudioHardwareBadObjectError;
  mach_timebase_info_data_t timebase;
  if (mach_timebase_info(&timebase) != KERN_SUCCESS || !timebase.numer) {
    return kAudioHardwareUnspecifiedError;
  }
  ticksPerFrame = 1e9 * timebase.denom / (Rate * (double)timebase.numer);
  anchor = mach_absolute_time();
  host = server;
  return noErr;
}

static OSStatus create(Driver driver, CFDictionaryRef request, const Client *client, AudioObjectID *id) {
  (void)driver; (void)request; (void)client; (void)id;
  return kAudioHardwareUnsupportedOperationError;
}

static OSStatus destroy(Driver driver, AudioObjectID id) {
  (void)driver; (void)id;
  return kAudioHardwareUnsupportedOperationError;
}

static OSStatus change(Driver driver, AudioObjectID id, UInt64 action, void *info) {
  (void)driver; (void)id; (void)action; (void)info;
  return kAudioHardwareUnsupportedOperationError;
}

// Only lifecycle calls use the lock. IO observes one token per publisher lifetime.
// Bundle IDs prevent accidental senders, they are not code-signing credentials.
typedef struct {
  UInt32 id;
  bool sender;
  bool started;
} Entry;
static Entry clients[MaxClients];
static os_unfair_lock lifecycle = OS_UNFAIR_LOCK_INIT;
static UInt32 generation;
static _Atomic UInt64 publication;

static OSStatus addClient(Driver driver, AudioObjectID bus, const Client *client) {
  if (driver != &instance || bus != Bus || !client || !client->mClientID) {
    return kAudioHardwareBadObjectError;
  }
  bool sender = client->mBundleID &&
    (CFEqual(client->mBundleID, CFSTR("studio.rebuilt.bandroom3")) ||
     CFEqual(client->mBundleID, CFSTR("studio.rebuilt.bandroom3.audio")));
  os_unfair_lock_lock(&lifecycle);
  Entry *slot = NULL;
  for (int i = 0; i < MaxClients; i++) {
    if (clients[i].id == client->mClientID) { slot = NULL; break; }
    if (!clients[i].id) slot = &clients[i];
  }
  if (slot) *slot = (Entry){ client->mClientID, sender, false };
  os_unfair_lock_unlock(&lifecycle);
  return slot ? noErr : kAudioHardwareIllegalOperationError;
}

static OSStatus transition(Driver driver, AudioObjectID bus, UInt32 id, bool start, bool remove) {
  if (driver != &instance || bus != Bus || !id) return kAudioHardwareBadObjectError;
  OSStatus result = kAudioHardwareIllegalOperationError;
  os_unfair_lock_lock(&lifecycle);
  for (int i = 0; i < MaxClients; i++) {
    Entry *client = &clients[i];
    if (client->id != id) continue;
    if (start && !client->started) {
      if (client->sender && publication) break;
      if (client->sender) publication = ((UInt64)++generation << 32) | id;
      ++running;
    } else if (!start && client->started) {
      if (client->sender) publication = 0;
      --running;
    }
    client->started = start;
    if (remove) *client = (Entry){0};
    result = noErr;
    break;
  }
  os_unfair_lock_unlock(&lifecycle);
  return result;
}

static OSStatus removeClient(Driver driver, AudioObjectID bus, const Client *client) {
  if (!client) return kAudioHardwareBadObjectError;
  return transition(driver, bus, client->mClientID, false, true);
}
static OSStatus startIO(Driver driver, AudioObjectID bus, UInt32 id) {
  return transition(driver, bus, id, true, false);
}
static OSStatus stopIO(Driver driver, AudioObjectID bus, UInt32 id) {
  return transition(driver, bus, id, false, false);
}

// Return shape and value through the same selector so HasProperty, sizes and
// actual reads agree. Only materialize a CF reference on a successful read.
static OSStatus value(UInt32 length, const void *source, UInt32 space, UInt32 *size, void *out) {
  if (out && length > space) return kAudioHardwareBadPropertySizeError;
  if (out && length) memcpy(out, source, length);
  *size = length;
  return noErr;
}

static OSStatus property(Driver driver, AudioObjectID id, const Address *addr,
                         UInt32 qualifierSize, const void *qualifier,
                         UInt32 space, UInt32 *size, void *out) {
  if (driver != &instance || !addr || !size || id < kAudioObjectPlugInObject || id > Output) {
    return kAudioHardwareBadObjectError;
  }
  *size = 0;
  if (addr->mElement != kAudioObjectPropertyElementMain) return kAudioHardwareUnknownPropertyError;
  const bool plugin = id == kAudioObjectPlugInObject, device = id == Bus;
  const bool input = addr->mScope == kAudioObjectPropertyScopeInput;
  const bool output = addr->mScope == kAudioObjectPropertyScopeOutput;
  if (addr->mScope != kAudioObjectPropertyScopeGlobal && !(device && (input || output))) {
    return kAudioHardwareUnknownPropertyError;
  }
  const UInt32 selector = addr->mSelector;
  const UInt32 streams[] = { Input, Output };
  const UInt32 sides[] = { 1, 2 };
  CFStringRef text = NULL;
  UInt32 number = 0;
  const AudioStreamBasicDescription format = {
    Rate, kAudioFormatLinearPCM, kAudioFormatFlagsNativeFloatPacked, 8, 1, 8, 2, 32, 0
  };
  const AudioValueRange rates = { Rate, Rate };
  const AudioStreamRangedDescription range = { format, rates };
  const AudioChannelLayout stereo = { .mChannelLayoutTag = kAudioChannelLayoutTag_Stereo };
#define RETURN_VALUE(x) return value(sizeof(x), &(x), space, size, out)

  switch (selector) {
    case kAudioObjectPropertyBaseClass: number = kAudioObjectClassID; break;
    case kAudioObjectPropertyClass:
      number = plugin ? kAudioPlugInClassID : device ? kAudioDeviceClassID : kAudioStreamClassID;
      break;
    case kAudioObjectPropertyOwner:
      number = plugin ? kAudioObjectUnknown : device ? kAudioObjectPlugInObject : Bus;
      break;
    case kAudioObjectPropertyManufacturer: text = CFSTR("Bunla Studio"); break;
    case kAudioObjectPropertyName:
      text = id == Input ? CFSTR("Bunla Virtual Bus") :
             id == Output ? CFSTR("Bunla send only") : CFSTR("Bunla Virtual Bus");
      break;
    case kAudioObjectPropertyOwnedObjects:
      if (plugin) { number = Bus; break; }
      if (!device) return noErr;
      if (input || output) { number = input ? Input : Output; break; }
      RETURN_VALUE(streams);
    default:
      if (plugin) {
        switch (selector) {
          case kAudioPlugInPropertyBundleID: text = CFSTR("app.bunla-studio.virtualbus"); break;
          case kAudioPlugInPropertyResourceBundle: text = CFSTR(""); break;
          case kAudioPlugInPropertyDeviceList: number = Bus; break;
          case kAudioPlugInPropertyTranslateUIDToDevice:
            if (out) {
              if (!qualifier || qualifierSize != sizeof(CFStringRef))
                return kAudioHardwareBadPropertySizeError;
              CFStringRef uid;
              memcpy(&uid, qualifier, sizeof(uid));
              number = uid && CFEqual(uid, CFSTR("app.bunla-studio.virtualbus.v1")) ? Bus : kAudioObjectUnknown;
            }
            break;
          default: return kAudioHardwareUnknownPropertyError;
        }
      } else if (device) {
        switch (selector) {
          case kAudioDevicePropertyDeviceUID: text = CFSTR("app.bunla-studio.virtualbus.v1"); break;
          case kAudioDevicePropertyModelUID: text = CFSTR("app.bunla-studio.virtualbus.stereo48"); break;
          case kAudioDevicePropertyTransportType: number = kAudioDeviceTransportTypeVirtual; break;
          case kAudioDevicePropertyRelatedDevices: number = Bus; break;
          case kAudioDevicePropertyClockDomain:
          case kAudioDevicePropertyDeviceCanBeDefaultDevice:
          case kAudioDevicePropertyDeviceCanBeDefaultSystemDevice:
          case kAudioDevicePropertyLatency:
          case kAudioDevicePropertySafetyOffset:
          case kAudioDevicePropertyIsHidden: number = 0; break;
          case kAudioDevicePropertyClockIsStable:
          case kAudioDevicePropertyDeviceIsAlive: number = 1; break;
          case kAudioDevicePropertyDeviceIsRunning: number = running != 0; break;
          case kAudioDevicePropertyZeroTimeStampPeriod: number = Period; break;
          case kAudioDevicePropertyClockAlgorithm: number = kAudioDeviceClockAlgorithmRaw; break;
          case kAudioObjectPropertyControlList: return noErr;
          case kAudioDevicePropertyStreams:
            if (input || output) { number = input ? Input : Output; break; }
            RETURN_VALUE(streams);
          case kAudioDevicePropertyNominalSampleRate: RETURN_VALUE(format.mSampleRate);
          case kAudioDevicePropertyAvailableNominalSampleRates: RETURN_VALUE(rates);
          case kAudioDevicePropertyPreferredChannelsForStereo: RETURN_VALUE(sides);
          case kAudioDevicePropertyPreferredChannelLayout:
            return value(offsetof(AudioChannelLayout, mChannelDescriptions), &stereo, space, size, out);
          default: return kAudioHardwareUnknownPropertyError;
        }
      } else {
        switch (selector) {
          case kAudioStreamPropertyIsActive: number = enabled[id - Input]; break;
          case kAudioStreamPropertyDirection: number = id == Input; break;
          case kAudioStreamPropertyTerminalType:
            number = id == Input ? kAudioStreamTerminalTypeMicrophone : kAudioStreamTerminalTypeLine;
            break;
          case kAudioStreamPropertyStartingChannel: number = 1; break;
          case kAudioStreamPropertyLatency: number = 0; break;
          case kAudioStreamPropertyVirtualFormat:
          case kAudioStreamPropertyPhysicalFormat: RETURN_VALUE(format);
          case kAudioStreamPropertyAvailableVirtualFormats:
          case kAudioStreamPropertyAvailablePhysicalFormats: RETURN_VALUE(range);
          default: return kAudioHardwareUnknownPropertyError;
        }
      }
  }
  if (text) {
    OSStatus status = value(sizeof(text), &text, space, size, out);
    if (out && !status) CFRetain(text);
    return status;
  }
  RETURN_VALUE(number);
#undef RETURN_VALUE
}

static Boolean has(Driver driver, AudioObjectID id, pid_t pid, const Address *addr) {
  (void)pid;
  UInt32 size;
  return property(driver, id, addr, 0, NULL, 0, &size, NULL) == noErr;
}

static OSStatus writable(Driver driver, AudioObjectID id, pid_t pid, const Address *addr, Boolean *result) {
  if (!result || !has(driver, id, pid, addr)) return kAudioHardwareUnknownPropertyError;
  *result = (id == Input || id == Output) && addr->mSelector == kAudioStreamPropertyIsActive;
  return noErr;
}

static OSStatus length(Driver driver, AudioObjectID id, pid_t pid, const Address *addr,
                       UInt32 qsize, const void *qdata, UInt32 *size) {
  (void)pid;
  return property(driver, id, addr, qsize, qdata, 0, size, NULL);
}

static OSStatus readProperty(Driver driver, AudioObjectID id, pid_t pid, const Address *addr,
                            UInt32 qsize, const void *qdata, UInt32 space, UInt32 *size, void *data) {
  (void)pid;
  if (!data) return kAudioHardwareBadPropertySizeError;
  return property(driver, id, addr, qsize, qdata, space, size, data);
}

static OSStatus writeProperty(Driver driver, AudioObjectID id, pid_t pid, const Address *addr,
                             UInt32 qsize, const void *qdata, UInt32 size, const void *data) {
  (void)qsize; (void)qdata;
  Boolean allowed;
  OSStatus status = writable(driver, id, pid, addr, &allowed);
  if (status) return status;
  if (!allowed) return kAudioHardwareIllegalOperationError;
  if (size != sizeof(UInt32) || !data) return kAudioHardwareBadPropertySizeError;
  UInt32 active;
  memcpy(&active, data, sizeof(active));
  // Re-enabling a stream must not replay frames from before deactivation.
  os_unfair_lock_lock(&lifecycle);
  bool changed = enabled[id - Input] != (active != 0);
  if (changed) {
    if (publication) publication = ((UInt64)++generation << 32) | (UInt32)publication;
    enabled[id - Input] = active != 0;
  }
  os_unfair_lock_unlock(&lifecycle);
  if (changed && host) return host->PropertiesChanged(host, id, 1, addr);
  return noErr;
}

// Both streams share the host clock. Use an absolute index, so a delayed
// receiver cannot hear content left at the same position after a wrap.
_Static_assert(ATOMIC_LLONG_LOCK_FREE == 2, "This driver requires lock-free 64-bit atomics.");
typedef struct {
  _Atomic UInt64 token;
  _Atomic UInt64 time;
  _Atomic UInt64 stereo;
  _Atomic UInt64 writtenAt;
} Frame;
static Frame ring[Period];


static OSStatus timestamp(Driver driver, AudioObjectID bus, UInt32 client,
                          Float64 *sample, UInt64 *hostTime, UInt64 *seed) {
  (void)client;
  if (driver != &instance || bus != Bus || !anchor || !sample || !hostTime || !seed)
    return kAudioHardwareBadDeviceError;
  UInt64 elapsed = mach_absolute_time() - anchor;
  *sample = floor(elapsed / (Period * ticksPerFrame)) * Period;
  *hostTime = anchor + (UInt64)(*sample * ticksPerFrame);
  *seed = 1;
  return noErr;
}

static OSStatus will(Driver driver, AudioObjectID bus, UInt32 client,
                     UInt32 operation, Boolean *handle, Boolean *inPlace) {
  (void)client;
  if (driver != &instance || bus != Bus || !handle || !inPlace)
    return kAudioHardwareBadDeviceError;
  *inPlace = true;
  *handle = operation == kAudioServerPlugInIOOperationReadInput ||
            operation == kAudioServerPlugInIOOperationProcessOutput ||
            operation == kAudioServerPlugInIOOperationWriteMix;
  return noErr;
}

static OSStatus boundary(Driver driver, AudioObjectID bus, UInt32 client,
                         UInt32 operation, UInt32 count, const Cycle *cycle) {
  (void)client; (void)operation; (void)count; (void)cycle;
  return driver == &instance && bus == Bus ? noErr : kAudioHardwareBadDeviceError;
}

static OSStatus transfer(Driver driver, AudioObjectID bus, AudioObjectID stream, UInt32 client,
                         UInt32 operation, UInt32 count, const Cycle *cycle,
                         void *buffer, void *secondary) {
  (void)secondary;
  if (driver != &instance || bus != Bus) return kAudioHardwareBadDeviceError;
  if (!buffer || !cycle || count > Period) return kAudioHardwareIllegalOperationError;
  bool read = operation == kAudioServerPlugInIOOperationReadInput;
  if (stream != (read ? Input : Output)) return kAudioHardwareBadStreamError;
  // WriteMix contains unrelated clients, never put that data on the bus.
  if (operation == kAudioServerPlugInIOOperationWriteMix) return noErr;
  if (!read && operation != kAudioServerPlugInIOOperationProcessOutput)
    return kAudioHardwareUnsupportedOperationError;
  UInt64 token = publication;
  if (read) memset(buffer, 0, 8 * count);
  if (!token || !enabled[0] || !enabled[1]) return noErr;
  if (!read && (UInt32)token != client) return noErr;
  UInt64 now = mach_absolute_time();
  UInt64 maxAge = (UInt64)(ticksPerFrame * (Rate / 4));
  double first = read ? cycle->mInputTime.mSampleTime : cycle->mOutputTime.mSampleTime;
  if (!isfinite(first) || first < 0 || first > 0x1p53 - Period) return noErr;
  UInt64 start = (UInt64)first;
  for (UInt32 i = 0; i < count; i++) {
    UInt64 frame = start + i;
    Frame *slot = &ring[frame % Period];
    float *interleaved = (float *)buffer + 2 * i;
    UInt64 bits;
    if (read) {
      if (slot->token != token || slot->time != frame || now - slot->writtenAt > maxAge) continue;
      bits = slot->stereo;
      if (slot->time == frame && slot->token == token)
        memcpy(interleaved, &bits, sizeof(bits));
    } else {
      float pair[2];
      for (int ch = 0; ch < 2; ch++) {
        float x = interleaved[ch];
        pair[ch] = isfinite(x) ? fmaxf(-1.f, fminf(x, 1.f)) : 0.f;
      }
      memcpy(&bits, pair, sizeof(bits));
      slot->token = 0;
      slot->time = frame;
      slot->stereo = bits;
      slot->writtenAt = now;
      slot->token = token;
    }
  }
  if (read && token != publication) memset(buffer, 0, 8 * count);
  return noErr;
}

static AudioServerPlugInDriverInterface interface = {
  .QueryInterface = query, .AddRef = addRef, .Release = release,
  .Initialize = initialize, .CreateDevice = create, .DestroyDevice = destroy,
  .AddDeviceClient = addClient, .RemoveDeviceClient = removeClient,
  .PerformDeviceConfigurationChange = change, .AbortDeviceConfigurationChange = change,
  .HasProperty = has, .IsPropertySettable = writable, .GetPropertyDataSize = length,
  .GetPropertyData = readProperty, .SetPropertyData = writeProperty,
  .StartIO = startIO, .StopIO = stopIO, .GetZeroTimeStamp = timestamp,
  .WillDoIOOperation = will, .BeginIOOperation = boundary,
  .DoIOOperation = transfer, .EndIOOperation = boundary
};
