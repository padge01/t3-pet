import QtQuick

// Every companion in one place: the cats, your own GIFs, and every Pokémon, here or not yet downloaded.
// It stays open while you try things, until you click elsewhere.
Item {
    id: root

    property bool open: false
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
    readonly property var more: missing.map(([id, name]) => ({
                id: id,
                name: name,
                missing: true
            }))
    readonly property var found: {
        const matches = s => plain(s.name).includes(query) || (/^\d+$/.test(query) && Number(s.id) === Number(query));
        const starts = s => plain(s.name).startsWith(query) ? 0 : 1;
        return query ? [...PetState.everyone.filter(matches), ...more.filter(matches).sort((a, b) => starts(a) - starts(b))] : [];
    }
    // The grid, a row at a time: { title } or { cells }.
    readonly property var rows: {
        if (query)
            return inRows(found);
        const section = (title, cells) => cells.length ? [{
                title: title
            }, ...inRows(cells)] : [];
        return [...section("Cats", PetState.cats.filter(c => c.kind === "cat")), ...section("Farm", PetState.cats.filter(c => c.kind === "cow")), ...section("Your own", PetState.extras), ...section("Pokémon", [...PetState.sprites, ...more])];
    }

    function inRows(cells: var): var {
        const rows = [];
        for (let i = 0; i < cells.length; i += columns)
            rows.push({
                cells: cells.slice(i, i + columns)
            });
        return rows;
    }

    function plain(text: string): string {
        return text.toLowerCase().replace(/[\s.,:'’_-]/g, "");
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
        if (companion.missing)
            PetState.fetch([companion.id], companion.id);
        else
            PetState.set({
                companion: companion.id,
                fighter: ""
            });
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
        width: root.columns * root.cellWidth + 22
        // Half a row at the bottom shows that there is more below.
        height: Math.min(root.height - 16, 620)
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
            width: parent.width - 62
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
                text: "Find any Pokémon or cat"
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
                onAccepted: if (root.found.length)
                    root.choose(root.found[0])
            }
        }
        Rectangle {
            anchors.right: parent.right
            anchors.rightMargin: 10
            y: 12
            width: 34
            height: 34
            radius: 9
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

        ListView {
            id: grid
            anchors.top: field.bottom
            anchors.topMargin: 8
            anchors.bottom: footer.top
            x: 10
            width: root.columns * root.cellWidth
            clip: true
            boundsBehavior: Flickable.StopAtBounds
            model: root.open ? root.rows : []

            delegate: Item {
                id: line
                required property var modelData
                width: grid.width
                height: modelData.title ? 36 : root.cellHeight

                Label {
                    visible: line.modelData.title !== undefined
                    x: 6
                    height: parent.height
                    text: line.modelData.title ?? ""
                    color: Theme.textDim
                    font.weight: Font.DemiBold
                }
                Loader {
                    active: line.modelData.title === "Pokémon"
                    anchors.right: parent.right
                    anchors.rightMargin: 4
                    anchors.verticalCenter: parent.verticalCenter
                    sourceComponent: pokemonOptions
                }
                Row {
                    Repeater {
                        model: line.modelData.cells ?? []
                        Cell {}
                    }
                }
            }
        }

        Label {
            visible: root.query !== "" && root.found.length === 0
            anchors.centerIn: grid
            text: "Nobody by that name."
            color: Theme.textDim
        }

        Item {
            id: footer
            anchors.bottom: parent.bottom
            width: parent.width
            height: 42
            Label {
                x: 16
                width: ownGif.x - 26
                height: parent.height
                size: 12
                color: PetState.notice ? Theme.text : Theme.textFaint
                text: PetState.notice || (PetState.prefs.style === "battle" ? "Battle: Black and White art, one smooth loop" : "Dungeon: Mystery Dungeon art, animated for everything")
            }
            Choice {
                id: ownGif
                anchors.right: parent.right
                anchors.rightMargin: 12
                anchors.verticalCenter: parent.verticalCenter
                text: "Add your own GIF"
                icon: "plus"
                onPicked: PetState.addYourOwn()
            }
        }
    }

    Component {
        id: pokemonOptions
        Row {
            spacing: 2
            Choice {
                visible: root.startersMissing > 0
                enabled: !PetState.fetching
                text: PetState.fetching === "starters" ? "Downloading…" : root.startersMissing === 1 ? "Download the last starter" : `Download ${root.startersMissing} starters`
                icon: "download"
                onPicked: PetState.fetch([], "")
            }
            Item {
                width: 8
                height: 1
            }
            Repeater {
                model: [["Battle", "battle"], ["Dungeon", "dungeon"]]
                Choice {
                    required property var modelData
                    text: modelData[0]
                    on: PetState.prefs.style === modelData[1]
                    onPicked: PetState.set({
                        style: modelData[1]
                    })
                }
            }
        }
    }

    component Choice: Rectangle {
        id: choice
        property string text
        property string icon: ""
        property bool on: false
        signal picked

        width: words.x + words.implicitWidth + 11
        height: 28
        radius: 8
        color: on ? Theme.press : over.containsMouse ? Theme.hover : icon ? Theme.hover : "transparent"
        Icon {
            visible: choice.icon !== ""
            x: 10
            anchors.verticalCenter: parent.verticalCenter
            name: choice.icon
            size: 14
            color: words.color
        }
        Label {
            id: words
            x: choice.icon ? 31 : 11
            height: parent.height
            text: choice.text
            size: 12
            color: choice.on || over.containsMouse ? Theme.text : Theme.textDim
            font.weight: choice.on ? Font.DemiBold : Font.Normal
        }
        MouseArea {
            id: over
            anchors.fill: parent
            hoverEnabled: true
            cursorShape: Qt.PointingHandCursor
            onClicked: choice.picked()
        }
    }

    component Cell: Item {
        id: cell
        required property var modelData
        readonly property bool missing: modelData.missing === true
        readonly property bool chosen: modelData.id === PetState.sprite?.id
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
            layer.enabled: !cell.missing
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
            name: "download"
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
