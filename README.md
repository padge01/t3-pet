# T3 Pet

A desktop companion for [T3 Code](https://t3.codes) on Linux (Hyprland), macOS and Windows — six animated cats and a cow bundled out of the box, plus 1,025 optional Pokémon on demand, acting out what every agent thread is doing.

![T3 Pet animated preview](docs/preview.gif)

## What it does

- **At-a-glance badges:** amber counts threads waiting on you; blue counts threads that finished while you weren't looking. Click a badge to jump straight to the first one.
- **Hover for your full thread list:** left-click a thread to open it in T3 Code; right-click to settle, snooze, pin, mark as read, open its pull request, or copy its link.
- **Sub-agents beside the main pet:** active helpers spawn smaller companions with a green badge alongside your main pet and show matching avatars in the list. Point at one to see what it is doing, click it to open its thread. Right-click → **Subagents** picks how many: off, 1, 3 or all of them.
- **Threads from your other computers:** machines your T3 Code is linked to join the same list and badges by themselves, and a click opens their threads. Right-click → **Computers** has a switch for each, so you choose whose threads you see.
- **Six CC0 cats included:** meow when a thread needs you, sprint during commands, scratch while thinking, stretch when done, and flop when you hit a usage limit.
- **Clover the cow:** wanders the whole screen, grazes, moos and leaves a cow pat behind every now and then. Clicks go through them, and right-click → **Clean up after the cow** clears them. Subagents become calves. Pick her under right-click → **Companion**; without **Walk around while working** she stays where you put her.
- **Optional Pokémon (1,025 species, 2 styles):** right-click → **Companion** lists them all under the cats. Type any name and click it, or download all 29 starters at once. **Battle** uses Black & White animated sprites with custom hops, lunges, and falls; **Dungeon** uses Mystery Dungeon sprite sheets with drawn animations for every state. Switch in the same window.
- **Pokémon battles, if you like:** with a Pokémon as your companion and at least one more downloaded, right-click → **Battle while working** gives it a rival to fight while threads work. Both use real moves, and types, stats and some luck decide each round. A thread that finishes wins it for your companion on the spot, a failed one goes to the rival, and the moment something needs you the rival steps aside. The winner evolves if it can (that form is downloaded when the battle starts) and is your companion from then on. Switch battles off, or pick a companion, to get your own back.
- **Custom GIFs:** right-click → **Companion** → **Add your own GIF** and drop any transparent GIF into the folder that opens.
- **Multi-monitor & themes:** drag the pet anywhere (including across monitors), change size/behavior from the right-click menu, and match your Omarchy theme automatically.

| T3 Thread State | Pet Behavior |
| --- | --- |
| Thinking, running commands, editing, searching, writing, delegating | Distinct animation + pixel thought bubble for each |
| Waiting on a helper or background task | Looks around under an hourglass |
| Needs input, approval, or plan review | Meows / hops and faces you with `?`, `!`, or checklist |
| Failed | Lies down with an error bubble |
| Hit a usage limit | Takes it slow with a "LIMIT" bubble |
| Finished | Stretches / jumps with sparkles, then shows unread badge |
| Idle | Rests and curls up to sleep after 5 minutes |

## Install

### macOS

For macOS 14.4 or later, on Apple silicon and Intel. This also updates it:

```sh
curl -fsSL https://raw.githubusercontent.com/padge01/t3-pet/main/desktop/install-mac.sh | bash
```

### Windows

For 64-bit Windows 10 and 11. Paste this into PowerShell; it also updates it:

```powershell
irm https://raw.githubusercontent.com/padge01/t3-pet/main/desktop/install-windows.ps1 | iex
```

Windows support is early — please [report any issues](https://github.com/padge01/t3-pet/issues).

Both installers are self-contained (install [Git](https://git-scm.com) only if you want optional Pokémon downloads). Settings and **Start when you log in** live in the pet's right-click menu. Releases are unsigned, so downloading a zip manually from [Releases](https://github.com/padge01/t3-pet/releases) will trigger an OS security prompt on first launch.

### Linux

Works on Arch, Omarchy, and any Hyprland desktop with **Quickshell 0.3+**, **Node 22.13+**, **Git**, and **Qt6 SVG**.

```sh
sudo pacman -S --needed quickshell nodejs git qt6-svg
git clone https://github.com/padge01/t3-pet.git
cd t3-pet
./install.sh
```

Then open **T3 Pet** from your app launcher (or run `t3-pet`).

```sh
t3-pet autostart on        # start automatically on login
t3-pet add snorlax gengar  # download Pokémon by name or Pokédex number
t3-pet help                # CLI + Hyprland keybind commands (next, toggle, quiet)
```

## Updates

From 1.3.1 on, the pet updates itself. It looks for a new version a few times a day and changes over when you have left it alone for a minute; your settings and companions stay. It only installs files signed with the release key, and looking for one sends nothing about you or your threads. Switch off **Update automatically** in the right-click menu to be asked there instead.

Older versions need the install steps above once more. A pet that runs straight from a clone never updates itself.

## Threads from your other computers

Computers that T3 Code is linked to with full access (**Settings → Environments → Linked environments**) are added by themselves within a minute. Right-click the pet → **Computers** shows them and how they are doing.

The switches there choose whose threads show, this computer included. Off hides a computer's threads, badges and subagent pets but keeps it connected, so on works at once. Every pet has its own switches: one screen can show everything and another just one computer.

For any other computer, open **Settings → Sharing & access** in T3 Code over there, press **Create link** and paste the link into that window. It has to lead to an address this computer can reach (T3 Connect, Tailscale or your own network), not `localhost`. If T3 Code only gives you a code, paste the address, a space and the code.

The pet asks for permission to read threads and nothing else, so settling, snoozing and pinning them stays in T3 Code. A computer you remove from the list stays away until you add it again. To end the pet's access for good, also revoke **T3 Pet** under **Sharing & access** on that computer.

## How it works

Linux runs directly in Quickshell; macOS and Windows run the same QML UI and Node backend inside a small Qt 6 wrapper (`desktop/`).

T3 Pet reads T3 Code's local SQLite database read-only and mirrors T3's sidebar sorting. Context-menu actions (Settle, Snooze, Pin, etc.) call your local T3 server via a short-lived one-minute CLI token that is revoked immediately after use. Threads of other computers come straight from T3 Code on those computers. Nothing else goes over the network except optional sprite downloads.

- `pets/` — bundled cat sheets (prepared by `tools/import-cats.mjs`) and Clover (drawn by `tools/cow/`)
- `backend/` — zero-dependency Node reader, T3 actions, and sprite importer
- `ui/choreo.mjs` — state machine and animation choreography
- `ui/*.qml` — Quickshell / QtQuick desktop overlay
- `desktop/` — macOS and Windows Qt 6 wrapper (`node desktop/build.mjs mac-arm64|mac-x64|windows` to build, `desktop/try.mjs` to smoke-test)
- `test/` — test suite (`node --no-warnings --test test/*.test.mjs`)

## Uninstall

On macOS and Windows, first turn off **Start when you log in** and choose **Quit** in the pet's menu. Then delete:

- **macOS:** `T3 Pet` in Applications, and `~/Library/Application Support/T3 Pet`
- **Windows:** `T3 Pet` in `%LOCALAPPDATA%\Programs`, `%LOCALAPPDATA%\T3 Pet`, and its Start menu shortcut

On Linux:

```sh
t3-pet stop && t3-pet autostart off
rm -r ~/.config/quickshell/t3-pet ~/.local/share/t3-pet ~/.local/state/t3-pet
rm ~/.local/bin/t3-pet ~/.local/share/applications/t3-pet.desktop ~/.config/systemd/user/t3-pet.service
```

## Credits & License

This is an unofficial community companion and is not affiliated with or endorsed by T3 Tools Inc., Nintendo, Game Freak, Creatures, or any provider brand whose icon appears in `icons/`.

- **Code & docs:** licensed under the **MIT + NO CLAUDE License (`MITNC-1.0`)** — see [LICENSE](LICENSE).
- **Cats (`pets/`):** [Pet Cats Pack](https://luizmelo.itch.io/pet-cat-pack) by LuizMelo, released under CC0 — see [pets/LICENSE.txt](pets/LICENSE.txt). They and Clover are the only companions bundled in this repository.
- **Clover the cow (`pets/cow-1`):** an original model, drawn by `tools/cow/`.
- **Optional Pokémon sprites (downloaded on demand, never bundled):** Dungeon sprites from the [PMD Sprite Repository](https://sprites.pmdcollab.org) (CC BY-NC 4.0 unless marked as Chunsoft's; each downloaded folder includes `credits.txt`) and Battle sprites from the [PokéAPI sprite collection](https://github.com/PokeAPI/sprites). Pokémon belongs to Nintendo, Game Freak, and Creatures.
- **In the macOS and Windows apps:** [Qt](https://www.qt.io) (LGPL 3) and [Node.js](https://nodejs.org) (MIT); see [desktop/licenses](desktop/licenses/README.txt).
- **Pokémon types, stats, moves and evolutions (`backend/battle.json`):** from [PokéAPI](https://github.com/PokeAPI/pokeapi) (BSD 3-Clause), prepared by `tools/make-battle-data.mjs`.
- **Icons:** UI icons from [Lucide](https://lucide.dev) (ISC); provider logos in `icons/` belong to their respective owners.
