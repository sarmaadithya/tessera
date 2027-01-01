# Privacy

Tessera is private by design. We collect nothing, and your data stays on your computer, unless you connect an AI agent yourself.

**No data collection.** Tessera has no accounts, no analytics, no telemetry and no crash reporting. It doesn't record what you do in the app, and it never uploads your tables, graphs, figures, notes or files.

**No AI service.** Tessera doesn't send anything to an AI service. Statistics are computed by R, running inside the app on your computer. The command bar ("Tell Tessera what to do…") works with a fixed set of written rules that run in the app, so what you type is matched locally and goes nowhere.

**Voice control (a trial).** You can speak to Tessera instead of typing. This uses a small speech recognition model, which is a form of AI, that ships inside the app and runs on your computer.

- The microphone is only on after you click **Speak** or press its shortcut. The button is red while Tessera listens. It switches off when you say "stop", press Esc, or haven't spoken for a minute.
- The sound is turned into words in the computer's memory and then dropped. Neither the sound nor the words are saved or sent anywhere. Voice control works without internet.
- While it listens, it hears everyone in the room. Only use it where that is all right.
- You can hide the button in the ⋯ menu under **Voice control**, and refuse the microphone in the settings of your computer.

**The optional agent connection.** You can let an AI assistant that you already use on your computer (for example Claude Desktop or the ChatGPT desktop app) work in Tessera. This is off until you switch it on (**Connect an agent**, in the console or the ⋯ menu), and you can switch it off again at any time. While it is on:

- Tessera opens a connection that only programs on your own computer can reach (address 127.0.0.1), and only with a secret key that Tessera makes for you. Web pages cannot use it.
- An agent you connect can read your experiments, data and results, run R code in the console (which, like any R, can read and write files on your computer), and change graphs and analyses. Everything it does is shown in the console, and you can undo its changes.
- With a service such as Claude or ChatGPT, whatever the agent reads is sent to the company that runs it, under that company's terms. Tessera itself still sends nothing. Only connect an agent you would trust with your data.
- An agent that runs entirely on your own computer, with a local AI model, can keep your data there. Check this with the maker of the agent: Tessera cannot see or control what an agent does with what it reads.

The R console itself is part of Tessera and runs on your computer; what you type there goes nowhere.

**Works offline.** Everything works without an internet connection.

**The one network request.** When Tessera starts and once a day after that, it asks GitHub whether a newer version exists. The request contains no information about you, your computer's files or your data. As with any website visit, GitHub can see your IP address. If you choose to update, the new version is downloaded from GitHub. You can switch the check off in the ⋯ menu under **Updates**.

**Links.** Links in the app (for example to an R package's website in Acknowledgements) open in your browser only when you click them.

**Your files.** Projects are saved as `.tessera` files wherever you choose. Autosave and settings are kept in the app's own folder on your computer. Nothing is stored anywhere else.

You can check all of this: Tessera is open source. The code that makes the update check is in [`electron/main.cjs`](electron/main.cjs), voice control is in [`electron/voice.cjs`](electron/voice.cjs) and [`src/voice`](src/voice), and the agent connection is in [`electron/agent.cjs`](electron/agent.cjs). For security questions, see [SECURITY.md](SECURITY.md).
