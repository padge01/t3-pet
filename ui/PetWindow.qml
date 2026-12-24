import QtQuick
import Quickshell
import Quickshell.Wayland

// A see-through layer over one screen. Only the companion and open popups take clicks; the rest falls through.
PanelWindow {
    id: win

    color: "transparent"
    anchors {
        top: true
        bottom: true
        left: true
        right: true
    }
    WlrLayershell.namespace: "t3-pet"
    WlrLayershell.layer: PetState.prefs.overFullscreen ? WlrLayer.Overlay : WlrLayer.Top
    // Only the companion search takes typing.
    WlrLayershell.keyboardFocus: picker.open || computers.open ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None
    exclusionMode: ExclusionMode.Ignore

    readonly property bool modal: companion.dragging || menu.open || picker.open || computers.open
    mask: modal ? null : clickable

    Binding {
        target: PetState
        property: "inUse"
        value: win.modal || win.wantOpen || win.hoverOpen
    }

    Region {
        id: clickable
        x: companion.x + companion.groupBox.x
        y: companion.y + companion.groupBox.y
        width: companion.groupBox.width
        height: companion.groupBox.height

        Region {
            x: companion.x + companion.pillBox.x
            y: companion.y + companion.pillBox.y
            width: companion.pillBox.width
            height: companion.pillBox.height
        }
        Region {
            x: list.x
            y: list.y
            width: list.visible ? list.width : 0
            height: list.visible ? list.height : 0
        }
        Region {
            x: bridge.x
            y: bridge.y
            width: bridge.visible ? bridge.width : 0
            height: bridge.visible ? bridge.height : 0
        }
        Region {
            x: news.x
            y: news.y
            width: news.visible ? news.width : 0
            height: news.visible ? news.height : 0
        }
    }

    // --- Where home is ---

    readonly property real edgeX: 24
    // Where it stands: in your hand, where you last put it, or the bottom right corner.
    readonly property point home: {
        const p = PetState.prefs;
        if (width < 100 || height < 100)
            return Qt.point(-1, -1);
        if (PetState.carrying)
            return Qt.point(PetState.carried.x - screen.x, PetState.carried.y - screen.y);
        if (PetState.roams)
            return keepIn(PetState.roamX, PetState.roamY);
        return p.footX < 0 ? clampHome(width - 180, height - 60) : clampHome(p.footX, p.footY);
    }

    function keepIn(x: real, y: real): point {
        const top = Math.ceil(-companion.headY) + 10;
        return Qt.point(Math.max(edgeX + 20, Math.min(width - edgeX - 20, x)), Math.max(top, Math.min(height - 10, y)));
    }
    function clampHome(x: real, y: real): point {
        const at = keepIn(x, y);
        return Qt.point(Math.round(at.x), Math.round(at.y));
    }

    CarryArea {
        screen: win.screen
    }

    // What the cow left behind. Clicks go straight through it.
    Repeater {
        model: PetState.pats
        Item {
            id: pat
            required property real patX
            required property real patY
            required property real patPx
            required property bool flip
            x: patX
            y: patY
            Image {
                x: -8 * pat.patPx
                y: -9 * pat.patPx
                width: 16 * pat.patPx
                height: 12 * pat.patPx
                source: PetState.appUrl + "/pets/cow-1/Pat.png"
                mirror: pat.flip
                smooth: true
                mipmap: true
            }
            transform: Scale {
                id: splat
                yScale: 0.2
                xScale: 2 - yScale
            }
            NumberAnimation {
                target: splat
                property: "yScale"
                running: true
                from: 0.2
                to: 1
                duration: 420
                easing.type: Easing.OutBack
            }
        }
    }

    Companion {
        id: companion
        area: Qt.rect(win.edgeX + 60, Math.ceil(-headY) + 40, win.width - 2 * win.edgeX - 120, win.height + headY - 60)
        x: win.home.x
        y: win.home.y
        screen: win.screen
        // When it comes over from another screen, the carried one stays in view until this window is up.
        visible: win.width >= 100 && (!PetState.carrying || PetState.carriedFrom === win.screen.name)
        density: win.devicePixelRatio
        leftRoom: win.home.x - win.edgeX - 30
        rightRoom: win.width - win.home.x - win.edgeX - 30
        crowded: news.showing
        watched: hovered || (list.shown && !PetState.prefs.pinned) || menu.open || picker.open || computers.open

        onMenuRequested: (x, y) => menu.show(win.petMenu(), x, y)
        onHelperMenuRequested: (helper, x, y) => menu.show(win.rowMenu(win.helperRow(helper)), x, y)
    }

    // --- The list ---

    property bool hoverOpen: false
    readonly property bool wantOpen: companion.hovered || list.hovered || crossing.containsMouse

    onWantOpenChanged: {
        if (wantOpen) {
            closing.stop();
            opening.restart();
        } else {
            opening.stop();
            closing.restart();
        }
    }
    Timer {
        id: opening
        interval: 180
        onTriggered: if (win.wantOpen && !win.modal && !PetState.justLanded)
            win.hoverOpen = true
    }
    Timer {
        id: closing
        interval: 320
        onTriggered: {
            // A menu opened from a row keeps its list on screen.
            if (menu.open || picker.open || computers.open)
                restart();
            else if (!win.wantOpen)
                win.hoverOpen = false;
        }
    }

    SessionList {
        id: list
        readonly property bool shown: (win.hoverOpen || PetState.prefs.pinned) && !companion.dragging && !picker.open && !computers.open
        readonly property real headTop: companion.y + companion.headY
        readonly property real roomAbove: headTop - 60
        readonly property real roomBelow: win.height - companion.y - 20
        // Chosen on opening, so the list never jumps to the other side while you read it.
        property bool below: true
        function chooseSide(): void {
            below = roomBelow >= Math.min(560, fullHeight) || roomBelow >= roomAbove;
        }

        maxHeight: Math.min(560, Math.max(160, below ? roomBelow : roomAbove))
        x: Math.round(Math.max(10, Math.min(win.width - width - 10, companion.x - width / 2)))
        y: Math.round(below ? companion.y + 10 : headTop - height - 52)
        visible: opacity > 0
        opacity: shown ? 1 : 0
        Behavior on opacity {
            NumberAnimation {
                duration: 110
            }
        }
        onShownChanged: {
            if (shown)
                chooseSide();
            else {
                openShelf = "";
                expanded = {};
            }
        }
        onRowMenu: (row, x, y) => menu.show(win.rowMenu(row), x, y)
        onOpened: win.hoverOpen = false
    }

    // Spans the gap, so moving slowly from the companion to its list never closes it.
    MouseArea {
        id: crossing
        z: -1
        anchors.fill: bridge
        enabled: bridge.visible
        hoverEnabled: true
        acceptedButtons: Qt.NoButton
    }
    Item {
        id: bridge
        visible: list.visible && !list.below
        x: companion.x + companion.hitBox.x
        y: list.y + list.height
        width: companion.hitBox.width
        height: Math.max(0, companion.y + companion.hitBox.y - y)
    }

    Announcement {
        id: news
        blocked: list.shown || win.modal
        // Clear of a rival that is still needed for the ending. It stays there afterwards, so it never jumps while you read it.
        property real rivalEnd: 0
        onShowingChanged: if (showing)
            rivalEnd = row?.section !== "needs" || row.need === "failed" ? companion.rivalEnd : 0
        // Past the helpers and badges on the right, or left of the group when the screen ends there.
        readonly property real rightEdge: companion.x + Math.max(companion.groupBox.x + companion.groupBox.width, companion.pillBox.x + companion.pillBox.width, rivalEnd) + 10
        x: Math.round(rightEdge + width < win.width - 10 ? rightEdge : companion.x + Math.min(companion.groupBox.x, rivalEnd) - width - 10)
        y: Math.round(Math.max(10, companion.y + companion.headY + 14))
    }
    Connections {
        target: PetState
        function onAnnounce(row: var): void {
            if (PetState.prefs.announce)
                news.show(row);
        }
    }

    // --- Menus ---

    function helperRow(helper: var): var {
        const parent = Object.values(PetState.rowsById).find(row => row.helpers.some(h => h.id === helper.id));
        return {
            helper: true,
            threadId: helper.threadId || parent?.threadId || "",
            parentId: parent?.threadId ?? ""
        };
    }

    function rowMenu(row: var): var {
        const id = row.threadId;
        const change = (action, argument) => () => PetState.change(action, [id], argument || "");
        const items = [{ label: row.helper ? "Open helper in T3 Code" : "Open in T3 Code", icon: "open", run: () => PetState.open(id) }];
        if (row.helper) {
            items.push(
                { label: "Open the thread it works for", icon: "speech", run: () => PetState.open(row.parentId) },
                { label: "Copy link", icon: "link", run: () => PetState.copyLink(id) }
            );
            return items;
        }
        if (row.pr)
            items.push({ label: "Open pull request", icon: "pr", hint: row.pr.number ? "#" + row.pr.number : "", run: () => PetState.openUrl(row.pr.url) });
        items.push("-");
        // The pet may only read what is on another computer.
        if (row.computer) {
            if (row.unread)
                items.push({ label: "Mark as read", icon: "eye", run: change("mark-read") });
            items.push({ label: "Copy link", icon: "link", run: () => PetState.copyLink(id) });
            return items;
        }
        if (row.unread)
            items.push({ label: "Mark as read", icon: "eye", run: change("mark-read") });
        else if (!row.busy && row.section === "recent")
            items.push({ label: "Mark as unread", icon: "unread", run: change("mark-unread") });
        if (row.settled)
            items.push({ label: "Move back to active", icon: "undo", run: change("unsettle") });
        else
            items.push({ label: "Settle", icon: "checks", disabled: row.busy || row.need === "approval" || row.need === "input", hint: row.busy ? "still working" : "", run: change("settle") });
        if (row.snoozedUntil)
            items.push({ label: "Wake now", icon: "clock", run: change("unsnooze") });
        else if (!row.settled)
            items.push({ label: "Snooze", icon: "clock", page: snoozeTimes().map(t => ({ label: t.label, icon: "clock", hint: t.hint, run: change("snooze", t.at) })) });
        if (!row.settled)
            items.push({ label: row.pinned ? "Unpin" : "Pin", icon: "pin", run: change(row.pinned ? "unpin" : "pin") });
        items.push("-", { label: "Copy link", icon: "link", run: () => PetState.copyLink(id) });
        return items;
    }

    function snoozeTimes(): var {
        const now = new Date();
        const day = (add, hour) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + add, hour);
        const list = [
            { label: "1 hour", time: new Date(now.getTime() + 3600000) },
            { label: "3 hours", time: new Date(now.getTime() + 3 * 3600000) }
        ];
        if (now.getHours() < 17)
            list.push({ label: "This evening", time: day(0, 18) });
        list.push(
            { label: "Tomorrow morning", time: day(1, 9) },
            { label: "Next Monday", time: day((8 - now.getDay()) % 7 || 7, 9) }
        );
        return list.map(t => ({
            label: t.label,
            at: t.time.toISOString(),
            hint: Qt.formatDateTime(t.time, t.time.getDate() === now.getDate() ? "h:mm ap" : "ddd h ap")
        }));
    }

    readonly property var petToggles: [
        ["wander", "Walk around while working", "walk"],
        ["duel", "Battle while working", "zap"],
        ["announce", "Announce finished threads", "speech"],
        ["pinned", "Keep the list open", "pin"],
        ["overFullscreen", "Show over full-screen apps", "expand"],
        ["quiet", "Do not disturb", "moon"]
    ]

    function petMenu(): var {
        const choiceRow = (label, icon, key, pairs) => ({
            label: label,
            icon: icon,
            choices: pairs.map(([text, value]) => ({ label: text, on: () => PetState.prefs[key] === value, run: () => PetState.set({ [key]: value }) }))
        });
        const items = [
            { label: "Open T3 Code", icon: "open", run: () => PetState.open("") },
            { label: "Companion", icon: "smile", hint: PetState.sprite?.name ?? "", run: () => picker.show(menu.atX, menu.atY) },
            { label: "Computers", icon: "monitor", hint: PetState.machinesOn < PetState.machines.length ? PetState.machinesOn + " of " + PetState.machines.length : PetState.machines.length || "", run: () => computers.show(menu.atX, menu.atY) },
            "-"
        ];
        if (PetState.sprite?.battle && PetState.sprite?.anims)
            items.push(choiceRow("Style", "brush", "style", [["Battle", "battle"], ["Dungeon", "dungeon"]]));
        items.push(choiceRow("Size", "size", "size", [["S", 3], ["M", 4], ["L", 5], ["XL", 7]]));
        items.push(choiceRow("Subagents", "paw", "helpers", [["Off", 0], ["1", 1], ["3", 3], ["All", "all"]]));
        if (Quickshell.screens.length > 1)
            items.push({
                label: "Screen",
                icon: "monitor",
                closes: true, // the companion leaves for the other screen
                choices: Quickshell.screens.map(s => ({
                    label: s.name.replace(/^HDMI-A-/, "HDMI ").replace(/^(e?DP)-/, "$1 ").replace(/^\\\\\.\\DISPLAY/, "Display "),
                    on: () => s.name === win.screen.name,
                    run: () => PetState.set({ monitor: s.name, footX: s.width - 180, footY: s.height - 60 })
                }))
            });
        items.push(
            "-",
            ...petToggles.filter(([key]) => key !== "duel" || PetState.isPokemon).map(([key, label, icon]) => ({ label: label, icon: icon, disabled: key === "duel" && !PetState.canBattle, hint: key === "duel" && !PetState.canBattle ? "needs two Pokémon" : "", checked: () => PetState.prefs[key], run: () => PetState.set(key === "duel" ? { duel: !PetState.prefs.duel, fighter: "" } : { [key]: !PetState.prefs[key] }) })),
            ...(PetState.inQuickshell ? [] : [{ label: "Start when you log in", icon: "login", checked: () => Quickshell.startsAtLogin, run: () => Quickshell.startsAtLogin = !Quickshell.startsAtLogin }]),
            ...(PetState.update ? [{ label: "Update automatically", icon: "download", hint: PetState.version, checked: () => PetState.prefs.autoUpdate, run: () => PetState.set({ autoUpdate: !PetState.prefs.autoUpdate }) }] : []),
            ...(PetState.pats.count ? [{ label: "Clean up after the cow", icon: "brush", hint: PetState.pats.count, run: () => PetState.pats.clear() }] : []),
            "-",
            ...(PetState.update?.version ? [{ label: "Update to " + PetState.update.version, icon: "download", disabled: PetState.updating, hint: PetState.updating ? "updating" : "", run: () => PetState.installUpdate(true) }] : []),
            { label: "Quit", icon: "power", run: () => Qt.quit() }
        );
        return items;
    }

    PopMenu {
        id: menu
    }
    Picker {
        id: picker
        density: win.devicePixelRatio
    }
    Computers {
        id: computers
    }
}
