import QtQuick
import "choreo.mjs" as Choreo

// The rival a Pokémon spars with while threads are working. They trade a few blows, catch their breath, and go again. Only a thread
// that finishes beats the rival. The leader is the companion itself, drawn by Companion.qml; this adds the rival, the attacks and
// the health bars. The origin is the leader's ground point.
Item {
    id: root

    required property var leader // the companion's Figure
    property var sheet: null // the rival
    property real px: 4
    property real density: 1
    property real place: 200 // from the leader to the rival, negative when it stands on the left
    property bool paused: false // you are looking at them, so they stand still

    property bool active: false // a rival is here
    property bool round: false // they are trading blows, and the leader's moves come from here
    property bool last: false // this blow is the one that ends it
    property bool ending: false // the rival is beaten or on its way out
    property bool beaten: false

    property real leaderLunge: 0
    property real rivalLunge: 0
    property var health: [1, 1] // leader, rival
    property var blows: []
    property string stage: ""
    property int attacker: 0
    property bool ranged: false

    readonly property int side: place < 0 ? -1 : 1
    readonly property var sheets: [leader.sheet, sheet]

    /** The rival went down. */
    signal won

    function figure(who: int): var {
        return who === 0 ? leader : rival;
    }
    function facing(who: int): int {
        return (who === 0) === (side > 0) ? Choreo.RIGHT : Choreo.LEFT;
    }
    /** Dungeon art has a drawing for every move. A Pokémon without Battle art is drawn that way in either style. */
    function drawn(who: int): bool {
        return !figure(who).battle;
    }
    function stand(who: int): void {
        figure(who).play("Idle", facing(who), drawn(who) ? -1 : 0);
    }
    function wait(ms: int, next: string): void {
        stage = next;
        cue.interval = ms;
        cue.restart();
    }

    /** A rival walks up. */
    function begin(): void {
        halt();
        active = true;
        ending = beaten = false;
        rival.play("Walk", facing(1), -1);
        rivalLunge = 70 * side;
        travel(0, 900);
        wait(1100, "round");
    }

    /** A thread finished, which is what beats it. False when there is nobody to beat, or you are looking at them. */
    function finish(): bool {
        if (!active || ending || paused || !sheet) {
            leave();
            return false;
        }
        halt();
        round = last = true;
        stand(1);
        strike(0, true);
        return true;
    }

    /** It walks off without a winner. */
    function leave(): void {
        if (!active || ending)
            return;
        halt();
        ending = true;
        rival.play("Walk", side > 0 ? Choreo.RIGHT : Choreo.LEFT, -1);
        travel(70 * side, 800);
        wait(550, "gone");
    }

    /** A thread failed or ran into a limit, so this one goes to the rival. */
    function gloat(): void {
        if (!active || ending)
            return;
        halt();
        ending = true;
        rival.play("Pose", facing(1), 2);
        wait(2000, "leave");
    }

    /** Gone at once. */
    function stop(): void {
        halt();
        active = false;
    }

    function halt(): void {
        cue.stop();
        shot.stop();
        dash.stop();
        trip.stop();
        idle.stop();
        leaderLunge = rivalLunge = 0;
        round = last = false;
    }

    onPausedChanged: {
        if (!active || ending || last)
            return;
        if (paused) {
            halt();
            rival.play("Idle", facing(1), 0);
        } else {
            loiter();
            wait(2500, "round");
        }
    }

    function loiter(): void {
        const move = Choreo.loiter(Math.random, facing(1));
        idle.interval = move.hold;
        rival.play(move.anim, move.dir, 1);
    }

    /** An animation of either has run its course. */
    function rested(who: int): void {
        if (round) {
            stand(who);
        } else if (who === 1 && active && !ending) {
            rival.rest();
            idle.restart();
        }
    }
    Timer {
        id: idle
        onTriggered: root.loiter()
    }

    function strike(who: int, far: bool): void {
        attacker = who;
        ranged = far;
        figure(who).play(far || !drawn(who) ? "Shoot" : "Attack", facing(who), 1);
        if (far) {
            wait(260, "shoot");
        } else {
            dash.restart();
            wait(240, "hit");
        }
    }

    function step(): void {
        switch (stage) {
        case "round":
            idle.stop();
            health = [1, 1];
            blows = Choreo.spar(Math.random);
            round = true;
            stand(0);
            stand(1);
            wait(700, "strike");
            break;
        case "strike":
            strike(blows[0].by, blows[0].ranged);
            break;
        case "shoot":
            shot.restart();
            wait(shot.duration, "hit");
            break;
        case "hit": {
            const hurt = 1 - attacker;
            figure(hurt).play("Pain", facing(hurt), 1);
            if (last) {
                health = [health[0], 0];
                wait(400, "down");
                break;
            }
            health = blows[0].health;
            blows = blows.slice(1);
            wait(900 + 800 * Math.random(), blows.length ? "strike" : "rest");
            break;
        }
        case "rest":
            round = false;
            loiter();
            wait(Choreo.breather(Math.random), "round");
            break;
        case "down": {
            const anims = sheet?.anims ?? {};
            ending = beaten = true;
            round = last = false;
            rival.play(!drawn(1) || !anims.Faint && anims.Laying ? "Laying" : anims.Faint ? "Faint" : "Sleep", facing(1), 1);
            wait(2000, "gone");
            won();
            break;
        }
        case "leave":
            ending = false;
            leave();
            break;
        case "gone":
            active = false;
            break;
        }
    }

    Timer {
        id: cue
        onTriggered: root.step()
    }

    function travel(to: real, ms: int): void {
        trip.to = to;
        trip.duration = ms;
        trip.restart();
    }
    NumberAnimation {
        id: trip
        target: root
        property: "rivalLunge"
    }

    SequentialAnimation {
        id: dash
        NumberAnimation {
            target: root
            property: root.attacker === 0 ? "leaderLunge" : "rivalLunge"
            to: (root.attacker === 0 ? 1 : -1) * root.place * 0.5
            duration: 230
            easing.type: Easing.InQuad
        }
        NumberAnimation {
            target: root
            property: root.attacker === 0 ? "leaderLunge" : "rivalLunge"
            to: 0
            duration: 320
            easing.type: Easing.OutQuad
        }
    }

    Item {
        x: Math.round(root.place * root.density) / root.density
        opacity: root.active ? 1 : 0
        visible: opacity > 0
        Behavior on opacity {
            NumberAnimation {
                duration: 300
            }
        }
        Figure {
            id: rival
            x: root.rivalLunge
            sheet: root.sheet
            folder: PetState.spriteDir
            px: root.px
            running: root.active
            onFinished: root.rested(1)
        }
    }

    // Fire, water, leaves or whatever its type throws: a few big pixels in a row.
    Item {
        id: volley
        property real t: 0
        readonly property var colors: ({
                normal: ["#ffffff", "#f1ead0", "#d8c99a", "#a8a878"],
                fire: ["#fff3a0", "#ffc530", "#ff8a1f", "#e8421c"],
                water: ["#e6fbff", "#9be4ff", "#4db4f5", "#2a7fd6"],
                grass: ["#eaffb8", "#a8e05f", "#5fb83a", "#2f7d2a"],
                electric: ["#ffffff", "#fff27a", "#ffd91f", "#d99a00"],
                ice: ["#ffffff", "#d5f7ff", "#a0e6f5", "#66bcd8"],
                poison: ["#f3c9ff", "#cf7fe6", "#a347bf", "#6d2a86"],
                psychic: ["#ffe0ee", "#ff9dc4", "#f95587", "#b52e66"],
                ghost: ["#d9c8f5", "#9a7fd1", "#66509c", "#3b2c63"],
                dragon: ["#dcd0ff", "#9c78ff", "#6f35fc", "#3f1aa8"],
                fairy: ["#fff0f8", "#ffc6e4", "#f09bc8", "#c9649b"],
                bug: ["#f3ffb0", "#cfe04a", "#a6b91a", "#6b7a0c"],
                ground: ["#fbeac0", "#e2bf65", "#b98d3b", "#7d5a22"],
                rock: ["#eee3b5", "#c9b45c", "#9a8536", "#665622"],
                fighting: ["#ffd9c9", "#f08a62", "#c22e28", "#7d1a16"],
                steel: ["#ffffff", "#d9d9e6", "#b0b0c8", "#77778f"],
                dark: ["#c9b8aa", "#8a7565", "#5a463a", "#2e221b"],
                flying: ["#ffffff", "#dcd6ff", "#a98ff3", "#7a63c4"]
            })
        readonly property string type: PetState.types[root.sheets[root.attacker]?.id] ?? ""
        readonly property real px: (root.attacker === 0 ? root.leader : rival).px
        readonly property var from: PetState.bodyOf(root.sheets[root.attacker])
        readonly property real start: root.attacker === 0 ? 0 : root.place
        readonly property int heading: root.attacker === 0 ? root.side : -root.side
        readonly property real reach: (from.r - from.l) / 2 * px
        readonly property real unit: Math.max(3, Math.round(Math.min(60, from.r - from.l) * px / 14))

        visible: shot.running
        x: start + heading * (reach * 0.8 + t * (Math.abs(root.place) - reach * 1.2))
        y: from.t * 0.5 * px

        NumberAnimation on t {
            id: shot
            running: false
            from: 0
            to: 1
            duration: 380
        }
        Repeater {
            model: volley.colors[volley.type] ?? volley.colors.normal
            Rectangle {
                required property int index
                required property string modelData
                width: volley.unit * (index === 0 ? 2 : index === 1 ? 2.4 : index === 2 ? 1.6 : 1)
                height: width
                x: -volley.heading * index * volley.unit * 2 - width / 2
                y: Math.round(Math.sin(volley.t * 9 + index * 1.7) * volley.unit * 0.8) - height / 2
                color: modelData
            }
        }
    }

    Repeater {
        model: 2
        Rectangle {
            id: bar
            required property int index
            readonly property var body: PetState.bodyOf(root.sheets[index])
            readonly property real level: root.health[index]
            visible: root.round
            width: 58
            height: 9
            radius: 4.5
            x: Math.round((index === 0 ? 0 : root.place) - width / 2)
            y: Math.round(body.t * (index === 0 ? root.leader : rival).px - 26)
            color: Qt.rgba(0, 0, 0, 0.8)
            Rectangle {
                x: 2
                y: 2
                height: 5
                radius: 2.5
                width: (bar.width - 4) * bar.level
                visible: bar.level > 0
                color: bar.level > 0.5 ? Theme.working : bar.level > 0.22 ? Theme.needs : Theme.failed
                Behavior on width {
                    NumberAnimation {
                        duration: 250
                    }
                }
            }
        }
    }
}
