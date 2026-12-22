#include "quickshell.h"
#include "platform.h"
#include "testing.h"

#include <QClipboard>
#include <QDir>
#include <QFile>
#include <QGuiApplication>
#include <QMouseEvent>
#include <QQmlContext>
#include <QQmlEngine>
#include <QScreen>

#include <algorithm>

// --- Screens and the Quickshell object ---

ShellScreen::ShellScreen(QScreen *screen, const QString &name, QObject *parent) : QObject(parent), m_screen(screen), m_name(name) {
    connect(screen, &QScreen::geometryChanged, this, &ShellScreen::changed);
}

void ShellScreen::setName(const QString &name) {
    if (m_name == name) return;
    m_name = name;
    emit changed();
}

QRect ShellScreen::geometry() const { return m_screen ? m_screen->geometry() : QRect(); }

Shell::Shell(const QString &dir) : shellDir(dir) {
    readScreens();
    connect(qGuiApp, &QGuiApplication::screenAdded, this, &Shell::readScreens);
    connect(qGuiApp, &QGuiApplication::screenRemoved, this, &Shell::readScreens);
    connect(qGuiApp, &QGuiApplication::primaryScreenChanged, this, &Shell::readScreens);
    connect(QGuiApplication::clipboard(), &QClipboard::dataChanged, this, &Shell::clipboardTextChanged);
}

void Shell::readScreens() {
    QList<ShellScreen *> before = m_screens;
    QList<ShellScreen *> now;
    QStringList names;
    for (QScreen *screen : QGuiApplication::screens()) {
        // Two of the same monitor share a name, and the pet remembers its monitor by name.
        const QString model = screen->name().isEmpty() ? QStringLiteral("Screen") : screen->name();
        QString name = model;
        for (int n = 2; names.contains(name); n++) name = QStringLiteral("%1 (%2)").arg(model).arg(n);
        names << name;
        const auto known = std::find_if(before.begin(), before.end(), [&](ShellScreen *s) { return s->screen() == screen; });
        if (known == before.end()) {
            now << new ShellScreen(screen, name, this);
        } else {
            (*known)->setName(name);
            now << *known;
            before.erase(known);
        }
    }
    m_screens = now;
    m_list.clear();
    for (ShellScreen *screen : now) m_list << QVariant::fromValue(screen);
    emit screensChanged();
    for (ShellScreen *gone : before) gone->deleteLater();
}

QString Shell::clipboardText() const { return QGuiApplication::clipboard()->text(); }
void Shell::setClipboardText(const QString &text) { QGuiApplication::clipboard()->setText(text); }

bool Shell::startsAtLogin() const { return Platform::startsAtLogin(); }
void Shell::setStartsAtLogin(bool on) {
    Platform::setStartsAtLogin(on);
    emit startsAtLoginChanged();
}

QVariant Shell::env(const QString &name) const {
    if (name == QLatin1String("HOME")) return QDir::homePath();
    return qEnvironmentVariableIsSet(name.toUtf8()) ? QVariant(qEnvironmentVariable(name.toUtf8())) : QVariant::fromValue(nullptr);
}

void Shell::execDetached(const QStringList &command) const {
    if (!command.isEmpty()) QProcess::startDetached(command.first(), command.mid(1));
}

QPoint Shell::pointer() const { return pointerPosition(); }

// --- Repeating things ---

void Variants::setModel(const QVariant &model) {
    m_model = model;
    emit modelChanged();
    if (m_complete) update();
}

void Variants::componentComplete() {
    m_complete = true;
    update();
}

