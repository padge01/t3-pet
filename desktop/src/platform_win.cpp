#include "platform.h"

#include <QCoreApplication>
#include <QDir>
#include <QSettings>
#include <QWindow>

#include <windows.h>

#include <cstdio>

static HWND native(QWindow *window) { return window->handle() ? reinterpret_cast<HWND>(window->winId()) : nullptr; }

/** Whether the app in front fills the monitor the pet is on. */
static HWND fullscreenApp(HWND pet) {
    HWND front = GetForegroundWindow();
    if (!front || front == pet || front == GetShellWindow()) return nullptr;
    wchar_t name[64] = L"";
    GetClassNameW(front, name, 64);
    if (!wcscmp(name, L"WorkerW") || !wcscmp(name, L"Progman")) return nullptr;
    HMONITOR monitor = MonitorFromWindow(pet, MONITOR_DEFAULTTONEAREST);
    if (MonitorFromWindow(front, MONITOR_DEFAULTTONEAREST) != monitor) return nullptr;
    MONITORINFO info{sizeof(info), {}, {}, 0};
    RECT rect;
    if (!GetMonitorInfoW(monitor, &info) || !GetWindowRect(front, &rect)) return nullptr;
    const RECT &all = info.rcMonitor;
    return rect.left <= all.left && rect.top <= all.top && rect.right >= all.right && rect.bottom >= all.bottom ? front : nullptr;
}

static void place(HWND pet, HWND after) { SetWindowPos(pet, after, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOOWNERZORDER); }

void Platform::raise(QWindow *window, bool overFullscreen) {
    HWND pet = native(window);
    if (!pet) return;
    // Otherwise Windows takes a window this large for a full-screen app and moves the taskbar behind it.
    SetPropW(pet, L"NonRudeHWND", reinterpret_cast<HANDLE>(TRUE));
    keepOrder(window, overFullscreen);
}

void Platform::keepOrder(QWindow *window, bool overFullscreen) {
    HWND pet = native(window);
    if (!pet) return;
    HWND app = overFullscreen ? nullptr : fullscreenApp(pet);
    if (app) {
        place(pet, HWND_NOTOPMOST);
        place(pet, app);
    } else {
        place(pet, HWND_TOPMOST);
    }
}

void Platform::letClicksThrough(QWindow *window, bool through) {
    HWND pet = native(window);
    if (!pet) return;
    const LONG_PTR style = GetWindowLongPtrW(pet, GWL_EXSTYLE);
    const LONG_PTR wanted = through ? style | WS_EX_LAYERED | WS_EX_TRANSPARENT : style & ~static_cast<LONG_PTR>(WS_EX_TRANSPARENT);
    if (wanted == style) return;
    SetWindowLongPtrW(pet, GWL_EXSTYLE, wanted);
    if (!(style & WS_EX_LAYERED)) SetLayeredWindowAttributes(pet, 0, 255, LWA_ALPHA);
}

void Platform::takeKeyboard(QWindow *window, bool take) {
    static HWND before = nullptr;
    HWND pet = native(window);
    if (take) {
        before = GetForegroundWindow();
        SetForegroundWindow(pet);
    } else if (before && GetForegroundWindow() == pet) {
        SetForegroundWindow(before);
        before = nullptr;
    }
}

void Platform::allowOthersToTheFront() { AllowSetForegroundWindow(ASFW_ANY); }

// Windows gives an app with windows no terminal, so borrow the one it was started from, unless its output already goes somewhere.
void Platform::useTerminal() {
    if (GetFileType(GetStdHandle(STD_OUTPUT_HANDLE)) != FILE_TYPE_UNKNOWN || !AttachConsole(ATTACH_PARENT_PROCESS)) return;
    freopen("CONOUT$", "w", stdout);
    freopen("CONOUT$", "w", stderr);
}

static QSettings loginItems() { return QSettings(QStringLiteral("HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Run"), QSettings::NativeFormat); }

bool Platform::startsAtLogin() { return loginItems().contains(QStringLiteral("T3 Pet")); }

void Platform::setStartsAtLogin(bool on) {
    if (on) loginItems().setValue(QStringLiteral("T3 Pet"), QStringLiteral("\"%1\"").arg(QDir::toNativeSeparators(QCoreApplication::applicationFilePath())));
    else loginItems().remove(QStringLiteral("T3 Pet"));
}
