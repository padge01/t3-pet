import QtQuick
import "choreo.mjs" as Choreo

// Draws a companion in either style and plays its animations. The item's origin is the ground point
// between the feet, so changing animation never shifts the character.
Item {
    id: root

    // Without a size, effects see nothing to copy.
    width: 1
    height: 1

    property var sheet: null
    property string folder: ""
    property real px: 4 // size of one sprite pixel
    property bool running: true
    property bool soften: false // for sizes that are not whole screen pixels
    property bool battle: PetState.inBattle(sheet)

    property string anim: "Idle"
    property int dir: 0
    property int frame: 0
    property int loopsLeft: 0

    signal finished

    // loops: 0 shows the resting frame, -1 repeats until told otherwise.
    function play(name: string, direction: int, loops: int): void {
        dir = direction;
        if (direction === Choreo.RIGHT || direction === Choreo.DOWN_RIGHT)
            mirrored = true;
        else if (direction === Choreo.LEFT || direction === Choreo.DOWN_LEFT)
            mirrored = false;
        if (name === anim && loops === -1 && loopsLeft === -1)
            return;
        anim = name;
        loopsLeft = loops;
        frame = 0;
        phase = 0;
        if (loops === 0)
            ticker.stop();
        else
            ticker.restart();
    }

    /** Back to a standing frame, not mid-hop. Lying down and dozing stay as they are. */
    function rest(): void {
        if (["Idle", "Nod", "Hop", "Shoot", "Rotate", "Meow", "Itch", "Lick", "Wash"].includes(anim))
            frame = 0;
    }

    function loopDone(): bool {
        if (loopsLeft > 0)
            loopsLeft--;
        if (loopsLeft === 0) {
            finished();
            return true;
        }
        return false;
    }

    // A plain timer, not a Qt animation: those redraw at the monitor's full rate even when nothing changed.
    Timer {
        id: ticker
        interval: root.battle ? (root.anim === "Sleep" ? 200 : 33) : root.clip_ ? Math.max(33, root.clip_.dur[root.frame] || 100) : 100
        running: false
        onTriggered: {
            if (!root.sheet || !root.running || root.loopsLeft === 0)
                return;
            if (root.battle) {
                const next = root.phase + interval / Choreo.battleTime(root.anim);
                if (next < 1) {
                    root.phase = next;
                } else {
                    root.phase = 1;
                    if (root.loopDone())
                        return;
                    root.phase = next % 1;
                }
            } else {
                if (!root.clip_)
                    return;
                if (root.frame + 1 < root.clip_.dur.length) {
                    root.frame++;
                } else {
                    if (root.loopDone())
                        return;
                    root.frame = 0;
                }
            }
            restart();
        }
    }

    // --- Dungeon and cats: a drawn animation for each move ---

    readonly property var clip_: sheet && sheet.anims && !battle ? sheet.anims[Choreo.resolveAnim(sheet.anims, anim)] : null
    readonly property int row: clip_ ? Math.min(dir, clip_.rows - 1) : 0
    // Art drawn only from the side is turned over to look the other way.
    readonly property int side: sheet?.faces === "right" && !mirrored ? -1 : 1
    /** The top of the head from the ground point, for art that says where it is. */
    readonly property var head: {
        const at = clip_?.heads?.[frame] ?? clip_?.head;
        return at ? Qt.point(at[0] * side * px, at[1] * px) : null;
    }

    function pathOf(file: string): string {
        return PetState.fileUrl(/^(\/|[A-Za-z]:)/.test(file) ? file : (sheet.folder || folder) + "/" + sheet.id + "/" + file);
    }

    Item {
        visible: root.clip_ !== null
        clip: true
        transform: Scale {
            origin.x: root.clip_ ? (root.clip_.feet[root.row] ?? root.clip_.feet[0])[0] * root.px : 0
            xScale: root.side
        }
        x: root.clip_ ? -(root.clip_.feet[root.row] ?? root.clip_.feet[0])[0] * root.px : 0
        y: root.clip_ ? -(root.clip_.feet[root.row] ?? root.clip_.feet[0])[1] * root.px : 0
        width: root.clip_ ? root.clip_.fw * root.px : 0
        height: root.clip_ ? root.clip_.fh * root.px : 0

        Image {
            x: root.clip_ ? -Math.min(root.frame, root.clip_.dur.length - 1) * root.clip_.fw * root.px : 0
            y: root.clip_ ? -root.row * root.clip_.fh * root.px : 0
            width: root.clip_ ? root.clip_.w * root.px : 0
            height: root.clip_ ? root.clip_.h * root.px : 0
            source: root.clip_ ? root.pathOf(root.clip_.file) : ""
            smooth: root.sheet?.smooth === true
            mipmap: smooth
        }
    }

    // --- Battle: one drawn loop, acted out with the whole body ---

    property real phase: 0
    property bool mirrored: false
    readonly property var art: battle && sheet ? sheet.battle : null
    readonly property var pose: Choreo.battlePose(anim, phase)
    readonly property real tall: art ? -art.body.t : 1
    readonly property real wide: art ? art.body.r - art.body.l : 1
    // The art faces left. Turning swings round instead of snapping.
    property real facing: mirrored ? -1 : 1
    Behavior on facing {
        enabled: root.battle
        NumberAnimation {
            duration: 120
        }
    }

    Loader {
        active: root.art !== null
        // Moves land on whole art pixels, as the original would.
        x: Math.round(-root.pose.shift - root.pose.down * root.tall / 2) * root.px * (root.mirrored ? -1 : 1)
        y: -Math.round(root.pose.lift + root.pose.down * root.wide / 2) * root.px
        transform: [
            Scale {
                id: shape
                yScale: Math.round(root.pose.squash * root.tall) / root.tall
                xScale: root.facing * Math.cos(root.pose.turn * Math.PI) * (2 - shape.yScale)
            },
            Rotation {
                angle: Math.round(-root.pose.lean + root.pose.down * 90) * (root.mirrored ? -1 : 1)
            }
        ]
        sourceComponent: AnimatedImage {
            x: -root.art.feet[0] * root.px
            y: -root.art.feet[1] * root.px
            width: root.art.w * root.px
            height: root.art.h * root.px
            source: root.pathOf(root.art.file)
            smooth: root.soften || root.art.smooth === true
            paused: !root.running || root.anim === "Laying"
            speed: root.anim === "Sleep" || root.anim === "Slump" ? 0.35 : root.anim === "Walk" ? 1.4 : PetState.mood === "working" ? 1 : 0.7
        }
    }
}
