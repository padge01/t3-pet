import QtQuick

// A count on the companion's shoulder. Click it to open the first thread it counts.
Rectangle {
    id: root

    property int count: 0
    property color tone: Theme.unread
    property string icon: ""
    readonly property bool hovered: area.containsMouse
    readonly property color ink: Theme.on(tone)

    signal activated
    signal menuRequested(real x, real y)

    visible: count > 0
    height: 28
    width: content.width + 16
    radius: 14
    color: area.containsMouse ? Qt.lighter(tone, 1.1) : tone
    border.width: 2
    border.color: Qt.rgba(0, 0, 0, 0.75)

    Row {
        id: content
        anchors.centerIn: parent
        spacing: 4

        Icon {
            anchors.verticalCenter: parent.verticalCenter
            name: root.icon
            color: root.ink
            size: 14
        }
        Label {
            text: root.count
            color: root.ink
            size: 15
            font.weight: Font.Bold
        }
    }

    onCountChanged: if (count > 0)
        bump.restart()
    NumberAnimation on scale {
        id: bump
        running: false
        from: 1.25
        to: 1
        duration: 260
        easing.type: Easing.OutBack
    }

    MouseArea {
        id: area
        anchors.fill: parent
        hoverEnabled: true
        cursorShape: Qt.PointingHandCursor
        acceptedButtons: Qt.LeftButton | Qt.RightButton
        onClicked: mouse => {
            if (mouse.button === Qt.RightButton) {
                const at = mapToItem(null, mouse.x, mouse.y);
                root.menuRequested(at.x, at.y);
            } else {
                root.activated();
            }
        }
    }
}
