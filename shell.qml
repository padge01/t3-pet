import QtQuick
import Quickshell
import "ui"

ShellRoot {
    Variants {
        model: Quickshell.screens

        delegate: Scope {
            id: perScreen
            required property ShellScreen modelData
            readonly property bool wanted: Quickshell.screens.some(s => s.name === PetState.prefs.monitor)

            Loader {
                active: PetState.ready && (perScreen.wanted ? perScreen.modelData.name === PetState.prefs.monitor : perScreen.modelData === Quickshell.screens[0])
                sourceComponent: PetWindow {
                    screen: perScreen.modelData
                }
            }
            Loader {
                active: PetState.carrying && perScreen.modelData.name !== PetState.carriedFrom
                sourceComponent: CarryWindow {
                    screen: perScreen.modelData
                }
            }
        }
    }
}
