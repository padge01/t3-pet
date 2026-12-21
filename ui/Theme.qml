pragma Singleton

import QtQuick
import Quickshell
import Quickshell.Io

// Neutral dark glass by default. On Omarchy it takes the current theme's colours and follows theme switches.
Singleton {
    id: root

    property var palette: ({})

    readonly property color bg: pick("background", "#17181c")
    readonly property color fg: pick("foreground", "#f4f4f5")
    readonly property bool light: bg.hslLightness > 0.5

    readonly property color surface: bg
    readonly property color line: Qt.alpha(fg, light ? 0.16 : 0.10)
    readonly property color hover: Qt.alpha(fg, 0.07)
    readonly property color press: Qt.alpha(fg, 0.12)
    readonly property color text: fg
    readonly property color textDim: Qt.tint(bg, Qt.alpha(fg, 0.78))
    readonly property color textFaint: Qt.tint(bg, Qt.alpha(fg, 0.60))

    readonly property color needs: pick("yellow", "#fbbf24")
    readonly property color failed: pick("red", "#f87171")
    readonly property color unread: pick("blue", "#60a5fa")
    readonly property color working: pick("green", "#4ade80")

    readonly property string font: Qt.fontFamilies().includes("Inter") ? "Inter" : Qt.application.font.family

    function pick(name: string, fallback: string): color {
        const value = palette[name];
        return value ? value : fallback;
    }

    // Black or white, whichever reads better on the colour.
    function on(c: color): color {
        return 0.299 * c.r + 0.587 * c.g + 0.114 * c.b > 0.58 ? "#16171b" : "#ffffff";
    }

    function sectionColor(name: string): color {
        switch (name) {
        case "needs":
            return needs;
        case "unread":
            return unread;
        case "working":
            return working;
        default:
            return textFaint;
        }
    }

    function parse(text: string): void {
        const next = {};
        for (const line of text.split("\n")) {
            const m = /^\s*([a-z_]+)\s*=\s*"(#[0-9a-fA-F]{6})"/.exec(line);
            if (m)
                next[m[1]] = m[2];
        }
        if (next.background && next.foreground)
            palette = next;
    }

    // Omarchy 4 keeps the current theme in its state folder, Omarchy 3 in its config folder.
    Instantiator {
        model: [Quickshell.env("HOME") + "/.local/state/omarchy/current/theme/colors.toml", Quickshell.env("HOME") + "/.config/omarchy/current/theme/colors.toml"]
        delegate: FileView {
            required property string modelData
            path: modelData
            printErrors: false
            watchChanges: true
            onFileChanged: reload()
            onLoaded: root.parse(text())
        }
    }
}
