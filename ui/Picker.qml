import QtQuick

// Every companion on this computer, in either style, and every Pokémon that can be added to them.
Item {
    id: root

    property bool open: false
    property bool adding: false // offering the Pokémon that are not here yet
    property bool picked: false // one of them is on its way
    property real density: 1
    property real atX: 0
    property real atY: 0
    readonly property int columns: 6
    readonly property int cellWidth: 92
    readonly property int cellHeight: 100

    // Only letters and numbers count, so "mr mime" and "farfetchd" find who they mean.
    readonly property string query: plain(search.text)
    readonly property var missing: PetState.dex.filter(([id]) => !PetState.spriteById(id))
    readonly property int startersMissing: missing.filter(([, , starter]) => starter).length
    readonly property var shown: {
        const more = missing.map(([id, name]) => ({
                    id: id,
                    name: name,
                    icon: "download",
                    run: () => root.download(id)
                }));
        if (!query)
            return adding ? more : [...PetState.everyone, {
                    id: "+pokemon",
                    name: "Add Pokémon",
                    icon: "plus",
                    run: () => root.adding = true
                }, {
                    id: "+gif",
                    name: "Add your own",
                    icon: "plus",
                    run: () => {
                        root.open = false;
                        PetState.addYourOwn();
                    }
                }];
        const matches = s => plain(s.name).includes(query) || (/^\d+$/.test(query) && Number(s.id) === Number(query));
        const starts = s => plain(s.name).startsWith(query) ? 0 : 1;
        return [...PetState.everyone.filter(matches), ...more.filter(matches).sort((a, b) => starts(a) - starts(b))];
    }

    function plain(text: string): string {
        return text.toLowerCase().replace(/[\s.,:'’_-]/g, "");
    }

    function show(x: real, y: real, toAdd: bool): void {
        atX = x;
        atY = y;
        search.text = "";
        adding = toAdd;
        open = true;
        PetState.readExtras();
        search.forceActiveFocus();
    }

    function choose(companion: var): void {
        if (companion.run) {
            companion.run();
            return;
        }
        PetState.set({
            companion: companion.id
        });
        open = false;
    }

    /** One Pokémon, or with no id every starter. */
    function download(id: string): void {
        if (PetState.fetching)
            return;
        picked = id !== "";
        PetState.fetch(id ? [id] : [], id);
    }

    anchors.fill: parent
    visible: open

    // One that was picked is already on the desktop. The starters are here to choose from.
    Connections {
        target: PetState
        function onFetchingChanged(): void {
            if (PetState.fetching || PetState.notice)
                return;
            if (root.picked)
                root.open = false;
            root.adding = false;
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
        // Sized for everything, so searching never makes the window jump. Half a row shows there is more below.
        height: Math.min(root.height - 16, 116 + Math.max(root.adding ? 3.5 : 0, Math.ceil((PetState.everyone.length + 2) / root.columns)) * root.cellHeight)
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
                text: root.adding ? "Which Pokémon? Type a name or number" : "Find any Pokémon or cat"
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
                readonly property bool missing: modelData.run !== undefined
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
                    name: cell.modelData.icon ?? ""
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
            Label {
                visible: !starters.visible
                x: 16
                width: parent.width - 32
                height: parent.height
                size: 12
                color: Theme.textFaint
                text: PetState.notice || (PetState.fetching === "starters" ? "Downloading the starters…" : root.adding ? "Click one to download it" : PetState.prefs.style === "battle" ? "Battle: from Black and White, one smooth loop, bigger art" : "Dungeon: from Mystery Dungeon, a drawn animation for everything")
            }
            Rectangle {
                id: starters
                visible: root.startersMissing > 0 && (root.adding || !PetState.sprites.length) && !PetState.fetching && !PetState.notice
                x: 12
                y: 2
                width: startersLabel.implicitWidth + 46
                height: 28
                radius: 8
                color: startersArea.containsMouse ? Theme.press : Theme.hover
                Icon {
                    x: 11
                    anchors.verticalCenter: parent.verticalCenter
                    name: "download"
                    size: 14
                }
                Label {
                    id: startersLabel
                    x: 33
                    height: parent.height
                    size: 12
                    text: root.startersMissing === 1 ? "Download the last starter" : `Download ${root.startersMissing} starters`
                }
                MouseArea {
                    id: startersArea
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onClicked: root.download("")
                }
            }
        }
    }
}
