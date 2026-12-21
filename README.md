# T3 Pet

A cat, or any Pokémon, that sits on your Hyprland desktop and acts out what your [T3 Code](https://t3.codes) threads are doing.

- An amber badge counts threads that need you. A blue one counts threads that finished and you have not opened. Click a badge to open the first one.
- Point at the pet for the full list. Left-click a thread to open it. Right-click it to settle, snooze, pin, mark as read, open its pull request or copy its link.
- Helpers (sub-agents) get their own smaller cat or Pokémon beside the main one, and the same face in the list.
- Six cats come with it. They meow when a thread needs you, sprint for commands, scratch while thinking and flop when you run out of usage.
- Any of 1,025 Pokémon can be downloaded, each in two styles. **Battle** is the animated art of Black and White: bigger, one smooth loop, with the pet adding hops, lunges and falls. **Dungeon** is the Mystery Dungeon art: smaller, with a drawn animation for every state.
- Right-click the pet, then Companion, to choose. Click "Download the starter Pokémon" there first; after that you can type any name, and it downloads when you click it.
- Right-click the pet to change size, screen and behaviour. Drag it anywhere, including to another monitor.

| State | What it does |
| --- | --- |
| Thinking, running a command, editing, searching, writing, directing helpers | A different action and thought bubble for each |
| Waiting on a helper or background command | Looks around under an hourglass |
| Asking you something, wants approval, plan ready | Hops, then faces you with ?, ! or a checklist |
| Stopped with an error, out of usage | Lies down with a cross or an empty battery |
| Finished | Jumps with sparkles, then shows a tick until you open it |
| Nothing going on | Idles, and falls asleep after five minutes |

## Install or update

Works on Arch and Omarchy, or any Hyprland desktop with Quickshell 0.3, Node 22.13 or newer, Git and Qt's SVG plugin.

```sh
sudo pacman -S --needed quickshell nodejs git qt6-svg
./install.sh
```

Then open **T3 Pet** from your launcher. On Omarchy it uses the current theme's colours and changes with it. (Tried with Omarchy's own theme files, but not yet on a full Omarchy install.)

```sh
t3-pet autostart on        # start when you log in
t3-pet add snorlax gengar  # add Pokémon by name or number
t3-pet help                # everything else, including commands for keybinds
```

Your own GIFs work too. Right-click the pet, choose Companion, then Add your own, and put a GIF with a see-through background in the folder that opens.

## How it works

It reads T3's local database, read-only, and shows threads the way T3's sidebar sorts them. Menu actions such as Settle go through T3's own server: each one asks T3's command line for a one-minute session, uses it once and revokes it. Nothing leaves your computer, apart from the sprite download.

- `pets/` holds the cats, prepared by `tools/import-cats.mjs`
- `backend/` reads T3's state, sends actions and imports sprites (Node, no packages)
- `ui/choreo.mjs` decides what the pet does in each state
- `ui/*.qml` draws it
- `test/` runs with `node --test test/*.test.mjs`

## Remove

```sh
t3-pet stop && t3-pet autostart off
rm -r ~/.config/quickshell/t3-pet ~/.local/share/t3-pet ~/.local/state/t3-pet
rm ~/.local/bin/t3-pet ~/.local/share/applications/t3-pet.desktop ~/.config/systemd/user/t3-pet.service
```

## Credits & License

This is an unofficial companion project and is not affiliated with or endorsed by T3 Tools Inc., Nintendo, Game Freak, Creatures, or any provider brand whose icon appears in `icons/`.

- **Code & docs:** licensed under the **MIT + NO CLAUDE License (`MITNC-1.0`)** — see [LICENSE](LICENSE).
- **Cats (`pets/`):** [Pet Cats Pack](https://luizmelo.itch.io/pet-cat-pack) by LuizMelo, released under CC0 — see [pets/LICENSE.txt](pets/LICENSE.txt). They are the only companions bundled in this repository.
- **Optional Pokémon sprites (downloaded on demand, never bundled):** Dungeon sprites from the [PMD Sprite Repository](https://sprites.pmdcollab.org) (CC BY-NC 4.0 unless marked as Chunsoft's; each downloaded folder includes its `credits.txt`) and Battle sprites from the [PokéAPI sprite collection](https://github.com/PokeAPI/sprites). Pokémon belongs to Nintendo, Game Freak, and Creatures.
- **Icons:** UI icons from [Lucide](https://lucide.dev) (ISC); provider logos in `icons/` belong to their respective owners.
