/* =========================================================
   独立全屏「作业订正评阅工作台」(review.js) — 最终版
   - 移除「随机抽查 / 逐份检查」Tab，按作业默认展示全班已交订正（未评置顶、已评沉底）
   - 顶栏左：返回 + 「按作业 | 按学生」双模式切换 + 上下文与筛选
   - 顶栏右：按作业显学校抽查目标（默认 100%）；按学生采用方案 A（显当前学生已评进度，作业旁轻胶囊显本作业校级抽查进度/已达标）
   - 底层记录唯一互通：按学生评阅实时累加至对应作业的校级达标进度与各端状态
   ========================================================= */
(function () {
  const S = window.V2Store;
  const $ = (id) => document.getElementById(id);
  const MAX_COMMENTS = 10;

  const qs = new URLSearchParams(window.location.search);
  let state = S.loadState();
  if (qs.get('scope')) state.activeAssignmentScope = qs.get('scope');
  if (qs.get('cls')) state.teacherClass = qs.get('cls');

  let reviewDim = qs.get('mode') === 'student' ? 'student' : 'hw'; // hw | student
  let checkMode = 'spot';     // 仅当演示开启 state.enableRandomSpot === true 时生效：spot | all
  let filterStatus = 'all';   // 按作业名单筛选：all | pending | A | B | C | D
  let stuFilterMode = 'pending'; // 按学生筛选（默认优先看未评学生）：pending | all | done
  let stuRangeKey = '30d';    // 按学生时间范围：7d | 30d | term
  let searchKw = '';
  let activeAnomId = null;
  let protoPreviewBackup = null;

  const ZOOM_STORE_PREFIX = 'duxue.correction.v2.zoom.';
  function getZoomStoreKey() {
    return ZOOM_STORE_PREFIX + (reviewDim === 'student' ? ('student:' + (state.teacherClass || 'default')) : (state.activeAssignmentScope || 'course'));
  }
  function loadAssignmentZoom() {
    try {
      const raw = localStorage.getItem(getZoomStoreKey());
      if (raw) {
        const saved = JSON.parse(raw);
        if (saved && (saved.fitMode === 'fit' || saved.fitMode === 'fill') && typeof saved.zoom === 'number' && saved.zoom >= 0.7 && saved.zoom <= 1.8) {
          return saved;
        }
      }
    } catch (e) { /* ignore */ }
    return { fitMode: 'fit', zoom: 1 };
  }
  function saveAssignmentZoom() {
    try {
      localStorage.setItem(getZoomStoreKey(), JSON.stringify({ fitMode: ui.fitMode, zoom: ui.zoom }));
    } catch (e) { /* ignore */ }
  }

  const savedZoom = loadAssignmentZoom();
  const ui = {
    studentId: qs.get('student') || '',
    stuModeKey: '',    // 按学生模式下当前选中学生的 code/key
    stuModeHwId: '',   // 按学生模式下当前选中作业的 hwId
    stuUnsubOpen: false,
    stuRosterTab: 'students', // 按学生模式左侧面板 Tab：students（学生名单） | hws（TA的作业）
    pageIndex: 0,
    paperMode: 'corrected', // corrected（默认） | initial | compare
    layoutMode: 'single',   // single | dual
    showMarks: true,
    fitMode: savedZoom.fitMode,
    zoom: savedZoom.zoom,
    rotate: 0,
    activeWrongIdx: -1,
    rosterCollapsed: true, // 按作业与按学生均默认收起左侧栏，留出最大画布空间
    unsubPopOpen: false,
    hwScopePopOpen: false,
    hwClsPopOpen: false,
    stuFilterPopOpen: false,
    stuRangePopOpen: false,
    managingComments: false
  };

  let toastTimer = null;
  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
  }

  function persist() {
    S.saveState(state);
  }

  window.addEventListener('storage', (e) => {
    if (e.key === S.STORE_KEY) {
      const keepScope = state.activeAssignmentScope;
      const keepCls = state.teacherClass;
      state = S.loadState();
      state.activeAssignmentScope = keepScope;
      state.teacherClass = keepCls;
      renderAll();
      toast('已同步最新订正与抽查配置');
    }
  });

  function shortQLabel(qText) {
    return String(qText || '').replace(/^第/, '').replace(/题/, '');
  }

  function getSheetPages(subject, round) {
    const p1Init = subject.initialImg || 'assets/sheet-full-page-1-initial.jpg';
    const p1Corr = round ? round.img : '';
    const p2Init = 'assets/sheet-full-page-2-initial.jpg';
    const p2Corr = (round && subject.id !== 's3') ? 'assets/sheet-full-page-2.jpg' : '';
    return [
      { no: 1, initial: p1Init, corrected: p1Corr, markType: 1 },
      { no: 2, initial: p2Init, corrected: p2Corr, markType: 2 },
      { no: 3, initial: p1Init, corrected: p1Corr, markType: 2 },
      { no: 4, initial: p2Init, corrected: p2Corr || p2Init, markType: 2 }
    ];
  }

  function submitTimeOrder(stu) {
    const latest = stu.rounds && stu.rounds[stu.rounds.length - 1];
    const t = latest ? S.normalizeTime(latest.time || '') : '';
    const full = t.match(/(\d{4})-(\d{2})-(\d{2})\s+(\d{1,2}):(\d{2})/);
    if (full) {
      return new Date(Number(full[1]), Number(full[2]) - 1, Number(full[3]), Number(full[4]), Number(full[5])).getTime();
    }
    return 0;
  }

  /* ==================== 按作业模式数据队列 ==================== */
  function getHwBasePool() {
    const allStudents = S.getScopeStudents(state);
    const allSub = allStudents.filter(S.isSubmittedCorr);
    if (Boolean(state.enableRandomSpot) && checkMode === 'spot') {
      const spotIds = S.getSpotCheckIds(allStudents, state.schoolSpotRatio);
      const idMap = new Map(allSub.map((s) => [s.id, s]));
      const ordered = spotIds.map((id) => idMap.get(id)).filter(Boolean);
      return ordered.filter((s) => s.status === 'pending').concat(ordered.filter((s) => s.status !== 'pending'));
    }
    const byTime = allSub.slice().sort((a, b) => {
      const dt = submitTimeOrder(a) - submitTimeOrder(b);
      return dt !== 0 ? dt : String(a.code).localeCompare(String(b.code));
    });
    // 未评置顶，已评沉底
    return byTime.filter((s) => s.status === 'pending').concat(byTime.filter((s) => s.status !== 'pending'));
  }

  function getHwActiveQueue() {
    const basePool = getHwBasePool();
    const kw = searchKw.trim();
    return basePool.filter((s) => {
      if (filterStatus === 'pending' && s.status !== 'pending') return false;
      if (['A', 'B', 'C', 'D'].includes(filterStatus) && (s.status !== 'graded' || s.gradeLevel !== filterStatus)) return false;
      if (kw && !s.name.includes(kw) && !s.code.includes(kw)) return false;
      return true;
    });
  }

  /* ==================== 按学生模式数据队列 ==================== */
  function getStudentCatalog() {
    const cls = state.teacherClass || '高二(6)班';
    return S.getStudentReviewCatalog(state, cls, stuRangeKey);
  }

  function getFilteredStudents(catalog) {
    const kw = searchKw.trim();
    return catalog.students.filter((st) => {
      if (stuFilterMode === 'pending' && st.pendingCount === 0) return false;
      if (stuFilterMode === 'done' && st.pendingCount > 0) return false;
      if (kw && !st.name.includes(kw) && !String(st.code || '').includes(kw)) return false;
      return true;
    });
  }

  // 获取当前画布正在展示的“单份卷面对象”（按作业时是当前学生，按学生时是当前学生的当前作业）
  function getCurrentSubject() {
    if (reviewDim === 'hw') {
      const stu = S.getScopeStudents(state).find((s) => s.id === ui.studentId);
      if (!stu) return null;
      return {
        dim: 'hw',
        id: stu.id,
        name: stu.name,
        code: stu.code,
        score: stu.score,
        status: stu.status,
        gradeLevel: stu.gradeLevel,
        wrongQuestions: stu.wrongQuestions || [],
        initialImg: stu.initialImg,
        rounds: stu.rounds || [],
        stuRef: stu
      };
    }
    const cat = getStudentCatalog();
    const filtered = getFilteredStudents(cat);
    if (!filtered.length) return null;
    const stuEntry = filtered.find((s) => s.key === ui.stuModeKey) || filtered[0];
    if (!stuEntry) return null;
    const hw = stuEntry.submittedHws.find((h) => h.hwId === ui.stuModeHwId) || stuEntry.submittedHws[0];
    if (!hw) return null;
    return {
      dim: 'student',
      id: hw.stuRef.id,
      name: stuEntry.name,
      code: stuEntry.code,
      hwTitle: hw.title,
      hwId: hw.hwId,
      score: hw.score,
      status: hw.status,
      gradeLevel: hw.gradeLevel,
      wrongQuestions: hw.wrongQuestions || [],
      initialImg: hw.initialImg,
      rounds: hw.rounds || [],
      stuRef: hw.stuRef,
      hwMeta: hw,
      stuEntry
    };
  }

  function buildMarksSvg(subject, markType) {
    if (!ui.showMarks || !subject) return '';
    if (markType === 1) {
      const score = typeof subject.score === 'number' ? subject.score : 80;
      const wrongQs = (subject.wrongQuestions || []).map((w) => w.q);
      const hasWrong = (key) => wrongQs.some((q) => q.includes(key));
      const marks = [
        { key: '9', x: 258, y: 205 },
        { key: '10', x: 258, y: 392 },
        { key: '11', x: 258, y: 632 },
        { key: '12', x: 258, y: 805 },
        { key: '13', x: 598, y: 128 },
        { key: '14', x: 598, y: 545 }
      ];
      return (
        '<g opacity="0.88">' +
          '<text x="546" y="64" fill="#ef4444" font-size="40" font-weight="800" font-family="Georgia,serif">' + score + '</text>' +
          '<path d="M538 74 L612 72 M542 82 L606 80" stroke="#ef4444" stroke-width="3" stroke-linecap="round"/>' +
        '</g>' +
        marks.map((m) => hasWrong(m.key)
          ? '<g stroke="#ef4444" stroke-width="5.5" stroke-linecap="round" opacity="0.82"><line x1="' + (m.x - 13) + '" y1="' + (m.y - 13) + '" x2="' + (m.x + 13) + '" y2="' + (m.y + 13) + '"/><line x1="' + (m.x + 13) + '" y1="' + (m.y - 13) + '" x2="' + (m.x - 13) + '" y2="' + (m.y + 13) + '"/></g>'
          : '<path d="M' + (m.x - 14) + ' ' + (m.y + 2) + ' L' + (m.x - 4) + ' ' + (m.y + 13) + ' L' + (m.x + 16) + ' ' + (m.y - 12) + '" fill="none" stroke="#ef4444" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.72"/>'
        ).join('')
      );
    }
    return (
      '<g fill="none" stroke="#ef4444" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.68">' +
        '<path d="M565 180 L576 192 L598 164"/>' +
        '<path d="M565 480 L576 492 L598 464"/>' +
        '<path d="M565 770 L576 782 L598 754"/>' +
      '</g>'
    );
  }

  function renderQuickCommentSection(currentText) {
    const list = S.getQuickComments(state);
    $('rvCmtCount').textContent = list.length + '/' + MAX_COMMENTS;
    $('rvManageCmtBtn').textContent = ui.managingComments ? '完成' : '管理评语';
    $('rvCmtPickMode').hidden = ui.managingComments;
    $('rvCmtMgrMode').hidden = !ui.managingComments;

    if (!ui.managingComments) {
      const val = currentText || '';
      const lenEl = $('rvCmtLen');
      if (lenEl) {
        lenEl.textContent = val.length + '/30';
        lenEl.classList.toggle('is-full', val.length >= 30);
      }
      const parts = val.split(/[；;]/).map((x) => x.trim()).filter(Boolean);
      $('rvQuickTags').innerHTML = list.length
        ? list.map((c) => {
            const selected = parts.includes(c.text);
            return (
              '<button type="button" class="rv-qtag tone-' + c.tone + (selected ? ' selected' : '') + '" data-qcomment="' + S.escHtml(c.text) + '">' +
                S.escHtml(c.text) +
              '</button>'
            );
          }).join('')
        : '<span style="font-size:11.5px;color:#94a3b8;">暂无常用评语，点击右上角「管理评语」添加</span>';
    } else {
      $('rvCmtMgrList').innerHTML = list.map((c, idx) =>
        '<div class="rw-cmt-item" data-cmt-idx="' + idx + '">' +
          '<button type="button" class="rw-cmt-tone-btn ' + c.tone + '" data-cmt-toggle-tone="' + idx + '" title="点击切换正向/负向">' + (c.tone === 'pos' ? '正向' : '负向') + '</button>' +
          '<input type="text" class="rw-cmt-edit-inp" data-cmt-edit="' + idx + '" maxlength="24" value="' + S.escHtml(c.text) + '">' +
          '<button type="button" class="rw-cmt-del-btn" data-cmt-del="' + idx + '" title="删除此条评语" aria-label="删除">×</button>' +
        '</div>'
      ).join('');
      const atLimit = list.length >= MAX_COMMENTS;
      $('rvNewCmtInput').disabled = atLimit;
      $('rvAddCmtBtn').disabled = atLimit;
      $('rvNewCmtInput').placeholder = atLimit ? '已达上限 10 条，删除后可新增' : '新增快捷评语…';
      $('rvCmtMgrTip').textContent = atLimit
        ? '已达上限 10 条，可直接修改文字、切换正负向或删除旧评语'
        : '支持直接编辑或增删（当前 ' + list.length + '/' + MAX_COMMENTS + ' 条），改动自动保存';
    }
  }

  function renderUnsubPopover() {
    const unsubs = S.getScopeStudents(state).filter((s) => s.status === 'unsubmitted');
    const anomalies = S.getScopeAnomalies(state);
    $('rwUnsubCnt').textContent = String(unsubs.length);
    $('unsubPopCount').textContent = unsubs.length + ' 人';
    $('rwUnsubBtn').classList.toggle('open', ui.unsubPopOpen);
    $('rwUnsubBtn').setAttribute('aria-expanded', String(ui.unsubPopOpen));
    $('rwUnsubPop').hidden = !ui.unsubPopOpen;

    if (!unsubs.length) {
      $('unsubListBody').innerHTML = '<div class="rw-empty-notice" style="margin:4px 0;">全班需订正学生已全部交卷</div>';
    } else {
      $('unsubListBody').innerHTML = unsubs.map((s) =>
        '<div class="unsub-row">' +
          '<div class="unsub-left">' +
            '<span class="unsub-name">' + S.escHtml(s.name) + '</span>' +
            '<span class="unsub-code">学号 ' + S.escHtml(s.code) + '</span>' +
          '</div>' +
          '<div class="unsub-right">得分 ' + s.score + ' · 错 ' + s.wrongQuestions.length + ' 题</div>' +
        '</div>'
      ).join('');
    }

    $('rwAnomBadge').hidden = anomalies.length === 0;
    $('rwAnomBadge').textContent = String(anomalies.length);
  }

  function renderHwSwitchPopovers() {
    $('rwHwScopeBtn').classList.toggle('open', ui.hwScopePopOpen);
    $('rwHwScopeBtn').setAttribute('aria-expanded', String(ui.hwScopePopOpen));
    $('rwHwScopePop').hidden = !ui.hwScopePopOpen;
    if (ui.hwScopePopOpen) {
      const curScope = state.activeAssignmentScope || 'course';
      const opts = [
        { val: 'course', label: '第一章 作业4 化学反应的热效应' },
        ...(state.unlinkedAssignments || []).map((u) => ({ val: 'unlinked:' + u.id, label: u.title }))
      ];
      $('rwHwScopeOpts').innerHTML = opts.map((o) =>
        '<button type="button" class="rw-sp-hw-item ' + (o.val === curScope ? 'active' : '') + '" data-switch-scope="' + S.escHtml(o.val) + '">' +
          '<span class="rw-sp-hw-name">' + S.escHtml(o.label) + '</span>' +
          (o.val === curScope ? '<span class="rw-sp-hw-ck">✓</span>' : '') +
        '</button>'
      ).join('');
    }

    $('rwHwClsBtn').classList.toggle('open', ui.hwClsPopOpen);
    $('rwHwClsBtn').setAttribute('aria-expanded', String(ui.hwClsPopOpen));
    $('rwHwClsPop').hidden = !ui.hwClsPopOpen;
    if (ui.hwClsPopOpen) {
      const clsList = S.getScopeClassList(state);
      const activeCls = S.getActiveClassForScope(state);
      $('rwHwClsOpts').innerHTML = clsList.map((c) =>
        '<button type="button" class="rw-sp-cls-btn ' + (c === activeCls ? 'active' : '') + '" data-switch-cls="' + S.escHtml(c) + '">' + S.escHtml(c) + '</button>'
      ).join('');
    }
  }

  function renderStuFilterPopover(catalog, filteredStus) {
    $('rwStuFilterBtn').classList.toggle('open', ui.stuFilterPopOpen);
    $('rwStuFilterBtn').setAttribute('aria-expanded', String(ui.stuFilterPopOpen));
    $('rwStuFilterPop').hidden = !ui.stuFilterPopOpen;
    if (ui.stuFilterPopOpen) {
      const cls = state.teacherClass || '高二(6)班';
      document.querySelectorAll('#rwStuClsOpts [data-stu-cls]').forEach((b) => {
        b.classList.toggle('active', b.getAttribute('data-stu-cls') === cls);
      });
      document.querySelectorAll('#rwStuStatusOpts [data-stu-status]').forEach((b) => {
        b.classList.toggle('active', b.getAttribute('data-stu-status') === stuFilterMode);
      });
      if (filteredStus.length) {
        $('rwStuPopList').innerHTML = filteredStus.map((st, idx) => renderStudentModeRosterRowHtml(st, idx)).join('');
      } else if (stuFilterMode === 'pending' && catalog.students.length > 0) {
        $('rwStuPopList').innerHTML =
          '<div class="rw-done-empty">' +
            '<div class="rw-done-empty-title">未评学生已全部评完 ✓</div>' +
            '<button type="button" class="rw-done-empty-btn" data-stu-show-all="1">查看全部学生 (' + catalog.students.length + ')</button>' +
          '</div>';
      } else {
        $('rwStuPopList').innerHTML = '<div class="rw-empty-notice">当前筛选下无学生</div>';
      }
    }

    $('rwStuRangeBtn').classList.toggle('open', ui.stuRangePopOpen);
    $('rwStuRangeBtn').setAttribute('aria-expanded', String(ui.stuRangePopOpen));
    $('rwStuRangePop').hidden = !ui.stuRangePopOpen;
    if (ui.stuRangePopOpen) {
      document.querySelectorAll('#rwStuRangeOpts [data-stu-range]').forEach((b) => {
        b.classList.toggle('active', b.getAttribute('data-stu-range') === stuRangeKey);
      });
    }
  }

  function renderTopStatsStrip(a, b, c, d, pending) {
    $('rwTopStats').innerHTML =
      '<span class="rw-ts-item">A <b class="ga">' + a + '</b></span>' +
      '<span class="rw-ts-item">B <b class="gb">' + b + '</b></span>' +
      '<span class="rw-ts-item">C <b class="gc">' + c + '</b></span>' +
      '<span class="rw-ts-item">D <b class="gd">' + d + '</b></span>' +
      '<span class="rw-ts-item">未评 <b class="gp">' + pending + '</b></span>';
  }

  function renderHwStuRowHtml(s, idx) {
    const meta = S.statusMeta(s);
    const latest = s.rounds && s.rounds[s.rounds.length - 1];
    const scoreTxt = typeof s.score === 'number' ? s.score + ' 分' : '未交';
    const timeTxt = latest ? latest.time : '';
    return (
      '<div class="rw-stu-row ' + (s.id === ui.studentId ? 'active' : '') + '" data-stu-id="' + s.id + '">' +
        '<div class="rw-stu-info">' +
          '<div class="rw-stu-line1">' +
            '<span class="rw-stu-name-idx"><span class="rw-stu-seq">' + (idx + 1) + '</span><span class="rw-stu-name">' + S.escHtml(s.name) + '</span></span>' +
            '<span class="st-tag ' + meta.cls + '">' + S.escHtml(meta.short) + '</span>' +
          '</div>' +
          '<div class="rw-stu-line2"><span>' + scoreTxt + ' · 错' + s.wrongQuestions.length + '题</span>' + (timeTxt ? '<span>' + S.escHtml(timeTxt) + '</span>' : '') + '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function renderStudentModeRosterRowHtml(st, idx) {
    const isActive = st.key === ui.stuModeKey;
    const tagCls = st.pendingCount > 0 ? 'st-pending' : 'st-grade-a';
    const tagTxt = st.pendingCount > 0 ? ('未评 ' + st.pendingCount) : '已评完';
    return (
      '<div class="rw-stu-row ' + (isActive ? 'active' : '') + '" data-stumode-key="' + S.escHtml(st.key) + '">' +
        '<div class="rw-stu-info">' +
          '<div class="rw-stu-line1">' +
            '<span class="rw-stu-name-idx"><span class="rw-stu-seq">' + (idx + 1) + '</span><span class="rw-stu-name">' + S.escHtml(st.name) + '</span></span>' +
            '<span class="st-tag ' + tagCls + '">' + tagTxt + '</span>' +
          '</div>' +
          '<div class="rw-stu-line2"><span>已评 ' + st.gradedCount + '/' + st.totalCount + ' 份</span><span>学号 ' + S.escHtml(st.code) + '</span></div>' +
        '</div>' +
      '</div>'
    );
  }

  function renderStudentHwRowHtml(h, idx) {
    const isActive = h.hwId === ui.stuModeHwId;
    const hm = S.statusMeta(h);
    const latest = h.rounds && h.rounds[h.rounds.length - 1];
    const timeTxt = latest ? S.normalizeTime(latest.time) : '';
    return (
      '<button type="button" class="rw-hw-row ' + (isActive ? 'active' : '') + '" data-stuhw-id="' + S.escHtml(h.hwId) + '" title="' + S.escHtml(h.title) + '">' +
        '<div class="rw-hw-row-top">' +
          '<span class="rw-hw-row-title">' + (idx + 1) + '. ' + S.escHtml(h.title) + '</span>' +
          '<span class="st-tag ' + hm.cls + '">' + S.escHtml(hm.short) + '</span>' +
        '</div>' +
        '<div class="rw-hw-row-meta">' +
          '<span>原得分 ' + (typeof h.score === 'number' ? (h.score + '分') : '-') + '</span>' +
          '<span>' + (timeTxt ? ('提交 ' + S.escHtml(timeTxt)) : '') + '</span>' +
        '</div>' +
      '</button>'
    );
  }

  function hideAllHighlights() {
    $('rvHighlightBox').hidden = true;
    $('rvDualHl1').hidden = true;
    $('rvDualHl2').hidden = true;
  }

  function saveGradedCommentIfChanged(showToast) {
    if (state.schoolCorrectionServiceEnabled === false) return;
    const subject = getCurrentSubject();
    if (!subject || subject.status !== 'graded' || !subject.rounds || !subject.rounds.length) return;
    const latest = subject.rounds[subject.rounds.length - 1];
    const nextCmt = ($('rvCommentInput').value || '').trim();
    if ((latest.comment || '') === nextCmt) return;
    latest.comment = nextCmt;
    if (subject.stuRef) subject.stuRef.comment = nextCmt;
    persist();
    // 实时同步当前可见卷面的红字等级与评语印记，不触发整区重绘
    if (showToast) {
      const showStamp = subject.status === 'graded' && Boolean(subject.gradeLevel);
      ['rvCorrStampSingle', 'rvCorrStampDual1', 'rvCorrStampDual2'].forEach((id) => {
        const el = $(id);
        if (el && !el.hidden) S.applyCorrStamp(el, showStamp, subject.gradeLevel || '', nextCmt);
      });
      toast('评语已保存');
    }
  }

  function resetAllCanvasScroll() {
    $('rvViewport').scrollTo({ top: 0, left: 0 });
    if ($('rvDualScroll1')) $('rvDualScroll1').scrollTo({ top: 0, left: 0 });
    if ($('rvDualScroll2')) $('rvDualScroll2').scrollTo({ top: 0, left: 0 });
  }

  function selectHwStudent(stuId) {
    saveGradedCommentIfChanged(false);
    const stu = S.getScopeStudents(state).find((s) => s.id === stuId);
    if (!stu) return;
    ui.studentId = stu.id;
    ui.pageIndex = 0;
    ui.rotate = 0;
    ui.activeWrongIdx = -1;
    hideAllHighlights();
    resetAllCanvasScroll();
    renderAll();
  }

  function selectStudentModeEntry(stuKey, preferredHwId) {
    saveGradedCommentIfChanged(false);
    ui.stuModeKey = stuKey;
    ui.stuModeHwId = preferredHwId || '';
    ui.stuUnsubOpen = false;
    ui.pageIndex = 0;
    ui.rotate = 0;
    ui.activeWrongIdx = -1;
    hideAllHighlights();
    resetAllCanvasScroll();
    renderAll();
  }

  function selectStudentModeHw(hwId) {
    saveGradedCommentIfChanged(false);
    ui.stuModeHwId = hwId;
    ui.pageIndex = 0;
    ui.rotate = 0;
    ui.activeWrongIdx = -1;
    hideAllHighlights();
    resetAllCanvasScroll();
    renderAll();
  }

  // 无缝切换「按作业 ⇄ 按学生」并承接当前上下文
  function switchReviewDim(nextDim) {
    if (nextDim !== 'hw' && nextDim !== 'student') return;
    if (nextDim === reviewDim) return;

    if (nextDim === 'student') {
      // 默认聚焦「未评学生」，左侧栏默认收起（切学生在左上角下拉，左侧栏专供「作业列表」）
      const curStu = S.getScopeStudents(state).find((s) => s.id === ui.studentId);
      reviewDim = 'student';
      stuFilterMode = 'pending';
      ui.unsubPopOpen = false;
      ui.rosterCollapsed = true;
      ui.stuRosterTab = 'hws';
      searchKw = '';
      if ($('rwSearchInput')) $('rwSearchInput').value = '';
      if ($('rwStuPopSearch')) $('rwStuPopSearch').value = '';
      if (curStu) {
        ui.stuModeKey = curStu.code || curStu.name;
        ui.stuModeHwId = state.activeAssignmentScope || 'course';
      }
    } else {
      // 切回按作业：恢复默认收起名单
      const sub = getCurrentSubject();
      reviewDim = 'hw';
      ui.rosterCollapsed = true;
      searchKw = '';
      if ($('rwSearchInput')) $('rwSearchInput').value = '';
      if (sub && sub.hwMeta) {
        if (sub.hwMeta.scopeType === 'course') {
          state.activeAssignmentScope = 'course';
          ui.studentId = sub.stuRef.id;
        } else if (sub.hwMeta.scopeType === 'unlinked') {
          state.activeAssignmentScope = sub.hwMeta.hwId;
          ui.studentId = sub.stuRef.id;
        }
      }
    }
    ui.pageIndex = 0;
    ui.activeWrongIdx = -1;
    hideAllHighlights();
    resetAllCanvasScroll();
    renderAll();
  }

  function renderAll() {
    const isStuDim = reviewDim === 'student';

    // 顶栏维度切换态 + 顶部演示用随机抽查开关
    $('rwDimHwBtn').classList.toggle('active', !isStuDim);
    $('rwDimHwBtn').setAttribute('aria-selected', String(!isStuDim));
    $('rwDimStuBtn').classList.toggle('active', isStuDim);
    $('rwDimStuBtn').setAttribute('aria-selected', String(isStuDim));
    $('rwHwTopSep').hidden = false;
    $('rwHwTopCtx').hidden = isStuDim;
    $('rwStuTopCtx').hidden = !isStuDim;
    $('rwTopGoal').classList.remove('is-exempt');
    $('rwGoalSep').hidden = false;
    $('rwGoalProgWrap').hidden = false;
    $('rwHwRightTop').hidden = isStuDim;
    $('rwStuRightTop').hidden = !isStuDim;
    $('rwRosterTabs').hidden = true;

    if (!isStuDim) {
      renderHomeworkMode();
    } else {
      renderStudentMode();
    }
  }

  function renderHomeworkMode() {
    const activeU = S.getActiveUnlinked(state);
    const allStudents = S.getScopeStudents(state);
    const stats = S.computeClassStats(allStudents, state.schoolSpotRatio);
    const basePool = getHwBasePool();
    const queue = getHwActiveQueue();

    const hwTitle = activeU ? activeU.title : '第一章 作业4 化学反应的热效应';
    const clsLabel = S.getActiveClassForScope(state);
    if (state.teacherClass !== clsLabel) state.teacherClass = clsLabel;
    $('rwHwTitle').textContent = hwTitle;
    $('rwHwTitle').title = hwTitle;
    if ($('rwHwFullTip')) $('rwHwFullTip').textContent = hwTitle;
    $('rwClsChip').textContent = clsLabel;
    document.title = '作业订正评阅 · ' + hwTitle;
    $('rwSubDone').textContent = String(stats.submittedCorr);
    $('rwSubNeed').textContent = String(stats.need);
    renderUnsubPopover();
    renderHwSwitchPopovers();

    // 顶栏中间：全班 A/B/C/D 与未评统计
    renderTopStatsStrip(stats.gradeA, stats.gradeB, stats.gradeC, stats.gradeD, stats.pending);

    // 顶栏右侧：精简学校目标（学校目标 100%  进度 x/X）
    const ratioPct = Math.round((state.schoolSpotRatio || 1) * 100);
    $('rwTopGoal').classList.toggle('met', stats.targetMet);
    $('rwGoalTarget').textContent = '学校目标 ' + ratioPct + '%';
    $('rwGoalSep').hidden = false;
    $('rwGoalProgWrap').hidden = false;
    $('rwGoalProgWrap').innerHTML = '进度 <b id="rwGoalProg">' + stats.spotDone + '/' + stats.spotTotal + (stats.targetMet ? ' ✓' : '') + '</b>';

    // 右栏 2：默认隐藏整块控制卡以精简层级；仅在演示开启随机抽查时显现「随机抽查 / 逐份检查」切换
    const randomOn = Boolean(state.enableRandomSpot);
    const spotIds = randomOn ? S.getSpotCheckIds(allStudents, state.schoolSpotRatio) : [];
    $('rwMethodCard').hidden = !randomOn;
    $('rwCheckTabs').hidden = !randomOn;
    if (randomOn) {
      $('rwModeSpotBtn').textContent = '随机抽查 (' + spotIds.length + ')';
      $('rwModeAllBtn').textContent = '逐份检查 (' + stats.submittedCorr + ')';
      $('rwModeSpotBtn').classList.toggle('active', checkMode === 'spot');
      $('rwModeSpotBtn').setAttribute('aria-selected', String(checkMode === 'spot'));
      $('rwModeAllBtn').classList.toggle('active', checkMode === 'all');
      $('rwModeAllBtn').setAttribute('aria-selected', String(checkMode === 'all'));
    }
    $('rwRosterToggleBtn').classList.toggle('active', !ui.rosterCollapsed);
    $('rwHwRosterBadge').textContent = '学生名单';
    $('rwRoster').hidden = ui.rosterCollapsed;

    if (!ui.studentId || !basePool.some((s) => s.id === ui.studentId)) {
      const firstPref = queue.find((s) => s.status === 'pending') || queue[0] || basePool[0];
      ui.studentId = firstPref ? firstPref.id : '';
      ui.pageIndex = 0;
    }

    if (!ui.rosterCollapsed) {
      $('rwRosterHead').hidden = false;
      $('rwRosterTop').hidden = false;
      $('rwRosterTitle').textContent = (randomOn && checkMode === 'spot')
        ? ('抽查名单 (' + basePool.length + ')')
        : ('已交名单 (' + basePool.length + ')');
      $('rwRosterOrder').textContent = (randomOn && checkMode === 'spot')
        ? ('随机抽取 ' + ratioPct + '%')
        : '未评置顶';
      const cPend = basePool.filter((s) => s.status === 'pending').length;
      const cA = basePool.filter((s) => s.status === 'graded' && s.gradeLevel === 'A').length;
      const cB = basePool.filter((s) => s.status === 'graded' && s.gradeLevel === 'B').length;
      const cC = basePool.filter((s) => s.status === 'graded' && s.gradeLevel === 'C').length;
      const cD = basePool.filter((s) => s.status === 'graded' && s.gradeLevel === 'D').length;
      const filters = [
        { id: 'all', label: '全部', cnt: basePool.length },
        { id: 'pending', label: '未评', cnt: cPend, extraCls: 'is-pending' },
        { id: 'A', label: 'A', cnt: cA },
        { id: 'B', label: 'B', cnt: cB },
        { id: 'C', label: 'C', cnt: cC },
        { id: 'D', label: 'D', cnt: cD, extraCls: 'is-d' }
      ];
      $('rwFilterGrid').innerHTML = filters.map((f) => {
        const cls = ['rw-fpill'];
        if (filterStatus === f.id) cls.push('active');
        if (f.extraCls && f.cnt > 0) cls.push(f.extraCls);
        if (f.id !== 'all' && f.cnt === 0) cls.push('is-zero');
        return '<button type="button" class="' + cls.join(' ') + '" data-rw-filter="' + f.id + '"><span>' + f.label + '</span><span class="rw-fcnt">' + f.cnt + '</span></button>';
      }).join('');
      $('rwStuList').innerHTML = queue.length
        ? queue.map((s, idx) => renderHwStuRowHtml(s, idx)).join('')
        : '<div class="rw-empty-notice">当前筛选下无学生</div>';
    }

    $('rwPrevBtn').textContent = '‹ 上一位';
    $('rwNextBtn').textContent = '下一位 ›';
    renderCenterAndRight(queue);
  }

  function renderStudentMode() {
    const cls = state.teacherClass || '高二(6)班';
    const rangeLabel = { '7d': '近 7 天', '30d': '近 1 个月', term: '本学期' }[stuRangeKey] || '近 1 个月';
    $('rwStuClsChip').textContent = cls;
    $('rwStuRangeChip').textContent = rangeLabel;

    const catalog = getStudentCatalog();
    const filteredStus = getFilteredStudents(catalog);

    if (!filteredStus.length) {
      ui.stuModeKey = '';
      ui.stuModeHwId = '';
    } else if (!ui.stuModeKey || !filteredStus.some((s) => s.key === ui.stuModeKey)) {
      ui.stuModeKey = filteredStus[0].key;
      ui.stuModeHwId = '';
    }

    const stuEntry = filteredStus.find((s) => s.key === ui.stuModeKey) || null;
    if (stuEntry && (!ui.stuModeHwId || !stuEntry.submittedHws.some((h) => h.hwId === ui.stuModeHwId))) {
      ui.stuModeHwId = stuEntry.submittedHws[0] ? stuEntry.submittedHws[0].hwId : '';
    }

    renderStuFilterPopover(catalog, filteredStus);
    document.title = stuEntry ? ('按学生评阅 · ' + stuEntry.name) : '按学生评阅';

    // 顶栏中间：当前学生 A/B/C/D 与未评统计
    renderTopStatsStrip(
      stuEntry ? stuEntry.gradeA : 0,
      stuEntry ? stuEntry.gradeB : 0,
      stuEntry ? stuEntry.gradeC : 0,
      stuEntry ? stuEntry.gradeD : 0,
      stuEntry ? stuEntry.pendingCount : 0
    );

    // 顶栏右侧：当前学生评阅进度
    if (stuEntry) {
      const pct = stuEntry.totalCount ? Math.round((stuEntry.gradedCount / stuEntry.totalCount) * 100) : 100;
      const allDone = stuEntry.pendingCount === 0;
      $('rwTopGoal').classList.remove('is-exempt');
      $('rwTopGoal').classList.toggle('met', allDone);
      $('rwGoalTarget').textContent = '评阅进度';
      $('rwGoalSep').hidden = true;
      $('rwGoalProgWrap').hidden = false;
      $('rwGoalProgWrap').innerHTML = '<b id="rwGoalProg">' + stuEntry.gradedCount + '/' + stuEntry.totalCount + (allDone ? ' ✓' : '') + '</b>';
    } else {
      $('rwTopGoal').classList.remove('met');
      $('rwTopGoal').classList.add('is-exempt');
      $('rwGoalTarget').textContent = stuFilterMode === 'pending' ? '未评学生已全部评完 ✓' : '暂无订正记录';
      $('rwGoalSep').hidden = true;
      $('rwGoalProgWrap').hidden = true;
    }

    const hwListOpen = !ui.rosterCollapsed;
    $('rwStuHwPickerBtn').classList.toggle('active', hwListOpen);
    $('rwStuHwBadge').textContent = '作业列表';

    if (stuEntry) {
      $('rwTopStuName').textContent = stuEntry.name;
      if (stuEntry.unsubmittedHws.length > 0) {
        $('rwStuUnsubLine').hidden = false;
        $('rwStuUnsubHint').textContent = '该生另有 ' + stuEntry.unsubmittedHws.length + ' 份作业未交订正';
        $('rwStuUnsubToggle').textContent = ui.stuUnsubOpen ? '收起' : '查看';
        $('rwStuUnsubList').hidden = !ui.stuUnsubOpen;
        if (ui.stuUnsubOpen) {
          $('rwStuUnsubList').innerHTML = stuEntry.unsubmittedHws.map((uh) =>
            '<div>· ' + S.escHtml(uh.title) + '（错 ' + uh.wrongCount + ' 题）</div>'
          ).join('');
        }
      } else {
        $('rwStuUnsubLine').hidden = true;
        $('rwStuUnsubList').hidden = true;
      }
    } else {
      $('rwTopStuName').textContent = stuFilterMode === 'pending' ? '全部已评完' : '暂无学生';
      $('rwStuUnsubLine').hidden = true;
      $('rwStuUnsubList').hidden = true;
    }

    $('rwRoster').hidden = ui.rosterCollapsed;

    // 左侧导航列在按学生模式下纯粹展示当前学生的作业列表（与按作业对称）
    if (!ui.rosterCollapsed) {
      $('rwRosterHead').hidden = false;
      $('rwRosterTop').hidden = true;
      $('rwRosterTitle').textContent = (stuEntry ? (stuEntry.name + '的作业') : '作业列表') + ' (' + (stuEntry ? stuEntry.submittedHws.length : 0) + ')';
      $('rwRosterOrder').textContent = '按提交排序';
      $('rwStuList').innerHTML = stuEntry && stuEntry.submittedHws.length
        ? stuEntry.submittedHws.map((h, idx) => renderStudentHwRowHtml(h, idx)).join('')
        : '<div class="rw-empty-notice">当前学生暂无已交订正作业</div>';
    }

    renderCenterAndRight(stuEntry ? stuEntry.submittedHws : []);
  }

  function renderCenterAndRight(activeList) {
    const subject = getCurrentSubject();
    if (!subject) {
      $('rwCanvasStuMeta').textContent = reviewDim === 'student'
        ? (stuFilterMode === 'pending' ? '未评学生已全部评完 ✓' : '暂无订正作业')
        : '暂无学生';
      if (reviewDim === 'hw') {
        $('rwStuName').textContent = '暂无已交订正';
        $('rwStuStatusTag').textContent = '-';
        $('rwStuStatusTag').className = 'st-tag st-unsubmitted';
      } else {
        $('rwStuHwCard').hidden = true;
      }
      $('rvWrongSection').hidden = true;
      $('rvEvalSection').hidden = true;
      $('rwFooter').hidden = true;
      S.applyCorrStamp($('rvCorrStampSingle'), false);
      S.applyCorrStamp($('rvCorrStampDual1'), false);
      S.applyCorrStamp($('rvCorrStampDual2'), false);
      $('rwEmptyNotice').hidden = false;
      $('rwEmptyNotice').innerHTML = (reviewDim === 'student' && stuFilterMode === 'pending')
        ? '<div class="rw-done-empty"><div class="rw-done-empty-title">当前班级未评学生已全部评完 ✓</div><div class="rw-done-empty-sub">如需回看历史订正记录，可切换至「全部学生」</div><button type="button" class="rw-done-empty-btn" data-stu-show-all="1">查看全部学生</button></div>'
        : '当前筛选条件下暂无可评阅的订正答卷';
      return;
    }

    const hasRounds = subject.rounds && subject.rounds.length > 0;
    const latest = hasRounds ? subject.rounds[subject.rounds.length - 1] : null;

    if (reviewDim === 'hw') {
      const listIdx = activeList.findIndex((s) => s.id === subject.id);
      $('rwPosTxt').textContent = (listIdx >= 0 ? (listIdx + 1) : 1) + '/' + Math.max(activeList.length, 1);
      $('rwPrevBtn').disabled = listIdx <= 0;
      $('rwNextBtn').disabled = listIdx < 0 || listIdx >= activeList.length - 1;

      const submitTimeTxt = hasRounds ? S.normalizeTime(latest.time) : '-';
      $('rwCanvasStuMeta').innerHTML =
        '<b class="rw-cs-name" title="' + S.escHtml(subject.name) + '">' + S.escHtml(subject.name) + '</b> · 得分 <b>' + subject.score + '</b> 分 · 错 <b class="err">' + subject.wrongQuestions.length + '</b> 题 · 订正提交 <b>' + S.escHtml(submitTimeTxt) + '</b>';

      const meta = S.statusMeta(subject);
      $('rwStuName').textContent = subject.name;
      $('rwStuName').title = subject.name;
      $('rwStuStatusTag').textContent = meta.short;
      $('rwStuStatusTag').className = 'st-tag ' + meta.cls;
    } else {
      const hws = activeList;
      const hwMeta = subject.hwMeta;
      const listIdx = hws.findIndex((h) => h.hwId === hwMeta.hwId);
      $('rwStuHwCard').hidden = false;

      // 画布左上角统一放作业名与辅助元数据（与按作业完全对称）
      const submitTimeTxt = hasRounds ? S.normalizeTime(latest.time) : '-';
      $('rwCanvasStuMeta').innerHTML =
        '<b class="rw-cs-name" title="' + S.escHtml(hwMeta.title) + '">' + S.escHtml(hwMeta.title) + '</b> · 得分 <b>' + subject.score + '</b> 分 · 错 <b class="err">' + subject.wrongQuestions.length + '</b> 题 · 订正提交 <b>' + S.escHtml(submitTimeTxt) + '</b>';

      // B3. 右侧高频切换作业条 + 单行作业标题与状态标签
      $('rwStuHwIdx').textContent = (listIdx >= 0 ? (listIdx + 1) : 1) + '/' + Math.max(hws.length, 1);
      $('rwStuHwTitle').textContent = hwMeta.title;
      $('rwStuHwTitle').title = hwMeta.title;
      $('rwStuHwPrevBtn').disabled = listIdx <= 0;
      $('rwStuHwNextBtn').disabled = listIdx < 0 || listIdx >= hws.length - 1;

      const meta = S.statusMeta(subject);
      $('rwStuHwStatusTag').textContent = meta.short;
      $('rwStuHwStatusTag').className = 'st-tag ' + meta.cls;
    }
    const pages = getSheetPages(subject, latest);
    const isCompare = ui.paperMode === 'compare';
    const isInitial = ui.paperMode === 'initial';
    const isDual = !isCompare && ui.layoutMode === 'dual';

    if (isDual) {
      ui.pageIndex = Math.floor(Math.max(0, Math.min(ui.pageIndex, pages.length - 1)) / 2) * 2;
    } else {
      ui.pageIndex = Math.max(0, Math.min(ui.pageIndex, pages.length - 1));
    }

    document.querySelectorAll('.rw-pseg-btn[data-paper-mode]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-paper-mode') === ui.paperMode);
    });

    const dockSeg = document.querySelector('.rw-dock-seg');
    if (dockSeg) dockSeg.classList.toggle('is-muted', isCompare);
    document.querySelectorAll('.rw-dseg-btn[data-layout-mode]').forEach((b) => {
      b.classList.toggle('active', !isCompare && b.getAttribute('data-layout-mode') === ui.layoutMode);
    });
    $('rvMarksToggle').classList.toggle('on', ui.showMarks);
    $('rvMarksToggle').setAttribute('aria-checked', String(ui.showMarks));

    const useTwoPane = isCompare || isDual;
    $('rvSingleStage').hidden = useTwoPane;
    $('rvDualStage').hidden = !useTwoPane;
    $('rvViewport').classList.toggle('is-compare-mode', isCompare);
    $('rvDualStage').classList.toggle('is-zoomed', ui.zoom !== 1);
    $('rvBookSpread').classList.toggle('is-compare', isCompare);

    const stepSize = isDual ? 2 : 1;
    const prevDisabled = ui.pageIndex <= 0;
    const nextDisabled = ui.pageIndex + stepSize >= pages.length;
    $('rvPrevPageBtn').disabled = prevDisabled;
    $('rvNextPageBtn').disabled = nextDisabled;
    if ($('rvDockPrevPage')) $('rvDockPrevPage').disabled = prevDisabled;
    if ($('rvDockNextPage')) $('rvDockNextPage').disabled = nextDisabled;

    // 仅在已评定等级时，于第 1 页左上角以红字回显订正等级与评语（原卷与订正卷均显示）
    const showStamp = subject.status === 'graded' && Boolean(subject.gradeLevel);
    const stampGrade = subject.gradeLevel || '';
    const stampComment = (latest && latest.comment) || '';

    if (isCompare) {
      const curPage = pages[ui.pageIndex];
      const pageHasCorr = Boolean(curPage.corrected);
      const noInitFull = Boolean(subject.noInitialFullImg || !curPage.initial);
      $('rvPageTxt').textContent = curPage.no + ' / ' + pages.length + ' 页';

      const dualStage = $('rvDualStage');
      dualStage.classList.toggle('fit-page', ui.fitMode === 'fit');
      dualStage.classList.toggle('fill-width', ui.fitMode === 'fill');

      $('rvDualNoInit1').hidden = !noInitFull;
      $('rvDualInner1').hidden = noInitFull;
      if (!noInitFull) $('rvDualImg1').src = curPage.initial;
      $('rvDualImg2').src = pageHasCorr ? curPage.corrected : (curPage.initial || '');
      const vb = curPage.markType === 1 ? '0 0 667 1024' : '0 0 667 1044';
      $('rvDualMarks1').setAttribute('viewBox', vb);
      $('rvDualMarks2').setAttribute('viewBox', vb);
      $('rvDualMarks1').innerHTML = noInitFull ? '' : buildMarksSvg(subject, curPage.markType);
      $('rvDualMarks2').innerHTML = buildMarksSvg(subject, curPage.markType);
      $('rvDualPgNo1').textContent = noInitFull ? '原卷 · 暂无整卷图' : ('原卷 · 第 ' + curPage.no + ' 页');
      $('rvDualPgNo2').textContent = pageHasCorr ? ('订正卷 · 第 ' + curPage.no + ' 页') : ('第 ' + curPage.no + ' 页无订正（原卷）');
      $('rvBookSpread').style.transform = '';
      $('rvDualInner1').style.transform = '';
      $('rvDualInner2').style.transform = '';
      if (ui.fitMode === 'fit' && ui.zoom === 1) {
        $('rvDualInner1').style.width = '';
        $('rvDualInner2').style.width = '';
      } else {
        const pctW = Math.round(ui.zoom * 100) + '%';
        $('rvDualInner1').style.width = pctW;
        $('rvDualInner2').style.width = pctW;
      }
      $('rwFloatPill').hidden = true;
      S.applyCorrStamp($('rvCorrStampDual1'), !noInitFull && curPage.no === 1 && showStamp, stampGrade, stampComment);
      S.applyCorrStamp($('rvCorrStampDual2'), curPage.no === 1 && showStamp, stampGrade, stampComment);
      S.applyCorrStamp($('rvCorrStampSingle'), false);
    } else if (isDual) {
      const leftPg = pages[ui.pageIndex];
      const rightPg = pages[ui.pageIndex + 1] || leftPg;
      $('rvPageTxt').textContent = leftPg.no + '-' + rightPg.no + ' / ' + pages.length + ' 页';

      const dualStage = $('rvDualStage');
      dualStage.classList.toggle('fit-page', ui.fitMode === 'fit');
      dualStage.classList.toggle('fill-width', ui.fitMode === 'fill');

      $('rvDualNoInit1').hidden = true;
      $('rvDualInner1').hidden = false;
      $('rvDualInner1').style.transform = '';
      $('rvDualInner2').style.transform = '';
      $('rvDualInner1').style.width = '';
      $('rvDualInner2').style.width = '';
      $('rvDualImg1').src = isInitial ? leftPg.initial : (leftPg.corrected || leftPg.initial);
      $('rvDualImg2').src = isInitial ? rightPg.initial : (rightPg.corrected || rightPg.initial);
      $('rvDualMarks1').setAttribute('viewBox', leftPg.markType === 1 ? '0 0 667 1024' : '0 0 667 1044');
      $('rvDualMarks2').setAttribute('viewBox', rightPg.markType === 1 ? '0 0 667 1024' : '0 0 667 1044');
      $('rvDualMarks1').innerHTML = buildMarksSvg(subject, leftPg.markType);
      $('rvDualMarks2').innerHTML = buildMarksSvg(subject, rightPg.markType);
      $('rvDualPgNo1').textContent = (isInitial ? '原卷 · ' : '') + '第 ' + leftPg.no + ' 页' + (!isInitial && !leftPg.corrected ? '（原卷）' : '');
      $('rvDualPgNo2').textContent = (isInitial ? '原卷 · ' : '') + '第 ' + rightPg.no + ' 页' + (!isInitial && !rightPg.corrected ? '（原卷）' : '');
      $('rvBookSpread').style.transform = ui.zoom === 1 ? '' : ('scale(' + ui.zoom + ')');
      $('rwFloatPill').hidden = true;
      S.applyCorrStamp($('rvCorrStampDual1'), leftPg.no === 1 && showStamp, stampGrade, stampComment);
      S.applyCorrStamp($('rvCorrStampDual2'), false);
      S.applyCorrStamp($('rvCorrStampSingle'), false);
    } else {
      const curPage = pages[ui.pageIndex];
      const pageHasCorr = Boolean(curPage.corrected);
      const noInitFull = isInitial && Boolean(subject.noInitialFullImg || !curPage.initial);
      $('rvPageTxt').textContent = curPage.no + ' / ' + pages.length + ' 页';

      const singleStage = $('rvSingleStage');
      singleStage.classList.toggle('fit-page', ui.fitMode === 'fit');
      singleStage.classList.toggle('fill-width', ui.fitMode === 'fill');

      $('rvSingleNoInit').hidden = !noInitFull;
      $('rvImgWrap').hidden = noInitFull;
      if (!noInitFull) {
        $('rvMainImg').src = isInitial ? curPage.initial : (pageHasCorr ? curPage.corrected : curPage.initial);
        $('rvMarksSvg1').setAttribute('viewBox', curPage.markType === 1 ? '0 0 667 1024' : '0 0 667 1044');
        $('rvMarksSvg1').innerHTML = buildMarksSvg(subject, curPage.markType);
        $('rvImgWrap').style.transform = ui.zoom === 1 ? '' : ('scale(' + ui.zoom + ')');
      }

      const floatPill = $('rwFloatPill');
      if (!isInitial && !pageHasCorr && hasRounds) {
        floatPill.hidden = false;
        floatPill.textContent = '第 ' + curPage.no + ' 页无订正，已展示原卷';
      } else {
        floatPill.hidden = true;
      }
      S.applyCorrStamp($('rvCorrStampSingle'), !noInitFull && curPage.no === 1 && showStamp, stampGrade, stampComment);
      S.applyCorrStamp($('rvCorrStampDual1'), false);
      S.applyCorrStamp($('rvCorrStampDual2'), false);
    }

    $('rvFitPageBtn').classList.toggle('active', ui.fitMode === 'fit' && ui.zoom === 1);
    $('rvFillWidthBtn').classList.toggle('active', ui.fitMode === 'fill' && ui.zoom === 1);
    $('rvZoomVal').textContent = ui.zoom === 1 ? (ui.fitMode === 'fit' ? '整页' : '撑满') : Math.round(ui.zoom * 100) + '%';

    $('rwEmptyNotice').hidden = hasRounds;
    $('rvEvalSection').hidden = !hasRounds;
    $('rwFooter').hidden = !hasRounds;

    $('rvWrongSection').hidden = subject.wrongQuestions.length === 0;
    $('rvWrongCount').textContent = subject.wrongQuestions.length + ' 题';
    $('rvWrongChips').innerHTML = subject.wrongQuestions.map((wq, i) =>
      '<button type="button" class="rw-q-chip ' + (ui.activeWrongIdx === i ? 'active' : '') + '" data-anchor-idx="' + i + '" title="' + S.escHtml(wq.q + '：' + wq.reason) + '">' + S.escHtml(shortQLabel(wq.q)) + '</button>'
    ).join('');

    if (hasRounds) {
      const existingCmt = latest.comment || '';
      if (!ui.managingComments) $('rvCommentInput').value = existingCmt;
      renderQuickCommentSection(existingCmt);

      const serviceReadOnly = state.schoolCorrectionServiceEnabled === false;
      document.querySelectorAll('.rw-grade-btn[data-grade-level]').forEach((btn) => {
        const lv = btn.getAttribute('data-grade-level');
        btn.classList.toggle('active', subject.status === 'graded' && subject.gradeLevel === lv);
        btn.disabled = serviceReadOnly;
      });
      if (serviceReadOnly) {
        $('rwFloatPill').hidden = false;
        $('rwFloatPill').textContent = '学校已停用「作业订正」服务 · 历史订正仅支持只读查看';
      }
    }
  }

  function applyHighlightBox(boxEl, tagEl, wq, tagText) {
    boxEl.hidden = false;
    boxEl.style.top = wq.box.top + '%';
    boxEl.style.left = wq.box.left + '%';
    boxEl.style.width = wq.box.width + '%';
    boxEl.style.height = wq.box.height + '%';
    tagEl.textContent = tagText;
    boxEl.classList.remove('pulse');
    void boxEl.offsetWidth;
    boxEl.classList.add('pulse');
  }

  function refreshCenterOnly() {
    if (reviewDim === 'hw') renderCenterAndRight(getHwActiveQueue());
    else {
      const sub = getCurrentSubject();
      renderCenterAndRight(sub && sub.stuEntry ? sub.stuEntry.submittedHws : []);
    }
  }

  function highlightQuestionBox(qIdx) {
    const subject = getCurrentSubject();
    if (!subject || !subject.wrongQuestions[qIdx]) return;

    const isCompare = ui.paperMode === 'compare';
    if (isCompare) {
      if (ui.activeWrongIdx === qIdx && !$('rvDualHl1').hidden) {
        ui.activeWrongIdx = -1;
        hideAllHighlights();
        refreshCenterOnly();
        return;
      }

      ui.activeWrongIdx = qIdx;
      if (ui.pageIndex !== 0) ui.pageIndex = 0;
      if (ui.fitMode === 'fit') { ui.fitMode = 'fill'; ui.zoom = 1; }
      ui.rotate = 0;
      refreshCenterOnly();

      const wq = subject.wrongQuestions[qIdx];
      $('rvHighlightBox').hidden = true;
      applyHighlightBox($('rvDualHl1'), $('rvDualHlTag1'), wq, '原卷 · ' + wq.q);
      applyHighlightBox($('rvDualHl2'), $('rvDualHlTag2'), wq, '订正卷 · ' + wq.q);

      const scrollCompareToQuestion = () => {
        const scrollPaneToBox = (scrollId, innerId) => {
          const sc = $(scrollId);
          const inner = $(innerId);
          if (!sc || !inner || inner.hidden) return;
          void sc.offsetHeight;
          const scRect = sc.getBoundingClientRect();
          const inRect = inner.getBoundingClientRect();
          if (!inRect.width || !inRect.height) return;
          const boxTopInInner = inRect.height * (wq.box.top / 100);
          const boxH = inRect.height * (wq.box.height / 100);
          const boxLeftInInner = inRect.width * (wq.box.left / 100);
          const boxW = inRect.width * (wq.box.width / 100);
          const topInContent = sc.scrollTop + (inRect.top - scRect.top) + boxTopInInner;
          const leftInContent = sc.scrollLeft + (inRect.left - scRect.left) + boxLeftInInner;
          sc.scrollTo({
            top: Math.max(0, Math.round(topInContent - (scRect.height - boxH) / 2)),
            left: Math.max(0, Math.round(leftInContent - (scRect.width - boxW) / 2)),
            behavior: 'smooth'
          });
        };
        scrollPaneToBox('rvDualScroll1', 'rvDualInner1');
        scrollPaneToBox('rvDualScroll2', 'rvDualInner2');
      };

      const img1 = $('rvDualImg1');
      if (img1 && !img1.complete) img1.addEventListener('load', () => requestAnimationFrame(scrollCompareToQuestion), { once: true });
      else requestAnimationFrame(scrollCompareToQuestion);
      return;
    }

    if (ui.activeWrongIdx === qIdx && !$('rvHighlightBox').hidden && ui.layoutMode === 'single') {
      ui.activeWrongIdx = -1;
      hideAllHighlights();
      refreshCenterOnly();
      return;
    }

    ui.activeWrongIdx = qIdx;
    ui.layoutMode = 'single';
    if (ui.pageIndex !== 0) ui.pageIndex = 0;
    if (ui.fitMode === 'fit') { ui.fitMode = 'fill'; ui.zoom = 1; }
    ui.rotate = 0;
    refreshCenterOnly();

    const wq = subject.wrongQuestions[qIdx];
    $('rvDualHl1').hidden = true;
    $('rvDualHl2').hidden = true;
    applyHighlightBox($('rvHighlightBox'), $('rvHlTag'), wq, wq.q);

    const scrollBoxToCenter = () => {
      const vp = $('rvViewport');
      const wrap = $('rvImgWrap');
      void vp.offsetHeight;
      const vpRect = vp.getBoundingClientRect();
      const wrapRect = wrap.getBoundingClientRect();
      if (!wrapRect.width || !wrapRect.height) return;
      const boxTopInWrap = wrapRect.height * (wq.box.top / 100);
      const boxH = wrapRect.height * (wq.box.height / 100);
      const boxLeftInWrap = wrapRect.width * (wq.box.left / 100);
      const boxW = wrapRect.width * (wq.box.width / 100);
      const boxTopInContent = vp.scrollTop + (wrapRect.top - vpRect.top) + boxTopInWrap;
      const boxLeftInContent = vp.scrollLeft + (wrapRect.left - vpRect.left) + boxLeftInWrap;
      vp.scrollTo({
        top: Math.max(0, Math.round(boxTopInContent - (vpRect.height - boxH) / 2)),
        left: Math.max(0, Math.round(boxLeftInContent - (vpRect.width - boxW) / 2)),
        behavior: 'smooth'
      });
    };

    const img = $('rvMainImg');
    if (img && !img.complete) img.addEventListener('load', () => requestAnimationFrame(scrollBoxToCenter), { once: true });
    else requestAnimationFrame(scrollBoxToCenter);
  }

  function stepPage(delta) {
    const subject = getCurrentSubject();
    if (!subject) return;
    const latest = subject.rounds && subject.rounds.length ? subject.rounds[subject.rounds.length - 1] : null;
    const pages = getSheetPages(subject, latest);
    const stepSize = (ui.paperMode !== 'compare' && ui.layoutMode === 'dual') ? 2 : 1;
    const next = ui.pageIndex + delta * stepSize;
    if (next < 0 || next >= pages.length) return;
    ui.pageIndex = next;
    ui.activeWrongIdx = -1;
    hideAllHighlights();
    $('rvViewport').scrollTo({ top: 0, left: 0 });
    refreshCenterOnly();
  }

  function stepPrimaryItem(delta) {
    if (reviewDim === 'hw') {
      const queue = getHwActiveQueue();
      const idx = queue.findIndex((s) => s.id === ui.studentId);
      const target = queue[idx + delta];
      if (target) selectHwStudent(target.id);
    } else {
      const sub = getCurrentSubject();
      if (!sub || !sub.stuEntry) return;
      const hws = sub.stuEntry.submittedHws;
      const idx = hws.findIndex((h) => h.hwId === sub.hwMeta.hwId);
      const target = hws[idx + delta];
      if (target) selectStudentModeHw(target.hwId);
    }
  }

  function stepStudentInStuMode(delta) {
    const catalog = getStudentCatalog();
    const list = getFilteredStudents(catalog);
    const idx = list.findIndex((s) => s.key === ui.stuModeKey);
    const target = list[idx + delta];
    if (target) selectStudentModeEntry(target.key);
  }

  function handleGrade(level) {
    const gm = S.GRADE_META[level];
    if (!gm) return;
    const subject = getCurrentSubject();
    if (!subject || !subject.rounds || !subject.rounds.length) return;

    const cmt = $('rvCommentInput').value.trim();

    if (reviewDim === 'hw') {
      const prevStats = S.computeClassStats(S.getScopeStudents(state), state.schoolSpotRatio);
      const prevQueue = getHwActiveQueue();
      const curIdx = prevQueue.findIndex((s) => s.id === subject.id);

      S.gradeStudentRecord(subject.stuRef, level, cmt);
      persist();
      const nextStats = S.computeClassStats(S.getScopeStudents(state), state.schoolSpotRatio);
      renderAll();

      if (!prevStats.spotMet && nextStats.spotMet) {
        toast('已评「' + subject.name + '」为 ' + gm.level + ' · 本作业学校目标已达标 ✓');
      } else {
        toast('已评「' + subject.name + '」为 ' + gm.fullLabel + (cmt ? '（含评语）' : ''));
      }

      if ($('rvAutoNext').checked) {
        const nextQueue = getHwActiveQueue();
        const nextPending = nextQueue.find((s) => s.id !== subject.id && s.status === 'pending');
        if (nextPending) {
          selectHwStudent(nextPending.id);
        } else {
          const fallbackNext = prevQueue[curIdx + 1];
          if (fallbackNext && nextQueue.some((s) => s.id === fallbackNext.id)) selectHwStudent(fallbackNext.id);
          else toast(state.enableRandomSpot && checkMode === 'spot' ? '随机抽查份数已全部评定，可切至逐份检查继续 ✓' : '全班已交订正均已评定完毕，数据已同步各端 ✓');
        }
      }
      return;
    }

    // 按学生模式评阅：写入底层真实作业记录 → 自动联动该作业校级抽查进度
    const prevHwMet = subject.hwMeta.inSchoolScope && subject.hwMeta.classSpotMet;
    const curStuKey = subject.stuEntry.key;
    const curHwId = subject.hwMeta.hwId;
    const prevHws = subject.stuEntry.submittedHws.slice();
    const curHwIdx = prevHws.findIndex((h) => h.hwId === curHwId);

    S.gradeStudentRecord(subject.stuRef, level, cmt);
    persist();

    // 重新计算该作业是否刚刚跨越校级达标线
    const nextCat = getStudentCatalog();
    const nextStu = nextCat.students.find((s) => s.key === curStuKey);
    const nextHw = nextStu && nextStu.submittedHws.find((h) => h.hwId === curHwId);
    const justMet = nextHw && nextHw.inSchoolScope && !prevHwMet && nextHw.classSpotMet;

    renderAll();

    if (justMet) {
      toast('已评为 ' + gm.level + ' · 《' + nextHw.title + '》校级抽查已达标 ✓');
    } else {
      toast('已评「' + subject.name + ' · ' + subject.hwTitle + '」为 ' + gm.fullLabel);
    }

    if ($('rvAutoNext').checked && nextStu) {
      // 1. 优先跳转当前学生的下一份未评作业
      const nextPendingHw = nextStu.submittedHws.find((h) => h.hwId !== curHwId && h.status === 'pending');
      if (nextPendingHw) {
        selectStudentModeHw(nextPendingHw.hwId);
        return;
      }
      // 2. 当前学生全部未评作业已评完 → 自动跳下一位仍有未评作业的学生
      const nextFiltered = getFilteredStudents(nextCat);
      const nextPendingStu = nextFiltered.find((s) => s.key !== curStuKey && s.pendingCount > 0);
      if (nextPendingStu) {
        toast('「' + nextStu.name + '」全部待评作业已评完，自动切至「' + nextPendingStu.name + '」');
        selectStudentModeEntry(nextPendingStu.key);
      } else {
        const fallbackHw = prevHws[curHwIdx + 1];
        if (fallbackHw && nextStu.submittedHws.some((h) => h.hwId === fallbackHw.hwId)) {
          selectStudentModeHw(fallbackHw.hwId);
        } else {
          toast('当前筛选范围内所有学生订正已全部评阅完毕 ✓');
        }
      }
    }
  }

  /* ================= 异常题卡处理弹窗 ================= */
  function openAnomalyModal() {
    ui.unsubPopOpen = false;
    renderUnsubPopover();
    const list = S.getScopeAnomalies(state);
    if (!list.length) { toast('当前作业暂无待处理异常题卡'); return; }
    activeAnomId = list[0].id;
    $('anomalyMask').hidden = false;
    renderAnomalyModal();
  }
  function closeAnomalyModal() { $('anomalyMask').hidden = true; activeAnomId = null; }
  function removeAnomaly(id) {
    const key = S.getScopeKey(state);
    state.anomaliesByScope[key] = (state.anomaliesByScope[key] || []).filter((a) => a.id !== id);
    persist();
    renderAll();
    const left = state.anomaliesByScope[key];
    if (left.length) { activeAnomId = left[0].id; renderAnomalyModal(); }
    else { closeAnomalyModal(); toast('异常题卡已全部处理完毕'); }
  }
  function renderAnomalyModal() {
    const list = S.getScopeAnomalies(state);
    if (!list.length) { closeAnomalyModal(); return; }
    const cur = list.find((a) => a.id === activeAnomId) || list[0];
    activeAnomId = cur.id;
    $('anomModalProgress').textContent = (list.indexOf(cur) + 1) + ' / ' + list.length + ' 份待处理';
    $('anomList').innerHTML = list.map((a) => {
      const isNoInit = a.type === 'no_initial_match_unnamed';
      return '<div class="anom-item ' + (a.id === cur.id ? 'active' : '') + '" data-anom-select="' + a.id + '"><div class="anom-item-top"><span>' + S.escHtml(a.title) + '</span></div><div class="anom-item-sub"><span class="anom-type-tag ' + (isNoInit ? 'noinit' : 'idfail') + '">' + (isNoInit ? '无初扫·疑无名卷' : '学号识别失败') + '</span> · ' + S.escHtml(a.time) + '</div></div>';
    }).join('');

    const detail = $('anomDetail');
    const students = S.getScopeStudents(state);
    if (cur.type === 'id_unrecognized') {
      const candidates = students.filter((s) => s.status !== 'exempt' && s.status !== 'missing')
        .sort((a, b) => ({ unsubmitted: 0, pending: 1, graded: 2 }[a.status] ?? 9) - ({ unsubmitted: 0, pending: 1, graded: 2 }[b.status] ?? 9));
      detail.innerHTML =
        '<div class="anom-explain"><b>异常说明：</b>' + S.escHtml(cur.reason) + '</div>' +
        '<div class="anom-imgs-grid"><div class="anom-img-box"><div class="anom-img-cap corr">二次扫描订正卷原图</div><div class="anom-img-scroll"><img src="' + cur.scanImg + '" alt="异常题卡"></div></div></div>' +
        '<div class="anom-action-box"><div class="anom-action-title">选择归属学生并归档</div><div class="anom-bind-row">' +
          '<select id="anomBindSelect" class="anom-select">' + candidates.map((s) => '<option value="' + s.id + '">' + S.escHtml(s.name) + '（学号 ' + s.code + ' · 初扫 ' + s.score + '分 · ' + S.statusMeta(s).label + '）</option>').join('') + '</select>' +
          '<button type="button" class="btn primary" id="anomDoBindBtn">确认归档为该生订正卷</button>' +
          '<button type="button" class="btn" id="anomDoIgnoreBtn">作废 / 忽略此卷</button>' +
        '</div></div>';
    } else {
      const un = cur.unnamedInitial;
      detail.innerHTML =
        '<div class="anom-explain"><b>异常说明：</b>' + S.escHtml(cur.reason) + '</div>' +
        '<div class="anom-imgs-grid">' +
          '<div class="anom-img-box"><div class="anom-img-cap">初扫池匹配到：' + S.escHtml(un.code) + '（原分 ' + un.score + ' 分）</div><div class="anom-img-scroll"><img src="' + un.img + '" alt="初扫无名卷"></div></div>' +
          '<div class="anom-img-box"><div class="anom-img-cap corr">本次订正扫描：' + S.escHtml(cur.studentName) + '（' + cur.studentCode + '）</div><div class="anom-img-scroll"><img src="' + cur.scanImg + '" alt="本次订正卷"></div></div>' +
        '</div>' +
        '<div class="anom-action-box"><div class="anom-action-title">核对左右整卷笔迹后选择处理方式</div><div class="anom-btn-row">' +
          '<button type="button" class="btn primary" id="anomMergeUnnamedBtn">笔迹一致：认领' + S.escHtml(un.code) + '并归档为订正卷（推荐）</button>' +
          '<button type="button" class="btn outline-purple" id="anomToInitialBtn">非同一人：转为初扫补交（走批改）</button>' +
          '<button type="button" class="btn" id="anomDoIgnoreBtn">作废 / 忽略此卷</button>' +
        '</div></div>';
    }
  }

  /* ================= 事件绑定 ================= */
  document.querySelectorAll('[data-check-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.getAttribute('data-check-mode');
      if (next === checkMode) return;
      checkMode = next;
      filterStatus = 'all';
      const nextPool = getHwBasePool();
      const firstPending = nextPool.find((s) => s.status === 'pending') || nextPool[0];
      if (firstPending) {
        ui.studentId = firstPending.id;
        ui.pageIndex = 0;
        ui.activeWrongIdx = -1;
        hideAllHighlights();
      }
      renderAll();
    });
  });

  document.querySelectorAll('[data-review-dim]').forEach((btn) => {
    btn.addEventListener('click', () => switchReviewDim(btn.getAttribute('data-review-dim')));
  });

  $('rwHwScopeBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    ui.unsubPopOpen = false;
    ui.hwClsPopOpen = false;
    renderUnsubPopover();
    ui.hwScopePopOpen = !ui.hwScopePopOpen;
    renderHwSwitchPopovers();
  });
  $('rwHwClsBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    ui.unsubPopOpen = false;
    ui.hwScopePopOpen = false;
    renderUnsubPopover();
    ui.hwClsPopOpen = !ui.hwClsPopOpen;
    renderHwSwitchPopovers();
  });
  $('rwHwScopePop').addEventListener('click', (e) => {
    const scopeBtn = e.target.closest('[data-switch-scope]');
    if (!scopeBtn) return;
    state.activeAssignmentScope = scopeBtn.getAttribute('data-switch-scope');
    const clsList = S.getScopeClassList(state);
    if (clsList.length && !clsList.includes(state.teacherClass)) {
      state.teacherClass = clsList[0];
    }
    const z = loadAssignmentZoom();
    ui.fitMode = z.fitMode;
    ui.zoom = z.zoom;
    ui.studentId = '';
    ui.pageIndex = 0;
    ui.activeWrongIdx = -1;
    ui.hwScopePopOpen = false;
    hideAllHighlights();
    persist();
    renderAll();
  });
  $('rwHwClsPop').addEventListener('click', (e) => {
    const clsBtn = e.target.closest('[data-switch-cls]');
    if (!clsBtn) return;
    state.teacherClass = clsBtn.getAttribute('data-switch-cls');
    ui.studentId = '';
    ui.pageIndex = 0;
    ui.activeWrongIdx = -1;
    ui.hwClsPopOpen = false;
    hideAllHighlights();
    persist();
    renderAll();
  });

  $('rwStuFilterBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    ui.stuRangePopOpen = false;
    ui.stuFilterPopOpen = !ui.stuFilterPopOpen;
    renderAll();
  });
  $('rwStuRangeBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    ui.stuFilterPopOpen = false;
    ui.stuRangePopOpen = !ui.stuRangePopOpen;
    renderAll();
  });
  $('rwStuRangePop').addEventListener('click', (e) => {
    const rBtn = e.target.closest('[data-stu-range]');
    if (!rBtn) return;
    stuRangeKey = rBtn.getAttribute('data-stu-range');
    ui.stuModeHwId = '';
    ui.stuRangePopOpen = false;
    renderAll();
  });
  $('rwStuPopSearch').addEventListener('input', (e) => {
    searchKw = e.target.value;
    renderAll();
  });
  $('rwStuFilterPop').addEventListener('click', (e) => {
    const showAll = e.target.closest('[data-stu-show-all]');
    if (showAll) { stuFilterMode = 'all'; renderAll(); return; }
    const stuRow = e.target.closest('[data-stumode-key]');
    if (stuRow) {
      ui.stuFilterPopOpen = false;
      selectStudentModeEntry(stuRow.getAttribute('data-stumode-key'));
      return;
    }
    const cBtn = e.target.closest('[data-stu-cls]');
    if (cBtn) {
      state.teacherClass = cBtn.getAttribute('data-stu-cls');
      ui.stuModeKey = '';
      ui.stuModeHwId = '';
      persist();
      renderAll();
      return;
    }
    const sBtn = e.target.closest('[data-stu-status]');
    if (sBtn) {
      stuFilterMode = sBtn.getAttribute('data-stu-status');
      renderAll();
    }
  });
  $('rwStuHwPickerBtn').addEventListener('click', () => {
    ui.rosterCollapsed = !ui.rosterCollapsed;
    renderAll();
  });
  $('rwStuHwPrevBtn').addEventListener('click', () => stepPrimaryItem(-1));
  $('rwStuHwNextBtn').addEventListener('click', () => stepPrimaryItem(1));
  $('rwStuUnsubToggle').addEventListener('click', () => {
    ui.stuUnsubOpen = !ui.stuUnsubOpen;
    renderAll();
  });

  $('rwRosterToggleBtn').addEventListener('click', () => { ui.rosterCollapsed = !ui.rosterCollapsed; renderAll(); });

  let unsubHoverTimer = null;
  $('rwUnsubWrap').addEventListener('mouseenter', () => {
    clearTimeout(unsubHoverTimer);
    if (!ui.unsubPopOpen) {
      ui.unsubPopOpen = true;
      renderUnsubPopover();
    }
  });
  $('rwUnsubWrap').addEventListener('mouseleave', () => {
    clearTimeout(unsubHoverTimer);
    unsubHoverTimer = setTimeout(() => {
      if (ui.unsubPopOpen) {
        ui.unsubPopOpen = false;
        renderUnsubPopover();
      }
    }, 180);
  });
  $('rwUnsubBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    clearTimeout(unsubHoverTimer);
    ui.unsubPopOpen = !ui.unsubPopOpen;
    renderUnsubPopover();
  });
  $('rwOpenAnomBtn').addEventListener('click', openAnomalyModal);
  document.addEventListener('click', (e) => {
    if (ui.unsubPopOpen && !$('rwUnsubWrap').contains(e.target)) {
      ui.unsubPopOpen = false;
      renderUnsubPopover();
    }
    if (ui.hwScopePopOpen && !$('rwHwScopeWrap').contains(e.target)) {
      ui.hwScopePopOpen = false;
      renderHwSwitchPopovers();
    }
    if (ui.hwClsPopOpen && !$('rwHwClsWrap').contains(e.target)) {
      ui.hwClsPopOpen = false;
      renderHwSwitchPopovers();
    }
    if (ui.stuFilterPopOpen && !$('rwStuFilterWrap').contains(e.target)) {
      ui.stuFilterPopOpen = false;
      renderAll();
    }
    if (ui.stuRangePopOpen && !$('rwStuRangeWrap').contains(e.target)) {
      ui.stuRangePopOpen = false;
      renderAll();
    }
  });

  $('rwSearchInput').addEventListener('input', (e) => { searchKw = e.target.value; renderAll(); });
  $('rwFilterGrid').addEventListener('click', (e) => {
    const hwBtn = e.target.closest('[data-rw-filter]');
    if (hwBtn) {
      filterStatus = hwBtn.getAttribute('data-rw-filter');
      const q = getHwActiveQueue();
      if (q.length && !q.some((s) => s.id === ui.studentId)) selectHwStudent(q[0].id);
      else renderAll();
      return;
    }
    const stuBtn = e.target.closest('[data-stu-filter]');
    if (stuBtn) {
      stuFilterMode = stuBtn.getAttribute('data-stu-filter');
      renderAll();
    }
  });

  $('rwStuList').addEventListener('click', (e) => {
    const showAll = e.target.closest('[data-stu-show-all]');
    if (showAll) { stuFilterMode = 'all'; renderAll(); return; }
    const hwItem = e.target.closest('[data-stuhw-id]');
    if (hwItem) { selectStudentModeHw(hwItem.getAttribute('data-stuhw-id')); return; }
    const hwRow = e.target.closest('[data-stu-id]');
    if (hwRow) { selectHwStudent(hwRow.getAttribute('data-stu-id')); return; }
    const stuRow = e.target.closest('[data-stumode-key]');
    if (stuRow) selectStudentModeEntry(stuRow.getAttribute('data-stumode-key'));
  });
  $('rwEmptyNotice').addEventListener('click', (e) => {
    if (e.target.closest('[data-stu-show-all]')) {
      stuFilterMode = 'all';
      renderAll();
    }
  });

  $('rwPrevBtn').addEventListener('click', () => stepPrimaryItem(-1));
  $('rwNextBtn').addEventListener('click', () => stepPrimaryItem(1));
  $('rvPrevPageBtn').addEventListener('click', () => stepPage(-1));
  $('rvNextPageBtn').addEventListener('click', () => stepPage(1));
  $('rvDockPrevPage').addEventListener('click', () => stepPage(-1));
  $('rvDockNextPage').addEventListener('click', () => stepPage(1));
  $('rwClosePageBtn').addEventListener('click', () => {
    if (qs.get('embed') === '1' && window.parent && window.parent !== window) {
      window.parent.postMessage({ type: 'duxue-subpage-close' }, '*');
    } else if (window.opener && !window.opener.closed) {
      window.close();
    } else {
      window.location.href = 'v2.html';
    }
  });

  document.querySelectorAll('.rw-pseg-btn[data-paper-mode]').forEach((b) => {
    b.addEventListener('click', () => {
      const prevMode = ui.paperMode;
      ui.paperMode = b.getAttribute('data-paper-mode');
      ui.zoom = 1;
      ui.rotate = 0;
      if (prevMode !== ui.paperMode) {
        ui.activeWrongIdx = -1;
        hideAllHighlights();
      }
      refreshCenterOnly();
    });
  });

  document.querySelectorAll('.rw-dseg-btn[data-layout-mode]').forEach((b) => {
    b.addEventListener('click', () => {
      if (ui.paperMode === 'compare') ui.paperMode = 'corrected';
      ui.layoutMode = b.getAttribute('data-layout-mode');
      ui.zoom = 1;
      ui.rotate = 0;
      ui.activeWrongIdx = -1;
      hideAllHighlights();
      refreshCenterOnly();
    });
  });
  $('rvMarksToggle').addEventListener('click', () => { ui.showMarks = !ui.showMarks; refreshCenterOnly(); });
  $('rvFitPageBtn').addEventListener('click', () => { ui.fitMode = 'fit'; ui.zoom = 1; ui.rotate = 0; saveAssignmentZoom(); refreshCenterOnly(); });
  $('rvFillWidthBtn').addEventListener('click', () => { ui.fitMode = 'fill'; ui.zoom = 1; ui.rotate = 0; saveAssignmentZoom(); refreshCenterOnly(); });
  $('rvZoomIn').addEventListener('click', () => { ui.fitMode = 'fill'; ui.zoom = Math.min(1.8, +(ui.zoom + 0.15).toFixed(2)); saveAssignmentZoom(); refreshCenterOnly(); });
  $('rvZoomOut').addEventListener('click', () => { ui.zoom = Math.max(0.7, +(ui.zoom - 0.15).toFixed(2)); saveAssignmentZoom(); refreshCenterOnly(); });
  $('rvResetView').addEventListener('click', () => {
    ui.fitMode = 'fit'; ui.zoom = 1; ui.rotate = 0; ui.activeWrongIdx = -1;
    saveAssignmentZoom();
    hideAllHighlights();
    refreshCenterOnly();
  });

  (function initPan() {
    const vp = $('rvViewport');
    let panTarget = null, sx = 0, sy = 0, sl = 0, st = 0;
    vp.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      const paneScroll = vp.classList.contains('is-compare-mode') ? e.target.closest('.rw-pane-scroll') : null;
      panTarget = paneScroll || (vp.classList.contains('is-compare-mode') ? null : vp);
      if (!panTarget) return;
      sx = e.clientX; sy = e.clientY; sl = panTarget.scrollLeft; st = panTarget.scrollTop;
      panTarget.classList.add('dragging');
    });
    window.addEventListener('mousemove', (e) => {
      if (!panTarget) return;
      panTarget.scrollLeft = sl - (e.clientX - sx);
      panTarget.scrollTop = st - (e.clientY - sy);
    });
    window.addEventListener('mouseup', () => {
      if (panTarget) panTarget.classList.remove('dragging');
      panTarget = null;
    });
  })();

  // 评语管理（最多 10 条）
  $('rvManageCmtBtn').addEventListener('click', () => {
    ui.managingComments = !ui.managingComments;
    renderQuickCommentSection($('rvCommentInput').value);
  });
  $('rvCmtMgrList').addEventListener('click', (e) => {
    const list = S.getQuickComments(state);
    const delBtn = e.target.closest('[data-cmt-del]');
    if (delBtn) {
      list.splice(Number(delBtn.getAttribute('data-cmt-del')), 1);
      persist();
      renderQuickCommentSection($('rvCommentInput').value);
      toast('已删除该条评语');
      return;
    }
    const toneBtn = e.target.closest('[data-cmt-toggle-tone]');
    if (toneBtn) {
      const idx = Number(toneBtn.getAttribute('data-cmt-toggle-tone'));
      if (list[idx]) { list[idx].tone = list[idx].tone === 'pos' ? 'neg' : 'pos'; persist(); renderQuickCommentSection($('rvCommentInput').value); }
    }
  });
  $('rvCmtMgrList').addEventListener('change', (e) => {
    const inp = e.target.closest('[data-cmt-edit]');
    if (!inp) return;
    const idx = Number(inp.getAttribute('data-cmt-edit'));
    const list = S.getQuickComments(state);
    const txt = inp.value.trim();
    if (!txt) { inp.value = list[idx]?.text || ''; toast('评语内容不能为空'); return; }
    if (list[idx]) { list[idx].text = txt; persist(); toast('评语已保存'); }
  });
  function addNewQuickComment() {
    const list = S.getQuickComments(state);
    if (list.length >= MAX_COMMENTS) { toast('最多保存 10 条常用评语'); return; }
    const txt = $('rvNewCmtInput').value.trim();
    if (!txt) { toast('请输入评语内容'); return; }
    if (list.some((c) => c.text === txt)) { toast('该评语已存在'); return; }
    list.push({ text: txt, tone: $('rvNewCmtTone').value === 'neg' ? 'neg' : 'pos' });
    $('rvNewCmtInput').value = '';
    persist();
    renderQuickCommentSection($('rvCommentInput').value);
    toast('已添加评语（' + list.length + '/' + MAX_COMMENTS + '）');
  }
  $('rvAddCmtBtn').addEventListener('click', addNewQuickComment);
  $('rvNewCmtInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addNewQuickComment(); } });
  $('rvResetCmtBtn').addEventListener('click', () => { $('cmtResetMask').hidden = false; });
  $('cmtResetClose').addEventListener('click', () => { $('cmtResetMask').hidden = true; });
  $('cmtResetCancel').addEventListener('click', () => { $('cmtResetMask').hidden = true; });
  $('cmtResetMask').addEventListener('click', (e) => { if (e.target === $('cmtResetMask')) $('cmtResetMask').hidden = true; });
  $('cmtResetConfirm').addEventListener('click', () => {
    state.quickComments = S.QUICK_COMMENTS.map((c) => ({ text: c.text, tone: c.tone }));
    persist();
    $('cmtResetMask').hidden = true;
    renderQuickCommentSection($('rvCommentInput').value);
    toast('已恢复系统默认 8 条快捷评语');
  });

  document.addEventListener('click', (e) => {
    const anchor = e.target.closest('[data-anchor-idx]');
    if (anchor) { highlightQuestionBox(Number(anchor.getAttribute('data-anchor-idx'))); return; }

    const qtag = e.target.closest('[data-qcomment]');
    if (qtag) {
      const box = $('rvCommentInput');
      const v = qtag.getAttribute('data-qcomment');
      const parts = box.value.split(/[；;]/).map((x) => x.trim()).filter(Boolean);
      const idx = parts.indexOf(v);
      if (idx >= 0) parts.splice(idx, 1);
      else parts.push(v);
      const nextVal = parts.join('；');
      if (nextVal.length > 30) {
        toast('评语最多 30 字，请精简后再添加');
        return;
      }
      box.value = nextVal;
      renderQuickCommentSection(box.value);
      saveGradedCommentIfChanged(true);
      return;
    }

    const gradeBtn = e.target.closest('[data-grade-level]');
    if (gradeBtn) handleGrade(gradeBtn.getAttribute('data-grade-level'));
  });

  $('rvCommentInput').addEventListener('input', (e) => { renderQuickCommentSection(e.target.value); });
  $('rvCommentInput').addEventListener('blur', () => { saveGradedCommentIfChanged(true); });

  // 异常题卡弹窗事件
  $('anomModalClose').addEventListener('click', closeAnomalyModal);
  $('anomalyMask').addEventListener('click', (e) => {
    if (e.target === $('anomalyMask')) { closeAnomalyModal(); return; }
    const item = e.target.closest('[data-anom-select]');
    if (item) { activeAnomId = item.getAttribute('data-anom-select'); renderAnomalyModal(); return; }
    const cur = S.getScopeAnomalies(state).find((a) => a.id === activeAnomId);
    if (!cur) return;
    if (e.target.closest('#anomDoBindBtn')) {
      const sid = $('anomBindSelect')?.value;
      const stu = S.getScopeStudents(state).find((s) => s.id === sid);
      if (!stu) return;
      stu.status = 'pending'; stu.gradeLevel = null;
      stu.rounds.push({ round: (stu.rounds?.length || 0) + 1, time: cur.time + '（异常认领）', img: cur.scanImg, gradeLevel: null, comment: '' });
      toast('已绑定至「' + stu.name + '」');
      removeAnomaly(cur.id);
    } else if (e.target.closest('#anomMergeUnnamedBtn')) {
      const stu = S.getScopeStudents(state).find((s) => s.id === cur.studentId);
      if (stu) {
        const un = cur.unnamedInitial;
        stu.score = un.score; stu.initialImg = un.img; stu.wrongQuestions = un.wrongQuestions; stu.status = 'pending'; stu.gradeLevel = null;
        stu.rounds = [{ round: 1, time: cur.time + '（关联无名卷）', img: cur.scanImg, gradeLevel: null, comment: '' }];
      }
      toast('已认领无名卷 #03 并归档订正卷');
      removeAnomaly(cur.id);
    } else if (e.target.closest('#anomToInitialBtn')) {
      const stu = S.getScopeStudents(state).find((s) => s.id === cur.studentId);
      if (stu) {
        stu.status = 'unsubmitted'; stu.gradeLevel = null; stu.score = 84; stu.initialImg = cur.scanImg;
        stu.wrongQuestions = [{ q: '第13题(1)', reason: '补交初扫：方程式系数有误', box: { top: 6, left: 51, width: 48, height: 13 } }];
      }
      toast('已转为初扫补交');
      removeAnomaly(cur.id);
    } else if (e.target.closest('#anomDoIgnoreBtn')) {
      toast('已作废并移出该异常题卡');
      removeAnomaly(cur.id);
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeAnomalyModal();
      if (ui.unsubPopOpen) { ui.unsubPopOpen = false; renderUnsubPopover(); }
      if (ui.hwScopePopOpen || ui.hwClsPopOpen) {
        ui.hwScopePopOpen = false;
        ui.hwClsPopOpen = false;
        renderHwSwitchPopovers();
      }
      if (ui.stuFilterPopOpen) {
        ui.stuFilterPopOpen = false;
        renderAll();
      }
    }
    if (document.activeElement.tagName !== 'TEXTAREA' && document.activeElement.tagName !== 'INPUT') {
      if (e.key === 'ArrowLeft') stepPrimaryItem(-1);
      if (e.key === 'ArrowRight') stepPrimaryItem(1);
      if (e.key === '[' || e.key === 'PageUp') stepPage(-1);
      if (e.key === ']' || e.key === 'PageDown') stepPage(1);
      const up = e.key.toUpperCase();
      if (['A', 'B', 'C', 'D'].includes(up) && !e.ctrlKey && !e.metaKey && !e.altKey) handleGrade(up);
    }
  });

  function getProtoState() {
    if (!$('anomalyMask').hidden) return 'anomaly';
    if (ui.unsubPopOpen) return 'unsubmitted';
    if (ui.managingComments) return 'comment-mgr';
    if (reviewDim === 'student') return 'by-student';
    if (ui.paperMode === 'compare') return 'compare';
    if (ui.layoutMode === 'dual') return 'dual';
    if (!ui.rosterCollapsed) return 'roster';
    if (Boolean(state.enableRandomSpot)) return 'spot-enabled';
    return 'default';
  }

  function syncProtoState() {
    document.documentElement.dataset.protoState = getProtoState();
  }

  function restoreProtoPreviewIfNeeded() {
    if (protoPreviewBackup) {
      state.enableRandomSpot = protoPreviewBackup.enableRandomSpot;
      state.schoolSpotRatio = protoPreviewBackup.schoolSpotRatio;
      protoPreviewBackup = null;
    }
  }

  function enterProtoState(stateId) {
    const valid = new Set(['default', 'spot-enabled', 'dual', 'compare', 'roster', 'unsubmitted', 'anomaly', 'comment-mgr', 'by-student']);
    if (!valid.has(stateId)) throw new Error('未知页面状态: ' + stateId);
    restoreProtoPreviewIfNeeded();
    closeAnomalyModal();
    ui.unsubPopOpen = false;
    ui.managingComments = false;
    ui.activeWrongIdx = -1;
    if (stateId === 'spot-enabled') {
      protoPreviewBackup = {
        enableRandomSpot: Boolean(state.enableRandomSpot),
        schoolSpotRatio: state.schoolSpotRatio
      };
      state.enableRandomSpot = true;
      if ((state.schoolSpotRatio || 1) >= 1) state.schoolSpotRatio = 0.3;
      reviewDim = 'hw';
      checkMode = 'spot';
      ui.paperMode = 'corrected';
      ui.layoutMode = 'single';
      ui.rosterCollapsed = true;
      renderAll();
    } else if (stateId === 'by-student') {
      reviewDim = 'student';
      stuRangeKey = '30d';
      stuFilterMode = 'pending';
      ui.paperMode = 'corrected';
      ui.layoutMode = 'single';
      ui.rosterCollapsed = true;
      ui.stuFilterPopOpen = false;
      renderAll();
    } else if (stateId === 'default') {
      if (state.enableRandomSpot) {
        protoPreviewBackup = {
          enableRandomSpot: Boolean(state.enableRandomSpot),
          schoolSpotRatio: state.schoolSpotRatio
        };
        state.enableRandomSpot = false;
      }
      reviewDim = 'hw';
      ui.paperMode = 'corrected';
      ui.layoutMode = 'single';
      ui.rosterCollapsed = true;
      renderAll();
    } else if (stateId === 'dual') {
      reviewDim = 'hw';
      ui.paperMode = 'corrected';
      ui.layoutMode = 'dual';
      ui.rosterCollapsed = true;
      renderAll();
    } else if (stateId === 'compare') {
      reviewDim = 'hw';
      ui.paperMode = 'compare';
      ui.rosterCollapsed = true;
      renderAll();
    } else if (stateId === 'roster') {
      reviewDim = 'hw';
      ui.paperMode = 'corrected';
      ui.layoutMode = 'single';
      ui.rosterCollapsed = false;
      renderAll();
    } else if (stateId === 'unsubmitted') {
      reviewDim = 'hw';
      ui.paperMode = 'corrected';
      ui.rosterCollapsed = true;
      ui.unsubPopOpen = true;
      renderAll();
    } else if (stateId === 'anomaly') {
      reviewDim = 'hw';
      ui.paperMode = 'corrected';
      renderAll();
      openAnomalyModal();
    } else if (stateId === 'comment-mgr') {
      reviewDim = 'hw';
      ui.paperMode = 'corrected';
      ui.rosterCollapsed = true;
      ui.managingComments = true;
      renderAll();
    }
    syncProtoState();
  }

  window.PrototypeBridge = { enter: enterProtoState, getState: getProtoState };
  document.addEventListener('click', () => setTimeout(syncProtoState, 0), true);
  document.addEventListener('keydown', () => setTimeout(syncProtoState, 0), true);

  renderAll();
  syncProtoState();
})();
