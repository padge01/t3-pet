# T3 Pet

A desktop companion for [T3 Code](https://t3.codes) on Hyprland and Quickshell — six animated cats bundled out of the box, plus 1,025 optional Pokémon on demand, acting out what every agent thread is doing.

![T3 Pet animated preview](docs/preview.gif)

## What it does

- **At-a-glance badges:** amber counts threads waiting on you; blue counts threads that finished while you weren't looking. Click a badge to jump straight to the first one.
- **Hover for your full thread list:** left-click a thread to open it in T3 Code; right-click to settle, snooze, pin, mark as read, open its pull request, or copy its link.
- **Sub-agents beside the main pet:** active helpers spawn smaller companions alongside your main pet and show matching avatars in the list.
- **Six CC0 cats included:** meow when a thread needs you, sprint during commands, scratch while thinking, stretch when done, and flop when you hit a usage limit.
- **Optional Pokémon (1,025 species, 2 styles):** right-click → **Companion** → *Download starter Pokémon*, then search any name to download on demand. **Battle** uses Black & White animated sprites with custom hops, lunges, and falls; **Dungeon** uses Mystery Dungeon sprite sheets with drawn animations for every state.
- **Custom GIFs:** right-click → **Companion** → **Add your own** and drop any transparent GIF into the folder that opens.
- **Multi-monitor & themes:** drag the pet anywhere (including across monitors), change size/behavior from the right-click menu, and match your Omarchy theme automatically.

| T3 Thread State | Pet Behavior |
| --- | --- |
| Thinking, running commands, editing, searching, writing, delegating | Distinct animation + pixel thought bubble for each |
| Waiting on a helper or background task | Looks around under an hourglass |
| Needs input, approval, or plan review | Meows / hops and faces you with `?`, `!`, or checklist |
| Failed or usage-limited | Lies down with an error or empty-battery bubble |
| Finished | Stretches / jumps with sparkles, then shows unread badge |
| Idle | Rests and curls up to sleep after 5 minutes |

## Install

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

## How it works

T3 Pet reads T3 Code's local SQLite database read-only and mirrors T3's sidebar sorting. Context-menu actions (Settle, Snooze, Pin, etc.) call your local T3 server via a short-lived one-minute CLI token that is revoked immediately after use. Nothing leaves your machine except optional sprite downloads.

- `pets/` — bundled CC0 cat sheets (prepared by `tools/import-cats.mjs`)
- `backend/` — zero-dependency Node reader, T3 actions, and sprite importer
- `ui/choreo.mjs` — state machine and animation choreography
- `ui/*.qml` — Quickshell / QtQuick desktop overlay
- `test/` — test suite (`node --no-warnings --test test/*.test.mjs`)

## Uninstall

```sh
t3-pet stop && t3-pet autostart off
rm -r ~/.config/quickshell/t3-pet ~/.local/share/t3-pet ~/.local/state/t3-pet
rm ~/.local/bin/t3-pet ~/.local/share/applications/t3-pet.desktop ~/.config/systemd/user/t3-pet.service
```

## Credits & License

This is an unofficial community companion and is not affiliated with or endorsed by T3 Tools Inc., Nintendo, Game Freak, Creatures, or any provider brand whose icon appears in `icons/`.

- **Code & docs:** licensed under the **MIT + NO CLAUDE License (`MITNC-1.0`)** — see [LICENSE](LICENSE).
- **Cats (`pets/`):** [Pet Cats Pack](https://luizmelo.itch.io/pet-cat-pack) by LuizMelo, released under CC0 — see [pets/LICENSE.txt](pets/LICENSE.txt). They are the only companions bundled in this repository.
- **Optional Pokémon sprites (downloaded on demand, never bundled):** Dungeon sprites from the [PMD Sprite Repository](https://sprites.pmdcollab.org) (CC BY-NC 4.0 unless marked as Chunsoft's; each downloaded folder includes `credits.txt`) and Battle sprites from the [PokéAPI sprite collection](https://github.com/PokeAPI/sprites). Pokémon belongs to Nintendo, Game Freak, and Creatures.
- **Icons:** UI icons from [Lucide](https://lucide.dev) (ISC); provider logos in `icons/` belong to their respective owners.
