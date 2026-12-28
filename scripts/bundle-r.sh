#!/bin/bash
# Copies a relocatable R (from the CRAN R.framework on this Mac) plus the packages Tessera needs
# into build/R, which electron-builder places at Tessera.app/Contents/Resources/R.
# Users of the finished app then need no R installation.
#
# Usage: bash scripts/bundle-r.sh   (run on macOS with CRAN R installed)
set -euo pipefail

FW=/Library/Frameworks/R.framework
SRC="$(cd "$FW/Versions/Current/Resources" && pwd -P)"      # e.g. .../Versions/4.5-arm64/Resources
OUT="$(cd "$(dirname "$0")/.." && pwd)/build/R"
RSCRIPT="$SRC/bin/Rscript"
PKGS="jsonlite survival lme4 lmerTest emmeans ggplot2"

LIST="$(mktemp -t tessera-r-pkgs)"
export OUT
echo "Bundling R from $SRC into $OUT"
rm -rf "$OUT"; mkdir -p "$OUT/library"

# 1. R itself, without manuals, headers, tests or the full package library
rsync -a --exclude 'library/' --exclude 'doc/manual/' --exclude 'doc/html/' --exclude 'tests/' --exclude 'include/' \
      --exclude '/R' --exclude '/Rscript' "$SRC/" "$OUT/"

# 2. base packages + the packages Tessera uses and everything they import
PKGS="$PKGS" LISTFILE="$LIST" "$RSCRIPT" --vanilla -e '
  need <- strsplit(Sys.getenv("PKGS"), " ")[[1]]
  ip <- installed.packages()
  missing <- setdiff(need, rownames(ip))
  if (length(missing)) { install.packages(missing, repos = "https://cloud.r-project.org"); ip <- installed.packages() }
  deps <- unique(c(need, unlist(tools::package_dependencies(need, db = ip, recursive = TRUE, which = c("Depends", "Imports")))))
  base <- rownames(ip)[ip[, "Priority"] %in% "base"]
  writeLines(vapply(setdiff(unique(c(base, deps)), "tcltk"), function(p) find.package(p), ""), Sys.getenv("LISTFILE"))'
while read -r p; do
  rsync -a --exclude 'doc/' --exclude 'html/' --exclude 'help/' --exclude 'tests/' --exclude 'include/' "$p" "$OUT/library/"
  # keep the help index files R expects
  mkdir -p "$OUT/library/$(basename "$p")/help"; cp -p "$p/help/aliases.rds" "$p/help/AnIndex" "$OUT/library/$(basename "$p")/help/" 2>/dev/null || true
done < "$LIST"
echo "Packages: $(wc -l < "$LIST" | tr -d ' ')"

# licence of every bundled package, shipped with the app (R itself: GPL-2 | GPL-3, see $OUT/COPYING)
"$RSCRIPT" --vanilla -e '
  lib <- file.path(Sys.getenv("OUT"), "library")
  ip <- installed.packages(lib.loc = lib, fields = "License")
  lines <- sprintf("%-16s %-10s %s", ip[, "Package"], ip[, "Version"], ip[, "License"])
  writeLines(c("R packages bundled with Tessera (name, version, licence).", "Each package keeps its own licence; full texts are in R/share/licenses and in each package folder.", "", sort(lines)),
             file.path(Sys.getenv("OUT"), "R-PACKAGE-LICENSES.txt"))' 
echo "Licences listed in $OUT/R-PACKAGE-LICENSES.txt"

# graphics modules that need X11 (XQuartz) are never used by Tessera
rm -f "$OUT/modules/R_X11.so" "$OUT/modules/R_de.so"

# 3. make the start-up scripts relative to wherever the bundle ends up
sed -i '' -e 's#^R_HOME_DIR=.*#R_HOME_DIR="$(cd "$(dirname "$0")/.." \&\& pwd -P)"#' \
          -e "s#$FW/Versions/[^/]*/Resources#\${R_HOME_DIR}#g" -e "s#$FW/Resources#\${R_HOME_DIR}#g" "$OUT/bin/R"
for f in "$OUT"/etc/*; do
  [ -f "$f" ] && LC_ALL=C sed -i '' -e "s#$FW/Versions/[^/]*/Resources#\${R_HOME}#g" -e "s#$FW/Resources#\${R_HOME}#g" "$f" || true
done

# 4. point every compiled file at the bundled libraries instead of /Library/Frameworks
relpath() { python3 -c 'import os,sys; print(os.path.relpath(sys.argv[1], sys.argv[2]))' "$1" "$2"; }
external=0
while IFS= read -r -d '' f; do
  file -b "$f" | grep -q 'Mach-O' || continue
  chmod u+w "$f"
  dir="$(dirname "$f")"
  case "$f" in *.dylib) install_name_tool -id "@loader_path/$(basename "$f")" "$f" 2>/dev/null || true ;; esac
  otool -L "$f" | tail -n +2 | awk '{print $1}' | while read -r dep; do
    case "$dep" in
      "$FW"/*)
        rel="${dep#$FW/Versions/*/Resources/}"; rel="${rel#$FW/Resources/}"
        target="$OUT/$rel"
        if [ -e "$target" ]; then install_name_tool -change "$dep" "@loader_path/$(relpath "$target" "$dir")" "$f" 2>/dev/null; fi ;;
      /usr/lib/*|/System/*|@*|"$(basename "$f")") ;;
      *) echo "  external dependency: $f -> $dep" ;;
    esac
  done
done < <(find "$OUT" -type f \( -name '*.dylib' -o -name '*.so' -o -path '*/bin/exec/*' \) -print0)

# 5. re-sign everything ad hoc (changing load paths invalidates signatures; arm64 requires one)
find "$OUT" -type f \( -name '*.dylib' -o -name '*.so' -o -path '*/bin/exec/*' \) -print0 | xargs -0 -n 50 codesign --force --sign - 2>/dev/null || true

left=$(find "$OUT" -type f \( -name '*.dylib' -o -name '*.so' -o -path '*/bin/exec/*' \) -exec otool -L {} \; 2>/dev/null | grep -c "$FW" || true)
echo "Remaining references to $FW: $left"
du -sh "$OUT"
