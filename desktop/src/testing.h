// Only in builds made with -DTESTING=ON: drives the pet without touching the real pointer or screen.
#pragma once
#include <QCursor>
#include <QString>

#ifdef T3_PET_TESTING
#include <optional>
namespace Testing {
inline std::optional<QPoint> pointer;
QString run(const QString &command);
} // namespace Testing
inline QPoint pointerPosition() { return Testing::pointer.value_or(QCursor::pos()); }
#else
inline QPoint pointerPosition() { return QCursor::pos(); }
#endif
