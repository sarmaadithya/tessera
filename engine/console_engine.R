# Tessera R console
# A second, long-running R process just for the console, so that what people type there never slows down or breaks
# the analyses. Same protocol as engine.R: one JSON object per line on stdin and stdout.
#
# The user's workspace is R's global environment, as in any R console. Everything Tessera needs lives inside the
# local() below, and the tessera_*() functions are attached on the search path, so rm(list = ls()) cannot break it.

if (identical(Sys.getenv("TESSERA_BUNDLED_R"), "1")) .libPaths(.Library)
if (!requireNamespace("jsonlite", quietly = TRUE)) {
  cat('{"id":null,"ready":false,"error":"The R package jsonlite is not installed. Open R and run: install.packages(\\"jsonlite\\")"}\n')
  flush(stdout())
  quit(save = "no", status = 1)
}

local({
  `%||%` <- function(a, b) if (is.null(a)) b else a
  st <- new.env()          # what the app last told us: experiments, data, results, graph settings
  st$key <- NULL
  st$experiments <- list()
  st$current <- NULL
  st$actions <- list()     # changes the tessera_*() functions asked for, applied by the app after each command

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
  vals <- function(v, text) {
    if (isTRUE(text)) vapply(v, function(q) if (is.null(q)) NA_character_ else as.character(q), "")
    else vapply(v, function(q) if (is.null(q)) NA_real_ else as.numeric(q), 0)
  }
  # the app sends each table as named columns (as in code mode); this makes the data frame
  as_df <- function(cols) {
    if (!length(cols)) return(data.frame())
    L <- max(c(0L, vapply(cols, function(c) length(c$values), 1L)))
    d <- lapply(cols, function(c) {
      x <- vals(c$values, c$text); length(x) <- L
      if (isTRUE(c$text)) factor(x, levels = unique(x[!is.na(x)])) else x
    })
    names(d) <- vapply(cols, function(c) as.character(c$name), "")
    as.data.frame(d, check.names = FALSE, stringsAsFactors = FALSE)
  }
  as_long <- function(lg) {
    if (is.null(lg)) return(NULL)
    g <- vals(lg$group, TRUE)
    f <- function(x) { x <- vals(x, TRUE); factor(x, levels = unique(x)) }
    out <- data.frame(group = f(lg$group), value = vals(lg$value, FALSE), row = if (!is.null(lg$row)) f(lg$row) else NA, stringsAsFactors = FALSE)
    if (!is.null(lg$subject)) { out$col <- out$group; out$subject <- f(lg$subject) }  # Two factors tables
    out
  }
  # data frames go back to the app as columns
  df_columns <- function(x) {
    if (is.matrix(x)) x <- as.data.frame(x, stringsAsFactors = FALSE)
    if (is.numeric(x) && is.null(dim(x))) x <- data.frame(value = x)
    if (!is.data.frame(x)) stop("Give a data frame, for example data.frame(Control = c(1, 2, 3), Treated = c(4, 5, 6))", call. = FALSE)
    lapply(names(x), function(n) {
      v <- x[[n]]
      text <- !(is.numeric(v) || is.logical(v))
      list(name = n, text = text, values = if (text) as.list(as.character(v)) else as.list(as.numeric(v)))
    })
  }
  find_exp <- function(experiment) {
    ex <- st$experiments
    if (!length(ex)) stop("There are no experiments open in Tessera", call. = FALSE)
    if (is.null(experiment)) {
      i <- which(vapply(ex, function(e) identical(e$id, st$current), TRUE))
      return(ex[[if (length(i)) i[1] else 1]])
    }
    if (is.numeric(experiment)) {
      if (experiment < 1 || experiment > length(ex)) stop("There are ", length(ex), " experiments; use a number from 1 to ", length(ex), call. = FALSE)
      return(ex[[experiment]])
    }
    nm <- vapply(ex, function(e) e$name, "")
    i <- which(nm == experiment)
    if (!length(i)) i <- which(tolower(nm) == tolower(experiment))
    if (!length(i)) i <- grep(experiment, nm, ignore.case = TRUE, fixed = FALSE)
    if (!length(i)) stop("No experiment called \u201c", experiment, "\u201d. The experiments are: ", paste(nm, collapse = ", "), call. = FALSE)
    ex[[i[1]]]
  }
  queue <- function(a) { st$actions[[length(st$actions) + 1]] <- a; invisible(NULL) }
  # NULL is the experiment on screen when the change is made, so a table made or shown by the same code is meant.
  # A name given by this same code (tessera_new, tessera_rename ...) is not in the list yet, and is passed on as it is.
  exp_ref <- function(experiment) {
    if (is.null(experiment)) return(NULL)
    if (is.character(experiment) && tolower(experiment) %in% tolower(st$made)) return(experiment)
    find_exp(experiment)$id
  }
  exp_said <- function(experiment) {
    if (!is.null(experiment)) return(if (is.character(experiment) && tolower(experiment) %in% tolower(st$made)) experiment else find_exp(experiment)$name)
    if (!is.null(st$showing)) st$showing else find_exp(NULL)$name
  }
  made <- function(name, show = TRUE) { st$made <- c(st$made, name); if (show) st$showing <- name; invisible(NULL) }
  refs <- function(x) if (is.numeric(x)) as.list(as.numeric(x)) else as.list(as.character(x))
  text1 <- function(x, what) { if (missing(x) || length(x) != 1 || is.na(x) || !nzchar(as.character(x))) stop("Give ", what, call. = FALSE); as.character(x) }
  full_path <- function(file) normalizePath(path.expand(file), mustWork = FALSE)
  note <- function(...) { cat(..., "\n", sep = ""); invisible(NULL) }

  # ---- the functions people use in the console (and agents through it)
  api <- new.env()
  api$tessera_experiments <- function() {
    ex <- st$experiments
    if (!length(ex)) return(invisible(data.frame()))
    data.frame(experiment = vapply(ex, function(e) e$name, ""), table = vapply(ex, function(e) e$table %||% e$kind, ""),
               analysis = vapply(ex, function(e) paste(unlist(e$analyses) %||% character(), collapse = "; "), ""),
               current = vapply(ex, function(e) if (identical(e$id, st$current)) "\u2713" else "", ""),
               stringsAsFactors = FALSE)
  }
  api$tessera_data <- function(experiment = NULL, long = FALSE) {
    e <- find_exp(experiment)
    if (isTRUE(long)) { l <- as_long(e$long); if (is.null(l)) stop("This table has no long form; use tessera_data() without long = TRUE", call. = FALSE); return(l) }
    as_df(e$columns)
  }
  api$tessera_results <- function(experiment = NULL) {
    e <- find_exp(experiment)
    r <- e$results %||% list()
    if (!length(r)) { note("\u201c", e$name, "\u201d has no analysis yet. Add one with tessera_analyse(), for example tessera_analyse(\"anova1\")."); return(invisible(list())) }
    structure(r, class = "tessera_results", experiment = e$name)
  }
  api$tessera_graph <- function(..., experiment = NULL) {
    patch <- list(...)
    if (!length(patch)) return(find_exp(experiment)$graph)
    if (is.null(names(patch)) || any(!nzchar(names(patch)))) stop("Name each setting, for example tessera_graph(type = \"box\", yLog = TRUE)", call. = FALSE)
    queue(list(type = "graph", experiment = exp_ref(experiment), patch = patch))
    note("Changing the graph of \u201c", exp_said(experiment), "\u201d: ", paste(names(patch), collapse = ", "))
  }
  api$tessera_analyse <- function(test, ..., experiment = NULL, add = FALSE) {
    if (missing(test)) stop("Say which analysis, for example tessera_analyse(\"anova1\", posthoc = \"tukey\") or tessera_analyse(\"unpaired_t\")", call. = FALSE)
    queue(list(type = "analyse", experiment = exp_ref(experiment), analysis = c(list(test = test), list(...)), add = isTRUE(add)))
    note(if (isTRUE(add)) "Adding" else "Setting", " the analysis of \u201c", exp_said(experiment), "\u201d. Results appear in Tessera; read them with tessera_results().")
  }
  api$tessera_analyze <- api$tessera_analyse
  api$tessera_do <- function(request, experiment = NULL) {
    if (!is.character(request) || !nzchar(request)) stop("Write what to do in words, for example tessera_do(\"box plot, log scale\")", call. = FALSE)
    queue(list(type = "do", experiment = exp_ref(experiment), text = request))
    invisible(NULL)
  }
  api$tessera_select <- function(experiment) {
    nm <- exp_said(experiment)
    queue(list(type = "select", experiment = exp_ref(experiment)))
    st$showing <- nm
    note("Showing \u201c", nm, "\u201d. It will be in d from the next command.")
  }
  api$tessera_new <- function(data, name = NULL, type = NULL) {
    nm <- name %||% deparse(substitute(data))[1]
    queue(list(type = "new", name = nm, table = type, columns = df_columns(data)))
    made(nm)
    note("Creating the experiment \u201c", nm, "\u201d")
  }
  api$tessera_set_data <- function(data, experiment = NULL) {
    queue(list(type = "set_data", experiment = exp_ref(experiment), columns = df_columns(data)))
    note("Replacing the data of \u201c", exp_said(experiment), "\u201d")
  }
  api$tessera_export <- function(file, experiment = NULL, dpi = 300, figure = NULL) {
    f <- full_path(text1(file, "the file, for example tessera_export(\"~/Desktop/graph.pdf\")"))
    ext <- tolower(tools::file_ext(f))
    if (!ext %in% c("pdf", "svg", "png", "tif", "tiff")) stop("Use a file ending in .pdf, .svg, .png or .tiff", call. = FALSE)
    if (!dir.exists(dirname(f))) stop("The folder ", dirname(f), " does not exist", call. = FALSE)
    if (!is.null(figure)) {
      queue(list(type = "export_figure", figure = figure, file = f, format = ext, dpi = dpi))
      return(note("Saving the figure \u201c", figure, "\u201d to ", f))
    }
    queue(list(type = "export", experiment = exp_ref(experiment), file = f, format = ext, dpi = dpi))
    note("Saving the graph of \u201c", exp_said(experiment), "\u201d to ", f)
  }
  api$tessera_export_all <- function(folder, experiments = NULL, formats = "pdf", data = TRUE, r_code = TRUE, statistics = TRUE, dpi = 300) {
    f <- full_path(text1(folder, "the folder, for example tessera_export_all(\"~/Desktop\")"))
    if (!dir.exists(f)) stop("The folder ", f, " does not exist", call. = FALSE)
    formats <- sub("^tif$", "tiff", tolower(formats))
    if (!all(formats %in% c("pdf", "svg", "png", "tiff"))) stop("formats can be \"pdf\", \"svg\", \"png\" and \"tiff\"", call. = FALSE)
    queue(list(type = "export_all", experiments = if (!is.null(experiments)) lapply(experiments, exp_ref), folder = f, formats = as.list(formats), data = isTRUE(data), r_code = isTRUE(r_code), statistics = isTRUE(statistics), dpi = dpi))
    note("Exporting ", if (is.null(experiments)) "all experiments" else paste(length(experiments), "experiments"), " to a new folder in ", f)
  }

  # ---- single values, names, tables
  api$tessera_set_value <- function(value, row, column, experiment = NULL) {
    if (missing(value) || missing(row) || missing(column)) stop("Give the value, the row and the column, for example tessera_set_value(4.2, row = 3, column = \"Control\")", call. = FALSE)
    if (length(value) != 1 || !(is.numeric(value) || is.na(value))) stop("The value must be one number, or NA for an empty cell", call. = FALSE)
    queue(list(type = "set_value", experiment = exp_ref(experiment), value = if (is.na(value)) NULL else as.numeric(value), row = row, column = column))
    invisible(NULL)
  }
  exclude <- function(on) function(row, column = NULL, experiment = NULL) {
    if (missing(row)) stop("Say which row, for example tessera_exclude(3, \"Control\")", call. = FALSE)
    queue(list(type = "exclude", experiment = exp_ref(experiment), rows = refs(row), column = column, on = on))
    invisible(NULL)
  }
  api$tessera_exclude <- exclude(TRUE)
  api$tessera_include <- exclude(FALSE)
  api$tessera_outliers <- function(exclude = FALSE, method = c("rout", "grubbs"), level = NULL, experiment = NULL) {
    method <- match.arg(method)
    queue(list(type = "outliers", experiment = exp_ref(experiment), method = method, level = level %||% (if (method == "rout") 1 else 5), exclude = isTRUE(exclude)))
    invisible(NULL)
  }
  api$tessera_rename <- function(name, column = NULL, experiment = NULL) {
    nm <- text1(name, "the new name, for example tessera_rename(\"Body weight\")")
    queue(list(type = "rename", experiment = exp_ref(experiment), name = nm, column = column))
    if (is.null(column)) made(nm, is.null(experiment))
    invisible(NULL)
  }
  api$tessera_duplicate <- function(name = NULL, experiment = NULL) {
    nm <- name %||% paste0(exp_said(experiment), " (copy)")
    queue(list(type = "duplicate", experiment = exp_ref(experiment), name = nm))
    made(nm)
    note("Copying \u201c", exp_said(experiment), "\u201d")
  }
  api$tessera_delete <- function(experiment = NULL) {
    queue(list(type = "delete", experiment = exp_ref(experiment)))
    note("Tessera asks before it deletes \u201c", exp_said(experiment), "\u201d")
  }
  api$tessera_notes <- function(text = NULL, add = FALSE, experiment = NULL) {
    if (is.null(text)) return(cat(find_exp(experiment)$notes %||% "", "\n", sep = ""))
    queue(list(type = "notes", experiment = exp_ref(experiment), text = paste(text, collapse = "\n"), add = isTRUE(add)))
    invisible(NULL)
  }

  # ---- analyses and several graphs of one table
  api$tessera_remove_analysis <- function(which = 1, experiment = NULL) {
    queue(list(type = "remove_analysis", experiment = exp_ref(experiment), which = as.numeric(which)))
    invisible(NULL)
  }
  api$tessera_add_graph <- function(look = NULL, name = NULL, experiment = NULL) {
    queue(list(type = "add_graph", experiment = exp_ref(experiment), look = look, name = name))
    note("Adding a graph to \u201c", exp_said(experiment), "\u201d")
  }
  api$tessera_show_graph <- function(graph, experiment = NULL) { if (missing(graph)) stop("Say which graph, for example tessera_show_graph(\"Graph 2\")", call. = FALSE); queue(list(type = "show_graph", experiment = exp_ref(experiment), graph = graph)); invisible(NULL) }
  api$tessera_remove_graph <- function(graph, experiment = NULL) { if (missing(graph)) stop("Say which graph, for example tessera_remove_graph(\"Graph 2\")", call. = FALSE); queue(list(type = "remove_graph", experiment = exp_ref(experiment), graph = graph)); invisible(NULL) }

  # ---- calculations: each makes a new table and leaves the old one as it is
  calc <- function(what, experiment, name, ...) {
    queue(c(list(type = "calculate", experiment = exp_ref(experiment), name = name, what = what), list(...)))
    if (!is.null(name)) made(name)
    note("Making a new table from \u201c", exp_said(experiment), "\u201d")
  }
  api$tessera_transform <- function(how = NULL, k = 1, x = NULL, name = NULL, experiment = NULL) {
    if (is.null(how) && is.null(x)) stop("Say how: \"log10\", \"ln\", \"log2\", \"sqrt\", \"reciprocal\", \"square\", \"zscore\", \"times\" or \"plus\" (with k), or a formula such as \"Y * 100 / K\"", call. = FALSE)
    calc("transform", experiment, name, how = how %||% "", k = k, x = x)
  }
  api$tessera_normalize <- function(how = c("0-100", "first", "fraction"), name = NULL, experiment = NULL) calc("normalize", experiment, name, how = match.arg(how))
  api$tessera_normalise <- api$tessera_normalize
  api$tessera_baseline <- function(column = NULL, rows = 1, result = c("subtract", "ratio", "percent"), name = NULL, experiment = NULL) calc("baseline", experiment, name, column = column, rows = rows, result = match.arg(result))
  api$tessera_curve <- function(how = c("smooth", "derivative", "integral"), k = 2, name = NULL, experiment = NULL) calc("curve", experiment, name, how = match.arg(how), k = k)
  api$tessera_transpose <- function(name = NULL, experiment = NULL) calc("transpose", experiment, name)

  # ---- figures and the project
  api$tessera_figure <- function(experiments, name = NULL, columns = 2, width = NULL, height = NULL, add_to = NULL) {
    if (missing(experiments)) stop("Say which experiments, for example tessera_figure(c(\"Weights\", \"Survival\"), columns = 2)", call. = FALSE)
    queue(list(type = "figure", experiments = lapply(experiments, exp_ref), name = name, columns = columns, width = width, height = height, add_to = add_to))
    note(if (is.null(add_to)) "Making a figure with " else "Adding to the figure: ", length(experiments), if (length(experiments) == 1) " graph" else " graphs")
  }
  api$tessera_save <- function(file = NULL) {
    f <- if (!is.null(file)) { f <- full_path(file); if (!grepl("[.]tessera$", f, ignore.case = TRUE)) paste0(f, ".tessera") else f }
    queue(list(type = "save", file = f)); invisible(NULL)
  }
  api$tessera_open <- function(file) { queue(list(type = "open", file = full_path(text1(file, "the project file")))); invisible(NULL) }
  api$tessera_undo <- function() { queue(list(type = "undo")); invisible(NULL) }
  api$tessera_redo <- function() { queue(list(type = "redo")); invisible(NULL) }
  api$tessera_help <- function() {
    cat(paste0(
      "Your data\n",
      "  d                         the experiment on screen, as a data frame\n",
      "  long                      the same in long form (group, value), for column and grouped tables\n",
      "  experiments               every experiment, by name: experiments[[\"Weights\"]]\n",
      "  tessera_experiments()     list the experiments\n",
      "  tessera_data(\"name\")       one experiment's data (long = TRUE for long form)\n",
      "  tessera_results()         the results of its analyses\n",
      "\nChange Tessera\n",
      "  tessera_do(\"box plot, log scale\")         anything you could type in the command bar\n",
      "  tessera_graph(type = \"bar\", yLog = TRUE)   change graph settings (tessera_graph() lists them)\n",
      "  tessera_analyse(\"anova1\", posthoc = \"tukey\")  choose the analysis\n",
      "  tessera_new(df, \"My experiment\")          a new experiment from a data frame\n",
      "  tessera_undo(), tessera_redo()\n",
      "\nExperiments and their data\n",
      "  tessera_select(\"name\")                    show another experiment\n",
      "  tessera_rename(\"Body weight\")             rename it, or a group: tessera_rename(\"KO\", column = \"Knockout\")\n",
      "  tessera_duplicate(), tessera_delete()     copy or delete it (Tessera asks before deleting)\n",
      "  tessera_set_data(df)                      replace the data on screen\n",
      "  tessera_set_value(4.2, row = 3, column = \"Control\")  change one value (NA empties it)\n",
      "  tessera_exclude(3, \"Control\")             leave a value out; tessera_include() brings it back\n",
      "  tessera_outliers()                        find outliers (exclude = TRUE leaves them out)\n",
      "  tessera_notes(\"Batch 2\", add = TRUE)      write in the notes\n",
      "\nNew tables made from this one\n",
      "  tessera_transform(\"log10\")                or a formula: tessera_transform(\"Y * 100 / K\", k = 5)\n",
      "  tessera_normalize(), tessera_baseline(), tessera_curve(\"smooth\"), tessera_transpose()\n",
      "\nSeveral analyses and graphs\n",
      "  tessera_analyse(\"normality\", add = TRUE)   add an analysis; tessera_remove_analysis(2) removes the second\n",
      "  tessera_add_graph(\"box plot\")             another graph of the same data\n",
      "  tessera_show_graph(\"Graph 1\"), tessera_remove_graph(\"Graph 2\")\n",
      "\nFigures, exports and the project\n",
      "  tessera_figure(c(\"Weights\", \"Survival\"), columns = 2)   put graphs together in a figure\n",
      "  tessera_export(\"~/Desktop/graph.pdf\")     save the graph (pdf, svg, png, tiff), or figure = \"Figure 1\"\n",
      "  tessera_export_all(\"~/Desktop\")           graphs, data, R code and statistics of all experiments\n",
      "  tessera_save(), tessera_open(\"file.tessera\")\n",
      "\nEvery change appears in Tessera straight away and can be undone with \u2318Z (Ctrl+Z on Windows).\n"))
    invisible(NULL)
  }
  attach(api, name = "tessera", warn.conflicts = FALSE)
  registerS3method("print", "tessera_results", function(x, ...) {
    cat("Results for \u201c", attr(x, "experiment"), "\u201d\n", sep = "")
    fp <- function(p) if (is.null(p) || is.na(p)) "" else if (p < 0.0001) "< 0.0001" else format(signif(p, 3))
    for (r in unclass(x)) {
      cat("\n", r$label %||% "Analysis", "\n", sep = "")
      if (!is.null(r$error)) { cat("  Error: ", r$error, "\n", sep = ""); next }
      res <- r$result
      if (is.null(res)) { cat("  (still running, or no result yet)\n"); next }
      s <- res$summary
      if (is.list(s) && !is.null(s$p)) {
        df <- paste(c(s$df1, s$df2), collapse = ", ")
        cat("  ", if (!is.null(s$stat_name)) paste0(s$stat_name, " = ", format(signif(s$stat, 4)), if (nzchar(df)) paste0(" (df ", df, ")") else "", ", ") else "",
            "P = ", fp(s$p), if (!is.null(s$effect)) paste0(", ", s$effect_name, " = ", format(signif(s$effect, 3))) else "", "\n", sep = "")
      }
      cmp <- res$comparisons
      if (is.list(cmp) && length(cmp)) {
        tab <- data.frame(comparison = vapply(cmp, function(c) paste(c$a %||% "", "vs", c$b %||% ""), ""),
                          difference = vapply(cmp, function(c) as.numeric(c$diff %||% NA), 0),
                          ci_low = vapply(cmp, function(c) as.numeric(c$ci_low %||% NA), 0),
                          ci_high = vapply(cmp, function(c) as.numeric(c$ci_high %||% NA), 0),
                          P = vapply(cmp, function(c) fp(c$p_adj %||% c$p), ""), check.names = FALSE)
        if (any(nzchar(vapply(cmp, function(c) as.character(c$within %||% ""), "")))) tab <- cbind(within = vapply(cmp, function(c) as.character(c$within %||% ""), ""), tab)
        out <- utils::capture.output(print(tab, digits = 4, row.names = FALSE))
        cat(paste0("  ", head(out, 31)), sep = "\n")
        if (length(out) > 31) cat("  \u2026 ", nrow(tab) - 30, " more rows\n", sep = "")
      }
      if (!(is.list(s) && !is.null(s$p)) && !(is.list(cmp) && length(cmp))) {
        flat <- res[vapply(res, function(v) (is.numeric(v) || is.character(v) || is.logical(v)) && length(v) == 1, TRUE)]
        flat <- flat[setdiff(names(flat), c("kind", "rcode", "test", "test_label"))]
        for (n in names(flat)) cat("  ", n, ": ", format(flat[[n]], digits = 4), "\n", sep = "")
      }
    }
    cat("\nEverything is in the list this returns, e.g. r <- tessera_results(); str(r[[1]]$result)\n")
    invisible(x)
  }, envir = baseenv())

  # ---- the app's state, sent with each command
  take_state <- function(s) {
    if (is.null(s)) return()
    st$current <- s$current
    if (!is.null(s$experiments)) {
      old <- st$experiments
      names(old) <- vapply(old, function(e) e$id, "")
      st$experiments <- lapply(s$experiments, function(e) {
        # columns are only sent when the data changed; otherwise keep what we had
        if (is.null(e$columns) && !is.null(old[[e$id]])) { e$columns <- old[[e$id]]$columns; e$long <- old[[e$id]]$long }
        e
      })
    }
    if (!identical(s$key, st$key)) {
      st$key <- s$key
      ex <- st$experiments
      if (length(ex)) {
        all <- lapply(ex, function(e) as_df(e$columns))
        names(all) <- make.unique(vapply(ex, function(e) e$name, ""))
        assign("experiments", all, envir = globalenv())
        cur <- find_exp(NULL)
        assign("d", as_df(cur$columns), envir = globalenv())
        l <- as_long(cur$long)
        if (!is.null(l)) assign("long", l, envir = globalenv()) else if (exists("long", envir = globalenv(), inherits = FALSE)) rm("long", envir = globalenv())
      }
    }
  }

  evaluate <- function(args) {
    take_state(args$state)
    st$actions <- list(); st$made <- character(); st$showing <- NULL
    code <- args$code %||% ""
    exprs <- tryCatch(parse(text = code, keep.source = FALSE), error = function(e) e)
    if (inherits(exprs, "error")) {
      msg <- conditionMessage(exprs)
      if (grepl("unexpected end of input|unexpected end of line|INCOMPLETE_STRING|unexpected INCOMPLETE", msg)) return(list(incomplete = TRUE))
      return(list(output = "", error = sub("^<text>:", "", msg), image = NULL, actions = list()))
    }
    png_file <- tempfile(fileext = ".png")
    wi <- as.numeric(args$width %||% 6.5); hi <- as.numeric(args$height %||% 4.5); res <- 144
    grDevices::png(png_file, width = round(wi * res), height = round(hi * res), res = res)
    dev <- grDevices::dev.cur()
    setTimeLimit(elapsed = as.numeric(args$timeout %||% 600), transient = TRUE)
    on.exit(setTimeLimit(elapsed = Inf), add = TRUE)
    err <- NULL; warns <- character()
    out <- utils::capture.output({
      r <- tryCatch(withCallingHandlers({
        for (e in exprs) {
          v <- withVisible(eval(e, globalenv()))
          if (v$visible) print(v$value)
        }
        NULL
      },
      warning = function(w) { if (!grepl("built under R version", conditionMessage(w))) warns <<- c(warns, conditionMessage(w)); invokeRestart("muffleWarning") },
      message = function(m) { cat(conditionMessage(m)); invokeRestart("muffleMessage") }),
      error = function(e) {
        call <- conditionCall(e)
        cl <- if (!is.null(call) && !identical(deparse(call)[1], "eval(e, globalenv())")) paste0("in ", deparse(call)[1], ": ") else ""
        paste0(cl, conditionMessage(e))
      })
      if (is.character(r)) err <- r
    }, type = "output")
    if (length(warns)) out <- c(out, if (length(warns) == 1) paste("Warning:", warns) else c("Warnings:", paste0(seq_along(warns), ": ", warns)))
    if (dev %in% grDevices::dev.list()) grDevices::dev.off(dev)
    img <- NULL
    if (file.exists(png_file) && file.info(png_file)$size > 1500) img <- jsonlite::base64_enc(readBin(png_file, "raw", file.info(png_file)$size))
    unlink(png_file)
    list(output = paste(out, collapse = "\n"), error = err, image = img, actions = st$actions)
  }

  # names for Tab completion, using R's own completion code
  complete <- function(args) {
    line <- args$line %||% ""
    out <- tryCatch({
      utils:::.assignLinebuffer(line); utils:::.assignEnd(nchar(line))
      token <- utils:::.guessTokenFromLine()
      utils:::.completeToken()
      list(token = token, completions = head(utils:::.retrieveCompletions(), 60))
    }, error = function(e) list(token = "", completions = character()))
    out
  }

  dispatch <- function(cmd, args) {
    switch(cmd,
      ping = list(pong = TRUE),
      console_eval = evaluate(args),
      console_complete = complete(args),
      console_vars = {
        nm <- ls(globalenv())
        lapply(nm, function(n) { v <- get(n, envir = globalenv()); list(name = n, what = paste(class(v), collapse = "/"), size = if (is.data.frame(v)) paste(nrow(v), "\u00d7", ncol(v)) else length(v)) })
      },
      stop("Unknown command: ", cmd))
  }

  send(list(id = NULL, ready = TRUE, r_version = R.version.string))
  con <- file("stdin", open = "r", encoding = "UTF-8")
  repeat {
    line <- readLines(con, n = 1, warn = FALSE)
    if (length(line) == 0) break
    if (!nzchar(trimws(line))) next
    req <- tryCatch(jsonlite::fromJSON(line, simplifyVector = FALSE), error = function(e) NULL)
    if (is.null(req)) { send(list(id = NULL, ok = FALSE, error = "Could not parse request")); next }
    res <- tryCatch(list(id = req$id, ok = TRUE, result = dispatch(req$cmd, req$args)),
                    error = function(e) list(id = req$id, ok = FALSE, error = conditionMessage(e)))
    send(res)
  }
})
