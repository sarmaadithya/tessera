# Security

Tessera runs on your computer and does not send your data anywhere. It has no accounts, no telemetry, no built-in AI and no cloud features. Its R engine runs locally. See [PRIVACY.md](PRIVACY.md).

**Opening projects from other people.** A `.tessera` file can carry model formulas and custom curve equations, which R evaluates. Tessera only lets these use arithmetic, model terms and maths functions (log, exp, sqrt, …), so a file cannot use them to run other code. R code saved in a project's code boxes only runs when you click **Run**. Read it first if the project isn't yours.

**The agent connection** is off unless you switch it on. When on, it listens only on 127.0.0.1, needs a random key for every request, and refuses requests from web pages. An agent that connects can do what you can do in the R console, including reading and writing files, so only connect agents you trust. **Make a new key** shuts out any program that has the old one.

## Reporting a vulnerability

Please **don't** open a public issue. Use GitHub's private reporting instead: **Security → Report a vulnerability** on the repository page. Include the version, your operating system, and steps or a file that reproduce the problem. You'll get a reply as soon as possible, and credit in the release notes if you'd like.

Things worth reporting include a `.tessera` file or an imported spreadsheet that runs code or reads files when opened, and anything that sends data off the computer.

## Supported versions

Security fixes go into the latest release. Installed copies look for new releases on GitHub (once a day; Windows installs them on restart, macOS shows a download link). The check is a plain request to the GitHub releases page. It sends nothing about you or your data (GitHub sees your IP address, as with any web request), and it can be switched off in the ⋯ menu. See [PRIVACY.md](PRIVACY.md).

## Network use

Tessera works offline. Its only network request is the update check described above. Analyses run in the bundled R on your computer, and the command bar is rule-based: nothing you type or open leaves your computer.
