// The part of Quickshell that the pet's interface uses, for computers Quickshell does not run on.
// The same QML files then work on Linux, macOS and Windows.
#pragma once

#include <QAbstractListModel>
#include <QFileSystemWatcher>
#include <QPointer>
#include <QProcess>
#include <QQmlComponent>
#include <QQmlListProperty>
#include <QQmlParserStatus>
#include <QQuickWindow>
#include <QTimer>
#include <QVariantMap>

/** A plain object that can hold others: ShellRoot, Scope and Singleton. */
class Holder : public QObject {
    Q_OBJECT
    Q_PROPERTY(QQmlListProperty<QObject> data READ data)
    Q_CLASSINFO("DefaultProperty", "data")

public:
    using QObject::QObject;
    QQmlListProperty<QObject> data() { return {this, &m_data}; }

private:
    QList<QObject *> m_data;
};

class ShellScreen : public QObject {
    Q_OBJECT
    Q_PROPERTY(QString name READ name NOTIFY changed)
    Q_PROPERTY(int x READ x NOTIFY changed)
    Q_PROPERTY(int y READ y NOTIFY changed)
    Q_PROPERTY(int width READ width NOTIFY changed)
    Q_PROPERTY(int height READ height NOTIFY changed)

public:
    ShellScreen(QScreen *screen, const QString &name, QObject *parent);
    QScreen *screen() const { return m_screen; }
    QString name() const { return m_name; }
    void setName(const QString &name);
    QRect geometry() const;
    int x() const { return geometry().x(); }
    int y() const { return geometry().y(); }
    int width() const { return geometry().width(); }
    int height() const { return geometry().height(); }

signals:
    void changed();

private:
    QPointer<QScreen> m_screen;
    QString m_name;
};

/** The `Quickshell` object. */
class Shell : public QObject {
    Q_OBJECT
    Q_PROPERTY(QVariantList screens READ screens NOTIFY screensChanged)
    Q_PROPERTY(QString shellDir MEMBER shellDir CONSTANT)
    Q_PROPERTY(QString clipboardText READ clipboardText WRITE setClipboardText NOTIFY clipboardTextChanged)
    // Not in Quickshell: things a service manager and the compositor do on Linux.
    Q_PROPERTY(bool startsAtLogin READ startsAtLogin WRITE setStartsAtLogin NOTIFY startsAtLoginChanged)

public:
    explicit Shell(const QString &dir);
    QVariantList screens() const { return m_list; }
    QString clipboardText() const;
    void setClipboardText(const QString &text);
    bool startsAtLogin() const;
    void setStartsAtLogin(bool on);

    Q_INVOKABLE QVariant env(const QString &name) const;
    Q_INVOKABLE void execDetached(const QStringList &command) const;
    Q_INVOKABLE QPoint pointer() const;

    const QString shellDir;

signals:
    void screensChanged();
    void clipboardTextChanged();
    void startsAtLoginChanged();

private:
    void readScreens();
    QList<ShellScreen *> m_screens;
    QVariantList m_list;
};

/** One copy of the delegate for each entry of the model. */
class Variants : public QObject, public QQmlParserStatus {
    Q_OBJECT
    Q_INTERFACES(QQmlParserStatus)
    Q_PROPERTY(QVariant model READ model WRITE setModel NOTIFY modelChanged)
    Q_PROPERTY(QQmlComponent *delegate MEMBER m_delegate)
    Q_CLASSINFO("DefaultProperty", "delegate")

public:
    using QObject::QObject;
    QVariant model() const { return m_model; }
    void setModel(const QVariant &model);
    void classBegin() override {}
    void componentComplete() override;

signals:
    void modelChanged();

private:
    void update();
    QVariant m_model;
    QQmlComponent *m_delegate = nullptr;
    QList<QPair<QVariant, QObject *>> m_made;
    bool m_complete = false;
};