void Variants::update() {
    if (!m_delegate) return;
    QVariantList wanted = m_model.canConvert<QJSValue>() ? m_model.value<QJSValue>().toVariant().toList() : m_model.toList();
    auto old = m_made;
    m_made.clear();
    for (const QVariant &value : wanted) {
        const auto known = std::find_if(old.begin(), old.end(), [&](const auto &made) { return made.first == value; });
        if (known != old.end()) {
            m_made << *known;
            old.erase(known);
            continue;
        }
        QObject *made = m_delegate->createWithInitialProperties({{QStringLiteral("modelData"), value}}, m_delegate->creationContext());
        if (!made) {
            qWarning().noquote() << m_delegate->errorString();
            continue;
        }
        made->setParent(this);
        m_made << qMakePair(value, made);
    }
    for (const auto &gone : old) delete gone.second;
}

QVariant ScriptModel::data(const QModelIndex &index, int role) const {
    return role == Qt::UserRole && index.isValid() && index.row() < m_values.size() ? m_values.at(index.row()) : QVariant();
}

void ScriptModel::setValues(const QVariantList &values) {
    if (values == m_values) return;
    for (int i = m_values.size() - 1; i >= 0; i--) {
        if (values.contains(m_values.at(i))) continue;
        beginRemoveRows({}, i, i);
        m_values.removeAt(i);
        endRemoveRows();
    }
    for (int i = 0; i < values.size(); i++) {
        if (i < m_values.size() && m_values.at(i) == values.at(i)) continue;
        const int from = m_values.indexOf(values.at(i), i);
        if (from > i) {
            beginMoveRows({}, from, from, {}, i);
            m_values.move(from, i);
            endMoveRows();
        } else {
            beginInsertRows({}, i, i);
            m_values.insert(i, values.at(i));
            endInsertRows();
        }
    }
    if (m_values.size() > values.size()) {
        beginRemoveRows({}, values.size(), m_values.size() - 1);
        m_values.resize(values.size());
        endRemoveRows();
    }
    emit valuesChanged();
}

// --- The window ---

bool Region::contains(QPointF point) const {
    if (width > 0 && height > 0 && QRectF(x, y, width, height).contains(point)) return true;
    return std::any_of(m_regions.begin(), m_regions.end(), [&](const Region *region) { return region->contains(point); });
}

WlrLayershell *WlrLayershell::qmlAttachedProperties(QObject *object) {
    auto *layershell = new WlrLayershell(object);
    if (auto *window = qobject_cast<PanelWindow *>(object)) window->setLayershell(layershell);
    return layershell;
}

PanelWindow::PanelWindow() {
    setFlags(Qt::Tool | Qt::FramelessWindowHint | Qt::WindowStaysOnTopHint | Qt::NoDropShadowWindowHint | Qt::WindowDoesNotAcceptFocus);
    m_pointer.setInterval(33);
    m_order.setInterval(1000);
    connect(&m_pointer, &QTimer::timeout, this, &PanelWindow::watchPointer);
    connect(&m_order, &QTimer::timeout, this, [this] { Platform::keepOrder(this, !m_layershell || m_layershell->layer == WlrLayer::Overlay); });
}

void PanelWindow::setShellScreen(ShellScreen *screen) {
    if (m_screen == screen) return;
    if (m_screen) m_screen->disconnect(this);
    m_screen = screen;
    if (screen) connect(screen, &ShellScreen::changed, this, &PanelWindow::fit);
    fit();
    emit shellScreenChanged();
}

void PanelWindow::setLayershell(WlrLayershell *layershell) {
    m_layershell = layershell;
    connect(layershell, &WlrLayershell::layerChanged, this, &PanelWindow::applyLayer);
    connect(layershell, &WlrLayershell::keyboardFocusChanged, this, &PanelWindow::applyFocus);
}

void PanelWindow::fit() {
    if (!m_screen || !m_screen->screen()) return;
    setScreen(m_screen->screen());
    setGeometry(m_screen->geometry());
}

void PanelWindow::componentComplete() {
    fit();
    create();
    applyLayer();
    m_through = true;
    Platform::letClicksThrough(this, true);
    show();
    // Some systems only take these once the window is on screen.
    applyLayer();
    Platform::letClicksThrough(this, true);
    applyFocus();
    m_pointer.start();
    m_order.start();
}

