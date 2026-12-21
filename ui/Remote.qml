pragma Singleton

import Quickshell
import Quickshell.Io

// `qs ipc call pet …`: used by the t3-pet command and by keybinds.
Singleton {
    IpcHandler {
        target: "pet"

        function toggle(): void {
            PetState.set({
                pinned: !PetState.prefs.pinned
            });
        }
        function next(): void {
            const row = PetState.shelf.needs[0] || PetState.shelf.unread[0];
            PetState.open(row ? row.threadId : "");
        }
        function quiet(): void {
            PetState.set({
                quiet: !PetState.prefs.quiet
            });
        }
    }
}
