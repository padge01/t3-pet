import QtQuick
import QtQuick.Effects

// The one surface every popup sits on.
Item {
    id: root

    default property alias content: inner.data
    property real radius: 12

    RectangularShadow {
        anchors.fill: parent
        radius: root.radius
        blur: 28
        spread: -2
        offset.y: 8
        color: Qt.rgba(0, 0, 0, Theme.light ? 0.22 : 0.45)
    }

    Rectangle {
        anchors.fill: parent
        radius: root.radius
        color: Theme.surface
        border.width: 1
        border.color: Theme.line

        Item {
            id: inner
            anchors.fill: parent
            anchors.margins: 1
        }
    }
}
