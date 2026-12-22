// What each system needs of its own.
#pragma once

#include <QString>

class QWindow;

namespace Platform {
/** Above everything else on every desktop, without ever taking the focus. */
void raise(QWindow *window, bool overFullscreen);
/** Called now and again, for systems where the order of windows has to be looked after. */
void keepOrder(QWindow *window, bool overFullscreen);
void letClicksThrough(QWindow *window, bool through);
/** Lets the window take typing, or gives the keyboard back. */
void takeKeyboard(QWindow *window, bool take);
/** So that T3 Code may come to the front when the pet opens it. */
void allowOthersToTheFront();
/** Lets commands such as "t3-pet help" answer in the terminal they were typed in. */
void useTerminal();
bool startsAtLogin();
void setStartsAtLogin(bool on);
} // namespace Platform
