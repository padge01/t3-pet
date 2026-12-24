import QtQuick
import QtQuick.Effects
import "battle.mjs" as Battle
import "choreo.mjs" as Choreo

// The rival a Pokémon battles while threads are working. They trade blows in short rounds with a rest in between, until one goes
// down. The winner evolves and is the companion from then on. battle.mjs decides who wins, unless a thread finishes or fails first.
// The leader is the companion itself, drawn by Companion.qml; this adds the rival, the moves and the health bars. The origin is
// the leader's ground point.
Item {
    id: root

    required property var leader // the companion's Figure
    property var sheet: null // the rival
    property real px: 4
    property real density: 1
    property real place: 200 // from the leader to the rival, negative when it stands on the left
    property bool paused: false // you are looking at them, so they stand still

    // A battle that was broken off goes on where it was, so these outlast the rival's visit.
    property bool undecided: false
    property var fighters: []
    property var health: [1, 1] // leader, rival
    property var later: ["", ""] // what each of them evolves into

    property bool active: false // a rival is here
    property bool busy: false // the leader's moves come from here
    property bool round: false // they are trading blows
    property bool last: false // this blow is the one that ends it
    property bool ending: false // it is decided, or the rival is on its way out

    property real leaderLunge: 0
    property real rivalLunge: 0
    property var blows: []
    property var blow: null
    property var said: ["", ""] // next to the leader and the rival
    property string stage: ""

    // Once it is decided
    property int loser: -1
    property var evolved: null // what the winner turns into, if there is more to become
    property bool changed: false // whether it is drawn as that already
    property int flickers: 0
    property real glow: 0
    property real loserFade: 1
    property bool sparkles: false
    property bool vanish: false // the rival has taken over or is out of sight already, so it must not fade out as well

    readonly property int winner: 1 - loser
    readonly property var leaderForm: changed && winner === 0 ? evolved : null
    readonly property var rivalForm: changed && winner === 1 ? evolved : null
    readonly property int side: place < 0 ? -1 : 1
    readonly property var sheets: [leader.sheet, rivalForm ?? sheet]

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

    /** A rival walks up: a new one, or the one from the battle that was broken off. */
    function begin(): void {
        halt();
        if (!undecided || !sheet) {
            PetState.newChallenger();
            if (!sheet)
                return;
            const ids = [leader.sheet.id, sheet.id];
            fighters = ids.map(id => Battle.fighter(id, PetState.battles, Battle.form(Math.random)));
            health = [1, 1];
            later = ids.map(id => PetState.evolutionOf(id));
            PetState.prepare(later);
            undecided = true;
        }
        vanish = false;
        active = true;
        rival.play("Walk", facing(1), -1);
        rivalLunge = 70 * side;
        travel(0, 900);
        wait(1100, "round");
    }

    /** A thread finished. That wins it for the companion, there and then. */
    function finish(): void {
        if (!active || ending)
            return;
        if (paused || !sheet) {
            leave();
            return;
        }
        halt();
        busy = round = last = true;
        stand(1);
        const move = Battle.finisher(fighters[0], fighters[1], PetState.battles.chart);
        blows = [{ by: 0, move: move, missed: false, critical: false, effect: 1, health: [health[0], 0] }];
        strike();
    }

    /** A thread failed, so this one goes to the rival. The companion is busy showing that, and hands over afterwards. */
    function lose(): void {
        if (!active || ending)
            return;
        halt();
        ending = true;
        undecided = false;
        loser = 0;
        sparkles = true;
        rival.play("Pose", facing(1), 2);
        wait(1800, "clear");
    }

    /** It walks off for now. */
    function leave(): void {
        if (!active || ending)
            return;
        halt();
        ending = true;
        rival.play("Walk", side > 0 ? Choreo.RIGHT : Choreo.LEFT, -1);
        travel(70 * side, 800);
        wait(550, "gone");
    }

    /** Skips what is left of the ceremony. Whoever had won is still the winner. */
    function settle(): void {
        const winning = loser < 0 ? "" : (evolved ?? sheets[winner])?.id ?? "";
        vanish = loser === 0 || loserFade < 1;
        stop();
        if (winning)
            PetState.standIn(winning);
    }

    /** Gone at once. */
    function stop(): void {
        halt();
        active = false;
    }

    function halt(): void {
        cue.stop();
        shot.stop();
        burst.stop();
        dash.stop();
        trip.stop();
        idle.stop();
        light.stop();
        fade.stop();
        leaderLunge = rivalLunge = glow = 0;
        loserFade = 1;
        loser = -1;
        evolved = null;
        said = ["", ""];
        changed = sparkles = round = last = ending = busy = false;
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

    /** An animation of either has run its course. Whoever is down stays down. */
    function rested(who: int): void {
        if (busy || ending) {
            if (who !== loser)
                stand(who);
        } else if (who === 1 && active) {
            rival.rest();
            idle.restart();
        }
    }
    Timer {
        id: idle
        onTriggered: root.loiter()
    }

    function strike(): void {
        blow = blows[0];
        blows = blows.slice(1);
        const who = blow.by;
        said = who === 0 ? [blow.move.name, ""] : ["", blow.move.name];
        figure(who).play(blow.move.contact && drawn(who) ? "Attack" : "Shoot", facing(who), 1);
        if (blow.move.contact) {
            dash.restart();
            wait(240, "hit");
        } else {
            wait(260, "shoot");
        }
    }

    function verdict(): string {
        return blow.missed ? "Missed" : last ? "" : blow.critical ? "Critical hit" : blow.effect > 1 ? "Super effective" : blow.effect < 1 ? "Not very effective" : "";
    }

    function step(): void {
        switch (stage) {
        case "round":
            idle.stop();
            blows = Battle.round(fighters, health, PetState.battles.chart, Math.random);
            busy = round = true;
            stand(0);
            stand(1);
            wait(700, "strike");
            break;
        case "strike":
            strike();
            break;
        case "shoot":
            shot.restart();
            wait(shot.duration, "hit");
            break;
        case "hit": {
            const hurt = 1 - blow.by;
            said = hurt === 0 ? [verdict(), said[1]] : [said[0], verdict()];
            health = blow.health;
            if (!blow.missed) {
                burst.restart();
                figure(hurt).play("Pain", facing(hurt), 1);
            }
            if (health[hurt] === 0)
                wait(500, "down");
            else
                wait(1000 + 600 * Math.random(), blows.length ? "strike" : "rest");
            break;
        }
        case "rest":
            busy = round = false;
            said = ["", ""];
            loiter();
            wait(Choreo.breather(Math.random), "round");
            break;
        case "down": {
            const out = 1 - blow.by;
            const anims = sheets[out]?.anims ?? {};
            ending = true;
            undecided = round = last = false;
            said = ["", ""];
            loser = out;
            evolved = PetState.spriteById(later[winner]);
            figure(out).play(!drawn(out) || !anims.Faint && anims.Laying ? "Laying" : anims.Faint ? "Faint" : "Sleep", facing(out), 1);
            figure(winner).play("Pose", facing(winner), 3);
            sparkles = true;
            wait(1700, "clear");
            break;
        }
        case "clear":
            fade.restart();
            wait(fade.duration + 50, loser === 0 ? "home" : evolved ? "evolve" : "crown");
            break;
        case "home":
            // The rival won, so it walks over to where the companion lives.
            sparkles = false;
            rival.play("Walk", facing(1), -1);
            travel(-place, 1300);
            wait(1350, evolved ? "evolve" : "crown");
            break;
        case "evolve":
            sparkles = false;
            stand(winner);
            flickers = 0;
            shine(1);
            wait(600, "flicker");
            break;
        case "flicker":
            // Back and forth, faster and faster. It ends on the new one.
            changed = !changed;
            if (++flickers < 15) {
                wait(Math.max(60, 300 - 22 * flickers), "flicker");
            } else {
                shine(0);
                sparkles = true;
                figure(winner).play("Pose", facing(winner), 3);
                wait(2200, "crown");
            }
            break;
        case "crown":
            settle();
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

    function shine(to: real): void {
        light.to = to;
        light.restart();
    }
    NumberAnimation {
        id: light
        target: root
        property: "glow"
        duration: 500
    }
    NumberAnimation {
        id: fade
        target: root
        property: "loserFade"
        to: 0
        duration: 350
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
        readonly property bool leading: root.blow?.by === 0
        NumberAnimation {
            target: root
            property: dash.leading ? "leaderLunge" : "rivalLunge"
            to: (dash.leading ? 1 : -1) * root.place * 0.5
            duration: 230
            easing.type: Easing.InQuad
        }
        NumberAnimation {
            target: root
            property: dash.leading ? "leaderLunge" : "rivalLunge"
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
            enabled: !root.vanish
            NumberAnimation {
                duration: 300
            }
        }
        Figure {
            id: rival
            x: root.rivalLunge
            opacity: root.loser === 1 ? root.loserFade : 1
            sheet: root.rivalForm ?? root.sheet
            folder: PetState.spriteDir
            px: root.rivalForm ? PetState.pixel(root.rivalForm, root.density) : root.px
            running: root.active
            onFinished: root.rested(1)
        }
    }

    // The winner as a white shape, while it evolves.
    Item {
        id: halo
        readonly property var who: root.winner === 1 ? rival : root.leader
        readonly property var body: PetState.bodyOf(who.sheet)
        readonly property real reach: (body.r - body.l) * who.px * 1.2
        visible: root.glow > 0
        x: root.winner === 1 ? root.place + root.rivalLunge : 0
        opacity: root.glow

        ShaderEffectSource {
            id: copy
            visible: false
            sourceItem: halo.visible ? halo.who : null
            sourceRect: Qt.rect(-halo.reach, halo.body.t * halo.who.px * 1.5, halo.reach * 2, -halo.body.t * halo.who.px * 2)
            width: sourceRect.width
            height: sourceRect.height
        }
        MultiEffect {
            x: copy.sourceRect.x
            y: copy.sourceRect.y
            width: copy.width
            height: copy.height
            source: copy
            brightness: 1
        }
    }

    // What the move throws, in the colours of its type: a few big pixels that fly the way that suits it.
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
        readonly property var shades: colors[root.blow?.move.type] ?? colors.normal
        readonly property string way: ({ grass: "lob", poison: "lob", bug: "lob", ground: "lob", rock: "lob", electric: "zigzag", psychic: "wave", ghost: "wave", fairy: "wave", dark: "wave" })[root.blow?.move.type] ?? "stream"
        readonly property int by: root.blow?.by ?? 0
        readonly property real px: root.figure(by).px
        readonly property var from: PetState.bodyOf(root.sheets[by])
        readonly property real start: by === 0 ? 0 : root.place
        readonly property int heading: by === 0 ? root.side : -root.side
        readonly property real reach: (from.r - from.l) / 2 * px
        readonly property real unit: Math.max(3, Math.round(Math.min(60, from.r - from.l) * px / 14))

        function rise(index: int): real {
            const at = Math.max(0, t - index * 0.05);
            switch (way) {
            case "lob":
                return -Math.sin(at * Math.PI) * unit * 6 + (index % 2) * unit;
            case "zigzag":
                return (Math.floor(at * 10 + index) % 2 ? 1.4 : -1.4) * unit;
            case "wave":
                return Math.sin(at * 12 + index * 1.1) * unit * 2;
            default:
                return Math.sin(at * 9 + index * 1.7) * unit * 0.8;
            }
        }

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
            model: volley.shades
            Rectangle {
                required property int index
                required property string modelData
                width: volley.unit * (index === 0 ? 2 : index === 1 ? 2.4 : index === 2 ? 1.6 : 1)
                height: width
                x: -volley.heading * index * volley.unit * 2 - width / 2
                y: Math.round(volley.rise(index)) - height / 2
                color: modelData
            }
        }
    }

    // Where it lands, the same pixels fly apart.
    Item {
        id: impact
        property real t: 0
        readonly property int hurt: 1 - volley.by
        readonly property var body: PetState.bodyOf(root.sheets[hurt])
        visible: burst.running
        x: (hurt === 0 ? 0 : root.place) - volley.heading * (body.r - body.l) / 4 * root.figure(hurt).px
        y: body.t * 0.5 * root.figure(hurt).px

        NumberAnimation on t {
            id: burst
            running: false
            from: 0
            to: 1
            duration: 280
            easing.type: Easing.OutQuad
        }
        Repeater {
            model: 8
            Rectangle {
                required property int index
                readonly property real angle: index * Math.PI / 4 + 0.3
                readonly property real away: (2 + impact.t * (index % 2 ? 5 : 7)) * volley.unit
                width: Math.max(2, Math.round(volley.unit * (index % 2 ? 1.6 : 1.1) * (1.1 - impact.t)))
                height: width
                x: Math.round(Math.cos(angle) * away - width / 2)
                y: Math.round(Math.sin(angle) * away - height / 2)
                color: volley.shades[index % 4]
            }
        }
    }

    // Health, and what is going on.
    Repeater {
        model: 2
        Item {
            id: corner
            required property int index
            readonly property var body: PetState.bodyOf(root.sheets[index])
            readonly property real level: root.health[index]
            readonly property string words: root.said[index]
            visible: root.round
            x: Math.round(index === 0 ? 0 : root.place)
            y: Math.round(body.t * root.figure(index).px - 26)

            Rectangle {
                id: bar
                x: -width / 2
                width: 58
                height: 9
                radius: 4.5
                color: Qt.rgba(0, 0, 0, 0.8)
                Rectangle {
                    x: 2
                    y: 2
                    height: 5
                    radius: 2.5
                    width: (bar.width - 4) * corner.level
                    visible: corner.level > 0
                    color: corner.level > 0.5 ? Theme.working : corner.level > 0.22 ? Theme.needs : Theme.failed
                    Behavior on width {
                        NumberAnimation {
                            duration: 250
                        }
                    }
                }
            }
            Rectangle {
                readonly property bool move: volley.by === corner.index
                visible: corner.words !== ""
                x: Math.round(-width / 2)
                y: -23
                width: line.width + (move ? 26 : 16)
                height: 19
                radius: 9.5
                color: Qt.rgba(0, 0, 0, 0.8)
                Rectangle {
                    visible: parent.move
                    x: 8
                    anchors.verticalCenter: parent.verticalCenter
                    width: 6
                    height: 6
                    color: volley.shades[1]
                }
                Label {
                    id: line
                    x: parent.move ? 18 : 8
                    height: parent.height
                    text: corner.words
                    color: "#ffffff"
                    size: 11
                    font.weight: Font.DemiBold
                }
            }
        }
    }

    Emote {
        readonly property var body: PetState.bodyOf((root.changed ? root.evolved : null) ?? root.sheets[root.winner])
        scale: root.vanish ? 0 : 1 // gone at once, together with the rival
        x: root.winner === 0 ? 0 : root.place + root.rivalLunge
        y: body.t * root.figure(root.winner).px + 6
        px: Math.max(2, root.px * 0.75)
        name: root.sparkles && root.loser >= 0 ? "sparkle" : ""
    }
}
