# Contributing to Tessera

Thank you for helping. Tessera is used for real research, so correctness comes first, then ease of use.

## Reporting a problem

Open an issue with:

- what you did, what you expected, and what happened;
- your Tessera version (**Tessera → About Tessera** on a Mac, **File → About Tessera** on Windows and Linux) and operating system;
- for a statistics result that looks wrong: the data (or a small example that shows the problem), and the result you expected, with where it came from (R code, another program, a paper).

Please don't post unpublished research data you can't share. A made-up example with the same layout works just as well.

## Suggesting a feature

Open an issue describing the problem it would solve and how you work today. A screenshot or sketch of the table and the graph you have in mind helps a lot.

## Pull requests

1. Fork the repository and create a branch from `main`.
2. Set up as in [docs/BUILDING.md](docs/BUILDING.md): `npm install`, then `npm run dev`.
3. Make your change, with tests:
   - **A new or changed analysis:** add a check to `tests/engine.test.mjs` comparing the result with plain R or a published reference value.
   - **Interface logic:** add a vitest test in `tests/`.
4. Run `npm test` and `npx tsc --noEmit`. Both must pass.
5. Open the pull request with a short description of what changed and why, and screenshots for anything visible.

By contributing you agree that your contribution is licensed under the GPL-3.0-or-later, like the rest of Tessera.

## Guidelines

- **User-friendly first.** Use plain words in the interface (no jargon without an explanation), and suggest rather than decide. Never run an analysis the user didn't choose.
- **Show the R.** Every analysis returns the R code that reproduces it (`rcode`).
- **Everything editable.** What appears on a graph or figure should be clickable, movable and exportable.
- **No surprises in results.** If an assumption is badly violated, say so in the result (as the sphericity and residual-normality checks do) rather than silently choosing another test.
- **Code style.** TypeScript strict mode, React function components, and short comments that say *why*. The R engine uses base R where it can; add a package dependency only when it is clearly worth it, and add it to the three bundling scripts in `scripts/`.

## Code of conduct

This project follows the [code of conduct](CODE_OF_CONDUCT.md). Be kind and constructive.
