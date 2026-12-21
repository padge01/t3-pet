import QtQuick

// Every companion on this computer, in either style, and a search that can fetch any other Pokémon.
Item {
    id: root

    property bool open: false
    property real density: 1
    property real atX: 0
    property real atY: 0
    readonly property int columns: 6
    readonly property int cellWidth: 92
    readonly property int cellHeight: 100

    readonly property string query: search.text.trim().toLowerCase()
    readonly property var shown: {
        const matches = (id, name) => !query || name.toLowerCase().includes(query) || (/^\d+$/.test(query) && Number(id) === Number(query));
        const here = PetState.everyone.filter(s => matches(s.id, s.name));
        if (!query)
            return [...here, {
                    id: "+",
                    name: "Add your own",
                    adding: true
                }];
        const starts = name => name.toLowerCase().startsWith(query) ? 0 : 1;
        const more = PetState.dex.filter(([id, name]) => matches(id, name) && !PetState.spriteById(id)).sort((a, b) => starts(a[1]) - starts(b[1])).slice(0, 18);
        return [...here, ...more.map(([id, name]) => ({
                        id: id,
                        name: name,
                        missing: true
                    }))];
    }

    function show(x: real, y: real): void {
        atX = x;
        atY = y;
        search.text = "";
        open = true;
        PetState.readExtras();
        search.forceActiveFocus();
    }

    function choose(companion: var): void {
        if (companion.adding) {
            open = false;
            PetState.addYourOwn();
            return;
        }
        if (companion.missing) {
            PetState.fetch([companion.id], companion.id);
            return;
        }
        PetState.set({
            companion: companion.id
        });
        open = false;
    }

    anchors.fill: parent
    visible: open

    // A download picked from the search has arrived and been switched to.
    Connections {
        target: PetState
        function onFetchingChanged(): void {
            if (!PetState.fetching && root.query && PetState.notice === "")
                root.open = false;
        }
    }

    MouseArea {
        anchors.fill: parent
        acceptedButtons: Qt.AllButtons
        onPressed: root.open = false
    }

    Card {
        id: card
        width: root.columns * root.cellWidth + 22
        // Sized for everything, so searching never makes the window jump.
        height: Math.min(root.height - 16, 116 + Math.ceil((PetState.everyone.length + 1) / root.columns) * root.cellHeight)
        x: Math.max(8, Math.min(root.width - width - 8, root.atX))
        y: Math.max(8, Math.min(root.height - height - 8, root.atY))
        radius: 14

        MouseArea {
            anchors.fill: parent
            acceptedButtons: Qt.AllButtons
        }

        Rectangle {
            id: field
            x: 12
            y: 12
            width: parent.width - (styles.visible ? styles.width + 34 : 24)
            height: 34
            radius: 9
            color: Theme.hover

            Icon {
                x: 10
                anchors.verticalCenter: parent.verticalCenter
                name: "search"
                size: 15
                color: Theme.textFaint
            }
            Label {
                visible: search.text === ""
                x: 34
                height: parent.height
                text: PetState.dex.length ? "Find any Pokémon or cat" : "Find a companion"
                color: Theme.textFaint
            }
            TextInput {
                id: search
                x: 34
                width: parent.width - 44
                height: parent.height
                verticalAlignment: TextInput.AlignVCenter
                clip: true
                color: Theme.text
                selectionColor: Theme.unread
                font.family: Theme.font
                font.pixelSize: 13
                Keys.onEscapePressed: {
                    if (text)
                        text = "";
                    else
                        root.open = false;
                }
                onAccepted: if (root.query && root.shown.length)
                    root.choose(root.shown[0])
            }
        }

        Row {
            id: styles
            visible: PetState.sprites.length > 0
            anchors.right: parent.right
            anchors.rightMargin: 12
            y: 12
            height: 34
            spacing: 2
            Repeater {
                model: [["Battle", "battle"], ["Dungeon", "dungeon"]]
                Rectangle {
                    id: option
                    required property var modelData
                    readonly property bool on: PetState.prefs.style === modelData[1]
                    width: optionLabel.implicitWidth + 24
                    height: parent.height
                    radius: 9
                    color: on ? Theme.press : optionArea.containsMouse ? Theme.hover : "transparent"
                    Label {
                        id: optionLabel
                        anchors.centerIn: parent
                        text: option.modelData[0]
                        color: option.on ? Theme.text : Theme.textDim
                        font.weight: option.on ? Font.DemiBold : Font.Normal
                    }
                    MouseArea {
                        id: optionArea
                        anchors.fill: parent
                        hoverEnabled: true
                        cursorShape: Qt.PointingHandCursor
                        onClicked: PetState.set({
                            style: option.modelData[1]
                        })
                    }
                }
            }
        }

        GridView {
            id: grid
            anchors.top: field.bottom
            anchors.topMargin: 8
            anchors.bottom: footer.top
            x: 10
            width: root.columns * root.cellWidth
            clip: true
            boundsBehavior: Flickable.StopAtBounds
            cellWidth: root.cellWidth
            cellHeight: root.cellHeight
            model: root.open ? root.shown : []

            delegate: Item {
                id: cell
                required property var modelData
                readonly property bool missing: modelData.missing === true || modelData.adding === true
                readonly property bool chosen: modelData.id === PetState.prefs.companion
                readonly property bool lit: area.containsMouse
                readonly property var body: PetState.bodyOf(modelData)
                width: root.cellWidth
                height: root.cellHeight

                onLitChanged: figure.play(lit ? "Walk" : "Idle", 0, lit ? -1 : 0)

                Rectangle {
                    anchors.fill: parent
                    anchors.margins: 2
                    radius: 10
                    color: cell.chosen ? Theme.press : cell.lit ? Theme.hover : "transparent"
                    border.width: cell.chosen ? 1 : 0
                    border.color: Qt.alpha(Theme.text, 0.35)
                }
                // Everyone is shown the same size, whatever size their art is. Drawn at the next whole
                // number of screen pixels and then shrunk to fit, so the pixels stay crisp and even.
                Item {
                    readonly property real fit: 68 * root.density / Math.max(cell.body.r - cell.body.l, cell.body.b - cell.body.t)
                    readonly property int whole: Math.max(1, Math.ceil(fit))
                    visible: !cell.missing
                    width: cell.width / scale
                    height: cell.height / scale
                    scale: fit / whole
                    transformOrigin: Item.TopLeft
                    layer.enabled: true
                    layer.smooth: true
                    layer.mipmap: scale < 0.5

                    Figure {
                        id: figure
                        sheet: cell.missing ? null : cell.modelData
                        folder: PetState.spriteDir
                        running: cell.lit
                        px: parent.whole / root.density
                        x: Math.round(parent.width / 2 - (cell.body.l + cell.body.r) / 2 * px)
                        y: Math.round(75 / parent.scale - cell.body.b * px)
                    }
                }
                Icon {
                    visible: cell.missing
                    x: (cell.width - width) / 2
                    y: 34
                    size: 20
                    name: cell.modelData.adding ? "plus" : "download"
                    color: cell.lit ? Theme.text : Theme.textFaint
                }
                Label {
                    anchors.bottom: parent.bottom
                    anchors.bottomMargin: 7
                    x: 5
                    width: parent.width - 10
                    horizontalAlignment: Text.AlignHCenter
                    text: PetState.fetching === cell.modelData.id ? "Downloading…" : cell.modelData.name
                    size: 11
                    color: cell.chosen || cell.lit ? Theme.text : Theme.textDim
                }
                MouseArea {
                    id: area
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onClicked: root.choose(cell.modelData)
                }
            }
        }

        Label {
            visible: root.shown.length === 0
            anchors.centerIn: grid
            text: "Nobody by that name."
            color: Theme.textDim
        }

        Item {
            id: footer
            anchors.bottom: parent.bottom
            width: parent.width
            height: 40
            readonly property bool empty: !PetState.sprites.length && !PetState.fetching
            Label {
                x: 16
                width: parent.width - 32
                height: parent.height
                size: 12
                color: footerArea.containsMouse && footer.empty ? Theme.text : Theme.textFaint
                text: PetState.notice || (PetState.fetching === "starters" ? "Downloading the starter Pokémon…" : footer.empty ? "Download the starter Pokémon" : PetState.prefs.style === "battle" ? "Battle: from Black and White, one smooth loop, bigger art" : "Dungeon: from Mystery Dungeon, a drawn animation for everything")
                MouseArea {
                    id: footerArea
                    anchors.fill: parent
                    enabled: footer.empty
                    hoverEnabled: enabled
                    cursorShape: footer.empty ? Qt.PointingHandCursor : Qt.ArrowCursor
                    onClicked: PetState.fetch([], "")
                }
            }
        }
    }
}
