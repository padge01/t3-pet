import QtQuick
import Quickshell
import "choreo.mjs" as Choreo

// The companion, its helpers and its badges. The item's origin is the ground point at home.
Item {
    id: root

    property real density: 1
    property real leftRoom: 200
    property real rightRoom: 200
    property bool watched: false
    property bool crowded: false // there is a card beside it, where a rival would stand
    property rect area // where on the screen a cow may roam
    property point trip
    property int heading: 0 // -1 or 1 while roaming
    required property var screen
    readonly property bool dragging: PetState.carrying

    readonly property real px: PetState.pixel(PetState.sprite, density)
    readonly property real bubblePx: Math.max(2, Math.round(PetState.prefs.size * density) - 1) / density
    readonly property var body: PetState.bodyOf(PetState.sprite)
    readonly property var hitBox: Qt.rect(wx + body.l * px - 6, body.t * px - 6, (body.r - body.l) * px + 12, (body.b - body.t) * px + 12)
    // The whole group, so pointing at anyone in it makes everyone stand still.
    readonly property real spacing: (body.r - body.l + 5) * px * 0.76
    readonly property real range: Math.max(0, Math.min(26 * px, leftRoom, rightRoom))
    // The helpers with their places, together, so each one appears where it belongs.
    readonly property var team: {
        const stroll = PetState.prefs.wander && !duel.active ? range : 0;
        const places = Choreo.helperPlaces(PetState.cast.length, spacing, leftRoom - stroll, rightRoom - stroll, Math.max(0, -rivalEnd), Math.max(0, rivalEnd));
        return PetState.cast.map((c, i) => Object.assign({ place: places[i] }, c));
    }
    readonly property var groupBox: {
        const places = PetState.prefs.quiet || dragging ? [] : team.map(c => c.place);
        const left = -Math.min(0, ...places);
        const right = Math.max(0, ...places);
        return Qt.rect(hitBox.x - left, hitBox.y, hitBox.width + left + right, hitBox.height);
    }
    /** From the companion to where a rival ends, 0 without one. */
    readonly property real rivalEnd: duel.active ? duel.place + duel.side * (duel.rivalBody.r - duel.rivalBody.l) * duel.px / 2 : 0
    readonly property real headY: body.t * px
    readonly property bool hovered: group.containsMouse || pointer.containsMouse || needsPill.hovered || unreadPill.hovered || PetState.pointedHelper !== ""

    property real wx: 0
    property real target: 0
    property string emote: ""
    property var queue: []
    property var step: null
    property int beat: 0

    signal menuRequested(real x, real y)
    signal helperMenuRequested(var helper, real x, real y)

    function snap(value: real): real {
        return Math.round(value * density) / density;
    }

    property real fullAt: Date.now() + Choreo.digest(Math.random) // when a cow has to go again
    function context(): var {
        const list = PetState.activities;
        return {
            kind: PetState.sprite?.kind ?? "",
            pose: sprite.anim,
            mood: PetState.shownMood,
            need: PetState.need,
            activity: list.length ? list[beat % list.length] : "thinking",
            wander: PetState.prefs.wander && !duel.active,
            watched: watched,
            x: wx,
            range: range,
            full: Date.now() > fullAt,
            rand: Math.random
        };
    }

    // --- Battles: one rival after another, for as long as threads are working ---

    readonly property bool wantsFight: PetState.canBattle && PetState.prefs.duel && !PetState.prefs.quiet && !dragging && PetState.mood === "working"
    property bool due: false // a rival comes once the companion is done with what it is doing
    onWantsFightChanged: {
        due = false;
        // Wait a moment before it leaves, because one run often follows straight after another.
        if (wantsFight) {
            goodbye.stop();
            meet(2000);
        } else {
            challenge.stop();
            goodbye.restart();
        }
    }
    function meet(ms: int): void {
        if (!wantsFight || duel.active)
            return;
        challenge.interval = ms;
        challenge.restart();
    }
    Timer {
        id: challenge
        onTriggered: root.due = root.wantsFight && !duel.active
    }
    Timer {
        id: goodbye
        interval: 700
        onTriggered: if (!duel.last)
            duel.leave()
    }
    // A winner may finish evolving, unless you switch battles off or want it quiet.
    readonly property bool calledOff: PetState.prefs.quiet || !PetState.prefs.duel
    onCalledOffChanged: if (calledOff && (duel.last || duel.loser >= 0))
        duel.settle()

    function next(): void {
        if (duel.busy)
            return;
        hold.stop();
        walk.stop();
        heading = 0;
        if (dragging || !PetState.sprite)
            return;
        if (due && !watched && !crowded) {
            // They meet at home.
            queue = wx === 0 ? [] : [{ to: 0, gait: "Run" }];
            if (wx === 0) {
                due = false;
                duel.begin();
            }
        }
        if (!queue.length) {
            beat++;
            queue = Choreo.plan(context());
        }
        step = queue[0];
        queue = queue.slice(1);
        emote = step.emote || "";
        if (step.roam) {
            // Of a few places within reach, the one furthest from what is already lying around.
            let best = -1;
            for (let i = 0; i < 12; i++) {
                const at = Qt.point(area.x + area.width * Math.random(), area.y + area.height * Math.random());
                const far = Math.hypot(at.x - x, at.y - y);
                if (far < 120 || far > 750)
                    continue;
                let clear = 400 + 100 * Math.random();
                for (let n = 0; n < PetState.pats.count; n++) {
                    const pat = PetState.pats.get(n);
                    clear = Math.min(clear, Math.hypot(pat.patX - at.x, pat.patY - at.y));
                }
                if (clear > best) {
                    best = clear;
                    trip = at;
                }
            }
            if (best < 0)
                trip = Qt.point(area.x + area.width / 2, area.y + area.height / 2);
            // A long way is run.
            if (Math.hypot(trip.x - x, trip.y - y) > 420)
                step = Object.assign({}, step, { gait: "Run" });
            PetState.roamX = x;
            PetState.roamY = y;
            PetState.astray = true;
            heading = trip.x < x ? -1 : 1;
            sprite.play(step.gait || "Walk", heading < 0 ? Choreo.LEFT : Choreo.RIGHT, -1);
            walk.start();
        } else if ("to" in step) {
            target = step.to;
            sprite.play(step.gait || "Walk", target < wx ? Choreo.LEFT : Choreo.RIGHT, -1);
            walk.start();
        } else {
            sprite.play(step.anim, step.dir, step.loops);
            if (step.loops === 0)
                rest();
        }
    }

    function rest(): void {
        hold.interval = Math.max(1, step?.hold ?? 1);
        hold.restart();
    }

    function react(name: string): void {
        if (dragging || duel.busy)
            return;
        queue = Choreo.reaction(name, Math.random, PetState.sprite?.kind);
        next();
    }

    function restart(): void {
        queue = [];
        next();
    }

    onWatchedChanged: restart()
    onDraggingChanged: {
        if (dragging)
            hang();
        else
            react("dropped");
    }

    function hang(): void {
        duel.settle();
        hold.stop();
        walk.stop();
        heading = 0;
        wx = 0;
        sprite.play("Float", Choreo.DOWN, -1);
    }

    Connections {
        target: PetState
        property string before: PetState.shownMood
        property string shownId: ""
        Component.onCompleted: shownId = PetState.sprite?.id ?? ""

        function onShownMoodChanged(): void {
            const woke = before === "sleep" && PetState.shownMood !== "sleep";
            before = PetState.shownMood;
            standDown();
            if (woke)
                root.react("woke");
            else
                root.restart();
        }
        function onNeedChanged(): void {
            standDown();
            if (PetState.shownMood === "needs")
                root.restart();
        }
        /** Something needs you. That goes before any fight. */
        function standDown(): void {
            if (PetState.shownMood !== "needs")
                return;
            if (duel.busy && duel.ending)
                duel.settle();
            else if (PetState.need === "failed")
                duel.lose();
            else
                duel.leave();
        }
        function onCompleted(): void {
            if (PetState.shownMood !== "needs" && PetState.shownMood !== "sleep")
                duel.finish();
        }
        function onFinished(): void {
            if (!PetState.asleep && PetState.mood !== "needs")
                root.react("finished");
        }
        function onSpriteChanged(): void {
            // Adding Pokémon reads them all again, which is no reason to stop a fight.
            if (PetState.sprite?.id !== shownId) {
                duel.stop();
                duel.undecided = false;
            }
            shownId = PetState.sprite?.id ?? "";
            root.restart();
        }
    }
    Component.onCompleted: dragging ? hang() : next()

    Timer {
        id: hold
        onTriggered: root.next()
    }
    Timer {
        id: walk
        interval: 33
        repeat: true
        onTriggered: {
            if (root.step?.roam) {
                const pace = (root.step.gait === "Run" ? 32 : 18) * root.px * interval / 1000;
                const dx = root.trip.x - PetState.roamX;
                const dy = root.trip.y - PetState.roamY;
                const far = Math.hypot(dx, dy);
                if (far <= pace || !PetState.roams) {
                    root.next();
                } else {
                    PetState.roamX += dx / far * pace;
                    PetState.roamY += dy / far * pace;
                }
                return;
            }
            const stride = (root.step?.gait === "Run" ? 60 : 21) * root.px * interval / 1000;
            const left = root.target - root.wx;
            if (Math.abs(left) <= stride) {
                root.wx = root.target;
                root.next();
            } else {
                root.wx += Math.sign(left) * stride;
            }
        }
    }

    MouseArea {
        id: group
        x: root.groupBox.x
        y: root.groupBox.y
        width: root.groupBox.width
        height: root.groupBox.height
        hoverEnabled: true
        acceptedButtons: Qt.NoButton
    }

    // Each running helper is its own companion, trotting along beside the leader.
    Repeater {
        // Keyed by helper, so one starting or stopping leaves the others where they stand.
        model: ScriptModel {
            values: root.team.map(c => c.id)
        }

        Buddy {
            required property string modelData
            readonly property var role: root.team.find(c => c.id === modelData) ?? null

            sheet: role ? PetState.spriteById(role.sprite) : null
            helperId: modelData
            leftEdge: -root.leftRoom - 40
            rightEdge: root.rightRoom + 40
            activity: role?.activity ?? "thinking"
            px: PetState.helperPixel(sheet, root.density)
            density: root.density
            leaderX: root.wx
            heading: root.heading
            slot: role?.place ?? 0
            visible: !root.dragging && !PetState.prefs.quiet
            onClicked: PetState.open(PetState.helpersById[modelData]?.threadId ?? "")
            onMenuRequested: (x, y) => root.helperMenuRequested(PetState.helpersById[modelData], x, y)
        }
    }

    Duel {
        id: duel
        readonly property var rivalBody: PetState.bodyOf(PetState.rival)
        // Beside the companion, on the right when there is room.
        readonly property real distance: ((root.body.r - root.body.l) * root.px + (rivalBody.r - rivalBody.l) * px) / 2 + 100
        place: root.rightRoom >= distance || root.rightRoom >= root.leftRoom ? Math.min(distance, root.rightRoom) : -Math.min(distance, root.leftRoom)
        leader: sprite
        sheet: PetState.rival
        px: PetState.pixel(PetState.rival, root.density)
        density: root.density
        paused: root.watched
        z: glow > 0 ? 1 : 0
        onBusyChanged: {
            if (busy) {
                hold.stop();
                walk.stop();
                root.queue = [];
                root.emote = "";
            } else {
                root.restart();
            }
        }
        // The winner gets some time to itself. A rival that had to leave comes back sooner.
        onActiveChanged: if (!active)
            root.meet(undecided ? 2000 : Choreo.lull(Math.random))
    }

    Figure {
        id: sprite
        x: root.snap(root.wx + duel.leaderLunge)
        visible: PetState.sprite !== null
        opacity: duel.loser === 0 ? duel.loserFade : 1
        sheet: duel.leaderForm ?? PetState.sprite
        folder: PetState.spriteDir
        px: duel.leaderForm ? PetState.pixel(duel.leaderForm, root.density) : root.px
        // It lands behind the back feet, in the frame where it reaches the ground.
        onFrameChanged: if (anim === "Poop" && frame === 18) {
            root.fullAt = Date.now() + Choreo.digest(Math.random);
            PetState.dropPat(root.x + root.wx - 12 * side * root.px, root.y - 1.3 * root.px, root.px);
        }
        onFinished: {
            if (root.dragging)
                return;
            if (duel.busy) {
                duel.rested(0);
                return;
            }
            rest();
            root.rest();
        }
    }

    Emote {
        x: root.snap(root.wx + (sprite.head ? sprite.head.x : name === "sleep" ? root.body.l * 0.2 * root.px : (root.body.l + root.body.r) / 2 * root.px))
        y: root.snap((sprite.head ? sprite.head.y : root.headY) - (name === "sparkle" || name === "sleep" ? -3 : 2) * root.bubblePx)
        px: root.bubblePx
        name: root.dragging ? "" : root.emote
    }

    MouseArea {
        id: pointer

        property point from
        property bool moved: false

        x: root.hitBox.x
        y: root.hitBox.y
        width: root.hitBox.width
        height: root.hitBox.height
        hoverEnabled: true
        acceptedButtons: Qt.LeftButton | Qt.RightButton
        cursorShape: root.dragging ? Qt.ClosedHandCursor : Qt.PointingHandCursor

        onPressed: mouse => {
            moved = false;
            from = mapToItem(null, mouse.x, mouse.y);
            if (mouse.button === Qt.RightButton)
                root.menuRequested(from.x, from.y);
        }
        onPositionChanged: mouse => {
            if (!(pressedButtons & Qt.LeftButton))
                return;
            if (moved) {
                if (!PetState.inQuickshell)
                    PetState.carryToPointer();
                return;
            }
            const at = mapToItem(null, mouse.x, mouse.y);
            if (Math.hypot(at.x - from.x, at.y - from.y) < 5)
                return;
            moved = true;
            PetState.pickUp(root.screen, Qt.point(root.x + root.wx, root.y), from);
            if (PetState.inQuickshell)
                handle.Drag.active = true;
        }
        onReleased: mouse => {
            if (mouse.button !== Qt.LeftButton)
                return;
            if (!moved)
                root.react("petted");
            else if (!PetState.inQuickshell)
                Qt.callLater(PetState.putDown);
        }
        onCanceled: if (moved && !PetState.inQuickshell)
            Qt.callLater(PetState.putDown)
    }

    Item {
        id: handle
        Drag.dragType: Drag.Automatic
        Drag.supportedActions: Qt.MoveAction
        // Landing may close this window, so let the drag finish first.
        Drag.onDragFinished: Qt.callLater(PetState.putDown)
        Drag.mimeData: ({
                "application/x-t3-pet": "carried"
            })
    }

    // What is waiting for you, readable at a glance from another screen.
    Row {
        id: pills
        // On the right shoulder, but never past the edge of the screen.
        x: root.snap(Math.min(root.wx + root.body.r * root.px - 6, root.rightRoom + 48 - width))
        y: root.snap(root.headY - 8)
        spacing: 4
        visible: !PetState.prefs.quiet && !root.dragging

        Pill {
            id: needsPill
            count: PetState.counts.needs
            tone: PetState.need === "failed" || PetState.need === "limited" ? Theme.failed : Theme.needs
            icon: "bell"
            onActivated: PetState.openFirst("needs")
            onMenuRequested: (x, y) => root.menuRequested(x, y)
        }
        Pill {
            id: unreadPill
            count: PetState.counts.unread
            tone: Theme.unread
            icon: "check"
            onActivated: PetState.openFirst("unread")
            onMenuRequested: (x, y) => root.menuRequested(x, y)
        }
    }
    readonly property rect pillBox: pills.visible && pills.width > 0 ? Qt.rect(pills.x, pills.y, pills.width, pills.height) : Qt.rect(0, 0, 0, 0)
}
