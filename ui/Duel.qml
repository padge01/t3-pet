import QtQuick
import QtQuick.Effects
import "choreo.mjs" as Choreo

// One fight between the companion and a challenger. The winner evolves and becomes the pet. The leader is the companion itself, drawn by
// Companion.qml; this adds the rival, the attacks and the health bars. The origin is the leader's ground point.
Item {
    id: root

    required property var leader // the companion's Figure
    property var sheet: null // the rival
    property real px: 4
    property real density: 1
    property real place: 200 // from the leader to the rival, negative when it stands on the left

    property bool active: false
    property bool ending: false
    property real leaderLunge: 0
    property real rivalLunge: 0
    property var health: [1, 1] // leader, rival
    property string stage: ""
    property int attacker: 0
    property bool ranged: false
    property int loser: -1

    // Once one of them is down
    property string prize: "" // who becomes the pet
    property var evolved: null // what the winner turns into, if there is more to become
    property bool changed: false // whether it is drawn as that already
    property int flickers: 0
    property real glow: 0
    property real loserFade: 1
    property bool vanish: false // the rival has taken over, so it must not fade out as well
    readonly property int winner: 1 - loser
    readonly property var leaderForm: changed && winner === 0 ? evolved : null
    readonly property var rivalForm: changed && winner === 1 ? evolved : null

    readonly property int side: place < 0 ? -1 : 1
    readonly property var sheets: [leader.sheet, rivalForm ?? sheet]

    /** The fight is over and the rival is gone. */
    signal over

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

    function begin(): void {
        vanish = false;
        active = true;
        ending = false;
        loser = -1;
        health = [1, 1];
        stand(0);
        stand(1);
        wait(900, "attack");
    }

    function stop(): void {
        cue.stop();
        shot.stop();
        dash.stop();
        light.stop();
        fade.stop();
        stroll.stop();
        leaderLunge = rivalLunge = glow = 0;
        loserFade = 1;
        active = ending = changed = false;
        evolved = null;
        prize = "";
        loser = -1;
    }

    function knockOut(who: int): void {
        ending = true;
        loser = who;
        health = who === 0 ? [0, health[1]] : [health[0], 0];
        const anims = sheets[who]?.anims ?? {};
        figure(who).play(!drawn(who) || !anims.Faint && anims.Laying ? "Laying" : anims.Faint ? "Faint" : "Sleep", facing(who), 1);
        figure(1 - who).play("Pose", facing(1 - who), 3);
        // Settled at once, so the win counts even when something cuts the ceremony short.
        evolved = PetState.evolution(sheets[winner]);
        prize = (evolved ?? sheets[winner]).id;
    }

    /** An animation has run its course. Whoever is down stays down. */
    function rested(who: int): void {
        if (active && who !== loser)
            stand(who);
    }

    function step(): void {
        switch (stage) {
        case "attack":
            attacker = Math.floor(Math.random() * 2);
            ranged = Math.random() < 0.7;
            figure(attacker).play(ranged || !drawn(attacker) ? "Shoot" : "Attack", facing(attacker), 1);
            if (ranged) {
                wait(260, "shoot");
            } else {
                dash.restart();
                wait(240, "hit");
            }
            break;
        case "shoot":
            shot.restart();
            wait(shot.duration, "hit");
            break;
        case "hit": {
            const hurt = 1 - attacker;
            const next = health.slice();
            next[hurt] = Math.max(0, next[hurt] - 0.14 - 0.16 * Math.random());
            health = next;
            figure(hurt).play("Pain", facing(hurt), 1);
            wait(next[hurt] < 0.04 ? 450 : 900 + 900 * Math.random(), next[hurt] < 0.04 ? "down" : "attack");
            break;
        }
        case "down":
            knockOut(1 - attacker);
            wait(1700, "evolve");
            break;
        case "evolve":
            if (evolved) {
                stand(winner);
                flickers = 0;
                shine(1);
                wait(600, "flicker");
            } else {
                wait(1200, "fade");
            }
            break;
        case "flicker":
            // Back and forth, faster and faster. It ends on the new one.
            changed = !changed;
            if (++flickers < 15) {
                wait(Math.max(60, 300 - 22 * flickers), "flicker");
            } else {
                shine(0);
                figure(winner).play("Pose", facing(winner), 3);
                wait(2200, "fade");
            }
            break;
        case "fade":
            fade.start();
            wait(fade.duration + 50, winner === 1 ? "home" : "crown");
            break;
        case "home":
            // The rival won, so it walks over to where the pet lives.
            rival.play("Walk", facing(1), -1);
            stroll.start();
            wait(stroll.duration, "crown");
            break;
        case "crown": {
            const pet = prize;
            vanish = true;
            stop();
            if (pet !== PetState.prefs.companion)
                PetState.set({ companion: pet });
            over();
            break;
        }
        }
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
    NumberAnimation {
        id: stroll
        target: root
        property: "rivalLunge"
        to: -root.place
        duration: 1300
    }

    Timer {
        id: cue
        onTriggered: root.step()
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
            enabled: !root.vanish
            NumberAnimation {
                duration: 250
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
        x: root.winner === 1 ? Math.round(root.place * root.density) / root.density : 0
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

    // Fire, water, leaves or whatever its type throws: a few big pixels in a row.
    Item {
        id: volley
        property real t: 0
        readonly property var colors: ({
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
        readonly property string type: PetState.battleData[root.sheets[root.attacker]?.id]?.type ?? ""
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
            model: volley.colors[volley.type] ?? ["#ffffff", "#f1ead0", "#d8c99a", "#a8a878"]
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
            visible: root.active && !root.ending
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

    Emote {
        readonly property var body: PetState.bodyOf(root.sheets[root.winner])
        scale: root.vanish ? 0 : 1 // gone at once, together with the rival
        x: root.winner === 0 ? 0 : root.place + root.rivalLunge
        y: body.t * (root.winner === 0 ? root.leader : rival).px + 6
        px: Math.max(2, root.px * 0.75)
        name: root.active && root.loser >= 0 && root.glow === 0 && !stroll.running ? "sparkle" : ""
    }
}
