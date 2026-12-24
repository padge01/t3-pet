#!/usr/bin/env bash
# Installs or updates T3 Pet for the current user on Arch, Omarchy or any Hyprland desktop with Quickshell.
set -euo pipefail

# Macs and Windows PCs have an app of their own.
[[ "$(uname)" != Darwin ]] || exec bash "$(dirname "${BASH_SOURCE[0]}")/desktop/install-mac.sh"

SRC="$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")"
CONFIG="${XDG_CONFIG_HOME:-$HOME/.config}"
DATA="${XDG_DATA_HOME:-$HOME/.local/share}"
STATE="${XDG_STATE_HOME:-$HOME/.local/state}/t3-pet"
APP="$CONFIG/quickshell/t3-pet"
BIN="$HOME/.local/bin"

missing=()
command -v qs >/dev/null || missing+=(quickshell)
command -v node >/dev/null || [[ -x "$HOME/.local/share/mise/shims/node" ]] || missing+=(nodejs)
command -v git >/dev/null || missing+=(git)
[[ -e /usr/lib/qt6/plugins/imageformats/libqsvg.so || ! -d /usr/lib/qt6 ]] || missing+=(qt6-svg)
if ((${#missing[@]})); then
  echo "Install these first: sudo pacman -S ${missing[*]}" >&2
  exit 1
fi

# Build the new copy next to the old one, then swap. The replaced copy is kept until the next update.
mkdir -p "$CONFIG/quickshell" "$DATA/applications" "$CONFIG/systemd/user" "$STATE" "$BIN"
NEW="$(mktemp -d "$CONFIG/quickshell/.t3-pet.XXXXXX")"
chmod 755 "$NEW"
# When something goes wrong after the old one was closed, it is put back and opened again.
STOPPED=""
trap 'code=$?; rm -rf "$NEW"; if [[ $code != 0 && -n "$STOPPED" ]]; then [[ -d "$APP" ]] || mv "$STATE/previous" "$APP"; "$BIN/t3-pet" start; fi' EXIT
cp -r "$SRC"/{VERSION,shell.qml,ui,backend,emotes,icons,pets,bin} "$NEW/"

if [[ -e "$BIN/t3-pet" ]]; then
  ! "$BIN/t3-pet" status >/dev/null 2>&1 || STOPPED=yes
  "$BIN/t3-pet" stop >/dev/null 2>&1 || true
fi
if [[ -d "$APP" ]]; then
  rm -rf "$STATE/previous"
  mv "$APP" "$STATE/previous"
fi
mv "$NEW" "$APP"
ln -sfn "$APP/bin/t3-pet" "$BIN/t3-pet"

cat >"$CONFIG/systemd/user/t3-pet.service" <<TEXT
[Unit]
Description=T3 Pet, a desktop companion for T3 Code
PartOf=graphical-session.target
After=graphical-session.target

[Service]
ExecStart="$APP/bin/t3-pet" run
Restart=on-failure
RestartSec=2

[Install]
WantedBy=graphical-session.target
TEXT
systemctl --user daemon-reload 2>/dev/null || true

# The cats come with the pet. Pokémon are only downloaded when asked for, or when an older version left them without the Battle style.
if [[ -e "$DATA/t3-pet/sprites/index.json" ]] && ! grep -qs '"battle"' "$DATA/t3-pet/sprites/index.json"; then
  "$BIN/t3-pet" add || echo "The Pokémon could not be downloaded. Try again later with: t3-pet add"
fi
ICON="$DATA/t3-pet/icon.png"
[[ -e "$ICON" ]] || ICON="$APP/pets/icon.png"

cat >"$DATA/applications/t3-pet.desktop" <<TEXT
[Desktop Entry]
Type=Application
Name=T3 Pet
Comment=See which T3 Code threads need you, are working or have finished
Exec="$BIN/t3-pet" start
Icon=$ICON
Terminal=false
Categories=Utility;
Keywords=t3;t3code;pet;companion;cat;pokemon;
StartupNotify=false
Actions=restart;stop;

[Desktop Action restart]
Name=Restart
Exec="$BIN/t3-pet" restart

[Desktop Action stop]
Name=Stop
Exec="$BIN/t3-pet" stop
TEXT

[[ -z "${WAYLAND_DISPLAY:-}" ]] || "$BIN/t3-pet" start
echo "Installed. Open \"T3 Pet\" from your launcher, or run: t3-pet help"
