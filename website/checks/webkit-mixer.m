// SPDX-License-Identifier: Apache-2.0
// macOS 14+. Build with clang -fobjc-arc -framework Cocoa -framework WebKit webkit-mixer.m -o /tmp/bunla-mixer-wk
// Run against the staged build on loopback, using an isolated home directory.
// /tmp/bunla-mixer-wk 'http://127.0.0.1:8000/studio/?lang=en&fx=1'
// Append a viewport width and height, e.g. 390 844, to test a phone-sized layout.
// Set BUNLA_WK_QA to a fresh directory to save screenshots of this test view.
// No live playback, input permissions, installed app or persistent WebKit store.
#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>

@interface Probe : NSObject <WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate>
@end
@implementation Probe
- (void)userContentController:(WKUserContentController *)controller didReceiveScriptMessage:(WKScriptMessage *)message {
    NSString *line=[message.body description];
    puts(line.UTF8String);
    fflush(stdout);
    if ([line hasPrefix:@"IMAGE "]) {
        NSString *qa=NSProcessInfo.processInfo.environment[@"BUNLA_WK_QA"];
        NSString *name=[line substringFromIndex:6];
        WKWebView *web=message.webView;
        if (!qa.length || ![@[@"fx",@"mix",@"mix-wide",@"automation",@"master",@"keys",@"strings"] containsObject:name]) {
            [web evaluateJavaScript:@"window.wkReady=true" completionHandler:nil];
            return;
        }
        [web takeSnapshotWithConfiguration:nil completionHandler:^(NSImage *image,NSError *error){
            NSBitmapImageRep *bitmap=image ? [NSBitmapImageRep imageRepWithData:image.TIFFRepresentation] : nil;
            NSString *file=[qa stringByAppendingPathComponent:[name stringByAppendingString:@".png"]];
            if (!image || error || ![[bitmap representationUsingType:NSBitmapImageFileTypePNG properties:@{}] writeToFile:file atomically:YES]) {
                fprintf(stderr,"Could not save WebKit snapshot\n"); exit(1);
            }
            [web evaluateJavaScript:@"window.wkReady=true" completionHandler:nil];
        }];
        return;
    }
    if ([line hasPrefix:@"PASS "]) exit(0);
    if ([line hasPrefix:@"FAIL "]) exit(1);
}
- (void)webView:(WKWebView *)view didFailProvisionalNavigation:(WKNavigation *)nav withError:(NSError *)e {
    fprintf(stderr,"Navigation failed: %s\n",e.localizedDescription.UTF8String); exit(1);
}
- (void)webViewWebContentProcessDidTerminate:(WKWebView *)view {
    fprintf(stderr,"WebKit process exited unexpectedly\n"); exit(1);
}
- (void)webView:(WKWebView *)view requestMediaCapturePermissionForOrigin:(WKSecurityOrigin *)origin
    initiatedByFrame:(WKFrameInfo *)frame type:(WKMediaCaptureType)kind
    decisionHandler:(void (^)(WKPermissionDecision))decisionHandler {
    decisionHandler(WKPermissionDecisionDeny);
    fprintf(stderr,"Unexpected media input request\n"); exit(1);
}
@end

