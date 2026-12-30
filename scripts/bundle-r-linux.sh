#!/bin/bash
# Builds build/R-linux: a portable R for Linux (x86_64) plus the packages Tessera needs, which electron-builder places
# at resources/R in the AppImage and the .deb. Runs on Linux and installs nothing on this machine.
#
# R comes from Posit's portable builds (https://github.com/rstudio/r-builds): compiled for glibc 2.28, with the
# libraries it uses beside it, so it runs on distributions from about 2018 on. The packages are Posit Package Manager's
# binaries for the same baseline. Needs curl and tar.
#
# Usage: bash scripts/bundle-r-linux.sh [R version]      e.g. bash scripts/bundle-r-linux.sh 4.5.0
set -euo pipefail

VER="${1:-4.5.0}"
BASE=manylinux_2_28
PKGS="jsonlite survival lme4 lmerTest emmeans ggplot2"
REPO="https://packagemanager.posit.co/cran/__linux__/$BASE/latest"
OUT="$(cd "$(dirname "$0")/.." && pwd)/build/R-linux"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT

echo "R $VER for Linux ($BASE)"
curl -fSL -o "$TMP/r.tgz" "https://cdn.posit.co/r/$BASE/R-$VER-$BASE.tar.gz"
tar -xzf "$TMP/r.tgz" -C "$TMP"
rm -rf "$OUT"; mkdir -p "$(dirname "$OUT")"
cp -a "$TMP/$VER/lib/R" "$OUT"

# the packages Tessera uses and everything they import, into the bundle's own library
# (the repository hands out binaries only to a client that says which R it runs)
env -u R_HOME R_LIBS= R_LIBS_USER= R_LIBS_SITE= PKGS="$PKGS" REPO="$REPO" "$OUT/bin/R" --vanilla --no-echo -e '
  options(repos = c(CRAN = Sys.getenv("REPO")), HTTPUserAgent = sprintf("R/%s R (%s)", getRversion(), paste(getRversion(), R.version$platform, R.version$arch, R.version$os)), timeout = 600)
  .libPaths(.Library); need <- strsplit(Sys.getenv("PKGS"), " ")[[1]]
  ap <- available.packages()
  deps <- unique(c(need, unlist(tools::package_dependencies(need, db = ap, recursive = TRUE, which = c("Depends", "Imports")))))
  get <- setdiff(intersect(deps, rownames(ap)), rownames(installed.packages(.Library)))
  install.packages(get, lib = .Library, dependencies = FALSE)
  lib <- installed.packages(.Library); miss <- setdiff(deps, rownames(lib)); if (length(miss)) stop("not installed: ", paste(miss, collapse = ", "))
  # tcltk needs a display and Tcl/Tk
  keep <- union(deps, rownames(lib)[lib[, "Priority"] %in% c("base", "recommended")])
  unlink(file.path(.Library, setdiff(c(setdiff(rownames(lib), keep), "tcltk", "translations"), "")), recursive = TRUE)
  cat("Packages added:", length(get), "\n")'

# without manuals, headers, tests and translations
rm -rf "$OUT/doc/manual" "$OUT/doc/html" "$OUT/tests" "$OUT/include" "$OUT/share/locale"
for d in doc html tests include; do find "$OUT/library" -mindepth 2 -maxdepth 2 -type d -name "$d" -exec rm -rf {} +; done

# only R's own libraries are looked for, not what this computer or the user's has in /usr/local/lib or Java
cat > "$OUT/etc/ldpaths" <<'L'
LD_LIBRARY_PATH="${R_HOME}/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
export LD_LIBRARY_PATH
L
# sed is in /bin on older Debian and Ubuntu, and small installations have no "which", without which R does not start
sed -i 's#^SED=/usr/bin/sed#SED=sed#' "$OUT/bin/R"
cat >> "$OUT/library/base/R/Rprofile" <<'P'

if (!file.exists("/usr/bin/which")) Sys.which <- function(names) {
  dirs <- strsplit(Sys.getenv("PATH"), ":", fixed = TRUE)[[1L]]
  res <- vapply(names, function(n) {
    if (is.na(n) || !nzchar(n)) return("")
    f <- if (grepl("/", n, fixed = TRUE)) n else file.path(dirs, n)
    f <- f[file.access(f, 1L) == 0L & !dir.exists(f)]
    if (length(f)) f[1L] else ""
  }, "")
  names(res) <- names
  res
}
P
# several packages bring the same copy of OpenBLAS: keep one, and links to it
declare -A SEEN
while IFS= read -r -d '' f; do
  h="$(sha256sum "$f" | cut -d' ' -f1)"
  if [ -n "${SEEN[$h]:-}" ]; then ln -sf "$(realpath --relative-to="$(dirname "$f")" "${SEEN[$h]}")" "$f"; else SEEN[$h]="$f"; fi
done < <(find "$OUT" -path '*/.libs/*' -type f -size +100k -print0 | sort -z)

# licence of every bundled package (R itself: GPL-2 | GPL-3, see COPYING) and the libraries R uses
"$OUT/bin/R" --vanilla --no-echo -e '
  ip <- installed.packages(.Library, fields = "License")
  libs <- sort(unique(sub("-[0-9a-f]{8}", "", list.files(R.home(), pattern = "[.]so[.0-9]*$", recursive = TRUE, all.files = TRUE)[grepl("[.]libs/", list.files(R.home(), pattern = "[.]so[.0-9]*$", recursive = TRUE, all.files = TRUE))])))
  writeLines(c("R packages bundled with Tessera (name, version, licence).", "Each package keeps its own licence; full texts are in R/share/licenses and in each package folder.", "",
    sort(sprintf("%-16s %-10s %s", ip[, "Package"], ip[, "Version"], ip[, "License"])), "",
    "Libraries that come with this build of R (from AlmaLinux 8, by way of https://github.com/rstudio/r-builds),", "each under its own free licence:", "", unique(basename(libs))),
    file.path(R.home(), "R-PACKAGE-LICENSES.txt"))'
du -sh "$OUT"; echo "Done: $OUT"
