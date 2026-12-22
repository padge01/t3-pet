#include "platform.h"

#include <QCoreApplication>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QWindow>

#import <AppKit/AppKit.h>

static NSWindow *native(QWindow *window) {
    return window->handle() ? reinterpret_cast<NSView *>(window->winId()).window : nil;
}

// A panel that is told this keeps the app you are working in active, also when you click the pet.
@interface NSPanel (T3Pet)
- (void)_setPreventsActivation:(BOOL)prevents;
@end

void Platform::raise(QWindow *window, bool overFullscreen) {
    NSWindow *panel = native(window);
    if (!panel) return;
    panel.level = NSStatusWindowLevel;
    panel.collectionBehavior = NSWindowCollectionBehaviorCanJoinAllSpaces | NSWindowCollectionBehaviorStationary | NSWindowCollectionBehaviorIgnoresCycle |
                               (overFullscreen ? NSWindowCollectionBehaviorFullScreenAuxiliary : NSWindowCollectionBehaviorFullScreenNone);
    panel.hidesOnDeactivate = NO;
    panel.hasShadow = NO;
    if ([panel isKindOfClass:NSPanel.class]) {
        panel.styleMask |= NSWindowStyleMaskNonactivatingPanel;
        if ([panel respondsToSelector:@selector(_setPreventsActivation:)]) [static_cast<NSPanel *>(panel) _setPreventsActivation:YES];
    }
}

void Platform::keepOrder(QWindow *, bool) {}

void Platform::letClicksThrough(QWindow *window, bool through) { native(window).ignoresMouseEvents = through; }

void Platform::takeKeyboard(QWindow *window, bool take) {
    if (take) [native(window) makeKeyWindow];
    else [native(window) resignKeyWindow];
}

void Platform::allowOthersToTheFront() {}

void Platform::useTerminal() {}

static NSString *const AGENT = @"com.padge01.t3-pet";

static QString agentFile() { return QDir::homePath() + QStringLiteral("/Library/LaunchAgents/com.padge01.t3-pet.plist"); }

bool Platform::startsAtLogin() { return QFile::exists(agentFile()); }

void Platform::setStartsAtLogin(bool on) {
    if (!on) {
        QFile::remove(agentFile());
        return;
    }
    QDir().mkpath(QFileInfo(agentFile()).path());
    NSDictionary *agent = @{
        @"Label" : AGENT,
        @"RunAtLoad" : @YES,
        @"ProgramArguments" : @[ @"/usr/bin/open", @"-g", NSBundle.mainBundle.bundlePath ],
    };
    [agent writeToURL:[NSURL fileURLWithPath:agentFile().toNSString()] error:nil];
}
