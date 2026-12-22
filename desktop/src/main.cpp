// T3 Pet for macOS and Windows. On Linux the pet runs in Quickshell instead.
#include "platform.h"
#include "quickshell.h"
#include "testing.h"

#include <QCoreApplication>
#include <QDir>
#include <QFile>
#include <QGuiApplication>
#include <QIcon>
#include <QLocalServer>
#include <QLocalSocket>
#include <QProcess>
#include <QQmlApplicationEngine>
#include <QStandardPaths>
#include <QTextStream>
#include <QTime>

#include <memory>

static const char HELP[] =
    "t3-pet                     start the pet\n"
    "t3-pet stop\n"
    "t3-pet add snorlax gengar  add Pokemon by name or number (no names: every starter)\n"
    "t3-pet autostart on|off    start when you log in\n"
    "For keyboard shortcuts:\n"
    "t3-pet next                open the thread that needs you, or the latest finished one\n"
    "t3-pet toggle              keep the list open, or let it close\n"
    "t3-pet quiet               do not disturb, on or off\n";

static int say(const QString &text, int code = 0) {
    QTextStream(code ? stderr : stdout) << text << Qt::endl;
    return code;
}

static QFile logFile;

/** Apps have no terminal, so what goes wrong is kept in a file. */
static void writeLog(QtMsgType, const QMessageLogContext &, const QString &text) {
    const QByteArray line = (QTime::currentTime().toString(QStringLiteral("HH:mm:ss ")) + text + QLatin1Char('\n')).toUtf8();
    logFile.write(line);
    logFile.flush();
    fputs(line.constData(), stderr);
}

/** Passes a command to the pet that is already running. */
static bool tell(const QString &server, const QString &command) {
    QLocalSocket socket;
    socket.connectToServer(server);
    if (!socket.waitForConnected(500)) return false;
    socket.write(command.toUtf8() + '\n');
    socket.waitForBytesWritten(500);
    socket.waitForDisconnected(1500);
    const QByteArray answer = socket.readAll();
    if (!answer.isEmpty()) QTextStream(stdout) << answer;
    return true;
}

