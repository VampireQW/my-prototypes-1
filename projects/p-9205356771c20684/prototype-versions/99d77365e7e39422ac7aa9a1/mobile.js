/* =========================================================
   移动端 App 交互逻辑（教师端 & 学生端） — 最终版
   - 教师 App：列表 → 详情（订正情况 A/B/C/D 概览） → 横屏一键 A/B/C/D 抽查评阅（带批阅痕迹 + 翻页 + 8条快捷评语）
   - 教师 App 查看原卷：纯查看原卷/订正卷 + 批阅痕迹，不混入评阅动作
   - 学生 App：列表（明确主语 订正A/B/C/D/已订正）→ 报告（等级+评语卡）→ 查看原卷 / 横屏木纹电子作业本（均支持批阅痕迹）
   ========================================================= */
(function () {
  const S = window.V2Store;
  const $ = (id) => document.getElementById(id);

  let state = S.loadState();
  const qs = new URLSearchParams(window.location.search);
  const isEmbed = qs.get('embed') === '1';
  if (isEmbed) document.body.classList.add('is-embed');

  let role = qs.get('role') === 'student' ? 'student' : 'teacher';
  let activeView = role === 'student' ? 's4' : 't1'; // t1 | t3 | t2 | tpaper | s4 | s6 | spaper | s5

  // 教师端状态
  let t1OnlyCorr = false;
  let t3Tab = 'dist'; // dist | rate | corr
  let t2Dim = 'hw'; // hw（按作业） | student（按学生）
  let t2CheckMode = 'spot'; // 仅在 state.enableRandomSpot === true 时生效：spot | all
  let t2StuId = '';
  let t2StuModeKey = '';
  let t2StuModeHwId = '';
  let t2StuRange = '30d'; // 7d | 30d | term
  let t2StuFilter = 'all'; // all | pending | cd
  let t2BackTarget = 't3';
  let t2PageIdx = 0; // 0 | 1
  let t2PaperMode = 'corrected'; // corrected（默认） | initial
  let t2ShowMarks = true;
  let t2ActiveWrongIdx = -1;
  let t2DraftComment = '';
  let protoPreviewBackup = null;

  let tpStuId = '';
  let tpVersion = 'initial';
  let tpShowMarks = true;
  let tpLandscape = false;
  let tpBackTarget = 't3';

  // 学生端状态
  let demoStudentId = 's6';
  let s4Filter = 'all'; // all | attention | submitted | good
  let s4FilterOpen = false;
  let sHwIndex = 0;
  let s6OnlyWrong = false;
  let spVersion = 'initial';
  let spPageIdx = 0;
  let spShowMarks = true;
  let spLandscape = false;
  let spZoomed = false;
  let s5Version = 'initial';
  let s5ShowMark = true;
  let s5Zoomed = false;
  let s5DirFilter = 'all'; // all | corr | attention
  let s6ExplainToggles = {};

  let toastTimer = null;
  function toast(msg) {
    const el = $('mobToast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
  }

  function persist() {
    S.saveState(state);
  }

  function reloadFromStorage() {
    const prevScope = state.activeAssignmentScope;
    const prevCls = state.teacherClass;
    state = S.loadState();
    state.activeAssignmentScope = prevScope;
    state.teacherClass = prevCls;
    renderAll();
  }
  window.addEventListener('storage', (e) => { if (e.key === S.STORE_KEY) reloadFromStorage(); });
  window.addEventListener('message', (e) => {
    if (e.data && e.data.type === 'duxue-corr-v2-sync') {
      if (e.data.state && e.data.state.classes) {
        const prevScope = state.activeAssignmentScope;
        const prevCls = state.teacherClass;
        state = e.data.state;
        state.activeAssignmentScope = prevScope;
        state.teacherClass = prevCls;
        renderAll();
      } else {
        reloadFromStorage();
      }
    }
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) reloadFromStorage(); });

  function shortQ(q) {
    return String(q || '').replace(/^第/, '').replace(/题/, '');
  }

  function statusCssKey(s) {
    if (!s) return 'pending';
    if (s.status === 'graded' && s.gradeLevel) return 'grade-' + s.gradeLevel.toLowerCase();
    return s.status;
  }

  function statusShortText(s) {
    if (!s) return '';
    if (s.status === 'graded' && s.gradeLevel) return '订正 ' + s.gradeLevel;
    if (s.status === 'pending') return '未评';
    if (s.status === 'unsubmitted') return '未交';
    if (s.status === 'exempt') return '满分';
    return s.status;
  }

  function buildMarksSvg(scoreVal, wrongQs, pageNo) {
    if (pageNo === 2) {
      return (
        '<g fill="none" stroke="#ef4444" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.68">' +
          '<path d="M565 180 L576 192 L598 164"/>' +
          '<path d="M565 480 L576 492 L598 464"/>' +
          '<path d="M565 770 L576 782 L598 754"/>' +
        '</g>'
      );
    }
    const sc = typeof scoreVal === 'number' ? scoreVal : (parseInt(scoreVal, 10) || 80);
    const wList = (wrongQs || []).map((w) => typeof w === 'string' ? w : (w.q || ''));
    const hasWrong = (k) => wList.some((q) => q.includes(k));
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
        '<text x="546" y="64" fill="#ef4444" font-size="40" font-weight="800" font-family="Georgia,serif">' + sc + '</text>' +
        '<path d="M538 74 L612 72 M542 82 L606 80" stroke="#ef4444" stroke-width="3" stroke-linecap="round"/>' +
      '</g>' +
      marks.map((m) => hasWrong(m.key)
        ? '<g stroke="#ef4444" stroke-width="5.5" stroke-linecap="round" opacity="0.82"><line x1="' + (m.x - 13) + '" y1="' + (m.y - 13) + '" x2="' + (m.x + 13) + '" y2="' + (m.y + 13) + '"/><line x1="' + (m.x + 13) + '" y1="' + (m.y - 13) + '" x2="' + (m.x - 13) + '" y2="' + (m.y + 13) + '"/></g>'
        : '<path d="M' + (m.x - 14) + ' ' + (m.y + 2) + ' L' + (m.x - 4) + ' ' + (m.y + 13) + ' L' + (m.x + 16) + ' ' + (m.y - 12) + '" fill="none" stroke="#ef4444" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.72"/>'
      ).join('')
    );
  }

  function sortTeacherPri(s) {
    if (s.status === 'pending') return 0;
    if (s.status === 'graded') return ({ D: 1, C: 2, B: 3, A: 4 }[s.gradeLevel] ?? 5);
    if (s.status === 'unsubmitted') return 6;
    if (s.status === 'exempt') return 7;
    return 8;
  }

  function getOrderedTeacherStudents() {
    return S.getScopeStudents(state)
      .filter((s) => s.status !== 'missing')
      .sort((a, b) => sortTeacherPri(a) - sortTeacherPri(b));
  }

  // 与 Web 端评阅页一致：按学生提交具体时间先后正序排列（最早提交排在最前，评级不乱跳）
  function submitTimeOrder(stu) {
    const latest = stu.rounds && stu.rounds[stu.rounds.length - 1];
    const t = latest ? S.normalizeTime(latest.time || '') : '';
    const full = t.match(/(\d{4})-(\d{2})-(\d{2})\s+(\d{1,2}):(\d{2})/);
    if (full) {
      return new Date(Number(full[1]), Number(full[2]) - 1, Number(full[3]), Number(full[4]), Number(full[5])).getTime();
    }
    return 0;
  }

  function getT2Students() {
    const allStudents = S.getScopeStudents(state);
    const allSub = allStudents.filter(S.isSubmittedCorr);
    if (Boolean(state.enableRandomSpot) && t2CheckMode === 'spot') {
      const spotIds = S.getSpotCheckIds(allStudents, state.schoolSpotRatio);
      const idMap = new Map(allSub.map((s) => [s.id, s]));
      const ordered = spotIds.map((id) => idMap.get(id)).filter(Boolean);
      return ordered.filter((s) => s.status === 'pending').concat(ordered.filter((s) => s.status !== 'pending'));
    }
    const byTime = allSub.slice().sort((a, b) => {
      const diff = submitTimeOrder(a) - submitTimeOrder(b);
      if (diff !== 0) return diff;
      return String(a.code || a.id).localeCompare(String(b.code || b.id));
    });
    return byTime.filter((s) => s.status === 'pending').concat(byTime.filter((s) => s.status !== 'pending'));
  }

  function getT2StudentCatalog() {
    const cls = state.teacherClass || '高二(6)班';
    const cat = S.getStudentReviewCatalog(state, cls, t2StuRange);
    const filtered = cat.students.filter((st) => {
      if (t2StuFilter === 'pending' && st.pendingCount === 0) return false;
      if (t2StuFilter === 'cd' && !st.hasCD) return false;
      return true;
    });
    return { cat, filtered };
  }

  function getT2CurrentSubject() {
    if (t2Dim === 'hw') {
      const list = getT2Students();
      const stu = list.find((s) => s.id === t2StuId) || list[0] || null;
      return stu ? { dim: 'hw', stu, stuRef: stu } : null;
    }
    const { cat, filtered } = getT2StudentCatalog();
    const stuEntry = filtered.find((s) => s.key === t2StuModeKey) || cat.students.find((s) => s.key === t2StuModeKey) || filtered[0] || cat.students[0];
    if (!stuEntry) return null;
    const hw = stuEntry.submittedHws.find((h) => h.hwId === t2StuModeHwId) || stuEntry.submittedHws[0];
    if (!hw) return null;
    return { dim: 'student', stu: hw.stuRef, stuRef: hw.stuRef, hwMeta: hw, stuEntry };
  }

  function getDemoStudent() {
    const cls6 = state.classes['高二(6)班'] || [];
    return cls6.find((s) => s.id === demoStudentId) || cls6[0];
  }

  function getStudentHwItems(stu) {
    const scorePct = typeof stu.score === 'number' ? stu.score + '%' : '未交';
    const hasRounds = stu.rounds && stu.rounds.length > 0;
    const latest = hasRounds ? stu.rounds[stu.rounds.length - 1] : null;
    return [
      {
        id: 'hw4',
        title: '第一章 作业4 化学反应的热效应',
        time: '2026-12-07 18:40',
        full: 100,
        scoreVal: typeof stu.score === 'number' ? stu.score : 80,
        scorePct,
        avgPct: '76.4%',
        status: stu.status,
        gradeLevel: stu.gradeLevel || null,
        rounds: stu.rounds || [],
        initialImg: stu.initialImg || 'assets/sheet-full-page-1-initial.jpg',
        corrImg: latest ? latest.img : '',
        latest,
        partialFallback: false,
        wrongQuestions: stu.wrongQuestions || [],
        live: true
      },
      {
        id: 'hw3',
        title: '第五章 作业3 不同价态含硫物质的转化',
        time: '2026-11-26 08:25',
        full: 100,
        scoreVal: 84,
        scorePct: '84%',
        avgPct: '79.2%',
        status: 'graded',
        gradeLevel: 'A',
        rounds: [
          { round: 1, time: '2026-11-27 09:10', img: 'assets/sheet-full-page-1.jpg', gradeLevel: 'A', comment: '订正认真，过程完整；红笔留痕清晰' }
        ],
        initialImg: 'assets/sheet-full-page-1-initial.jpg',
        corrImg: 'assets/sheet-full-page-1.jpg',
        latest: { round: 1, time: '2026-11-27 09:10', img: 'assets/sheet-full-page-1.jpg', gradeLevel: 'A', comment: '订正认真，过程完整；红笔留痕清晰' },
        partialFallback: true,
        wrongQuestions: [{ q: '第11题', reason: '离子方程式配平有误' }],
        live: false
      },
      {
        id: 'hw2',
        title: '第五章 作业2 硫酸 硫酸根离子的检验',
        time: '2026-11-20 10:23',
        full: 93,
        scoreVal: 64,
        scorePct: '68.8%',
        avgPct: '74.8%',
        status: 'pending',
        gradeLevel: null,
        rounds: [
          { round: 1, time: '2026-11-21 08:20', img: 'assets/sheet-full-page-1.jpg', gradeLevel: null, comment: '' }
        ],
        initialImg: 'assets/sheet-full-page-1-initial.jpg',
        corrImg: 'assets/sheet-full-page-1.jpg',
        latest: { round: 1, time: '2026-11-21 08:20', img: 'assets/sheet-full-page-1.jpg', gradeLevel: null, comment: '' },
        partialFallback: false,
        wrongQuestions: [{ q: '第8题', reason: '除杂试剂顺序错误' }, { q: '第12题', reason: '实验现象遗漏' }],
        live: false
      },
      {
        id: 'hw_grade_b',
        title: '第五章 笔记2 浓硫酸的特性',
        time: '2026-11-18 16:40',
        full: 100,
        scoreVal: 78,
        scorePct: '78%',
        avgPct: '81.0%',
        status: 'graded',
        gradeLevel: 'B',
        rounds: [
          { round: 1, time: '2026-11-19 08:05', img: 'assets/sheet-full-page-1.jpg', gradeLevel: 'B', comment: '思路已纠正，继续保持' }
        ],
        initialImg: 'assets/sheet-full-page-1-initial.jpg',
        corrImg: 'assets/sheet-full-page-1.jpg',
        latest: { round: 1, time: '2026-11-19 08:05', img: 'assets/sheet-full-page-1.jpg', gradeLevel: 'B', comment: '思路已纠正，继续保持' },
        partialFallback: false,
        wrongQuestions: [{ q: '第6题', reason: '脱水性与吸水性混淆' }],
        live: false
      },
      {
        id: 'hw1',
        title: '第五章 作业1 硫和二氧化硫',
        time: '2026-11-12 08:47',
        full: 100,
        scoreVal: 54,
        scorePct: '54%',
        avgPct: '76.1%',
        status: 'unsubmitted',
        gradeLevel: null,
        rounds: [],
        initialImg: 'assets/sheet-full-page-1-initial.jpg',
        corrImg: '',
        latest: null,
        partialFallback: false,
        wrongQuestions: [{ q: '第2题', reason: '氧化还原判断错误' }, { q: '第7题', reason: '方程式未配平' }],
        live: false
      },
      {
        id: 'hw_full',
        title: '第五章 笔记1 自然界中的硫',
        time: '2026-11-08 16:44',
        full: 100,
        scoreVal: 100,
        scorePct: '100%',
        avgPct: '88.5%',
        status: 'exempt',
        gradeLevel: null,
        rounds: [],
        initialImg: 'assets/sheet-full-page-1-initial.jpg',
        corrImg: '',
        latest: null,
        partialFallback: false,
        wrongQuestions: [],
        live: false
      }
    ];
  }

  function stuHwBadge(it) {
    if (it.status === 'graded' && it.gradeLevel && S.GRADE_META[it.gradeLevel]) {
      const gm = S.GRADE_META[it.gradeLevel];
      return {
        cls: 'grade-' + gm.level.toLowerCase(),
        short: '订正 ' + gm.level,
        full: '订正等级：' + gm.fullLabel
      };
    }
    if (it.status === 'pending') {
      return { cls: 'pending', short: '已订正', full: '已订正' };
    }
    return null;
  }

  function setRoleAndView(newRole, newView) {
    role = newRole;
    activeView = newView;
    $('t2CommentMask').hidden = true;
    $('t2StuPickerMask').hidden = true;
    $('tpStuSheetMask').hidden = true;
    $('s5DrawerMask').hidden = true;
    $('s5EvalPop').hidden = true;
    $('mobAnomMask').hidden = true;
    spZoomed = false;
    s5Zoomed = false;
    renderAll();
  }

  function renderChrome() {
    document.querySelectorAll('.mob-role-btn').forEach((btn) => {
      const on = btn.getAttribute('data-mob-role') === role;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', String(on));
    });
    $('mobStuPickerWrap').hidden = role !== 'student';
    $('mobStuSelect').value = demoStudentId;
    const rsBtn = $('mobRandomSpotToggle');
    if (rsBtn) {
      const rsOn = Boolean(state.enableRandomSpot);
      rsBtn.classList.toggle('on', rsOn);
      rsBtn.textContent = rsOn ? '随机抽查：开' : '随机抽查：关';
    }

    const navItems = role === 'teacher'
      ? [
          { id: 't1', label: '批阅列表', ori: '竖屏' },
          { id: 't3', label: '学情详情', ori: '竖屏' },
          { id: 't2', label: '订正评阅', ori: '横屏' },
          { id: 'tpaper', label: '查看原卷', ori: tpLandscape ? '横屏' : '可旋转' }
        ]
      : [
          { id: 's4', label: '作业列表', ori: '竖屏' },
          { id: 's6', label: '作业报告', ori: '竖屏' },
          { id: 'spaper', label: '查看原卷', ori: spLandscape ? '横屏' : '可旋转' },
          { id: 's5', label: '电子作业本', ori: '横屏' }
        ];
    $('mobQuickNav').innerHTML = navItems.map((n) =>
      '<button type="button" class="mob-qbtn ' + (activeView === n.id ? 'active' : '') + '" data-quick-view="' + n.id + '">' +
        '<span>' + n.label + '</span><span class="ori-tag">' + n.ori + '</span>' +
      '</button>'
    ).join('');

    const isLandscape = activeView === 't2'
      || activeView === 's5'
      || (activeView === 'tpaper' && tpLandscape)
      || (activeView === 'spaper' && spLandscape);
    $('phoneFrame').classList.toggle('landscape', isLandscape);
    $('iosStatusBar').hidden = isLandscape;
    $('iosStatusBar').className = 'ios-status ' + ((activeView === 't1' || activeView === 's4') ? 'blue' : 'white');

    const map = { t1: 'viewT1', t3: 'viewT3', t2: 'viewT2', tpaper: 'viewTPaper', s4: 'viewS4', s6: 'viewS6', spaper: 'viewSPaper', s5: 'viewS5' };
    Object.keys(map).forEach((k) => $(map[k]).classList.toggle('active', activeView === k));
  }

  /* ==================== 教师 App · 作业列表 ==================== */
  function renderT1() {
    const cls6Stats = S.computeClassStats(state.classes['高二(6)班'], state.schoolSpotRatio);
    const cls6Anom = (state.anomaliesByScope['course:高二(6)班'] || []).length;
    const cls7Stats = S.computeClassStats(state.classes['高二(7)班'], state.schoolSpotRatio);
    const cls7Anom = (state.anomaliesByScope['course:高二(7)班'] || []).length;
    const u0 = state.unlinkedAssignments[0];
    const u0Stats = S.computeClassStats(S.getUnlinkedStudents(u0, '高二(6)班'), state.schoolSpotRatio);
    const u0Anom = S.getUnlinkedAnomalies(state, u0, '高二(6)班').length;

    const cards = [
      {
        scope: 'course', cls: '高二(6)班',
        title: '高二(6)班 第一章 作业4 化学反应的热效应',
        submitted: cls6Stats.submittedFirst, missing: cls6Stats.missingFirst, rate: '100%', time: '2026-12-07 18:40',
        corrSub: cls6Stats.submittedCorr, corrNeed: cls6Stats.need, anom: cls6Anom
      },
      {
        scope: 'course', cls: '高二(7)班',
        title: '高二(7)班 第一章 作业4 化学反应的热效应',
        submitted: cls7Stats.submittedFirst, missing: cls7Stats.missingFirst, rate: '100%', time: '2026-12-07 18:35',
        corrSub: cls7Stats.submittedCorr, corrNeed: cls7Stats.need, anom: cls7Anom
      },
      {
        scope: 'unlinked:' + u0.id, cls: u0.classesText,
        title: '高二(6)班 ' + u0.title,
        submitted: u0Stats.submittedFirst, missing: u0Stats.missingFirst, rate: '100%', time: S.normalizeTime(u0.time || '2026-12-08 10:05'),
        corrSub: u0Stats.submittedCorr, corrNeed: u0Stats.need, anom: u0Anom
      },
      {
        scope: 'demo-none', cls: '高二(6)班',
        title: '高二(6)班 课前小测 · 盖斯定律默写练习',
        submitted: 34, missing: 1, rate: '100%', time: '2026-11-28 09:18',
        corrSub: 0, corrNeed: 0, anom: 0
      }
    ].filter((c) => !t1OnlyCorr || c.corrNeed > 0);

    $('t1FilterOnlyCorr').textContent = t1OnlyCorr ? '有订正 ✓' : '筛选';
    $('t1CardList').innerHTML = cards.map((c) => {
      const corrHtml = c.corrNeed > 0
        ? '<span class="t1-corr-stat">订正：' + c.corrSub + '/' + c.corrNeed + '</span>'
        : '';
      return (
        '<div class="t1-card" data-t1-detail="' + c.scope + '|' + c.cls + '">' +
          '<div class="t1-card-title">' + S.escHtml(c.title) + '</div>' +
          '<div class="t1-card-stats">' +
            '<span>已交：<b>' + c.submitted + '</b></span>' +
            '<span>未交：<b>' + c.missing + '</b></span>' +
            '<span>已批阅：<b>' + c.rate + '</b></span>' +
            corrHtml +
          '</div>' +
          '<div class="t1-card-foot">' +
            '<span class="t1-time">' + c.time + '</span>' +
            '<div class="t1-btns">' +
              '<button type="button" class="t1-pill-btn" data-t1-regrade="1">回评</button>' +
            '</div>' +
          '</div>' +
        '</div>'
      );
    }).join('');
  }

  /* ==================== 教师 App · 作业学情详情 ==================== */
  function renderT3() {
    const activeU = S.getActiveUnlinked(state);
    const students = S.getScopeStudents(state);
    const stats = S.computeClassStats(students, state.schoolSpotRatio);
    const scored = students.filter((s) => typeof s.score === 'number');
    const avg = scored.length ? (scored.reduce((a, b) => a + b.score, 0) / scored.length).toFixed(2) : '0.00';

    const anomList = S.getScopeAnomalies(state);
    const clsList = S.getScopeClassList(state);
    const activeCls = S.getActiveClassForScope(state);
    if (state.teacherClass !== activeCls) state.teacherClass = activeCls;
    $('t3Title').textContent = activeU ? activeU.title : '第一章 作业4 化学反应的热效应';
    $('t3ClassSelect').innerHTML = clsList.map((c) => '<option value="' + S.escHtml(c) + '">' + S.escHtml(c) + '</option>').join('');
    $('t3ClassSelect').value = activeCls;
    $('t3ClassSelect').hidden = clsList.length <= 1;
    $('t3SubmitSummary').textContent = '共' + students.length + '人，已交' + scored.length + '份';
    $('t3AvgScore').textContent = avg;
    $('t3SumCorr').textContent = '订正 ' + stats.submittedCorr + '/' + stats.need;
    $('t3AnomBtn').hidden = anomList.length === 0;
    $('t3CorrTabBtn').textContent = '订正情况';

    document.querySelectorAll('[data-t3-tab]').forEach((b) => b.classList.toggle('active', b.getAttribute('data-t3-tab') === t3Tab));
    $('t3AnalysisBody').hidden = t3Tab === 'corr';
    $('t3CorrBody').hidden = t3Tab !== 'corr';

    if (t3Tab !== 'corr') {
      $('t3ChartBox').innerHTML = t3Tab === 'dist'
        ? '<svg viewBox="0 0 340 132" width="100%" aria-hidden="true">' +
            '<line x1="26" y1="102" x2="328" y2="102" stroke="#e2e8f0"/>' +
            '<line x1="26" y1="62" x2="328" y2="62" stroke="#f1f5f9" stroke-dasharray="3 3"/>' +
            '<line x1="26" y1="22" x2="328" y2="22" stroke="#f1f5f9" stroke-dasharray="3 3"/>' +
            '<rect x="42" y="70" width="22" height="32" rx="2" fill="#5b9cf8"/><text x="53" y="118" text-anchor="middle" font-size="9.5" fill="#64748b">90-100</text>' +
            '<rect x="96" y="42" width="22" height="60" rx="2" fill="#5b9cf8"/><text x="107" y="118" text-anchor="middle" font-size="9.5" fill="#64748b">80-89</text>' +
            '<rect x="150" y="30" width="22" height="72" rx="2" fill="#5b9cf8"/><text x="161" y="118" text-anchor="middle" font-size="9.5" fill="#64748b">70-79</text>' +
            '<rect x="204" y="52" width="22" height="50" rx="2" fill="#5b9cf8"/><text x="215" y="118" text-anchor="middle" font-size="9.5" fill="#64748b">60-69</text>' +
            '<rect x="258" y="82" width="22" height="20" rx="2" fill="#5b9cf8"/><text x="269" y="118" text-anchor="middle" font-size="9.5" fill="#64748b">&lt;60</text>' +
          '</svg>'
        : '<svg viewBox="0 0 340 132" width="100%" aria-hidden="true">' +
            '<line x1="26" y1="102" x2="328" y2="102" stroke="#e2e8f0"/>' +
            '<rect x="42" y="28" width="24" height="74" rx="2" fill="#6a4df4"/><text x="54" y="22" text-anchor="middle" font-size="9.5" fill="#475569">82%</text><text x="54" y="118" text-anchor="middle" font-size="9.5" fill="#64748b">第8题</text>' +
            '<rect x="96" y="42" width="24" height="60" rx="2" fill="#6a4df4"/><text x="108" y="36" text-anchor="middle" font-size="9.5" fill="#475569">69%</text><text x="108" y="118" text-anchor="middle" font-size="9.5" fill="#64748b">第9题</text>' +
            '<rect x="150" y="50" width="24" height="52" rx="2" fill="#6a4df4"/><text x="162" y="44" text-anchor="middle" font-size="9.5" fill="#475569">58%</text><text x="162" y="118" text-anchor="middle" font-size="9.5" fill="#64748b">第11题</text>' +
            '<rect x="204" y="60" width="24" height="42" rx="2" fill="#ef4444"/><text x="216" y="54" text-anchor="middle" font-size="9.5" fill="#dc2626">46%</text><text x="216" y="118" text-anchor="middle" font-size="9.5" fill="#64748b">第13(1)</text>' +
            '<rect x="258" y="66" width="24" height="36" rx="2" fill="#ef4444"/><text x="270" y="60" text-anchor="middle" font-size="9.5" fill="#dc2626">41%</text><text x="270" y="118" text-anchor="middle" font-size="9.5" fill="#64748b">第14(2)</text>' +
          '</svg>';
    } else {
      $('t3CorrKpi').innerHTML =
        '<div class="t3-corr-card">' +
          '<div class="t3-cc-grades">' +
            '<div class="t3-cc-cell"><div class="t3-kpi-num green">' + stats.gradeA + '</div><div class="t3-kpi-lbl">A级</div></div>' +
            '<div class="t3-cc-cell"><div class="t3-kpi-num blue">' + stats.gradeB + '</div><div class="t3-kpi-lbl">B级</div></div>' +
            '<div class="t3-cc-cell"><div class="t3-kpi-num amber">' + stats.gradeC + '</div><div class="t3-kpi-lbl">C级</div></div>' +
            '<div class="t3-cc-cell"><div class="t3-kpi-num red">' + stats.gradeD + '</div><div class="t3-kpi-lbl">D级</div></div>' +
            '<div class="t3-cc-cell"><div class="t3-kpi-num amber">' + stats.pending + '</div><div class="t3-kpi-lbl">未评</div></div>' +
            '<div class="t3-cc-cell"><div class="t3-kpi-num">' + stats.unsubmitted + '</div><div class="t3-kpi-lbl">未交</div></div>' +
          '</div>' +
        '</div>';

      const exemptStus = students.filter((s) => s.status === 'exempt');
      const groups = [
        { title: '未交订正', items: students.filter((s) => s.status === 'unsubmitted'), cls: 'muted', dot: false },
        { title: 'A · 全部订正', items: students.filter((s) => s.status === 'graded' && s.gradeLevel === 'A'), cls: '', dot: true },
        { title: 'B · 大部分订正', items: students.filter((s) => s.status === 'graded' && s.gradeLevel === 'B'), cls: '', dot: true },
        { title: 'C · 小部分订正', items: students.filter((s) => s.status === 'graded' && s.gradeLevel === 'C'), cls: '', dot: true },
        { title: 'D · 未订正', items: students.filter((s) => s.status === 'graded' && s.gradeLevel === 'D'), cls: 'grade-d', dot: true },
        { title: '未评', items: students.filter((s) => s.status === 'pending'), cls: '', dot: true }
      ].filter((g) => g.items.length > 0);

      const exemptHtml = exemptStus.length
        ? '<div class="t3-exempt-wrap">' +
            '<div class="t3-rgroup-hd t3-exempt-hd">' +
              '<span class="t3-exempt-title"><i class="t3-exempt-badge">满分</i>无需订正（' + exemptStus.length + '）</span>' +
              '<span>不计入应订正</span>' +
            '</div>' +
            '<div class="t3-rchips">' +
              exemptStus.map((s) =>
                '<button type="button" class="t3-rchip exempt" data-t3-open-paper="' + s.id + '">' +
                  '<span>' + S.escHtml(s.name) + '</span>' +
                '</button>'
              ).join('') +
            '</div>' +
          '</div>'
        : '';

      $('t3CorrRoster').innerHTML = groups.map((g) =>
        '<div>' +
          '<div class="t3-rgroup-hd"><b>' + g.title + '（' + g.items.length + '）</b></div>' +
          '<div class="t3-rchips">' +
            g.items.map((s) =>
              '<button type="button" class="t3-rchip ' + g.cls + '" data-t3-open-paper="' + s.id + '">' +
                '<span>' + S.escHtml(s.name) + '</span>' +
              '</button>'
            ).join('') +
          '</div>' +
        '</div>'
      ).join('') + exemptHtml;
    }
  }

  /* ==================== 教师 App · 横屏一键 A/B/C/D 订正评阅（支持按作业 / 按学生） ==================== */
  function renderT2StuPickerSheet() {
    const { filtered } = getT2StudentCatalog();
    document.querySelectorAll('[data-t2-range]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-t2-range') === t2StuRange);
    });
    document.querySelectorAll('[data-t2-sfilter]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-t2-sfilter') === t2StuFilter);
    });
    $('t2StuPickerList').innerHTML = filtered.length
      ? filtered.map((st) =>
          '<button type="button" class="t2-sp-item ' + (st.key === t2StuModeKey ? 'active' : '') + '" data-t2-pick-stu="' + S.escHtml(st.key) + '">' +
            '<span><b>' + S.escHtml(st.name) + '</b> <span style="font-size:10.5px;color:#94a3b8;">' + S.escHtml(st.code) + '</span></span>' +
            '<span class="t2-sp-item-meta">' +
              (st.hasCD ? '<span style="color:#dc2626;font-weight:700;">含C·D</span>' : '') +
              '<span class="tp-status-badge ' + (st.pendingCount > 0 ? 'pending' : 'grade-a') + '">' + (st.pendingCount > 0 ? ('未评 ' + st.pendingCount + '/' + st.totalCount) : '已评完') + '</span>' +
            '</span>' +
          '</button>'
        ).join('')
      : '<div style="padding:14px;text-align:center;color:#94a3b8;font-size:12px;">当前筛选下无学生</div>';
  }

  function renderT2() {
    const isStuDim = t2Dim === 'student';
    const randomOn = Boolean(state.enableRandomSpot);
    $('t2DimHwBtn').classList.toggle('active', !isStuDim);
    $('t2DimStuBtn').classList.toggle('active', isStuDim);
    $('t2SpotToggle').hidden = !(!isStuDim && randomOn);
    $('t2StuPickBtn').hidden = !isStuDim;

    const gp = $('t2GoalPill');
    const hwSpotPill = $('t2HwSpotPill');
    let stu = null;
    let currentHwMeta = null;

    if (!isStuDim) {
      const allStudents = S.getScopeStudents(state);
      const stats = S.computeClassStats(allStudents, state.schoolSpotRatio);
      const list = getT2Students();
      const ratioPct = Math.round((state.schoolSpotRatio || 1) * 100);
      const remain = Math.max(0, stats.spotTotal - stats.spotDone);

      if (randomOn) {
        const spotCnt = S.getSpotCheckIds(allStudents, state.schoolSpotRatio).length;
        $('t2SpotToggleLbl').textContent = t2CheckMode === 'spot' ? ('随机(' + spotCnt + ')') : ('逐份(' + stats.submittedCorr + ')');
        $('t2ListSub').textContent = t2CheckMode === 'spot'
          ? ('随机 ' + spotCnt + '/' + stats.submittedCorr)
          : ('逐份 ' + stats.submittedCorr + ' 份');
      } else {
        $('t2ListSub').textContent = '已交 ' + list.length + ' 份';
      }
      hwSpotPill.hidden = true;
      gp.classList.toggle('met', stats.spotMet);
      gp.textContent = stats.spotTotal === 0
        ? ('目标 ' + ratioPct + '% · 暂无')
        : (stats.spotMet
            ? ('目标 ' + ratioPct + '% · ' + stats.spotDone + '/' + stats.spotTotal + ' 已达标✓')
            : ('目标 ' + ratioPct + '% · ' + stats.spotDone + '/' + stats.spotTotal + ' 还差' + remain));

      if (!t2StuId || !list.some((s) => s.id === t2StuId)) {
        t2StuId = list[0] ? list[0].id : '';
        t2PageIdx = 0;
        t2ActiveWrongIdx = -1;
        const firstStu = list[0];
        const latest0 = firstStu && firstStu.rounds && firstStu.rounds[firstStu.rounds.length - 1];
        t2DraftComment = (latest0 && latest0.comment) || '';
      }

      const t2GradeShort = (s) => (s.status === 'graded' && s.gradeLevel ? s.gradeLevel : statusShortText(s));
      $('t2StuList').innerHTML = list.length ? list.map((s) =>
        '<div class="t2-stu-tile ' + (s.id === t2StuId ? 'active' : '') + '" data-t2-stu="' + s.id + '">' +
          '<div class="t2-stu-tile-top">' + S.escHtml(s.name) + '</div>' +
          '<div class="t2-stu-tile-bot ' + statusCssKey(s) + '">' + S.escHtml(t2GradeShort(s)) + '</div>' +
        '</div>'
      ).join('') : '<div style="padding:12px 4px;font-size:11px;color:#94a3b8;text-align:center;">无已交订正</div>';

      stu = list.find((s) => s.id === t2StuId) || null;
    } else {
      const { cat, filtered } = getT2StudentCatalog();
      if (!t2StuModeKey || !filtered.some((s) => s.key === t2StuModeKey)) {
        const first = filtered[0] || cat.students[0];
        t2StuModeKey = first ? first.key : '';
        t2StuModeHwId = '';
      }
      const stuEntry = filtered.find((s) => s.key === t2StuModeKey) || cat.students.find((s) => s.key === t2StuModeKey) || null;
      if (stuEntry && (!t2StuModeHwId || !stuEntry.submittedHws.some((h) => h.hwId === t2StuModeHwId))) {
        t2StuModeHwId = stuEntry.submittedHws[0] ? stuEntry.submittedHws[0].hwId : '';
        t2PageIdx = 0;
        t2ActiveWrongIdx = -1;
        const h0 = stuEntry.submittedHws[0];
        t2DraftComment = (h0 && h0.comment) || '';
      }

      $('t2StuPickName').textContent = stuEntry ? stuEntry.name : '选学生';
      $('t2ListSub').textContent = stuEntry ? ('共 ' + stuEntry.totalCount + ' 份订正') : '暂无作业';

      if (stuEntry) {
        const doneAll = stuEntry.pendingCount === 0;
        gp.classList.toggle('met', doneAll);
        gp.textContent = stuEntry.name + ' · 已评 ' + stuEntry.gradedCount + '/' + stuEntry.totalCount;

        currentHwMeta = stuEntry.submittedHws.find((h) => h.hwId === t2StuModeHwId) || stuEntry.submittedHws[0] || null;
        if (currentHwMeta) {
          hwSpotPill.hidden = false;
          if (!currentHwMeta.inSchoolScope) {
            hwSpotPill.className = 't2-hw-spot-pill exempt';
            hwSpotPill.textContent = '非考核';
          } else if (currentHwMeta.classSpotMet) {
            hwSpotPill.className = 't2-hw-spot-pill met';
            hwSpotPill.textContent = '本作业已达标✓';
          } else {
            hwSpotPill.className = 't2-hw-spot-pill';
            hwSpotPill.textContent = '本作业 ' + currentHwMeta.classSpotDone + '/' + currentHwMeta.classSpotTotal;
          }
          stu = currentHwMeta.stuRef;
        } else {
          hwSpotPill.hidden = true;
        }

        const shortHw = (t) => String(t || '').replace(/^第[一二三四五六七八九十]+章\s*/, '').replace(/^【[^】]+】/, '').slice(0, 6);
        $('t2StuList').innerHTML = stuEntry.submittedHws.map((h) => {
          const stTxt = h.status === 'graded' && h.gradeLevel ? h.gradeLevel : '未评';
          return (
            '<div class="t2-stu-tile ' + (h.hwId === t2StuModeHwId ? 'active' : '') + '" data-t2-stuhw="' + S.escHtml(h.hwId) + '" title="' + S.escHtml(h.title) + '">' +
              '<div class="t2-stu-tile-top">' + S.escHtml(shortHw(h.title)) + '</div>' +
              '<div class="t2-stu-tile-bot ' + statusCssKey(h) + '">' + S.escHtml(stTxt) + '</div>' +
            '</div>'
          );
        }).join('');
      } else {
        gp.classList.remove('met');
        gp.textContent = '按学生评阅 · 暂无';
        hwSpotPill.hidden = true;
        $('t2StuList').innerHTML = '<div style="padding:12px 4px;font-size:11px;color:#94a3b8;text-align:center;">无匹配学生</div>';
      }
    }

    if (!stu) {
      $('t2MetaScore').textContent = '—';
      $('t2MetaStatus').textContent = '无记录';
      $('t2WrongBox').hidden = true;
      $('t2WrongChips').innerHTML = '';
      $('t2HlBox').hidden = true;
      $('t2SingleBox').hidden = true;
      $('t2FloatNote').hidden = false;
      $('t2FloatNote').textContent = '当前筛选暂无已交订正';
      document.querySelectorAll('[data-t2-grade]').forEach((b) => { b.disabled = true; });
      $('t2CommentBtn').disabled = true;
      return;
    }

    $('t2SingleBox').hidden = false;
    const latest = stu.rounds && stu.rounds[stu.rounds.length - 1];
    $('t2MetaScore').textContent = (typeof stu.score === 'number' ? stu.score + '分' : '未交');
    $('t2MetaStatus').textContent = statusShortText(stu);

    const p1CorrImg = (latest && latest.img) || stu.initialImg || 'assets/sheet-full-page-1.jpg';
    const p1InitImg = stu.initialImg || 'assets/sheet-full-page-1-initial.jpg';
    const p2HasCorr = Boolean(latest && stu.id !== 's3');
    const p2CorrImg = p2HasCorr ? 'assets/sheet-full-page-2.jpg' : 'assets/sheet-full-page-2-initial.jpg';
    const p2InitImg = 'assets/sheet-full-page-2-initial.jpg';
    const isInitial = t2PaperMode === 'initial';
    $('t2MainImg').src = t2PageIdx === 0 ? (isInitial ? p1InitImg : p1CorrImg) : (isInitial ? p2InitImg : p2CorrImg);
    $('t2MarksSvg').setAttribute('viewBox', t2PageIdx === 0 ? '0 0 667 1024' : '0 0 667 1044');
    $('t2MarksSvg').innerHTML = t2ShowMarks ? buildMarksSvg(stu.score, stu.wrongQuestions, t2PageIdx + 1) : '';

    document.querySelectorAll('.t2-pseg-btn[data-t2-paper]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-t2-paper') === t2PaperMode);
    });
    $('t2MarksBtn').classList.toggle('active', t2ShowMarks);
    $('t2MarksBtn').setAttribute('aria-checked', String(t2ShowMarks));
    $('t2PageTxt').textContent = '第 ' + (t2PageIdx + 1) + ' / 2 页';
    $('t2PrevPageBtn').disabled = t2PageIdx <= 0;
    $('t2NextPageBtn').disabled = t2PageIdx >= 1;

    const note = $('t2FloatNote');
    if (!isInitial && t2PageIdx === 1 && !p2HasCorr) {
      note.hidden = false; note.textContent = '第 2 页无订正，显示原卷';
    } else if (isStuDim && currentHwMeta) {
      note.hidden = false; note.textContent = currentHwMeta.title;
    } else {
      note.hidden = true;
    }

    $('t2WrongBox').hidden = !stu.wrongQuestions.length;
    $('t2WrongChips').innerHTML = stu.wrongQuestions.map((wq, i) =>
      '<button type="button" class="t2-qchip ' + (t2ActiveWrongIdx === i ? 'active' : '') + '" data-t2-qidx="' + i + '">' + S.escHtml(shortQ(wq.q)) + '</button>'
    ).join('');

    const hl = $('t2HlBox');
    if (t2ActiveWrongIdx >= 0 && stu.wrongQuestions[t2ActiveWrongIdx] && t2PageIdx === 0) {
      const b = stu.wrongQuestions[t2ActiveWrongIdx].box;
      hl.hidden = false;
      hl.style.top = b.top + '%'; hl.style.left = b.left + '%';
      hl.style.width = b.width + '%'; hl.style.height = b.height + '%';
      requestAnimationFrame(() => hl.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' }));
    } else {
      hl.hidden = true;
    }

    document.querySelectorAll('[data-t2-grade]').forEach((b) => {
      b.disabled = false;
      b.classList.toggle('active', stu.status === 'graded' && stu.gradeLevel === b.getAttribute('data-t2-grade'));
    });
    $('t2CommentBtn').disabled = false;
    $('t2CommentBtn').classList.toggle('has-cmt', Boolean(t2DraftComment));
    $('t2CommentMain').textContent = t2DraftComment ? '✎ 已填评语 ✓' : '✎ 添加评语';
    $('t2CommentSub').textContent = t2DraftComment ? '点按可修改（选填）' : '选填';
  }

  function renderT2CommentChips() {
    const val = $('t2CommentInput').value || '';
    $('t2QuickCommentList').innerHTML = S.getQuickComments(state).map((c) => {
      const sel = val.includes(c.text);
      return '<button type="button" class="mob-qchip ' + c.tone + (sel ? ' selected' : '') + '" data-t2-qcmt="' + S.escHtml(c.text) + '">' + S.escHtml(c.text) + '</button>';
    }).join('');
  }

  function t2AssignGrade(level) {
    const gm = S.GRADE_META[level];
    if (!gm) return;
    if (t2Dim === 'hw') {
      const prevList = getT2Students();
      const stu = prevList.find((s) => s.id === t2StuId);
      if (!stu || !stu.rounds.length) return;
      const curIdx = prevList.findIndex((s) => s.id === stu.id);
      S.gradeStudentRecord(stu, level, t2DraftComment.trim());
      persist();
      toast('已评「' + stu.name + '」为 ' + gm.fullLabel);

      const nextList = getT2Students();
      const nextTarget = nextList.find((s) => s.id !== stu.id && s.status === 'pending') || prevList[curIdx + 1];
      if (nextTarget && nextList.some((s) => s.id === nextTarget.id)) {
        t2StuId = nextTarget.id;
        t2PageIdx = 0;
        t2PaperMode = 'corrected';
        t2ActiveWrongIdx = -1;
        const nl = nextTarget.rounds && nextTarget.rounds[nextTarget.rounds.length - 1];
        t2DraftComment = (nl && nl.comment) || '';
      }
      renderAll();
      return;
    }

    const sub = getT2CurrentSubject();
    if (!sub || !sub.hwMeta || !sub.stuRef.rounds.length) return;
    const prevMet = sub.hwMeta.inSchoolScope && sub.hwMeta.classSpotMet;
    const curStuKey = sub.stuEntry.key;
    const curHwId = sub.hwMeta.hwId;

    S.gradeStudentRecord(sub.stuRef, level, t2DraftComment.trim());
    persist();

    const { cat, filtered } = getT2StudentCatalog();
    const nextStu = cat.students.find((s) => s.key === curStuKey);
    const nextHw = nextStu && nextStu.submittedHws.find((h) => h.hwId === curHwId);
    const justMet = nextHw && nextHw.inSchoolScope && !prevMet && nextHw.classSpotMet;

    if (justMet) toast('已评 ' + gm.level + ' · 本作业校级抽查已达标✓');
    else toast('已评「' + sub.stuEntry.name + '」为 ' + gm.fullLabel);

    if (nextStu) {
      const nextPendingHw = nextStu.submittedHws.find((h) => h.hwId !== curHwId && h.status === 'pending');
      if (nextPendingHw) {
        t2StuModeHwId = nextPendingHw.hwId;
        t2PageIdx = 0;
        t2PaperMode = 'corrected';
        t2ActiveWrongIdx = -1;
        t2DraftComment = nextPendingHw.comment || '';
      } else {
        const nextPendingStu = filtered.find((s) => s.key !== curStuKey && s.pendingCount > 0);
        if (nextPendingStu) {
          t2StuModeKey = nextPendingStu.key;
          t2StuModeHwId = nextPendingStu.submittedHws[0] ? nextPendingStu.submittedHws[0].hwId : '';
          t2PageIdx = 0;
          t2PaperMode = 'corrected';
          t2ActiveWrongIdx = -1;
          t2DraftComment = (nextPendingStu.submittedHws[0] && nextPendingStu.submittedHws[0].comment) || '';
          toast('「' + nextStu.name + '」待评已完成，已切至「' + nextPendingStu.name + '」');
        }
      }
    }
    renderAll();
  }

  /* ==================== 教师 App · 纯查看原卷 ==================== */
  function renderTPaper() {
    const list = getOrderedTeacherStudents();
    if (!tpStuId || !list.some((s) => s.id === tpStuId)) {
      tpStuId = list[0] ? list[0].id : '';
    }
    const stu = list.find((s) => s.id === tpStuId);
    if (!stu) return;

    const hasCorr = stu.rounds && stu.rounds.length > 0;
    const latest = hasCorr ? stu.rounds[stu.rounds.length - 1] : null;
    if (!hasCorr && tpVersion === 'corrected') tpVersion = 'initial';

    $('tpStuNameTxt').textContent = stu.name;
    const scanDate = tpVersion === 'corrected' && latest ? ('订正时间: ' + S.normalizeTime(latest.time)) : '扫描日期: 2026-12-07 18:40';
    $('tpMetaInfo').textContent = scanDate + ' · 学号: ' + stu.code;
    $('tpUnlinkBtn').hidden = tpVersion === 'corrected';

    $('tpStatusBadge').textContent = statusShortText(stu);
    $('tpStatusBadge').className = 'tp-status-badge ' + statusCssKey(stu);

    $('tpVerSeg').hidden = !hasCorr;
    document.querySelectorAll('[data-tp-ver]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-tp-ver') === tpVersion);
    });

    const fb = $('tpFeedbackStrip');
    if (tpVersion === 'corrected' && latest && latest.comment) {
      fb.hidden = false;
      fb.className = 'sp-feedback-strip ' + statusCssKey(stu);
      fb.textContent = '评语：' + latest.comment;
    } else {
      fb.hidden = true;
    }

    $('tpMainImg').src = (tpVersion === 'corrected' && latest) ? latest.img : stu.initialImg;
    $('tpMarksSvg').innerHTML = tpShowMarks ? buildMarksSvg(stu.score, stu.wrongQuestions, 1) : '';
    S.applyCorrStamp($('tpCorrStamp'), tpVersion === 'corrected' && stu.status === 'graded' && Boolean(stu.gradeLevel), stu.gradeLevel, latest && latest.comment, 'compact');
    $('tpMarksBtn').classList.toggle('on', tpShowMarks);
    $('tpMarksBtn').textContent = tpShowMarks ? '痕迹:开' : '痕迹:关';

    const idx = list.findIndex((s) => s.id === stu.id);
    $('tpPrevStuBtn').disabled = idx <= 0;
    $('tpNextStuBtn').disabled = idx < 0 || idx >= list.length - 1;

    $('tpStuSheetList').innerHTML = list.map((s) =>
      '<div class="tp-sheet-row ' + (s.id === stu.id ? 'active' : '') + '" data-tp-pick="' + s.id + '">' +
        '<span><b>' + S.escHtml(s.name) + '</b> <span style="color:#94a3b8;font-size:11px;">' + s.score + '分</span></span>' +
        '<span class="tp-status-badge ' + statusCssKey(s) + '">' + S.escHtml(statusShortText(s)) + '</span>' +
      '</div>'
    ).join('');
  }

  /* ==================== 学生 App · 首页作业列表 ==================== */
  function renderS4() {
    const stu = getDemoStudent();
    const items = getStudentHwItems(stu);

    const filterLabels = { all: '筛选', attention: 'C·D关注', submitted: '已订正', good: 'A·B优良' };
    $('s4FilterBtn').textContent = filterLabels[s4Filter] + (s4Filter === 'all' ? '' : ' ▾');
    $('s4FilterSheet').hidden = !s4FilterOpen;
    document.querySelectorAll('[data-s4-filter]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-s4-filter') === s4Filter);
    });

    const filtered = items
      .map((it, origIdx) => ({ it, origIdx }))
      .filter(({ it }) => {
        if (s4Filter === 'all') return true;
        if (s4Filter === 'attention') return it.gradeLevel === 'C' || it.gradeLevel === 'D';
        if (s4Filter === 'submitted') return it.status === 'pending' || it.status === 'graded';
        if (s4Filter === 'good') return it.gradeLevel === 'A' || it.gradeLevel === 'B';
        return true;
      });

    $('s4HwList').innerHTML = filtered.length ? filtered.map(({ it, origIdx }) => {
      const badge = stuHwBadge(it);
      return (
        '<div class="s4-item" data-s4-hw="' + origIdx + '">' +
          '<span class="s4-subj">化</span>' +
          '<div class="s4-mid">' +
            '<div class="s4-title">6 ' + S.escHtml(it.title) + '</div>' +
            '<div class="s4-meta">' +
              '<span>' + it.time + '</span>' +
              '<span>满分:' + it.full + '</span>' +
              (badge ? '<span class="s4-corr-tag ' + badge.cls + '">' + badge.short + '</span>' : '') +
            '</div>' +
          '</div>' +
          '<div class="s4-right">' +
            '<span class="s4-score-pill">' + it.scorePct + '</span>' +
          '</div>' +
        '</div>'
      );
    }).join('') : '<div class="s4-no-more">暂无对应作业</div>';
  }

  /* ==================== 学生 App · 作业报告详情 ==================== */
  function renderS6() {
    const stu = getDemoStudent();
    const items = getStudentHwItems(stu);
    const hw = items[sHwIndex] || items[0];
    $('s6Title').textContent = hw.title;
    $('s6SummaryText').textContent = '满分' + hw.full + '，得分率' + hw.scorePct + '，班级平均' + hw.avgPct;

    const card = $('s6CorrCard');
    const badge = stuHwBadge(hw);
    if (!badge) {
      card.hidden = true;
    } else {
      card.hidden = false;
      card.className = 's6-corr-card ' + badge.cls;
      const timeStr = hw.latest && hw.latest.time ? S.normalizeTime(hw.latest.time) : '';
      const timeHtml = timeStr ? ('<span class="s6-corr-time">' + S.escHtml(timeStr) + '</span>') : '';
      const cmtHtml = hw.latest?.comment ? ('<span>' + S.escHtml(hw.latest.comment) + '</span>') : '';
      card.innerHTML =
        '<div><strong>' + S.escHtml(badge.full) + timeHtml + '</strong>' + cmtHtml + '</div>' +
        '<button type="button" class="s6-corr-view-btn" id="s6OpenCorrPaperBtn">看订正卷</button>';
    }

    const numScore = parseFloat(hw.scorePct) || 66;
    const selfBin = numScore >= 90 ? 0 : numScore >= 80 ? 1 : numScore >= 70 ? 2 : numScore >= 60 ? 3 : 4;
    const bins = [
      { label: '(90-100]', h: 24, x: 36 },
      { label: '(80-90]', h: 44, x: 96 },
      { label: '(70-80]', h: 58, x: 156 },
      { label: '(60-70]', h: 72, x: 216 },
      { label: '(40-60]', h: 36, x: 276 }
    ];
    $('s6DistChart').innerHTML =
      '<svg viewBox="0 0 340 112" width="100%" aria-hidden="true">' +
        '<line x1="22" y1="88" x2="328" y2="88" stroke="#e2e8f0"/>' +
        bins.map((b, i) =>
          '<rect x="' + b.x + '" y="' + (88 - b.h) + '" width="26" height="' + b.h + '" rx="2" fill="' + (i === selfBin ? '#f59e0b' : '#5b9cf8') + '"/>' +
          '<text x="' + (b.x + 13) + '" y="104" text-anchor="middle" font-size="9.5" fill="#64748b">' + b.label + '</text>'
        ).join('') +
      '</svg>';

    $('s6SortBtn').textContent = s6OnlyWrong ? '仅看错题 ▾' : '按题号正序 ▾';
    const allQs = [
      { id: hw.id + '-ok1', title: '第1题', full: '6分', right: 'B', mine: 'B', wrong: false },
      ...hw.wrongQuestions.map((wq, i) => ({
        id: hw.id + '-w' + i, title: wq.q, full: '6分', right: '见解析', mine: '失分', wrong: true
      }))
    ];
    const displayQs = s6OnlyWrong ? allQs.filter((q) => q.wrong) : allQs;

    $('s6QuestionList').innerHTML = displayQs.length ? displayQs.map((q) => {
      const needExp = Boolean(s6ExplainToggles[q.id]);
      return (
        '<div class="s6-qitem">' +
          '<div class="s6-qline1">' +
            '<span><b>' + S.escHtml(q.title) + '</b>【' + q.full + '】 正确答案：' + q.right + '</span>' +
            '<span>我的答案：<span class="' + (q.wrong ? 'wrong-ans' : 'ok-ans') + '">' + q.mine + '</span></span>' +
          '</div>' +
          '<div class="s6-qline2">' +
            '<div></div>' +
            '<div style="display:inline-flex;align-items:center;gap:8px;">' +
              '<button type="button" class="t3-soft-btn" data-mob-toast="已打开「' + S.escHtml(q.title) + '」类题加练">类题加练</button>' +
              '<button type="button" class="s6-switch-pill ' + (needExp ? 'on' : '') + '" data-s6-exp="' + q.id + '">' +
                '<span>' + (needExp ? '需要讲解' : '不需讲解') + '</span><span class="s6-switch-dot"></span>' +
              '</button>' +
            '</div>' +
          '</div>' +
        '</div>'
      );
    }).join('') : '<div class="s4-no-more">本次作业无错题</div>';
  }

  /* ==================== 学生 App · 查看原卷（含批阅痕迹） ==================== */
  function renderSPaper() {
    const stu = getDemoStudent();
    const items = getStudentHwItems(stu);
    const hw = items[sHwIndex] || items[0];
    const hasCorr = Boolean(hw.corrImg);
    if (!hasCorr && spVersion === 'corrected') spVersion = 'initial';
    const badge = stuHwBadge(hw);

    $('spVerSeg').hidden = !hasCorr;
    $('spStatusBadge').hidden = !hasCorr;
    if (hasCorr) {
      document.querySelectorAll('[data-sp-ver]').forEach((b) => {
        b.classList.toggle('active', b.getAttribute('data-sp-ver') === spVersion);
      });
      $('spRoundSeg').hidden = true;
      $('spStatusBadge').textContent = badge ? badge.short : '已订正';
      $('spStatusBadge').className = 'tp-status-badge ' + (badge ? badge.cls : 'pending');
    }

    const fb = $('spFeedbackStrip');
    if (hasCorr && spVersion === 'corrected' && hw.latest) {
      const tStr = hw.latest.time ? S.normalizeTime(hw.latest.time) : '';
      const parts = [];
      if (tStr) parts.push('订正提交：' + tStr);
      if (hw.latest.comment) parts.push('老师评语：' + hw.latest.comment);
      fb.hidden = parts.length === 0;
      fb.className = 'sp-feedback-strip ' + (badge ? badge.cls : 'pending');
      fb.textContent = parts.join(' ｜ ');
    } else {
      fb.hidden = true;
    }

    const isPage2 = spPageIdx === 1;
    const initImg = isPage2 ? 'assets/sheet-full-page-2-initial.jpg' : hw.initialImg;
    const corrImg = isPage2 ? (hw.partialFallback ? 'assets/sheet-full-page-2-initial.jpg' : 'assets/sheet-full-page-2.jpg') : hw.corrImg;
    $('spMainImg').src = (spVersion === 'corrected' && hasCorr) ? corrImg : initImg;
    $('spMarksSvg').setAttribute('viewBox', isPage2 ? '0 0 667 1044' : '0 0 667 1024');
    $('spMarksSvg').innerHTML = spShowMarks ? buildMarksSvg(hw.scoreVal, hw.wrongQuestions, isPage2 ? 2 : 1) : '';
    S.applyCorrStamp($('spCorrStamp'), spVersion === 'corrected' && hasCorr && !isPage2 && Boolean(hw.gradeLevel), hw.gradeLevel, hw.latest && hw.latest.comment, 'compact');
    $('spMarksBtn').classList.toggle('on', spShowMarks);
    $('spMarksBtn').textContent = spShowMarks ? '痕迹:开' : '痕迹:关';
    $('spPrevPageBtn').disabled = spPageIdx <= 0;
    $('spNextPageBtn').disabled = spPageIdx >= 1;
    $('spPagePill').textContent = (spPageIdx + 1) + ' / 2';
    $('spImgWrap').classList.toggle('zoomed', spZoomed);
  }

  /* ==================== 学生 App · 横屏木纹电子作业本（原卷与订正卷均支持批阅痕迹） ==================== */
  function renderS5() {
    const stu = getDemoStudent();
    const items = getStudentHwItems(stu);
    const hw = items[sHwIndex] || items[0];
    const hasCorr = Boolean(hw.corrImg);
    if (!hasCorr && s5Version === 'corrected') s5Version = 'initial';
    const badge = stuHwBadge(hw);

    $('s5HeaderInfo').textContent = hw.title.slice(0, 12) + '… | 得分率:' + hw.scorePct + ' | 班级平均:' + hw.avgPct;

    const pill = $('s5CorrPill');
    if (badge) {
      pill.hidden = false;
      pill.className = 's5-corr-pill ' + badge.cls;
      pill.textContent = badge.short + ' ▾';
    } else {
      pill.hidden = true;
      $('s5EvalPop').hidden = true;
    }

    const isCorr = s5Version === 'corrected' && hasCorr;
    $('s5BookLeftImg').src = isCorr ? hw.corrImg : hw.initialImg;
    $('s5BookRightImg').src = (isCorr && !hw.partialFallback) ? 'assets/sheet-full-page-2.jpg' : 'assets/sheet-full-page-2-initial.jpg';
    $('s5MarksLeft').innerHTML = s5ShowMark ? buildMarksSvg(hw.scoreVal, hw.wrongQuestions, 1) : '';
    $('s5MarksRight').innerHTML = s5ShowMark ? buildMarksSvg(hw.scoreVal, hw.wrongQuestions, 2) : '';
    S.applyCorrStamp($('s5CorrStamp'), isCorr && Boolean(hw.gradeLevel), hw.gradeLevel, hw.latest && hw.latest.comment, 'compact');
    $('s5FallbackTag').hidden = !(isCorr && hw.partialFallback);
    $('s5Desk').classList.toggle('zoomed', s5Zoomed);
    $('s5Book').classList.toggle('zoomed', s5Zoomed);

    $('s5VerSeg').hidden = !hasCorr;
    document.querySelectorAll('[data-s5-ver]').forEach((b) => {
      const v = b.getAttribute('data-s5-ver');
      b.classList.toggle('active', v === s5Version);
      b.classList.toggle('corr', v === 'corrected' && s5Version === 'corrected');
    });
    // 最终版：原卷与订正卷均支持开关批阅痕迹
    $('s5MarkBtn').hidden = false;
    $('s5MarkBtn').textContent = s5ShowMark ? '批阅痕迹：开' : '批阅痕迹：关';

    $('s5PrevHwBtn').disabled = sHwIndex <= 0;
    $('s5NextHwBtn').disabled = sHwIndex >= items.length - 1;

    document.querySelectorAll('[data-s5-dir]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-s5-dir') === s5DirFilter);
    });
    const dirItems = items
      .map((it, origIdx) => ({ it, origIdx }))
      .filter(({ it }) => {
        if (s5DirFilter === 'corr') return Boolean(it.corrImg);
        if (s5DirFilter === 'attention') return it.gradeLevel === 'C' || it.gradeLevel === 'D';
        return true;
      });
    $('s5DrawerList').innerHTML = dirItems.length ? dirItems.map(({ it, origIdx }) => {
      const b = stuHwBadge(it);
      return (
        '<div class="s5-drawer-item ' + (origIdx === sHwIndex ? 'active' : '') + '" data-s5-pick="' + origIdx + '">' +
          '<b>' + S.escHtml(it.title) + '</b>' +
          '<span style="color:#64748b;font-size:11px;">得分率 ' + it.scorePct + (b ? (' · ' + b.short) : '') + '</span>' +
        '</div>'
      );
    }).join('') : '<div style="text-align:center;color:#94a3b8;font-size:12px;padding:18px 0;">暂无匹配作业</div>';
  }

  function renderAll() {
    renderChrome();
    if (activeView === 't1') renderT1();
    else if (activeView === 't3') renderT3();
    else if (activeView === 't2') renderT2();
    else if (activeView === 'tpaper') renderTPaper();
    else if (activeView === 's4') renderS4();
    else if (activeView === 's6') renderS6();
    else if (activeView === 'spaper') renderSPaper();
    else if (activeView === 's5') renderS5();
  }

  /* ==================== 事件绑定 ==================== */
  document.querySelectorAll('.mob-role-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const r = btn.getAttribute('data-mob-role');
      setRoleAndView(r, r === 'student' ? 's4' : 't1');
    });
  });

  $('mobQuickNav').addEventListener('click', (e) => {
    const b = e.target.closest('[data-quick-view]');
    if (!b) return;
    const v = b.getAttribute('data-quick-view');
    if (v === 's5') s5Version = 'initial';
    setRoleAndView(role, v);
  });

  $('mobStuSelect').addEventListener('change', (e) => {
    demoStudentId = e.target.value;
    sHwIndex = 0;
    spVersion = 'initial';
    s5Version = 'initial';
    renderAll();
  });

  $('mobRandomSpotToggle').addEventListener('click', () => {
    protoPreviewBackup = null;
    state.enableRandomSpot = !Boolean(state.enableRandomSpot);
    t2CheckMode = 'spot';
    persist();
    renderAll();
    toast(state.enableRandomSpot ? '演示开关：已显现「随机抽查」切换' : '演示开关：已隐藏「随机抽查」（默认态）');
  });

  $('mobResetBtn').addEventListener('click', () => {
    state = S.resetState();
    t2StuId = '';
    tpStuId = '';
    sHwIndex = 0;
    s4Filter = 'all';
    s4FilterOpen = false;
    spVersion = 'initial';
    s5Version = 'initial';
    renderAll();
    toast('已重置全部演示数据');
  });

  /* ==================== 教师 App 异常题卡轻处理抽屉 ==================== */
  function openMobAnomModal() {
    renderMobAnomModal();
    $('mobAnomMask').hidden = false;
  }

  function removeMobAnom(id) {
    const key = S.getScopeKey(state);
    state.anomaliesByScope[key] = (state.anomaliesByScope[key] || []).filter((a) => a.id !== id);
    persist();
    if (!(state.anomaliesByScope[key] || []).length) $('mobAnomMask').hidden = true;
    else renderMobAnomModal();
    renderAll();
  }

  function renderMobAnomModal() {
    const list = S.getScopeAnomalies(state);
    if (!list.length) {
      $('mobAnomMask').hidden = true;
      return;
    }
    const cur = list[0];
    $('mobAnomTitle').textContent = '异常题卡处理（1/' + list.length + '）';
    const students = S.getScopeStudents(state);
    if (cur.type === 'id_unrecognized') {
      const candidates = students
        .filter((s) => s.status !== 'exempt' && s.status !== 'missing')
        .sort((a, b) => ({ unsubmitted: 0, pending: 1, graded: 2 }[a.status] ?? 9) - ({ unsubmitted: 0, pending: 1, graded: 2 }[b.status] ?? 9));
      $('mobAnomBody').innerHTML =
        '<div class="mob-anom-desc"><b>' + S.escHtml(cur.title) + '</b>（' + S.escHtml(S.normalizeTime(cur.time)) + '）<br>' + S.escHtml(cur.reason) + '</div>' +
        '<img class="mob-anom-img" src="' + cur.scanImg + '" alt="异常题卡">' +
        '<select class="mob-anom-select" id="mobAnomSelect">' +
          candidates.map((s) => '<option value="' + s.id + '">' + S.escHtml(s.name) + '（' + s.code + ' · ' + S.statusMeta(s).label + '）</option>').join('') +
        '</select>' +
        '<div class="mob-sheet-btns">' +
          '<button type="button" class="mob-sbtn ghost" id="mobAnomIgnore">作废</button>' +
          '<button type="button" class="mob-sbtn primary" id="mobAnomBind">确认归档订正卷</button>' +
        '</div>';
    } else {
      const un = cur.unnamedInitial;
      $('mobAnomBody').innerHTML =
        '<div class="mob-anom-desc"><b>' + S.escHtml(cur.title) + '</b>（' + S.escHtml(S.normalizeTime(cur.time)) + '）<br>' + S.escHtml(cur.reason) + '</div>' +
        '<img class="mob-anom-img" src="' + cur.scanImg + '" alt="异常题卡">' +
        '<div class="mob-sheet-btns">' +
          '<button type="button" class="mob-sbtn ghost" id="mobAnomIgnore">作废</button>' +
          '<button type="button" class="mob-sbtn primary" id="mobAnomMerge">认领' + S.escHtml(un.code) + '并归档</button>' +
        '</div>';
    }
  }

  // 教师 App 列表
  $('t1FilterOnlyCorr').addEventListener('click', () => { t1OnlyCorr = !t1OnlyCorr; renderT1(); });
  $('t1CardList').addEventListener('click', (e) => {
    if (e.target.closest('[data-t1-regrade]')) { e.stopPropagation(); toast('进入主观题回评'); return; }
    const card = e.target.closest('[data-t1-detail]');
    if (card) {
      const [scope, cls] = card.getAttribute('data-t1-detail').split('|');
      if (scope === 'demo-none') { toast('该作业暂无订正记录'); return; }
      state.activeAssignmentScope = scope;
      if (scope === 'course') state.teacherClass = cls;
      t3Tab = 'dist';
      setRoleAndView('teacher', 't3');
    }
  });

  // 教师 App 详情
  $('t3BackBtn').addEventListener('click', () => setRoleAndView('teacher', 't1'));
  $('t3SumCorr').addEventListener('click', () => { t3Tab = 'corr'; renderT3(); });
  $('t3AnomBtn').addEventListener('click', openMobAnomModal);
  $('mobAnomClose').addEventListener('click', () => { $('mobAnomMask').hidden = true; });
  $('mobAnomMask').addEventListener('click', (e) => {
    if (e.target === $('mobAnomMask')) { $('mobAnomMask').hidden = true; return; }
    const cur = S.getScopeAnomalies(state)[0];
    if (!cur) return;
    if (e.target.closest('#mobAnomBind')) {
      const sid = $('mobAnomSelect')?.value;
      const stu = S.getScopeStudents(state).find((s) => s.id === sid);
      if (!stu) return;
      stu.status = 'pending'; stu.gradeLevel = null;
      stu.rounds.push({ round: (stu.rounds?.length || 0) + 1, time: S.normalizeTime(cur.time) + '（无名卷认领）', img: cur.scanImg, gradeLevel: null, comment: '' });
      toast('已归档至「' + stu.name + '」订正卷');
      removeMobAnom(cur.id);
    } else if (e.target.closest('#mobAnomMerge')) {
      const stu = S.getScopeStudents(state).find((s) => s.id === cur.studentId);
      if (stu) {
        const un = cur.unnamedInitial;
        stu.score = un.score; stu.initialImg = un.img; stu.wrongQuestions = un.wrongQuestions;
        stu.status = 'pending'; stu.gradeLevel = null;
        stu.rounds = [{ round: 1, time: S.normalizeTime(cur.time) + '（关联无名卷）', img: cur.scanImg, gradeLevel: null, comment: '' }];
      }
      toast('已认领无名卷并归档订正卷');
      removeMobAnom(cur.id);
    } else if (e.target.closest('#mobAnomIgnore')) {
      toast('已作废该异常题卡');
      removeMobAnom(cur.id);
    }
  });
  $('t1StuReviewBtn').addEventListener('click', () => {
    t2Dim = 'student'; t2BackTarget = 't1'; t2StuModeKey = ''; t2StuModeHwId = ''; t2PageIdx = 0; t2PaperMode = 'corrected'; t2ActiveWrongIdx = -1;
    setRoleAndView('teacher', 't2');
  });
  $('t3StuReviewBtn').addEventListener('click', () => {
    t2Dim = 'student'; t2BackTarget = 't3'; t2StuModeKey = ''; t2StuModeHwId = ''; t2PageIdx = 0; t2PaperMode = 'corrected'; t2ActiveWrongIdx = -1;
    setRoleAndView('teacher', 't2');
  });
  $('t3GoReviewBtn').addEventListener('click', () => {
    t2Dim = 'hw'; t2BackTarget = 't3'; t2StuId = ''; t2PageIdx = 0; t2PaperMode = 'corrected'; t2ActiveWrongIdx = -1;
    setRoleAndView('teacher', 't2');
  });
  $('t3ViewPaperBtn').addEventListener('click', () => {
    tpVersion = 'initial'; tpBackTarget = 't3'; tpLandscape = false;
    setRoleAndView('teacher', 'tpaper');
  });
  $('t3ScoresBtn').addEventListener('click', () => {
    tpVersion = 'initial'; tpBackTarget = 't3'; tpLandscape = false;
    setRoleAndView('teacher', 'tpaper');
  });
  $('t3ClassSelect').addEventListener('change', (e) => { state.teacherClass = e.target.value; renderT3(); });
  document.querySelectorAll('[data-t3-tab]').forEach((b) => {
    b.addEventListener('click', () => { t3Tab = b.getAttribute('data-t3-tab'); renderT3(); });
  });
  $('t3CorrRoster').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-t3-open-paper]');
    if (!chip) return;
    const sid = chip.getAttribute('data-t3-open-paper');
    const stu = S.getScopeStudents(state).find((s) => s.id === sid);
    tpStuId = sid;
    tpVersion = (stu && stu.rounds && stu.rounds.length > 0) ? 'corrected' : 'initial';
    tpBackTarget = 't3';
    setRoleAndView('teacher', 'tpaper');
  });

  // 教师 App 横屏一键 A/B/C/D 评阅
  $('t2BackBtn').addEventListener('click', () => setRoleAndView('teacher', t2BackTarget || 't3'));
  document.querySelectorAll('[data-t2-dim]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.getAttribute('data-t2-dim');
      if (next === t2Dim) return;
      if (next === 'student') {
        const curStu = getT2Students().find((s) => s.id === t2StuId);
        t2Dim = 'student';
        if (curStu) {
          t2StuModeKey = curStu.code || curStu.name;
          t2StuModeHwId = state.activeAssignmentScope || 'course';
        }
      } else {
        const sub = getT2CurrentSubject();
        t2Dim = 'hw';
        if (sub && sub.hwMeta) {
          if (sub.hwMeta.scopeType === 'course') { state.activeAssignmentScope = 'course'; t2StuId = sub.stuRef.id; }
          else if (sub.hwMeta.scopeType === 'unlinked') { state.activeAssignmentScope = sub.hwMeta.hwId; t2StuId = sub.stuRef.id; }
        }
      }
      t2PageIdx = 0;
      t2ActiveWrongIdx = -1;
      renderT2();
    });
  });
  $('t2SpotToggle').addEventListener('click', () => {
    t2CheckMode = t2CheckMode === 'spot' ? 'all' : 'spot';
    t2StuId = '';
    t2PageIdx = 0;
    t2ActiveWrongIdx = -1;
    renderT2();
    toast(t2CheckMode === 'spot' ? '已切至「随机抽查」名单' : '已切至「逐份检查」全班名单');
  });
  $('t2StuPickBtn').addEventListener('click', () => {
    renderT2StuPickerSheet();
    $('t2StuPickerMask').hidden = false;
  });
  $('t2StuPickerClose').addEventListener('click', () => { $('t2StuPickerMask').hidden = true; });
  $('t2StuPickerMask').addEventListener('click', (e) => {
    if (e.target === $('t2StuPickerMask')) { $('t2StuPickerMask').hidden = true; return; }
    const rg = e.target.closest('[data-t2-range]');
    if (rg) { t2StuRange = rg.getAttribute('data-t2-range'); t2StuModeHwId = ''; renderT2StuPickerSheet(); renderT2(); return; }
    const sf = e.target.closest('[data-t2-sfilter]');
    if (sf) { t2StuFilter = sf.getAttribute('data-t2-sfilter'); renderT2StuPickerSheet(); renderT2(); return; }
    const pk = e.target.closest('[data-t2-pick-stu]');
    if (pk) {
      t2StuModeKey = pk.getAttribute('data-t2-pick-stu');
      t2StuModeHwId = '';
      t2PageIdx = 0;
      t2ActiveWrongIdx = -1;
      $('t2StuPickerMask').hidden = true;
      renderT2();
    }
  });
  $('t2StuList').addEventListener('click', (e) => {
    const hwTile = e.target.closest('[data-t2-stuhw]');
    if (hwTile) {
      t2StuModeHwId = hwTile.getAttribute('data-t2-stuhw');
      t2PageIdx = 0;
      t2PaperMode = 'corrected';
      t2ActiveWrongIdx = -1;
      const sub = getT2CurrentSubject();
      t2DraftComment = (sub && sub.hwMeta && sub.hwMeta.comment) || '';
      renderT2();
      return;
    }
    const tile = e.target.closest('[data-t2-stu]');
    if (!tile) return;
    t2StuId = tile.getAttribute('data-t2-stu');
    t2PageIdx = 0;
    t2PaperMode = 'corrected';
    t2ActiveWrongIdx = -1;
    const stu = getT2Students().find((s) => s.id === t2StuId);
    const latest = stu && stu.rounds && stu.rounds[stu.rounds.length - 1];
    t2DraftComment = (latest && latest.comment) || '';
    renderT2();
  });
  document.querySelectorAll('.t2-pseg-btn[data-t2-paper]').forEach((btn) => {
    btn.addEventListener('click', () => {
      t2PaperMode = btn.getAttribute('data-t2-paper');
      renderT2();
    });
  });
  $('t2MarksBtn').addEventListener('click', () => { t2ShowMarks = !t2ShowMarks; renderT2(); });
  $('t2PrevPageBtn').addEventListener('click', () => { if (t2PageIdx > 0) { t2PageIdx -= 1; t2ActiveWrongIdx = -1; renderT2(); } });
  $('t2NextPageBtn').addEventListener('click', () => { if (t2PageIdx < 1) { t2PageIdx += 1; t2ActiveWrongIdx = -1; renderT2(); } });
  $('t2WrongChips').addEventListener('click', (e) => {
    const c = e.target.closest('[data-t2-qidx]');
    if (!c) return;
    const idx = Number(c.getAttribute('data-t2-qidx'));
    t2PageIdx = 0;
    t2ActiveWrongIdx = t2ActiveWrongIdx === idx ? -1 : idx;
    renderT2();
  });
  document.querySelectorAll('[data-t2-grade]').forEach((btn) => {
    btn.addEventListener('click', () => t2AssignGrade(btn.getAttribute('data-t2-grade')));
  });
  $('t2CommentBtn').addEventListener('click', () => {
    $('t2CommentInput').value = t2DraftComment;
    renderT2CommentChips();
    $('t2CommentMask').hidden = false;
  });
  $('t2CommentClose').addEventListener('click', () => { $('t2CommentMask').hidden = true; });
  $('t2CommentCancel').addEventListener('click', () => { $('t2CommentMask').hidden = true; });
  $('t2CommentInput').addEventListener('input', renderT2CommentChips);
  $('t2QuickCommentList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-t2-qcmt]');
    if (!b) return;
    const v = b.getAttribute('data-t2-qcmt');
    const parts = $('t2CommentInput').value.split(/[；;]/).map((x) => x.trim()).filter(Boolean);
    const idx = parts.indexOf(v);
    if (idx >= 0) parts.splice(idx, 1);
    else parts.push(v);
    $('t2CommentInput').value = parts.join('；');
    renderT2CommentChips();
  });
  $('t2CommentSave').addEventListener('click', () => {
    t2DraftComment = $('t2CommentInput').value.trim();
    $('t2CommentMask').hidden = true;
    renderT2();
    toast(t2DraftComment ? '已暂存评语，点 A/B/C/D 一并保存' : '已清空评语');
  });

  // 教师 App 纯查看原卷
  $('tpBackBtn').addEventListener('click', () => { tpLandscape = false; setRoleAndView('teacher', tpBackTarget); });
  $('tpUnlinkBtn').addEventListener('click', () => toast('原「取消挂接」功能保持不变'));
  $('tpMarksBtn').addEventListener('click', () => { tpShowMarks = !tpShowMarks; renderTPaper(); });
  document.querySelectorAll('[data-tp-ver]').forEach((b) => {
    b.addEventListener('click', () => { tpVersion = b.getAttribute('data-tp-ver'); renderTPaper(); });
  });
  $('tpRotateBtn').addEventListener('click', () => { tpLandscape = !tpLandscape; renderChrome(); });
  $('tpPrevStuBtn').addEventListener('click', () => {
    const list = getOrderedTeacherStudents();
    const idx = list.findIndex((s) => s.id === tpStuId);
    if (idx > 0) { tpStuId = list[idx - 1].id; renderTPaper(); }
  });
  $('tpNextStuBtn').addEventListener('click', () => {
    const list = getOrderedTeacherStudents();
    const idx = list.findIndex((s) => s.id === tpStuId);
    if (idx >= 0 && idx < list.length - 1) { tpStuId = list[idx + 1].id; renderTPaper(); }
  });
  $('tpStuPickerBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    $('tpStuSheetMask').hidden = !$('tpStuSheetMask').hidden;
  });
  $('tpStuSheetClose').addEventListener('click', () => { $('tpStuSheetMask').hidden = true; });
  $('tpStuSheetMask').addEventListener('click', (e) => {
    if (e.target === $('tpStuSheetMask')) { $('tpStuSheetMask').hidden = true; return; }
    const row = e.target.closest('[data-tp-pick]');
    if (row) {
      tpStuId = row.getAttribute('data-tp-pick');
      $('tpStuSheetMask').hidden = true;
      renderTPaper();
    }
  });

  // 学生 App 列表
  $('s4FilterBtn').addEventListener('click', () => { s4FilterOpen = !s4FilterOpen; renderS4(); });
  $('s4FilterSheet').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-s4-filter]');
    if (!chip) return;
    s4Filter = chip.getAttribute('data-s4-filter');
    s4FilterOpen = false;
    renderS4();
  });
  $('s4HwList').addEventListener('click', (e) => {
    const it = e.target.closest('[data-s4-hw]');
    if (!it) return;
    sHwIndex = Number(it.getAttribute('data-s4-hw'));
    s6OnlyWrong = false;
    setRoleAndView('student', 's6');
  });
  $('s4OpenWorkbookFab').addEventListener('click', () => {
    s5Version = 'initial';
    s5DirFilter = 'all';
    setRoleAndView('student', 's5');
  });

  // 学生 App 作业报告
  $('s6BackBtn').addEventListener('click', () => setRoleAndView('student', 's4'));
  $('s6SortBtn').addEventListener('click', () => { s6OnlyWrong = !s6OnlyWrong; renderS6(); });
  $('s6GoOrigBtn').addEventListener('click', () => {
    spVersion = 'initial'; spPageIdx = 0; spLandscape = false; spZoomed = false;
    setRoleAndView('student', 'spaper');
  });
  $('s6CorrCard').addEventListener('click', (e) => {
    if (e.target.closest('#s6OpenCorrPaperBtn')) {
      spVersion = 'corrected';
      spPageIdx = 0;
      spLandscape = false;
      spZoomed = false;
      setRoleAndView('student', 'spaper');
    }
  });
  $('s6QuestionList').addEventListener('click', (e) => {
    const sw = e.target.closest('[data-s6-exp]');
    if (!sw) return;
    const id = sw.getAttribute('data-s6-exp');
    s6ExplainToggles[id] = !s6ExplainToggles[id];
    renderS6();
  });

  // 学生 App 查看原卷
  $('spBackBtn').addEventListener('click', () => { spLandscape = false; spZoomed = false; setRoleAndView('student', 's6'); });
  $('spMarksBtn').addEventListener('click', () => { spShowMarks = !spShowMarks; renderSPaper(); });
  $('spPrevPageBtn').addEventListener('click', () => { if (spPageIdx > 0) { spPageIdx -= 1; renderSPaper(); } });
  $('spNextPageBtn').addEventListener('click', () => { if (spPageIdx < 1) { spPageIdx += 1; renderSPaper(); } });
  document.querySelectorAll('[data-sp-ver]').forEach((b) => {
    b.addEventListener('click', () => { spVersion = b.getAttribute('data-sp-ver'); renderSPaper(); });
  });
  $('spImgWrap').addEventListener('click', () => { spZoomed = !spZoomed; renderSPaper(); });
  $('spRotateBtn').addEventListener('click', () => { spLandscape = !spLandscape; renderChrome(); });

  // 学生 App 横屏电子作业本
  $('s5BackBtn').addEventListener('click', () => { s5Zoomed = false; setRoleAndView('student', 's4'); });
  $('s5Book').addEventListener('click', () => { s5Zoomed = !s5Zoomed; renderS5(); });
  $('s5PrevHwBtn').addEventListener('click', () => { if (sHwIndex > 0) { sHwIndex -= 1; s5Version = 'initial'; s5Zoomed = false; $('s5EvalPop').hidden = true; renderS5(); } });
  $('s5NextHwBtn').addEventListener('click', () => {
    const maxIdx = getStudentHwItems(getDemoStudent()).length - 1;
    if (sHwIndex < maxIdx) { sHwIndex += 1; s5Version = 'initial'; s5Zoomed = false; $('s5EvalPop').hidden = true; renderS5(); }
  });
  document.querySelectorAll('[data-s5-ver]').forEach((b) => {
    b.addEventListener('click', () => { s5Version = b.getAttribute('data-s5-ver'); renderS5(); });
  });
  $('s5MarkBtn').addEventListener('click', () => { s5ShowMark = !s5ShowMark; renderS5(); });
  $('s5CorrPill').addEventListener('click', () => {
    const pop = $('s5EvalPop');
    if (!pop.hidden) { pop.hidden = true; return; }
    const hw = getStudentHwItems(getDemoStudent())[sHwIndex] || getStudentHwItems(getDemoStudent())[0];
    const badge = stuHwBadge(hw);
    pop.hidden = false;
    pop.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">' +
        '<b>' + S.escHtml(badge ? badge.full : '已订正') + '</b>' +
        '<span style="font-size:11px;color:#64748b;">' + S.escHtml(S.normalizeTime(hw.latest?.time || '')) + '</span>' +
      '</div>' +
      (hw.latest?.comment ? '<div>' + S.escHtml(hw.latest.comment) + '</div>' : '<div style="color:#94a3b8;">暂无评语</div>');
  });
  $('s5DrawerBtn').addEventListener('click', () => { $('s5DrawerMask').hidden = false; });
  $('s5DrawerClose').addEventListener('click', () => { $('s5DrawerMask').hidden = true; });
  $('s5DirTabs').addEventListener('click', (e) => {
    const t = e.target.closest('[data-s5-dir]');
    if (!t) return;
    s5DirFilter = t.getAttribute('data-s5-dir');
    renderS5();
  });
  $('s5DrawerMask').addEventListener('click', (e) => {
    if (e.target === $('s5DrawerMask')) { $('s5DrawerMask').hidden = true; return; }
    const pick = e.target.closest('[data-s5-pick]');
    if (pick) {
      sHwIndex = Number(pick.getAttribute('data-s5-pick'));
      s5Version = 'initial';
      $('s5DrawerMask').hidden = true;
      renderS5();
    }
  });

  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-mob-toast]');
    if (t) toast(t.getAttribute('data-mob-toast'));
  });

  function getProtoState() {
    if (activeView === 't2' && t2Dim === 'student') return 't2-student';
    if (activeView === 't2' && Boolean(state.enableRandomSpot)) return 't2-spot';
    const map = { t1: 'default', t3: 't3', t2: 't2', tpaper: 'tpaper', s4: 's4', s6: 's6', spaper: 'spaper', s5: 's5' };
    return map[activeView] || 'default';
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
    const valid = new Set(['default', 't3', 't2', 't2-spot', 't2-student', 'tpaper', 's4', 's6', 'spaper', 's5']);
    if (!valid.has(stateId)) throw new Error('未知页面状态: ' + stateId);
    restoreProtoPreviewIfNeeded();
    tpLandscape = false;
    spLandscape = false;
    if (stateId === 'default') {
      setRoleAndView('teacher', 't1');
    } else if (stateId === 't3') {
      t3Tab = 'corr';
      setRoleAndView('teacher', 't3');
    } else if (stateId === 't2') {
      if (state.enableRandomSpot) {
        protoPreviewBackup = {
          enableRandomSpot: Boolean(state.enableRandomSpot),
          schoolSpotRatio: state.schoolSpotRatio
        };
        state.enableRandomSpot = false;
      }
      t2Dim = 'hw';
      t2PaperMode = 'corrected';
      setRoleAndView('teacher', 't2');
    } else if (stateId === 't2-spot') {
      protoPreviewBackup = {
        enableRandomSpot: Boolean(state.enableRandomSpot),
        schoolSpotRatio: state.schoolSpotRatio
      };
      state.enableRandomSpot = true;
      if ((state.schoolSpotRatio || 1) >= 1) state.schoolSpotRatio = 0.3;
      t2Dim = 'hw';
      t2CheckMode = 'spot';
      t2PaperMode = 'corrected';
      setRoleAndView('teacher', 't2');
    } else if (stateId === 't2-student') {
      t2Dim = 'student';
      t2StuRange = '30d';
      t2StuFilter = 'all';
      t2PaperMode = 'corrected';
      setRoleAndView('teacher', 't2');
    } else if (stateId === 'tpaper') {
      const gradedStu = getOrderedTeacherStudents().find((s) => s.status === 'graded' && s.rounds && s.rounds.length > 0);
      if (gradedStu) tpStuId = gradedStu.id;
      tpVersion = 'corrected';
      setRoleAndView('teacher', 'tpaper');
    } else if (stateId === 's4') {
      setRoleAndView('student', 's4');
    } else if (stateId === 's6') {
      sHwIndex = 0;
      setRoleAndView('student', 's6');
    } else if (stateId === 'spaper') {
      sHwIndex = 0;
      spVersion = 'corrected';
      spPageIdx = 0;
      setRoleAndView('student', 'spaper');
    } else if (stateId === 's5') {
      sHwIndex = 0;
      s5Version = 'corrected';
      setRoleAndView('student', 's5');
    }
    syncProtoState();
  }

  window.PrototypeBridge = { enter: enterProtoState, getState: getProtoState };
  document.addEventListener('click', () => setTimeout(syncProtoState, 0), true);
  document.addEventListener('keydown', () => setTimeout(syncProtoState, 0), true);

  renderAll();
  syncProtoState();
})();