/** A list model that moves, adds and removes rows instead of starting over. */
class ScriptModel : public QAbstractListModel {
    Q_OBJECT
    Q_PROPERTY(QVariantList values READ values WRITE setValues NOTIFY valuesChanged)

public:
    using QAbstractListModel::QAbstractListModel;
    QVariantList values() const { return m_values; }
    void setValues(const QVariantList &values);
    int rowCount(const QModelIndex &parent = {}) const override { return parent.isValid() ? 0 : m_values.size(); }
    QVariant data(const QModelIndex &index, int role) const override;
    QHash<int, QByteArray> roleNames() const override { return {{Qt::UserRole, "modelData"}}; }

signals:
    void valuesChanged();

private:
    QVariantList m_values;
};

/** The parts of a window that take clicks. */
class Region : public QObject {
    Q_OBJECT
    Q_PROPERTY(qreal x MEMBER x NOTIFY changed)
    Q_PROPERTY(qreal y MEMBER y NOTIFY changed)
    Q_PROPERTY(qreal width MEMBER width NOTIFY changed)
    Q_PROPERTY(qreal height MEMBER height NOTIFY changed)
    Q_PROPERTY(QQmlListProperty<Region> regions READ regions)
    Q_CLASSINFO("DefaultProperty", "regions")

public:
    using QObject::QObject;
    QQmlListProperty<Region> regions() { return {this, &m_regions}; }
    bool contains(QPointF point) const;
    qreal x = 0, y = 0, width = 0, height = 0;

signals:
    void changed();

private:
    QList<Region *> m_regions;
};

class ExclusionMode : public QObject {
    Q_OBJECT

public:
    enum Enum { Normal, Ignore, Auto };
    Q_ENUM(Enum)
};

class WlrLayer : public QObject {
    Q_OBJECT

public:
    enum Enum { Background, Bottom, Top, Overlay };
    Q_ENUM(Enum)
};

class WlrKeyboardFocus : public QObject {
    Q_OBJECT

public:
    enum Enum { None, Exclusive, OnDemand };
    Q_ENUM(Enum)
};

class WlrLayershell : public QObject {
    Q_OBJECT
    Q_PROPERTY(QString namespace MEMBER m_namespace)
    Q_PROPERTY(WlrLayer::Enum layer MEMBER layer NOTIFY layerChanged)
    Q_PROPERTY(WlrKeyboardFocus::Enum keyboardFocus MEMBER keyboardFocus NOTIFY keyboardFocusChanged)

public:
    using QObject::QObject;
    static WlrLayershell *qmlAttachedProperties(QObject *window);
    WlrLayer::Enum layer = WlrLayer::Top;
    WlrKeyboardFocus::Enum keyboardFocus = WlrKeyboardFocus::None;

signals:
    void layerChanged();
    void keyboardFocusChanged();

private:
    QString m_namespace;
};
QML_DECLARE_TYPEINFO(WlrLayershell, QML_HAS_ATTACHED_PROPERTIES)

class Anchors : public QObject {
    Q_OBJECT
    Q_PROPERTY(bool top MEMBER top)
    Q_PROPERTY(bool bottom MEMBER bottom)
    Q_PROPERTY(bool left MEMBER left)
    Q_PROPERTY(bool right MEMBER right)

public:
    using QObject::QObject;
    bool top = false, bottom = false, left = false, right = false;
};

/** A see-through window over a whole screen that lets clicks through outside its mask. */
class PanelWindow : public QQuickWindow, public QQmlParserStatus {
    Q_OBJECT
    Q_INTERFACES(QQmlParserStatus)
    Q_PROPERTY(ShellScreen *screen READ shellScreen WRITE setShellScreen NOTIFY shellScreenChanged)
    Q_PROPERTY(Region *mask MEMBER m_mask NOTIFY maskChanged)
    Q_PROPERTY(Anchors *anchors READ anchors CONSTANT)
    Q_PROPERTY(ExclusionMode::Enum exclusionMode MEMBER m_exclusion)
    Q_PROPERTY(qreal devicePixelRatio READ density NOTIFY densityChanged)

public:
    PanelWindow();
    ShellScreen *shellScreen() const { return m_screen; }
    void setShellScreen(ShellScreen *screen);
    Anchors *anchors() { return &m_anchors; }
    qreal density() const { return devicePixelRatio(); }
    void setLayershell(WlrLayershell *layershell);
    bool letsClicksThrough() const { return m_through; }
    void watchPointer();
    void classBegin() override {}
    void componentComplete() override;

signals:
    void shellScreenChanged();
    void maskChanged();
    void densityChanged();

protected:
    bool event(QEvent *event) override;

private:
    void fit();
    void applyLayer();
    void applyFocus();

