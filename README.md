# Chord Sheet Maker Pro

The finishing app of the Chord Sheet Maker family: fake-book charts, Slash-Rhythm View, playback, print and PDF,
setlists and Road Map (a song's form, with versions for a gig). It runs in the browser with no server:

- https://bandmaverickpro.com/charts/ (with the rest of the family on one address)
- https://quantumq1981.github.io/chord-sheet-maker-pro/ (the same app; songs saved at one address are not at the other)

## How it is built

- The app is `index.html` plus the scripts, styles and icons listed as `PRECACHE` in `sw.js`. That is the one list of
  what ships: `npm run build` copies exactly those files into `dist/`, and GitHub Pages serves `dist/`.
- A new script goes into `PRECACHE` and into `index.html`. The tests fail if one is missing.
- There is no bundler and no framework. `npm ci` brings only the tools below.

## Checks

```bash
npm ci
npm test               # Node's own test runner
npm run lint           # ESLint over the scripts that ship and index.html's own
npm run format:check   # Prettier, tests only
npm run build          # assemble dist/ and check nothing it needs is missing
```

`CLAUDE.md` is the engineering guide, `docs/history/` says how each part was built, and `docs/archive/` holds old reports.
To read a chord chart from a photo or a scanned page, use **Scan** in [Tab Translator Pro](https://bandmaverickpro.com/tabs/),
which sends the chart here.
