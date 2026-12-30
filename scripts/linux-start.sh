#!/bin/sh
# Starts Tessera on Linux.
HERE="$(dirname "$(readlink -f "$0")")"

# an AI agent that starts Tessera's connector as a program (AppImage): run the connector, not the app
if [ "$1" = "--tessera-mcp" ]; then
  ELECTRON_RUN_AS_NODE=1 exec "$HERE/tessera-bin" "$HERE/resources/engine/mcp-stdio.cjs"
fi

# Chromium's sandbox needs either its helper owned by root (the .deb sets that up) or user namespaces. Some systems,
# such as Ubuntu 24.04, do not let an AppImage use those, and the app would not open at all.
if [ -u "$HERE/chrome-sandbox" ] && [ -z "$APPIMAGE" ]; then
  exec "$HERE/tessera-bin" "$@"
elif unshare -Ur true 2>/dev/null; then
  exec "$HERE/tessera-bin" "$@"
else
  exec "$HERE/tessera-bin" --no-sandbox "$@"
fi
