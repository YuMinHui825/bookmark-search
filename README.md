# 书签快搜 · Bookmark Find

> 837 条书签，一条都找不到？
> 按一下 `⌘⇧K`，打你记得的那几个字。

<p align="center">
  <img src="assets/promo/pain.png" width="300" alt="837 条书签，一条都找不到">
  <img src="assets/promo/solution.png" width="300" alt="按一下 ⌘⇧K，搜索框直接弹出来">
</p>

浏览器只会让你收藏，不会让你找。书签越攒越多、文件夹越埋越深，最后全靠回忆和搜索引擎重新找一遍。

**书签快搜**是一个 Chrome / Edge / Brave 扩展：按一下快捷键，输入标题、文件夹名或网址里的任意几个字，回车直接打开。纯本地，不联网，只申请「读取书签」一个权限。

[English](#english) · [安装](#安装开发者模式) · [打分规则](#打分规则) · [隐私](#隐私)

---

## 功能

- **标题、目录、网址一起搜**：记得哪个字段就打哪个，不用先想它在哪一层文件夹。
- **严格的字段优先级**：标题命中 > 目录命中 > 网址命中。文件夹名再精确，也不会把标题命中的结果挤下去。
- **多关键词**：空格分隔，要求每个词都命中。例如 `css 布局`、`前端 性能`。
- **使用加权**：常打开、最近打开的书签会往前浮，但加权幅度受限，不会跨档盖过标题命中。
- **空搜索也有用**：没输入时显示最近收藏或最近打开过的 100 条。
- **搜索历史**：自动记住最近 6 条搜索，点一下就能再搜。
- **中英界面**：跟随浏览器语言，也可以在弹窗右上角手动切「中 / EN」。
- **键盘操作**：`↑` `↓` 选择，`Enter` 打开，`Esc` 清空 / 关闭。
- **实时刷新**：新增、移动、删除书签时，列表自动更新。
- **纯本地**：没有网络请求，不上传书签，不接入统计或广告 SDK。

<p align="center">
  <img src="assets/promo/popup.png" width="560" alt="书签快搜弹窗界面">
</p>

## 安装（开发者模式）

1. 下载或 clone 本仓库。
2. 打开 `chrome://extensions/`（Edge 是 `edge://extensions/`，Brave 是 `brave://extensions/`）。
3. 打开右上角「开发者模式」。
4. 点「加载已解压的扩展程序」，选择本仓库目录。
5. 点工具栏的拼图图标，把「书签快搜」固定出来。

<p align="center">
  <img src="assets/promo/install.png" width="300" alt="四步安装，30 秒">
</p>

打开方式：

- 点工具栏图标；
- 或按 `⌘⇧K`（macOS）/ `Ctrl+Shift+K`（Windows、Linux）。

快捷键可以在 `chrome://extensions/shortcuts` 里改。

> 支持 Chrome、Edge、Brave、Opera 等 Chromium 内核浏览器。Firefox 需要另外打包，Safari 不支持这套扩展能力，手机浏览器也不能用。

## 怎么用

| 你记得的 | 输入 |
|---|---|
| 标题里有「CSS 布局」 | `css 布局` |
| 存在「技术 / 前端」文件夹 | `前端` |
| 网址是 github.com | `github` |
| 标题和目录都记得 | `react 前端`（空格表示同时满足） |
| 什么都不记得 | 直接打开，看最近收藏 / 最近打开 |

以前找一条书签：打开书签栏 → 翻文件夹 → 一层层展开 → 放弃 → 回去搜索。

现在：`⌘⇧K` → 打几个字 → `Enter`。

<p align="center">
  <img src="assets/promo/compare.png" width="300" alt="以前三步，现在一步">
</p>

## 打分规则

字段优先级是**严格的**：同一个词只要命中标题，就一定排在只命中目录 / 网址的结果前面，哪怕标题里是松散的子序列、目录里是完全相同的文件夹名。

```
标题 3 档  >  目录 2 档  >  网址 1 档
```

每档 1000 分，档内再按字段原始分归一化。字段内部：

```
完全相等 > 前缀命中 > 词首边界 > 中间子串 > 子序列（字符按顺序出现）
```

使用加权只在本档内调整顺序：

- 打开次数：`log1p(opens) × 110`
- 最近打开：`160 × e^(-天数 / 14)`，90 天内有效
- 总加权上限 520，小于 1000 的档位间隔，所以永远不会跨档。

多个关键词用空格分隔，每个词都必须命中，再累加得分。

## 隐私

- 权限只有 `bookmarks`，用途是读取书签树。
- 书签、搜索历史、打开次数全部只存在本机：
  - 书签由 `chrome.bookmarks.getTree()` 读取；
  - 搜索历史和使用次数存在扩展自己的 `localStorage`。
- 代码里没有任何 `fetch` / `XMLHttpRequest` / WebSocket 请求。
- 不接入统计、广告、用户画像。
- 卸载扩展会一并删除本地历史和使用数据。

## 文件说明

| 文件 | 作用 |
|------|------|
| `manifest.json` | 扩展清单，权限只有 `bookmarks` |
| `popup.html` / `popup.css` | 弹窗界面与中英文案 |
| `popup.js` | 读书签、渲染、键盘鼠标交互、搜索历史、监听变更 |
| `search-core.js` | 纯检索逻辑：建索引 + 打分（不碰 DOM，可单测） |
| `test-core.js` | 检索逻辑单测：`node test-core.js` |
| `tools/make-icons.py` | 生成图标：`python3 tools/make-icons.py` |
| `tools/build.sh` | 打包 `.crx` / `.zip`：`bash tools/build.sh` |
| `assets/promo/` | 宣传图与界面截图 |

## 开发

```bash
# 跑检索逻辑测试
node test-core.js

# 重新生成图标
python3 tools/make-icons.py

# 打包扩展
bash tools/build.sh
```

`tools/build.sh` 会把产物写到仓库**外面**的 `../bookmark-search-dist/`，包括 `.crx`、`.zip` 和签名私钥 `.pem`。私钥决定扩展 ID，不能提交到仓库，`.gitignore` 已经排除。

## 已知限制

- `javascript:` 书签小工具无法通过 `chrome.tabs.create` 打开，建索引时会跳过。
- 目录太深时，列表只显示最后三层（`… / 技术 / 前端 / 框架`），完整路径在鼠标悬停提示里。
- 搜索历史最多 6 条，使用记录最多 800 条，超出后按最久未使用清理。

---

## English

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
