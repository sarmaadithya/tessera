# Tessera R engine
# A long-running R process that talks to the app over stdin/stdout.
# Protocol: one JSON object per line.
#   request : {"id": 1, "cmd": "column_test", "args": {...}}
#   response: {"id": 1, "ok": true, "result": {...}}  or  {"id": 1, "ok": false, "error": "..."}
# The first line written on startup is a "ready" message.

# Inside the app bundle, use only the packages shipped with Tessera
if (identical(Sys.getenv("TESSERA_BUNDLED_R"), "1")) .libPaths(.Library)

local({
  if (!requireNamespace("jsonlite", quietly = TRUE)) {
    cat('{"id":null,"ready":false,"error":"The R package jsonlite is not installed. Open R and run: install.packages(\\"jsonlite\\")"}\n')
    flush(stdout())
    quit(save = "no", status = 1)
  }
})

engine_dir <- local({
  # the app says where the engine is (paths with spaces reach R's front end as "~+~")
  e <- Sys.getenv("TESSERA_ENGINE_DIR")
  if (nzchar(e) && file.exists(file.path(e, "analyses.R"))) return(e)
  a <- gsub("~+~", " ", commandArgs(trailingOnly = FALSE), fixed = TRUE)
  f <- sub("^--file=", "", a[grepl("^--file=", a)])
  if (!length(f) && "-f" %in% a) f <- a[which(a == "-f")[1] + 1]
  if (length(f)) dirname(normalizePath(f[1])) else getwd()
})

source(file.path(engine_dir, "analyses.R"), local = FALSE, encoding = "UTF-8")
source(file.path(engine_dir, "analyses2.R"), local = FALSE, encoding = "UTF-8")
source(file.path(engine_dir, "analyses3.R"), local = FALSE, encoding = "UTF-8")
source(file.path(engine_dir, "normality.R"), local = FALSE, encoding = "UTF-8")
source(file.path(engine_dir, "curvefit.R"), local = FALSE, encoding = "UTF-8")
source(file.path(engine_dir, "simulate.R"), local = FALSE, encoding = "UTF-8")

# Replace non-finite numbers with NA so they serialise as null
sanitize <- function(x) {
  if (is.list(x)) return(lapply(x, sanitize))
  if (is.numeric(x)) { x[!is.finite(x)] <- NA; return(x) }
  x
}

send <- function(x) {
  txt <- jsonlite::toJSON(sanitize(x), auto_unbox = TRUE, null = "null", na = "null", digits = NA)
  cat(enc2utf8(as.character(txt)), "\n", sep = "")
  flush(stdout())
}

dispatch <- function(cmd, args) {
  switch(cmd,
    ping        = list(pong = TRUE),
    info        = c(engine_info(), list(r_home = R.home(), lib_paths = .libPaths(), bundled = identical(Sys.getenv("TESSERA_BUNDLED_R"), "1"))),
    describe    = describe_groups(args),
    column_test = column_test(args),
    grouped_test = grouped_test(args),
    xy_test     = xy_test(args),
    contingency_test = contingency_test(args),
    survival_test = survival_test(args),
    nested_test = nested_test(args),
    multivar_test = multivar_test(args),
    outliers    = outliers(args),
    power       = power_calc(args),
    simulate_column = simulate_column(args),
    simulate_xy = simulate_xy(args),
    monte_carlo = monte_carlo(args),
    adjust_p    = adjust_p_list(args),
    run_r       = run_user_r(args),
    palettes    = optional_palettes(),
    stop("Unknown command: ", cmd)
  )
}

send(list(id = NULL, ready = TRUE, r_version = R.version.string))

con <- file("stdin", open = "r", encoding = "UTF-8")
repeat {
  line <- readLines(con, n = 1, warn = FALSE)
  if (length(line) == 0) break
  if (!nzchar(trimws(line))) next
  req <- tryCatch(jsonlite::fromJSON(line, simplifyVector = FALSE), error = function(e) NULL)
  if (is.null(req)) { send(list(id = NULL, ok = FALSE, error = "Could not parse request")); next }
  res <- tryCatch(
    list(id = req$id, ok = TRUE, result = dispatch(req$cmd, req$args)),
    error = function(e) list(id = req$id, ok = FALSE, error = conditionMessage(e))
  )
  send(res)
}
