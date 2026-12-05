#!/usr/bin/env bash
#
# build-linux.sh — one-command Linux build + install for NexQ.
#
#   ./build-linux.sh                 Build (deb + rpm + AppImage) and install the AppImage
#   ./build-linux.sh --no-install    Build only, don't install anything
#   ./build-linux.sh --debug         Debug build (target/debug) instead of release
#   ./build-linux.sh --run           Launch the app after installing
#   ./build-linux.sh <extra args>    Forwarded to `tauri build`
#                                e.g. ./build-linux.sh --bundles appimage   (skip deb/rpm)
#   ./build-linux.sh --help
#
# Installing puts the AppImage in $INSTALL_DIR as `nexq`, with a menu entry and
# an icon for your user only (no root). To install system-wide instead, use the
# .deb or .rpm from src-tauri/target/<profile>/bundle/ with your package manager.
#
# Environment:
#   INSTALL_DIR    Override the install location (default: ~/.local/bin)
#
# Requires: Linux x86_64, Node.js, Rust, CMake, clang, and the WebKitGTK,
# PipeWire and D-Bus development packages (see docs/DEVELOPMENT.md).

set -euo pipefail

APP_NAME="NexQ"
BIN_NAME="nexq"
INSTALL_DIR="${INSTALL_DIR:-$HOME/.local/bin}"
DATA_HOME="${XDG_DATA_HOME:-$HOME/.local/share}"

DO_INSTALL=1
LAUNCH=0
PROFILE="release"
BUILD_ARGS=()

usage() {
  cat <<'EOF'
Usage: ./build-linux.sh [options] [-- extra tauri build args]

  (no options)        Build (deb + rpm + AppImage) and install the AppImage
  --no-install        Build only, don't install anything
  --debug             Debug build (target/debug) instead of release
  --run               Launch the app after installing
  --bundles appimage  Example extra arg forwarded to `tauri build`
  -h, --help          Show this help

Environment:
  INSTALL_DIR         Override the install location (default: ~/.local/bin)
EOF
}

# ── Parse arguments ──────────────────────────────────────────────────────────
while [[ $# -gt 0 ]]; do
  case "$1" in
    --no-install) DO_INSTALL=0 ;;
    --run)        LAUNCH=1 ;;
    --debug)      PROFILE="debug"; BUILD_ARGS+=("--debug") ;;
    --help|-h)    usage; exit 0 ;;
    *)            BUILD_ARGS+=("$1") ;;
  esac
  shift
done

# ── Locate project root (directory containing this script) ───────────────────
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

# ── Preflight ────────────────────────────────────────────────────────────────
if [[ "$(uname -s)" != "Linux" ]]; then
  echo "✖ This script builds the Linux app; run it on Linux." >&2
  exit 1
fi
if [[ "$(uname -m)" != "x86_64" ]]; then
  echo "✖ Only x86_64 Linux is supported (ONNX Runtime is staged for x86_64)." >&2
  exit 1
fi
[[ -f package.json ]] || { echo "✖ package.json not found in $SCRIPT_DIR" >&2; exit 1; }

for bin in node npm cargo; do
  command -v "$bin" >/dev/null 2>&1 || {
    echo "✖ '$bin' not found in PATH. Install the toolchain first." >&2
    exit 1
  }
done
command -v cmake >/dev/null 2>&1 || \
  echo "⚠ cmake not found — whisper/opus (local models) may fail to build. Install it with your package manager."
command -v unzip >/dev/null 2>&1 || \
  echo "⚠ unzip not found — ONNX Runtime can't fall back to its NuGet package if the GitHub download fails."
command -v pkg-config >/dev/null 2>&1 && ! pkg-config --exists webkit2gtk-4.1 libpipewire-0.3 dbus-1 2>/dev/null && \
  echo "⚠ WebKitGTK 4.1, PipeWire or D-Bus development files are missing — see docs/DEVELOPMENT.md for the packages."

if [[ ! -d node_modules ]]; then
  echo "▶ Installing npm dependencies ..."
  npm install
