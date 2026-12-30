#!/bin/sh
# First program inside the AppImage.
HERE="$(dirname "$(readlink -f "$0")")"
# a few small libraries that not every system has (usr/lib in the AppImage)
export LD_LIBRARY_PATH="$HERE/usr/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
exec "$HERE/tessera" "$@"
