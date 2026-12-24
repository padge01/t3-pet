#!/bin/bash
# Installs or updates T3 Pet on a Mac: downloads the latest release into Applications and opens it.
# T3_PET_ZIP=<file> installs that zip instead. The pet runs this too, with T3_PET_UPDATE=1, to update itself.
set -euo pipefail

main() {
  local apps=/Applications chip=mac-x64 new old
  app="" stopped=""
  [[ "$(sysctl -n hw.optional.arm64 2>/dev/null)" != 1 ]] || chip=mac-arm64
  [[ -w "$apps" ]] || apps="$HOME/Applications"
  app="$apps/T3 Pet.app"

  local version; version="$(sw_vers -productVersion)"
  if [[ "$(printf '14.4\n%s\n' "$version" | sort -t. -k1,1n -k2,2n | head -1)" != 14.4 ]]; then
    echo "T3 Pet needs macOS 14.4 or later. This Mac has $version." >&2
    exit 1
  fi
  if [[ -e "$app" && "$(defaults read "$app/Contents/Info" CFBundleIdentifier 2>/dev/null)" != com.padge01.t3-pet ]]; then
    echo "$app is a different app, so nothing was changed." >&2
    exit 1
  fi

  # Unpacked next to where it will live, so that putting it in place is quick and cannot stop halfway.
  mkdir -p "$apps"
  work="$(mktemp -d "$apps/.t3-pet.XXXXXX")"
  # When something goes wrong after the old one was closed, it is opened again.
  trap 'code=$?; rm -rf "$work"; [[ $code == 0 || -z "$stopped" || ! -e "$app" ]] || open -g "$app"' EXIT
  if [[ -z "${T3_PET_ZIP:-}" ]]; then
    echo "Downloading T3 Pet..."
    curl -fL --progress-bar -o "$work/pet.zip" "https://github.com/padge01/t3-pet/releases/latest/download/T3-Pet-$chip.zip"
  fi
  ditto -xk "${T3_PET_ZIP:-$work/pet.zip}" "$work/new"
  new="$work/new/T3 Pet.app" old="$work/old.app"
  codesign --verify --deep "$new"

  if [[ -e "$app" ]]; then
    ! "$app/Contents/MacOS/t3-pet" stop >/dev/null 2>&1 || stopped=yes
    for _ in {1..20}; do pgrep -f "^$app/Contents/MacOS/t3-pet" >/dev/null || break; sleep 0.5; done
    mv "$app" "$old"
  fi
  mv "$new" "$app" || { [[ ! -e "$old" ]] || mv "$old" "$app"; exit 1; }
  echo "Installed in $apps. Right-click the pet for its menu."
  [[ -z "${T3_PET_NO_START:-}" ]] || return 0
  # Just after the old one has closed, macOS can refuse to open the new one for a moment.
  # An update happens while you do something else, so it must not come to the front.
  for _ in {1..10}; do ! open ${T3_PET_UPDATE:+-g} "$app" 2>/dev/null || return 0; sleep 1; done
  echo "macOS did not open it. Open T3 Pet from $apps yourself."
}

main
