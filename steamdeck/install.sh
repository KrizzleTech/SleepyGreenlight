#!/bin/bash
# Installs, updates or removes SleepyGreenlight on a Steam Deck. No password (sudo) is needed.
#
#   install.sh             install, or update to the newest version
#   install.sh uninstall   remove it, but keep the settings and the sign-in
#
# https://github.com/KrizzleTech/SleepyGreenlight
set -euo pipefail

REPOSITORY='KrizzleTech/SleepyGreenlight'
APP_DIR="${HOME:?}/.local/share/SleepyGreenlight"
MENU_DIR="$HOME/.local/share/applications"
STEAM_DIR="$HOME/.local/share/Steam"
FILES=(SleepyGreenlight.AppImage sleepygreenlight-steam.tar.gz SHA256SUMS)

STEAM_WAS=''
WORK=''

say() { printf '\n\033[1;32m%s\033[0m\n' "$*"; }
fail() { printf '\n\033[1;31m%s\033[0m\n' "$*" >&2; exit 1; }

stop_steam() {
    if systemctl --user is-active --quiet steam-launcher.service 2>/dev/null; then
        STEAM_WAS='gaming'
        say 'Closing Steam. The screen goes dark for a moment...'
        systemctl --user stop steam-launcher.service
    elif pgrep -x steam >/dev/null; then
        STEAM_WAS='desktop'
        say 'Closing Steam...'
        steam -shutdown >/dev/null 2>&1 || true
        for _ in $(seq 60); do
            pgrep -x steam >/dev/null || return 0
            sleep 1
        done
        fail 'Steam did not close. Close it yourself and run this again.'
    fi
}

start_steam() {
    case "$STEAM_WAS" in
        gaming) systemctl --user start steam-launcher.service ;;
        desktop)
            # Named like when the desktop starts Steam. Otherwise Steam counts as a part of this installer,
            # does not get its saved permissions and asks to share the screen.
            # Not in the background: the window can close before Steam has been started.
            systemd-run --user --quiet --collect --slice=app.slice --unit="app-steam@sleepygreenlight$$.service" steam -silent 2>/dev/null \
                || { setsid steam -silent >/dev/null 2>&1 < /dev/null & sleep 1; }
            ;;
    esac
    STEAM_WAS=''
}

cleanup() {
    start_steam
    if [ -n "$WORK" ]; then rm -rf "$WORK"; fi
}

download() {
    # SLEEPY_FILES installs from a local folder, to test a build
    if [ -n "${SLEEPY_FILES:-}" ]; then
        for file in "${FILES[@]}"; do cp "$SLEEPY_FILES/$file" "$WORK/"; done
        return
    fi

    # The address of the newest release leads to a page that ends in its version, like /releases/tag/v1.0.0
    local version
    version="$(curl -fsSL -o /dev/null -w '%{url_effective}' "https://github.com/$REPOSITORY/releases/latest")" \
        || fail 'Could not reach GitHub. Check your internet connection and try again.'
    version="${version##*/}"

    say "Downloading SleepyGreenlight $version..."
    for file in "${FILES[@]}"; do
        curl -fL --retry 3 --progress-bar -o "$WORK/$file" "https://github.com/$REPOSITORY/releases/download/$version/$file" \
            || fail "Could not download $file. Check your internet connection and try again."
    done
}

install_app() {
    [ "$(uname -m)" = 'x86_64' ] || fail 'SleepyGreenlight needs a Steam Deck or another x86-64 computer.'
    [ -d "$STEAM_DIR/userdata" ] || fail 'Steam was not found. Start Steam and sign in once, then try again.'

    WORK="$(mktemp -d)"
    download
    (cd "$WORK" && sha256sum --check --quiet SHA256SUMS) || fail 'The download is damaged. Try again.'

    if pgrep -f 'SleepyGreenlight\.AppImage' >/dev/null; then
        fail 'SleepyGreenlight is running. Close it and run this again.'
    fi

    say 'Installing...'
    mkdir -p "$APP_DIR" "$MENU_DIR"
    tar -xzf "$WORK/sleepygreenlight-steam.tar.gz" -C "$APP_DIR"
    chmod 755 "$WORK/SleepyGreenlight.AppImage" "$APP_DIR/install.sh"
    mv -f "$WORK/SleepyGreenlight.AppImage" "$APP_DIR/SleepyGreenlight.AppImage"

    cat > "$MENU_DIR/sleepygreenlight.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=SleepyGreenlight
Comment=Xbox remote play for Steam Deck
Exec="$APP_DIR/SleepyGreenlight.AppImage"
Icon=$APP_DIR/art/icon.png
Categories=Game;
Actions=update;uninstall;

[Desktop Action update]
Name=Update
Exec=konsole --hold -e "$APP_DIR/install.sh"

[Desktop Action uninstall]
Name=Uninstall
Exec=konsole --hold -e "$APP_DIR/install.sh" uninstall
DESKTOP

    stop_steam
    python3 "$APP_DIR/steam_setup.py" install --steam "$STEAM_DIR" --app-dir "$APP_DIR"
    start_steam

    say 'Done! SleepyGreenlight is in your Steam library, under Non-Steam.'
}

uninstall_app() {
    [ -f "$APP_DIR/steam_setup.py" ] || fail 'SleepyGreenlight is not installed.'
    if pgrep -f 'SleepyGreenlight\.AppImage' >/dev/null; then
        fail 'SleepyGreenlight is running. Close it and run this again.'
    fi

    stop_steam
    python3 "$APP_DIR/steam_setup.py" uninstall --steam "$STEAM_DIR" --app-dir "$APP_DIR"
    start_steam
    rm -rf "$APP_DIR"
    rm -f "$MENU_DIR/sleepygreenlight.desktop"

    say 'SleepyGreenlight was removed.'
    echo "Your settings and sign-in are still in $HOME/.config/SleepyGreenlight. Delete that folder to remove them too."
}

# In a function, so nothing runs when the download of this script is cut off
main() {
    [ "$(id -u)" != 0 ] || fail 'Run this without sudo.'
    trap cleanup EXIT

    case "${1:-install}" in
        install) install_app ;;
        uninstall) uninstall_app ;;
        *) fail "Unknown option: $1" ;;
    esac
}

main "$@"