    QPointer<ShellScreen> m_screen;
    Region *m_mask = nullptr;
    Anchors m_anchors;
    ExclusionMode::Enum m_exclusion = ExclusionMode::Normal;
    QPointer<WlrLayershell> m_layershell;
    QTimer m_pointer;
    QTimer m_order;
    bool m_through = false;
    bool m_typing = false;
};

/** Hands over what a process writes, a line at a time or all at the end. */
class OutputReader : public QObject {
    Q_OBJECT

public:
    using QObject::QObject;
    virtual void add(const QByteArray &bytes) = 0;
    virtual void end() {}
};

class SplitParser : public OutputReader {
    Q_OBJECT

public:
    using OutputReader::OutputReader;
    void add(const QByteArray &bytes) override;
    void end() override { m_rest.clear(); }

signals:
    void read(const QString &data);

private:
    QByteArray m_rest;
};

class StdioCollector : public OutputReader {
    Q_OBJECT
    Q_PROPERTY(QString text READ text NOTIFY textChanged)

public:
    using OutputReader::OutputReader;
    QString text() const { return QString::fromUtf8(m_bytes); }
    void add(const QByteArray &bytes) override;

signals:
    void textChanged();

private:
    QByteArray m_bytes;
};

// On macOS and Windows these two are macros, which would rename the properties below.
#pragma push_macro("stdout")
#pragma push_macro("stderr")
#undef stdout
#undef stderr
class Process : public QObject, public QQmlParserStatus {
    Q_OBJECT
    Q_INTERFACES(QQmlParserStatus)
    Q_PROPERTY(bool running READ running WRITE setRunning NOTIFY runningChanged)
    Q_PROPERTY(QStringList command MEMBER m_command)
    Q_PROPERTY(OutputReader *stdout MEMBER m_out)
    Q_PROPERTY(OutputReader *stderr MEMBER m_err)

public:
    explicit Process(QObject *parent = nullptr);
    ~Process() override;
    bool running() const { return m_running; }
    void setRunning(bool running);
    void classBegin() override {}
    void componentComplete() override;

signals:
    void runningChanged();
    void exited(int exitCode, int exitStatus);

private:
    void start();
    void finish(int code, int status);
    void drain();
    QProcess m_process;
    QStringList m_command;
    OutputReader *m_out = nullptr;
    OutputReader *m_err = nullptr;
    bool m_running = false;
    bool m_complete = false;
};
#pragma pop_macro("stderr")
#pragma pop_macro("stdout")

class FileView : public QObject, public QQmlParserStatus {
    Q_OBJECT
    Q_INTERFACES(QQmlParserStatus)
    Q_PROPERTY(QString path READ path WRITE setPath NOTIFY pathChanged)
    Q_PROPERTY(bool printErrors MEMBER m_printErrors)
    Q_PROPERTY(bool watchChanges MEMBER m_watch)

public:
    explicit FileView(QObject *parent = nullptr);
    QString path() const { return m_path; }
    void setPath(const QString &path);
    Q_INVOKABLE QString text() const { return m_text; }
    Q_INVOKABLE void reload();
    void classBegin() override {}
    void componentComplete() override;

signals:
    void pathChanged();
    void fileChanged();
    void loaded();
    void loadFailed(int error);

private:
    QString m_path;
    QString m_text;
    QFileSystemWatcher m_watcher;
    QTimer m_load;
    bool m_printErrors = true;
    bool m_watch = false;
    bool m_complete = false;
};

/** Functions that `t3-pet next` and the like can call in the running pet. */
class IpcHandler : public QObject {
    Q_OBJECT
    Q_PROPERTY(QString target MEMBER m_target)

public:
    explicit IpcHandler(QObject *parent = nullptr);
    ~IpcHandler() override;
    static bool call(const QString &target, const QString &function);

private:
    QString m_target;
};

void registerQuickshell(Shell *shell);
