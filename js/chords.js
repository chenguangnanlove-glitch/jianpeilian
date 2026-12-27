/* 简陪练 · 吉他 & 尤克里里标准指法库、内置关卡、保留指计算、实时和弦识别引擎 */
(function (global) {
  'use strict';

  // tuning：从左到右（吉他 6→1 弦 / 尤克里里 4→1 弦）的空弦 MIDI 音高
  var INSTRUMENTS = {
    guitar: { id: 'guitar', name: '吉他', strings: 6, tuning: [40, 45, 50, 55, 59, 64] },
    ukulele: { id: 'ukulele', name: '尤克里里', strings: 4, tuning: [67, 60, 64, 69] }
  };

  var CATEGORIES = [
    { id: 'open',   name: '基础开放' },
    { id: 'barre',  name: '横按' },
    { id: '7th',    name: '七和弦' },
    { id: 'color',  name: '色彩(加音/挂留)' },
    { id: 'custom', name: '自定义' }
  ];

  function catName(inst, catId) {
    if (catId === 'barre' && inst === 'ukulele') return '进阶指法';
    for (var i = 0; i < CATEGORIES.length; i++) {
      if (CATEGORIES[i].id === catId) return CATEGORIES[i].name;
    }
    return catId;
  }

  /*
   * frets / fingers 数组顺序与图上从左到右一致（最粗弦 → 1 弦）。
   * frets：-1 制音，0 空弦，>0 品位；fingers：0 无，1 食指 … 4 小指。
   * barre：{ fret, from, to } 横按品位与覆盖的弦号（from 为较粗弦）。
   * baseFret：指板起始品位（缺省为 1）；cat：所属分组。
   */
  var CHORDS = {
    guitar: {
      // 基础开放
      C:       { cat: 'open',  name: 'C',     frets: [-1, 3, 2, 0, 1, 0],  fingers: [0, 3, 2, 0, 1, 0] },
      Am:      { cat: 'open',  name: 'Am',    frets: [-1, 0, 2, 2, 1, 0],  fingers: [0, 0, 2, 3, 1, 0] },
      G:       { cat: 'open',  name: 'G',     frets: [3, 2, 0, 0, 0, 3],   fingers: [2, 1, 0, 0, 0, 3] },
      Em:      { cat: 'open',  name: 'Em',    frets: [0, 2, 2, 0, 0, 0],   fingers: [0, 2, 3, 0, 0, 0] },
      D:       { cat: 'open',  name: 'D',     frets: [-1, -1, 0, 2, 3, 2], fingers: [0, 0, 0, 1, 3, 2] },
      Dm:      { cat: 'open',  name: 'Dm',    frets: [-1, -1, 0, 2, 3, 1], fingers: [0, 0, 0, 2, 3, 1] },
      A:       { cat: 'open',  name: 'A',     frets: [-1, 0, 2, 2, 2, 0],  fingers: [0, 0, 1, 2, 3, 0] },
      E:       { cat: 'open',  name: 'E',     frets: [0, 2, 2, 1, 0, 0],   fingers: [0, 2, 3, 1, 0, 0] },
      // 横按
      F_easy:  { cat: 'barre', name: 'F', tag: '简易',   frets: [-1, -1, 3, 2, 1, 1], fingers: [0, 0, 3, 2, 1, 1], barre: { fret: 1, from: 2, to: 1 } },
      F_barre: { cat: 'barre', name: 'F', tag: '大横按', frets: [1, 3, 3, 2, 1, 1],   fingers: [1, 3, 4, 2, 1, 1], barre: { fret: 1, from: 6, to: 1 } },
      Bm:      { cat: 'barre', name: 'Bm',    frets: [-1, 2, 4, 4, 3, 2],  fingers: [0, 1, 3, 4, 2, 1], barre: { fret: 2, from: 5, to: 1 }, baseFret: 2 },
      B:       { cat: 'barre', name: 'B',     frets: [-1, 2, 4, 4, 4, 2],  fingers: [0, 1, 2, 3, 4, 1], barre: { fret: 2, from: 5, to: 1 }, baseFret: 2 },
      Bb:      { cat: 'barre', name: 'Bb',    frets: [-1, 1, 3, 3, 3, 1],  fingers: [0, 1, 2, 3, 4, 1], barre: { fret: 1, from: 5, to: 1 } },
      Fm:      { cat: 'barre', name: 'Fm',    frets: [1, 3, 3, 1, 1, 1],   fingers: [1, 3, 4, 1, 1, 1], barre: { fret: 1, from: 6, to: 1 } },
      Fsm:     { cat: 'barre', name: 'F#m',   frets: [2, 4, 4, 2, 2, 2],   fingers: [1, 3, 4, 1, 1, 1], barre: { fret: 2, from: 6, to: 1 }, baseFret: 2 },
      Csm:     { cat: 'barre', name: 'C#m',   frets: [-1, 4, 6, 6, 5, 4],  fingers: [0, 1, 3, 4, 2, 1], barre: { fret: 4, from: 5, to: 1 }, baseFret: 4 },
      Cm:      { cat: 'barre', name: 'Cm',    frets: [-1, 3, 5, 5, 4, 3],  fingers: [0, 1, 3, 4, 2, 1], barre: { fret: 3, from: 5, to: 1 }, baseFret: 3 },
      Gm:      { cat: 'barre', name: 'Gm',    frets: [3, 5, 5, 3, 3, 3],   fingers: [1, 3, 4, 1, 1, 1], barre: { fret: 3, from: 6, to: 1 }, baseFret: 3 },
      // 七和弦
      Cmaj7:   { cat: '7th',   name: 'Cmaj7', frets: [-1, 3, 2, 0, 0, 0],  fingers: [0, 3, 2, 0, 0, 0] },
      C7:      { cat: '7th',   name: 'C7',    frets: [-1, 3, 2, 3, 1, 0],  fingers: [0, 3, 2, 4, 1, 0] },
      G7:      { cat: '7th',   name: 'G7',    frets: [3, 2, 0, 0, 0, 1],   fingers: [3, 2, 0, 0, 0, 1] },
      D7:      { cat: '7th',   name: 'D7',    frets: [-1, -1, 0, 2, 1, 2], fingers: [0, 0, 0, 2, 1, 3] },
      Dm7:     { cat: '7th',   name: 'Dm7',   frets: [-1, -1, 0, 2, 1, 1], fingers: [0, 0, 0, 2, 1, 1], barre: { fret: 1, from: 2, to: 1 } },
      A7:      { cat: '7th',   name: 'A7',    frets: [-1, 0, 2, 0, 2, 0],  fingers: [0, 0, 2, 0, 3, 0] },
      Am7:     { cat: '7th',   name: 'Am7',   frets: [-1, 0, 2, 0, 1, 0],  fingers: [0, 0, 2, 0, 1, 0] },
      E7:      { cat: '7th',   name: 'E7',    frets: [0, 2, 0, 1, 0, 0],   fingers: [0, 2, 0, 1, 0, 0] },
      Em7:     { cat: '7th',   name: 'Em7',   frets: [0, 2, 2, 0, 3, 0],   fingers: [0, 1, 2, 0, 3, 0] },
      B7:      { cat: '7th',   name: 'B7',    frets: [-1, 2, 1, 2, 0, 2],  fingers: [0, 2, 1, 3, 0, 4] },
      Fmaj7:   { cat: '7th',   name: 'Fmaj7', frets: [-1, -1, 3, 2, 1, 0], fingers: [0, 0, 3, 2, 1, 0] },
      // 色彩 / 挂留
      Cadd9:   { cat: 'color', name: 'Cadd9', frets: [-1, 3, 2, 0, 3, 0],  fingers: [0, 2, 1, 0, 3, 0] },
      Dsus4:   { cat: 'color', name: 'Dsus4', frets: [-1, -1, 0, 2, 3, 3], fingers: [0, 0, 0, 1, 2, 3] },
      Asus2:   { cat: 'color', name: 'Asus2', frets: [-1, 0, 2, 2, 0, 0],  fingers: [0, 0, 2, 3, 0, 0] },
      Asus4:   { cat: 'color', name: 'Asus4', frets: [-1, 0, 2, 2, 3, 0],  fingers: [0, 0, 1, 2, 3, 0] },
      Esus4:   { cat: 'color', name: 'Esus4', frets: [0, 2, 2, 2, 0, 0],   fingers: [0, 1, 2, 3, 0, 0] },
      Gsus4:   { cat: 'color', name: 'Gsus4', frets: [3, 3, 0, 0, 1, 3],   fingers: [2, 3, 0, 0, 1, 4] }
    },
    ukulele: {
      // 基础开放
      C:       { cat: 'open',  name: 'C',     frets: [0, 0, 0, 3], fingers: [0, 0, 0, 3] },
      Am:      { cat: 'open',  name: 'Am',    frets: [2, 0, 0, 0], fingers: [2, 0, 0, 0] },
      F:       { cat: 'open',  name: 'F',     frets: [2, 0, 1, 0], fingers: [2, 0, 1, 0] },
      G:       { cat: 'open',  name: 'G',     frets: [0, 2, 3, 2], fingers: [0, 1, 3, 2] },
      Em:      { cat: 'open',  name: 'Em',    frets: [0, 4, 3, 2], fingers: [0, 3, 2, 1] },
      Dm:      { cat: 'open',  name: 'Dm',    frets: [2, 2, 1, 0], fingers: [2, 3, 1, 0] },
      A:       { cat: 'open',  name: 'A',     frets: [2, 1, 0, 0], fingers: [2, 1, 0, 0] },
      D:       { cat: 'open',  name: 'D',     frets: [2, 2, 2, 0], fingers: [1, 2, 3, 0] },
      Gm:      { cat: 'open',  name: 'Gm',    frets: [0, 2, 3, 1], fingers: [0, 2, 3, 1] },
      Fm:      { cat: 'open',  name: 'Fm',    frets: [1, 0, 1, 3], fingers: [1, 0, 2, 4] },
      Fsm:     { cat: 'open',  name: 'F#m',   frets: [2, 1, 2, 0], fingers: [2, 1, 3, 0] },
      // 横按
      Bb:      { cat: 'barre', name: 'Bb',    frets: [3, 2, 1, 1], fingers: [3, 2, 1, 1], barre: { fret: 1, from: 2, to: 1 } },
      Bm:      { cat: 'barre', name: 'Bm',    frets: [4, 2, 2, 2], fingers: [3, 1, 1, 1], barre: { fret: 2, from: 3, to: 1 }, baseFret: 2 },
      B:       { cat: 'barre', name: 'B',     frets: [4, 3, 2, 2], fingers: [3, 2, 1, 1], barre: { fret: 2, from: 2, to: 1 }, baseFret: 2 },
      E:       { cat: 'barre', name: 'E',     frets: [4, 4, 4, 2], fingers: [2, 3, 4, 1], baseFret: 2 },
      Cm:      { cat: 'barre', name: 'Cm',    frets: [0, 3, 3, 3], fingers: [0, 1, 1, 1], barre: { fret: 3, from: 3, to: 1 }, baseFret: 2 },
      Csm:     { cat: 'barre', name: 'C#m',   frets: [1, 4, 4, 4], fingers: [1, 2, 3, 4] },
      // 七和弦
      Cmaj7:   { cat: '7th',   name: 'Cmaj7', frets: [0, 0, 0, 2], fingers: [0, 0, 0, 2] },
      C7:      { cat: '7th',   name: 'C7',    frets: [0, 0, 0, 1], fingers: [0, 0, 0, 1] },
      G7:      { cat: '7th',   name: 'G7',    frets: [0, 2, 1, 2], fingers: [0, 2, 1, 3] },
      D7:      { cat: '7th',   name: 'D7',    frets: [2, 2, 2, 3], fingers: [1, 1, 1, 2], barre: { fret: 2, from: 4, to: 1 } },
      Dm7:     { cat: '7th',   name: 'Dm7',   frets: [2, 2, 1, 3], fingers: [2, 3, 1, 4] },
      A7:      { cat: '7th',   name: 'A7',    frets: [0, 1, 0, 0], fingers: [0, 1, 0, 0] },
      Am7:     { cat: '7th',   name: 'Am7',   frets: [0, 0, 0, 0], fingers: [0, 0, 0, 0] },
      E7:      { cat: '7th',   name: 'E7',    frets: [1, 2, 0, 2], fingers: [1, 2, 0, 3] },
      Em7:     { cat: '7th',   name: 'Em7',   frets: [0, 2, 0, 2], fingers: [0, 1, 0, 2] },
      Fmaj7:   { cat: '7th',   name: 'Fmaj7', frets: [2, 4, 1, 3], fingers: [2, 4, 1, 3] },
      B7:      { cat: '7th',   name: 'B7',    frets: [2, 3, 2, 2], fingers: [1, 2, 1, 1], barre: { fret: 2, from: 4, to: 1 }, baseFret: 2 },
      // 色彩 / 挂留
      Cadd9:   { cat: 'color', name: 'Cadd9', frets: [0, 2, 0, 3], fingers: [0, 1, 0, 2] },
      Dsus4:   { cat: 'color', name: 'Dsus4', frets: [2, 2, 3, 0], fingers: [1, 2, 3, 0] },
      Gsus4:   { cat: 'color', name: 'Gsus4', frets: [0, 2, 3, 3], fingers: [0, 1, 2, 3] },
      Asus4:   { cat: 'color', name: 'Asus4', frets: [2, 2, 0, 0], fingers: [1, 2, 0, 0] }
    }
  };

  var LEVELS = {
    guitar: [
      { name: '入门第 1 关', seq: ['C', 'Am'] },
      { name: '入门第 2 关', seq: ['C', 'Am', 'F_easy', 'G'] },
      { name: '基础全开放', seq: ['G', 'Em', 'C', 'D'] },
      { name: '横按突破 · 初阶', seq: ['C', 'F_easy', 'F_barre', 'G'] },
      { name: '横按突破 · 进阶', seq: ['Am', 'F_barre', 'C', 'G', 'D', 'Bm', 'G', 'A'] }
    ],
    ukulele: [
      { name: '入门第 1 关', seq: ['C', 'Am'] },
      { name: '入门第 2 关', seq: ['C', 'Am', 'F', 'G'] },
      { name: '进阶转换 · 流行', seq: ['Am', 'F', 'C', 'G'] },
      { name: '进阶转换 · 民谣', seq: ['G', 'Em', 'C', 'D'] }
    ]
  };

  // ---------- 乐理与实时和弦识别 ----------
  var NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  var DEG_STD = ['R', 'b2', '2', 'b3', '3', '4', 'b5', '5', '#5', '6', 'b7', '7'];
  var DEG_9   = ['R', 'b2', '9', 'b3', '3', '4', 'b5', '5', '#5', '6', 'b7', '7'];

  // 常见和弦音程模板（半音数，rank 越小越优先）
  var TEMPLATES = [
    { suffix: '',      iv: [0, 4, 7],         rank: 1 },
    { suffix: 'm',     iv: [0, 3, 7],         rank: 2 },
    { suffix: '7',     iv: [0, 4, 7, 10],     rank: 3, opt: 7 },
    { suffix: 'maj7',  iv: [0, 4, 7, 11],     rank: 4, opt: 7 },
    { suffix: 'm7',    iv: [0, 3, 7, 10],     rank: 5, opt: 7 },
    { suffix: 'sus4',  iv: [0, 5, 7],         rank: 6 },
    { suffix: 'sus2',  iv: [0, 2, 7],         rank: 7 },
    { suffix: 'add9',  iv: [0, 2, 4, 7],      rank: 8, nine: true },
    { suffix: '6',     iv: [0, 4, 7, 9],      rank: 9 },
    { suffix: 'm6',    iv: [0, 3, 7, 9],      rank: 10 },
    { suffix: 'madd9', iv: [0, 2, 3, 7],      rank: 11, nine: true },
    { suffix: 'dim',   iv: [0, 3, 6],         rank: 12 },
    { suffix: 'aug',   iv: [0, 4, 8],         rank: 13 },
    { suffix: 'm7b5',  iv: [0, 3, 6, 10],     rank: 14 },
    { suffix: 'dim7',  iv: [0, 3, 6, 9],      rank: 15 },
    { suffix: '7sus4', iv: [0, 5, 7, 10],     rank: 16 },
    { suffix: 'mMaj7', iv: [0, 3, 7, 11],     rank: 17 },
    { suffix: '9',     iv: [0, 2, 4, 7, 10],  rank: 18, opt: 7, nine: true },
    { suffix: 'maj9',  iv: [0, 2, 4, 7, 11],  rank: 19, opt: 7, nine: true },
    { suffix: 'm9',    iv: [0, 2, 3, 7, 10],  rank: 20, opt: 7, nine: true },
    { suffix: '5',     iv: [0, 7],            rank: 25 }
  ];

  function eqSet(a, b) {
    if (a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }

  function analyze(inst, frets) {
    var tuning = INSTRUMENTS[inst].tuning;
    var stringNotes = [];
    var pcMap = {};
    var bassMidi = Infinity;
    var bassPc = -1;

    frets.forEach(function (f, i) {
      if (f < 0) {
        stringNotes.push(null);
        return;
      }
      var midi = tuning[i] + f;
      var pc = midi % 12;
      pcMap[pc] = true;
      if (midi < bassMidi) {
        bassMidi = midi;
        bassPc = pc;
      }
      stringNotes.push({ midi: midi, pc: pc, noteName: NOTE_NAMES[pc], degree: '', isRoot: false });
    });

    var pcs = Object.keys(pcMap).map(Number).sort(function (a, b) { return a - b; });
    var matches = [];

    if (pcs.length >= 2) {
      pcs.forEach(function (root) {
        var rel = pcs.map(function (p) { return (p - root + 12) % 12; }).sort(function (a, b) { return a - b; });
        TEMPLATES.forEach(function (tpl) {
          var exact = eqSet(rel, tpl.iv);
          var omit5 = false;
          if (!exact && tpl.opt != null) {
            var no5 = tpl.iv.filter(function (v) { return v !== tpl.opt; });
            omit5 = eqSet(rel, no5);
          }
          if (!exact && !omit5) return;
          var inv = root !== bassPc;
          var score = tpl.rank + (omit5 ? 22 : 0) + (inv ? 16 : 0);
          var rootName = NOTE_NAMES[root];
          var bassName = NOTE_NAMES[bassPc];
          matches.push({
            name: rootName + tpl.suffix + (inv ? '/' + bassName : ''),
            root: root,
            rootName: rootName,
            suffix: tpl.suffix,
            bass: bassPc,
            bassName: bassName,
            nine: !!tpl.nine,
            score: score
          });
        });
      });
      matches.sort(function (a, b) { return a.score - b.score; });
    }

    // 去重备选名
    var primary = matches[0] || null;
    var alts = [];
    var seen = {};
    if (primary) seen[primary.name] = true;
    for (var m = 1; m < matches.length && alts.length < 2; m++) {
      if (!seen[matches[m].name]) {
        seen[matches[m].name] = true;
        alts.push(matches[m].name);
      }
    }

    var degTable = primary && primary.nine ? DEG_9 : DEG_STD;
    var refRoot = primary ? primary.root : (bassPc >= 0 ? bassPc : 0);

    stringNotes.forEach(function (sn) {
      if (!sn) return;
      var diff = (sn.pc - refRoot + 12) % 12;
      sn.degree = primary ? degTable[diff] : sn.noteName;
      sn.isRoot = primary ? sn.pc === primary.root : false;
    });

    // 从根音（或低音）排序的组成音列表
    var orderedPcs = pcs.slice().sort(function (a, b) {
      return ((a - refRoot + 12) % 12) - ((b - refRoot + 12) % 12);
    });
    var tones = orderedPcs.map(function (p) {
      var diff = (p - refRoot + 12) % 12;
      return {
        pc: p,
        note: NOTE_NAMES[p],
        degree: primary ? degTable[diff] : ''
      };
    });

    return {
      primary: primary,
      alts: alts,
      stringNotes: stringNotes,
      tones: tones,
      soundedCount: pcs.length
    };
  }

  // ---------- 自定义指法编码（~x32010 / ~2010），可无缝存入 URL ----------
  function encodeCustom(frets) {
    return '~' + frets.map(function (f) {
      if (f < 0) return 'x';
      return f < 10 ? String(f) : String.fromCharCode(87 + f); // 10->a, 11->b, 12->c
    }).join('');
  }

  var customNames = {};
  function setCustomNames(map) { customNames = map || {}; }

  function parseCustom(inst, id) {
    if (!id || id.charAt(0) !== '~') return null;
    var n = INSTRUMENTS[inst].strings;
    var body = id.slice(1);
    if (body.length !== n) return null;
    var frets = [];
    for (var i = 0; i < n; i++) {
      var ch = body.charAt(i);
      if (ch === 'x' || ch === 'X') frets.push(-1);
      else if (ch >= '0' && ch <= '9') frets.push(parseInt(ch, 10));
      else if (ch >= 'a' && ch <= 'f') frets.push(ch.charCodeAt(0) - 87);
      else return null;
    }
    var pressed = frets.filter(function (f) { return f > 0; });
    var minF = pressed.length ? Math.min.apply(null, pressed) : 1;
    var maxF = pressed.length ? Math.max.apply(null, pressed) : 1;
    var baseFret = maxF > 5 ? Math.max(1, Math.min(minF, 8)) : 1;
    var saved = customNames[inst + ':' + id];
    var info = saved ? null : analyze(inst, frets);
    return {
      name: saved || (info && info.primary ? info.primary.name : '自编'),
      tag: saved ? '' : (info && info.primary ? '自编' : ''),
      frets: frets,
      fingers: frets.map(function () { return 0; }),
      baseFret: baseFret,
      custom: true
    };
  }

  function get(inst, id) {
    var lib = CHORDS[inst];
    if (lib && Object.prototype.hasOwnProperty.call(lib, id)) return lib[id];
    return parseCustom(inst, id);
  }

  // 在标准库中查找是否有完全一致的指法
  function findMatch(inst, frets) {
    var lib = CHORDS[inst];
    var ids = Object.keys(lib);
    for (var i = 0; i < ids.length; i++) {
      var f = lib[ids[i]].frets;
      if (f.length === frets.length && f.every(function (v, idx) { return v === frets[idx]; })) {
        return ids[i];
      }
    }
    return null;
  }

  function notes(inst, chord) {
    var n = INSTRUMENTS[inst].strings;
    var out = [];
    chord.frets.forEach(function (f, i) {
      if (f > 0) out.push({ s: n - i, f: f, finger: chord.fingers[i] });
    });
    return out;
  }

  function key(s, f, finger) { return s + '-' + f + '-' + finger; }

  function anchors(inst, curId, nextId) {
    var cur = get(inst, curId), nxt = get(inst, nextId);
    var set = new Set();
    if (!cur || !nxt) return set;
    var curKeys = new Set(notes(inst, cur).map(function (p) { return key(p.s, p.f, p.finger); }));
    notes(inst, nxt).forEach(function (p) {
      var k = key(p.s, p.f, p.finger);
      if (p.finger > 0 && curKeys.has(k)) set.add(k);
    });
    return set;
  }

  global.JianChords = {
    INSTRUMENTS: INSTRUMENTS,
    CATEGORIES: CATEGORIES,
    catName: catName,
    CHORDS: CHORDS,
    LEVELS: LEVELS,
    get: get,
    key: key,
    anchors: anchors,
    analyze: analyze,
    encodeCustom: encodeCustom,
    findMatch: findMatch,
    setCustomNames: setCustomNames
  };
})(window);
