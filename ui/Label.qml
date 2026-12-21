import QtQuick

Text {
    property real size: 13

    color: Theme.text
    font.family: Theme.font
    font.pixelSize: size
    elide: Text.ElideRight
    textFormat: Text.PlainText
    verticalAlignment: Text.AlignVCenter
}
