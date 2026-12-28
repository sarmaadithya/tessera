#!/bin/bash
# Builds build/R-win: a portable R for Windows plus the packages Tessera needs, which electron-builder places at
# resources/R in the Windows installer. Runs on macOS or Linux (it unpacks the official CRAN installer; nothing is
# installed on this machine) and needs R (to work out package dependencies), curl, unzip and innoextract
# (macOS: brew install innoextract; Debian/Ubuntu: apt install innoextract).
#
# Usage: bash scripts/bundle-r-win.sh [R version]      e.g. bash scripts/bundle-r-win.sh 4.6.2
set -euo pipefail

CRAN=https://cloud.r-project.org
PKGS="jsonlite survival lme4 lmerTest emmeans ggplot2"
VER="${1:-}"
OUT="$(cd "$(dirname "$0")/.." && pwd)/build/R-win"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT

for tool in Rscript curl unzip innoextract; do command -v "$tool" >/dev/null || { echo "Needs $tool" >&2; exit 1; }; done

# 1. the R for Windows installer from CRAN (latest release unless a version is given)
if [ -z "$VER" ]; then
  VER="$(curl -fsSL "$CRAN/bin/windows/base/" | grep -oE 'R-[0-9]+\.[0-9]+\.[0-9]+-win\.exe' | head -1 | sed -E 's/R-(.*)-win\.exe/\1/')"
fi
MINOR="${VER%.*}"
EXE="R-$VER-win.exe"
echo "R $VER for Windows"
curl -fSL -o "$TMP/$EXE" "$CRAN/bin/windows/base/$EXE" 2>/dev/null || curl -fSL -o "$TMP/$EXE" "$CRAN/bin/windows/base/old/$VER/$EXE"

# 2. unpack only the 64-bit R (the installer's "app" files), without manuals and translations
innoextract --silent --output-dir "$TMP/x" "$TMP/$EXE"
rm -rf "$OUT"; mkdir -p "$OUT"
cp -R "$TMP/x/app/." "$OUT/"
rm -rf "$OUT/doc/manual" "$OUT/doc/html" "$OUT/Tcl" "$OUT/tests" "$OUT/include" "$OUT/share/locale" 2>/dev/null || true

# 3. the packages Tessera uses and everything they import, as Windows binaries for this R version
#    (packages that come with R, such as MASS and Matrix, are already in the library and are skipped)
OUT="$OUT" TMP="$TMP" PKGS="$PKGS" MINOR="$MINOR" CRAN="$CRAN" Rscript --vanilla -e '
  repo <- sprintf("%s/bin/windows/contrib/%s", Sys.getenv("CRAN"), Sys.getenv("MINOR"))
  ap <- available.packages(contriburl = repo, type = "win.binary")
  need <- strsplit(Sys.getenv("PKGS"), " ")[[1]]
  deps <- unique(c(need, unlist(tools::package_dependencies(need, db = ap, recursive = TRUE, which = c("Depends", "Imports", "LinkingTo")))))
  have <- list.files(file.path(Sys.getenv("OUT"), "library"))
  get <- setdiff(intersect(deps, rownames(ap)), have)
  writeLines(sprintf("%s/%s_%s.zip", repo, get, ap[get, "Version"]), file.path(Sys.getenv("TMP"), "urls.txt"))'
while read -r url; do
  f="$TMP/$(basename "$url")"
  curl -fsSL -o "$f" "$url"
  unzip -q -o "$f" -d "$OUT/library"
done < "$TMP/urls.txt"
echo "Packages added: $(wc -l < "$TMP/urls.txt" | tr -d ' ')"

# 4. licence of every bundled package (R itself: GPL-2 | GPL-3, see $OUT/COPYING)
OUT="$OUT" Rscript --vanilla -e '
  lib <- file.path(Sys.getenv("OUT"), "library")
  rows <- vapply(list.files(lib), function(p) { d <- read.dcf(file.path(lib, p, "DESCRIPTION"), fields = c("Package", "Version", "License"))
    sprintf("%-16s %-10s %s", d[1, 1], d[1, 2], d[1, 3]) }, "")
  writeLines(c("R packages bundled with Tessera (name, version, licence).", "Each package keeps its own licence; full texts are in R/share/licenses and in each package folder.", "", sort(rows)),
             file.path(Sys.getenv("OUT"), "R-PACKAGE-LICENSES.txt"))'
echo "Done: $OUT"
