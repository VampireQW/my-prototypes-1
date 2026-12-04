/* =========================================================
   移动端 App 交互逻辑（教师端 & 学生端）
   - 极简直白文案（去过度提示与系统术语）
   - 教师端：作业列表 → 学情详情（底部「订正审阅」进独立横屏 3 档审阅；订正 Tab 名单进纯查看原卷）
   - 学生端：覆盖全部订正状态（打回/已提交/已通过有评语/已通过无评语/待订正/满分/多轮/单面兜底），
            作业报告「原卷」进独立查看原卷，列表「作业本」进横屏电子作业本
   ========================================================= */
(function () {
  const S = window.V2Store;
  const $ = (id) => document.getElementById(id);

  let state = S.loadState();
  const qs = new URLSearchParams(window.location.search);

  let role = qs.get('role') === 'student' ? 'student' : 'teacher';
  let activeView = role === 'student' ? 's4' : 't1'; // t1 | t3 | t2 | tpaper | s4 | s6 | spaper | s5

  // 教师端状态
  let t1OnlyCorr = false;
  let t3Tab = 'dist'; // dist | rate | corr
  let t2FilterIdx = 0;
  const T2_FILTERS = [
    { id: 'all', label: '全部' },
    { id: 'pending', label: '待审阅' },
    { id: 'rejected', label: '已打回' },
    { id: 'passed', label: '已通过' },
    { id: 'unsubmitted', label: '未订正' }
  ];
  let t2StuId = '';
  let t2Mode = 'corrected';
  let t2HoldingInit = false;
  let t2ActiveWrongIdx = -1;

  let tpStuId = '';
  let tpVersion = 'initial';
  let tpLandscape = false;
  let tpBackTarget = 't3';

  // 学生端状态
  let demoStudentId = 's6';
  let s4Filter = 'all'; // all | rejected | unsubmitted | submitted | passed
  let s4FilterOpen = false;
  let sHwIndex = 0;
  let s6OnlyWrong = false;
  let spVersion = 'initial';
  let spRoundIdx = 0;
  let spLandscape = false;
  let spZoomed = false;
  let s5Version = 'initial';
  let s5ShowMark = true;
  let s5Zoomed = false;
  let s5DirFilter = 'all'; // all | corr | rejected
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
  document.addEventListener('visibilitychange', () => { if (!document.hidden) reloadFromStorage(); });

  function shortQ(q) {
    return String(q || '').replace(/^第/, '').replace(/题/, '');
  }

  function getOrderedTeacherStudents(filterId) {
    const order = { resubmit: 0, pending: 1, rejected: 2, passed: 3, unsubmitted: 4, exempt: 5, missing: 6 };
    return S.getScopeStudents(state)
      .filter((s) => {
        if (s.status === 'missing') return false;
        if (filterId) {
          if (s.status === 'exempt') return false;
          if (filterId === 'pending') return s.status === 'pending' || s.status === 'resubmit';
          if (filterId !== 'all') return s.status === filterId;
        }
        return true;
      })
      .sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9));
  }

  function getDemoStudent() {
    const cls6 = state.classes['高二(6)班'] || [];
    return cls6.find((s) => s.id === demoStudentId) || cls6[0];
  }

  // 覆盖学生端全部 6 种真实情况（第 1 条实时同步所选学生，其余 5 条覆盖所有边界状态）
  function getStudentHwItems(stu) {
    const scorePct = typeof stu.score === 'number' ? stu.score + '%' : '未交';
    const hasRounds = stu.rounds && stu.rounds.length > 0;
    const latest = hasRounds ? stu.rounds[stu.rounds.length - 1] : null;
    return [
      {
        id: 'hw4',
        title: '第一章 作业4 化学反应的热效应',
        time: '07-06 08:24:36',
        full: 100,
        scorePct,
        avgPct: '76.4%',
        status: stu.status,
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
        time: '06-18 10:23:38',
        full: 100,
        scorePct: '84%',
        avgPct: '79.2%',
        status: 'passed',
        rounds: [
          { round: 1, time: '06-19 08:10', img: 'assets/sheet-full-page-1.jpg', status: 'rejected', comment: '第11题配平漏写电荷' },
          { round: 2, time: '06-20 09:15', img: 'assets/sheet-full-page-1.jpg', status: 'passed', grade: '优秀订正', comment: '步骤规范，已掌握价态转化' }
        ],
        initialImg: 'assets/sheet-full-page-1-initial.jpg',
        corrImg: 'assets/sheet-full-page-1.jpg',
        latest: { round: 2, time: '06-20 09:15', img: 'assets/sheet-full-page-1.jpg', status: 'passed', grade: '优秀订正', comment: '步骤规范，已掌握价态转化' },
        partialFallback: true,
        wrongQuestions: [{ q: '第11题', reason: '离子方程式配平有误' }],
        live: false
      },
      {
        id: 'hw2',
        title: '第五章 作业2 硫酸 硫酸根离子的检验',
        time: '06-10 08:47:36',
        full: 93,
        scorePct: '68.8%',
        avgPct: '74.8%',
        status: 'pending',
        rounds: [
          { round: 1, time: '06-11 08:20', img: 'assets/sheet-full-page-1.jpg', status: 'pending', comment: '' }
        ],
        initialImg: 'assets/sheet-full-page-1-initial.jpg',
        corrImg: 'assets/sheet-full-page-1.jpg',
        latest: { round: 1, time: '06-11 08:20', img: 'assets/sheet-full-page-1.jpg', status: 'pending', comment: '' },
        partialFallback: false,
        wrongQuestions: [{ q: '第8题', reason: '除杂试剂顺序错误' }, { q: '第12题', reason: '实验现象遗漏' }],
        live: false
      },
      {
        id: 'hw_pass_plain',
        title: '第五章 笔记2 浓硫酸的特性',
        time: '06-05 16:40:12',
        full: 100,
        scorePct: '78%',
        avgPct: '81.0%',
        status: 'passed',
        rounds: [
          { round: 1, time: '06-06 08:05', img: 'assets/sheet-full-page-1.jpg', status: 'passed', grade: '订正合格', comment: '' }
        ],
        initialImg: 'assets/sheet-full-page-1-initial.jpg',
        corrImg: 'assets/sheet-full-page-1.jpg',
        latest: { round: 1, time: '06-06 08:05', img: 'assets/sheet-full-page-1.jpg', status: 'passed', grade: '订正合格', comment: '' },
        partialFallback: false,
        wrongQuestions: [{ q: '第6题', reason: '脱水性与吸水性混淆' }],
        live: false
      },
      {
        id: 'hw1',
        title: '第五章 作业1 硫和二氧化硫',
        time: '05-28 08:47:36',
        full: 100,
        scorePct: '54%',
        avgPct: '76.1%',
        status: 'unsubmitted',
        rounds: [],
        initialImg: 'assets/sheet-full-page-1-initial.jpg',
        corrImg: '',
        latest: null,
        partialFallback: false,
        wrongQuestions: [{ q: '第2题', reason: '氧化还原判断错误' }, { q: '第7题', reason: '方程式未配平' }, { q: '第12题', reason: '实验装置分析有误' }],
        live: false
      },
      {
        id: 'hw_full',
        title: '第五章 笔记1 自然界中的硫',
        time: '05-22 16:44:16',
        full: 100,
        scorePct: '100%',
        avgPct: '88.5%',
        status: 'exempt',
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

  function setRoleAndView(newRole, newView) {
    role = newRole;
    activeView = newView;
    $('t2RejectMask').hidden = true;
    $('tpStuSheetMask').hidden = true;
    $('s5DrawerMask').hidden = true;
    $('s5EvalPop').hidden = true;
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

    const navItems = role === 'teacher'
      ? [
          { id: 't1', label: '批阅列表', ori: '竖屏' },
          { id: 't3', label: '学情详情', ori: '竖屏' },
          { id: 't2', label: '订正审阅', ori: '横屏' },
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
    const cls6Stats = S.computeClassStats(state.classes['高二(6)班']);
    const cls6Anom = (state.anomaliesByScope['course:高二(6)班'] || []).length;
    const cls7Stats = S.computeClassStats(state.classes['高二(7)班']);
    const u0 = state.unlinkedAssignments[0];
    const u0Stats = S.computeClassStats(u0.students);

    const cards = [
      {
        scope: 'course', cls: '高二(6)班',
        title: '高二(6)班 第一章 作业4 化学反应的热效应',
        submitted: 14, missing: 1, rate: '100%', time: '09-28 09:31:53',
        corrSub: cls6Stats.submittedCorr, corrNeed: cls6Stats.need, anom: cls6Anom
      },
      {
        scope: 'course', cls: '高二(7)班',
        title: '高二(7)班 第一章 作业4 化学反应的热效应',
        submitted: 4, missing: 0, rate: '100%', time: '09-28 09:31:52',
        corrSub: cls7Stats.submittedCorr, corrNeed: cls7Stats.need, anom: 0
      },
      {
        scope: 'unlinked:' + u0.id, cls: u0.classesText,
        title: '高二(6)班 ' + u0.title,
        submitted: 4, missing: 0, rate: '100%', time: '09-26 18:10:20',
        corrSub: u0Stats.submittedCorr, corrNeed: u0Stats.need, anom: 0
      },
      {
        scope: 'demo-none', cls: '高二(6)班',
        title: '高二(6)班 课前小测 · 盖斯定律默写练习',
        submitted: 34, missing: 1, rate: '100%', time: '07-20 09:18:57',
        corrSub: 0, corrNeed: 0, anom: 0
      }
    ].filter((c) => !t1OnlyCorr || c.corrNeed > 0);

    $('t1FilterOnlyCorr').textContent = t1OnlyCorr ? '有订正 ✓' : '筛选';
    $('t1CardList').innerHTML = cards.map((c) => {
      const corrHtml = c.corrNeed > 0
        ? '<span class="t1-corr-stat">订正：' + c.corrSub + '/' + c.corrNeed + (c.anom ? '<span class="t1-anom-dot" title="有异常卷">!</span>' : '') + '</span>'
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
    const stats = S.computeClassStats(students);
    const scored = students.filter((s) => typeof s.score === 'number');
    const avg = scored.length ? (scored.reduce((a, b) => a + b.score, 0) / scored.length).toFixed(2) : '0.00';

    $('t3Title').textContent = activeU ? activeU.title : '第一章 作业4 化学反应的热效应';
    $('t3ClassSelect').value = state.teacherClass;
    $('t3ClassSelect').hidden = Boolean(activeU);
    $('t3SubmitSummary').textContent = '共' + students.length + '人，已交' + scored.length + '份';
    $('t3AvgScore').textContent = avg;
    $('t3SumCorr').textContent = '订正 ' + stats.submittedCorr + '/' + stats.need;
    $('t3CorrTabBtn').textContent = '订正情况(' + stats.submittedCorr + '/' + stats.need + ')';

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
        '<div class="t3-kpi-cell"><div class="t3-kpi-num amber">' + stats.pending + '</div><div class="t3-kpi-lbl">待审阅</div></div>' +
        '<div class="t3-kpi-cell"><div class="t3-kpi-num red">' + stats.rejected + '</div><div class="t3-kpi-lbl">已打回</div></div>' +
        '<div class="t3-kpi-cell"><div class="t3-kpi-num green">' + stats.passed + '</div><div class="t3-kpi-lbl">已通过</div></div>' +
        '<div class="t3-kpi-cell"><div class="t3-kpi-num">' + stats.unsubmitted + '</div><div class="t3-kpi-lbl">未订正</div></div>';

      const pending = students.filter((s) => s.status === 'resubmit' || s.status === 'pending');
      const rejected = students.filter((s) => s.status === 'rejected');
      const passed = students.filter((s) => s.status === 'passed');
      const unsub = students.filter((s) => s.status === 'unsubmitted');

      const groups = [
        { title: '待审阅', items: pending, cls: '', dot: true },
        { title: '已打回', items: rejected, cls: 'rejected', dot: false },
        { title: '已通过', items: passed, cls: '', dot: true },
        { title: '未订正', items: unsub, cls: 'muted', dot: false }
      ].filter((g) => g.items.length > 0);

      $('t3CorrRoster').innerHTML = groups.map((g) =>
        '<div>' +
          '<div class="t3-rgroup-hd"><b>' + g.title + '（' + g.items.length + '）</b></div>' +
          '<div class="t3-rchips">' +
            g.items.map((s) =>
              '<button type="button" class="t3-rchip ' + g.cls + '" data-t3-open-paper="' + s.id + '">' +
                (g.dot ? '<span class="t3-rdot ' + s.status + '"></span>' : '') +
                '<span>' + S.escHtml(s.name) + '</span>' +
              '</button>'
            ).join('') +
          '</div>' +
        '</div>'
      ).join('');
    }
  }

  /* ==================== 教师 App · 独立横屏审阅 ==================== */
  function renderT2() {
    const list = getOrderedTeacherStudents(T2_FILTERS[t2FilterIdx].id);
    $('t2FilterLabel').textContent = T2_FILTERS[t2FilterIdx].label + ' ' + list.length;

    if (!t2StuId || !list.some((s) => s.id === t2StuId)) {
      t2StuId = list[0] ? list[0].id : '';
      t2ActiveWrongIdx = -1;
    }

    const shortLabel = { resubmit: '已重订', pending: '待审阅', rejected: '已打回', passed: '已通过', unsubmitted: '未订正' };
    $('t2StuList').innerHTML = list.length ? list.map((s) =>
      '<div class="t2-stu-tile ' + (s.id === t2StuId ? 'active' : '') + '" data-t2-stu="' + s.id + '">' +
        '<div class="t2-stu-tile-top">' + S.escHtml(s.name) + '</div>' +
        '<div class="t2-stu-tile-bot ' + s.status + '">' + (shortLabel[s.status] || s.status) + '</div>' +
      '</div>'
    ).join('') : '<div style="padding:12px 4px;font-size:11px;color:#94a3b8;text-align:center;">无学生</div>';

    const stu = list.find((s) => s.id === t2StuId);
    if (!stu) {
      $('t2MetaScore').textContent = '—';
      $('t2MetaRound').textContent = '无学生';
      $('t2WrongChips').innerHTML = '';
      $('t2HlBox').hidden = true;
      $('t2CompareBox').hidden = true;
      $('t2SingleBox').hidden = true;
      $('t2FloatNote').hidden = false;
      $('t2FloatNote').textContent = '当前筛选下暂无学生';
      ['t2ExcBtn', 't2PassBtn', 't2BasicBtn', 't2RejectBtn', 't2NextBtn'].forEach((id) => { $(id).disabled = true; });
      return;
    }

    const hasRounds = stu.rounds && stu.rounds.length > 0;
    const latest = hasRounds ? stu.rounds[stu.rounds.length - 1] : null;
    $('t2MetaScore').textContent = (typeof stu.score === 'number' ? stu.score + '分' : '未交');
    $('t2MetaRound').textContent = hasRounds ? (shortLabel[stu.status] || '') : '未订正';

    document.querySelectorAll('[data-t2-mode]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-t2-mode') === (hasRounds ? t2Mode : 'corrected'));
    });
    const isCmp = t2Mode === 'compare' && hasRounds;
    $('t2SingleBox').hidden = isCmp;
    $('t2CompareBox').hidden = !isCmp;

    const showInit = t2HoldingInit || !hasRounds;
    $('t2MainImg').src = showInit ? stu.initialImg : latest.img;
    if (hasRounds) {
      $('t2CmpInitImg').src = stu.initialImg;
      $('t2CmpCorrImg').src = latest.img;
    }

    const note = $('t2FloatNote');
    if (t2HoldingInit) {
      note.hidden = false; note.textContent = '原卷';
    } else if (!hasRounds) {
      note.hidden = false; note.textContent = '未订正 · 当前为原卷';
    } else {
      note.hidden = true;
    }

    $('t2WrongChips').innerHTML = stu.wrongQuestions.map((wq, i) =>
      '<button type="button" class="t2-qchip ' + (t2ActiveWrongIdx === i ? 'active' : '') + '" data-t2-qidx="' + i + '">错 ' + S.escHtml(shortQ(wq.q)) + '</button>'
    ).join('');

    const hl = $('t2HlBox');
    if (t2ActiveWrongIdx >= 0 && stu.wrongQuestions[t2ActiveWrongIdx] && !isCmp) {
      const b = stu.wrongQuestions[t2ActiveWrongIdx].box;
      hl.hidden = false;
      hl.style.top = b.top + '%'; hl.style.left = b.left + '%';
      hl.style.width = b.width + '%'; hl.style.height = b.height + '%';
      requestAnimationFrame(() => hl.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' }));
    } else {
      hl.hidden = true;
    }

    ['t2ExcBtn', 't2PassBtn', 't2BasicBtn', 't2RejectBtn'].forEach((id) => { $(id).disabled = !hasRounds; });
    const idx = list.findIndex((s) => s.id === stu.id);
    $('t2NextBtn').disabled = idx < 0 || idx >= list.length - 1;
  }

  function t2PassWithGrade(gradeText) {
    const list = getOrderedTeacherStudents(T2_FILTERS[t2FilterIdx].id);
    const stu = list.find((s) => s.id === t2StuId);
    if (!stu || !stu.rounds.length) return;
    const latest = stu.rounds[stu.rounds.length - 1];
    stu.status = 'passed';
    stu.grade = gradeText;
    latest.status = 'passed';
    latest.grade = gradeText;
    latest.comment = gradeText === '优秀订正' ? '步骤规范，继续保持' : '';
    persist();
    toast('已通过（' + gradeText + '）');
    const nextPending = getOrderedTeacherStudents(T2_FILTERS[t2FilterIdx].id)
      .find((s) => s.id !== stu.id && (s.status === 'pending' || s.status === 'resubmit'));
    if (nextPending) { t2StuId = nextPending.id; t2ActiveWrongIdx = -1; }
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
    const scanDate = tpVersion === 'corrected' && latest ? ('订正时间: ' + latest.time) : '扫描日期: 昨天 18:40';
    $('tpMetaInfo').textContent = scanDate + ' · 学号: ' + stu.code;
    $('tpUnlinkBtn').hidden = tpVersion === 'corrected';

    const statusLabel = { resubmit: '已重订', pending: '已提交', rejected: '已打回', passed: '已通过', unsubmitted: '未订正', exempt: '满分' };
    $('tpStatusBadge').textContent = statusLabel[stu.status] || '';
    $('tpStatusBadge').className = 'tp-status-badge ' + stu.status;

    $('tpVerSeg').hidden = !hasCorr;
    document.querySelectorAll('[data-tp-ver]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-tp-ver') === tpVersion);
    });

    const fb = $('tpFeedbackStrip');
    if (tpVersion === 'corrected' && latest && latest.comment) {
      fb.hidden = false;
      fb.className = 'sp-feedback-strip ' + stu.status;
      fb.textContent = latest.comment;
    } else {
      fb.hidden = true;
    }

    $('tpMainImg').src = (tpVersion === 'corrected' && latest) ? latest.img : stu.initialImg;

    const idx = list.findIndex((s) => s.id === stu.id);
    $('tpPrevStuBtn').disabled = idx <= 0;
    $('tpNextStuBtn').disabled = idx < 0 || idx >= list.length - 1;

    $('tpStuSheetList').innerHTML = list.map((s) =>
      '<div class="tp-sheet-row ' + (s.id === stu.id ? 'active' : '') + '" data-tp-pick="' + s.id + '">' +
        '<span><b>' + S.escHtml(s.name) + '</b> <span style="color:#94a3b8;font-size:11px;">' + s.score + '分</span></span>' +
        '<span class="tp-status-badge ' + s.status + '">' + (statusLabel[s.status] || '') + '</span>' +
      '</div>'
    ).join('');
  }

  /* ==================== 学生 App · 首页作业列表 ==================== */
  function renderS4() {
    const stu = getDemoStudent();
    const items = getStudentHwItems(stu);
    const rejectedItems = items.filter((it) => it.status === 'rejected');
    $('s4RejectAlert').hidden = rejectedItems.length === 0;
    $('s4RejectAlertTxt').textContent = rejectedItems.length + ' 份作业订正被打回';

    const filterLabels = { all: '筛选', rejected: '订正打回', submitted: '已订正', passed: '订正通过' };
    $('s4FilterBtn').textContent = filterLabels[s4Filter] + (s4Filter === 'all' ? '' : ' ▾');
    $('s4FilterSheet').hidden = !s4FilterOpen;
    document.querySelectorAll('[data-s4-filter]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-s4-filter') === s4Filter);
    });

    // 仅在产生过订正记录后才展示明确主语的标签；未订正 / 满分均不打标签，避免满屏「待订正」
    const statusTagMap = {
      rejected: { cls: 'rejected', text: '订正打回' },
      resubmit: { cls: 'pending', text: '已订正' },
      pending: { cls: 'pending', text: '已订正' },
      passed: { cls: 'passed', text: '订正通过' }
    };

    const filtered = items
      .map((it, origIdx) => ({ it, origIdx }))
      .filter(({ it }) => {
        if (s4Filter === 'all') return true;
        if (s4Filter === 'submitted') return it.status === 'pending' || it.status === 'resubmit';
        return it.status === s4Filter;
      });

    $('s4HwList').innerHTML = filtered.length ? filtered.map(({ it, origIdx }) => {
      const tag = statusTagMap[it.status];
      return (
        '<div class="s4-item" data-s4-hw="' + origIdx + '">' +
          '<span class="s4-subj">化</span>' +
          '<div class="s4-mid">' +
            '<div class="s4-title">6 ' + S.escHtml(it.title) + '</div>' +
            '<div class="s4-meta">' +
              '<span>' + it.time + '</span>' +
              '<span>满分:' + it.full + '</span>' +
              (tag ? '<span class="s4-corr-tag ' + tag.cls + '">' + tag.text + '</span>' : '') +
            '</div>' +
          '</div>' +
          '<div class="s4-right">' +
            '<span class="s4-score-pill">' + it.scorePct + '</span>' +
          '</div>' +
        '</div>'
      );
    }).join('') : '<div class="s4-no-more">暂无对应作业</div>';
  }

  /* ==================== 学生 App · 作业报告详情（极简无过度提示） ==================== */
  function renderS6() {
    const stu = getDemoStudent();
    const items = getStudentHwItems(stu);
    const hw = items[sHwIndex] || items[0];
    $('s6Title').textContent = hw.title;
    $('s6SummaryText').textContent = '满分' + hw.full + '，得分率' + hw.scorePct + '，班级平均' + hw.avgPct;

    // 仅存在订正记录时展示订正卡片；未订正与满分均不展示，避免无效提示
    const card = $('s6CorrCard');
    if (hw.status === 'exempt' || hw.status === 'unsubmitted') {
      card.hidden = true;
    } else {
      card.hidden = false;
      card.className = 's6-corr-card ' + hw.status;
      if (hw.status === 'rejected') {
        const reasonHtml = hw.latest?.comment ? ('<span>' + S.escHtml(hw.latest.comment) + '</span>') : '';
        card.innerHTML =
          '<div><strong>订正已打回</strong>' + reasonHtml + '</div>' +
          '<button type="button" class="s6-corr-view-btn" id="s6OpenCorrPaperBtn">看订正卷</button>';
      } else if (hw.status === 'passed') {
        const gradePart = hw.latest?.grade ? (' · ' + S.escHtml(hw.latest.grade)) : '';
        const cmtHtml = hw.latest?.comment ? ('<span>' + S.escHtml(hw.latest.comment) + '</span>') : '';
        card.innerHTML =
          '<div><strong>订正已通过' + gradePart + '</strong>' + cmtHtml + '</div>' +
          '<button type="button" class="s6-corr-view-btn" id="s6OpenCorrPaperBtn">看订正卷</button>';
      } else {
        card.innerHTML =
          '<div><strong style="margin:0;">已订正</strong></div>' +
          '<button type="button" class="s6-corr-view-btn" id="s6OpenCorrPaperBtn">看订正卷</button>';
      }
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

  /* ==================== 学生 App · 查看原卷（新 p2，含多轮切换与缩放） ==================== */
  function renderSPaper() {
    const stu = getDemoStudent();
    const items = getStudentHwItems(stu);
    const hw = items[sHwIndex] || items[0];
    const rounds = hw.rounds || [];
    const hasCorr = rounds.length > 0;
    if (!hasCorr && spVersion === 'corrected') spVersion = 'initial';
    if (spRoundIdx >= rounds.length) spRoundIdx = Math.max(0, rounds.length - 1);
    const activeRound = hasCorr ? rounds[spRoundIdx] : null;

    $('spVerBar').hidden = !hasCorr;
    if (hasCorr) {
      document.querySelectorAll('[data-sp-ver]').forEach((b) => {
        b.classList.toggle('active', b.getAttribute('data-sp-ver') === spVersion);
      });
      const stTxt = { passed: '订正通过', rejected: '订正打回', pending: '已订正', resubmit: '已订正' };
      const stKey = activeRound ? activeRound.status : hw.status;
      $('spStatusBadge').textContent = stTxt[stKey] || stTxt[hw.status] || '';
      $('spStatusBadge').className = 'tp-status-badge ' + (stKey || hw.status);

      const roundSeg = $('spRoundSeg');
      if (spVersion === 'corrected' && rounds.length > 1) {
        roundSeg.hidden = false;
        roundSeg.innerHTML = rounds.map((r, i) =>
          '<button type="button" class="sp-rbtn ' + (i === spRoundIdx ? 'active' : '') + '" data-sp-round="' + i + '">第' + r.round + '轮</button>'
        ).join('');
      } else {
        roundSeg.hidden = true;
      }
    }

    const fb = $('spFeedbackStrip');
    if (hasCorr && spVersion === 'corrected' && activeRound && activeRound.comment) {
      fb.hidden = false;
      fb.className = 'sp-feedback-strip ' + activeRound.status;
      fb.textContent = activeRound.comment;
    } else {
      fb.hidden = true;
    }

    $('spMainImg').src = (spVersion === 'corrected' && activeRound) ? activeRound.img : hw.initialImg;
    $('spImgWrap').classList.toggle('zoomed', spZoomed);
  }

  /* ==================== 学生 App · 横屏木纹电子作业本（p5） ==================== */
  function renderS5() {
    const stu = getDemoStudent();
    const items = getStudentHwItems(stu);
    const hw = items[sHwIndex] || items[0];
    const hasCorr = Boolean(hw.corrImg);
    if (!hasCorr && s5Version === 'corrected') s5Version = 'initial';

    $('s5HeaderInfo').textContent = hw.title.slice(0, 12) + '… | 得分率:' + hw.scorePct + ' | 班级平均:' + hw.avgPct;

    const pill = $('s5CorrPill');
    const pillLabel = { passed: '订正通过 ▾', rejected: '订正打回 ▾', pending: '已订正 ▾', resubmit: '已订正 ▾' };
    if (pillLabel[hw.status]) {
      pill.hidden = false;
      pill.className = 's5-corr-pill ' + hw.status;
      pill.textContent = pillLabel[hw.status];
    } else {
      pill.hidden = true;
      $('s5EvalPop').hidden = true;
    }

    const isCorr = s5Version === 'corrected' && hasCorr;
    $('s5BookLeftImg').src = isCorr ? hw.corrImg : hw.initialImg;
    $('s5BookRightImg').src = (isCorr && !hw.partialFallback) ? hw.corrImg : hw.initialImg;
    $('s5FallbackTag').hidden = !(isCorr && hw.partialFallback);
    $('s5Desk').classList.toggle('zoomed', s5Zoomed);
    $('s5Book').classList.toggle('zoomed', s5Zoomed);

    $('s5VerSeg').hidden = !hasCorr;
    document.querySelectorAll('[data-s5-ver]').forEach((b) => {
      const v = b.getAttribute('data-s5-ver');
      b.classList.toggle('active', v === s5Version);
      b.classList.toggle('corr', v === 'corrected' && s5Version === 'corrected');
    });
    // 切到订正卷时直接隐藏「批阅痕迹」按钮，不写技术解释废话
    $('s5MarkBtn').hidden = isCorr;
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
        if (s5DirFilter === 'rejected') return it.status === 'rejected';
        return true;
      });
    const tagMap = { rejected: '订正打回', passed: '订正通过', pending: '已订正', resubmit: '已订正' };
    $('s5DrawerList').innerHTML = dirItems.length ? dirItems.map(({ it, origIdx }) =>
      '<div class="s5-drawer-item ' + (origIdx === sHwIndex ? 'active' : '') + '" data-s5-pick="' + origIdx + '">' +
        '<b>' + S.escHtml(it.title) + '</b>' +
        '<span style="color:#64748b;font-size:11px;">得分率 ' + it.scorePct + (tagMap[it.status] ? (' · ' + tagMap[it.status]) : '') + '</span>' +
      '</div>'
    ).join('') : '<div style="text-align:center;color:#94a3b8;font-size:12px;padding:18px 0;">暂无匹配作业</div>';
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
  $('t3GoReviewBtn').addEventListener('click', () => {
    t2StuId = ''; t2FilterIdx = 0;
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

  // 教师 App 独立横屏审阅
  $('t2BackBtn').addEventListener('click', () => setRoleAndView('teacher', 't3'));
  $('t2CycleFilter').addEventListener('click', () => {
    t2FilterIdx = (t2FilterIdx + 1) % T2_FILTERS.length;
    t2StuId = '';
    renderT2();
  });
  $('t2StuList').addEventListener('click', (e) => {
    const tile = e.target.closest('[data-t2-stu]');
    if (!tile) return;
    t2StuId = tile.getAttribute('data-t2-stu');
    t2ActiveWrongIdx = -1;
    t2HoldingInit = false;
    renderT2();
  });
  document.querySelectorAll('[data-t2-mode]').forEach((b) => {
    b.addEventListener('click', () => { t2Mode = b.getAttribute('data-t2-mode'); renderT2(); });
  });
  const holdInit = $('t2HoldInitBtn');
  const startHold = () => { t2Mode = 'corrected'; t2HoldingInit = true; holdInit.classList.add('active'); renderT2(); };
  const endHold = () => { if (!t2HoldingInit) return; t2HoldingInit = false; holdInit.classList.remove('active'); renderT2(); };
  holdInit.addEventListener('mousedown', startHold);
  holdInit.addEventListener('touchstart', startHold, { passive: true });
  window.addEventListener('mouseup', endHold);
  window.addEventListener('touchend', endHold);

  $('t2WrongChips').addEventListener('click', (e) => {
    const c = e.target.closest('[data-t2-qidx]');
    if (!c) return;
    const idx = Number(c.getAttribute('data-t2-qidx'));
    t2ActiveWrongIdx = t2ActiveWrongIdx === idx ? -1 : idx;
    if (t2Mode === 'compare') t2Mode = 'corrected';
    renderT2();
  });
  $('t2ExcBtn').addEventListener('click', () => t2PassWithGrade('优秀订正'));
  $('t2PassBtn').addEventListener('click', () => t2PassWithGrade('订正合格'));
  $('t2BasicBtn').addEventListener('click', () => t2PassWithGrade('基本完成'));
  $('t2NextBtn').addEventListener('click', () => {
    const list = getOrderedTeacherStudents(T2_FILTERS[t2FilterIdx].id);
    const idx = list.findIndex((s) => s.id === t2StuId);
    if (idx >= 0 && idx < list.length - 1) { t2StuId = list[idx + 1].id; t2ActiveWrongIdx = -1; renderT2(); }
  });
  $('t2RejectBtn').addEventListener('click', () => { $('t2RejectMask').hidden = false; });
  $('t2RejectClose').addEventListener('click', () => { $('t2RejectMask').hidden = true; });
  $('t2RejectCancel').addEventListener('click', () => { $('t2RejectMask').hidden = true; });
  $('t2RejectConfirm').addEventListener('click', () => {
    const reasons = Array.from(document.querySelectorAll('#t2RejectReasons input:checked')).map((i) => i.value);
    if (!reasons.length) { toast('请至少勾选一项打回原因'); return; }
    const stu = getOrderedTeacherStudents(T2_FILTERS[t2FilterIdx].id).find((s) => s.id === t2StuId);
    if (!stu || !stu.rounds.length) return;
    const latest = stu.rounds[stu.rounds.length - 1];
    const note = $('t2RejectNote').value.trim();
    stu.status = 'rejected';
    latest.status = 'rejected';
    latest.comment = reasons.join('、') + (note ? '；' + note : '');
    document.querySelectorAll('#t2RejectReasons input').forEach((i) => { i.checked = false; });
    $('t2RejectNote').value = '';
    $('t2RejectMask').hidden = true;
    persist();
    toast('已打回重订');
    const nextPending = getOrderedTeacherStudents(T2_FILTERS[t2FilterIdx].id)
      .find((s) => s.id !== stu.id && (s.status === 'pending' || s.status === 'resubmit'));
    if (nextPending) { t2StuId = nextPending.id; t2ActiveWrongIdx = -1; }
    renderAll();
  });

  // 教师 App 纯查看原卷
  $('tpBackBtn').addEventListener('click', () => { tpLandscape = false; setRoleAndView('teacher', tpBackTarget); });
  $('tpUnlinkBtn').addEventListener('click', () => toast('原「取消挂接」功能保持不变'));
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
  $('tpStuPickerBtn').addEventListener('click', () => { $('tpStuSheetMask').hidden = false; });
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
  $('s4RejectAlert').addEventListener('click', () => {
    const items = getStudentHwItems(getDemoStudent());
    const idx = items.findIndex((it) => it.status === 'rejected');
    sHwIndex = idx >= 0 ? idx : 0;
    setRoleAndView('student', 's6');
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
    spVersion = 'initial'; spLandscape = false; spZoomed = false;
    setRoleAndView('student', 'spaper');
  });
  $('s6CorrCard').addEventListener('click', (e) => {
    if (e.target.closest('#s6OpenCorrPaperBtn')) {
      const hw = getStudentHwItems(getDemoStudent())[sHwIndex] || getStudentHwItems(getDemoStudent())[0];
      spVersion = 'corrected';
      spRoundIdx = Math.max(0, (hw.rounds?.length || 1) - 1);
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

  // 学生 App 查看原卷（新 p2）
  $('spBackBtn').addEventListener('click', () => { spLandscape = false; spZoomed = false; setRoleAndView('student', 's6'); });
  document.querySelectorAll('[data-sp-ver]').forEach((b) => {
    b.addEventListener('click', () => {
      spVersion = b.getAttribute('data-sp-ver');
      if (spVersion === 'corrected') {
        const hw = getStudentHwItems(getDemoStudent())[sHwIndex] || getStudentHwItems(getDemoStudent())[0];
        spRoundIdx = Math.max(0, (hw.rounds?.length || 1) - 1);
      }
      renderSPaper();
    });
  });
  $('spRoundSeg').addEventListener('click', (e) => {
    const b = e.target.closest('[data-sp-round]');
    if (!b) return;
    spRoundIdx = Number(b.getAttribute('data-sp-round'));
    renderSPaper();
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
    const stMap = { passed: '订正已通过', rejected: '订正已打回', pending: '订正已提交', resubmit: '已重新提交订正' };
    const title = (stMap[hw.status] || '订正状态') + (hw.latest?.grade ? (' · ' + hw.latest.grade) : '');
    pop.hidden = false;
    pop.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">' +
        '<b>' + S.escHtml(title) + '</b>' +
        '<span style="font-size:11px;color:#64748b;">' + S.escHtml(hw.latest?.time || '') + '</span>' +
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

  renderAll();
})();