void PanelWindow::applyLayer() {
    if (handle()) Platform::raise(this, !m_layershell || m_layershell->layer == WlrLayer::Overlay);
}

void PanelWindow::applyFocus() {
    const bool typing = m_layershell && m_layershell->keyboardFocus != WlrKeyboardFocus::None;
    if (!handle() || typing == m_typing) return;
    m_typing = typing;
    setFlag(Qt::WindowDoesNotAcceptFocus, !typing);
    // Changing a flag puts the system's own settings back to Qt's.
    applyLayer();
    Platform::letClicksThrough(this, m_through);
    Platform::takeKeyboard(this, typing);
    if (typing) requestActivate();
}

/** Only the companion and open popups take clicks. The systems can't be told so in advance, so look where the pointer is. */
void PanelWindow::watchPointer() {
    // A press that began here belongs here until it ends, also when it is dragged elsewhere.
    if (!m_through && QGuiApplication::mouseButtons() != Qt::NoButton) return;
    const QPoint global = pointerPosition();
    const QPointF local = global - position();
    const bool ours = QRectF(QPointF(), size()).contains(local) && (!m_mask || m_mask->contains(local));
    if (ours != m_through) return;
    m_through = !ours;
    Platform::letClicksThrough(this, m_through);
    if (m_through) {
        QEvent leave(QEvent::Leave);
        QCoreApplication::sendEvent(this, &leave);
    } else {
        QMouseEvent move(QEvent::MouseMove, local, QPointF(global), Qt::NoButton, Qt::NoButton, Qt::NoModifier);
        QCoreApplication::sendEvent(this, &move);
    }
}

bool PanelWindow::event(QEvent *event) {
    if (event->type() == QEvent::DevicePixelRatioChange) emit densityChanged();
    return QQuickWindow::event(event);
}

// --- Processes and files ---

void SplitParser::add(const QByteArray &bytes) {
    m_rest += bytes;
    for (qsizetype end; (end = m_rest.indexOf('\n')) >= 0;) {
        const QString line = QString::fromUtf8(m_rest.first(end));
        m_rest.remove(0, end + 1);
        emit read(line);
    }
}

void StdioCollector::add(const QByteArray &bytes) {
    m_bytes += bytes;
    emit textChanged();
}

Process::Process(QObject *parent) : QObject(parent) {
    connect(&m_process, &QProcess::readyReadStandardOutput, this, &Process::drain);
    connect(&m_process, &QProcess::readyReadStandardError, this, &Process::drain);
    connect(&m_process, &QProcess::finished, this, [this](int code, QProcess::ExitStatus status) { finish(code, status); });
    connect(&m_process, &QProcess::errorOccurred, this, [this](QProcess::ProcessError error) {
        if (error != QProcess::FailedToStart) return;
        qWarning().noquote() << "t3-pet:" << m_process.program() << m_process.errorString();
        // Later, so that whoever started it has finished setting it up.
        QTimer::singleShot(0, this, [this] { finish(127, 1); });
    });
}

Process::~Process() {
    m_process.disconnect(this);
    if (m_process.state() == QProcess::NotRunning) return;
    m_process.kill();
    m_process.waitForFinished(500);
}

void Process::setRunning(bool running) {
    if (running == m_running) return;
    m_running = running;
    emit runningChanged();
    if (!m_complete) return;
    if (running) start();
    else m_process.terminate();
}

void Process::componentComplete() {
    m_complete = true;
    if (m_running) start();
}

void Process::start() {
    if (m_command.isEmpty()) return finish(127, 1);
    Platform::allowOthersToTheFront();
    m_process.start(m_command.first(), m_command.mid(1), QIODevice::ReadOnly);
}

void Process::drain() {
    const QByteArray out = m_process.readAllStandardOutput();
    const QByteArray err = m_process.readAllStandardError();
    if (m_out && !out.isEmpty()) m_out->add(out);
    if (m_err && !err.isEmpty()) m_err->add(err);
}

