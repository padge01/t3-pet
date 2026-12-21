import QtQuick
import Quickshell
import Quickshell.Wayland

// Shown on the other monitors while the companion is being carried, so it can walk straight over.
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
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: WlrKeyboardFocus.None
    exclusionMode: ExclusionMode.Ignore

    CarryArea {
        screen: win.screen
    }
    Figure {
        x: Math.round((PetState.carried.x - win.screen.x) * win.devicePixelRatio) / win.devicePixelRatio
        y: Math.round((PetState.carried.y - win.screen.y) * win.devicePixelRatio) / win.devicePixelRatio
        sheet: PetState.sprite
        folder: PetState.spriteDir
        px: PetState.pixel(sheet, win.devicePixelRatio, 0)
        Component.onCompleted: play("Float", 0, -1)
    }
}
