# Privacy

Tessera is private by design. Your data stays on your computer.

**No data collection.** Tessera has no accounts, no analytics, no telemetry and no crash reporting. It doesn't record what you do in the app, and it never uploads your tables, graphs, figures, notes or files.

**No AI.** Tessera doesn't use AI or machine learning, and it doesn't send anything to an AI service. Statistics are computed by R, running inside the app on your computer. The command bar ("Tell Tessera what to do…") works with a fixed set of written rules that run in the app, so what you type is matched locally and goes nowhere.

**Works offline.** Everything works without an internet connection.

**The one network request.** When Tessera starts and once a day after that, it asks GitHub whether a newer version exists. The request contains no information about you, your computer's files or your data. As with any website visit, GitHub can see your IP address. On Windows, if an update is found, it is downloaded from GitHub. You can switch the check off in the ⋯ menu under **Updates**.

**Links.** Links in the app (for example to an R package's website in Acknowledgements) open in your browser only when you click them.

**Your files.** Projects are saved as `.tessera` files wherever you choose. Autosave and settings are kept in the app's own folder on your computer. Nothing is stored anywhere else.

You can check all of this: Tessera is open source, and the code that makes the update check is in [`electron/main.cjs`](electron/main.cjs). For security questions, see [SECURITY.md](SECURITY.md).
