<p align="center"><img src="icons/icon128.png" width="96" alt="Bookmark Find"></p>

# Bookmark Find · 书签快搜

[:cn: 中文文档](README_CN.md)

> 837 bookmarks and you still can't find the one you want?
> Hit `⌘⇧K` and type the few words you remember.

<p align="center">
  <img src="assets/promo/pain.png" width="300" alt="837 bookmarks, none of them findable">
  <img src="assets/promo/solution.png" width="300" alt="Press ⌘⇧K and search">
</p>

Browsers are built for saving bookmarks, not finding them. The more you save and the deeper the folders go, the more often you end up searching the web for a page you already bookmarked.

**Bookmark Find** is a Chrome / Edge / Brave extension. Press the shortcut, type any part of a title, folder name or URL, and hit Enter. Everything stays on your machine: no network requests, and only one permission — `bookmarks`.

## Features

- **Search title, folder and URL together** — use whichever one you remember.
- **Strict field priority** — title beats folder beats URL. An exact folder match never outranks a title match.
- **Multiple keywords** — space-separated, every term must match. e.g. `css layout`, `frontend performance`.
- **Usage boost** — frequently or recently opened bookmarks rise, but the boost is capped and never crosses a field tier.
- **Empty search is useful** — shows the 100 most recent bookmarks or recently opened ones.
- **Search history** — keeps the last 6 searches as one-click chips.
- **Bilingual UI** — follows your browser language; switch between 中 / EN in the popup.
- **Keyboard-first** — `↑` `↓` to select, `Enter` to open, `Esc` to clear / close.
- **Live updates** — the list refreshes when bookmarks are added, moved or removed.
- **Local only** — no network requests, no analytics, no ad SDKs, no bookmark upload.

<p align="center">
  <img src="assets/promo/popup.png" width="560" alt="Bookmark Find popup">
</p>

## Install (developer mode)

1. Download or clone this repository.
2. Open `chrome://extensions/` (Edge: `edge://extensions/`, Brave: `brave://extensions/`).
3. Turn on **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select this repository folder.
5. Open the puzzle menu in the toolbar and pin **Bookmark Find**.

<p align="center">
  <img src="assets/promo/install.png" width="300" alt="Four steps, 30 seconds">
</p>

Open it with:

- the toolbar icon, or
- `⌘⇧K` on macOS / `Ctrl+Shift+K` on Windows and Linux.

Change the shortcut at `chrome://extensions/shortcuts`.

> Works in Chrome, Edge, Brave and other Chromium-based browsers. Firefox needs a separate build; Safari does not support this extension model; mobile browsers are not supported.

## Usage

| What you remember | Type |
|---|---|
| "CSS layout" in the title | `css layout` |
| It lives under "Tech / Frontend" | `frontend` |
| The URL is github.com | `github` |
| Both the title and folder | `react frontend` (space = AND) |
| Nothing at all | just open it and browse recent |

Before: open the bookmarks bar → dig through folders → give up → search the web again.

Now: `⌘⇧K` → a few letters → `Enter`.

<p align="center">
  <img src="assets/promo/compare.png" width="300" alt="Three steps before, one step now">
</p>

## Scoring

Field priority is strict: a title hit always outranks a folder-only or URL-only hit, even if the title match is a loose subsequence and the folder name is an exact match.

```
Title tier 3  >  Folder tier 2  >  URL tier 1
```

Each tier is 1000 points; within a tier the raw field score is normalized. Within a field:

```
exact match > prefix > word boundary > substring > subsequence
```

Usage boost only reorders results inside the same tier:

- opens: `log1p(opens) × 110`
- recency: `160 × e^(-days / 14)`, valid for 90 days
- total boost capped at 520, below the 1000-point tier gap.

Multiple space-separated terms must all match; their scores are summed.

## Privacy

- The only permission is `bookmarks`, used to read the bookmark tree.
- Bookmarks, search history and open counts stay on your device:
  - bookmarks come from `chrome.bookmarks.getTree()`;
  - history and usage stats live in the extension's own `localStorage`.
- There is no `fetch`, `XMLHttpRequest` or WebSocket call in the code.
- No analytics, ads or profiling.
- Uninstalling the extension removes its local history and usage data.

## Project layout

| File | Purpose |
|------|---------|
| `manifest.json` | Extension manifest; only the `bookmarks` permission |
| `popup.html` / `popup.css` | Popup UI and bilingual copy |
| `popup.js` | Bookmark loading, rendering, keyboard/mouse, history, change listeners |
| `search-core.js` | Pure indexing and scoring logic (no DOM, unit-testable) |
| `test-core.js` | Search logic tests: `node test-core.js` |
| `tools/make-icons.py` | Generate icons: `python3 tools/make-icons.py` |
| `tools/build.sh` | Build `.crx` / `.zip`: `bash tools/build.sh` |
| `assets/promo/` | Promo images and popup screenshot |

## Development

```bash
# Search logic tests
node test-core.js

# Regenerate icons
python3 tools/make-icons.py

# Package the extension
bash tools/build.sh
```

`tools/build.sh` writes `.crx`, `.zip` and the signing key `.pem` to `../bookmark-search-dist/`, outside this repository. The signing key determines the extension ID and must never be committed; `.gitignore` already excludes it.

## Known limitations

- `javascript:` bookmarklets cannot be opened with `chrome.tabs.create`, so they are skipped during indexing.
- Deep folders show only the last three levels (`… / Tech / Frontend / Frameworks`); the full path is in the tooltip.
- Search history keeps 6 entries; usage stats keep 800, oldest-unused evicted first.

## License

Copyright (C) 2026 shibu.

This project is licensed under the **GNU General Public License v3.0**. See [LICENSE](LICENSE) for the full text. You may use, modify and redistribute it under the terms of the GPL; derivative works must remain under the same license.
