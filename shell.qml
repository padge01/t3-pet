import QtQuick
import Quickshell
import Quickshell.Io
import "ui"

ShellRoot {
    IpcHandler {
        target: "pet"

        function toggle(): void {
            PetState.set({ pinned: !PetState.prefs.pinned });
        }
        function next(): void {
            const row = PetState.shelf.needs[0] || PetState.shelf.unread[0];
            PetState.open(row ? row.threadId : "");
        }
        function quiet(): void {
            PetState.set({ quiet: !PetState.prefs.quiet });
        }
    }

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
