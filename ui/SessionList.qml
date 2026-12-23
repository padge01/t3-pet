import QtQuick
import Quickshell

// The thread list: what needs you, what finished, what is running. Settled and snoozed stay folded away.
Card {
    id: root

    property real maxHeight: 520
    property string openShelf: ""
    property var expanded: ({})
    readonly property bool hovered: hover.hovered

    signal rowMenu(var row, real x, real y)
    signal opened

    readonly property var titles: ({
            needs: "Needs you",
            unread: "Finished",
            working: "Working",
            recent: "Seen",
            settled: "Settled",
            snoozed: "Snoozed"
        })
    readonly property var helperVerbs: ({
            thinking: "Thinking",
            command: "Running",
            editing: "Editing",
            searching: "Looking",
            writing: "Writing",
            delegating: "Directing",
            waiting: "Waiting",
            asking: "Asking you"
        })

    // Rows are addressed by key, so a changing status never rebuilds the list under your pointer.
    readonly property var keys: {
        const list = [];
        const add = (name, rows) => {
            if (!rows.length)
                return;
            list.push("head:" + name);
            for (const row of rows) {
                list.push("row:" + row.threadId);
                // Three helpers are plenty at a glance; the rest fold away.
                const all = expanded[row.threadId] || row.helpers.length <= 4;
                for (const helper of all ? row.helpers : row.helpers.slice(0, 3))
                    list.push("helper:" + helper.id + "|" + row.threadId);
                if (!all)
                    list.push("rest:" + row.threadId);
            }
        };
        for (const name of PetState.sections)
            add(name, PetState.shelf[name]);
        if (openShelf)
            add(openShelf, PetState.shelf[openShelf]);
        return list;
    }

    readonly property real fullHeight: list.contentHeight + (empty.visible ? empty.height : 0) + footer.height + 10

    width: 388
    height: Math.min(maxHeight, fullHeight)
    radius: 14

    HoverHandler {
        id: hover
    }

    ListView {
        id: list
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.top: parent.top
        anchors.bottom: footer.top
        anchors.topMargin: 6
        clip: true
        boundsBehavior: Flickable.StopAtBounds
        interactive: contentHeight > height
        cacheBuffer: 2000
        model: ScriptModel {
            values: root.keys
        }

        delegate: Loader {
            id: cell
            required property string modelData
            readonly property string kind: modelData.slice(0, modelData.indexOf(":"))
            readonly property string key: modelData.slice(modelData.indexOf(":") + 1)

            width: list.width
            height: kind === "head" ? 28 : kind === "row" ? 46 : 28
            sourceComponent: kind === "head" ? headCell : kind === "row" ? rowCell : kind === "rest" ? restCell : helperCell

            Component {
                id: headCell
                Item {
                    Label {
                        x: 14
                        height: parent.height
                        text: root.titles[cell.key]
                        color: Theme.sectionColor(cell.key)
                        size: 12
                        font.weight: Font.DemiBold
                    }
                    Label {
                        visible: cell.key === "unread" && PetState.counts.unread > 0
                        anchors.right: parent.right
                        anchors.rightMargin: 14
                        height: parent.height
                        text: "Mark all as read"
                        color: markAll.containsMouse ? Theme.text : Theme.textFaint
                        size: 12
                        MouseArea {
                            id: markAll
                            anchors.fill: parent
                            hoverEnabled: true
                            cursorShape: Qt.PointingHandCursor
                            onClicked: PetState.change("mark-read", PetState.shelf.unread.map(r => r.threadId), "")
                        }
                    }
                }
            }

            Component {
                id: rowCell
                Item {
                    id: rowItem
                    readonly property var row: PetState.rowsById[cell.key] ?? null
                    readonly property bool strong: row ? row.section === "needs" || row.section === "unread" : false
                    readonly property bool lit: area.containsMouse || more.containsMouse

                    Rectangle {
                        anchors.fill: parent
                        anchors.leftMargin: 6
                        anchors.rightMargin: 6
                        radius: 8
                        color: area.pressed ? Theme.press : rowItem.lit ? Theme.hover : "transparent"
                    }

                    Image {
                        id: logo
                        x: 14
                        anchors.verticalCenter: parent.verticalCenter
                        width: 20
                        height: 20
                        sourceSize: Qt.size(40, 40)
                        source: rowItem.row ? PetState.providerIcon(rowItem.row.provider) : ""
                        opacity: rowItem.row && (rowItem.strong || rowItem.row.section === "working") ? 1 : 0.55
                    }

                    Column {
                        anchors.left: logo.right
                        anchors.leftMargin: 11
                        anchors.right: parent.right
                        anchors.rightMargin: 42
                        anchors.verticalCenter: parent.verticalCenter
                        spacing: 1

                        Label {
                            width: parent.width
                            text: rowItem.row?.title ?? ""
                            color: rowItem.strong || rowItem.row?.section === "working" ? Theme.text : Theme.textDim
                            font.weight: rowItem.strong ? Font.DemiBold : Font.Medium
                        }
                        Label {
                            width: parent.width
                            text: PetState.describe(rowItem.row)
                            color: rowItem.row?.section === "needs" ? Theme.needs : Theme.textFaint
                            size: 12
                        }
                    }

                    MouseArea {
                        id: area
                        anchors.fill: parent
                        hoverEnabled: true
                        cursorShape: Qt.PointingHandCursor
                        acceptedButtons: Qt.LeftButton | Qt.RightButton | Qt.MiddleButton
                        onClicked: mouse => {
                            if (mouse.button === Qt.RightButton) {
                                const at = mapToItem(null, mouse.x, mouse.y);
                                root.rowMenu(rowItem.row, at.x, at.y);
                            } else {
                                PetState.open(cell.key);
                                root.opened();
                            }
                        }
                    }

                    Icon {
                        visible: !rowItem.lit && (rowItem.row?.pinned ?? false)
                        anchors.right: parent.right
                        anchors.rightMargin: 18
                        anchors.verticalCenter: parent.verticalCenter
                        name: "pin"
                        size: 13
                        color: Theme.textFaint
                    }
                    MouseArea {
                        id: more
                        visible: rowItem.lit
                        anchors.right: parent.right
                        anchors.rightMargin: 10
                        anchors.verticalCenter: parent.verticalCenter
                        width: 28
                        height: 28
                        hoverEnabled: true
                        cursorShape: Qt.PointingHandCursor
                        acceptedButtons: Qt.LeftButton | Qt.RightButton
                        onClicked: {
                            const at = mapToItem(null, 0, height + 2);
                            root.rowMenu(rowItem.row, at.x, at.y);
                        }
                        Rectangle {
                            anchors.fill: parent
                            radius: 7
                            color: more.containsMouse ? Theme.press : "transparent"
                        }
                        Icon {
                            anchors.centerIn: parent
                            name: "more"
                            color: Theme.textDim
                        }
                    }
                }
            }

            Component {
                id: restCell
                Item {
                    Label {
                        anchors.left: parent.left
                        anchors.leftMargin: 72
                        height: parent.height
                        text: "Show " + ((PetState.rowsById[cell.key]?.helpers.length ?? 3) - 3) + " more helpers"
                        color: restArea.containsMouse ? Theme.text : Theme.textFaint
                        size: 12
                    }
                    MouseArea {
                        id: restArea
                        anchors.fill: parent
                        hoverEnabled: true
                        cursorShape: Qt.PointingHandCursor
                        onClicked: root.expanded = Object.assign({}, root.expanded, {
                            [cell.key]: true
                        })
                    }
                }
            }

            Component {
                id: helperCell
                Item {
                    id: helperItem
                    readonly property string helperId: cell.key.slice(0, cell.key.indexOf("|"))
                    readonly property string parentId: cell.key.slice(cell.key.indexOf("|") + 1)
                    readonly property var helper: PetState.helpersById[helperId] ?? null
                    readonly property var role: PetState.cast.find(c => c.id === helperId) ?? null

                    Rectangle {
                        anchors.fill: parent
                        anchors.leftMargin: 34
                        anchors.rightMargin: 6
                        radius: 7
                        color: PetState.pointedHelper === helperItem.helperId ? Theme.hover : "transparent"
                    }
                    // The helper's own companion, so you can tell which one is which on screen.
                    Item {
                        x: 44
                        width: 20
                        height: parent.height
                        Figure {
                            readonly property var sprite: helperItem.role ? PetState.spriteById(helperItem.role.sprite) : null
                            visible: sprite !== null
                            sheet: sprite
                            folder: PetState.spriteDir
                            // The small Dungeon art reads best at this size, whichever style is on.
                            battle: sprite !== null && !sprite.anims
                            running: false
                            soften: battle
                            px: battle ? 22 / -sprite.battle.body.t : 1
                            x: 10
                            y: 23
                        }
                        Rectangle {
                            visible: helperItem.role === null
                            anchors.centerIn: parent
                            width: 5
                            height: 5
                            radius: 2.5
                            color: Theme.textFaint
                        }
                    }
                    Label {
                        anchors.left: parent.left
                        anchors.leftMargin: 72
                        anchors.right: doing.left
                        anchors.rightMargin: 10
                        height: parent.height
                        text: helperItem.helper?.title ?? ""
                        color: Theme.textDim
                        size: 12
                    }
                    Label {
                        id: doing
                        anchors.right: parent.right
                        anchors.rightMargin: 16
                        height: parent.height
                        text: root.helperVerbs[helperItem.helper?.activity] ?? ""
                        color: helperItem.helper?.activity === "asking" ? Theme.needs : Theme.textFaint
                        size: 12
                    }
                    MouseArea {
                        id: helperArea
                        anchors.fill: parent
                        hoverEnabled: true
                        onContainsMouseChanged: {
                            if (containsMouse)
                                PetState.pointedHelper = helperItem.helperId;
                            else if (PetState.pointedHelper === helperItem.helperId)
                                PetState.pointedHelper = "";
                        }
                        cursorShape: Qt.PointingHandCursor
                        acceptedButtons: Qt.LeftButton | Qt.RightButton
                        onClicked: mouse => {
                            const id = helperItem.helper?.threadId || helperItem.parentId;
                            if (mouse.button === Qt.RightButton) {
                                const at = mapToItem(null, mouse.x, mouse.y);
                                root.rowMenu({
                                    helper: true,
                                    threadId: id,
                                    parentId: helperItem.parentId
                                }, at.x, at.y);
                            } else {
                                PetState.open(id);
                                root.opened();
                            }
                        }
                    }
                }
            }
        }
    }

    Item {
        id: empty
        visible: root.keys.length === 0
        width: parent.width
        height: 56
        y: 6
        Label {
            anchors.fill: parent
            anchors.margins: 14
            text: PetState.problem || (PetState.machines.length && !PetState.machinesOn ? "Every computer is switched off." : "Nothing running, nothing waiting for you.")
            color: Theme.textDim
        }
    }

    Item {
        id: footer
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.bottom: parent.bottom
        height: 38

        Rectangle {
            width: parent.width
            height: 1
            color: Theme.line
        }

        Label {
            visible: PetState.notice !== ""
            anchors.fill: parent
            anchors.leftMargin: 14
            anchors.rightMargin: 44
            text: PetState.notice
            color: Theme.text
            size: 12
        }

        Row {
            visible: PetState.notice === ""
            x: 8
            height: parent.height
            Repeater {
                model: ["settled", "snoozed"]
                Item {
                    id: tab
                    required property string modelData
                    readonly property bool on: root.openShelf === modelData
                    visible: PetState.counts[modelData] > 0
                    width: tabRow.width + 14
                    height: parent.height
                    Row {
                        id: tabRow
                        anchors.centerIn: parent
                        spacing: 4
                        Label {
                            text: root.titles[tab.modelData] + " " + PetState.counts[tab.modelData]
                            color: tabArea.containsMouse || tab.on ? Theme.text : Theme.textFaint
                            size: 12
                        }
                        Icon {
                            anchors.verticalCenter: parent.verticalCenter
                            name: tab.on ? "down" : "right"
                            size: 12
                            color: Theme.textFaint
                        }
                    }
                    MouseArea {
                        id: tabArea
                        anchors.fill: parent
                        hoverEnabled: true
                        cursorShape: Qt.PointingHandCursor
                        onClicked: {
                            root.openShelf = tab.on ? "" : tab.modelData;
                            if (root.openShelf)
                                Qt.callLater(() => list.positionViewAtIndex(Math.max(0, root.keys.indexOf("head:" + root.openShelf)), ListView.Beginning));
                        }
                    }
                }
            }
        }

        MouseArea {
            id: pinArea
            anchors.right: parent.right
            anchors.rightMargin: 8
            anchors.verticalCenter: parent.verticalCenter
            width: 28
            height: 28
            hoverEnabled: true
            cursorShape: Qt.PointingHandCursor
            onClicked: PetState.set({
                pinned: !PetState.prefs.pinned
            })
            Rectangle {
                anchors.fill: parent
                radius: 7
                color: PetState.prefs.pinned ? Theme.press : pinArea.containsMouse ? Theme.hover : "transparent"
            }
            Icon {
                anchors.centerIn: parent
                name: "pin"
                size: 15
                color: PetState.prefs.pinned ? Theme.text : Theme.textFaint
            }
        }
    }
}
