// SPDX-License-Identifier: Apache-2.0
// macOS WebKit smoke test. Run against a local Studio served by HTTP.
// clang -fobjc-arc -framework Cocoa -framework WebKit checks/webkit.m -o /tmp/bunla-wk
#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>

@interface Probe : NSObject<WKScriptMessageHandler>
@end
@implementation Probe
- (void)userContentController:(WKUserContentController *)controller didReceiveScriptMessage:(WKScriptMessage *)message {
    NSString *line = [message.body description];
    puts(line.UTF8String);
    if ([line hasPrefix:@"Play "]) {
        NSArray *values = [line componentsSeparatedByString:@" "];
        WKWebView *web = message.webView;
        NSPoint point = NSMakePoint([values[1] doubleValue], [values[2] doubleValue]);
        if (!web.isFlipped) point.y = NSHeight(web.bounds)-point.y;
        point = [web convertPoint:point toView:nil];
        // WebKit requires a trusted press to resume Web Audio on some systems.
        for (int action = 0; action <= 1; ++action) {
            NSEvent *event = [NSEvent mouseEventWithType:action ? NSEventTypeLeftMouseUp : NSEventTypeLeftMouseDown
                 location:point modifierFlags:0 timestamp:NSProcessInfo.processInfo.systemUptime
                 windowNumber:web.window.windowNumber context:nil eventNumber:1+action clickCount:1 pressure:1.0];
            NSView *hit = [web hitTest:[web.superview convertPoint:point fromView:nil]];
            if (action) [hit mouseUp:event]; else [hit mouseDown:event];
        }
    }
    if ([line hasPrefix:@"PASS"]) exit(0);
    if ([line hasPrefix:@"FAIL"]) exit(1);
}
@end

int main(int argc, const char **argv) {
    @autoreleasepool {
        if (argc != 2) return 2;
        NSURL *url = [NSURL URLWithString:@(argv[1])];
        if (![url.host isEqualToString:@"127.0.0.1"]) return 2;
        [NSApplication sharedApplication];
        [NSApp setActivationPolicy:NSApplicationActivationPolicyRegular];
        WKWebViewConfiguration *config = [WKWebViewConfiguration new];
        config.websiteDataStore = WKWebsiteDataStore.nonPersistentDataStore;
        config.mediaTypesRequiringUserActionForPlayback = WKAudiovisualMediaTypeNone;
        [config.userContentController addScriptMessageHandler:[Probe new] name:@"check"];
        NSString *test =
            @"const send = s => window.webkit.messageHandlers.check.postMessage(s);"
            @"window.addEventListener('error', e => send('FAIL ' + e.message));"
            @"window.addEventListener('unhandledrejection', e => send('FAIL ' + e.reason));"
            // Keep the audio device silent. The worklet continues to run.
            @"const connect = AudioNode.prototype.connect;"
            @"AudioWorkletNode.prototype.connect = function(dest) {"
            @" send('AudioWorklet ready'); const mute = this.context.createGain(); mute.gain.value = 0;"
            @" connect.call(this,mute); mute.connect(dest); return dest;"
            @"};"
            @"const wait = n => new Promise(r => setTimeout(r,n));"
            @"window.addEventListener('load',async () => {"
            @" const q = s => document.querySelector(s);"
            @" const click = act => q('[data-act=\"'+act+'\"]').click();"
            @" for(let n=0;n<150 && document.body.dataset.audio!=='wasm';n++)await wait(60);"
            @" if(document.body.dataset.audio!=='wasm')return send('FAIL loading '+q('#toast').textContent);"
            @" if(document.querySelectorAll('.lane').length!==5) return send('FAIL layout');"
            @" click('faster'); await wait(250); click('undo');"
            @" if(q('#bpm').value!=='88') return send('FAIL undo');"
            @" const b=q('[data-act=play]').getBoundingClientRect();send('Play '+(b.left+b.width/2)+' '+(b.top+b.height/2));for(let j=0;j<40 && q('#clock').textContent==='01.1.1';j++)await wait(150);"
            @" const result=q('#clock').textContent!=='01.1.1';"
            @" if (!result) {"
            @"   if(!q('[data-act=listen]')) return send('FAIL no live clock or offline render option');"
            @"   click('listen');for(let n=0;n<50&&!q('audio');n++)await wait(100);"
            @"   const player=q('audio');if(!player)return send('FAIL missing rendered audio');"
            @"   const stereo=await (await fetch(player.src)).arrayBuffer();"
            @"   if(stereo.byteLength<4000000||!new Uint8Array(stereo,44).some(Boolean))return send('FAIL empty fallback');"
            @"   send('INFO Audio clock unavailable. Verified the rendered listening copy.');"
            @"   click('close');"
            @" }"
            @" if(document.body.classList.contains('playing'))click('play');"
            @" const {Engine}=await import(new URL('./engine/engine.js',location.href));const {demo}=await import(new URL('./presets.js',location.href));"
            @" const data = new Uint8Array(await (await new Engine().wav(demo('duet'))).arrayBuffer());"
            @" if(data.length<500000 || !data.subarray(44).some(Boolean))return send('FAIL WAV');"
            @" if(!result)return send('PASS macOS WebKit · WASM, edits, undo, suspended output fallback and stereo WAV. Live playback unverified.');"
            @" send('PASS macOS WebKit · edits, undo, WASM, AudioWorklet playback and stereo WAV · '+data.length+' bytes');"
            @"});";
        [config.userContentController addUserScript:[[WKUserScript alloc] initWithSource:test injectionTime:WKUserScriptInjectionTimeAtDocumentStart forMainFrameOnly:YES]];
        WKWebView *view = [[WKWebView alloc] initWithFrame:NSMakeRect(0,0,1024,768) configuration:config];
        NSWindow *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0,0,720,660) styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO];
        window.title = @"Bunla Studio · WebKit check";
        window.contentView = view;
        [window makeKeyAndOrderFront:nil];
        [NSApp activate];
        [view loadRequest:[NSURLRequest requestWithURL:url]];
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 25*NSEC_PER_SEC), dispatch_get_main_queue(), ^{
            fprintf(stderr, "WebKit timeout at %s\n", view.URL.absoluteString.UTF8String);
            exit(1);
        });
        [NSApp run];
    }
    return 1;
}
