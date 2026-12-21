import QtQuick

// A pixel thought bubble or effect. The origin is the bottom centre: the tip of the bubble's tail.
Item {
    id: root

    property string name: ""
    property real px: 3
    property string shown: ""
    property int frame: 0

    readonly property var info: shown ? PetState.emotes[shown] : null

    onNameChanged: {
        if (name) {
            // Keep the picture steady when the same bubble carries on into the next step.
            if (name !== shown) {
                frame = 0;
                if (info?.bubble || !shown)
                    pop.restart();
            }
            shown = name;
        }
    }

    opacity: name ? 1 : 0
    visible: opacity > 0
    Behavior on opacity {
        NumberAnimation {
            duration: 120
        }
    }
    onVisibleChanged: if (!visible)
        shown = ""

    Timer {
        running: root.visible && (root.info?.frames ?? 1) > 1
        repeat: true
        interval: root.shown === "sleep" ? 700 : root.shown === "sparkle" ? 160 : 420
        onTriggered: root.frame = (root.frame + 1) % root.info.frames
    }

    Item {
        id: art
        width: root.info ? root.info.fw * root.px : 0
        height: root.info ? root.info.fh * root.px : 0
        x: -Math.floor(root.info ? root.info.fw / 2 : 0) * root.px
        y: -height
        clip: true
        transformOrigin: Item.Bottom

        Image {
            x: -root.frame * art.width
            width: art.width * (root.info?.frames ?? 1)
            height: art.height
            source: root.shown ? PetState.appUrl + "/emotes/" + root.shown + ".png" : ""
            smooth: false
        }

        NumberAnimation on scale {
            id: pop
            running: false
            from: 0.6
            to: 1
            duration: 160
            easing.type: Easing.OutBack
        }
    }
}
