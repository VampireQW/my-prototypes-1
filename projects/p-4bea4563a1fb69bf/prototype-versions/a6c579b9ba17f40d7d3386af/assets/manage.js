(function () {
  'use strict';

  var CH = window.CHData;
  var state = CH.load();
  var $ = function (s, root) { return (root || document).querySelector(s); };
  var $$ = function (s, root) { return Array.prototype.slice.call((root || document).querySelectorAll(s)); };
  var toast = function (msg) { window.App.toast(msg); };
  var clamp = function (v, min, max) { return Math.min(Math.max(v, min), max); };

  var filter = 'all';
  var keyword = '';
  var showNewGroup = false;
  var renamingGroupId = null;
  var canDragGroup = false;
  var lastDragEnd = 0;

  var groupListEl = $('#groupList');
  var cardsGrid = $('#cardsGrid');
  var searchInput = $('#searchInput');
  var groupMenu = $('#groupMenu');
  var cardGroupMenu = $('#cardGroupMenu');

  var previewMask = $('#previewMask');
  var previewTitle = $('#previewTitle');
  var previewImg = $('#previewImg');
  var previewRegions = $('#previewRegions');
  var previewMeta = $('#previewMeta');

  var confirmMask = $('#confirmMask');
  var confirmTitle = $('#confirmTitle');
  var confirmMsg = $('#confirmMsg');
  var confirmOk = $('#confirmOk');
  var confirmAction = null;

  var appEl = $('#app');
  var editorMask = $('#editorMask');
  var editorBody = $('#editorBody');
  var editorTitle = $('#editorTitle');
  var dropzone = $('#dropzone');
  var fileInput = $('#fileInput');
  var btnSample = $('#btnSample');
  var cropImg = $('#cropImg');
  var cropWrap = $('#cropWrap');
  var cropBox = $('#cropBox');
  var cropFloatTip = $('#cropFloatTip');
  var cropPreviewImg = $('#cropPreviewImg');
  var cropPreviewEmpty = $('#cropPreviewEmpty');
  var cropMeta = $('#cropMeta');
  var drawImg = $('#drawImg');
  var drawWrap = $('#drawWrap');
  var drawCanvasArea = $('#drawCanvasArea');
  var drawTip = $('#drawTip');
  var drawRect = $('#drawRect');
  var regionLayer = $('#regionLayer');
  var finalImg = $('#finalImg');
  var finalRegionLayer = $('#finalRegionLayer');
  var markerList = $('#markerList');
  var markerCount = $('#markerCount');
  var markerNote = $('#markerNote');
  var btnClearAll = $('#btnClearAll');
  var cardNameInput = $('#cardNameInput');
  var nameError = $('#nameError');
  var groupSelect = $('#groupSelect');
  var inlineNewGroup = $('#inlineNewGroup');
  var newGroupInput = $('#newGroupInput');
  var newGroupError = $('#newGroupError');
  var summaryImg = $('#summaryImg');
  var summaryMeta = $('#summaryMeta');
  var dzTitle = $('.dz-title', dropzone);
  var dzSub = $('.dz-sub', dropzone);
  var footHint = $('#footHint');
  var btnPrev = $('#btnPrev');
  var btnNext = $('#btnNext');
  var handSwitch = $('#handwrittenSwitch');
  var cardSizeSelect = $('#cardSizeSelect');
  var pdfPager = $('#pdfPager');
  var pdfPrev = $('#pdfPrev');
  var pdfNext = $('#pdfNext');
  var pdfPageInfo = $('#pdfPageInfo');

  var STUDENT_NO_DIGITS = [5, 6, 7, 8, 9, 10, 11, 12];
  var DEFAULT_STUDENT_NO_DIGITS = 5;

  var ed = newEditorState();

  function newEditorState() {
    return {
      step: 1,
      image: null,
      imgUrl: '',
      crop: null,
      cropDirty: true,
      cropped: '',
      regions: [],
      activeType: null,
      studentNoDigits: DEFAULT_STUDENT_NO_DIGITS,
      defaultGroup: '',
      editingId: null,
      original: null,
      baseCrop: null,
      originalCrop: null,
      handwritten: false,
      cardSize: CH.DEFAULT_CARD_SIZE,
      sourceDirty: false,
      pdfDoc: null,
      pdfPages: 0,
      pdfPage: 1,
      pdfBusy: false
    };
  }

  /* ================= 分组 ================= */

  function groupCounts() {
    var m = { all: state.cards.length, ungrouped: 0 };
    state.groups.forEach(function (g) { m[g.id] = 0; });
    state.cards.forEach(function (c) {
      if (state.groups.some(function (g) { return g.id === c.groupId; })) m[c.groupId] += 1;
      else m.ungrouped += 1;
    });
    return m;
  }

  function groupRowHtml(o) {
    var active = filter === o.id ? ' active' : '';
    var grip = o.fixed
      ? '<span class="s-grip" style="visibility:hidden" aria-hidden="true">' + CH.ICON.grip + '</span>'
      : '<span class="s-grip" data-role="grip">' + CH.ICON.grip + '</span>';
    var nameHtml = renamingGroupId === o.id
      ? '<input class="g-rename" id="renameInput" maxlength="12" value="' + CH.esc(o.name) + '">'
      : '<span class="g-name" data-role="name" title="' + CH.esc(o.name) + '">' + CH.esc(o.name) + '</span>';
    var more = o.fixed
      ? '<span class="g-more-ph"></span>'
      : '<button class="g-more" data-role="more" type="button" aria-label="分组操作" title="分组操作">' + CH.ICON.more + '</button>';
    return '<div class="group-item' + active + '" data-gid="' + o.id + '"' +
      (o.fixed ? '' : ' data-draggable="1" draggable="true"') + '>' +
      grip + nameHtml + '<span class="g-count">' + o.count + '</span>' + more + '</div>';
  }

  function renderGroups() {
    var c = groupCounts();
    var html = '';
    html += groupRowHtml({ id: 'all', name: '全部分组', count: c.all, fixed: true });
    html += '<div class="group-sep"></div>';
    state.groups.forEach(function (g) {
      html += groupRowHtml({ id: g.id, name: g.name, count: c[g.id] });
    });
    if (showNewGroup) {
      html += '<div class="group-new">' +
        '<input class="input" id="newGroupName" maxlength="12" placeholder="分组名称" autocomplete="off">' +
        '<button class="btn sm" id="newGroupOk" type="button">添加</button></div>';
    }
    html += '<div class="group-sep"></div>';
    html += groupRowHtml({ id: 'ungrouped', name: '未分组', count: c.ungrouped, fixed: true });
    groupListEl.innerHTML = html;
    $('#groupCountText').textContent = state.groups.length + ' 个分组';
    bindGroupEvents();
  }

  function bindGroupEvents() {
    $$('.group-item', groupListEl).forEach(function (row) {
      row.addEventListener('click', function (e) {
        if (Date.now() - lastDragEnd < 250) return;
        if (e.target.closest('[data-role="more"]') || e.target.closest('.g-rename')) return;
        if (filter === row.dataset.gid) return;
        filter = row.dataset.gid;
        renderGroups();
        renderCards();
      });
    });

    $$('[data-role="more"]', groupListEl).forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        openGroupMenu(btn, btn.closest('.group-item').dataset.gid);
      });
    });

    var renameInput = $('#renameInput');
    if (renameInput) {
      renameInput.focus();
      renameInput.select();
      var done = false;
      var commitRename = function () {
        if (done) return;
        done = true;
        var gid = renamingGroupId;
        renamingGroupId = null;
        var val = renameInput.value.trim();
        if (!val) { renderGroups(); return; }
        if (state.groups.some(function (g) { return g.id !== gid && g.name === val; })) {
          toast('已存在同名分组');
          renderGroups();
          return;
        }
        var group = state.groups.find(function (g) { return g.id === gid; });
        if (group && group.name !== val) {
          group.name = val;
          CH.save(state);
          renderCards();
          toast('分组已重命名');
        }
        renderGroups();
      };
      renameInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); commitRename(); }
        else if (e.key === 'Escape') { done = true; renamingGroupId = null; renderGroups(); }
      });
      renameInput.addEventListener('blur', commitRename);
    }

    var newName = $('#newGroupName');
    if (newName) {
      newName.focus();
      var commitNewGroup = function () {
        var val = newName.value.trim();
        if (!val) { newName.focus(); return; }
        if (state.groups.some(function (g) { return g.name === val; })) {
          toast('已存在同名分组');
          newName.focus();
          return;
        }
        state.groups.push({ id: CH.uid('g'), name: val });
        CH.save(state);
        showNewGroup = false;
        renderGroups();
        toast('分组已创建');
      };
      newName.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); commitNewGroup(); }
        else if (e.key === 'Escape') { showNewGroup = false; renderGroups(); }
      });
      $('#newGroupOk').addEventListener('click', commitNewGroup);
    }
  }

  /* ---- 分组菜单 ---- */
  var menuGid = null;

  function openGroupMenu(btn, gid) {
    closeCardGroupMenu(false);
    menuGid = gid;
    var i = state.groups.findIndex(function (g) { return g.id === gid; });
    groupMenu.innerHTML =
      '<button data-act="up" type="button" ' + (i === 0 ? 'disabled' : '') + '>上移</button>' +
      '<button data-act="down" type="button" ' + (i === state.groups.length - 1 ? 'disabled' : '') + '>下移</button>' +
      '<div class="sep"></div>' +
      '<button data-act="rename" type="button">重命名</button>' +
      '<button data-act="delete" class="danger" type="button">删除分组</button>';
    var r = btn.getBoundingClientRect();
    var mw = 132;
    groupMenu.hidden = false;
    groupMenu.style.left = Math.max(8, Math.min(r.right - mw, window.innerWidth - mw - 8)) + 'px';
    groupMenu.style.top = Math.max(8, Math.min(r.bottom + 6, window.innerHeight - 176)) + 'px';
  }
  function closeGroupMenu() {
    groupMenu.hidden = true;
    menuGid = null;
  }

  groupMenu.addEventListener('click', function (e) {
    var btn = e.target.closest('button');
    if (!btn || btn.disabled || !menuGid) return;
    var act = btn.dataset.act;
    var gid = menuGid;
    closeGroupMenu();
    var i = state.groups.findIndex(function (g) { return g.id === gid; });
    if (i < 0) return;
    if (act === 'up' && i > 0) {
      var tmp = state.groups[i - 1];
      state.groups[i - 1] = state.groups[i];
      state.groups[i] = tmp;
      CH.save(state);
      renderGroups();
      toast('分组顺序已更新');
    } else if (act === 'down' && i < state.groups.length - 1) {
      var tmp2 = state.groups[i + 1];
      state.groups[i + 1] = state.groups[i];
      state.groups[i] = tmp2;
      CH.save(state);
      renderGroups();
      toast('分组顺序已更新');
    } else if (act === 'rename') {
      renamingGroupId = gid;
      renderGroups();
    } else if (act === 'delete') {
      (function () {
        var group = state.groups[i];
        var n = state.cards.filter(function (c) { return c.groupId === gid; }).length;
        openConfirm({
          title: '删除分组',
          message: n
            ? '删除分组「' + group.name + '」后，组内 ' + n + ' 个卡头将移至「未分组」。'
            : '确定删除分组「' + group.name + '」吗？',
          okText: '删除',
          danger: true,
          onOk: function () {
            state.groups.splice(i, 1);
            state.cards.forEach(function (c) { if (c.groupId === gid) c.groupId = null; });
            CH.save(state);
            if (filter === gid) filter = 'all';
            renderGroups();
            renderCards();
            toast('分组已删除');
          }
        });
      })();
    }
  });

  document.addEventListener('click', function (e) {
    if (groupMenu.hidden) return;
    if (e.target.closest('#groupMenu') || e.target.closest('[data-role="more"]')) return;
    closeGroupMenu();
  });
  window.addEventListener('scroll', closeGroupMenu, true);
  window.addEventListener('scroll', function (e) {
    if (e.target === cardGroupMenu) return;
    closeCardGroupMenu(false);
  }, true);

  /* ---- 分组拖拽排序 ---- */
  var dragGid = null;
  var dropTarget = null;

  groupListEl.addEventListener('dragstart', function (e) {
    var row = e.target.closest('.group-item[data-draggable]');
    if (!row || !canDragGroup) { e.preventDefault(); return; }
    dragGid = row.dataset.gid;
    row.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    try { e.dataTransfer.setData('text/plain', dragGid); } catch (err) { /* empty */ }
  });

  groupListEl.addEventListener('dragover', function (e) {
    if (!dragGid) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    var row = e.target.closest('.group-item[data-draggable]');
    $$('.drop-before, .drop-after', groupListEl).forEach(function (r) {
      r.classList.remove('drop-before', 'drop-after');
    });
    dropTarget = null;
    if (!row || row.dataset.gid === dragGid) return;
    var r = row.getBoundingClientRect();
    var after = e.clientY > r.top + r.height / 2;
    row.classList.add(after ? 'drop-after' : 'drop-before');
    dropTarget = { gid: row.dataset.gid, after: after };
  });

  groupListEl.addEventListener('drop', function (e) {
    if (!dragGid || !dropTarget) return;
    e.preventDefault();
    var from = state.groups.findIndex(function (g) { return g.id === dragGid; });
    if (from < 0) return;
    var moved = state.groups.splice(from, 1)[0];
    var to = state.groups.findIndex(function (g) { return g.id === dropTarget.gid; });
    if (to < 0) to = state.groups.length;
    if (dropTarget.after) to += 1;
    state.groups.splice(to, 0, moved);
    CH.save(state);
    dragGid = null;
    dropTarget = null;
    lastDragEnd = Date.now();
    renderGroups();
    toast('分组顺序已更新');
  });

  groupListEl.addEventListener('dragend', function () {
    if (dragGid) lastDragEnd = Date.now();
    dragGid = null;
    dropTarget = null;
    $$('.dragging, .drop-before, .drop-after', groupListEl).forEach(function (r) {
      r.classList.remove('dragging', 'drop-before', 'drop-after');
    });
  });

  document.addEventListener('pointerdown', function (e) {
    canDragGroup = !!e.target.closest('.s-grip');
  });
  document.addEventListener('pointerup', function () { canDragGroup = false; });

  $('#btnNewGroup').addEventListener('click', function () {
    var openInput = $('#newGroupName');
    if (openInput) { openInput.focus(); return; }
    showNewGroup = true;
    renderGroups();
  });

  /* ================= 卡头列表 ================= */

  function filteredCards() {
    var list;
    if (filter === 'all') {
      list = CH.sortedCards(state);
    } else if (filter === 'ungrouped') {
      list = state.cards.filter(function (c) { return CH.isUngrouped(state, c); });
    } else {
      list = state.cards.filter(function (c) { return c.groupId === filter; });
    }
    if (keyword) {
      var kw = keyword.toLowerCase();
      list = list.filter(function (c) { return c.name.toLowerCase().indexOf(kw) > -1; });
    }
    return list;
  }

  function renderCards() {
    closeCardGroupMenu(false);
    var list = filteredCards();
    $('#cardsTitle').textContent = filter === 'all' ? '全部卡头'
      : filter === 'ungrouped' ? '未分组'
      : CH.groupName(state, filter);
    $('#cardsCountText').textContent = '共 ' + list.length + ' 个卡头';

    if (!list.length) {
      cardsGrid.innerHTML = '<div class="empty-block">' + CH.ICON.emptyBox +
        '<div>' + (keyword ? '没有匹配的卡头' : '该分组暂无卡头') + '</div>' +
        (keyword
          ? '<button class="btn sm" id="clearSearch" type="button">清除搜索</button>'
          : '<button class="btn sm" id="emptyNewCard" type="button">新建卡头</button>') +
        '</div>';
      var cs = $('#clearSearch');
      if (cs) cs.addEventListener('click', function () { keyword = ''; searchInput.value = ''; renderCards(); });
      var en = $('#emptyNewCard');
      if (en) en.addEventListener('click', function () { openEditor(); });
      return;
    }

    cardsGrid.innerHTML = list.map(function (c) {
      var actions = '<button data-act="preview" type="button" title="预览" aria-label="预览">' + CH.ICON.eye + '</button>';
      if (!c.builtin) {
        actions += '<button data-act="edit" type="button" title="编辑" aria-label="编辑">' + CH.ICON.pencil + '</button>' +
          '<button data-act="delete" type="button" title="删除" aria-label="删除">' + CH.ICON.trash + '</button>';
      }
      return '<article class="card-item" data-id="' + c.id + '">' +
        '<div class="card-thumb" title="预览卡头">' +
        '<img src="' + CH.esc(c.thumb) + '" alt="' + CH.esc(c.name) + '" loading="lazy">' +
        '<div class="card-actions">' + actions + '</div></div>' +
        '<div class="card-body">' +
        '<div class="card-name" title="' + CH.esc(c.name) + '">' + CH.esc(c.name) + '</div>' +
        '<div class="card-meta">' +
        '<button class="g-tag g-tag-btn" type="button" data-act="move" aria-haspopup="menu" aria-expanded="false" title="调整分组" aria-label="调整分组，当前分组：' + CH.esc(CH.groupName(state, c.groupId)) + '">' +
        '<span>' + CH.esc(CH.groupName(state, c.groupId)) + '</span>' + CH.ICON.caret + '</button>' +
        (c.handwritten ? '<span class="g-tag blue">手写题卡</span>' : '') +
        '<span class="c-date">' + CH.esc(c.createdAt) + '</span></div>' +
        '</div></article>';
    }).join('');

    $$('.card-item', cardsGrid).forEach(function (el) {
      var id = el.dataset.id;
      el.querySelector('.card-thumb').addEventListener('click', function (e) {
        if (e.target.closest('[data-act]')) return;
        openPreview(id);
      });
      el.querySelector('.card-name').addEventListener('click', function () { openPreview(id); });
      el.querySelector('[data-act="preview"]').addEventListener('click', function (e) {
        e.stopPropagation();
        openPreview(id);
      });
      el.querySelector('[data-act="move"]').addEventListener('click', function (e) {
        e.stopPropagation();
        openCardGroupMenu(this, id);
      });
      var editBtn = el.querySelector('[data-act="edit"]');
      if (editBtn) editBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        openEditor(id);
      });
      var deleteBtn = el.querySelector('[data-act="delete"]');
      if (deleteBtn) deleteBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        askDeleteCard(id);
      });
    });
  }

  function askDeleteCard(id) {
    var card = state.cards.find(function (c) { return c.id === id; });
    if (!card || card.builtin) return;
    openConfirm({
      title: '删除卡头',
      message: '确定删除「' + card.name + '」吗？删除后，模板选择弹窗中将不再展示该卡头。',
      okText: '删除',
      danger: true,
      onOk: function () {
        state.cards = state.cards.filter(function (c) { return c.id !== id; });
        CH.save(state);
        renderGroups();
        renderCards();
        toast('卡头已删除');
      }
    });
  }

  searchInput.addEventListener('input', function () {
    keyword = searchInput.value.trim();
    renderCards();
  });

  /* ---- 卡头预览 ---- */
  function normalizeStudentNoDigits(value) {
    var n = parseInt(value, 10);
    return STUDENT_NO_DIGITS.indexOf(n) > -1 ? n : DEFAULT_STUDENT_NO_DIGITS;
  }

  function cloneRegion(r) {
    var out = { type: r.type, x: r.x, y: r.y, w: r.w, h: r.h };
    if (r.type === 'studentNo') out.digits = normalizeStudentNoDigits(r.digits);
    return out;
  }

  function regionLabel(r) {
    var def = CH.TYPE_DEFS.find(function (t) { return t.key === r.type; });
    if (!def) return '';
    return r.type === 'studentNo' ? def.name + ' ' + normalizeStudentNoDigits(r.digits) + '位' : def.name;
  }

  function regionsHtml(regions) {
    return (regions || []).map(function (r) {
      var def = CH.TYPE_DEFS.find(function (t) { return t.key === r.type; });
      if (!def) return '';
      return '<div class="region" style="--c:' + def.color + ';left:' + (r.x * 100) + '%;top:' + (r.y * 100) + '%;width:' + (r.w * 100) + '%;height:' + (r.h * 100) + '%">' +
        '<span class="region-tag">' + regionLabel(r) + '</span></div>';
    }).join('');
  }

  function openPreview(id) {
    var card = state.cards.find(function (c) { return c.id === id; });
    if (!card) return;
    previewTitle.textContent = card.name;
    previewImg.src = card.thumb;
    previewRegions.innerHTML = regionsHtml(card.regions);
    var chips = (card.regions || []).map(function (r) {
      var def = CH.TYPE_DEFS.find(function (t) { return t.key === r.type; });
      if (!def) return '';
      return '<span class="region-chip" style="--c:' + def.color + '"><i></i>' + regionLabel(r) + '</span>';
    }).join('');
    previewMeta.innerHTML =
      '<div class="pm-row"><span class="g-tag">' + CH.esc(CH.groupName(state, card.groupId)) + '</span>' +
      (card.handwritten ? '<span class="g-tag blue">手写题卡</span>' : '') +
      '<span>题卡尺寸：' + CH.esc(CH.normalizeCardSize(card.cardSize)) + '</span>' +
      '<span>创建于 ' + CH.esc(card.createdAt) + '</span></div>' +
      '<div class="pm-row">基础标识：' + (chips || '<span>未绘制</span>') + '</div>';
    previewMask.hidden = false;
    syncBodyLock();
    $('#previewClose').focus();
  }
  function closePreview() {
    previewMask.hidden = true;
    syncBodyLock();
  }
  $('#previewClose').addEventListener('click', closePreview);
  previewMask.addEventListener('click', function (e) {
    if (e.target === previewMask) closePreview();
  });

  /* ---- 确认弹层 ---- */
  function openConfirm(opts) {
    confirmTitle.textContent = opts.title || '确认操作';
    confirmMsg.textContent = opts.message || '';
    confirmOk.textContent = opts.okText || '确定';
    confirmOk.className = 'btn ' + (opts.danger ? 'danger' : 'primary');
    confirmAction = opts.onOk || null;
    confirmMask.hidden = false;
    syncBodyLock();
    confirmOk.focus();
  }
  function closeConfirm() {
    confirmMask.hidden = true;
    confirmAction = null;
    syncBodyLock();
  }
  $('#confirmCancel').addEventListener('click', closeConfirm);
  confirmOk.addEventListener('click', function () {
    var fn = confirmAction;
    closeConfirm();
    if (fn) fn();
  });
  confirmMask.addEventListener('click', function (e) {
    if (e.target === confirmMask) closeConfirm();
  });

  /* ---- 卡头分组下拉菜单 ---- */
  var cardGroupId = null;
  var cardGroupBtn = null;

  function normalizedGid(card) {
    return card.groupId && state.groups.some(function (g) { return g.id === card.groupId; }) ? card.groupId : '';
  }
  function closeCardGroupMenu(refocus) {
    if (cardGroupMenu.hidden) return;
    cardGroupMenu.hidden = true;
    if (cardGroupBtn) {
      cardGroupBtn.setAttribute('aria-expanded', 'false');
      if (refocus && cardGroupBtn.isConnected) cardGroupBtn.focus();
    }
    cardGroupId = null;
    cardGroupBtn = null;
  }
  function openCardGroupMenu(btn, id) {
    var card = state.cards.find(function (c) { return c.id === id; });
    if (!card) return;
    var same = !cardGroupMenu.hidden && cardGroupId === id;
    closeCardGroupMenu(false);
    if (same) return;
    closeGroupMenu();
    cardGroupId = id;
    cardGroupBtn = btn;
    var curGid = normalizedGid(card);
    function option(gid, name) {
      var active = gid === curGid;
      return '<button type="button" role="menuitemradio" aria-checked="' + active + '" data-gid="' + CH.esc(gid) + '"' +
        (active ? ' class="active"' : '') + '>' +
        '<span class="cg-name">' + CH.esc(name) + '</span>' + (active ? CH.ICON.check : '') + '</button>';
    }
    cardGroupMenu.innerHTML = state.groups.map(function (g) {
      return option(g.id, g.name);
    }).join('') + option('', '未分组');
    btn.setAttribute('aria-expanded', 'true');
    cardGroupMenu.style.left = '0px';
    cardGroupMenu.style.top = '0px';
    cardGroupMenu.hidden = false;
    var r = btn.getBoundingClientRect();
    var mw = cardGroupMenu.offsetWidth;
    var mh = cardGroupMenu.offsetHeight;
    var left = Math.max(8, Math.min(r.left, window.innerWidth - mw - 8));
    var top = r.bottom + 6;
    if (top + mh > window.innerHeight - 8) top = Math.max(8, r.top - mh - 6);
    cardGroupMenu.style.left = left + 'px';
    cardGroupMenu.style.top = top + 'px';
    var activeItem = cardGroupMenu.querySelector('.active');
    if (activeItem) activeItem.focus({ preventScroll: true });
  }
  function moveCardToGroup(id, rawGid) {
    var card = state.cards.find(function (c) { return c.id === id; });
    if (!card) return;
    var gid = rawGid && state.groups.some(function (g) { return g.id === rawGid; }) ? rawGid : '';
    var curGid = normalizedGid(card);
    if (gid === curGid) return;
    card.groupId = gid || null;
    var ok = CH.save(state);
    var stillVisible = filter === 'all' ||
      (filter === 'ungrouped' ? !card.groupId : card.groupId === filter);
    if (!stillVisible) filter = card.groupId || 'ungrouped';
    renderGroups();
    renderCards();
    toast('已移至「' + CH.groupName(state, card.groupId) + '」');
    if (!ok) setTimeout(function () {
      toast('本地存储空间不足，刷新后分组调整会丢失');
    }, 300);
    var node = cardsGrid.querySelector('.card-item[data-id="' + card.id + '"]');
    if (node) {
      node.classList.add('flash');
      node.scrollIntoView({ block: 'nearest' });
      setTimeout(function () { node.classList.remove('flash'); }, 1900);
    }
  }
  cardGroupMenu.addEventListener('click', function (e) {
    var item = e.target.closest('button[data-gid]');
    if (!item || !cardGroupId) return;
    var id = cardGroupId;
    var gid = item.dataset.gid;
    closeCardGroupMenu(false);
    moveCardToGroup(id, gid);
  });
  cardGroupMenu.addEventListener('keydown', function (e) {
    var keys = ['ArrowDown', 'ArrowUp', 'Home', 'End'];
    if (keys.indexOf(e.key) < 0) return;
    var items = $$('button[data-gid]', cardGroupMenu);
    if (!items.length) return;
    e.preventDefault();
    var idx = items.indexOf(document.activeElement);
    if (e.key === 'Home') idx = 0;
    else if (e.key === 'End') idx = items.length - 1;
    else if (e.key === 'ArrowDown') idx = (idx + 1) % items.length;
    else idx = (idx - 1 + items.length) % items.length;
    items[idx].focus();
  });
  cardGroupMenu.addEventListener('focusout', function (e) {
    if (cardGroupMenu.hidden) return;
    var next = e.relatedTarget;
    if (next && (cardGroupMenu.contains(next) || next === cardGroupBtn)) return;
    closeCardGroupMenu(false);
  });
  document.addEventListener('click', function (e) {
    if (cardGroupMenu.hidden) return;
    if (e.target.closest('#cardGroupMenu') || e.target.closest('[data-act="move"]')) return;
    closeCardGroupMenu(false);
  });
  window.addEventListener('resize', function () { closeCardGroupMenu(false); });

  function syncBodyLock() {
    var locked = !editorMask.hidden || !previewMask.hidden || !confirmMask.hidden;
    document.body.classList.toggle('modal-open', locked);
    if (editorMask.hidden) {
      appEl.removeAttribute('aria-hidden');
      appEl.removeAttribute('inert');
    } else {
      appEl.setAttribute('aria-hidden', 'true');
      appEl.setAttribute('inert', '');
    }
  }

  /* ================= 卡头编辑器 ================= */

  var DZ_DEFAULT_TITLE = '点击或拖拽上传 PDF 文件';
  var DZ_DEFAULT_SUB = '支持 PDF 格式的试卷或答题卡，单份不超过 20MB';
  var pdfLoadSeq = 0;
  var pdfPageSeq = 0;

  function resetDzText() {
    if (ed.editingId) {
      dzTitle.textContent = '点击或拖拽上传新的 PDF';
      dzSub.textContent = '上传后将替换当前卡头，并需重新框选与绘制基础标识';
    } else {
      dzTitle.textContent = DZ_DEFAULT_TITLE;
      dzSub.textContent = DZ_DEFAULT_SUB;
    }
  }
  function releasePdfDoc() {
    pdfLoadSeq++;
    pdfPageSeq++;
    ed.pdfBusy = false;
    if (ed.pdfDoc && ed.pdfDoc.destroy) {
      try { ed.pdfDoc.destroy(); } catch (e) { /* empty */ }
    }
    ed.pdfDoc = null;
    ed.pdfPages = 0;
    ed.pdfPage = 1;
    dropzone.classList.remove('loading');
    updatePdfPager();
  }
  function updatePdfPager() {
    var show = !!(ed.pdfDoc && ed.pdfPages > 1);
    pdfPager.hidden = !show;
    if (!ed.pdfDoc || ed.pdfPages <= 1) return;
    pdfPageInfo.textContent = '第 ' + ed.pdfPage + ' / ' + ed.pdfPages + ' 页';
    pdfPrev.disabled = ed.pdfBusy || ed.pdfPage <= 1;
    pdfNext.disabled = ed.pdfBusy || ed.pdfPage >= ed.pdfPages;
  }

  function cloneCrop(c) {
    return c ? { x: c.x, y: c.y, w: c.w, h: c.h } : null;
  }
  function cropEquals(a, b) {
    if (!a || !b) return !a && !b;
    var eps = 0.5;
    return Math.abs(a.x - b.x) < eps && Math.abs(a.y - b.y) < eps &&
      Math.abs(a.w - b.w) < eps && Math.abs(a.h - b.h) < eps;
  }
  function syncCropState() {
    ed.cropDirty = !cropEquals(ed.crop, ed.baseCrop);
    if (ed.cropDirty) ed.cropped = '';
    return ed.cropDirty;
  }

  function openEditor(editId) {
    if (editId) { openEditEditor(editId); return; }
    releasePdfDoc();
    ed = newEditorState();
    ed.defaultGroup = (filter !== 'all' && filter !== 'ungrouped') ? filter : '';
    resetDzText();
    resetEditorUI();
    editorTitle.textContent = '新建卡头';
    editorMask.hidden = false;
    syncBodyLock();
    goStep(1);
  }

  function openEditEditor(id) {
    var card = state.cards.find(function (c) { return c.id === id; });
    if (!card || card.builtin) return;
    releasePdfDoc();
    ed = newEditorState();
    ed.editingId = card.id;
    var origGid = (card.groupId && state.groups.some(function (g) { return g.id === card.groupId; }))
      ? card.groupId : '';
    ed.defaultGroup = origGid;
    ed.handwritten = !!card.handwritten;
    ed.cardSize = CH.normalizeCardSize(card.cardSize);
    var savedDigits = DEFAULT_STUDENT_NO_DIGITS;
    (card.regions || []).forEach(function (r) {
      if (r.type === 'studentNo') savedDigits = normalizeStudentNoDigits(r.digits);
    });
    ed.studentNoDigits = savedDigits;
    ed.original = {
      name: card.name,
      groupId: origGid,
      handwritten: !!card.handwritten,
      cardSize: ed.cardSize,
      regions: JSON.stringify((card.regions || []).map(cloneRegion)),
      thumb: card.thumb
    };
    resetDzText();
    resetEditorUI();
    cardNameInput.value = card.name;
    groupSelect.value = ed.defaultGroup;
    editorTitle.textContent = '编辑卡头';

    var img = new Image();
    img.onload = function () {
      ed.image = img;
      ed.imgUrl = card.thumb;
      ed.crop = { x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight };
      ed.baseCrop = cloneCrop(ed.crop);
      ed.originalCrop = cloneCrop(ed.crop);
      ed.cropDirty = false;
      ed.cropped = card.thumb;
      ed.regions = (card.regions || []).map(cloneRegion);
      cropImg.src = card.thumb;
      cropFloatTip.hidden = true;
      editorMask.hidden = false;
      syncBodyLock();
      goStep(3);
    };
    img.onerror = function () { toast('卡头图片加载失败，请稍后重试'); };
    img.src = card.thumb;
  }

  function resetEditorUI() {
    fileInput.value = '';
    dropzone.classList.remove('dragover', 'loading');
    ed.pdfBusy = false;
    cropBox.classList.add('hidden');
    cropImg.removeAttribute('src');
    drawImg.removeAttribute('src');
    finalImg.removeAttribute('src');
    regionLayer.innerHTML = '';
    finalRegionLayer.innerHTML = '';
    drawRect.hidden = true;
    cropPreviewImg.hidden = true;
    cropPreviewImg.removeAttribute('src');
    cropPreviewEmpty.hidden = false;
    cropMeta.textContent = '—';
    cropFloatTip.hidden = false;
    cardNameInput.value = '';
    cardNameInput.classList.remove('invalid');
    nameError.textContent = '';
    groupSelect.innerHTML = '<option value="">未分组</option>' +
      state.groups.map(function (g) { return '<option value="' + g.id + '">' + CH.esc(g.name) + '</option>'; }).join('') +
      '<option value="__new__">＋ 新建分组…</option>';
    groupSelect.value = (ed.defaultGroup && state.groups.some(function (g) { return g.id === ed.defaultGroup; }))
      ? ed.defaultGroup : '';
    inlineNewGroup.hidden = true;
    newGroupInput.value = '';
    newGroupError.textContent = '';
    summaryImg.removeAttribute('src');
    summaryMeta.textContent = '';
    handSwitch.checked = !!ed.handwritten;
    cardSizeSelect.value = CH.normalizeCardSize(ed.cardSize);
    ed.activeType = null;
    updatePdfPager();
    renderMarkers();
  }

  var REQUIRED_REGION_TYPES = ['barcode', 'studentNo', 'handNo'];
  var REQUIRED_REGION_TIP = '请至少绘制' + CH.TYPE_DEFS.filter(function (t) {
    return REQUIRED_REGION_TYPES.indexOf(t.key) > -1;
  }).map(function (t) { return t.name; }).join('、') + '中的 1 个';

  function hasRequiredRegion() {
    return ed.regions.some(function (r) { return REQUIRED_REGION_TYPES.indexOf(r.type) > -1; });
  }

  var STEP_HINTS = {
    1: '上传 PDF 后开始制作',
    2: '框选卡头区域后可进入下一步',
    3: REQUIRED_REGION_TIP,
    4: '确认名称与分组后保存'
  };

  function goStepRender() {
    var n = ed.step;
    var missingRequired = !hasRequiredRegion();
    editorBody.dataset.step = String(n);
    $$('.stage-pane').forEach(function (p) { p.classList.toggle('active', Number(p.dataset.pane) === n); });
    $$('.side-pane').forEach(function (p) { p.classList.toggle('active', Number(p.dataset.side) === n); });
    $$('.estep').forEach(function (b) {
      var s = Number(b.dataset.step);
      b.classList.toggle('active', s === n);
      b.classList.toggle('done', s < n);
      b.disabled = (s === 2 && (!ed.image || ed.pdfBusy)) || (s >= 3 && (!ed.image || !ed.crop || ed.pdfBusy)) ||
        (s === 4 && missingRequired);
    });
    btnPrev.hidden = n === 1;
    btnNext.textContent = n === 4 ? (ed.editingId ? '保存修改' : '保存卡头') : '下一步';
    btnNext.disabled = (n === 1 && (!ed.image || ed.pdfBusy)) || (n === 2 && (!ed.crop || ed.pdfBusy)) ||
      (n === 3 && (ed.pdfBusy || missingRequired));
    updatePdfPager();
    syncFootHint();
  }

  function syncFootHint() {
    var missingRequired = ed.step === 3 && !hasRequiredRegion();
    footHint.classList.toggle('warn', missingRequired);
    if (ed.step === 1 && ed.editingId && ed.image) { footHint.textContent = '如需更换页面可重新上传 PDF，否则直接进入下一步'; return; }
    if (ed.step === 2 && ed.crop) { footHint.textContent = '已框选卡头区域，可进入下一步'; return; }
    if (ed.step === 3) {
      footHint.textContent = missingRequired
        ? REQUIRED_REGION_TIP
        : '已绘制 ' + ed.regions.length + ' 个基础标识，可进入下一步';
      return;
    }
    footHint.textContent = STEP_HINTS[ed.step];
  }

  function goStep(n) {
    if (n === ed.step) { goStepRender(); return; }
    if (ed.pdfBusy) return;
    if (n >= 2 && !ed.image) return;
    if (n >= 3 && !ed.crop) return;
    if (n === 4 && !hasRequiredRegion()) {
      toast(REQUIRED_REGION_TIP);
      return;
    }

    if (n >= 3 && (ed.cropDirty || !ed.cropped)) {
      var cropChanged = !cropEquals(ed.crop, ed.baseCrop);
      var hadRegions = ed.regions.length > 0;
      ed.cropped = (ed.editingId && !ed.sourceDirty && ed.originalCrop && cropEquals(ed.crop, ed.originalCrop))
        ? ed.original.thumb
        : makeCrop(1000);
      ed.baseCrop = cloneCrop(ed.crop);
      ed.cropDirty = false;
      if (cropChanged && hadRegions) {
        ed.regions = [];
        ed.activeType = null;
        ed.studentNoDigits = DEFAULT_STUDENT_NO_DIGITS;
        toast('框选区域已更新，基础标识已重置');
      }
    }

    if (n !== 3) ed.activeType = null;
    ed.step = n;

    if (n === 2) {
      requestAnimationFrame(function () {
        renderCropBox();
        updateCropPreview();
      });
    } else if (n === 3) {
      drawImg.src = ed.cropped;
      regionLayer.innerHTML = regionsHtml(ed.regions);
      renderMarkers();
    } else if (n === 4) {
      finalImg.src = ed.cropped;
      finalRegionLayer.innerHTML = regionsHtml(ed.regions);
      summaryImg.src = ed.cropped;
      renderSummary();
      if (!cardNameInput.value.trim()) {
        setTimeout(function () { cardNameInput.focus(); }, 60);
      }
    }
    goStepRender();
  }

  function renderSummary() {
    var names = ed.regions.map(regionLabel).filter(Boolean);
    var regionLine = names.length
      ? '已绘制 ' + names.length + '/4 个基础标识（' + names.join(' / ') + '）'
      : '未绘制基础标识';
    summaryMeta.innerHTML = '<div>题卡尺寸：' + CH.esc(CH.normalizeCardSize(ed.cardSize)) + '</div>' +
      '<div>卡头类型：' + (ed.handwritten ? '手写题卡' : '普通卡头') + '</div>' +
      '<div>' + CH.esc(regionLine) + '</div>';
  }

  function requestCloseEditor() {
    var dirty;
    if (ed.editingId) {
      var gid = groupSelect.value === '__new__' ? '__new__' : (groupSelect.value || '');
      dirty = cardNameInput.value.trim() !== ed.original.name ||
        gid !== ed.original.groupId ||
        ed.handwritten !== ed.original.handwritten ||
        ed.cardSize !== ed.original.cardSize ||
        JSON.stringify(ed.regions) !== ed.original.regions ||
        ed.cropped !== ed.original.thumb;
    } else {
      dirty = !!ed.image || !!cardNameInput.value.trim() || ed.regions.length > 0 || ed.handwritten ||
        ed.cardSize !== CH.DEFAULT_CARD_SIZE;
    }
    if (!dirty) { forceCloseEditor(); return; }
    openConfirm({
      title: ed.editingId ? '退出编辑卡头' : '退出新建卡头',
      message: ed.editingId ? '退出后本次修改不会保存，确定退出吗？' : '退出后当前编辑内容不会保存，确定退出吗？',
      okText: '退出',
      onOk: forceCloseEditor
    });
  }
  function forceCloseEditor() {
    releasePdfDoc();
    editorMask.hidden = true;
    syncBodyLock();
    fileInput.value = '';
  }

  $('#editorClose').addEventListener('click', requestCloseEditor);
  $('#btnCancel').addEventListener('click', requestCloseEditor);
  editorMask.addEventListener('click', function (e) {
    if (e.target === editorMask) requestCloseEditor();
  });
  btnPrev.addEventListener('click', function () {
    if (ed.step > 1) goStep(ed.step - 1);
  });
  $('#btnRecrop').addEventListener('click', function () {
    if (ed.crop) goStep(2);
    else toast('请先框选卡头区域');
  });
  $('#btnNewCard').addEventListener('click', function () { if (!editorMask.hidden) return; openEditor(); });
  btnNext.addEventListener('click', function () {
    if (ed.step === 1) goStep(2);
    else if (ed.step === 2) goStep(3);
    else if (ed.step === 3) goStep(4);
    else saveCard();
  });
  $$('.estep').forEach(function (btn) {
    btn.addEventListener('click', function () {
      if (btn.disabled) return;
      var n = Number(btn.dataset.step);
      if (n !== ed.step) goStep(n);
    });
  });

  handSwitch.addEventListener('change', function () {
    ed.handwritten = handSwitch.checked;
    renderSummary();
  });
  cardSizeSelect.addEventListener('change', function () {
    ed.cardSize = CH.normalizeCardSize(cardSizeSelect.value);
    renderSummary();
  });

  /* ---- 上传 ---- */
  dropzone.addEventListener('click', function () {
    if (dropzone.classList.contains('loading')) return;
    fileInput.click();
  });
  dropzone.addEventListener('keydown', function (e) {
    if (dropzone.classList.contains('loading')) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); }
  });
  fileInput.addEventListener('change', function () {
    var file = fileInput.files && fileInput.files[0];
    fileInput.value = '';
    if (file) handleFile(file);
  });
  ['dragenter', 'dragover'].forEach(function (ev) {
    dropzone.addEventListener(ev, function (e) { e.preventDefault(); dropzone.classList.add('dragover'); });
  });
  ['dragleave', 'drop'].forEach(function (ev) {
    dropzone.addEventListener(ev, function (e) { e.preventDefault(); dropzone.classList.remove('dragover'); });
  });
  dropzone.addEventListener('drop', function (e) {
    var file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) handleFile(file);
  });

  function resetDzIdle() {
    dropzone.classList.remove('loading');
    resetDzText();
  }
  function abortPdfLoadUI() {
    ed.pdfBusy = false;
    resetDzIdle();
    goStepRender();
  }
  function handleFile(file) {
    if (!file) return;
    var name = file.name || '';
    var isPdfName = /\.pdf$/i.test(name);
    var isPdfType = file.type === 'application/pdf';
    if (!isPdfName && !isPdfType) { toast('请选择 PDF 文件'); return; }
    if (file.size > 20 * 1024 * 1024) { toast('PDF 文件需小于 20MB'); return; }
    var seq = ++pdfLoadSeq;
    ed.pdfBusy = true;
    dzTitle.textContent = '正在解析 PDF…';
    dzSub.textContent = '请稍候，正在加载页面预览';
    dropzone.classList.add('loading');
    goStepRender();
    var reader = new FileReader();
    reader.onload = function () {
      if (seq !== pdfLoadSeq) return;
      var bytes = new Uint8Array(reader.result);
      var head = '';
      var n = Math.min(bytes.length, 1024);
      for (var i = 0; i < n; i++) head += String.fromCharCode(bytes[i]);
      if (head.indexOf('%PDF-') < 0) {
        abortPdfLoadUI();
        toast('请选择有效的 PDF 文件');
        return;
      }
      loadPdfBytes(bytes, seq);
    };
    reader.onerror = function () {
      if (seq !== pdfLoadSeq) return;
      abortPdfLoadUI();
      toast('PDF 读取失败，请重试');
    };
    reader.readAsArrayBuffer(file);
  }

  function renderPdfPageData(pdf, num) {
    return pdf.getPage(num).then(function (page) {
      var base = page.getViewport({ scale: 1 });
      var scale = Math.min(2.5, 1600 / base.width);
      var viewport = page.getViewport({ scale: scale });
      var canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      var ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      return page.render({ canvasContext: ctx, viewport: viewport }).promise.then(function () {
        return canvas.toDataURL('image/jpeg', 0.92);
      });
    });
  }

  function loadPdfBytes(bytes, seq) {
    if (!window.pdfjsLib) {
      abortPdfLoadUI();
      toast('PDF 组件未加载，请刷新页面后重试');
      return;
    }
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'assets/vendor/pdf.worker.min.js';
    var loadedPdf = null;
    window.pdfjsLib.getDocument({ data: bytes }).promise.then(function (pdf) {
      if (seq !== pdfLoadSeq) {
        try { pdf.destroy(); } catch (e) { /* empty */ }
        return null;
      }
      loadedPdf = pdf;
      return renderPdfPageData(pdf, 1).then(function (dataUrl) {
        if (seq !== pdfLoadSeq) {
          try { pdf.destroy(); } catch (e) { /* empty */ }
          return;
        }
        if (ed.pdfDoc && ed.pdfDoc !== pdf) {
          try { ed.pdfDoc.destroy(); } catch (e) { /* empty */ }
        }
        ed.pdfDoc = pdf;
        ed.pdfPages = pdf.numPages;
        ed.pdfPage = 1;
        ed.pdfBusy = false;
        resetDzIdle();
        loadEditorImage(dataUrl, function () {
          updatePdfPager();
          toast(pdf.numPages > 1
            ? 'PDF 已加载，共 ' + pdf.numPages + ' 页，可在框选步骤切换页面'
            : 'PDF 已加载');
        });
      });
    }).catch(function (err) {
      if (loadedPdf) { try { loadedPdf.destroy(); } catch (e) { /* empty */ } }
      if (seq !== pdfLoadSeq) return;
      abortPdfLoadUI();
      if (err && err.name === 'PasswordException') toast('暂不支持带密码的 PDF，请解除密码后重试');
      else toast('PDF 解析失败，请更换文件后重试');
    });
  }

  function switchPdfPage(delta) {
    if (!ed.pdfDoc || ed.pdfBusy) return;
    var target = ed.pdfPage + delta;
    if (target < 1 || target > ed.pdfPages) return;
    var seq = ++pdfPageSeq;
    var loadSeq = pdfLoadSeq;
    var pdf = ed.pdfDoc;
    ed.pdfBusy = true;
    goStepRender();
    renderPdfPageData(pdf, target).then(function (dataUrl) {
      if (seq !== pdfPageSeq || loadSeq !== pdfLoadSeq || ed.pdfDoc !== pdf) return;
      ed.pdfPage = target;
      var hadRegions = ed.regions.length > 0;
      ed.regions = [];
      ed.activeType = null;
      ed.studentNoDigits = DEFAULT_STUDENT_NO_DIGITS;
      loadEditorImage(dataUrl, function () {
        updatePdfPager();
        toast('已切换到第 ' + target + ' 页' + (hadRegions ? '，基础标识已重置' : ''));
      });
    }).catch(function () {
      if (seq !== pdfPageSeq || loadSeq !== pdfLoadSeq) return;
      ed.pdfBusy = false;
      goStepRender();
      toast('页面加载失败，请重试');
    });
  }
  pdfPrev.addEventListener('click', function () { switchPdfPage(-1); });
  pdfNext.addEventListener('click', function () { switchPdfPage(1); });

  function loadEditorImage(url, onLoaded) {
    var img = new Image();
    img.onload = function () {
      ed.pdfBusy = false;
      ed.image = img;
      ed.imgUrl = url;
      ed.sourceDirty = true;
      ed.crop = null;
      ed.baseCrop = null;
      ed.cropDirty = true;
      ed.cropped = '';
      ed.regions = [];
      ed.activeType = null;
      ed.studentNoDigits = DEFAULT_STUDENT_NO_DIGITS;
      cropImg.src = url;
      cropFloatTip.hidden = false;
      goStep(2);
      requestAnimationFrame(function () {
        renderCropBox();
        updateCropPreview();
        updatePdfPager();
      });
      if (typeof onLoaded === 'function') onLoaded();
    };
    img.onerror = function () {
      ed.pdfBusy = false;
      if (!editorMask.hidden) goStepRender();
      toast('页面加载失败，请重试');
    };
    img.src = url;
  }

  btnSample.addEventListener('click', function () {
    releasePdfDoc();
    loadEditorImage(CH.sampleImage());
  });

  /* ---- 框选 ---- */
  var cropDrag = null;

  cropWrap.addEventListener('pointerdown', function (e) {
    if (ed.step !== 2 || !ed.image || ed.pdfBusy || e.button !== 0) return;
    var rect = cropWrap.getBoundingClientRect();
    if (!rect.width) return;
    var scale = ed.image.naturalWidth / rect.width;
    var px = clamp(e.clientX - rect.left, 0, rect.width);
    var py = clamp(e.clientY - rect.top, 0, rect.height);
    var handle = e.target.closest('.handle');
    var inBox = ed.crop && px * scale >= ed.crop.x && px * scale <= ed.crop.x + ed.crop.w &&
      py * scale >= ed.crop.y && py * scale <= ed.crop.y + ed.crop.h;

    if (handle && ed.crop) {
      cropDrag = { mode: 'resize', dir: handle.dataset.h, rect: Object.assign({}, ed.crop), orig: cloneCrop(ed.crop) };
    } else if (inBox) {
      cropDrag = { mode: 'move', rect: Object.assign({}, ed.crop), orig: cloneCrop(ed.crop), startX: e.clientX, startY: e.clientY };
    } else {
      cropDrag = { mode: 'new', startX: px * scale, startY: py * scale, orig: cloneCrop(ed.crop) };
      ed.crop = null;
      renderCropBox();
    }
    e.preventDefault();
  });

  window.addEventListener('pointermove', function (e) {
    if (!cropDrag) return;
    var rect = cropWrap.getBoundingClientRect();
    if (!rect.width || !ed.image) return;
    var scale = ed.image.naturalWidth / rect.width;
    var W = ed.image.naturalWidth;
    var H = ed.image.naturalHeight;
    var minSize = Math.max(24, 12 * scale);

    if (cropDrag.mode === 'new' || cropDrag.mode === 'move') {
      var x = clamp(e.clientX - rect.left, 0, rect.width) * scale;
      var y = clamp(e.clientY - rect.top, 0, rect.height) * scale;
      if (cropDrag.mode === 'new') {
        var lx = Math.min(cropDrag.startX, x);
        var ly = Math.min(cropDrag.startY, y);
        ed.crop = { x: lx, y: ly, w: Math.abs(x - cropDrag.startX), h: Math.abs(y - cropDrag.startY) };
      } else {
        var dx = (e.clientX - cropDrag.startX) * scale;
        var dy = (e.clientY - cropDrag.startY) * scale;
        ed.crop = {
          x: clamp(cropDrag.rect.x + dx, 0, W - cropDrag.rect.w),
          y: clamp(cropDrag.rect.y + dy, 0, H - cropDrag.rect.h),
          w: cropDrag.rect.w,
          h: cropDrag.rect.h
        };
      }
    } else if (cropDrag.mode === 'resize') {
      var cx = clamp(e.clientX - rect.left, 0, rect.width) * scale;
      var cy = clamp(e.clientY - rect.top, 0, rect.height) * scale;
      var left = cropDrag.rect.x;
      var top = cropDrag.rect.y;
      var right = cropDrag.rect.x + cropDrag.rect.w;
      var bottom = cropDrag.rect.y + cropDrag.rect.h;
      if (cropDrag.dir.indexOf('w') > -1) left = clamp(cx, 0, right - minSize);
      if (cropDrag.dir.indexOf('e') > -1) right = clamp(cx, left + minSize, W);
      if (cropDrag.dir.indexOf('n') > -1) top = clamp(cy, 0, bottom - minSize);
      if (cropDrag.dir.indexOf('s') > -1) bottom = clamp(cy, top + minSize, H);
      ed.crop = { x: left, y: top, w: right - left, h: bottom - top };
    }
    renderCropBox();
  });

  window.addEventListener('pointerup', finishCropDrag);

  function finishCropDrag() {
    if (!cropDrag) return;
    var original = cropDrag.orig;
    cropDrag = null;
    var rect = cropWrap.getBoundingClientRect();
    var scale = rect.width && ed.image ? ed.image.naturalWidth / rect.width : 1;
    var minSize = Math.max(24, 12 * scale);

    if (!ed.crop || ed.crop.w < minSize || ed.crop.h < minSize) {
      ed.crop = original || null;
    }
    syncCropState();
    renderCropBox();
    updateCropPreview();
    btnNext.disabled = !ed.crop;
    syncFootHint();
  }

  function cancelCropDrag() {
    if (!cropDrag) return;
    ed.crop = cropDrag.orig || null;
    cropDrag = null;
    syncCropState();
    renderCropBox();
    updateCropPreview();
    btnNext.disabled = !ed.crop;
    syncFootHint();
  }

  function renderCropBox() {
    if (!ed.crop || !cropImg.clientWidth) {
      cropBox.classList.add('hidden');
      return;
    }
    var d = cropImg.clientWidth / cropImg.naturalWidth;
    cropBox.classList.remove('hidden');
    cropBox.style.left = (ed.crop.x * d) + 'px';
    cropBox.style.top = (ed.crop.y * d) + 'px';
    cropBox.style.width = (ed.crop.w * d) + 'px';
    cropBox.style.height = (ed.crop.h * d) + 'px';
    cropFloatTip.hidden = !!ed.crop;
  }

  function updateCropPreview() {
    if (!ed.crop || !ed.image) {
      cropPreviewImg.hidden = true;
      cropPreviewEmpty.hidden = false;
      cropMeta.textContent = '—';
      cropFloatTip.hidden = false;
      return;
    }
    cropPreviewImg.src = makeCrop(640);
    cropPreviewImg.hidden = false;
    cropPreviewEmpty.hidden = true;
    cropMeta.textContent = Math.round(ed.crop.w) + ' × ' + Math.round(ed.crop.h) + ' px';
    cropFloatTip.hidden = true;
    if (ed.step === 2) syncFootHint();
  }

  function makeCrop(maxW) {
    var rect = ed.crop;
    var scale = Math.min(1, maxW / rect.w);
    var canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(rect.w * scale));
    canvas.height = Math.max(1, Math.round(rect.h * scale));
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(ed.image, rect.x, rect.y, rect.w, rect.h, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.86);
  }

  window.addEventListener('resize', function () {
    if (!editorMask.hidden) renderCropBox();
  });

  /* ---- 基础标识绘制 ---- */
  var drawDrag = null;

  function renderMarkers() {
    markerCount.textContent = '(' + ed.regions.length + '/4)';
    btnClearAll.disabled = ed.regions.length === 0;
    markerList.innerHTML = CH.TYPE_DEFS.map(function (def) {
      var drawn = ed.regions.some(function (r) { return r.type === def.key; });
      var active = ed.activeType === def.key;
      var digitsHtml = '';
      if (def.key === 'studentNo') {
        var currentDigits = normalizeStudentNoDigits(ed.studentNoDigits);
        digitsHtml = '<label class="marker-digits">位数' +
          '<select data-role="digits" aria-label="填涂学号区位数">' +
          STUDENT_NO_DIGITS.map(function (n) {
            return '<option value="' + n + '"' + (n === currentDigits ? ' selected' : '') + '>' + n + '位</option>';
          }).join('') +
          '</select></label>';
      }
      return '<div class="marker-row' + (drawn ? ' drawn' : '') + (active ? ' active' : '') +
        '" data-type="' + def.key + '" style="--c:' + def.color + '">' +
        '<span class="marker-name"><i class="dot"></i>' + def.name + '</span>' +
        '<span class="marker-row-actions">' + digitsHtml +
        '<button class="link" type="button" data-act="draw">绘制</button>' +
        '<button class="link" type="button" data-act="clear"' + (drawn ? '' : ' disabled') + '>清除</button>' +
        '</span></div>';
    }).join('');
    markerNote.classList.toggle('warn', !hasRequiredRegion());
    updateDrawTip();
    goStepRender();
  }

  function updateDrawTip() {
    var def = CH.TYPE_DEFS.find(function (t) { return t.key === ed.activeType; });
    if (def) {
      drawTip.textContent = '正在绘制「' + def.name + '」：在页面上拖拽，松开完成，Esc 取消';
      drawTip.classList.add('strong');
      drawCanvasArea.classList.add('drawing');
    } else {
      drawTip.textContent = '在右侧选择基础标识，然后在页面上拖拽绘制';
      drawTip.classList.remove('strong');
      drawCanvasArea.classList.remove('drawing');
    }
  }

  markerList.addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-act]');
    if (!btn || btn.disabled) return;
    var type = btn.closest('.marker-row').dataset.type;
    if (btn.dataset.act === 'draw') {
      ed.activeType = ed.activeType === type ? null : type;
      renderMarkers();
      return;
    }
    ed.regions = ed.regions.filter(function (r) { return r.type !== type; });
    if (ed.activeType === type) ed.activeType = null;
    regionLayer.innerHTML = regionsHtml(ed.regions);
    finalRegionLayer.innerHTML = regionsHtml(ed.regions);
    renderMarkers();
  });

  markerList.addEventListener('change', function (e) {
    var sel = e.target.closest('select[data-role="digits"]');
    if (!sel) return;
    ed.studentNoDigits = normalizeStudentNoDigits(sel.value);
    var region = ed.regions.find(function (r) { return r.type === 'studentNo'; });
    if (region) {
      region.digits = ed.studentNoDigits;
      regionLayer.innerHTML = regionsHtml(ed.regions);
      finalRegionLayer.innerHTML = regionsHtml(ed.regions);
    }
  });

  btnClearAll.addEventListener('click', function () {
    if (!ed.regions.length) return;
    ed.regions = [];
    ed.activeType = null;
    regionLayer.innerHTML = '';
    finalRegionLayer.innerHTML = '';
    renderMarkers();
  });

  drawWrap.addEventListener('pointerdown', function (e) {
    if (ed.step !== 3 || !ed.activeType || e.button !== 0) return;
    var rect = drawWrap.getBoundingClientRect();
    if (!rect.width) return;
    var x = clamp(e.clientX - rect.left, 0, rect.width) / rect.width;
    var y = clamp(e.clientY - rect.top, 0, rect.height) / rect.height;
    drawDrag = { type: ed.activeType, x0: x, y0: y, rect: null };
    drawRect.hidden = false;
    drawRect.style.left = (x * 100) + '%';
    drawRect.style.top = (y * 100) + '%';
    drawRect.style.width = '0%';
    drawRect.style.height = '0%';
    e.preventDefault();
  });

  window.addEventListener('pointermove', function (e) {
    if (!drawDrag) return;
    var rect = drawWrap.getBoundingClientRect();
    if (!rect.width) return;
    var x = clamp(e.clientX - rect.left, 0, rect.width) / rect.width;
    var y = clamp(e.clientY - rect.top, 0, rect.height) / rect.height;
    var lx = Math.min(drawDrag.x0, x);
    var ly = Math.min(drawDrag.y0, y);
    var w = Math.abs(x - drawDrag.x0);
    var h = Math.abs(y - drawDrag.y0);
    drawRect.style.left = (lx * 100) + '%';
    drawRect.style.top = (ly * 100) + '%';
    drawRect.style.width = (w * 100) + '%';
    drawRect.style.height = (h * 100) + '%';
    drawDrag.rect = { x: lx, y: ly, w: w, h: h };
  });

  window.addEventListener('pointerup', finishDraw);

  function finishDraw() {
    if (!drawDrag) return;
    var type = drawDrag.type;
    var rect = drawDrag.rect;
    drawDrag = null;
    drawRect.hidden = true;
    if (!rect || rect.w < 0.02 || rect.h < 0.012) return;
    ed.regions = ed.regions.filter(function (r) { return r.type !== type; });
    var region = { type: type, x: rect.x, y: rect.y, w: rect.w, h: rect.h };
    if (type === 'studentNo') region.digits = normalizeStudentNoDigits(ed.studentNoDigits);
    ed.regions.push(region);
    ed.activeType = null;
    regionLayer.innerHTML = regionsHtml(ed.regions);
    finalRegionLayer.innerHTML = regionsHtml(ed.regions);
    renderMarkers();
  }

  window.addEventListener('pointercancel', function () {
    cancelCropDrag();
    if (drawDrag) {
      drawDrag = null;
      drawRect.hidden = true;
    }
  });

  /* ---- 保存表单 ---- */
  $('#saveForm').addEventListener('submit', function (e) { e.preventDefault(); });
  groupSelect.addEventListener('change', function () {
    var isNew = groupSelect.value === '__new__';
    inlineNewGroup.hidden = !isNew;
    newGroupError.textContent = '';
    if (isNew) newGroupInput.focus();
  });

  $('#btnCreateGroupInline').addEventListener('click', function () {
    var val = newGroupInput.value.trim();
    newGroupError.textContent = '';
    if (!val) { newGroupError.textContent = '请输入分组名称'; newGroupInput.focus(); return; }
    if (state.groups.some(function (g) { return g.name === val; })) {
      newGroupError.textContent = '已存在同名分组';
      newGroupInput.focus();
      return;
    }
    var g = { id: CH.uid('g'), name: val };
    state.groups.push(g);
    CH.save(state);
    groupSelect.innerHTML = '<option value="">未分组</option>' +
      state.groups.map(function (x) { return '<option value="' + x.id + '">' + CH.esc(x.name) + '</option>'; }).join('') +
      '<option value="__new__">＋ 新建分组…</option>';
    groupSelect.value = g.id;
    inlineNewGroup.hidden = true;
    newGroupInput.value = '';
    renderGroups();
    toast('分组已创建');
  });

  cardNameInput.addEventListener('input', function () {
    cardNameInput.classList.remove('invalid');
    nameError.textContent = '';
  });

  function saveCard() {
    var editing = !!ed.editingId;
    var target = editing ? state.cards.find(function (c) { return c.id === ed.editingId; }) : null;
    if (editing && (!target || target.builtin)) {
      forceCloseEditor();
      toast('该卡头不可编辑');
      return;
    }
    if (!hasRequiredRegion()) {
      toast(REQUIRED_REGION_TIP);
      if (ed.step !== 3) goStep(3);
      return;
    }

    var name = cardNameInput.value.trim();
    nameError.textContent = '';
    cardNameInput.classList.remove('invalid');
    if (!name) {
      cardNameInput.classList.add('invalid');
      nameError.textContent = '请输入卡头名称';
      cardNameInput.focus();
      return;
    }
    if (state.cards.some(function (c) { return c.name === name && c.id !== ed.editingId; })) {
      cardNameInput.classList.add('invalid');
      nameError.textContent = '已存在同名卡头';
      cardNameInput.focus();
      return;
    }

    var gid = groupSelect.value;
    newGroupError.textContent = '';
    if (gid === '__new__') {
      var gn = newGroupInput.value.trim();
      if (!gn) { newGroupError.textContent = '请输入分组名称'; newGroupInput.focus(); return; }
      var exist = state.groups.find(function (g) { return g.name === gn; });
      if (exist) {
        gid = exist.id;
      } else {
        var g = { id: CH.uid('g'), name: gn };
        state.groups.push(g);
        gid = g.id;
      }
    }
    if (gid && !state.groups.some(function (g) { return g.id === gid; })) gid = '';

    var card;
    if (editing) {
      card = target;
      card.name = name;
      card.groupId = gid || null;
      card.thumb = ed.cropped;
      card.regions = ed.regions.slice();
      card.handwritten = !!ed.handwritten;
      card.cardSize = CH.normalizeCardSize(ed.cardSize);
    } else {
      card = {
        id: CH.uid('c'),
        name: name,
        groupId: gid || null,
        thumb: ed.cropped,
        regions: ed.regions.slice(),
        handwritten: !!ed.handwritten,
        cardSize: CH.normalizeCardSize(ed.cardSize),
        createdAt: CH.nowStr(),
        builtin: false
      };
      state.cards.push(card);
    }
    var ok = CH.save(state);

    forceCloseEditor();
    if (editing) {
      var stillVisible = filter === 'all' ||
        (filter === 'ungrouped' ? !card.groupId : card.groupId === filter);
      if (!stillVisible) filter = card.groupId || 'ungrouped';
    } else {
      filter = card.groupId || 'ungrouped';
    }
    keyword = '';
    searchInput.value = '';
    renderGroups();
    renderCards();
    toast(editing ? '卡头已更新' : '卡头已创建');
    if (!ok) setTimeout(function () {
      toast('本地存储空间不足，刷新页面后' + (editing ? '修改' : '该卡头') + '会丢失');
    }, 300);

    var node = cardsGrid.querySelector('.card-item[data-id="' + card.id + '"]');
    if (node) {
      node.classList.add('flash');
      node.scrollIntoView({ block: 'nearest' });
      setTimeout(function () { node.classList.remove('flash'); }, 1900);
    }
  }

  /* ================= 全局键盘 ================= */
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if (!groupMenu.hidden) { closeGroupMenu(); return; }
    if (!cardGroupMenu.hidden) { closeCardGroupMenu(true); return; }
    if (!confirmMask.hidden) { closeConfirm(); return; }
    if (!previewMask.hidden) { closePreview(); return; }
    if (!editorMask.hidden) {
      if (ed.activeType) {
        ed.activeType = null;
        renderMarkers();
        return;
      }
      requestCloseEditor();
    }
  });

  /* ================= 初始化 ================= */
  renderGroups();
  renderCards();
})();
