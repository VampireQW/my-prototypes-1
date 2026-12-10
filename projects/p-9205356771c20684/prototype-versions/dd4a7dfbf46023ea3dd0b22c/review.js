/* =========================================================
   独立全屏「作业订正评阅工作台」(review.js) — 终定版
   - 顶栏左：作业/班级 + 已交进度 + 未交跟随浮窗(含异常题卡处理)
   - 顶栏右：学校抽查目标 + 教师评阅进度（去重累加，紧密相邻）
   - 画布：顶部学生得分错题 + 两侧翻页箭头(单/双页通用) + 底部唯一工具条(含单双页与批阅痕迹开关)
   - 右栏：A/B/C/D与未评 → 检查方式+规则+收起/展开名单 → 切人 → 学生信息 → 错题 → 自定义评语 → A/B/C/D
   - 逐份检查按学生提交时间正序排列（最早提交排在最前，评定不乱跳）
   ========================================================= */
(function () {
  const S = window.V2Store;
  const $ = (id) => document.getElementById(id);
  const MAX_COMMENTS = 10;

  const qs = new URLSearchParams(window.location.search);
  let state = S.loadState();
  if (qs.get('scope')) state.activeAssignmentScope = qs.get('scope');
  if (qs.get('cls')) state.teacherClass = qs.get('cls');

  let checkMode = (qs.get('mode') === 'all' || qs.get('student')) ? 'all' : 'spot';
  let filterStatus = 'all'; // 逐份名单筛选：all | pending | A | B | C | D
  let searchKw = '';
  let activeAnomId = null;

  const ZOOM_STORE_PREFIX = 'duxue.correction.v2.zoom.';
  function getZoomStoreKey() {
    return ZOOM_STORE_PREFIX + (state.activeAssignmentScope || 'course');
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
    pageIndex: 0,
    paperMode: 'corrected', // corrected（默认） | initial | compare
    layoutMode: 'single',   // single | dual
    showMarks: true,
    fitMode: savedZoom.fitMode, // 按当前作业记忆：fit | fill
    zoom: savedZoom.zoom,       // 按当前作业记忆：0.7 ~ 1.8
    rotate: 0,
    activeWrongIdx: -1,
    rosterCollapsed: true,
    unsubPopOpen: false,
    managingComments: false
  };

  let toastTimer = null;
  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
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

  function getSheetPages(stu, round) {
    const p1Init = stu.initialImg || 'assets/sheet-full-page-1-initial.jpg';
    const p1Corr = round ? round.img : '';
    const p2Init = 'assets/sheet-full-page-2-initial.jpg';
    const p2Corr = (round && stu.id !== 's3') ? 'assets/sheet-full-page-2.jpg' : '';
    return [
      { no: 1, initial: p1Init, corrected: p1Corr, markType: 1 },
      { no: 2, initial: p2Init, corrected: p2Corr, markType: 2 },
      { no: 3, initial: p1Init, corrected: p1Corr, markType: 2 },
      { no: 4, initial: p2Init, corrected: p2Corr || p2Init, markType: 2 }
    ];
  }

  function stableHash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  // 解析学生订正提交时间为可比较的时间戳权重，确保「逐份检查」严格按最早提交排在最前
  function submitTimeOrder(stu) {
    const latest = stu.rounds && stu.rounds[stu.rounds.length - 1];
    const t = latest ? S.normalizeTime(latest.time || '') : '';
    const full = t.match(/(\d{4})-(\d{2})-(\d{2})\s+(\d{1,2}):(\d{2})/);
    if (full) {
      return new Date(Number(full[1]), Number(full[2]) - 1, Number(full[3]), Number(full[4]), Number(full[5])).getTime();
    }
    return 0;
  }

  // 当前检查方式的基础名单池：
  // - 随机抽查：直接按学校目标比例随机抽取对应份数的学生（固定稳定名单，评级后不跳动）
  // - 逐份检查：列出全部已交订正学生，按提交时间先后正序排列（最早提交排在最前）
  function getModeBasePool() {
    const allStudents = S.getScopeStudents(state);
    const allSub = allStudents.filter(S.isSubmittedCorr);
    if (checkMode === 'spot') {
      const spotIds = S.getSpotCheckIds(allStudents, state.schoolSpotRatio);
      const byId = new Map(allSub.map((s) => [s.id, s]));
      const drawn = spotIds.map((id) => byId.get(id)).filter(Boolean);
      // 未评统一归拢排在最前面，已评排在下方（组内保持稳定抽中顺序）
      return drawn.filter((s) => s.status === 'pending').concat(drawn.filter((s) => s.status !== 'pending'));
    }
    const byTime = allSub.slice().sort((a, b) => {
      const dt = submitTimeOrder(a) - submitTimeOrder(b);
      return dt !== 0 ? dt : String(a.code).localeCompare(String(b.code));
    });
    return byTime.filter((s) => s.status === 'pending').concat(byTime.filter((s) => s.status !== 'pending'));
  }

  function getActiveQueue() {
    const basePool = getModeBasePool();
    const kw = searchKw.trim();
    return basePool.filter((s) => {
      if (filterStatus === 'pending' && s.status !== 'pending') return false;
      if (['A', 'B', 'C', 'D'].includes(filterStatus) && (s.status !== 'graded' || s.gradeLevel !== filterStatus)) return false;
      if (kw && !s.name.includes(kw) && !s.code.includes(kw)) return false;
      return true;
    });
  }

  function buildMarksSvg(stu, markType) {
    if (!ui.showMarks || !stu) return '';
    if (markType === 1) {
      const score = typeof stu.score === 'number' ? stu.score : 80;
      const wrongQs = (stu.wrongQuestions || []).map((w) => w.q);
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
      $('rvQuickTags').innerHTML = list.length
        ? list.map((c) => {
            const selected = val.includes(c.text);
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

  function renderStuRowHtml(s, idx) {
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

  function hideAllHighlights() {
    $('rvHighlightBox').hidden = true;
    $('rvDualHl1').hidden = true;
    $('rvDualHl2').hidden = true;
  }

  function selectStudent(stuId) {
    const stu = S.getScopeStudents(state).find((s) => s.id === stuId);
    if (!stu) return;
    ui.studentId = stu.id;
    ui.pageIndex = 0;
    // 沿用当前作业上一份的缩放比例与适应模式，不重置 fitMode / zoom
    ui.rotate = 0;
    ui.activeWrongIdx = -1;
    hideAllHighlights();
    $('rvViewport').scrollTo({ top: 0, left: 0 });
    renderAll();
  }

  function renderAll() {
    const activeU = S.getActiveUnlinked(state);
    const allStudents = S.getScopeStudents(state);
    const stats = S.computeClassStats(allStudents, state.schoolSpotRatio);
    const allSub = allStudents.filter(S.isSubmittedCorr);

    // 顶栏左：作业标题 + 单班名称 + 已交进度 + 未交浮窗
    const hwTitle = activeU ? activeU.title : '第一章 作业4 化学反应的热效应';
    const clsLabel = S.getActiveClassForScope(state);
    $('rwHwTitle').textContent = '作业订正评阅 · ' + hwTitle;
    $('rwClsChip').textContent = clsLabel;
    document.title = '作业订正评阅 · ' + hwTitle;
    $('rwSubDone').textContent = String(stats.submittedCorr);
    $('rwSubNeed').textContent = String(stats.need);
    renderUnsubPopover();

    // 顶栏右：学校目标 + 教师评阅进度（紧密相邻）
    const ratioPct = Math.round((state.schoolSpotRatio || 0.3) * 100);
    const remain = Math.max(0, stats.spotTotal - stats.spotDone);
    $('rwTopGoal').classList.toggle('met', stats.spotMet);
    $('rwGoalTarget').textContent = '学校目标 ' + ratioPct + '%（需评 ' + stats.spotTotal + ' 份）';
    $('rwGoalProg').textContent = stats.spotDone + ' / ' + stats.spotTotal;
    $('rwGoalFill').style.width = stats.spotRate + '%';
    $('rwGoalBadge').textContent = stats.spotMet ? '已达标 ✓' : ('还差 ' + remain + ' 份');

    // 右栏 1：教师已评等级（A/B/C/D）与未评数量
    $('rwStatsStrip').innerHTML =
      '<div class="rw-st-cell"><div class="rw-st-num ga">' + stats.gradeA + '</div><div class="rw-st-lbl">A 级</div></div>' +
      '<div class="rw-st-cell"><div class="rw-st-num gb">' + stats.gradeB + '</div><div class="rw-st-lbl">B 级</div></div>' +
      '<div class="rw-st-cell"><div class="rw-st-num gc">' + stats.gradeC + '</div><div class="rw-st-lbl">C 级</div></div>' +
      '<div class="rw-st-cell"><div class="rw-st-num gd">' + stats.gradeD + '</div><div class="rw-st-lbl">D 级</div></div>' +
      '<div class="rw-st-cell"><div class="rw-st-num gp">' + stats.pending + '</div><div class="rw-st-lbl">未评</div></div>';

    // 右栏 2：检查方式 + 规则提示 + 收起/展开名单按钮（随机抽查与逐份检查均支持）
    const isAllMode = checkMode === 'all';
    const basePool = getModeBasePool();
    $('rwModeSpotBtn').classList.toggle('active', !isAllMode);
    $('rwModeAllBtn').classList.toggle('active', isAllMode);
    $('rwModeSpotBtn').textContent = '随机抽查 (' + stats.spotTotal + ')';
    $('rwModeAllBtn').textContent = '逐份检查 (' + stats.submittedCorr + ')';
    $('rwMethodRule').textContent = isAllMode
      ? ('列出全部 ' + stats.submittedCorr + ' 份：未评按提交先后置顶，已评排下方')
      : ('按学校要求随机抽取 ' + stats.spotTotal + ' 份：未评置顶，已评排下方');

    $('rwRosterToggleBtn').hidden = false;
    $('rwRosterToggleBtn').textContent = ui.rosterCollapsed ? '展开名单' : '收起名单';
    $('rwRosterToggleBtn').classList.toggle('collapsed', ui.rosterCollapsed);

    const showRoster = !ui.rosterCollapsed;
    $('rwRoster').hidden = !showRoster;

    const queue = getActiveQueue();
    if (!ui.studentId || !basePool.some((s) => s.id === ui.studentId)) {
      const firstPref = (!isAllMode && queue.find((s) => s.status === 'pending')) || queue[0] || basePool[0];
      ui.studentId = firstPref ? firstPref.id : '';
      ui.pageIndex = 0;
    }

    if (showRoster) {
      $('rwRosterTitle').textContent = isAllMode
        ? ('已交名单 (' + basePool.length + ')')
        : ('抽查名单 (' + basePool.length + ')');
      $('rwRosterOrder').textContent = isAllMode ? '按提交先后' : ('随机抽取 ' + ratioPct + '%');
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
        ? queue.map((s, idx) => renderStuRowHtml(s, idx)).join('')
        : '<div class="rw-empty-notice">当前筛选下无学生</div>';
    }

    renderCenterAndRight(queue);
  }

  function renderCenterAndRight(queue) {
    const stu = S.getScopeStudents(state).find((s) => s.id === ui.studentId);
    if (!stu) {
      $('rwCanvasStuName').textContent = '暂无学生';
      $('rwCanvasStuMeta').textContent = '';
      $('rwStuName').textContent = '暂无已交订正';
      $('rwStuScore').textContent = '';
      $('rwStuStatusTag').textContent = '-';
      $('rwStuStatusTag').className = 'st-tag st-unsubmitted';
      $('rwTimeRow').hidden = true;
      $('rvWrongSection').hidden = true;
      $('rvEvalSection').hidden = true;
      $('rwFooter').hidden = true;
      $('rwEmptyNotice').hidden = false;
      $('rwEmptyNotice').textContent = '当前暂无可评阅的订正答卷';
      return;
    }

    const listIdx = queue.findIndex((s) => s.id === stu.id);
    $('rwPosTxt').textContent = (listIdx >= 0 ? (listIdx + 1) : 1) + ' / ' + Math.max(queue.length, 1);
    $('rwPrevBtn').disabled = listIdx <= 0;
    $('rwNextBtn').disabled = listIdx < 0 || listIdx >= queue.length - 1;

    $('rwCanvasStuName').textContent = stu.name;
    $('rwCanvasStuMeta').innerHTML =
      '得分 <b>' + stu.score + '</b> 分 · 错 <b class="err">' + stu.wrongQuestions.length + '</b> 题';

    const meta = S.statusMeta(stu);
    $('rwStuName').textContent = stu.name;
    $('rwStuScore').textContent = typeof stu.score === 'number' ? (stu.score + ' 分') : '';
    $('rwStuStatusTag').textContent = meta.label;
    $('rwStuStatusTag').className = 'st-tag ' + meta.cls;

    const hasRounds = stu.rounds && stu.rounds.length > 0;
    const latest = hasRounds ? stu.rounds[stu.rounds.length - 1] : null;
    const pages = getSheetPages(stu, latest);
    const isCompare = ui.paperMode === 'compare';
    const isInitial = ui.paperMode === 'initial';
    const isDual = !isCompare && ui.layoutMode === 'dual';

    if (isDual) {
      ui.pageIndex = Math.floor(Math.max(0, Math.min(ui.pageIndex, pages.length - 1)) / 2) * 2;
    } else {
      ui.pageIndex = Math.max(0, Math.min(ui.pageIndex, pages.length - 1));
    }

    // 画布右上角：订正卷（默认）| 原卷 | 对比
    document.querySelectorAll('.rw-pseg-btn[data-paper-mode]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-paper-mode') === ui.paperMode);
    });

    // 底部工具条状态：单双页 + 批阅痕迹开关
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
    $('rvBookSpread').classList.toggle('is-compare', isCompare);

    // 两侧悬浮翻页箭头（单页、双页、对比均支持）
    const stepSize = isDual ? 2 : 1;
    $('rvPrevPageBtn').disabled = ui.pageIndex <= 0;
    $('rvNextPageBtn').disabled = ui.pageIndex + stepSize >= pages.length;

    if (isCompare) {
      const curPage = pages[ui.pageIndex];
      const pageHasCorr = Boolean(curPage.corrected);
      $('rvPageTxt').textContent = curPage.no + ' / ' + pages.length + ' 页';

      const dualStage = $('rvDualStage');
      dualStage.classList.toggle('fit-page', ui.fitMode === 'fit');
      dualStage.classList.toggle('fill-width', ui.fitMode === 'fill');

      $('rvDualImg1').src = curPage.initial;
      $('rvDualImg2').src = pageHasCorr ? curPage.corrected : curPage.initial;
      const vb = curPage.markType === 1 ? '0 0 667 1024' : '0 0 667 1044';
      $('rvDualMarks1').setAttribute('viewBox', vb);
      $('rvDualMarks2').setAttribute('viewBox', vb);
      $('rvDualMarks1').innerHTML = buildMarksSvg(stu, curPage.markType);
      $('rvDualMarks2').innerHTML = buildMarksSvg(stu, curPage.markType);
      $('rvDualPgNo1').textContent = '原卷 · 第 ' + curPage.no + ' 页';
      $('rvDualPgNo2').textContent = pageHasCorr ? ('订正卷 · 第 ' + curPage.no + ' 页') : ('第 ' + curPage.no + ' 页无订正（原卷）');
      $('rvBookSpread').style.transform = 'scale(' + ui.zoom + ') rotate(' + ui.rotate + 'deg)';
      $('rwFloatPill').hidden = true;
    } else if (isDual) {
      const leftPg = pages[ui.pageIndex];
      const rightPg = pages[ui.pageIndex + 1] || leftPg;
      $('rvPageTxt').textContent = leftPg.no + '-' + rightPg.no + ' / ' + pages.length + ' 页';

      const dualStage = $('rvDualStage');
      dualStage.classList.toggle('fit-page', ui.fitMode === 'fit');
      dualStage.classList.toggle('fill-width', ui.fitMode === 'fill');

      $('rvDualImg1').src = isInitial ? leftPg.initial : (leftPg.corrected || leftPg.initial);
      $('rvDualImg2').src = isInitial ? rightPg.initial : (rightPg.corrected || rightPg.initial);
      $('rvDualMarks1').setAttribute('viewBox', leftPg.markType === 1 ? '0 0 667 1024' : '0 0 667 1044');
      $('rvDualMarks2').setAttribute('viewBox', rightPg.markType === 1 ? '0 0 667 1024' : '0 0 667 1044');
      $('rvDualMarks1').innerHTML = buildMarksSvg(stu, leftPg.markType);
      $('rvDualMarks2').innerHTML = buildMarksSvg(stu, rightPg.markType);
      $('rvDualPgNo1').textContent = (isInitial ? '原卷 · ' : '') + '第 ' + leftPg.no + ' 页' + (!isInitial && !leftPg.corrected ? '（原卷）' : '');
      $('rvDualPgNo2').textContent = (isInitial ? '原卷 · ' : '') + '第 ' + rightPg.no + ' 页' + (!isInitial && !rightPg.corrected ? '（原卷）' : '');
      $('rvBookSpread').style.transform = 'scale(' + ui.zoom + ') rotate(' + ui.rotate + 'deg)';
      $('rwFloatPill').hidden = true;
    } else {
      const curPage = pages[ui.pageIndex];
      const pageHasCorr = Boolean(curPage.corrected);
      $('rvPageTxt').textContent = curPage.no + ' / ' + pages.length + ' 页';

      const singleStage = $('rvSingleStage');
      singleStage.classList.toggle('fit-page', ui.fitMode === 'fit');
      singleStage.classList.toggle('fill-width', ui.fitMode === 'fill');

      $('rvMainImg').src = isInitial ? curPage.initial : (pageHasCorr ? curPage.corrected : curPage.initial);
      $('rvMarksSvg1').setAttribute('viewBox', curPage.markType === 1 ? '0 0 667 1024' : '0 0 667 1044');
      $('rvMarksSvg1').innerHTML = buildMarksSvg(stu, curPage.markType);
      $('rvImgWrap').style.transform = 'scale(' + ui.zoom + ') rotate(' + ui.rotate + 'deg)';

      const floatPill = $('rwFloatPill');
      if (!isInitial && !pageHasCorr && hasRounds) {
        floatPill.hidden = false;
        floatPill.textContent = '第 ' + curPage.no + ' 页无订正，已展示原卷';
      } else {
        floatPill.hidden = true;
      }
    }

    $('rvFitPageBtn').classList.toggle('active', ui.fitMode === 'fit' && ui.zoom === 1);
    $('rvFillWidthBtn').classList.toggle('active', ui.fitMode === 'fill' && ui.zoom === 1);
    $('rvZoomVal').textContent = ui.zoom === 1 ? (ui.fitMode === 'fit' ? '整页' : '撑满') : Math.round(ui.zoom * 100) + '%';

    $('rwEmptyNotice').hidden = hasRounds;
    $('rwTimeRow').hidden = !hasRounds;
    $('rvEvalSection').hidden = !hasRounds;
    $('rwFooter').hidden = !hasRounds;
    if (hasRounds) $('rwLatestTime').textContent = latest.time;

    $('rvWrongSection').hidden = stu.wrongQuestions.length === 0;
    $('rvWrongCount').textContent = stu.wrongQuestions.length + ' 题';
    $('rvWrongChips').innerHTML = stu.wrongQuestions.map((wq, i) =>
      '<button type="button" class="rw-q-chip ' + (ui.activeWrongIdx === i ? 'active' : '') + '" data-anchor-idx="' + i + '" title="' + S.escHtml(wq.q + '：' + wq.reason) + '">' + S.escHtml(shortQLabel(wq.q)) + '</button>'
    ).join('');

    if (hasRounds) {
      const existingCmt = latest.comment || '';
      if (!ui.managingComments) $('rvCommentInput').value = existingCmt;
      renderQuickCommentSection(existingCmt);

      document.querySelectorAll('.rw-grade-btn[data-grade-level]').forEach((btn) => {
        const lv = btn.getAttribute('data-grade-level');
        btn.classList.toggle('active', stu.status === 'graded' && stu.gradeLevel === lv);
      });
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

  function highlightQuestionBox(qIdx) {
    const stu = S.getScopeStudents(state).find((s) => s.id === ui.studentId);
    if (!stu || !stu.wrongQuestions[qIdx]) return;

    const isCompare = ui.paperMode === 'compare';
    if (isCompare) {
      if (ui.activeWrongIdx === qIdx && !$('rvDualHl1').hidden) {
        ui.activeWrongIdx = -1;
        hideAllHighlights();
        renderCenterAndRight(getActiveQueue());
        return;
      }

      ui.activeWrongIdx = qIdx;
      if (ui.pageIndex !== 0) ui.pageIndex = 0;
      if (ui.fitMode === 'fit') { ui.fitMode = 'fill'; ui.zoom = 1; }
      ui.rotate = 0;
      renderCenterAndRight(getActiveQueue());

      const wq = stu.wrongQuestions[qIdx];
      $('rvHighlightBox').hidden = true;
      applyHighlightBox($('rvDualHl1'), $('rvDualHlTag1'), wq, '原卷 · ' + wq.q);
      applyHighlightBox($('rvDualHl2'), $('rvDualHlTag2'), wq, '订正卷 · ' + wq.q);

      const scrollCompareToQuestion = () => {
        const vp = $('rvViewport');
        const p1 = $('rvDualPage1');
        void vp.offsetHeight;
        const vpRect = vp.getBoundingClientRect();
        const p1Rect = p1.getBoundingClientRect();
        if (!p1Rect.width || !p1Rect.height) return;

        const boxTopInPage = p1Rect.height * (wq.box.top / 100);
        const boxH = p1Rect.height * (wq.box.height / 100);
        const boxTopInContent = vp.scrollTop + (p1Rect.top - vpRect.top) + boxTopInPage;
        const centerLeft = Math.max(0, Math.round((vp.scrollWidth - vp.clientWidth) / 2));

        vp.scrollTo({
          top: Math.max(0, Math.round(boxTopInContent - (vpRect.height - boxH) / 2)),
          left: centerLeft,
          behavior: 'smooth'
        });
      };

      const img1 = $('rvDualImg1');
      if (img1 && !img1.complete) img1.addEventListener('load', () => requestAnimationFrame(scrollCompareToQuestion), { once: true });
      else requestAnimationFrame(scrollCompareToQuestion);
      return;
    }

    if (ui.activeWrongIdx === qIdx && !$('rvHighlightBox').hidden && ui.layoutMode === 'single') {
      ui.activeWrongIdx = -1;
      hideAllHighlights();
      renderCenterAndRight(getActiveQueue());
      return;
    }

    ui.activeWrongIdx = qIdx;
    ui.layoutMode = 'single';
    if (ui.pageIndex !== 0) ui.pageIndex = 0;
    if (ui.fitMode === 'fit') { ui.fitMode = 'fill'; ui.zoom = 1; }
    ui.rotate = 0;
    renderCenterAndRight(getActiveQueue());

    const wq = stu.wrongQuestions[qIdx];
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
    const stu = S.getScopeStudents(state).find((s) => s.id === ui.studentId);
    if (!stu) return;
    const latest = stu.rounds && stu.rounds.length ? stu.rounds[stu.rounds.length - 1] : null;
    const pages = getSheetPages(stu, latest);
    const stepSize = (ui.paperMode !== 'compare' && ui.layoutMode === 'dual') ? 2 : 1;
    const next = ui.pageIndex + delta * stepSize;
    if (next < 0 || next >= pages.length) return;
    ui.pageIndex = next;
    ui.activeWrongIdx = -1;
    hideAllHighlights();
    $('rvViewport').scrollTo({ top: 0, left: 0 });
    renderCenterAndRight(getActiveQueue());
  }

  function stepStudent(delta) {
    const queue = getActiveQueue();
    const idx = queue.findIndex((s) => s.id === ui.studentId);
    const target = queue[idx + delta];
    if (target) selectStudent(target.id);
  }

  function handleGrade(level) {
    const gm = S.GRADE_META[level];
    if (!gm) return;
    const stu = S.getScopeStudents(state).find((s) => s.id === ui.studentId);
    if (!stu || !stu.rounds || !stu.rounds.length) return;

    const prevStats = S.computeClassStats(S.getScopeStudents(state), state.schoolSpotRatio);
    const prevQueue = getActiveQueue();
    const curIdx = prevQueue.findIndex((s) => s.id === stu.id);

    const latest = stu.rounds[stu.rounds.length - 1];
    const cmt = $('rvCommentInput').value.trim();
    stu.status = 'graded';
    stu.gradeLevel = level;
    latest.gradeLevel = level;
    latest.comment = cmt;

    persist();
    const nextStats = S.computeClassStats(S.getScopeStudents(state), state.schoolSpotRatio);
    renderAll();

    if (!prevStats.spotMet && nextStats.spotMet) {
      toast('已评「' + stu.name + '」为 ' + gm.level + ' · 学校抽查目标已达标 ✓');
    } else {
      toast('已评「' + stu.name + '」为 ' + gm.fullLabel + (cmt ? '（含评语）' : ''));
    }

    if ($('rvAutoNext').checked) {
      const nextQueue = getActiveQueue();
      const nextPending = nextQueue.find((s) => s.id !== stu.id && s.status === 'pending');
      if (nextPending) {
        selectStudent(nextPending.id);
      } else {
        const fallbackNext = prevQueue[curIdx + 1];
        if (fallbackNext && nextQueue.some((s) => s.id === fallbackNext.id)) selectStudent(fallbackNext.id);
        else toast(checkMode === 'spot' ? ('本批随机抽查的 ' + nextQueue.length + ' 份已全部评定完毕 ✓') : '全班已交订正均已评定完毕，数据已同步各端');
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
  $('rwRosterToggleBtn').addEventListener('click', () => { ui.rosterCollapsed = !ui.rosterCollapsed; renderAll(); });

  $('rwUnsubBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    ui.unsubPopOpen = !ui.unsubPopOpen;
    renderUnsubPopover();
  });
  $('rwOpenAnomBtn').addEventListener('click', openAnomalyModal);
  document.addEventListener('click', (e) => {
    if (ui.unsubPopOpen && !$('rwUnsubWrap').contains(e.target)) {
      ui.unsubPopOpen = false;
      renderUnsubPopover();
    }
  });

  $('rwSearchInput').addEventListener('input', (e) => { searchKw = e.target.value; renderAll(); });
  $('rwFilterGrid').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-rw-filter]');
    if (!btn) return;
    filterStatus = btn.getAttribute('data-rw-filter');
    const q = getActiveQueue();
    if (q.length && !q.some((s) => s.id === ui.studentId)) selectStudent(q[0].id);
    else renderAll();
  });

  document.querySelectorAll('[data-check-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = btn.getAttribute('data-check-mode');
      if (m === checkMode) return;
      checkMode = m;
      filterStatus = 'all';
      searchKw = '';
      if ($('rwSearchInput')) $('rwSearchInput').value = '';
      const pool = getModeBasePool();
      const firstTarget = pool.find((s) => s.status === 'pending') || pool[0];
      ui.studentId = firstTarget ? firstTarget.id : '';
      ui.pageIndex = 0;
      ui.activeWrongIdx = -1;
      hideAllHighlights();
      $('rvViewport').scrollTo({ top: 0, left: 0 });
      if ($('rwStuList')) $('rwStuList').scrollTop = 0;
      renderAll();
    });
  });

  $('rwStuList').addEventListener('click', (e) => {
    const row = e.target.closest('[data-stu-id]');
    if (row) selectStudent(row.getAttribute('data-stu-id'));
  });

  $('rwPrevBtn').addEventListener('click', () => stepStudent(-1));
  $('rwNextBtn').addEventListener('click', () => stepStudent(1));
  $('rvPrevPageBtn').addEventListener('click', () => stepPage(-1));
  $('rvNextPageBtn').addEventListener('click', () => stepPage(1));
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
      renderCenterAndRight(getActiveQueue());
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
      renderCenterAndRight(getActiveQueue());
    });
  });
  $('rvMarksToggle').addEventListener('click', () => { ui.showMarks = !ui.showMarks; renderCenterAndRight(getActiveQueue()); });
  $('rvFitPageBtn').addEventListener('click', () => { ui.fitMode = 'fit'; ui.zoom = 1; ui.rotate = 0; saveAssignmentZoom(); renderCenterAndRight(getActiveQueue()); });
  $('rvFillWidthBtn').addEventListener('click', () => { ui.fitMode = 'fill'; ui.zoom = 1; ui.rotate = 0; saveAssignmentZoom(); renderCenterAndRight(getActiveQueue()); });
  $('rvZoomIn').addEventListener('click', () => { ui.fitMode = 'fill'; ui.zoom = Math.min(1.8, +(ui.zoom + 0.15).toFixed(2)); saveAssignmentZoom(); renderCenterAndRight(getActiveQueue()); });
  $('rvZoomOut').addEventListener('click', () => { ui.zoom = Math.max(0.7, +(ui.zoom - 0.15).toFixed(2)); saveAssignmentZoom(); renderCenterAndRight(getActiveQueue()); });
  $('rvRotate').addEventListener('click', () => { ui.rotate = (ui.rotate + 90) % 360; renderCenterAndRight(getActiveQueue()); });
  $('rvResetView').addEventListener('click', () => {
    ui.fitMode = 'fit'; ui.zoom = 1; ui.rotate = 0; ui.activeWrongIdx = -1;
    saveAssignmentZoom();
    hideAllHighlights();
    renderCenterAndRight(getActiveQueue());
  });

  (function initPan() {
    const vp = $('rvViewport');
    let pan = false, sx = 0, sy = 0, sl = 0, st = 0;
    vp.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      pan = true; sx = e.clientX; sy = e.clientY; sl = vp.scrollLeft; st = vp.scrollTop; vp.classList.add('dragging');
    });
    window.addEventListener('mousemove', (e) => { if (!pan) return; vp.scrollLeft = sl - (e.clientX - sx); vp.scrollTop = st - (e.clientY - sy); });
    window.addEventListener('mouseup', () => { pan = false; vp.classList.remove('dragging'); });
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
      box.value = parts.join('；');
      renderQuickCommentSection(box.value);
      return;
    }

    const gradeBtn = e.target.closest('[data-grade-level]');
    if (gradeBtn) handleGrade(gradeBtn.getAttribute('data-grade-level'));
  });

  $('rvCommentInput').addEventListener('input', (e) => { renderQuickCommentSection(e.target.value); });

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
    }
    if (document.activeElement.tagName !== 'TEXTAREA' && document.activeElement.tagName !== 'INPUT') {
      if (e.key === 'ArrowLeft') stepStudent(-1);
      if (e.key === 'ArrowRight') stepStudent(1);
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
    if (ui.paperMode === 'compare') return 'compare';
    if (ui.layoutMode === 'dual') return 'dual';
    if (!ui.rosterCollapsed) return 'roster';
    return 'default';
  }

  function syncProtoState() {
    document.documentElement.dataset.protoState = getProtoState();
  }

  function enterProtoState(stateId) {
    const valid = new Set(['default', 'dual', 'compare', 'roster', 'unsubmitted', 'anomaly', 'comment-mgr']);
    if (!valid.has(stateId)) throw new Error('未知页面状态: ' + stateId);
    closeAnomalyModal();
    ui.unsubPopOpen = false;
    ui.managingComments = false;
    ui.activeWrongIdx = -1;
    if (stateId === 'default') {
      ui.paperMode = 'corrected';
      ui.layoutMode = 'single';
      ui.rosterCollapsed = true;
      checkMode = 'spot';
      renderAll();
    } else if (stateId === 'dual') {
      ui.paperMode = 'corrected';
      ui.layoutMode = 'dual';
      ui.rosterCollapsed = true;
      renderAll();
    } else if (stateId === 'compare') {
      ui.paperMode = 'compare';
      ui.rosterCollapsed = true;
      renderAll();
    } else if (stateId === 'roster') {
      ui.paperMode = 'corrected';
      ui.layoutMode = 'single';
      checkMode = 'all';
      ui.rosterCollapsed = false;
      renderAll();
    } else if (stateId === 'unsubmitted') {
      ui.paperMode = 'corrected';
      ui.rosterCollapsed = true;
      ui.unsubPopOpen = true;
      renderAll();
    } else if (stateId === 'anomaly') {
      ui.paperMode = 'corrected';
      renderAll();
      openAnomalyModal();
    } else if (stateId === 'comment-mgr') {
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
