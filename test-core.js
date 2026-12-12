/**
 * test-core.js — search-core.js 的最小单测（纯 Node，无依赖）。
 *
 *     node test-core.js
 *
 * 用一棵合成书签树，验证：
 *   1. 跨文件夹都能被索引到，路径拼装正确
 *   2. 标题命中排在目录命中前面，目录命中排在网址命中前面
 *   3. 空搜索按收藏时间倒序、最多 100 条
 *   4. 多词搜索、子序列模糊匹配
 */

'use strict';

require('./search-core.js');

const core = globalThis.BookmarkSearchCore;

/* ------------------------------------------------------------ 合成数据 */

const TREE = [
  {
    id: '0',
    title: '',
    children: [
      {
        id: '1',
        title: '书签栏',
        children: [
          {
            id: '10',
            parentId: '1',
            title: 'React 官方文档',
            url: 'https://react.dev/learn',
            dateAdded: 1700000000000,
          },
          {
            id: '2',
            title: '技术',
            children: [
              {
                id: '20',
                parentId: '2',
                title: '随便一篇博客',
                url: 'https://example.com/react-tips',
                dateAdded: 1600000000000,
              },
              {
                id: '3',
                title: '前端',
                children: [
                  {
                    id: '30',
                    parentId: '3',
                    title: '某组件库',
                    url: 'https://ui.example.org',
                    dateAdded: 1500000000000,
                  },
                ],
              },
            ],
          },
          {
            id: '40',
            parentId: '1',
            title: '很长的标题用来测试子序列匹配',
            url: 'https://zzz.test',
            dateAdded: 1400000000000,
          },
        ],
      },
      {
        id: '2',
        title: '其他书签',
        children: [
          {
            id: '50',
            parentId: '2',
            title: 'Cookbook',
            url: 'https://cook.example.net',
            dateAdded: 1300000000000,
          },
        ],
      },
    ],
  },
];

/* ---------------------------------------------------------------- 断言 */

let failed = 0;

function check(name, cond, extra) {
  if (cond) {
    console.log('  ok   ' + name);
  } else {
    failed += 1;
    console.log('  FAIL ' + name + (extra ? '  →  ' + extra : ''));
  }
}

function titles(list) {
  return list.map((r) => r.entry.title);
}

/* ------------------------------------------------------------------ 跑 */

console.log('\nbuildIndex');
const entries = core.buildIndex(TREE);
check('索引到 5 条书签', entries.length === 5, JSON.stringify(entries.map((e) => e.title)));

const deep = entries.find((e) => e.id === '30');
check('深层路径拼装正确', deep.path === '书签栏 / 技术 / 前端', deep.path);
check('顶层路径正确', entries.find((e) => e.id === '10').path === '书签栏');

console.log('\n标题 > 目录 > 网址');
const byTitle = core.search(entries, 'react');
check('标题命中排第一', byTitle[0].entry.id === '10', '实际：' + titles(byTitle).join(' | '));
check(
  '网址命中的排在最后',
  byTitle[byTitle.length - 1].entry.id === '20',
  '实际：' + titles(byTitle).join(' | ')
);

console.log('\n目录命中');
const byFolder = core.search(entries, '前端');
check(
  '目录命中能被搜到',
  byFolder.length === 1 && byFolder[0].entry.id === '30',
  titles(byFolder).join(' | ')
);

console.log('\n空搜索');
const recent = core.search(entries, '   ');
check('按收藏时间倒序', recent[0].entry.id === '10', titles(recent).join(' | '));
check('数量正确', recent.length === 5, String(recent.length));

const many = [];
for (let i = 0; i < 150; i++) {
  many.push({
    id: 'm' + i,
    title: 'bookmark ' + i,
    url: 'https://site' + i + '.test',
    path: '书签栏',
    segments: ['书签栏'],
    dateAdded: 1500000000000 + i,
    host: 'site' + i + '.test',
  });
}
check('空搜索最多 100 条', core.search(many, '').length === 100);

console.log('\n模糊与多词');
const subseq = core.search(entries, 'rct');
check('子序列命中文档', subseq.length > 0 && subseq[0].entry.id === '10', titles(subseq).join(' | '));

const multi = core.search(entries, 'react 博客');
check('多词同时命中', multi.length === 1 && multi[0].entry.id === '20', titles(multi).join(' | '));

const none = core.search(entries, '不存在的关键词xyz');
check('无结果返回空数组', none.length === 0);

console.log('\n字段等级严格优先');
const tierEntries = [
  {
    id: 't1',
    title: '深度学习笔记',
    url: 'https://a.test',
    path: '书签栏',
    segments: ['书签栏'],
    dateAdded: 1,
    host: 'a.test',
  },
  {
    id: 't3',
    title: '随便看看',
    url: 'https://c.test',
    path: '书签栏 / 深学',
    segments: ['书签栏', '深学'],
    dateAdded: 2,
    host: 'c.test',
  },
];
const tiered = core.search(tierEntries, '深学');
check(
  '标题子序列压过目录精确命中',
  tiered[0].entry.id === 't1',
  titles(tiered).join(' | ')
);
check(
  '目录命中仍排在最后而不是被丢弃',
  tiered.length === 2 && tiered[1].entry.id === 't3',
  titles(tiered).join(' | ')
);

console.log('\n使用加权');
const now = Date.now();
const used = [
  { id: 'u1', title: '配置指南', url: 'https://a.test', path: '书签栏', segments: ['书签栏'], dateAdded: 1000, host: 'a.test' },
  { id: 'u2', title: '配置指南', url: 'https://b.test', path: '书签栏', segments: ['书签栏'], dateAdded: 2000, host: 'b.test' },
];
check('没有使用记录时按收藏时间', core.search(used, '配置')[0].entry.id === 'u2');
check(
  '打开次数多的排在前面',
  core.search(used, '配置', { stats: { u1: { opens: 8, lastOpen: now } } })[0].entry.id === 'u1'
);
check(
  '最近打开的排到空列表最前',
  core.search(used, '', { stats: { u1: { opens: 0, lastOpen: now } } })[0].entry.id === 'u1'
);

const tieredByUsage = [
  { id: 'v1', title: '配置', url: 'https://a.test', path: '书签栏 / 杂项', segments: ['书签栏', '杂项'], dateAdded: 1, host: 'a.test' },
  { id: 'v2', title: '随便', url: 'https://b.test', path: '书签栏 / 配置', segments: ['书签栏', '配置'], dateAdded: 2, host: 'b.test' },
];
check(
  '使用加权不能跨档（标题命中仍压过目录命中）',
  core.search(tieredByUsage, '配置', { stats: { v2: { opens: 999, lastOpen: now } } })[0].entry.id === 'v1'
);

console.log('\ntoRanges');
const ranges = core.toRanges([1, 2, 3, 7, 9, 10]);
check(
  '合并连续区间',
  JSON.stringify(ranges) === JSON.stringify([[1, 4], [7, 8], [9, 11]]),
  JSON.stringify(ranges)
);

console.log('\n' + (failed ? failed + ' 项失败' : '全部通过') + '\n');
process.exit(failed ? 1 : 0);
