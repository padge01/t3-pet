import QtQuick

// One line of news next to the companion: a thread that finished or is asking, or the result of something you did.
Card {
    id: root

    property var row: null
    property bool blocked: false
    readonly property string notice: PetState.notice
    readonly property bool showing: (row !== null || notice !== "") && !blocked

    function show(news: var): void {
        row = news;
        timer.interval = news.section === "needs" ? 14000 : 8000;
        timer.restart();
    }

    width: notice ? Math.min(300, said.implicitWidth + 28) : Math.min(320, Math.max(title.implicitWidth, detail.implicitWidth) + 62)
    height: notice ? said.height + 22 : 52
    visible: opacity > 0
    opacity: showing ? 1 : 0
    Behavior on opacity {
        NumberAnimation {
            duration: 160
        }
    }

    // Gone once you have dealt with it in T3.
    Connections {
        target: PetState
        function onRowsByIdChanged(): void {
            if (root.row && PetState.rowsById[root.row.threadId]?.section !== root.row.section)
                root.row = null;
        }
    }
    Timer {
        id: timer
        running: false
        onTriggered: area.containsMouse ? restart() : root.row = null
    }

    Label {
        id: said
        visible: root.notice !== ""
        x: 13
        y: 10
        width: Math.min(implicitWidth, 272)
        text: root.notice
        wrapMode: Text.Wrap
        elide: Text.ElideNone
    }
    Image {
        visible: root.notice === ""
        x: 13
        anchors.verticalCenter: parent.verticalCenter
        width: 20
        height: 20
        sourceSize: Qt.size(40, 40)
        source: root.row ? PetState.providerIcon(root.row.provider) : ""
    }
    Column {
        visible: root.notice === ""
        x: 44
        width: parent.width - 58
        anchors.verticalCenter: parent.verticalCenter
        Label {
            id: title
            width: parent.width
            text: root.row?.title ?? ""
            font.weight: Font.DemiBold
        }
        Label {
            id: detail
            width: parent.width
            text: root.row ? (root.row.section === "needs" ? root.row.status : "Finished") : ""
            color: root.row?.section === "needs" ? Theme.needs : Theme.unread
            size: 12
        }
    }
    MouseArea {
        id: area
        anchors.fill: parent
        hoverEnabled: true
        cursorShape: Qt.PointingHandCursor
        acceptedButtons: Qt.LeftButton | Qt.RightButton
        onClicked: mouse => {
            if (root.notice) {
                PetState.notice = "";
                return;
            }
            if (mouse.button === Qt.LeftButton && root.row)
                PetState.open(root.row.threadId);
            root.row = null;
        }
    }
}
