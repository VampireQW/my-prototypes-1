(function () {
  'use strict';

  var CH = window.CHData;
  var state = CH.load();

  var mask = document.getElementById('pickerMask');
  var tabsEl = document.getElementById('pickerTabs');
  var listEl = document.getElementById('tplList');
  var selectedEl = document.getElementById('pickerSelected');
  var confirmBtn = document.getElementById('pickerConfirm');
  var closeBtn = document.getElementById('pickerClose');
  var cancelBtn = document.getElementById('pickerCancel');
  var selectBtn = document.getElementById('tplSelect');
  var selectText = document.getElementById('tplSelectText');
  var chosenEl = document.getElementById('tplChosen');
  var chosenImg = document.getElementById('tplChosenImg');
  var chosenName = document.getElementById('tplChosenName');
  var chosenMeta = document.getElementById('tplChosenMeta');
  var changeBtn = document.getElementById('btnChangeTpl');

  var activeTab = 'all';
  var selectedId = null;
  var confirmedId = null;

  function ungroupedCards() {
    return state.cards.filter(function (c) { return CH.isUngrouped(state, c); });
  }

  function tabDefs() {
    var items = [{ id: 'all', name: '全部分组', count: state.cards.length }];
    state.groups.forEach(function (g) {
      items.push({
        id: g.id,
        name: g.name,
        count: state.cards.filter(function (c) { return c.groupId === g.id; }).length
      });
    });
    var un = ungroupedCards().length;
    if (un > 0) items.push({ id: 'ungrouped', name: '未分组', count: un });
    return items;
  }

  function cardsFor(tab) {
    if (tab === 'all') return CH.sortedCards(state);
    if (tab === 'ungrouped') return ungroupedCards();
    return state.cards.filter(function (c) { return c.groupId === tab; });
  }

  function cardById(id) {
    return state.cards.find(function (c) { return c.id === id; }) || null;
  }

  function renderTabs() {
    tabsEl.innerHTML = tabDefs().map(function (t) {
      return '<button class="ptab' + (t.id === activeTab ? ' active' : '') + '" type="button" role="tab" aria-selected="' +
        (t.id === activeTab) + '" data-tab="' + t.id + '">' + CH.esc(t.name) +
        '<span class="ptab-count">' + t.count + '</span></button>';
    }).join('');
  }

  function renderList() {
    var cards = cardsFor(activeTab);
    if (!cards.length) {
      listEl.innerHTML = '<div class="picker-empty">当前分组暂无卡头<br><a href="index.html">前往卡头管理新建</a></div>';
      return;
    }
    listEl.innerHTML = cards.map(function (c) {
      var checked = c.id === selectedId;
      var showTag = activeTab === 'all';
      return '<label class="tpl-opt' + (checked ? ' selected' : '') + '" data-id="' + c.id + '">' +
        '<input type="radio" name="tpl" value="' + c.id + '"' + (checked ? ' checked' : '') + '>' +
        '<span class="tpl-label">' + CH.esc(c.name) + '</span>' +
        (showTag ? '<span class="gtag">' + CH.esc(CH.groupName(state, c.groupId)) + '</span>' : '') +
        '<span class="tpl-preview"><img src="' + CH.esc(c.thumb) + '" alt="' + CH.esc(c.name) + '"></span>' +
        '</label>';
    }).join('');
  }

  function renderFooter() {
    var card = selectedId ? cardById(selectedId) : null;
    if (card) {
      selectedEl.innerHTML = '已选择：<b>' + CH.esc(card.name) + '</b>';
    } else {
      selectedEl.textContent = '请选择模板类型';
    }
    confirmBtn.disabled = !card;
  }

  function renderAll() {
    renderTabs();
    renderList();
    renderFooter();
  }

  tabsEl.addEventListener('click', function (e) {
    var btn = e.target.closest('.ptab');
    if (!btn) return;
    activeTab = btn.dataset.tab;
    renderAll();
  });

  listEl.addEventListener('change', function (e) {
    if (!e.target.matches('input[name="tpl"]')) return;
    selectedId = e.target.value;
    Array.prototype.forEach.call(listEl.querySelectorAll('.tpl-opt'), function (row) {
      row.classList.toggle('selected', row.dataset.id === selectedId);
    });
    renderFooter();
  });

  function showChosen(card) {
    selectText.textContent = card.name;
    selectBtn.classList.add('has-value');
    chosenImg.src = card.thumb;
    chosenName.textContent = card.name;
    chosenMeta.textContent = CH.groupName(state, card.groupId) + ' · 创建于 ' + card.createdAt;
    chosenEl.hidden = false;
  }
  function clearChosen() {
    selectText.textContent = '请选择模板类型';
    selectBtn.classList.remove('has-value');
    chosenEl.hidden = true;
    chosenImg.removeAttribute('src');
    chosenName.textContent = '';
    chosenMeta.textContent = '';
  }
  function applyChosen() {
    var card = cardById(selectedId);
    if (!card) return;
    confirmedId = selectedId;
    showChosen(card);
  }

  function syncState() {
    state = CH.load();
    var tabs = tabDefs();
    if (!tabs.some(function (t) { return t.id === activeTab; })) activeTab = 'all';
    if (selectedId && !cardById(selectedId)) selectedId = null;
    var confirmed = confirmedId ? cardById(confirmedId) : null;
    if (!confirmed) {
      if (confirmedId) {
        confirmedId = null;
        if (mask.hidden) selectedId = null;
      }
      clearChosen();
    } else {
      showChosen(confirmed);
    }
    renderAll();
  }

  function openModal() {
    var visibleCards = cardsFor(activeTab);
    if (!selectedId || !cardById(selectedId)) {
      selectedId = confirmedId && cardById(confirmedId) ? confirmedId :
        (visibleCards[0] ? visibleCards[0].id : null);
    }
    renderAll();
    mask.hidden = false;
    document.body.classList.add('modal-open');
    var current = listEl.querySelector('input[name="tpl"]:checked');
    if (current) current.focus();
    else closeBtn.focus();
  }

  function closeModal() {
    mask.hidden = true;
    document.body.classList.remove('modal-open');
    selectedId = confirmedId;
    selectBtn.focus();
  }

  confirmBtn.addEventListener('click', function () {
    if (!selectedId) return;
    applyChosen();
    closeModal();
    window.App.toast('已应用模板类型');
  });
  closeBtn.addEventListener('click', closeModal);
  cancelBtn.addEventListener('click', closeModal);
  selectBtn.addEventListener('click', openModal);
  changeBtn.addEventListener('click', openModal);

  mask.addEventListener('click', function (e) {
    if (e.target === mask) closeModal();
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !mask.hidden) closeModal();
  });

  window.addEventListener('pageshow', function (e) {
    if (e.persisted) syncState();
  });
  window.addEventListener('storage', function (e) {
    if (e.key === CH.KEY || e.key === null) syncState();
  });

  renderAll();
  openModal();
})();
