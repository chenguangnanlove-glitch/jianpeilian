/* 简陪练 · 矢量 SVG 和弦图引擎（横按色条 / 起始品位 / 保留指光环 / 交互指板与音名级数模式） */
(function (global) {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';
  var FRETS = 5;      // 显示 5 格
  var SX = 30;        // 弦间距
  var FY = 36;        // 品格高度
  var PL_BASE = 18;   // 对称留白（第 1 品开放和弦居中）
  var PL_FRET = 42;   // 左侧留白（中文起始品位标注）
  var PR = 18;
  var PT = 36;        // 顶部留白（○ / ✕ / 空弦音名）
  var PB = 26;        // 底部留白（弦序标注）
  var R = 11.5;       // 指法圆点半径

  function el(tag, attrs, text) {
    var node = document.createElementNS(NS, tag);
    for (var k in attrs) node.setAttribute(k, attrs[k]);
    if (text != null) node.textContent = text;
    return node;
  }

  /**
   * @param {object} chord   JianChords 中的和弦对象
   * @param {string} inst    'guitar' | 'ukulele'
   * @param {Set}    anchors 保留指坐标集合（key = 弦-品-指），可为空
   * @param {object} opts    可选：{ labelMode: 'finger'|'note'|'degree', analysis, interactive }
   */
  function render(chord, inst, anchors, opts) {
    var C = global.JianChords;
    var n = C.INSTRUMENTS[inst].strings;
    var base = chord.baseFret || 1;
    var pl = base > 1 ? PL_FRET : PL_BASE;
    var pr = PR;
    var gw = (n - 1) * SX;
    var gh = FRETS * FY;
    var W = pl + gw + pr;
    var H = PT + gh + PB;
    anchors = anchors || new Set();
    opts = opts || {};
    var labelMode = opts.labelMode || 'finger';
    var analysis = opts.analysis || (labelMode !== 'finger' ? C.analyze(inst, chord.frets) : null);
    var interactive = !!opts.interactive;

    var svg = el('svg', {
      viewBox: '0 0 ' + W + ' ' + H,
      class: 'chord-svg chord-svg--' + inst + (interactive ? ' is-interactive' : ''),
      role: 'img',
      'aria-label': chord.name + (chord.tag ? ' ' + chord.tag : '')
    });

    var x = function (i) { return pl + i * SX; };
    var y = function (fret) { return PT + (fret - base + 0.5) * FY; };

    // 品格线
    for (var f = 0; f <= FRETS; f++) {
      svg.appendChild(el('line', { class: 'fret-line', x1: pl, y1: PT + f * FY, x2: pl + gw, y2: PT + f * FY }));
    }

    // 弦（吉他低音弦略粗）
    for (var i = 0; i < n; i++) {
      var w = inst === 'guitar' ? 1.6 + (n - 1 - i) * 0.35 : 1.8;
      svg.appendChild(el('line', { class: 'string-line', x1: x(i), y1: PT, x2: x(i), y2: PT + gh, 'stroke-width': w }));
    }

    // 弦枕 或 起始品位
    if (base === 1) {
      svg.appendChild(el('rect', { class: 'nut', x: pl - 1.5, y: PT - 6, width: gw + 3, height: 7, rx: 1.5 }));
    } else {
      svg.appendChild(el('text', { class: 'fr-label', x: pl - 8, y: PT + 0.5 * FY, dy: '0.35em', 'text-anchor': 'end' }, base + '品'));
    }

    // 顶部空弦 ○ / 制音 ✕（音名/级数模式下空弦直接显示音名或级数）
    chord.frets.forEach(function (fr, i) {
      var cx = x(i), cy = PT - 19;
      if (fr === 0) {
        if (labelMode !== 'finger' && analysis && analysis.stringNotes[i]) {
          var sn = analysis.stringNotes[i];
          var txt = labelMode === 'note' ? sn.noteName : sn.degree;
          svg.appendChild(el('circle', { class: 'open-badge' + (sn.isRoot ? ' is-root' : ''), cx: cx, cy: cy, r: 9.5 }));
          svg.appendChild(el('text', { class: 'open-text' + (sn.isRoot ? ' is-root' : ''), x: cx, y: cy, dy: '0.35em', 'text-anchor': 'middle' }, txt));
        } else {
          svg.appendChild(el('circle', { class: 'open-mark', cx: cx, cy: cy, r: 6 }));
        }
      } else if (fr < 0) {
        svg.appendChild(el('path', { class: 'mute-mark', d: 'M' + (cx - 5) + ' ' + (cy - 5) + 'L' + (cx + 5) + ' ' + (cy + 5) + 'M' + (cx + 5) + ' ' + (cy - 5) + 'L' + (cx - 5) + ' ' + (cy + 5) }));
      }
    });

    // 横按色条（仅在指法模式下合并成整条；音名/级数模式下画淡色底条以便逐弦标音）
    var barre = chord.barre;
    var inBarre = function (s, fr, finger) {
      return barre && fr === barre.fret && finger === 1 && s <= barre.from && s >= barre.to;
    };
    if (barre && barre.fret >= base && barre.fret < base + FRETS) {
      var x1 = x(n - barre.from) - R;
      var x2 = x(n - barre.to) + R;
      var by = y(barre.fret);
      if (labelMode === 'finger') {
        var anchored = false;
        for (var s = barre.to; s <= barre.from; s++) {
          if (anchors.has(C.key(s, barre.fret, 1))) anchored = true;
        }
        if (anchored) {
          svg.appendChild(el('rect', { class: 'anchor-ring', x: x1 - 4.5, y: by - R - 4.5, width: x2 - x1 + 9, height: 2 * R + 9, rx: R + 4.5 }));
        }
        svg.appendChild(el('rect', { class: 'barre', x: x1, y: by - R, width: x2 - x1, height: 2 * R, rx: R }));
        svg.appendChild(el('text', { class: 'dot-num', x: (x1 + x2) / 2, y: by, dy: '0.35em', 'text-anchor': 'middle' }, '1'));
      } else {
        svg.appendChild(el('rect', { class: 'barre-ghost', x: x1, y: by - R * 0.72, width: x2 - x1, height: R * 1.44, rx: R * 0.72 }));
      }
    }

    // 指法 / 音名 / 级数圆点
    chord.frets.forEach(function (fr, i) {
      if (fr <= 0 || fr < base || fr >= base + FRETS) return;
      var s = n - i;
      var finger = chord.fingers ? chord.fingers[i] : 0;
      if (labelMode === 'finger' && inBarre(s, fr, finger)) return;
      var cx = x(i), cy = y(fr);
      var sn = analysis && analysis.stringNotes[i];
      var isRoot = labelMode !== 'finger' && sn && sn.isRoot;

      if (anchors.has(C.key(s, fr, finger))) {
        svg.appendChild(el('circle', { class: 'anchor-ring', cx: cx, cy: cy, r: R + 4.5 }));
      }
      svg.appendChild(el('circle', { class: 'dot' + (isRoot ? ' dot-root' : ''), cx: cx, cy: cy, r: R }));

      var label = '';
      if (labelMode === 'finger') {
        label = finger ? String(finger) : '';
      } else if (sn) {
        label = labelMode === 'note' ? sn.noteName : sn.degree;
      }
      if (label) {
        var cls = 'dot-num' + (label.length >= 2 ? ' dot-num-sm' : '');
        svg.appendChild(el('text', { class: cls, x: cx, y: cy, dy: '0.35em', 'text-anchor': 'middle' }, label));
      }
    });

    // 交互点击热区（顶部空弦/制音切换 + 每个品格）
    if (interactive) {
      var hw = SX;
      for (var si = 0; si < n; si++) {
        var hx = x(si) - hw / 2;
        svg.appendChild(el('rect', {
          class: 'hit',
          x: hx, y: 2, width: hw, height: PT - 6, rx: 6,
          'data-s': si, 'data-f': 0
        }));
        for (var fi = 0; fi < FRETS; fi++) {
          svg.appendChild(el('rect', {
            class: 'hit',
            x: hx, y: PT + fi * FY, width: hw, height: FY, rx: 6,
            'data-s': si, 'data-f': base + fi
          }));
        }
      }
    }

    // 底部弦序标注（吉他 6→1，尤克里里 4→1）
    for (var snIdx = 0; snIdx < n; snIdx++) {
      svg.appendChild(el('text', {
        class: 'str-num',
        x: x(snIdx),
        y: PT + gh + 15,
        dy: '0.35em',
        'text-anchor': 'middle'
      }, String(n - snIdx)));
    }

    return svg;
  }

  global.JianSVG = { render: render };
})(window);
