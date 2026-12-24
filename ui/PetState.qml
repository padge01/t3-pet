pragma Singleton

import QtQuick
import Quickshell
import Quickshell.Io
import "choreo.mjs" as Choreo

// Everything the interface knows: preferences, T3's threads, and the companions on this computer.
Singleton {
    id: root

    readonly property string home: Quickshell.env("HOME")
    readonly property string appDir: Quickshell.shellDir
    readonly property string appUrl: fileUrl(appDir)
    readonly property string cli: appDir + "/backend/cli.mjs"
    readonly property string node: Quickshell.env("T3_PET_NODE") || "node"
    // The Mac and Windows app says where its folders are.
    readonly property string spriteDir: (Quickshell.env("T3_PET_DATA") || (Quickshell.env("XDG_DATA_HOME") || home + "/.local/share") + "/t3-pet") + "/sprites"
    readonly property string prefsPath: (Quickshell.env("T3_PET_STATE") || (Quickshell.env("XDG_STATE_HOME") || home + "/.local/state") + "/t3-pet") + "/prefs.json"
    // Otherwise it runs in the app for macOS and Windows, which can say where the pointer is.
    readonly property bool inQuickshell: typeof Quickshell.pointer !== "function"

    function fileUrl(path: string): string {
        const url = encodeURI(path.replace(/\\/g, "/")).replace(/#/g, "%23").replace(/\?/g, "%3F");
        return (url.startsWith("/") ? "file://" : "file:///") + url;
    }

    // --- Preferences ---

    readonly property var defaults: ({
            companion: "cat-1",
            style: "dungeon",
            monitor: "",
            footX: -1,
            footY: -1,
            size: 4,
            helpers: 3, // how many subagents get a companion of their own, or "all"
            wander: true,
            duel: false, // Pokémon battle while threads are working
            fighter: "", // the one that won the last battle, when it is not the companion you chose
            announce: true,
            pinned: false,
            overFullscreen: true,
            quiet: false,
            autoUpdate: true,
            hidden: [] // computers whose threads are switched off, "here" for this one
        })
    property var prefs: defaults
    property bool ready: false

    function set(changes: var): void {
        prefs = Object.assign({}, prefs, changes);
        Quickshell.execDetached([node, "--no-warnings", cli, "save-prefs", JSON.stringify(changes)]);
    }

    FileView {
        path: root.prefsPath
        printErrors: false
        onLoaded: {
            try {
                root.prefs = Object.assign({}, root.defaults, JSON.parse(text()));
            } catch (e) {
                console.warn("t3-pet: preferences could not be read, using defaults");
            }
            root.ready = true;
        }
        onLoadFailed: root.ready = true
    }

    // --- Threads ---

    readonly property var sections: ["needs", "unread", "working", "recent"]
    property var shelf: ({
            needs: [],
            unread: [],
            working: [],
            recent: [],
            settled: [],
            snoozed: []
        })
    property var counts: ({
            needs: 0,
            unread: 0,
            working: 0,
            recent: 0,
            settled: 0,
            snoozed: 0,
            helpers: 0
        })
    property string mood: "idle"
    property string need: ""
    property var activities: []
    property string problem: ""
    property var rowsById: ({})
    property var helpersById: ({})
    property string pointedHelper: "" // on the desktop or in the list, so each can show which one the other is
    property double now: Date.now()
    property double lastBusyAt: Date.now()
    property var seenRuns: null
    property var computers: [] // others whose threads show here: { id, label, state }
    property var linked: [] // others T3 Code here is linked to, but not added yet: { id, label, state }
    property var heardFrom: ({})
    readonly property var hidden: prefs.hidden
    readonly property bool hereHidden: hidden.includes("here")
    /** All of them, or none while this is the only one. */
    readonly property var machines: computers.length || hereHidden ? [{ id: "here", label: "This computer", state: "online" }, ...computers] : []
    readonly property int machinesOn: machines.filter(machine => !hidden.includes(machine.id)).length

    signal announce(var row)
    signal finished // a thread ended while you were not looking at it
    signal completed // a thread did what it was asked, seen or not

    readonly property bool asleep: prefs.quiet || (mood === "idle" && now - lastBusyAt > 5 * 60 * 1000)
    readonly property string shownMood: asleep ? "sleep" : mood

    function receive(state: var): void {
        // Kept while they are the same: a new list means new rows, and a click in the middle of that is lost.
        if (JSON.stringify(state.computers ?? []) !== JSON.stringify(computers))
            computers = state.computers ?? [];
        if (JSON.stringify(state.linked ?? []) !== JSON.stringify(linked))
            linked = state.linked ?? [];
        update = state.update ?? null;
        if (!state.ok) {
            problem = state.reason || "T3 Code's data could not be read.";
            return;
        }
        problem = "";
        const byId = {};
        const helpers = {};
        for (const name in state.shelf) {
            for (const row of state.shelf[name]) {
                byId[row.threadId] = row;
                for (const helper of row.helpers)
                    helpers[helper.id] = helper;
            }
        }
        const wasWorking = shelf.working.map(row => row.threadId);
        rowsById = byId;
        helpersById = helpers;
        shelf = state.shelf;
        counts = state.counts;
        need = state.need;
        activities = state.activities;
        mood = state.mood;
        now = Date.now();
        if (mood !== "idle")
            lastBusyAt = now;

        // Speak up only about things that changed while running, never about what was there at start.
        // The same goes for a computer that has only just connected or was only just switched on.
        const heard = {};
        for (const computer of [{ id: "here", state: "online" }, ...computers])
            heard[computer.id] = !state.hidden?.includes(computer.id) && (heardFrom[computer.id] || computer.state === "online");
        const keys = {};
        const fresh = [];
        for (const row of [...state.shelf.needs, ...state.shelf.unread]) {
            const key = row.runId + ":" + row.section + ":" + row.need;
            keys[key] = true;
            if (seenRuns && !seenRuns[key] && heardFrom[row.computer || "here"])
                fresh.push(row);
        }
        heardFrom = heard;
        seenRuns = keys;
        if (wasWorking.some(id => byId[id]?.completed && !byId[id].busy))
            completed();
        if (fresh.some(row => row.section === "unread"))
            finished();
        if (fresh.length && !prefs.quiet)
            announce(fresh[0]);
    }

    Process {
        id: watcher
        running: true
        command: [root.node, "--no-warnings", root.cli, "watch"]
        stdout: SplitParser {
            onRead: line => {
                try {
                    root.receive(JSON.parse(line));
                } catch (e) {
                    console.warn("t3-pet: unreadable state:", e);
                }
            }
        }
        onExited: revive.start()
    }
    Timer {
        id: revive
        interval: 3000
        onTriggered: watcher.running = true
    }
    Timer {
        interval: 15000
        running: true
        repeat: true
        onTriggered: root.now = Date.now()
    }

    // --- Actions ---

    property var pending: ({})
    property string notice: ""

    Component {
        id: runner
        Process {
            property var done
            stdout: StdioCollector {}
            stderr: StdioCollector {}
            onExited: code => {
                done(code, stdout.text, stderr.text);
                destroy();
            }
        }
    }

    function backend(args: var, done: var): void {
        runner.createObject(root, {
            command: [node, "--no-warnings", cli, ...args],
            done: done || (() => {}),
            running: true
        });
    }

    function say(text: string): void {
        notice = text;
        noticeTimer.restart();
    }
    Timer {
        id: noticeTimer
        interval: 7000
        onTriggered: root.notice = ""
    }

    function open(threadId: string): void {
        backend(["open", threadId], (code, out, err) => {
            if (code !== 0)
                say(err.trim() || "T3 Code could not be opened.");
        });
    }

    function openUrl(url: string): void {
        backend(["open-url", url]);
    }

    function copyLink(threadId: string): void {
        backend(["link", threadId], (code, out) => {
            Quickshell.clipboardText = out;
            say("Link copied.");
        });
    }

    readonly property var progress: ({
            "settle": "Settling…",
            "unsettle": "Moving back…",
            "snooze": "Snoozing…",
            "unsnooze": "Waking…",
            "pin": "Pinning…",
            "unpin": "Unpinning…",
            "mark-read": "Marking as read…",
            "mark-unread": "Marking as unread…"
        })

    function change(action: string, threadIds: var, argument: string): void {
        if (!threadIds.length)
            return;
        const mark = value => {
            const next = Object.assign({}, pending);
            for (const id of threadIds) {
                if (value)
                    next[id] = value;
                else
                    delete next[id];
            }
            pending = next;
        };
        mark(progress[action]);
        backend(["act", action, threadIds.join("\n"), argument || ""], (code, out) => {
            mark("");
            let result = null;
            try {
                result = JSON.parse(out);
            } catch (e) {}
            if (!result?.ok)
                say(result?.message || "T3 Code could not be changed.");
        });
    }

    /** Opens the thread that most deserves a look. */
    function openFirst(section: string): void {
        const row = shelf[section]?.[0];
        if (row)
            open(row.threadId);
    }

    // --- Other computers ---

    property bool pairing: false

    /** `id` is the computer a code is for. Without a link or code, T3 Code fetches one from that computer. */
    function addComputer(link: string, id: string, done: var): void {
        if (pairing)
            return;
        pairing = true;
        backend(["computer-add", link, id], (code, out) => {
            pairing = false;
            let result = null;
            try {
                result = JSON.parse(out);
            } catch (e) {}
            done(result?.ok ? "" : result?.message || "That computer could not be added.");
        });
    }

    function showComputer(id: string, on: bool): void {
        const others = hidden.filter(other => other !== id);
        set({ hidden: on ? others : [...others, id] });
    }

    function removeComputer(id: string): void {
        if (hidden.includes(id))
            showComputer(id, true);
        backend(["computer-remove", id]);
    }

    // --- New versions ---

    property string version: ""
    property var update: null // { version, auto }, or null for a copy that cannot update itself
    property bool updating: false
    property bool inUse: false // you are pointing at it, or have something of it open

    FileView {
        path: root.appDir + "/VERSION"
        onLoaded: root.version = text().trim()
    }

    // The pet is gone for a second or two while it changes over, so it waits until you have left it alone for a minute.
    Timer {
        interval: 60000
        running: !!root.update?.auto && root.prefs.autoUpdate && !root.inUse && !root.carrying && !root.fetching && !root.preparing && !root.pairing && !root.updating
        onTriggered: root.installUpdate(false)
    }

    function installUpdate(asked: bool): void {
        if (updating)
            return;
        updating = true;
        stuck.restart();
        if (asked)
            say("Updating…");
        backend(["update"], (code, out, err) => {
            let result = null;
            try {
                result = JSON.parse(out);
            } catch (e) {}
            if (result?.ok)
                return Quickshell.execDetached(result.run);
            updating = false;
            if (asked)
                say(result?.message || "The update could not be installed.");
            else
                console.warn("t3-pet: update:", result?.message || err);
        });
    }
    // Still here after this long means the installer gave up before it closed the pet.
    Timer {
        id: stuck
        interval: 15 * 60 * 1000
        onTriggered: root.updating = false
    }

    // --- Roaming: a cow goes wherever it likes on the screen, and leaves something behind ---

    property bool astray: false
    property real roamX: 0
    property real roamY: 0
    readonly property bool roams: astray && sprite?.kind === "cow" && prefs.wander
    property alias pats: patList
    readonly property int patLimit: 60
    ListModel {
        id: patList
    }
    onSpriteChanged: if (sprite && sprite.kind !== "cow") {
        astray = false;
        patList.clear();
    }

    function dropPat(x: real, y: real, size: real): void {
        if (patList.count >= patLimit)
            patList.remove(0);
        patList.append({ patX: x, patY: y, patPx: size * (0.85 + 0.3 * Math.random()), flip: Math.random() < 0.5 });
    }

    // --- Being carried ---

    property bool carrying: false
    property bool justLanded: false // so the list does not pop open under the pointer that let go
    property string carriedFrom: ""
    property var carriedOver: null // the screen under the pointer
    property point carried // where the feet are, in the coordinates of the whole desktop
    property point grip // from the pointer to the feet

    function pickUp(screen: var, feet: point, pointer: point): void {
        carriedFrom = screen.name;
        carriedOver = screen;
        grip = Qt.point(feet.x - pointer.x, feet.y - pointer.y);
        carried = Qt.point(screen.x + feet.x, screen.y + feet.y);
        carrying = true;
    }

    function carryTo(screen: var, x: real, y: real): void {
        carriedOver = screen;
        carried = Qt.point(screen.x + x + grip.x, screen.y + y + grip.y);
    }

    // macOS and Windows keep sending the pointer to the window a drag began on, wherever it goes.
    function carryToPointer(): void {
        const at = Quickshell.pointer();
        const screen = Quickshell.screens.find(s => at.x >= s.x && at.x < s.x + s.width && at.y >= s.y && at.y < s.y + s.height);
        if (screen)
            carryTo(screen, at.x - screen.x, at.y - screen.y);
    }

    // Onto another screen, at the edge nearest to where the pointer last was.
    function carryOnto(screen: var): void {
        const x = carried.x - grip.x - screen.x;
        const y = carried.y - grip.y - screen.y;
        carryTo(screen, Math.max(0, Math.min(screen.width - 1, x)), Math.max(0, Math.min(screen.height - 1, y)));
    }

    function putDown(): void {
        if (!carrying)
            return;
        const moved = carriedOver.name !== carriedFrom;
        astray = false;
        justLanded = true;
        landing.restart();
        set({
            monitor: carriedOver.name,
            footX: Math.round(carried.x - carriedOver.x),
            footY: Math.round(carried.y - carriedOver.y)
        });
        // On another screen, stay in the air until the companion's own window has opened there.
        if (moved)
            arriving.restart();
        else
            carrying = false;
    }
    Timer {
        id: arriving
        interval: 200
        onTriggered: root.carrying = false
    }
    Timer {
        id: landing
        interval: 1200
        onTriggered: root.justLanded = false
    }

    // --- Companions ---

    property var cats: [] // come with the pet
    property var sprites: [] // downloaded Pokémon
    property var extras: [] // GIFs on this computer
    property bool catsRead: false
    property bool spritesRead: false
    property bool extrasRead: false
    readonly property var everyone: [...sprites, ...cats, ...extras]
    property var dex: [] // every Pokémon there is: number, name and whether it is a starter
    property var emotes: ({})
    property string fetching: ""

    // Until every list has been read, wait for the chosen one rather than flash another companion.
    readonly property var sprite: (prefs.duel && prefs.fighter ? everyone.find(s => s.id === prefs.fighter) : null) || everyone.find(s => s.id === prefs.companion) || (catsRead && spritesRead && extrasRead ? everyone[0] : null) || null
    readonly property var allHelpers: [...shelf.needs, ...shelf.working].reduce((all, row) => all.concat(row.helpers), [])
    readonly property var onlyCats: cats.filter(c => c.kind === "cat")
    // A cow brings calves. With only a few Pokémon downloaded there may be none left for the helpers, so the cats join in.
    readonly property var helperArt: sprite?.kind === "cow" ? [sprite] : sprite?.kind === "cat" ? onlyCats : sprites.length < 4 ? [...sprites, ...onlyCats] : sprites
    readonly property var cast: Choreo.castHelpers(allHelpers, helperArt.map(s => s.id), sprite?.kind === "cow" ? "" : sprite?.id ?? "", prefs.helpers === "all" ? Infinity : prefs.helpers)

    // Battles, against the other Pokémon on this computer. Whoever won the last one stands in for your companion while they are on.
    property var battles: ({ pokemon: {} }) // which type beats which, and the types, stats, moves and evolutions of every Pokémon
    property string challenger: ""
    property var met: []
    readonly property bool isPokemon: !!battles.pokemon[sprite?.id]
    readonly property bool canBattle: isPokemon && sprites.length > 1
    readonly property var rival: challenger === sprite?.id ? null : spriteById(challenger)

    function newChallenger(): void {
        const others = sprites.filter(s => s.id !== sprite?.id && battles.pokemon[s.id]);
        // Preferably one you have not just seen, and that does not look like a subagent.
        const fresh = others.filter(s => !met.includes(s.id) && !cast.some(c => c.sprite === s.id));
        const from = fresh.length ? fresh : others;
        challenger = from[Math.floor(Math.random() * from.length)]?.id ?? "";
        met = [...met, challenger].slice(-Math.min(40, Math.floor(others.length / 2)));
    }

    /** What it would become, or "" when it is fully grown. Eevee and the like could become several things. */
    function evolutionOf(id: string): string {
        const next = battles.pokemon[id]?.next ?? [];
        return next[Math.floor(Math.random() * next.length)] ?? "";
    }

    function standIn(id: string): void {
        if (prefs.duel)
            set({ fighter: id === prefs.companion ? "" : id });
    }

    /** Fetches what they may evolve into, so it is here by the time one of them wins. Without a connection it just stays as it is. */
    property bool preparing: false
    property var asked: ({})
    function prepare(ids: var): void {
        const missing = ids.filter(id => id && !asked[id] && !spriteById(id));
        if (preparing || fetching || !missing.length)
            return;
        asked = Object.assign({}, asked, ...missing.map(id => ({ [id]: true })));
        preparing = true;
        backend(["add", ...missing], () => {
            preparing = false;
            spriteIndex.reload();
        });
    }

    function spriteById(id: string): var {
        return [...sprites, ...cats].find(s => s.id === id) || null;
    }

    /** Whether a companion shows in Battle style: by choice, or because it has nothing else. */
    function inBattle(sheet: var): bool {
        return !!sheet?.battle && (prefs.style === "battle" || !sheet.anims);
    }

    function bodyOf(sheet: var): var {
        return (inBattle(sheet) ? sheet.battle.body : sheet?.body) ?? {
            l: -13,
            t: -26,
            r: 13,
            b: 2
        };
    }

    /** Whole screen pixels per art pixel keep the art crisp on scaled displays. Battle art is drawn larger, so it is scaled less, giants most of all. */
    function pixel(sheet: var, density: real): real {
        if (sheet?.smooth)
            return prefs.size * (sheet.zoom ?? 1);
        const battle = inBattle(sheet);
        const scale = battle ? 0.72 * Math.min(1, 60 / -sheet.battle.body.t) : sheet?.zoom ?? 1;
        return Math.max(battle ? 1 : 2, Math.round(prefs.size * scale * density)) / density;
    }

    /** Helpers are clearly the small ones, at every size. */
    function helperPixel(sheet: var, density: real): real {
        if (sheet?.smooth)
            return pixel(sheet, density) * 0.55;
        const full = Math.round(pixel(sheet, density) * density);
        return Math.max(1, Math.min(full - 1, Math.round(full * 0.6))) / density;
    }

    /** Downloads Pokémon by number, or every starter, then switches to `pick`. */
    function fetch(ids: var, pick: string): void {
        if (fetching)
            return;
        notice = "";
        fetching = pick || "starters";
        backend(["add", ...ids], (code, out, err) => {
            spriteIndex.reload();
            if (code !== 0)
                say(/needs Git/.test(err) ? err.trim() : "That could not be downloaded. Check your connection.");
            else if (pick)
                set({
                    companion: pick,
                    fighter: ""
                });
            fetching = "";
        });
    }

    FileView {
        path: root.appDir + "/pets/index.json"
        onLoaded: {
            root.cats = JSON.parse(text()).map(cat => Object.assign(cat, {
                    folder: root.appDir + "/pets"
                }));
            root.catsRead = true;
        }
        onLoadFailed: root.catsRead = true
    }
    FileView {
        id: spriteIndex
        path: root.spriteDir + "/index.json"
        printErrors: false
        watchChanges: true
        onFileChanged: reload()
        onLoaded: {
            try {
                root.sprites = JSON.parse(text());
            } catch (e) {}
            root.spritesRead = true;
        }
        onLoadFailed: root.spritesRead = true
    }
    FileView {
        path: root.appDir + "/backend/dex.json"
        onLoaded: root.dex = JSON.parse(text())
    }
    FileView {
        path: root.appDir + "/backend/battle.json"
        onLoaded: root.battles = JSON.parse(text())
    }
    FileView {
        path: root.appDir + "/emotes/index.json"
        onLoaded: root.emotes = JSON.parse(text())
    }
    /** Your own GIFs. Read again whenever the picker opens, so a new one is there without a restart. */
    function readExtras(): void {
        backend(["companions"], (code, out) => {
            if (code === 0 && out.trim() !== JSON.stringify(extras))
                extras = JSON.parse(out);
            extrasRead = true;
        });
    }
    Component.onCompleted: readExtras()

    function addYourOwn(): void {
        backend(["folder"], code => say(code === 0 ? "Put a GIF with a see-through background in this folder, then open Companion again." : "The folder could not be opened."));
    }

    // --- Words ---

    function elapsed(time: double, suffix: string, fallback: string): string {
        const m = Math.floor((now - time) / 60000);
        if (!time || m < 1)
            return fallback;
        const text = m < 60 ? m + "m" : m < 1440 ? Math.floor(m / 60) + "h" + (m % 60 ? " " + (m % 60) + "m" : "") : Math.floor(m / 1440) + "d";
        return text + suffix;
    }

    function describe(row: var): string {
        if (!row)
            return "";
        if (pending[row.threadId])
            return pending[row.threadId];
        const parts = [];
        if (row.section === "needs")
            parts.push(row.status, elapsed(row.since, " ago", "just now"));
        else if (row.section === "working")
            parts.push(row.status, elapsed(row.since, "", ""));
        else if (row.section === "snoozed")
            parts.push("Until " + Qt.formatDateTime(new Date(row.snoozedUntil), "ddd h:mm ap"));
        else
            parts.push((row.section === "settled" ? "Ran " : "Finished ") + elapsed(row.since, " ago", "just now"));
        if (row.project && row.project !== "No project")
            parts.push(row.project);
        if (row.computerName)
            parts.push(row.computerName);
        if (row.context >= 70)
            parts.push(row.context + "% context used");
        return parts.map(p => p.trim()).filter(Boolean).join("  ·  ");
    }

    function providerIcon(provider: string): string {
        const file = provider === "claudeAgent" ? "claude-code" : provider === "codex" ? "codex" : provider === "antigravity" ? "antigravity-cli" : "t3-code";
        return appUrl + "/icons/" + file + ".png";
    }
}
