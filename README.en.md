# Cijian · 词笺

[简体中文](README.md)

Cijian is a Windows desktop notebook for English and German. Save material as you read or study, then find it again by language, entry type, or keyword.

![Cijian's language shelves with sample entries](docs/screenshots/library.png)

## Features

- Save words, phrases, sentences, and articles with Chinese meanings, parts of speech, notes, and tags.
- Switch between the English and German shelves. Search text, meanings, notes, or tags. Words are sorted A–Z, and other entries are sorted by most recent save.
- Write and search offline. Use the optional lookup button to fetch translations and part-of-speech information online.
- Pin the window above others while you read and take notes.

| German shelf | Entry editor |
| --- | --- |
| ![Filtering the German shelf to words](docs/screenshots/german-shelf.png) | ![Editing an entry with a meaning, part of speech, and example note](docs/screenshots/entry-editor.png) |

All entries and notes in the screenshots were written for the demo. The app interface is in Simplified Chinese.

## Run and build

Install Node.js and npm on Windows, then run:

```sh
git clone https://github.com/JoY-423/cijian.git
cd cijian
npm ci
npm start
```

Use `npm test` to run the automated checks and `npm run package` to build a Windows NSIS installer in `dist/`.

## Data and privacy

Entries are saved in `lingua-shelf-data.json` inside Electron's `userData` directory. Back up this JSON separately before moving to another computer. Manual editing and search run locally without an account.

When you click the lookup button, Cijian sends the current query text to a third-party dictionary or translation service. Enter meanings manually for material you want to keep local. This public repository contains the app source, tests, and demo screenshots.

## License

[MIT](LICENSE)
