(function () {
  'use strict';

  var KEY = 'cardhead-proto-v1';
  var CARD_SIZES = ['A4', 'A3', 'B4', '8K'];
  var DEFAULT_CARD_SIZE = 'A4';
  var CARD_TYPES = [
    { key: 'homework', name: '作业', hint: '作业卡头在校本、图书作业制作模板时显示' },
    { key: 'study', name: '学案', hint: '学案卡头仅在学案模板制作时显示' }
  ];
  var DEFAULT_CARD_TYPE = 'homework';
  var DEFAULT_LOCATOR_SIZE = { w: 92, h: 32 };

  var TYPE_DEFS = [
    { key: 'barcode', name: '条形码区', color: '#1677ff' },
    { key: 'studentNo', name: '填涂学号区', color: '#00a870' },
    { key: 'classInfo', name: '班级、姓名、学号区', color: '#fa8c16' },
    { key: 'handNo', name: '手写学号区', color: '#722ed1' }
  ];

  var FONT = "'PingFang SC','Microsoft YaHei','Segoe UI',sans-serif";

  var ICON = {
    grip: '<svg viewBox="0 0 12 16" width="10" height="13" fill="currentColor"><circle cx="3.5" cy="4" r="1.15"/><circle cx="8.5" cy="4" r="1.15"/><circle cx="3.5" cy="8" r="1.15"/><circle cx="8.5" cy="8" r="1.15"/><circle cx="3.5" cy="12" r="1.15"/><circle cx="8.5" cy="12" r="1.15"/></svg>',
    more: '<svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor"><circle cx="3.4" cy="8" r="1.25"/><circle cx="8" cy="8" r="1.25"/><circle cx="12.6" cy="8" r="1.25"/></svg>',
    eye: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M1.6 8s2.4-4.1 6.4-4.1S14.4 8 14.4 8s-2.4 4.1-6.4 4.1S1.6 8 1.6 8z"/><circle cx="8" cy="8" r="2.1"/></svg>',
    pencil: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M9.9 2.6l3.5 3.5L6.1 13.4l-4.1.7.7-4.1L9.9 2.6z"/><path d="M8.4 4.1l3.5 3.5"/></svg>',
    trash: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M2.5 4.5h11"/><path d="M5.5 4.5v-2h5v2"/><path d="M4 4.5l.7 9h6.6l.7-9"/><path d="M6.6 7v4.4M9.4 7v4.4"/></svg>',
    caret: '<svg viewBox="0 0 10 10" width="9" height="9" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M2.2 3.8L5 6.6l2.8-2.8"/></svg>',
    check: '<svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2 6.2l2.6 2.6L10 3.4"/></svg>',
    plus: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M8 3v10M3 8h10"/></svg>',
    close: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/></svg>',
    upload: '<svg viewBox="0 0 48 48" width="42" height="42" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="7" y="9" width="34" height="30" rx="3"/><circle cx="17" cy="19" r="3.2"/><path d="M7 33l9.5-9 7.5 7 6.5-6L41 33"/><path d="M24 22v-7M21 17.5L24 14.5l3 3"/></svg>',
    search: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><circle cx="7.2" cy="7.2" r="4.6"/><path d="M10.7 10.7L14 14"/></svg>',
    emptyBox: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M8 16l16-8 16 8v16l-16 8-16-8z"/><path d="M8 16l16 8 16-8M24 24v16"/></svg>'
  };

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function svgDataUrl(svg) {
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  /* ---------------- 预览图（对齐 p2 的卡头样式） ---------------- */
  function t(x, y, str, size, fill, weight) {
    return '<text x="' + x + '" y="' + y + '" font-size="' + (size || 11) + '" fill="' + (fill || '#8b909a') +
      '" font-family="' + FONT + '"' + (weight ? ' font-weight="' + weight + '"' : '') + '>' + str + '</text>';
  }
  function dashBox(x, y, w, h) {
    return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h +
      '" fill="#ffffff" stroke="#c6cad2" stroke-dasharray="4 3"/>';
  }
  function barcode(x, y, w, h) {
    return '<rect x="' + x + '" y="' + y + '" width="' + (w || 26) + '" height="' + (h || 10) + '" fill="#3c3f43"/>';
  }
  function line(x1, y1, x2, y2, color, w) {
    return '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 +
      '" stroke="' + (color || '#5b6069') + '" stroke-width="' + (w || 1) + '"/>';
  }
  function qr(x, y, size, seed) {
    var n = 21, c = size / n, out = '';
    function finder(fx, fy) {
      out += '<rect x="' + (x + fx * c) + '" y="' + (y + fy * c) + '" width="' + (7 * c) + '" height="' + (7 * c) + '" fill="#26282b"/>';
      out += '<rect x="' + (x + (fx + 1) * c) + '" y="' + (y + (fy + 1) * c) + '" width="' + (5 * c) + '" height="' + (5 * c) + '" fill="#ffffff"/>';
      out += '<rect x="' + (x + (fx + 2) * c) + '" y="' + (y + (fy + 2) * c) + '" width="' + (3 * c) + '" height="' + (3 * c) + '" fill="#26282b"/>';
    }
    finder(0, 0); finder(n - 7, 0); finder(0, n - 7);
    for (var i = 0; i < n; i++) {
      for (var j = 0; j < n; j++) {
        if ((i < 8 && j < 8) || (i > n - 9 && j < 8) || (i < 8 && j > n - 9)) continue;
        var h = ((i + 11) * 374761393 + (j + 7) * 668265263 + (seed || 3) * 1442695041) >>> 0;
        h = ((h ^ (h >>> 13)) * 1274126177) >>> 0;
        if (((h >>> 7) % 10) < 4.6) {
          out += '<rect x="' + (x + i * c) + '" y="' + (y + j * c) + '" width="' + c + '" height="' + c + '" fill="#26282b"/>';
        }
      }
    }
    return out;
  }

  function previewSvg(kind) {
    var W = 660, H = 260;
    var s = ['<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '">',
      '<rect width="' + W + '" height="' + H + '" fill="#ffffff"/>'];

    if (kind === 'hand8k') {
      s.push('<rect x="10.5" y="10.5" width="639" height="239" fill="#ffffff" stroke="#d8dbe0"/>');
      s.push(t(34, 40, '学号'));
      s.push(dashBox(62, 26, 162, 64));
      s.push(t(34, 156, '班级', 12, '#555b66'), line(66, 158, 224, 158));
      s.push(t(252, 156, '姓名', 12, '#555b66'), line(284, 158, 424, 158));
      s.push(qr(468, 24, 118, 7));
      s.push(t(474, 208, '分值:100分', 12, '#555b66'));
    } else if (kind === 'b4two') {
      s.push(barcode(30, 26), barcode(600, 26));
      s.push(t(34, 58, '▶ 作业编码:', 10, '#6b7078'));
      s.push(t(34, 82, '618917000002', 12, '#3c4048'));
      s.push(t(214, 50, '学号'), dashBox(244, 38, 100, 34));
      s.push(t(382, 74, '班级:', 11, '#6b7078'), line(414, 76, 474, 76));
      s.push(t(508, 74, '姓名:', 11, '#6b7078'), line(540, 76, 598, 76));
      s.push(t(330, 146, '作业 1　区域与区域发展', 20, '#26282b', 600).replace('<text ', '<text text-anchor="middle" '));
    } else if (kind === '8k3') {
      s.push(barcode(30, 28));
      s.push(t(34, 44, '学号'));
      s.push(dashBox(64, 30, 170, 62));
      s.push(t(38, 156, '班级', 12, '#555b66'), line(70, 158, 225, 158));
      s.push(t(252, 156, '姓名', 12, '#555b66'), line(284, 158, 430, 158));
      s.push('<rect x="458" y="32" width="162" height="88" fill="#ffffff" stroke="#b9bec7"/>');
      s.push(t(472, 56, '▶ 作业编码:', 10, '#6b7078'));
      s.push(t(480, 86, '916004211001', 13, '#3c4048'));
    } else if (kind === 'a4' || kind === 'a4cd') {
      s.push(barcode(30, 26), barcode(598, 26));
      if (kind === 'a4cd') s.push(barcode(558, 26, 18, 8));
      s.push(t(34, 54, '▶ 作业编码:', 10, '#6b7078'));
      s.push(t(34, 78, '916004211001', 12, '#3c4048'));
      s.push(t(214, 48, '学号'), dashBox(244, 36, 100, 34));
      s.push(t(382, 72, '班级:', 11, '#6b7078'), line(414, 74, 474, 74));
      s.push(t(508, 72, '姓名:', 11, '#6b7078'), line(540, 74, 598, 74));
      s.push(t(330, 144, '训练 12　大气的组成和受热过程', 20, '#26282b', 600).replace('<text ', '<text text-anchor="middle" '));
    } else if (kind === 'a3_4' || kind === 'a3_3') {
      var wide = kind === 'a3_3';
      s.push('<rect x="118" y="26" width="' + (wide ? 430 : 424) + '" height="' + (wide ? 160 : 150) + '" fill="#ffffff" stroke="#b9bec7"/>');
      s.push(t(140, 52, '学号'));
      s.push(dashBox(170, 40, 158, 62));
      s.push(t(140, 152, '班级', 12, '#555b66'), line(172, 154, 292, 154));
      s.push(t(322, 152, '姓名', 12, '#555b66'), line(354, 154, 470, 154));
      s.push(t(404, 52, '▶ 作业编码:', 10, '#6b7078'));
      s.push(t(412, 82, wide ? '916004211001' : '618917000002', 13, '#3c4048'));
    } else if (kind === 'a3_2') {
      s.push(barcode(30, 24), barcode(598, 24));
      s.push(t(34, 52, '▶ 作业编码:', 10, '#6b7078'));
      s.push(t(34, 76, '916004211001', 12, '#3c4048'));
      s.push(t(214, 46, '学号'), dashBox(244, 34, 100, 34));
      s.push(t(382, 70, '班级:', 11, '#6b7078'), line(414, 72, 474, 72));
      s.push(t(508, 70, '姓名:', 11, '#6b7078'), line(540, 72, 598, 72));
      s.push(t(330, 134, '周测 1　硫及其化合物', 19, '#26282b', 600).replace('<text ', '<text text-anchor="middle" '));
      s.push(line(262, 150, 398, 150, '#d9dce1'));
      s.push(t(330, 168, '（分值:100分）', 11, '#8b909a').replace('<text ', '<text text-anchor="middle" '));
    } else {
      s.push('<rect x="10.5" y="10.5" width="639" height="239" fill="#ffffff" stroke="#d8dbe0"/>');
      s.push(t(330, 130, '卡头预览', 16, '#9aa0aa').replace('<text ', '<text text-anchor="middle" '));
    }

    s.push('</svg>');
    return s.join('');
  }

  /* ---------------- 示例扫描图（用于新建卡头演示） ---------------- */
  function sampleSvg() {
    var W = 1400, H = 1050;
    var s = ['<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '">'];
    s.push('<rect width="' + W + '" height="' + H + '" fill="#ececeb"/>');
    s.push('<rect x="60" y="40" width="1280" height="970" fill="#fdfdfc" stroke="#dcdcd6"/>');

    s.push(barcode(100, 92, 42, 14));
    s.push(t(100, 132, '▶ 作业编码:', 15, '#6b7078'));
    s.push(t(100, 158, '618917000002', 17, '#3c4048'));
    s.push(t(340, 110, '学号', 15, '#8b909a'));
    s.push(dashBox(392, 88, 210, 76));
    s.push(t(760, 132, '班级:', 15, '#6b7078'), line(806, 135, 960, 135));
    s.push(t(1010, 132, '姓名:', 15, '#6b7078'), line(1056, 135, 1240, 135));
    s.push(barcode(1180, 92, 36, 12));

    s.push(t(700, 232, '单元检测一　数据的收集与整理', 36, '#26282b', 600).replace('<text ', '<text text-anchor="middle" '));
    s.push(t(700, 274, '（分值：100 分）', 16, '#8b909a').replace('<text ', '<text text-anchor="middle" '));
    s.push(line(100, 302, 1300, 302, '#cfd0ca'));

    var y = 352;
    ['一、选择题（每题 3 分，共 24 分）', '二、填空题（每题 4 分，共 16 分）', '三、解答题（共 60 分）'].forEach(function (title, idx) {
      s.push(t(100, y, title, 16, '#3c4048', 600));
      y += 34;
      for (var i = 0; i < (idx === 0 ? 3 : 2); i++) {
        s.push('<rect x="' + (120 + i * 360) + '" y="' + (y - 16) + '" width="' + (280 + (i * 37) % 60) + '" height="10" fill="#e3e3df" rx="2"/>');
      }
      y += 26;
      for (var j = 0; j < 3; j++) {
        s.push('<rect x="120" y="' + (y - 14) + '" width="' + (820 + (j * 53) % 220) + '" height="8" fill="#ecece8" rx="2"/>');
        y += 24;
      }
      s.push('<rect x="120" y="' + (y - 6) + '" width="1180" height="56" fill="none" stroke="#e2e2dc" stroke-dasharray="5 4"/>');
      y += 96;
    });

    s.push('</svg>');
    return s.join('');
  }

  /* ---------------- 种子数据 ---------------- */
  var SEED_CARD_IDS = ['c-1', 'c-2', 'c-3', 'c-4', 'c-5', 'c-6', 'c-7', 'c-8'];
  var SEED_CARD_SIZES = {
    'c-1': '8K', 'c-2': 'B4', 'c-3': '8K', 'c-4': 'A4',
    'c-5': 'A4', 'c-6': 'A3', 'c-7': 'A3', 'c-8': 'A3'
  };

  function seedState() {
    var groups = [
      { id: 'g-8k', name: '8K 系列' },
      { id: 'g-b4', name: 'B4 系列' },
      { id: 'g-a4', name: 'A4 系列' },
      { id: 'g-a3', name: 'A3 系列' }
    ];
    var defs = [
      { id: 'c-1', kind: 'hand8k', name: '手写学号(850 8K 四栏)', groupId: 'g-8k', createdAt: '2026-11-12 10:24' },
      { id: 'c-2', kind: 'b4two', name: 'B4 2栏(12位数字串)(作品框)', groupId: 'g-b4', createdAt: '2026-11-18 15:02' },
      { id: 'c-3', kind: '8k3', name: '850 8K 3栏(12位数字串)(作品框)', groupId: 'g-8k', createdAt: '2026-11-20 09:37' },
      { id: 'c-4', kind: 'a4', name: '作业A4(12位数字串)(作品框)', groupId: 'g-a4', createdAt: '2026-11-25 14:11' },
      { id: 'c-5', kind: 'a4cd', name: '作业A4(12位数字串 CD页换卡头)(作品框)', groupId: 'g-a4', createdAt: '2026-12-01 11:45' },
      { id: 'c-6', kind: 'a3_4', name: 'A3 4栏(12位数字串)(作品框)', groupId: 'g-a3', createdAt: '2026-12-03 16:20' },
      { id: 'c-7', kind: 'a3_3', name: 'A3 3栏(12位数字串)(作品框)', groupId: 'g-a3', createdAt: '2026-12-05 10:08' },
      { id: 'c-8', kind: 'a3_2', name: 'A3 2栏(12位数字串)(作品框)', groupId: 'g-a3', createdAt: '2026-12-09 09:52' }
    ];
    var cards = defs.map(function (d) {
      return {
        id: d.id,
        name: d.name,
        groupId: d.groupId,
        thumb: svgDataUrl(previewSvg(d.kind)),
        regions: [],
        handwritten: false,
        cardSize: normalizeCardSize(SEED_CARD_SIZES[d.id]),
        cardType: DEFAULT_CARD_TYPE,
        locators: null,
        locatorSize: normalizeLocatorSize(null),
        createdAt: d.createdAt,
        builtin: true
      };
    });
    return { groups: groups, cards: cards };
  }

  /* ---------------- 存储 ---------------- */
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) {
        var st = JSON.parse(raw);
        if (st && Array.isArray(st.groups) && Array.isArray(st.cards)) {
          st.cards.forEach(function (c) {
            if (SEED_CARD_IDS.indexOf(c.id) > -1) c.builtin = true;
            else if (typeof c.builtin !== 'boolean') c.builtin = false;
            c.handwritten = !!c.handwritten;
            c.cardSize = CARD_SIZES.indexOf(c.cardSize) > -1 ? c.cardSize : (SEED_CARD_SIZES[c.id] || DEFAULT_CARD_SIZE);
            c.cardType = normalizeCardType(c.cardType);
            c.locators = normalizeCardLocators(c.locators);
            c.locatorSize = normalizeLocatorSize(c.locatorSize);
          });
          return st;
        }
      }
    } catch (e) { /* 忽略并回退到种子数据 */ }
    return seedState();
  }
  function save(st) {
    try {
      localStorage.setItem(KEY, JSON.stringify(st));
      return true;
    } catch (e) {
      return false;
    }
  }
  function reset() {
    try { localStorage.removeItem(KEY); } catch (e) { /* empty */ }
  }

  /* ---------------- 工具 ---------------- */
  function normalizeCardSize(value) {
    return CARD_SIZES.indexOf(value) > -1 ? value : DEFAULT_CARD_SIZE;
  }
  function normalizeCardType(value) {
    return CARD_TYPES.some(function (t) { return t.key === value; }) ? value : DEFAULT_CARD_TYPE;
  }
  function round6(value) {
    return Math.round(value * 1e6) / 1e6;
  }
  function normalizeLocatorSize(value) {
    var w = parseInt(value && value.w, 10);
    var h = parseInt(value && value.h, 10);
    if (!isFinite(w) || w < 1) w = DEFAULT_LOCATOR_SIZE.w;
    if (!isFinite(h) || h < 1) h = DEFAULT_LOCATOR_SIZE.h;
    return {
      w: Math.min(2000, Math.max(8, Math.round(w))),
      h: Math.min(2000, Math.max(8, Math.round(h)))
    };
  }
  function normalizeLocatorRect(value) {
    if (!value || typeof value !== 'object') return null;
    var x = Number(value.x), y = Number(value.y), w = Number(value.w), h = Number(value.h);
    if (!isFinite(x) || !isFinite(y) || !isFinite(w) || !isFinite(h) || w <= 0 || h <= 0) return null;
    return { x: round6(x), y: round6(y), w: round6(w), h: round6(h) };
  }
  function normalizeCardLocators(value) {
    if (!value || typeof value !== 'object') return null;
    var topLeft = normalizeLocatorRect(value.topLeft);
    var bottomRight = normalizeLocatorRect(value.bottomRight);
    if (!topLeft && !bottomRight) return null;
    return { topLeft: topLeft, bottomRight: bottomRight };
  }
  function uid(prefix) {
    return prefix + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }
  function nowStr() {
    var d = new Date();
    function p(n) { return String(n).padStart(2, '0'); }
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function groupName(state, gid) {
    var g = state.groups.find(function (x) { return x.id === gid; });
    return g ? g.name : '未分组';
  }
  function isUngrouped(state, card) {
    return !state.groups.some(function (g) { return g.id === card.groupId; });
  }
  function sortedCards(state) {
    var out = [];
    state.groups.forEach(function (g) {
      state.cards.forEach(function (c) { if (c.groupId === g.id) out.push(c); });
    });
    state.cards.forEach(function (c) { if (isUngrouped(state, c)) out.push(c); });
    return out;
  }

  window.CHData = {
    KEY: KEY,
    CARD_SIZES: CARD_SIZES,
    DEFAULT_CARD_SIZE: DEFAULT_CARD_SIZE,
    CARD_TYPES: CARD_TYPES,
    DEFAULT_CARD_TYPE: DEFAULT_CARD_TYPE,
    DEFAULT_LOCATOR_SIZE: DEFAULT_LOCATOR_SIZE,
    normalizeCardSize: normalizeCardSize,
    normalizeCardType: normalizeCardType,
    normalizeLocatorSize: normalizeLocatorSize,
    normalizeCardLocators: normalizeCardLocators,
    TYPE_DEFS: TYPE_DEFS,
    ICON: ICON,
    esc: esc,
    svgDataUrl: svgDataUrl,
    previewSvg: previewSvg,
    sampleImage: function () { return svgDataUrl(sampleSvg()); },
    seedState: seedState,
    load: load,
    save: save,
    reset: reset,
    uid: uid,
    nowStr: nowStr,
    groupName: groupName,
    isUngrouped: isUngrouped,
    sortedCards: sortedCards
  };
})();
