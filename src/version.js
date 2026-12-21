/**
 * StavePad — App Version & Release Notes Metadata
 */
(function (global) {
  'use strict';

  const StavePad = (global.StavePad = global.StavePad || {});

  StavePad.VERSION = '1.2.0';
  StavePad.RELEASE_DATE = '2026-12-21';
  StavePad.RELEASES = [
    {
      version: '1.2.0',
      date: '2026-12-21',
      highlights: ['新增分类曲库，支持按分类浏览、搜索中英文曲名和查看全部曲目']
    },
    {
      version: '1.1.1',
      date: '2026-12-21',
      highlights: ['新增《与你同在》双手谱，沿用 Piano Playground 的 36 小节版本（3/4 拍，90 BPM）']
    },
    {
      version: '1.1.0',
      date: '2026-12-21',
      highlights: [
        '新增 4 套主题风格：古典琴房、现代极简、暗夜夜曲、赛博霓虹，支持本地记忆与 iPad 状态栏联动',
        '升级双手大谱表：支持「双手 / 右手 / 左手」三模式切换，左右手双色区分当前音与下一音预告，参考琴键扩展至 G2–G5',
        '新增《卡农 · 入门双手版》，全曲库共 7 首完整双手曲谱',
        '建立版本体系（VERSION / CHANGELOG / 版本弹窗）并绑定 PWA 离线缓存自动升级'
      ]
    },
    {
      version: '1.0.0',
      date: '2026-12-20',
      highlights: [
        '内置《两只老虎》《We Wish You a Merry Christmas》等 6 首完整入门曲谱',
        '支持按 BPM 跟拍推进、下一音预告、节拍器总开关与逐拍勾选控制',
        '支持 iPad 横竖屏布局、专注谱面、防息屏与 GitHub Pages + PWA 离线安装'
      ]
    }
  ];
})(typeof window !== 'undefined' ? window : globalThis);
