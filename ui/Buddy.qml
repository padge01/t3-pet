import QtQuick
import "choreo.mjs" as Choreo

// A helper's companion. It keeps its place beside the leader and walks to catch up. Click it to open its thread.
Item {
    id: root

    property var sheet: null
    property string helperId: ""
    property string activity: "command"
    property real px: 3
    property real density: 1
    property real leaderX: 0
    property real slot: 0
    property int heading: 0 // the leader is off across the screen, and takes it along
    onHeadingChanged: {
        if (walk.running)
            return;
        hold.stop();
        queue = [];
        if (heading)
            sprite.play("Walk", heading < 0 ? Choreo.LEFT : Choreo.RIGHT, -1);
        else
            next();
    }
    property real leftEdge: -1000
    property real rightEdge: 1000

    property var queue: []
    property var step: null
    readonly property real goal: leaderX + slot
    readonly property var body: PetState.bodyOf(sheet)
    readonly property bool pointed: PetState.pointedHelper === helperId

    signal clicked
    signal menuRequested(real x, real y)

    function next(): void {
        if (!sheet || walk.running || heading)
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

    z: pointed ? 1 : 0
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

    // Marks it as a subagent, with the paw from the menu: green while it works, amber when it asks something.
    // Point at it and the badge says what it is working on. It sits at the outer foot and grows away from
    // the leader, because the leader's counts are up at its head.
    Rectangle {
        id: badge
        readonly property bool leftward: root.slot < 0
        readonly property real start: leftward ? root.body.l * root.px + 14 - width : root.body.r * root.px - 14
        visible: root.sheet !== null
        x: Math.max(root.leftEdge - root.x, Math.min(root.rightEdge - root.x - width, start))
        y: 8 - height
        width: root.pointed ? 31 + title.width : 20
        height: root.pointed ? 24 : 20
        radius: height / 2
        color: root.activity === "asking" ? Theme.needs : Theme.working
        border.width: 2
        border.color: Qt.rgba(0, 0, 0, 0.75)
        Icon {
            x: root.pointed ? 8 : 4
            anchors.verticalCenter: parent.verticalCenter
            name: "paw"
            size: 12
            color: Theme.on(badge.color)
        }
        Label {
            id: title
            visible: root.pointed
            x: 23
            width: Math.min(implicitWidth, 240)
            height: parent.height
            text: PetState.helpersById[root.helperId]?.title || "Subagent"
            color: Theme.on(badge.color)
            size: 12
            font.weight: Font.DemiBold
        }
    }

    MouseArea {
        visible: root.sheet !== null
        x: root.body.l * root.px - 6
        y: root.body.t * root.px
        width: (root.body.r - root.body.l) * root.px + 12
        height: (root.body.b - root.body.t) * root.px + 8
        hoverEnabled: true
        onContainsMouseChanged: PetState.pointedHelper = containsMouse ? root.helperId : root.pointed ? "" : PetState.pointedHelper
        Component.onDestruction: if (root.pointed)
            PetState.pointedHelper = ""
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
