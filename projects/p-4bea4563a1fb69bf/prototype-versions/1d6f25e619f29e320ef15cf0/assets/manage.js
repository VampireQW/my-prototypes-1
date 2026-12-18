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
  var markerCard = $('#markerCard');
  var markerList = $('#markerList');
  var markerCount = $('#markerCount');
  var btnClearAll = $('#btnClearAll');
  var btnCollapse = $('#btnCollapse');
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
      collapsed: false,
      defaultGroup: '',
      editingId: null,
      original: null,
      baseCrop: null,
      originalCrop: null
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
        '<div class="card-meta"><span class="g-tag">' + CH.esc(CH.groupName(state, c.groupId)) + '</span>' +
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
  function regionsHtml(regions) {
    return (regions || []).map(function (r) {
      var def = CH.TYPE_DEFS.find(function (t) { return t.key === r.type; });
      if (!def) return '';
      return '<div class="region" style="--c:' + def.color + ';left:' + (r.x * 100) + '%;top:' + (r.y * 100) + '%;width:' + (r.w * 100) + '%;height:' + (r.h * 100) + '%">' +
        '<span class="region-tag">' + def.name + '</span></div>';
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
      return '<span class="region-chip" style="--c:' + def.color + '"><i></i>' + def.name + '</span>';
    }).join('');
    previewMeta.innerHTML =
      '<div class="pm-row"><span class="g-tag">' + CH.esc(CH.groupName(state, card.groupId)) + '</span>' +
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

  function syncBodyLock() {
    var locked = !editorMask.hidden || !previewMask.hidden || !confirmMask.hidden;
    document.body.classList.toggle('modal-open', locked);
  }

  /* ================= 卡头编辑器 ================= */

  var DZ_DEFAULT_TITLE = '点击或拖拽上传卡头图片';
  var DZ_DEFAULT_SUB = '支持 JPG、PNG，建议使用清晰的扫描件，单张不超过 10MB';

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
    ed = newEditorState();
    ed.defaultGroup = (filter !== 'all' && filter !== 'ungrouped') ? filter : '';
    dzTitle.textContent = DZ_DEFAULT_TITLE;
    dzSub.textContent = DZ_DEFAULT_SUB;
    resetEditorUI();
    editorTitle.textContent = '新建卡头';
    editorMask.hidden = false;
    syncBodyLock();
    goStep(1);
  }

  function openEditEditor(id) {
    var card = state.cards.find(function (c) { return c.id === id; });
    if (!card || card.builtin) return;
    ed = newEditorState();
    ed.editingId = card.id;
    var origGid = (card.groupId && state.groups.some(function (g) { return g.id === card.groupId; }))
      ? card.groupId : '';
    ed.defaultGroup = origGid;
    ed.original = {
      name: card.name,
      groupId: origGid,
      regions: JSON.stringify((card.regions || []).map(function (r) {
        return { type: r.type, x: r.x, y: r.y, w: r.w, h: r.h };
      })),
      thumb: card.thumb
    };
    dzTitle.textContent = '点击或拖拽上传新图片';
    dzSub.textContent = '上传后将替换当前卡头图片，并需重新框选与绘制基础标识';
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
      ed.regions = (card.regions || []).map(function (r) {
        return { type: r.type, x: r.x, y: r.y, w: r.w, h: r.h };
      });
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
    dropzone.classList.remove('dragover');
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
    ed.activeType = null;
    ed.collapsed = false;
    renderMarkers();
  }

  var STEP_HINTS = {
    1: '上传卡头图片后开始制作',
    2: '框选卡头区域后可进入下一步',
    3: '在右侧选择基础标识绘制，也可直接进入下一步',
    4: '确认名称与分组后保存'
  };

  function goStepRender() {
    var n = ed.step;
    editorBody.dataset.step = String(n);
    $$('.stage-pane').forEach(function (p) { p.classList.toggle('active', Number(p.dataset.pane) === n); });
    $$('.side-pane').forEach(function (p) { p.classList.toggle('active', Number(p.dataset.side) === n); });
    $$('.estep').forEach(function (b) {
      var s = Number(b.dataset.step);
      b.classList.toggle('active', s === n);
      b.classList.toggle('done', s < n);
      b.disabled = (s === 2 && !ed.image) || (s >= 3 && (!ed.image || !ed.crop));
    });
    btnPrev.hidden = n === 1;
    btnNext.textContent = n === 4 ? (ed.editingId ? '保存修改' : '保存卡头') : '下一步';
    btnNext.disabled = (n === 1 && !ed.image) || (n === 2 && !ed.crop);
    syncFootHint();
  }

  function syncFootHint() {
    if (ed.step === 1 && ed.editingId && ed.image) { footHint.textContent = '如需更换图片可重新上传，否则直接进入下一步'; return; }
    if (ed.step === 2 && ed.crop) { footHint.textContent = '已框选卡头区域，可进入下一步'; return; }
    if (ed.step === 3 && ed.regions.length) {
      footHint.textContent = '已绘制 ' + ed.regions.length + ' 个基础标识，可进入下一步';
      return;
    }
    footHint.textContent = STEP_HINTS[ed.step];
  }

  function goStep(n) {
    if (n === ed.step) { goStepRender(); return; }
    if (n >= 2 && !ed.image) return;
    if (n >= 3 && !ed.crop) return;

    if (n >= 3 && (ed.cropDirty || !ed.cropped)) {
      var cropChanged = !cropEquals(ed.crop, ed.baseCrop);
      var hadRegions = ed.regions.length > 0;
      ed.cropped = (ed.editingId && ed.originalCrop && cropEquals(ed.crop, ed.originalCrop))
        ? ed.original.thumb
        : makeCrop(1000);
      ed.baseCrop = cloneCrop(ed.crop);
      ed.cropDirty = false;
      if (cropChanged && hadRegions) {
        ed.regions = [];
        ed.activeType = null;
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
    var names = ed.regions.map(function (r) {
      var def = CH.TYPE_DEFS.find(function (t) { return t.key === r.type; });
      return def ? def.name : '';
    }).filter(Boolean);
    summaryMeta.textContent = names.length
      ? '已绘制 ' + names.length + '/4 个基础标识（' + names.join(' / ') + '）'
      : '未绘制基础标识，可保存后再补充';
  }

  function requestCloseEditor() {
    var dirty;
    if (ed.editingId) {
      var gid = groupSelect.value === '__new__' ? '__new__' : (groupSelect.value || '');
      dirty = cardNameInput.value.trim() !== ed.original.name ||
        gid !== ed.original.groupId ||
        JSON.stringify(ed.regions) !== ed.original.regions ||
        ed.cropped !== ed.original.thumb;
    } else {
      dirty = !!ed.image || !!cardNameInput.value.trim() || ed.regions.length > 0;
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
  $('#btnNewCard').addEventListener('click', function () { openEditor(); });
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

  /* ---- 上传 ---- */
  dropzone.addEventListener('click', function () { fileInput.click(); });
  dropzone.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); }
  });
  fileInput.addEventListener('change', function () {
    if (fileInput.files && fileInput.files[0]) handleFile(fileInput.files[0]);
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

  function handleFile(file) {
    if (!file.type || file.type.indexOf('image/') !== 0) { toast('请选择图片文件'); return; }
    if (file.size > 10 * 1024 * 1024) { toast('图片需小于 10MB'); return; }
    var reader = new FileReader();
    reader.onload = function () { loadEditorImage(reader.result); };
    reader.onerror = function () { toast('图片读取失败，请重试'); };
    reader.readAsDataURL(file);
  }

  function loadEditorImage(url) {
    var img = new Image();
    img.onload = function () {
      ed.image = img;
      ed.imgUrl = url;
      ed.crop = null;
      ed.baseCrop = null;
      ed.cropDirty = true;
      ed.cropped = '';
      ed.regions = [];
      ed.activeType = null;
      cropImg.src = url;
      cropFloatTip.hidden = false;
      goStep(2);
      requestAnimationFrame(function () {
        renderCropBox();
        updateCropPreview();
      });
    };
    img.onerror = function () { toast('图片加载失败，请更换图片'); };
    img.src = url;
  }

  btnSample.addEventListener('click', function () {
    loadEditorImage(CH.sampleImage());
  });

  /* ---- 框选 ---- */
  var cropDrag = null;

  cropWrap.addEventListener('pointerdown', function (e) {
    if (ed.step !== 2 || !ed.image || e.button !== 0) return;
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

  $('#btnUseFull').addEventListener('click', function () {
    if (!ed.image) return;
    ed.crop = { x: 0, y: 0, w: ed.image.naturalWidth, h: ed.image.naturalHeight };
    syncCropState();
    renderCropBox();
    updateCropPreview();
    btnNext.disabled = false;
    syncFootHint();
  });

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
      return '<div class="marker-row' + (drawn ? ' drawn' : '') + (active ? ' active' : '') +
        '" data-type="' + def.key + '" style="--c:' + def.color + '">' +
        '<span class="marker-name"><i class="dot"></i>' + def.name + '</span>' +
        '<span class="marker-row-actions">' +
        '<button class="link" type="button" data-act="draw">绘制</button>' +
        '<button class="link" type="button" data-act="clear"' + (drawn ? '' : ' disabled') + '>清除</button>' +
        '</span></div>';
    }).join('');
    markerCard.classList.toggle('collapsed', ed.collapsed);
    btnCollapse.innerHTML = (ed.collapsed ? '展开 ' : '收起 ') + CH.ICON.chevDown;
    updateDrawTip();
    syncFootHint();
  }

  function updateDrawTip() {
    var def = CH.TYPE_DEFS.find(function (t) { return t.key === ed.activeType; });
    if (def) {
      drawTip.textContent = '正在绘制「' + def.name + '」：在图片上拖拽，松开完成，Esc 取消';
      drawTip.classList.add('strong');
      drawCanvasArea.classList.add('drawing');
    } else {
      drawTip.textContent = '在右侧选择基础标识，然后在图片上拖拽绘制';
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

  btnClearAll.addEventListener('click', function () {
    if (!ed.regions.length) return;
    ed.regions = [];
    ed.activeType = null;
    regionLayer.innerHTML = '';
    finalRegionLayer.innerHTML = '';
    renderMarkers();
  });

  btnCollapse.addEventListener('click', function () {
    ed.collapsed = !ed.collapsed;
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
    ed.regions.push({ type: type, x: rect.x, y: rect.y, w: rect.w, h: rect.h });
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
    } else {
      card = {
        id: CH.uid('c'),
        name: name,
        groupId: gid || null,
        thumb: ed.cropped,
        regions: ed.regions.slice(),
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