int main(int argc,const char **argv) {
  @autoreleasepool {
    if (argc!=2 && argc!=4) return 2;
    int width=argc==4?atoi(argv[2]):1280, height=argc==4?atoi(argv[3]):840;
    if(width<320 || height<320 || width>2560 || height>1600)return 2;
    NSURL *url=[NSURL URLWithString:@(argv[1])];
    if (![url.host isEqualToString:@"127.0.0.1"] || ![url.scheme isEqualToString:@"http"]) return 2;
    [NSApplication sharedApplication];
    [NSApp setActivationPolicy:NSApplicationActivationPolicyAccessory];
    Probe *probe=[Probe new];
    WKWebViewConfiguration *cfg=[WKWebViewConfiguration new];
    cfg.websiteDataStore=WKWebsiteDataStore.nonPersistentDataStore;
    cfg.mediaTypesRequiringUserActionForPlayback=WKAudiovisualMediaTypeAll;
    if (@available(macOS 14,*)) cfg.preferences.inactiveSchedulingPolicy=WKInactiveSchedulingPolicyNone;
    [cfg.userContentController addScriptMessageHandler:probe name:@"probe"];
    NSString *script=
      @"(() => {\n"
      @"const send=s=>window.webkit.messageHandlers.probe.postMessage(s);\n"
      @"const q=s=>document.querySelector(s), all=s=>[...document.querySelectorAll(s)];\n"
      @"const assert=(ok,label)=>{if(!ok)throw Error(label)};\n"
      @"const wait=n=>new Promise(r=>setTimeout(r,n));\n"
      @"async function until(label,test,ms=8000){\n"
      @"  const start=performance.now();\n"
      @"  while(!test()){\n"
      @"    if(performance.now()-start>ms)throw Error(label+' · '+[q('#toast')?.textContent,q('#modal[open]')?.textContent].filter(Boolean).join(' '));\n"
      @"    await wait(55);\n"
      @"  }\n"
      @"}\n"
      @"async function image(name){\n"
      @"  await wait(520);\n"
      @"  window.wkReady=false;send('IMAGE '+name);\n"
      @"  await until('Snapshot '+name,()=>window.wkReady);\n"
      @"}\n"
      @"const click=s=>{\n"
      @"  const el=q(s);\n"
      @"  assert(el&&!el.disabled,'Missing or disabled '+s);\n"
      @"  el.click();\n"
      @"};\n"
      @"const action=id=>click('[data-act=\"'+id+'\"]');\n"
      @"const choose=(s,v)=>{\n"
      @"  const el=q(s);el.value=v;assert(el.value===v,'Missing choice '+v);el.dispatchEvent(new Event('change',{bubbles:true}));\n"
      @"};\n"
      @"const painted=c=>{\n"
      @"  if(!c||c.clientWidth<80||c.width<100||!c.height)return false;\n"
      @"  const a=c.getContext('2d').getImageData(0,0,c.width,c.height).data;\n"
      @"  for(let i=3;i<a.length;i+=332)if(a[i])return true;\n"
      @"  return false;\n"
      @"};\n"
      @"window.addEventListener('error',e=>send('FAIL JS '+e.message+' '+e.filename+':'+e.lineno));\n"
      @"window.addEventListener('unhandledrejection',e=>send('FAIL rejection '+e.reason));\n"
      @"window.addEventListener('load',async()=>{\n"
      @"  try {\n"
      @"    send('WebKit '+navigator.userAgent+' · '+innerWidth+' x '+innerHeight);\n"
      @"    await until('WASM boot',()=>document.body.dataset.audio==='wasm',12000);\n"
      @"    assert(q('#title')?.textContent==='Parallel Canon in D'&&all('.lane').length===4,'Expected four-track Parallel Canon');\n"
      @"    await until('Parallel rig',()=>q('#fx-layer[open]')&&all('.fxg-unit').length===5&&all('[data-cable]').length===7);\n"
      @"    await image('fx');\n"
      @"    const by=()=>q('[data-fx=bypass]').getAttribute('aria-pressed');\n"
      @"    click('[data-fx=bypass]');assert(by()==='true','Bypass failed');\n"
      @"    click('[data-fx=undo]');assert(by()==='false','Undo bypass failed');\n"
      @"    click('[data-fx=redo]');assert(by()==='true','Redo bypass failed');\n"
      @"    click('[data-fx=undo]');click('[data-fx=back]');\n"
      @"    send('Graph · five pedals, seven cables, bypass and history');\n"
      @"    assert(all('.mx-strip').length===4,'Missing channels');\n"
      @"    await image('mix');\n"
      @"    if(innerHeight<=520&&innerWidth>innerHeight){\n"
      @"      assert(q('#workspace.mix-focus'),'Landscape mixer should expand on entry');\n"
      @"      await image('mix-wide');\n"
      @"    }\n"
      @"    assert(q('.mx-head').scrollWidth<=q('.mx-head').clientWidth+2,'Mixer header overflow');\n"
      @"    assert(q('.mx-volume').getBoundingClientRect().height>72,'Mixer fader target height');\n"
      @"    const drive=()=>q('.mx-console [data-mix=drive][data-index=\"0\"]');\n"
      @"    drive().dispatchEvent(new KeyboardEvent('keydown',{key:'End',bubbles:true,cancelable:true}));\n"
      @"    assert(drive().value==='1','Drive edit failed');\n"
      @"    action('undo');assert(+drive().value===0,'Undo drive failed');\n"
      @"    click('[data-pane=rooms]');assert(all('.mx-room').length===2,'Room returns');\n"
      @"    click('[data-pane=duck]');assert(q('[data-source=\"2\"]').value==='3','Sidechain source');\n"
      @"    click('[data-pane=mix]');click('[data-mx=automate]');\n"
      @"    await until('Automation canvas',()=>painted(q('.autoplot canvas')));\n"
      @"    assert(all('.autolanes [data-lane]').length===7,'Automation lane count');\n"
      @"    await image('automation');\n"
      @"    const points=()=>q('[data-lane=pitch] b').textContent;\n"
      @"    click('[data-lane=pitch]');assert(points()==='4','Pitch points');\n"
      @"    choose('[data-auto-select=preset]','rise');assert(points()==='2','Ramp');\n"
      @"    click('[data-auto=undo]');assert(points()==='4','Undo automation');\n"
      @"    click('[data-auto=back]');\n"
      @"    send('Console · channel edit, room returns, ducking, automation preset and undo');\n"
      @"    click('[data-pane=master]');click('[data-mx=analyze]');\n"
      @"    await until('Master analyzer',()=>q('#mix-apply'),20000);\n"
      @"    const readings=all('.mix-readings strong').map(el=>Number(el.textContent));\n"
      @"    assert(readings.length===3&&readings.every(n=>Number.isFinite(n)&&n<0&&n>-80),'Meter readings '+readings);\n"
      @"    assert(all('.mix-wave rect').length>=100,'Missing mix waveform');\n"
      @"    send('Master · LUFS, dBTP, dBFS = '+readings.join(', '));\n"
      @"    await image('master');\n"
      @"    const gain=()=>q('.mx-console [data-mix=gainDB]').value, prior=gain();\n"
      @"    click('#mix-apply');assert(gain()!==prior,'Master gain unchanged');\n"
      @"    action('undo');assert(gain()===prior,'Undo master gain');\n"
      @"    action('tab:stage');\n"
      @"    await until('Guitar body',()=>painted(q('#instrument-host[data-voice=guitar] canvas')));\n"
      @"    assert(all('#instrument-host canvas').length===2,'Missing dynamic strings layer');\n"
      @"    action('select:1');\n"
      @"    await until('Piano',()=>q('.manual .ivory')&&q('.manual .ebony'));\n"
      @"    click('.duo');assert(all('.manual').length===2,'Dual manuals');\n"
      @"    click('.pedal');assert(q('.pedal').getAttribute('aria-pressed')==='true','Pedal latch');\n"
      @"    click('.pedal');if(!q('#workspace.stage-focus'))action('stage-zoom');\n"
      @"    await image('keys');\n"
      @"    assert(q('#workspace.stage-focus'),'Stage focus');\n"
      @"    choose('#stage-track','0');\n"
      @"    await until('Expanded guitar',()=>painted(q('#instrument-host[data-voice=guitar] canvas')));\n"
      @"    choose('#voice','guzheng');\n"
      @"    await until('Guzheng',()=>painted(q('#instrument-host[data-voice=guzheng] canvas')));\n"
      @"    await image('strings');\n"
      @"    action('undo');\n"
      @"    await until('Restore guitar',()=>painted(q('#instrument-host[data-voice=guitar] canvas')));\n"
      @"    send('Stage · painted guitar, keyboard, two manuals, sustain, zoom and guzheng');\n"
      @"    const mod=file=>import(new URL(file,location.href).href);\n"
      @"    const {Engine}=await mod('./engine/engine.js'),{demo}=await mod('./presets.js');\n"
      @"    const blob=await new Engine().wav(demo('parallel'));\n"
      @"    const wav=await blob.arrayBuffer(),h=new DataView(wav);\n"
      @"    assert(h.getUint32(0)===0x52494646&&h.getUint16(22,true)===2&&h.getUint32(24,true)===48000&&h.getUint16(34,true)===16,'Bad stereo WAV');\n"
      @"    assert(wav.byteLength>3400000&&new Uint8Array(wav,44).some(Boolean),'Silent WAV');\n"
      @"    await wait(100);\n"
      @"    send('PASS WKWebView · Parallel Canon, graph, mixer, automation, master, stage, 48 kHz stereo WAV '+wav.byteLength+' bytes');\n"
      @"  }catch(e){send('FAIL '+e+' '+(e.stack||''));}\n"
      @"});\n"
      @"})();\n";
    [cfg.userContentController addUserScript:[[WKUserScript alloc] initWithSource:script injectionTime:WKUserScriptInjectionTimeAtDocumentStart forMainFrameOnly:YES]];
    NSRect frame=NSMakeRect(0,0,width,height);
    WKWebView *view=[[WKWebView alloc] initWithFrame:frame configuration:cfg];
    view.navigationDelegate=probe;
    view.UIDelegate=probe;
    NSWindow *window=[[NSWindow alloc] initWithContentRect:frame styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:NO];
    window.contentView=view;
    // Unordered windows suspend animation frames, even with active scheduling.
    // Keep this non-activating window behind other apps and ignore mouse events.
    window.ignoresMouseEvents=YES;
    window.alphaValue=.01;
    [window orderBack:nil];
    [view loadRequest:[NSURLRequest requestWithURL:url]];
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW,60*NSEC_PER_SEC),dispatch_get_main_queue(),^{
        fprintf(stderr,"WebKit timeout at %s\n",window.contentView==view?view.URL.absoluteString.UTF8String:"unknown");
        exit(1);
    });
    [NSApp run];
  }
  return 1;
}