int main(int argc, char *argv[]) {
    QCoreApplication::setApplicationName(QStringLiteral("T3 Pet"));
    QQuickWindow::setDefaultAlphaBuffer(true);
    // Only the pet itself needs a screen. Commands such as "t3-pet stop" do not.
    const bool starting = argc < 2 || !qstrcmp(argv[1], "start");
    if (!starting) Platform::useTerminal();
    const std::unique_ptr<QCoreApplication> app(starting ? new QGuiApplication(argc, argv) : new QCoreApplication(argc, argv));
    QGuiApplication::setQuitOnLastWindowClosed(false);

    const QDir bin(QCoreApplication::applicationDirPath());
#ifdef Q_OS_MACOS
    const QString pet = QDir::cleanPath(bin.filePath(QStringLiteral("../Resources/pet")));
    const QString node = QDir::cleanPath(bin.filePath(QStringLiteral("../Helpers/node")));
#elif defined(Q_OS_WIN)
    const QString pet = bin.filePath(QStringLiteral("pet"));
    const QString node = bin.filePath(QStringLiteral("node.exe"));
#else
    const QString pet = qEnvironmentVariable("T3_PET_APP", bin.filePath(QStringLiteral("pet")));
    const QString node = QStandardPaths::findExecutable(QStringLiteral("node"));
#endif
    // ~/Library/Application Support/T3 Pet, or %LOCALAPPDATA%\T3 Pet. The backend reads the same two.
    const QString data = QStandardPaths::writableLocation(QStandardPaths::AppLocalDataLocation);
    if (!qEnvironmentVariableIsSet("T3_PET_DATA")) qputenv("T3_PET_DATA", data.toUtf8());
    if (!qEnvironmentVariableIsSet("T3_PET_STATE")) qputenv("T3_PET_STATE", data.toUtf8());
    qputenv("T3_PET_NODE", node.toUtf8());
    const QString state = qEnvironmentVariable("T3_PET_STATE");
    QDir().mkpath(state);

    const QStringList args = app->arguments().mid(1);
    const QString command = args.value(0, QStringLiteral("start"));
    const QString server = QStringLiteral("t3-pet-%1").arg(QString::number(qHash(state, 0), 16));

    if (command == QLatin1String("help") || command == QLatin1String("--help") || command == QLatin1String("-h")) return say(QString::fromLatin1(HELP));
    if (command == QLatin1String("add")) {
        QProcess add;
        add.setProcessChannelMode(QProcess::ForwardedChannels);
        add.start(node, QStringList{QStringLiteral("--no-warnings"), pet + QStringLiteral("/backend/cli.mjs")} + args);
        return add.waitForFinished(-1) ? add.exitCode() : 1;
    }
    if (command == QLatin1String("autostart")) {
        const QString choice = args.value(1);
        if (choice != QLatin1String("on") && choice != QLatin1String("off")) return say(QStringLiteral("t3-pet: use: t3-pet autostart on|off"), 1);
        Platform::setStartsAtLogin(choice == QLatin1String("on"));
        return 0;
    }
    const bool known = QStringList{QStringLiteral("stop"), QStringLiteral("next"), QStringLiteral("toggle"), QStringLiteral("quiet")}.contains(command);
    if (known) return tell(server, command) ? 0 : say(QStringLiteral("t3-pet: not running."), 1);
#ifdef T3_PET_TESTING
    if (command == QLatin1String("test")) return tell(server, args.join(QLatin1Char(' '))) ? 0 : 1;
#endif
    if (command != QLatin1String("start")) return say(QStringLiteral("t3-pet: unknown command '%1'. Try: t3-pet help").arg(command), 1);

    // One pet at a time. Asking it is safer than a lock file, which stays behind after a crash.
    if (tell(server, QStringLiteral("hello"))) return say(QStringLiteral("T3 Pet is already running."));

    logFile.setFileName(state + QStringLiteral("/log.txt"));
    if (logFile.open(QIODevice::WriteOnly | QIODevice::Truncate)) qInstallMessageHandler(writeLog);

    QLocalServer commands;
    commands.setSocketOptions(QLocalServer::UserAccessOption);
    QLocalServer::removeServer(server);
    commands.listen(server);
    QObject::connect(&commands, &QLocalServer::newConnection, app.get(), [&] {
        QLocalSocket *socket = commands.nextPendingConnection();
        QObject::connect(socket, &QLocalSocket::disconnected, socket, &QObject::deleteLater);
        QObject::connect(socket, &QLocalSocket::readyRead, socket, [socket] {
            if (!socket->canReadLine()) return;
            const QString asked = QString::fromUtf8(socket->readLine()).trimmed();
            if (asked == QLatin1String("stop")) QCoreApplication::quit();
#ifdef T3_PET_TESTING
            else if (asked.startsWith(QLatin1String("test "))) socket->write(Testing::run(asked.mid(5)).toUtf8() + '\n');
#endif
            else if (asked != QLatin1String("hello")) IpcHandler::call(QStringLiteral("pet"), asked);
            socket->disconnectFromServer();
        });
    });

    Shell shell(pet);
    registerQuickshell(&shell);
    QQmlApplicationEngine engine;
    QObject::connect(&engine, &QQmlApplicationEngine::quit, app.get(), &QCoreApplication::quit);
    // For trying this app on Linux: a folder with only Qt's own modules, so the real Quickshell is not found.
    if (qEnvironmentVariableIsSet("T3_PET_QML")) engine.setImportPathList({qEnvironmentVariable("T3_PET_QML")});
    engine.load(QUrl::fromLocalFile(pet + QStringLiteral("/shell.qml")));
    if (engine.rootObjects().isEmpty()) return say(QStringLiteral("t3-pet: the pet's files could not be loaded."), 1);
    return app->exec();
}
