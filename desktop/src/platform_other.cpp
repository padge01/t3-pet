// Only for trying the app on a Linux desktop while working on it. The pet itself runs in Quickshell there.
#include "platform.h"

#include <QWindow>

void Platform::raise(QWindow *, bool) {}
void Platform::keepOrder(QWindow *, bool) {}
void Platform::letClicksThrough(QWindow *window, bool through) { window->setFlag(Qt::WindowTransparentForInput, through); }
void Platform::takeKeyboard(QWindow *, bool) {}
void Platform::allowOthersToTheFront() {}
void Platform::useTerminal() {}
bool Platform::startsAtLogin() { return false; }
void Platform::setStartsAtLogin(bool) {}