void Process::finish(int code, int status) {
    drain();
    if (m_out) m_out->end();
    if (m_err) m_err->end();
    m_running = false;
    emit runningChanged();
    emit exited(code, status);
}

FileView::FileView(QObject *parent) : QObject(parent) {
    m_load.setSingleShot(true);
    connect(&m_load, &QTimer::timeout, this, [this] {
        QFile file(m_path);
        if (!file.open(QIODevice::ReadOnly)) {
            if (m_printErrors) qWarning().noquote() << "t3-pet:" << m_path << file.errorString();
            emit loadFailed(file.error());
            return;
        }
        m_text = QString::fromUtf8(file.readAll());
        // A file that was replaced rather than written to has to be watched anew.
        if (m_watch && !m_watcher.files().contains(m_path)) m_watcher.addPath(m_path);
        emit loaded();
    });
    connect(&m_watcher, &QFileSystemWatcher::fileChanged, this, &FileView::fileChanged);
}

void FileView::setPath(const QString &path) {
    if (path == m_path) return;
    if (!m_watcher.files().isEmpty()) m_watcher.removePaths(m_watcher.files());
    m_path = path;
    emit pathChanged();
    if (m_complete) reload();
}

// A moment later, so that a file being replaced is there again.
void FileView::reload() { m_load.start(m_complete ? 50 : 0); }

void FileView::componentComplete() {
    m_load.start(0);
    m_complete = true;
}

// --- Commands ---

static QList<IpcHandler *> handlers;

IpcHandler::IpcHandler(QObject *parent) : QObject(parent) { handlers << this; }
IpcHandler::~IpcHandler() { handlers.removeAll(this); }

bool IpcHandler::call(const QString &target, const QString &function) {
    for (IpcHandler *handler : handlers)
        if (handler->m_target == target) return QMetaObject::invokeMethod(handler, function.toUtf8().constData());
    return false;
}

void registerQuickshell(Shell *shell) {
    qmlRegisterSingletonInstance("Quickshell", 1, 0, "Quickshell", shell);
    qmlRegisterType<Holder>("Quickshell", 1, 0, "ShellRoot");
    qmlRegisterType<Holder>("Quickshell", 1, 0, "Scope");
    qmlRegisterType<Holder>("Quickshell", 1, 0, "Singleton");
    qmlRegisterType<Variants>("Quickshell", 1, 0, "Variants");
    qmlRegisterType<ScriptModel>("Quickshell", 1, 0, "ScriptModel");
    qmlRegisterType<Region>("Quickshell", 1, 0, "Region");
    qmlRegisterType<PanelWindow>("Quickshell", 1, 0, "PanelWindow");
    const QString made = QStringLiteral("Comes from Quickshell.");
    qmlRegisterUncreatableType<ShellScreen>("Quickshell", 1, 0, "ShellScreen", made);
    qmlRegisterUncreatableType<ExclusionMode>("Quickshell", 1, 0, "ExclusionMode", made);
    qmlRegisterAnonymousType<Anchors>("Quickshell", 1);
    qmlRegisterUncreatableType<WlrLayershell>("Quickshell.Wayland", 1, 0, "WlrLayershell", made);
    qmlRegisterUncreatableType<WlrLayer>("Quickshell.Wayland", 1, 0, "WlrLayer", made);
    qmlRegisterUncreatableType<WlrKeyboardFocus>("Quickshell.Wayland", 1, 0, "WlrKeyboardFocus", made);
    qmlRegisterAnonymousType<OutputReader>("Quickshell.Io", 1);
    qmlRegisterType<SplitParser>("Quickshell.Io", 1, 0, "SplitParser");
    qmlRegisterType<StdioCollector>("Quickshell.Io", 1, 0, "StdioCollector");
    qmlRegisterType<Process>("Quickshell.Io", 1, 0, "Process");
    qmlRegisterType<FileView>("Quickshell.Io", 1, 0, "FileView");
    qmlRegisterType<IpcHandler>("Quickshell.Io", 1, 0, "IpcHandler");
}
