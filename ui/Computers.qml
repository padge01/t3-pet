import QtQuick

// Whose threads show here: a switch for each computer. The other ones T3 Code here is linked to come by themselves;
// any other is added once, with a pairing link.
Item {
    id: root

    property bool open: false
    property real atX: 0
    property real atY: 0
    property string problem: ""
    property string leaving: "" // asked to be removed once; the second click does it
    property var chosen: null // the computer a code is asked for
    property string asking: "" // the computer being added without one

    readonly property var states: ({
            "online": "Connected",
            "connecting": "Connecting…",
            "offline": "Can't be reached",
            "signed out": "Connect again"
        })

    function show(x: real, y: real): void {
        atX = x;
        atY = y;
        problem = "";
        leaving = "";
        choose(null);
        open = true;
    }

    function choose(computer: var): void {
        chosen = computer;
        link.text = "";
        link.forceActiveFocus();
    }

    /** Most need nothing more than this. The others say why, and take a code. */
    function connectTo(computer: var): void {
        if (PetState.pairing || computer.state === "connecting")
            return;
        choose(null);
        problem = "";
        asking = computer.id;
        PetState.addComputer("", computer.id, failure => {
            asking = "";
            if (!failure)
                return;
            chosen = computer;
            problem = failure;
        });
    }

    function add(): void {
        if (!link.text.trim() || PetState.pairing)
            return;
        problem = "";
        PetState.addComputer(link.text.trim(), chosen?.id ?? "", failure => {
            problem = failure;
            if (!failure)
                choose(null);
        });
    }

    // It may get in by itself while the window still asks for its code.
    Connections {
        target: PetState
        function onComputersChanged(): void {
            if (!root.open || !PetState.computers.some(c => c.id === root.chosen?.id && c.state !== "signed out"))
                return;
            root.choose(null);
            root.problem = "";
        }
    }

    anchors.fill: parent
    visible: open

    MouseArea {
        anchors.fill: parent
        acceptedButtons: Qt.AllButtons
        onPressed: root.open = false
    }

    Card {
        id: card
        width: 400
        height: content.height + 28
        x: Math.max(8, Math.min(root.width - width - 8, root.atX))
        y: Math.max(8, Math.min(root.height - height - 8, root.atY))
        radius: 14

        MouseArea {
            anchors.fill: parent
            acceptedButtons: Qt.AllButtons
        }

        Column {
            id: content
            x: 14
            y: 12
            width: parent.width - 28
            spacing: 8

            Item {
                width: parent.width
                height: 30
                Label {
                    height: parent.height
                    text: "Computers"
                    size: 14
                    font.weight: Font.DemiBold
                }
                Rectangle {
                    anchors.right: parent.right
                    anchors.rightMargin: -4
                    width: 30
                    height: 30
                    radius: 8
                    color: closeArea.containsMouse ? Theme.hover : "transparent"
                    Icon {
                        anchors.centerIn: parent
                        name: "close"
                        color: closeArea.containsMouse ? Theme.text : Theme.textDim
                    }
                    MouseArea {
                        id: closeArea
                        anchors.fill: parent
                        hoverEnabled: true
                        cursorShape: Qt.PointingHandCursor
                        onClicked: root.open = false
                    }
                }
            }

            Column {
                visible: PetState.machines.length > 0
                width: parent.width
                Repeater {
                    model: PetState.machines
                    Item {
                        id: computer
                        required property var modelData
                        readonly property bool here: modelData.id === "here"
                        readonly property bool on: !PetState.hidden.includes(modelData.id)
                        width: parent.width
                        height: 36
                        Icon {
                            id: screenIcon
                            anchors.verticalCenter: parent.verticalCenter
                            name: "monitor"
                            size: 16
                            color: Theme.textDim
                        }
                        Label {
                            anchors.left: screenIcon.right
                            anchors.leftMargin: 10
                            anchors.right: how.left
                            anchors.rightMargin: 10
                            height: parent.height
                            text: computer.modelData.label
                            color: computer.on ? Theme.text : Theme.textFaint
                        }
                        Label {
                            id: how
                            visible: !computer.here
                            anchors.right: toggle.left
                            anchors.rightMargin: 10
                            height: parent.height
                            readonly property bool lost: computer.modelData.state === "signed out"
                            text: root.asking === computer.modelData.id ? "Connecting…" : root.states[computer.modelData.state] ?? ""
                            color: computer.modelData.state === "online" && computer.on ? Theme.working : lost ? Theme.unread : Theme.textFaint
                            size: 12
                            font.weight: lost ? Font.DemiBold : Font.Normal
                            MouseArea {
                                enabled: how.lost
                                anchors.fill: parent
                                cursorShape: Qt.PointingHandCursor
                                onClicked: root.connectTo(computer.modelData)
                            }
                        }
                        Rectangle {
                            id: toggle
                            anchors.right: remove.left
                            anchors.rightMargin: 4
                            anchors.verticalCenter: parent.verticalCenter
                            width: 34
                            height: 20
                            radius: 10
                            color: computer.on ? Theme.unread : Theme.press
                            Rectangle {
                                x: computer.on ? 17 : 3
                                y: 3
                                width: 14
                                height: 14
                                radius: 7
                                color: computer.on ? Theme.on(Theme.unread) : Theme.textDim
                                Behavior on x {
                                    NumberAnimation {
                                        duration: 120
                                    }
                                }
                            }
                            MouseArea {
                                anchors.fill: parent
                                anchors.margins: -7
                                cursorShape: Qt.PointingHandCursor
                                onClicked: PetState.showComputer(computer.modelData.id, !computer.on)
                            }
                        }
                        Rectangle {
                            id: remove
                            readonly property bool sure: root.leaving === computer.modelData.id
                            visible: !computer.here
                            anchors.right: parent.right
                            anchors.rightMargin: -4
                            anchors.verticalCenter: parent.verticalCenter
                            width: sure ? sureLabel.implicitWidth + 16 : 28
                            height: 28
                            radius: 7
                            color: sure ? Theme.press : removeArea.containsMouse ? Theme.hover : "transparent"
                            Icon {
                                visible: !remove.sure
                                anchors.centerIn: parent
                                name: "close"
                                size: 13
                                color: removeArea.containsMouse ? Theme.text : Theme.textFaint
                            }
                            Label {
                                id: sureLabel
                                visible: remove.sure
                                anchors.centerIn: parent
                                text: "Remove"
                                color: Theme.failed
                                size: 12
                            }
                            MouseArea {
                                id: removeArea
                                anchors.fill: parent
                                hoverEnabled: true
                                cursorShape: Qt.PointingHandCursor
                                onClicked: {
                                    if (remove.sure)
                                        PetState.removeComputer(computer.modelData.id);
                                    root.leaving = remove.sure ? "" : computer.modelData.id;
                                }
                            }
                        }
                    }
                }
            }

            // Linked ones that are not here: still being added, out of reach, removed, or in need of a code.
            Column {
                visible: PetState.linked.length > 0
                width: parent.width
                spacing: 4
                Repeater {
                    model: PetState.linked
                    Rectangle {
                        id: linkedRow
                        required property var modelData
                        readonly property bool chosen: root.chosen?.id === modelData.id
                        readonly property bool busy: root.asking === modelData.id || modelData.state === "connecting"
                        x: -8
                        width: parent.width + 16
                        height: 36
                        radius: 9
                        color: chosen ? Theme.press : linkedArea.containsMouse ? Theme.hover : "transparent"
                        Icon {
                            id: linkedIcon
                            x: 8
                            anchors.verticalCenter: parent.verticalCenter
                            name: "monitor"
                            size: 16
                            color: Theme.textDim
                        }
                        Label {
                            anchors.left: linkedIcon.right
                            anchors.leftMargin: 10
                            anchors.right: linkedHint.left
                            anchors.rightMargin: 10
                            height: parent.height
                            text: linkedRow.modelData.label
                        }
                        Label {
                            id: linkedHint
                            anchors.right: parent.right
                            anchors.rightMargin: 10
                            height: parent.height
                            readonly property bool addable: !linkedRow.busy && !linkedRow.chosen && linkedRow.modelData.state !== "offline"
                            text: linkedRow.busy ? "Connecting…" : linkedRow.chosen ? "Needs a code" : addable ? "+ Add" : "Can't be reached"
                            color: addable ? Theme.unread : Theme.textFaint
                            size: 12
                            font.weight: addable ? Font.DemiBold : Font.Normal
                        }
                        MouseArea {
                            id: linkedArea
                            anchors.fill: parent
                            hoverEnabled: true
                            cursorShape: Qt.PointingHandCursor
                            onClicked: root.connectTo(linkedRow.modelData)
                        }
                    }
                }
            }

            Label {
                width: parent.width
                elide: Text.ElideNone
                wrapMode: Text.WordWrap
                lineHeight: 1.15
                text: root.chosen ? "In T3 Code, open Settings → Sharing & access and choose " + root.chosen.label + " at the top. Press Create link, then Copy code, and paste it here." : "Computers that T3 Code here is linked to are added by themselves. For any other, open Settings → Sharing & access in T3 Code over there, press Create link and paste the link here."
                color: Theme.textDim
                size: 12
            }

            Item {
                width: parent.width
                height: 36
                Rectangle {
                    anchors.left: parent.left
                    anchors.right: addButton.left
                    anchors.rightMargin: 8
                    height: parent.height
                    radius: 9
                    color: Theme.hover
                    Label {
                        visible: link.text === ""
                        x: 12
                        height: parent.height
                        text: root.chosen ? "Paste the code from " + root.chosen.label : "Paste a pairing link"
                        color: Theme.textFaint
                    }
                    TextInput {
                        id: link
                        x: 12
                        width: parent.width - 24
                        height: parent.height
                        verticalAlignment: TextInput.AlignVCenter
                        clip: true
                        color: Theme.text
                        selectionColor: Theme.unread
                        selectByMouse: true
                        font.family: Theme.font
                        font.pixelSize: 13
                        onTextChanged: root.problem = ""
                        Keys.onEscapePressed: root.open = false
                        onAccepted: root.add()
                    }
                }
                Rectangle {
                    id: addButton
                    readonly property bool usable: link.text.trim() !== "" && !PetState.pairing
                    anchors.right: parent.right
                    width: addLabel.implicitWidth + 26
                    height: parent.height
                    radius: 9
                    color: usable ? (addArea.containsMouse ? Qt.lighter(Theme.unread, 1.1) : Theme.unread) : Theme.hover
                    Label {
                        id: addLabel
                        anchors.centerIn: parent
                        text: PetState.pairing ? "Adding…" : "Add"
                        color: addButton.usable ? Theme.on(Theme.unread) : Theme.textFaint
                        font.weight: Font.DemiBold
                    }
                    MouseArea {
                        id: addArea
                        anchors.fill: parent
                        hoverEnabled: true
                        cursorShape: Qt.PointingHandCursor
                        onClicked: root.add()
                    }
                }
            }

            Label {
                width: parent.width
                elide: Text.ElideNone
                wrapMode: Text.WordWrap
                text: root.problem || "The pet can only read threads there, never change them."
                color: root.problem ? Theme.needs : Theme.textFaint
                size: 12
            }
        }
    }
}
