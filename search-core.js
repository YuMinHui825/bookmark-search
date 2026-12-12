/**
 * search-core.js — 检索核心：建索引 + 模糊匹配打分。
 *
 * 这里不碰 DOM，也不碰 chrome.* API，纯函数，方便单测（见 test-core.js）。
 * popup.js 只负责渲染和交互。
 *
 * 打分原则（对应需求第 3 条）：
 *   标题命中  >  目录命中  >  网址命中
 *   同级里：完全相等 > 前缀 > 词首边界 > 中间子串 > 子序列
 */
(function (global) {
  'use strict';

  /** 词边界字符：命中落在这类字符后面，说明是「一个词的开头」，加权。 */
  const SEPARATORS = /[\s\-_/\\.:|·,，。;；()（）\[\]【】{}<>《》"'“”‘’!#?&+=@~`^%$*]/;

  /**
   * 字段等级：标题 3 > 目录 2 > 网址 1。
   * 每个词先按等级分档（每档 1000 分），档内再按 scoreField 的原始分归一化。
   * 这样「标题里的松散子序列」也一定排在「目录里的精确命中」前面——
   * 需求要的是字段优先级，不是加权求和。
   */
  const TIERS = { title: 3, path: 2, url: 1 };
  const TIER_SIZE = 1000;
  const RAW_MAX = 1600; // scoreField 原始分的近似上限，用于归一化

  function tierScore(raw) {
    return Math.min(raw / RAW_MAX, 1) * (TIER_SIZE - 1);
  }

  function isBoundary(ch) {
    return ch === undefined || SEPARATORS.test(ch);
  }

  function range(start, end) {
    const out = [];
    for (let i = start; i < end; i++) out.push(i);
    return out;
  }

  /**
   * 单个字段打分。
   * @returns {{score:number, positions:number[]}|null} 不匹配返回 null
   */
  function scoreField(text, term) {
    if (!text || !term) return null;
    const lower = text.toLowerCase();
    const idx = lower.indexOf(term);

    /* ---- 1) 连续子串命中 ---- */
    if (idx !== -1) {
      let score = 1000 + Math.min(term.length, 16) * 14;
      if (idx === 0) score += 260;
      else if (isBoundary(lower[idx - 1])) score += 150;

      const end = idx + term.length;
      if (end === lower.length) score += 90;
      else if (isBoundary(lower[end])) score += 70;

      // 字段越短，命中越「精准」
      score -= Math.min(lower.length, 180) * 0.7;
      return { score, positions: range(idx, end) };
    }

    /* ---- 2) 子序列命中：字符按顺序出现就算 ---- */
    const positions = [];
    let qi = 0;
    let prev = -2;
    let run = 0;
    let bonus = 0;

    for (let i = 0; i < lower.length && qi < term.length; i++) {
      if (lower[i] !== term[qi]) continue;
      positions.push(i);
      if (i === prev + 1) {
        run += 1;
        bonus += 18 + run * 10; // 连续命中越来越多，加分递增
      } else {
        run = 0;
        if (isBoundary(lower[i - 1])) bonus += 45; // 落在词首
      }
      prev = i;
      qi += 1;
    }
    if (qi < term.length) return null;

    const span = positions[positions.length - 1] - positions[0] + 1;
    const scattered = Math.min(Math.max(span - term.length, 0), 120);
    const score = 520 + bonus - scattered * 4 - Math.min(lower.length, 180) * 0.5;
    return { score: Math.max(60, score), positions };
  }

  /* ------------------------------------------------------------ 索引 */

  function hostOf(url) {
    try {
      const u = new URL(url);
      if (u.protocol === 'http:' || u.protocol === 'https:') {
        return u.hostname.replace(/^www\./, '');
      }
      return (u.protocol + '//' + u.hostname).replace(/\/\/$/, '');
    } catch (_) {
      return '';
    }
  }

  function makeEntry(node, trail) {
    const title = (node.title || '').trim() || node.url;
    return {
      id: node.id,
      title,
      url: node.url,
      path: trail.join(' / '),
      segments: trail.slice(),
      dateAdded: node.dateAdded || 0,
      host: hostOf(node.url),
    };
  }

  /**
   * 把 chrome.bookmarks.getTree() 的整棵树拍平成条目数组。
   * 每条带：标题 / 网址 / 完整目录路径。
   */
  function buildIndex(tree) {
    const out = [];
    const walk = (nodes, trail) => {
      for (const node of nodes) {
        if (typeof node.url === 'string' && node.url) {
          // 书签小工具（javascript:）无法通过 chrome.tabs.create 打开，跳过
          if (/^javascript:/i.test(node.url)) continue;
          out.push(makeEntry(node, trail));
        } else if (Array.isArray(node.children)) {
          const label = (node.title || '').trim();
          // 根节点 title 为空，不占一层路径
          walk(node.children, label ? trail.concat(label) : trail);
        }
      }
    };
    walk(tree, []);
    return out;
  }

  /* ------------------------------------------------------------ 检索 */

  /**
   * 使用情况加权：打开次数（对数）+ 最近打开（指数衰减）。
   *
   * 上限 520，远小于 1000 的档位间隔——所以它只会在「同一档」内调整顺序，
   * 永远不会让一个目录命中盖过标题命中。
   */
  const OPEN_WEIGHT = 110;
  const RECENT_WEIGHT = 160;
  const RECENT_DECAY_DAYS = 14;
  const MAX_USAGE_BOOST = 520;

  function usageBoost(stat) {
    if (!stat) return 0;

    let boost = Math.log1p(Math.max(0, stat.opens || 0)) * OPEN_WEIGHT;

    const last = stat.lastOpen || 0;
    if (last) {
      const days = (Date.now() - last) / 86400000;
      if (days >= 0 && days < 90) {
        boost += RECENT_WEIGHT * Math.exp(-days / RECENT_DECAY_DAYS);
      }
    }

    return Math.min(boost, MAX_USAGE_BOOST);
  }

  function scoreEntry(entry, terms) {
    let score = 0;
    const titleHits = [];
    const pathHits = [];

    for (const term of terms) {
      const t = scoreField(entry.title, term);
      const p = scoreField(entry.path, term);
      const u = scoreField(entry.url, term);
      if (!t && !p && !u) return null;

      let best = 0;
      let fields = 0;

      if (t) {
        best = Math.max(best, TIERS.title * TIER_SIZE + tierScore(t.score));
        titleHits.push.apply(titleHits, t.positions);
        fields += 1;
      }
      if (p) {
        best = Math.max(best, TIERS.path * TIER_SIZE + tierScore(p.score));
        pathHits.push.apply(pathHits, p.positions);
        fields += 1;
      }
      if (u) {
        best = Math.max(best, TIERS.url * TIER_SIZE + tierScore(u.score));
        fields += 1;
      }

      // 同一个词同时命中多个字段，说明更相关
      score += best + (fields - 1) * 45;
    }

    return { entry, score, titleHits, pathHits };
  }

  /**
   * @param {Array} entries buildIndex() 的结果
   * @param {string} rawQuery 用户输入；空白时返回「最近收藏」
   * @param {{maxQuery?:number, maxRecent?:number}} opts
   */
  function search(entries, rawQuery, opts) {
    const options = opts || {};
    const maxQuery = options.maxQuery || 150;
    const maxRecent = options.maxRecent || 100;
    const stats = options.stats || null;
    const q = (rawQuery || '').trim();

    /* 空搜索：最近收藏或最近打开过的，最多 100 条 */
    if (!q) {
      return entries
        .map((entry) => {
          const stat = stats && stats[entry.id];
          const last = Math.max(entry.dateAdded || 0, (stat && stat.lastOpen) || 0);
          return { entry, last };
        })
        .sort((a, b) => b.last - a.last || b.entry.dateAdded - a.entry.dateAdded)
        .slice(0, maxRecent)
        .map(({ entry }) => ({ entry, score: 0, titleHits: [], pathHits: [] }));
    }

    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    const hits = [];
    for (const entry of entries) {
      const scored = scoreEntry(entry, terms);
      if (!scored) continue;
      scored.score += usageBoost(stats && stats[entry.id]);
      hits.push(scored);
    }

    hits.sort((a, b) => b.score - a.score || b.entry.dateAdded - a.entry.dateAdded);
    return hits.slice(0, maxQuery);
  }

  /* -------------------------------------------------------- 高亮辅助 */

  /** 把散乱的下标合并成连续区间 [[start, endExclusive], ...] */
  function toRanges(positions) {
    if (!positions || !positions.length) return [];
    const sorted = Array.from(new Set(positions)).sort((a, b) => a - b);
    const ranges = [];
    let start = sorted[0];
    let end = sorted[0];

    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i] === end + 1) {
        end = sorted[i];
      } else {
        ranges.push([start, end + 1]);
        start = sorted[i];
        end = sorted[i];
      }
    }
    ranges.push([start, end + 1]);
    return ranges;
  }

  global.BookmarkSearchCore = {
    buildIndex,
    search,
    scoreField,
    scoreEntry,
    usageBoost,
    toRanges,
    hostOf,
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
