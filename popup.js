/**
 * popup.js — 界面与交互。
 *
 * 数据全部由 search-core.js 建索引、打分；这里只负责：
 *   - 读整棵书签树
 *   - 渲染列表 / 高亮
 *   - 键盘、鼠标交互
 *   - 监听书签变更，实时刷新
 *
 * 不发任何网络请求。
 */
'use strict';

(function () {
  if (!window.BookmarkSearchCore) {
    document.body.textContent = '加载失败：search-core.js 未找到';
    return;
  }

  const core = window.BookmarkSearchCore;

  const MAX_QUERY_RESULTS = 150;
  const MAX_RECENT = 100;
  const SEARCH_DEBOUNCE = 45;
  const RELOAD_DEBOUNCE = 150;

  const els = {
    input: document.getElementById('q'),
    list: document.getElementById('list'),
    empty: document.getElementById('empty'),
    emptyTitle: document.getElementById('empty-title'),
    emptySub: document.getElementById('empty-sub'),
    meta: document.getElementById('meta'),
    metaLabel: document.getElementById('meta-label'),
    metaLabelEn: document.getElementById('meta-label-en'),
    count: document.getElementById('count'),
    hintSelect: document.getElementById('hint-select'),
    hintOpen: document.getElementById('hint-open'),
    hintClose: document.getElementById('hint-close'),
    privacy: document.getElementById('privacy'),
    history: document.getElementById('history'),
    historyLabel: document.getElementById('history-label'),
    historyChips: document.getElementById('history-chips'),
    lang: document.getElementById('lang'),
    langButtons: document.querySelectorAll('.lang-btn'),
  };

  /* ------------------------------------------------------------ 文案 */

  const LANG_RAW = (function () {
    try {
      if (globalThis.chrome && chrome.i18n && chrome.i18n.getUILanguage) {
        return chrome.i18n.getUILanguage() || '';
      }
    } catch (_) {
      /* 不在扩展环境里 */
    }
    return navigator.language || '';
  })();

  const LANG_KEY = 'bookmark-find.lang';

  const ZH_TEXT = {
    placeholder: '搜索书签 · Search bookmarks — title, folder or URL',
    recent: '最近使用',
    recentEn: 'Recent',
    results: '搜索结果',
    resultsEn: 'Results',
    emptyTitle: '没有找到匹配的书签 · No matching bookmarks',
    emptySub: '换个更短的关键词 · Try a shorter or different keyword',
    noneTitle: '还没有任何书签 · No bookmarks yet',
    noneSub: '在浏览器里收藏几个页面后再打开这里 · Save a few pages first',
    failTitle: "读取书签失败 · Couldn't read bookmarks",
    failSub: '请确认扩展已获得「读取书签」权限 · Check the bookmarks permission',
    select: '选择 Select',
    open: '打开 Open',
    close: '关闭 Close',
    privacy: '仅本地 Local',
    historyLabel: '搜索历史 History',
  };

  const EN_TEXT = {
    placeholder: 'Search bookmarks — title, folder or URL',
    recent: 'Recent',
    recentEn: '',
    results: 'Results',
    resultsEn: '',
    emptyTitle: 'No matching bookmarks',
    emptySub: 'Try a shorter or different keyword',
    noneTitle: 'No bookmarks yet',
    noneSub: 'Save a few pages first',
    failTitle: "Couldn't read bookmarks",
    failSub: 'Check the bookmarks permission',
    select: 'Select',
    open: 'Open',
    close: 'Close',
    privacy: 'Local only',
    historyLabel: 'Search history',
  };

  function readLang() {
    try {
      const saved = localStorage.getItem(LANG_KEY);
      if (saved === 'zh' || saved === 'en') return saved;
    } catch (_) {
      /* localStorage 不可用时忽略 */
    }
    return /^zh/i.test(LANG_RAW) ? 'zh' : 'en';
  }

  let LANG = readLang();
  let TEXT = LANG === 'zh' ? ZH_TEXT : EN_TEXT;

  function setLang(lang) {
    LANG = lang;
    TEXT = lang === 'zh' ? ZH_TEXT : EN_TEXT;
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch (_) {
      /* 忽略 */
    }
    applyText();
  }

  function applyText() {
    document.documentElement.lang = LANG === 'zh' ? 'zh-CN' : 'en';
    els.input.placeholder = TEXT.placeholder;
    els.hintSelect.textContent = TEXT.select;
    els.hintOpen.textContent = TEXT.open;
    els.hintClose.textContent = TEXT.close;
    els.privacy.textContent = TEXT.privacy;
    els.historyLabel.textContent = TEXT.historyLabel;

    for (const btn of els.langButtons) {
      const on = btn.dataset.lang === LANG;
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', String(on));
    }
  }

  let entries = [];
  let results = [];
  let selected = -1;
  let query = '';
  let searchTimer = 0;
  let reloadTimer = 0;
  let ready = false;
  let hasRendered = false;

  /* -------------------------------------------------- 本地使用数据 */
  // 只存在 localStorage：没有任何扩展权限，也不出本机。

  const STATS_KEY = 'bookmark-find.usage';
  const HISTORY_KEY = 'bookmark-find.history';
  const MAX_HISTORY = 6;
  const MAX_STATS = 800;

  let usage = readStore(STATS_KEY, {});
  let history = readStore(HISTORY_KEY, []);

  function readStore(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const value = JSON.parse(raw);
      return value && typeof value === 'object' ? value : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function writeStore(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (_) {
      /* 存不下就算了，不影响搜索 */
    }
  }

  function recordOpen(entry) {
    const stat = usage[entry.id] || { opens: 0, lastOpen: 0 };
    stat.opens += 1;
    stat.lastOpen = Date.now();
    usage[entry.id] = stat;

    const ids = Object.keys(usage);
    if (ids.length > MAX_STATS) {
      ids
        .sort((a, b) => (usage[a].lastOpen || 0) - (usage[b].lastOpen || 0))
        .slice(0, ids.length - MAX_STATS)
        .forEach((id) => delete usage[id]);
    }

    writeStore(STATS_KEY, usage);
  }

  function recordHistory(text) {
    const q = text.trim();
    if (!q) return;
    history = [q].concat(history.filter((item) => item !== q)).slice(0, MAX_HISTORY);
    writeStore(HISTORY_KEY, history);
    renderHistory();
  }

  /* ------------------------------------------------------------ 启动 */

  applyText();
  bindEvents();
  bindBookmarkEvents();
  boot();

  async function boot() {
    await reload(false);
    els.input.focus();
  }

  /* -------------------------------------------------------- 读取数据 */

  function getTree() {
    return new Promise((resolve, reject) => {
      if (!chrome.bookmarks || typeof chrome.bookmarks.getTree !== 'function') {
        reject(new Error('没有 bookmarks 权限'));
        return;
      }
      chrome.bookmarks.getTree((tree) => {
        const err = chrome.runtime.lastError;
        if (err) reject(new Error(err.message));
        else resolve(tree);
      });
    });
  }

  async function reload(keepSelection) {
    const keepId = keepSelection && results[selected] ? results[selected].entry.id : null;

    try {
      const tree = await getTree();
      entries = core.buildIndex(tree);
      ready = true;
    } catch (err) {
      console.error('[书签快搜] 读取书签失败：', err);
      entries = [];
      ready = true;
      runSearch(els.input.value, null);
      els.emptyTitle.textContent = TEXT.failTitle;
      els.emptySub.textContent = TEXT.failSub;
      return;
    }

    runSearch(els.input.value, keepId);
  }

  function scheduleReload() {
    clearTimeout(reloadTimer);
    reloadTimer = setTimeout(() => {
      reloadTimer = 0;
      reload(true); // 新增 / 移动 / 删除后，尽量保持当前选中项
    }, RELOAD_DEBOUNCE);
  }

  function bindBookmarkEvents() {
    const names = [
      'onCreated',
      'onRemoved',
      'onChanged',
      'onMoved',
      'onChildrenReordered',
      'onImportEnded',
    ];
    for (const name of names) {
      const ev = chrome.bookmarks && chrome.bookmarks[name];
      if (ev && typeof ev.addListener === 'function') ev.addListener(scheduleReload);
    }
  }

  /* ------------------------------------------------------------ 检索 */

  function runSearch(rawQuery, keepId) {
    query = rawQuery;
    results = core.search(entries, rawQuery, {
      maxQuery: MAX_QUERY_RESULTS,
      maxRecent: MAX_RECENT,
      stats: usage,
    });
    render();

    let index = 0;
    if (keepId) {
      const found = results.findIndex((r) => r.entry.id === keepId);
      if (found >= 0) index = found;
    }
    select(index, { scroll: false });
    updateCount();
    renderHistory();
  }

  /** 搜索框为空时，显示最近搜过的词。 */
  function renderHistory() {
    const show = !els.input.value.trim() && history.length > 0;
    els.history.hidden = !show;
    if (!show) {
      els.historyChips.replaceChildren();
      return;
    }

    const frag = document.createDocumentFragment();
    for (const item of history) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip';
      chip.dataset.query = item;
      chip.textContent = item;
      chip.title = item;
      frag.appendChild(chip);
    }
    els.historyChips.replaceChildren(frag);
  }

  function scheduleSearch() {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      searchTimer = 0;
      runSearch(els.input.value, null);
    }, SEARCH_DEBOUNCE);
  }

  /** 有挂起的搜索就立刻执行；返回是否确实执行了。 */
  function flushSearch() {
    if (!searchTimer) return false;
    clearTimeout(searchTimer);
    searchTimer = 0;
    runSearch(els.input.value, null);
    return true;
  }

  /* ------------------------------------------------------------ 渲染 */

  function render() {
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const animate = !hasRendered; // 只有首屏做入场，之后打字不再闪
    const frag = document.createDocumentFragment();

    for (let i = 0; i < results.length; i++) {
      const row = buildRow(results[i], i, terms);
      if (animate && i < 12) row.style.setProperty('--i', String(i));
      frag.appendChild(row);
    }
    els.list.replaceChildren(frag);
    selected = -1;

    if (animate) {
      els.list.classList.add('enter');
      setTimeout(() => els.list.classList.remove('enter'), 700);
    }
    hasRendered = true;

    const hasResults = results.length > 0;
    els.list.hidden = !hasResults;
    els.empty.hidden = hasResults;

    if (!hasResults) {
      const noData = entries.length === 0;
      els.emptyTitle.textContent = noData ? TEXT.noneTitle : TEXT.emptyTitle;
      els.emptySub.textContent = noData ? TEXT.noneSub : TEXT.emptySub;
    }
  }

  function buildRow(result, index, terms) {
    const entry = result.entry;

    const row = document.createElement('li');
    row.className = 'row';
    row.id = 'row-' + index;
    row.setAttribute('role', 'option');
    row.setAttribute('aria-selected', 'false');
    row.dataset.index = String(index);
    row.title = [entry.title, entry.path, entry.url].filter(Boolean).join('\n');

    const badge = document.createElement('span');
    badge.className = 'badge';
    badge.style.setProperty('--hue', String(hueOf(entry.url)));
    badge.textContent = initialOf(entry);
    badge.setAttribute('aria-hidden', 'true');

    const main = document.createElement('span');
    main.className = 'main';

    const title = document.createElement('span');
    title.className = 'title';
    title.appendChild(highlighted(entry.title, result.titleHits));

    const path = document.createElement('span');
    path.className = 'path';
    appendPath(path, entry, terms);

    main.append(title, path);

    const host = document.createElement('span');
    host.className = 'host';
    host.textContent = entry.host || '';
    host.setAttribute('aria-hidden', 'true');

    row.append(badge, main, host);
    return row;
  }

  function highlighted(text, positions) {
    const frag = document.createDocumentFragment();
    const ranges = core.toRanges(positions || []);
    if (!ranges.length) {
      frag.appendChild(document.createTextNode(text));
      return frag;
    }

    let cursor = 0;
    for (const [start, end] of ranges) {
      const s = Math.max(start, cursor);
      const e = Math.min(end, text.length);
      if (s >= e) continue;
      if (s > cursor) frag.appendChild(document.createTextNode(text.slice(cursor, s)));
      const mark = document.createElement('mark');
      mark.textContent = text.slice(s, e);
      frag.appendChild(mark);
      cursor = e;
    }
    if (cursor < text.length) frag.appendChild(document.createTextNode(text.slice(cursor)));
    return frag;
  }

  function collectHits(text, terms) {
    const hits = [];
    for (const term of terms) {
      const match = core.scoreField(text, term);
      if (match) hits.push.apply(hits, match.positions);
    }
    return hits;
  }

  /** 目录太深时只保留最后三层；用「›」分段，最后一段加重。 */
  function appendPath(el, entry, terms) {
    const segments = entry.segments || [];
    if (!segments.length) {
      el.textContent = '书签栏';
      return;
    }

    const truncated = segments.length > 3;
    const shown = truncated ? segments.slice(-3) : segments;

    shown.forEach((segment, index) => {
      if (index > 0 || truncated) {
        const sep = document.createElement('span');
        sep.className = 'sep';
        sep.textContent = index === 0 && truncated ? '…' : '›';
        el.appendChild(sep);
      }

      const hits = terms.length ? collectHits(segment, terms) : [];
      const node = document.createElement('span');
      node.className = 'seg';
      node.appendChild(highlighted(segment, hits));
      el.appendChild(node);
    });
  }

  function hueOf(text) {
    let hash = 0;
    for (let i = 0; i < text.length; i++) {
      hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
    }
    return hash % 360;
  }

  function initialOf(entry) {
    const source = (entry.title || '').trim() || entry.host || '?';
    const match = source.match(/[\p{L}\p{N}]/u);
    return (match ? match[0] : source.charAt(0)).toUpperCase();
  }

  function updateCount() {
    const isRecent = !query.trim();

    els.metaLabel.textContent = isRecent ? TEXT.recent : TEXT.results;
    els.metaLabelEn.textContent = isRecent ? TEXT.recentEn : TEXT.resultsEn;
    els.count.textContent =
      !isRecent && results.length >= MAX_QUERY_RESULTS
        ? MAX_QUERY_RESULTS + '+'
        : String(results.length);
    els.meta.hidden = results.length === 0;
  }

  /* ------------------------------------------------------------ 选中 */

  function select(index, opts) {
    const options = opts || {};
    const rows = els.list.children;

    if (!results.length) {
      selected = -1;
      return;
    }

    const next = Math.max(0, Math.min(index, results.length - 1));

    if (selected >= 0 && rows[selected]) {
      rows[selected].classList.remove('is-active');
      rows[selected].setAttribute('aria-selected', 'false');
    }

    selected = next;
    const row = rows[selected];
    if (!row) return;

    row.classList.add('is-active');
    row.setAttribute('aria-selected', 'true');
    els.input.setAttribute('aria-activedescendant', row.id);
    if (options.scroll !== false) row.scrollIntoView({ block: 'nearest' });
  }

  function move(delta) {
    if (!results.length) return;
    select(selected + delta, { scroll: true });
  }

  /* ------------------------------------------------------------ 打开 */

  function openSelected() {
    const hit = results[selected];
    if (!hit) return;

    // 记一笔使用情况：下次同样的搜索里，这个会往前排
    recordOpen(hit.entry);
    if (query.trim()) recordHistory(query);

    openUrl(hit.entry.url);
  }

  function openUrl(url) {
    if (!url) return;
    try {
      chrome.tabs.create({ url: url, active: true }, () => {
        void chrome.runtime.lastError;
        window.close();
      });
    } catch (_) {
      window.close();
    }
  }

  /* ------------------------------------------------------------ 事件 */

  function bindEvents() {
    els.input.addEventListener('input', () => {
      scheduleSearch();
      renderHistory();
    });
    document.addEventListener('keydown', onKeydown);

    // 点最近搜索的 chip，直接重跑那次搜索
    els.history.addEventListener('click', (event) => {
      const chip = event.target.closest('.chip');
      if (!chip) return;
      els.input.value = chip.dataset.query || '';
      clearTimeout(searchTimer);
      searchTimer = 0;
      runSearch(els.input.value, null);
      els.input.focus();
    });

    // 语言切换
    els.lang.addEventListener('click', (event) => {
      const btn = event.target.closest('.lang-btn');
      if (!btn || btn.dataset.lang === LANG) return;
      setLang(btn.dataset.lang);
      runSearch(els.input.value, null);
      els.input.focus();
    });

    // 点击结果行：先选中再打开
    els.list.addEventListener('click', (event) => {
      const row = event.target.closest('.row');
      if (!row) return;
      const index = Number(row.dataset.index);
      if (Number.isNaN(index)) return;
      select(index, { scroll: false });
      openSelected();
    });

    // 鼠标划过即选中，和键盘操作一致
    els.list.addEventListener('mouseover', (event) => {
      const row = event.target.closest('.row');
      if (!row) return;
      const index = Number(row.dataset.index);
      if (Number.isNaN(index) || index === selected) return;
      select(index, { scroll: false });
    });

    // 点结果行时不要抢走输入框焦点（列表滚动条不受影响）
    els.list.addEventListener('mousedown', (event) => {
      if (event.target.closest('.row')) event.preventDefault();
    });
  }

  function onKeydown(event) {
    // 语言按钮自己处理回车 / 空格
    const target = event.target;
    if (target && target.closest && target.closest('.lang, .history')) {
      if (event.key === 'Enter' || event.key === ' ') return;
    }

    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        if (flushSearch()) return;
        move(1);
        break;

      case 'ArrowUp':
        event.preventDefault();
        if (flushSearch()) return;
        move(-1);
        break;

      case 'PageDown':
        event.preventDefault();
        move(8);
        break;

      case 'PageUp':
        event.preventDefault();
        move(-8);
        break;

      case 'Enter':
        event.preventDefault();
        flushSearch();
        openSelected();
        break;

      case 'Escape':
        event.preventDefault();
        if (els.input.value) {
          els.input.value = '';
          clearTimeout(searchTimer);
          searchTimer = 0;
          runSearch('', null);
        } else {
          window.close();
        }
        break;

      default:
        break;
    }
  }
})();