fi

# libclang / CMake generator for Linux (overrides the Windows defaults in
# src-tauri/.cargo/config.toml).
# shellcheck source=scripts/linux-env.sh
source "$SCRIPT_DIR/scripts/linux-env.sh"

# linuxdeploy's bundled strip can't read the newer ELF sections that Arch-based
# distributions build with, so the AppImage step fails there unless stripping is off.
if [[ -z "${NO_STRIP:-}" ]] && grep -qsE '^(ID|ID_LIKE)=.*arch' /etc/os-release; then
  export NO_STRIP=true
fi

# Updater artifacts need the release signing key; local builds skip them.
if [[ -z "${TAURI_SIGNING_PRIVATE_KEY:-}" ]]; then
  BUILD_ARGS+=("--config" '{"bundle":{"createUpdaterArtifacts":false}}')
fi

# ── Build ────────────────────────────────────────────────────────────────────
echo "▶ Building NexQ ($PROFILE) ..."
if [[ ${#BUILD_ARGS[@]} -gt 0 ]]; then
  npm run tauri build -- "${BUILD_ARGS[@]}"
else
  npm run tauri build
fi

BUNDLE_DIR="$SCRIPT_DIR/src-tauri/target/$PROFILE/bundle"
shopt -s nullglob
built=("$BUNDLE_DIR"/deb/*.deb "$BUNDLE_DIR"/rpm/*.rpm "$BUNDLE_DIR"/appimage/*.AppImage)
shopt -u nullglob
if [[ ${#built[@]} -eq 0 ]]; then
  echo "✖ Build finished but no bundle was found in: $BUNDLE_DIR" >&2
  exit 1
fi
for f in "${built[@]}"; do echo "✔ Built: $f"; done

if [[ "$DO_INSTALL" -eq 0 ]]; then
  echo "✔ Skipping install (--no-install)."
  exit 0
fi

# ── Install the AppImage for this user ───────────────────────────────────────
shopt -s nullglob
appimages=("$BUNDLE_DIR"/appimage/*.AppImage)
shopt -u nullglob
if [[ ${#appimages[@]} -ne 1 ]]; then
  echo "✖ Expected one AppImage to install in $BUNDLE_DIR/appimage, found ${#appimages[@]}." >&2
  echo "  Build it (drop --bundles, or add appimage) or use --no-install." >&2
  exit 1
fi
APP_SRC="${appimages[0]}"
DEST_BIN="$INSTALL_DIR/$BIN_NAME"
echo "▶ Installing to $DEST_BIN ..."

# Quit a running copy so the file isn't busy.
pkill -x "$BIN_NAME" >/dev/null 2>&1 || true
sleep 1

mkdir -p "$INSTALL_DIR" "$DATA_HOME/applications" "$DATA_HOME/icons/hicolor/128x128/apps"
install -m 755 "$APP_SRC" "$DEST_BIN"
install -m 644 "$SCRIPT_DIR/src-tauri/icons/128x128.png" "$DATA_HOME/icons/hicolor/128x128/apps/$BIN_NAME.png"
cat > "$DATA_HOME/applications/$BIN_NAME.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=$APP_NAME
Comment=AI meeting assistant
Exec=$DEST_BIN
Icon=$BIN_NAME
Terminal=false
Categories=Office;Utility;
StartupWMClass=$BIN_NAME
EOF
if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "$DATA_HOME/applications" >/dev/null 2>&1 || true
fi

echo "✔ Installed: $DEST_BIN (menu entry: $DATA_HOME/applications/$BIN_NAME.desktop)"
case ":$PATH:" in
  *":$INSTALL_DIR:"*) ;;
  *) echo "  Note: $INSTALL_DIR is not on your PATH; the menu entry still works." ;;
esac

# ── Launch ───────────────────────────────────────────────────────────────────
if [[ "$LAUNCH" -eq 1 ]]; then
  echo "▶ Launching $APP_NAME ..."
  nohup "$DEST_BIN" >/dev/null 2>&1 &
fi

echo "✅ Done."
