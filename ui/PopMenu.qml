import QtQuick

// One menu for the companion and for threads.
// Entries: { label, icon, hint, checked, disabled, run, page } or { choices, label, icon, closes } or "-".
// Settings, which have choices or a check mark, leave it open, so you can change several. checked and
// a choice's on are functions, so what you see follows what you click.
Item {
    id: root

    property bool open: false
    property var pages: []
    property real atX: 0
    property real atY: 0
    readonly property var entries: pages.length ? pages[pages.length - 1] : []
    readonly property bool hovered: hover.hovered

    function show(list: var, x: real, y: real): void {
        pages = [list];
        atX = x;
        atY = y;
        open = true;
    }

    function close(): void {
        open = false;
    }

    anchors.fill: parent
    visible: open

    MouseArea {
        anchors.fill: parent
        acceptedButtons: Qt.AllButtons
        onPressed: root.close()
    }

    Card {
        id: card
        width: 262
        height: column.height + 12
        x: Math.max(8, Math.min(root.width - width - 8, root.atX))
        y: Math.max(8, root.atY + height + 8 > root.height ? Math.min(root.atY, root.height) - height : root.atY)

        HoverHandler {
            id: hover
        }
        MouseArea {
            anchors.fill: parent
            acceptedButtons: Qt.AllButtons
        }

        Column {
            id: column
            x: 5
            y: 5
            width: parent.width - 10

            Loader {
                active: root.pages.length > 1
                visible: active
                width: parent.width
                sourceComponent: Entry {
                    entry: ({
                            label: "Back",
                            icon: "left",
                            back: true
                        })
                }
            }

            Repeater {
                model: root.entries

                Loader {
                    id: slot
                    required property var modelData
                    width: column.width
                    sourceComponent: modelData === "-" ? line : modelData.choices ? choices : entry

                    Component {
                        id: line
                        Item {
                            height: 9
                            Rectangle {
                                anchors.verticalCenter: parent.verticalCenter
                                x: 8
                                width: parent.width - 16
                                height: 1
                                color: Theme.line
                            }
                        }
                    }
                    Component {
                        id: entry
                        Entry {
                            entry: slot.modelData
                        }
                    }
                    Component {
                        id: choices
                        Item {
                            id: choiceRow
                            // Long names, such as "Built-in Retina Display", go under the label instead of over it.
                            readonly property real needed: [...buttons.children].reduce((sum, b) => sum + (b.width ? b.width + 2 : 0), 0)
                            readonly property bool fits: needed < width - choicesLabel.x - choicesLabel.implicitWidth - 8
                            height: fits ? 34 : 34 + buttons.height + 4
                            Icon {
                                x: 9
                                y: (34 - height) / 2
                                name: slot.modelData.icon
                            }
                            Label {
                                id: choicesLabel
                                x: 35
                                height: 34
                                text: slot.modelData.label
                            }
                            Flow {
                                id: buttons
                                x: choiceRow.fits ? parent.width - width - 3 : 28
                                y: choiceRow.fits ? 4 : 32
                                width: choiceRow.fits ? choiceRow.needed : parent.width - 33
                                spacing: 2
                                Repeater {
                                    model: slot.modelData.choices
                                    Rectangle {
                                        id: choice
                                        required property var modelData
                                        width: Math.min(choiceRow.width - 33, Math.max(28, choiceLabel.implicitWidth + 14))
                                        height: 26
                                        radius: 6
                                        readonly property bool on: modelData.on()
                                        color: on ? Theme.press : choiceArea.containsMouse ? Theme.hover : "transparent"
                                        Label {
                                            id: choiceLabel
                                            anchors.centerIn: parent
                                            width: Math.min(implicitWidth, choice.width - 10)
                                            text: choice.modelData.label
                                            size: 12
                                            color: choice.on ? Theme.text : Theme.textDim
                                            font.weight: choice.on ? Font.DemiBold : Font.Normal
                                        }
                                        MouseArea {
                                            id: choiceArea
                                            anchors.fill: parent
                                            hoverEnabled: true
                                            cursorShape: Qt.PointingHandCursor
                                            onClicked: {
                                                choice.modelData.run();
                                                if (slot.modelData.closes)
                                                    root.close();
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    component Entry: Rectangle {
        id: item
        required property var entry
        readonly property bool enabled_: !entry.disabled
        readonly property bool ticked: entry.checked !== undefined && entry.checked()

        width: column.width
        height: 32
        radius: 8
        color: enabled_ && area.pressed ? Theme.press : enabled_ && area.containsMouse ? Theme.hover : "transparent"

        Icon {
            x: 9
            anchors.verticalCenter: parent.verticalCenter
            name: item.entry.icon ?? ""
            color: item.enabled_ ? Theme.textDim : Theme.textFaint
            opacity: item.enabled_ ? 1 : 0.5
        }
        Label {
            x: 35
            height: parent.height
            width: parent.width - 35 - (tail.visible ? tail.width + 14 : 8)
            text: item.entry.label
            color: item.enabled_ ? Theme.text : Theme.textFaint
        }
        Row {
            id: tail
            anchors.right: parent.right
            anchors.rightMargin: 9
            anchors.verticalCenter: parent.verticalCenter
            visible: (item.entry.hint ?? "") !== "" || item.ticked || item.entry.page !== undefined
            spacing: 6
            Label {
                visible: (item.entry.hint ?? "") !== ""
                text: item.entry.hint ?? ""
                color: Theme.textFaint
                size: 12
            }
            Icon {
                visible: item.ticked || item.entry.page !== undefined
                anchors.verticalCenter: parent.verticalCenter
                name: item.entry.page !== undefined ? "right" : "check"
                size: 14
                color: item.entry.page !== undefined ? Theme.textFaint : Theme.text
            }
        }
        MouseArea {
            id: area
            anchors.fill: parent
            hoverEnabled: true
            cursorShape: item.enabled_ ? Qt.PointingHandCursor : Qt.ArrowCursor
            onClicked: {
                if (!item.enabled_)
                    return;
                if (item.entry.back) {
                    root.pages = root.pages.slice(0, -1);
                } else if (item.entry.page) {
                    root.pages = [...root.pages, item.entry.page];
                } else {
                    item.entry.run();
                    if (!item.entry.checked)
                        root.close();
                }
            }
        }
    }
}
