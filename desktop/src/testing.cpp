#include "testing.h"
#include "quickshell.h"

#include <QCoreApplication>
#include <QGuiApplication>
#include <QImage>
#include <QKeyEvent>
#include <QMouseEvent>
#include <QPainter>
#include <QScreen>

static QList<PanelWindow *> panels() {
    QList<PanelWindow *> found;
    for (QWindow *window : QGuiApplication::topLevelWindows())
        if (auto *panel = qobject_cast<PanelWindow *>(window)) found << panel;
    return found;
}

// move X Y | press X Y [right] | release X Y [right] | type TEXT | shot FILE | windows
QString Testing::run(const QString &command) {
    static PanelWindow *held = nullptr;
    const QStringList words = command.split(QLatin1Char(' '));
    const QString what = words.value(0);
    if (what == QLatin1String("windows")) {
        QStringList lines{QStringLiteral("pointer %1,%2").arg(pointerPosition().x()).arg(pointerPosition().y())};
        for (QScreen *screen : QGuiApplication::screens())
            lines << QStringLiteral("screen %1 %2,%3 %4x%5 @%6").arg(screen->name()).arg(screen->geometry().x()).arg(screen->geometry().y()).arg(screen->geometry().width()).arg(screen->geometry().height()).arg(screen->devicePixelRatio());
        for (PanelWindow *panel : panels())
            lines << QStringLiteral("window on %1 %2,%3 %4x%5 visible=%6 clicks=%7 id=%8").arg(panel->shellScreen() ? panel->shellScreen()->name() : QString()).arg(panel->x()).arg(panel->y()).arg(panel->width()).arg(panel->height()).arg(panel->isVisible()).arg(panel->letsClicksThrough() ? "through" : "taken").arg(panel->winId());
        return lines.join(QLatin1Char('\n'));
    }
    if (what == QLatin1String("shot")) {
        int n = 0;
        QStringList saved;
        for (PanelWindow *panel : panels()) {
            QImage image = panel->grabWindow();
            QImage backed(image.size(), QImage::Format_RGB32);
            backed.setDevicePixelRatio(image.devicePixelRatio());
            backed.fill(QColor(QStringLiteral("#5b6b7b")));
            QPainter(&backed).drawImage(0, 0, image);
            const QString file = QStringLiteral("%1-%2.png").arg(command.mid(5)).arg(n++);
            saved << file + (backed.save(file) ? QString() : QStringLiteral(" (failed)"));
        }
        return saved.join(QLatin1Char('\n'));
    }
    if (what == QLatin1String("type")) {
        for (PanelWindow *panel : panels())
            for (const QChar letter : command.mid(5)) {
                QKeyEvent press(QEvent::KeyPress, 0, Qt::NoModifier, QString(letter));
                QCoreApplication::sendEvent(panel, &press);
            }
        return QStringLiteral("typed");
    }
    const QPoint at(words.value(1).toInt(), words.value(2).toInt());
    const Qt::MouseButton button = words.value(3) == QLatin1String("right") ? Qt::RightButton : Qt::LeftButton;
    pointer = at;
    PanelWindow *target = held;
    for (PanelWindow *panel : panels()) {
        panel->watchPointer();
        if (!target && !panel->letsClicksThrough() && panel->geometry().contains(at)) target = panel;
    }
    if (!target) return QStringLiteral("falls through");
    const QPointF local = at - target->position();
    const bool press = what == QLatin1String("press");
    const bool release = what == QLatin1String("release");
    QMouseEvent event(press ? QEvent::MouseButtonPress : release ? QEvent::MouseButtonRelease : QEvent::MouseMove, local, QPointF(at), press || release ? button : Qt::NoButton, press || (held && !release) ? button : Qt::NoButton, Qt::NoModifier);
    held = press ? target : release ? nullptr : held;
    QCoreApplication::sendEvent(target, &event);
    return QStringLiteral("sent");
}
