import QtQuick
import Quickshell

// Follows the companion while it is being carried across a screen.
// Hyprland ends an ordinary mouse drag at the edge of the monitor it began on; real drag-and-drop carries on.
DropArea {
    id: root

    required property ShellScreen screen
    property point entry

    anchors.fill: parent
    enabled: PetState.carrying
    keys: ["application/x-t3-pet"]
    // Hyprland gives the middle of the screen as the place of entry, so ignore that and wait for a real movement.
    onEntered: drag => {
        entry = Qt.point(drag.x, drag.y);
        PetState.carryOnto(root.screen);
        drag.accept(Qt.MoveAction);
    }
    onPositionChanged: drag => {
        if (drag.x !== entry.x || drag.y !== entry.y)
            PetState.carryTo(root.screen, drag.x, drag.y);
    }
    onDropped: drop => drop.accept(Qt.MoveAction)
}
