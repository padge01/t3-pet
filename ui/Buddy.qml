import QtQuick
import "choreo.mjs" as Choreo

// A helper's companion. It keeps its place beside the leader and walks to catch up.
Item {
    id: root

    property var sheet: null
    property string activity: "command"
    property real px: 3
    property real density: 1
    property real leaderX: 0
    property real slot: 0

    property var queue: []
    property var step: null
    readonly property real goal: leaderX + slot

    signal clicked
    signal menuRequested(real x, real y)

    function next(): void {
        if (!sheet || walk.running)
            return;
        if (!queue.length)
            queue = Choreo.helperPlan({
                kind: sheet.kind ?? "",
                mood: PetState.shownMood,
                activity: activity,
                rand: Math.random
            });
        step = queue[0];
        queue = queue.slice(1);
        sprite.play(step.anim, step.dir, step.loops);
    }

    onGoalChanged: if (!walk.running && Math.abs(goal - x) > 9 * px) {
        hold.stop();
        queue = [];
        walk.start();
    }
    Component.onCompleted: {
        x = goal;
        opacity = 1;
        next();
    }

    opacity: 0
    Behavior on opacity {
        NumberAnimation {
            duration: 250
        }
    }

    Timer {
        id: walk
        interval: 33
        repeat: true
        onTriggered: {
            const stride = 25 * root.px * interval / 1000;
            const left = root.goal - root.x;
            if (Math.abs(left) <= stride) {
                root.x = Math.round(root.goal * root.density) / root.density;
                stop();
                root.next();
                return;
            }
            sprite.play("Walk", left < 0 ? Choreo.LEFT : Choreo.RIGHT, -1);
            root.x += Math.sign(left) * stride;
        }
    }
    Timer {
        id: hold
        onTriggered: root.next()
    }

    Figure {
        id: sprite
        sheet: root.sheet
        folder: PetState.spriteDir
        px: root.px
        onFinished: {
            rest();
            hold.interval = Math.max(1, root.step?.hold ?? 1);
            hold.restart();
        }
    }

    MouseArea {
        readonly property var body: PetState.bodyOf(root.sheet)
        visible: root.sheet !== null
        x: body.l * root.px
        y: body.t * root.px
        width: (body.r - body.l) * root.px
        height: (body.b - body.t) * root.px
        cursorShape: Qt.PointingHandCursor
        acceptedButtons: Qt.LeftButton | Qt.RightButton
        onClicked: mouse => {
            if (mouse.button === Qt.RightButton) {
                const at = mapToItem(null, mouse.x, mouse.y);
                root.menuRequested(at.x, at.y);
            } else {
                root.clicked();
            }
        }
    }
}
