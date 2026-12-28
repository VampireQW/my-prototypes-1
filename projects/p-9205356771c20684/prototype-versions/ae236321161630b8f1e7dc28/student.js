/* =========================================================
   学生端 · 作业列表与新版作业报告逻辑 — 最终版（A/B/C/D + 批阅痕迹）
   ========================================================= */
(function () {
  const S = window.V2Store;
  const $ = (id) => document.getElementById(id);
  const qs = new URLSearchParams(window.location.search);
  const isEmbed = qs.get('embed') === '1';
  if (isEmbed) document.body.classList.add('is-embed');

  let state = S.loadState();
  let currentStudentId = 's7'; // 默认刘思琪（订正 A · 全部订正）
  let activeView = 'list';     // list | report
  let listTab = 'all';         // all | attention
  let searchKw = '';
  let activeHwId = 'hw_live';
  let activeReportTab = 'answers'; // answers | repractice | micro | correction

  const viewer = {
    mode: 'corrected', // corrected | initial | compare
    pageIndex: 0,      // 0 | 1
    showMarks: true,
    fit: 'fit',        // fit | fill
    zoom: 1,
    rotate: 0
  };
  let modalHw = null;
  let modalImgMode = 'corrected';
  let modalPageIndex = 0;
  let explainFlags = {};

  let toastTimer = null;
  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2300);
  }

  window.addEventListener('storage', (e) => {
    if (e.key === S.STORE_KEY) {
      state = S.loadState();
      renderAll();
      toast('教师端订正等级与评语已实时同步');
    }
  });
  window.addEventListener('message', (e) => {
    if (e.data && e.data.type === 'duxue-corr-v2-sync') {
      state = (e.data.state && e.data.state.classes) ? e.data.state : S.loadState();
      renderAll();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      state = S.loadState();
      renderAll();
    }
  });

  function getLiveStudent() {
    const cls6 = state.classes['高二(6)班'] || [];
    return cls6.find((s) => s.id === currentStudentId) || cls6[0];
  }

  function buildStudentHomeworkList() {
    const stu = getLiveStudent();
    const latest = stu.rounds && stu.rounds[stu.rounds.length - 1];

    let liveStatus = 'none';
    let liveGrade = null;
    if (stu.status === 'graded' && stu.gradeLevel) {
      liveGrade = stu.gradeLevel;
      liveStatus = 'grade-' + stu.gradeLevel.toLowerCase();
    } else if (stu.status === 'pending') {
      liveStatus = 'submitted';
    }

    return [
      {
        id: 'hw_live',
        subject: '化学',
        title: '第一章 作业4 化学反应的热效应',
        time: '2026-12-07 18:40',
        fullScore: 100,
        scoreVal: typeof stu.score === 'number' ? stu.score : 80,
        scoreRate: typeof stu.score === 'number' ? stu.score + '%' : '-',
        classAvgRate: '76.4%',
        corrStatus: liveStatus,
        gradeLevel: liveGrade,
        comment: (latest && latest.comment) || '',
        initialImg: stu.initialImg || 'assets/sheet-full-page-1-initial.jpg',
        rounds: stu.rounds || [],
        wrongNos: stu.wrongQuestions.map((w) => parseInt(w.q.replace(/^第/, ''), 10)).filter((n) => !Number.isNaN(n)),
        isLive: true
      },
      {
        id: 'hw_2',
        subject: '化学',
        title: '第五章 作业3 不同价态含硫物质的转化',
        time: '2026-11-26 08:25',
        fullScore: 100,
        scoreVal: 84,
        scoreRate: '84%',
        classAvgRate: '78.2%',
        corrStatus: 'grade-a',
        gradeLevel: 'A',
        comment: '订正认真，过程完整；红笔留痕清晰。',
        initialImg: 'assets/sheet-full-page-1-initial.jpg',
        rounds: [{ round: 1, time: '2026-11-27 09:10', img: 'assets/sheet-full-page-1.jpg', gradeLevel: 'A', comment: '订正认真，过程完整；红笔留痕清晰。' }],
        wrongNos: [4, 12]
      },
      {
        id: 'hw_3',
        subject: '化学',
        title: '第五章 笔记2 第一节 课时2 硫酸 硫酸根离子的检验',
        time: '2026-11-22 11:07',
        fullScore: '-',
        scoreVal: 78,
        scoreRate: '77.78%',
        classAvgRate: '81.5%',
        corrStatus: 'none',
        gradeLevel: null,
        comment: '',
        initialImg: 'assets/sheet-full-page-1-initial.jpg',
        rounds: [],
        wrongNos: [5, 7]
      },
      {
        id: 'hw_4',
        subject: '化学',
        title: '第五章 作业2 硫酸 硫酸根离子的检验',
        time: '2026-11-20 10:23',
        fullScore: 93,
        scoreVal: 47,
        scoreRate: '50.54%',
        classAvgRate: '68.4%',
        corrStatus: 'grade-c',
        gradeLevel: 'C',
        comment: '漏订部分错题；订正过程缺失。',
        initialImg: 'assets/sheet-full-page-1-initial.jpg',
        rounds: [{ round: 1, time: '2026-11-21 17:30', img: 'assets/sheet-full-page-1.jpg', gradeLevel: 'C', comment: '漏订部分错题；订正过程缺失。' }],
        wrongNos: [2, 4, 5, 7, 12, 13]
      },
      {
        id: 'hw_5',
        subject: '化学',
        title: '第五章 笔记1 第一节 课时1 硫和二氧化硫',
        time: '2026-11-15 16:44',
        fullScore: '-',
        scoreVal: 90,
        scoreRate: '90%',
        classAvgRate: '88.1%',
        corrStatus: 'none',
        gradeLevel: null,
        comment: '',
        initialImg: 'assets/sheet-full-page-1-initial.jpg',
        rounds: [],
        wrongNos: [9]
      },
      {
        id: 'hw_6',
        subject: '化学',
        title: '第五章 作业1 硫和二氧化硫',
        time: '2026-11-12 08:47',
        fullScore: 100,
        scoreVal: 54,
        scoreRate: '54%',
        classAvgRate: '76.15%',
        corrStatus: 'submitted',
        gradeLevel: null,
        comment: '',
        initialImg: 'assets/sheet-full-page-1-initial.jpg',
        rounds: [{ round: 1, time: '2026-11-13 18:10', img: 'assets/sheet-full-page-1.jpg', gradeLevel: null, comment: '' }],
        wrongNos: [2, 4, 5, 7, 12, 13]
      }
    ];
  }

  function corrBadgeInfo(hw) {
    if (hw.gradeLevel && S.GRADE_META[hw.gradeLevel]) {
      const gm = S.GRADE_META[hw.gradeLevel];
      return {
        label: '订正 ' + gm.level,
        fullLabel: '订正等级：' + gm.level,
        cls: 'grade-' + gm.level.toLowerCase()
      };
    }
    if (hw.corrStatus === 'submitted') {
      return { label: '已订正', fullLabel: '已订正', cls: 'submitted' };
    }
    return null;
  }

  function isAttention(hw) {
    return hw.gradeLevel === 'C' || hw.gradeLevel === 'D';
  }

  function getHwPages(hw) {
    const latest = hw.rounds && hw.rounds[hw.rounds.length - 1];
    return [
      { no: 1, initial: hw.initialImg || 'assets/sheet-full-page-1-initial.jpg', corrected: latest ? latest.img : '', markType: 1 },
      { no: 2, initial: 'assets/sheet-full-page-2-initial.jpg', corrected: latest ? 'assets/sheet-full-page-2.jpg' : '', markType: 2 }
    ];
  }

  function buildMarksSvg(hw, show, markType) {
    const enabled = typeof show === 'boolean' ? show : viewer.showMarks;
    if (!enabled) return '';
    if (markType === 2) {
      return (
        '<g fill="none" stroke="#ef4444" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.7">' +
          '<path d="M565 180 L576 192 L598 164"/>' +
          '<path d="M565 480 L576 492 L598 464"/>' +
          '<path d="M565 770 L576 782 L598 754"/>' +
        '</g>'
      );
    }
    const wrongSet = new Set(hw.wrongNos || []);
    const marks = [
      { no: 9, x: 258, y: 205 },
      { no: 10, x: 258, y: 392 },
      { no: 11, x: 258, y: 632 },
      { no: 12, x: 258, y: 805 },
      { no: 13, x: 598, y: 128 },
      { no: 14, x: 598, y: 545 }
    ];
    return (
      '<g opacity="0.88">' +
        '<text x="546" y="64" fill="#ef4444" font-size="40" font-weight="800" font-family="Georgia,serif">' + hw.scoreVal + '</text>' +
        '<path d="M538 74 L612 72 M542 82 L606 80" stroke="#ef4444" stroke-width="3" stroke-linecap="round"/>' +
      '</g>' +
      marks.map((m) => wrongSet.has(m.no)
        ? '<g stroke="#ef4444" stroke-width="5.5" stroke-linecap="round" opacity="0.82"><line x1="' + (m.x - 13) + '" y1="' + (m.y - 13) + '" x2="' + (m.x + 13) + '" y2="' + (m.y + 13) + '"/><line x1="' + (m.x + 13) + '" y1="' + (m.y - 13) + '" x2="' + (m.x - 13) + '" y2="' + (m.y + 13) + '"/></g>'
        : '<path d="M' + (m.x - 14) + ' ' + (m.y + 2) + ' L' + (m.x - 4) + ' ' + (m.y + 13) + ' L' + (m.x + 16) + ' ' + (m.y - 12) + '" fill="none" stroke="#ef4444" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.72"/>'
      ).join('')
    );
  }

  function getActiveHw() {
    const list = buildStudentHomeworkList();
    return list.find((h) => h.id === activeHwId) || list[0];
  }

  function syncDemoStudentOptions() {
    const sel = $('demoStudentSelect');
    if (!sel) return;
    const cls6 = (state.classes && state.classes['高二(6)班']) || [];
    ['s7', 's9', 's5', 's6', 's1', 's10', 's13'].forEach((sid, idx) => {
      const stu = cls6.find((s) => s.id === sid);
      if (stu && sel.options[idx]) sel.options[idx].textContent = S.formatStudentDemoLabel(stu);
    });
    sel.value = currentStudentId;
  }

  function renderAll() {
    syncDemoStudentOptions();
    const stu = getLiveStudent();
    $('stuHeaderName').textContent = stu.name + ' · 高二(6)班';
    $('stuHeaderAvatar').textContent = stu.name.slice(0, 1);

    $('stuListView').hidden = activeView !== 'list';
    $('stuReportView').hidden = activeView !== 'report';
    if ($('stuDemoSwitchWrap')) $('stuDemoSwitchWrap').hidden = activeView === 'list';

    renderListView();
    if (activeView === 'report') renderReportView();
  }

  /* ================= 视图 1：作业列表 ================= */
  function renderListView() {
    const all = buildStudentHomeworkList();

    document.querySelectorAll('.stu-ltab').forEach((t) => {
      t.classList.toggle('active', t.getAttribute('data-list-tab') === listTab);
    });

    const kw = searchKw.trim();
    const rows = all.filter((h) => {
      if (kw && !h.title.includes(kw)) return false;
      return true;
    });

    const showCorrCol = rows.some((h) => Boolean(corrBadgeInfo(h)));
    if ($('stuCorrColTh')) $('stuCorrColTh').hidden = !showCorrCol;

    $('stuPagerInfo').textContent = '第1-' + rows.length + '项，共' + rows.length + '项';
    $('stuHwTbody').innerHTML = rows.length ? rows.map((h, i) => {
      const badge = corrBadgeInfo(h);
      let statusCell = '<span class="stu-corr-dash">-</span>';
      if (badge) {
        const tip = h.comment ? (badge.fullLabel + '：' + h.comment) : badge.fullLabel;
        statusCell = '<span class="stu-corr-badge ' + badge.cls + '" title="' + S.escHtml(tip) + '" data-open-corr-report="' + h.id + '">' + badge.label + '</span>';
      }

      return (
        '<tr>' +
          '<td>' + (i + 1) + '</td>' +
          '<td>' + h.subject + '</td>' +
          '<td>' + S.escHtml(h.title) + '</td>' +
          '<td>' + h.time + '</td>' +
          '<td>' + h.fullScore + '</td>' +
          '<td>' + h.scoreRate + '</td>' +
          (showCorrCol ? ('<td>' + statusCell + '</td>') : '') +
          '<td>' +
            '<button type="button" class="stu-op-link" data-open-report="' + h.id + '">查看报告</button>' +
            '<button type="button" class="stu-op-link" data-open-sheet="' + h.id + '">查看原卷</button>' +
          '</td>' +
        '</tr>'
      );
    }).join('') : '<tr><td colspan="' + (showCorrCol ? 8 : 7) + '" style="text-align:center;padding:28px;color:#8a94ab;">暂无匹配作业</td></tr>';
  }

  /* ================= 视图 2：新版作业报告 ================= */
  function openReport(hwId, tab) {
    activeHwId = hwId;
    const hw = getActiveHw();
    const hasCorr = hw.rounds && hw.rounds.length > 0;
    activeReportTab = (tab === 'correction' && hasCorr) ? 'correction' : (tab || 'answers');
    viewer.mode = 'corrected';
    viewer.pageIndex = 0;
    viewer.fit = 'fit';
    viewer.zoom = 1;
    viewer.rotate = 0;
    activeView = 'report';
    renderAll();
  }

  function renderReportView() {
    const hw = getActiveHw();
    const hasCorr = hw.rounds && hw.rounds.length > 0;

    $('srHwTitle').textContent = hw.title;
    $('srCorrTabBtn').hidden = !hasCorr;
    $('srCorrTabDot').hidden = !isAttention(hw);

    if (activeReportTab === 'correction' && !hasCorr) activeReportTab = 'answers';

    document.querySelectorAll('.sr-tab').forEach((t) => {
      t.classList.toggle('active', t.getAttribute('data-sr-tab') === activeReportTab);
    });

    $('srTabAnswers').hidden = activeReportTab !== 'answers';
    $('srTabPlaceholder').hidden = activeReportTab !== 'repractice' && activeReportTab !== 'micro';
    $('srTabCorrection').hidden = activeReportTab !== 'correction';

    if (activeReportTab === 'answers') renderAnswersTab(hw, hasCorr);
    if (activeReportTab === 'correction') renderCorrectionTab(hw);
  }

  function renderAnswersTab(hw, hasCorr) {
    $('srSummaryStats').innerHTML =
      '<span>作业满分：<b>' + hw.fullScore + '</b></span>' +
      '<span>得分率：<b class="purple">' + hw.scoreRate + '</b></span>' +
      '<span>班级平均得分率：<b class="purple">' + hw.classAvgRate + '</b></span>';

    const banner = $('srCorrBanner');
    const badge = corrBadgeInfo(hw);
    if (hasCorr && badge && (hw.gradeLevel || hw.comment)) {
      banner.hidden = false;
      banner.className = 'sr-corr-banner ' + badge.cls;
      $('srCorrBannerText').innerHTML =
        '<b>' + S.escHtml(badge.fullLabel) + '</b>' +
        (hw.comment ? '<span>老师评语：' + S.escHtml(hw.comment) + '</span>' : '');
    } else {
      banner.hidden = true;
    }

    const totalQ = 14;
    let qGridHtml = '';
    for (let n = 1; n <= totalQ; n++) {
      const isWrong = hw.wrongNos.includes(n);
      qGridHtml += '<button type="button" class="sr-qbox ' + (isWrong ? 'wrong' : '') + '" data-scroll-q="' + n + '">' + n + '</button>';
    }
    $('srQGrid').innerHTML = qGridHtml;

    const demoQuestions = [
      {
        no: 1, type: '选择题', full: 6, classRate: '96.97%', gradeRate: '94.74%', similar: 6,
        stem: '下列反应的化学方程式不正确的是',
        options: ['A. S + Fe △ FeS', 'B. S + H₂ △ H₂S', 'C. S + Cu △ CuS', 'D. S + O₂ 点燃 SO₂']
      },
      {
        no: 9, type: '选择题', full: 6, classRate: '64.30%', gradeRate: '71.20%', similar: 10,
        stem: '已知环丙烷(g)的燃烧热 ΔH = −2092 kJ·mol⁻¹，丙烷(g)的燃烧热 ΔH = −2220 kJ·mol⁻¹，1 mol 液态水蒸发为气态水 ΔH = +44 kJ·mol⁻¹，则 2 mol 氢气完全燃烧生成气态水的 ΔH 为',
        options: ['A. −658', 'B. −482', 'C. −329', 'D. −285']
      },
      {
        no: 13, type: '填空计算题', full: 7, classRate: '52.80%', gradeRate: '58.60%', similar: 8,
        stem: '（1）实验测得 5 g 甲醇(CH₃OH)液体在氧气中充分燃烧生成二氧化碳气体和液态水时释放出 113.5 kJ 的热量，写出表示甲醇燃烧热的热化学方程式；（2）根据键能表求 x 的代数表达式。',
        options: []
      },
      {
        no: 14, type: '拓展培优练', full: 9, classRate: '61.50%', gradeRate: '66.00%', similar: 5,
        stem: '（1）根据丙烷合成能量变化图判断 ①ΔH 与 0 的大小关系、②用 ΔH₁/ΔH₂/ΔH₃ 表示 ΔH；（2）已知白磷燃烧热为 2982 kJ·mol⁻¹ 及键能表，求 P=O 键能 x。',
        options: []
      }
    ];

    $('srQCards').innerHTML = demoQuestions.map((q) => {
      const isWrong = hw.wrongNos.includes(q.no);
      const myRate = isWrong ? '0%' : '100%';
      const needExplain = Boolean(explainFlags[hw.id + '_' + q.no]);
      return (
        '<article class="sr-qcard" id="srQCard_' + q.no + '">' +
          '<div class="sr-qcard-hd"><span class="sr-qpill">第' + q.no + '题（' + q.type + '）</span></div>' +
          '<div class="sr-qcard-bd">' +
            '<div>' + q.stem + '</div>' +
            (q.options.length ? '<div class="sr-qopts">' + q.options.map((o) => '<span>' + o + '</span>').join('') + '</div>' : '') +
          '</div>' +
          '<div class="sr-qcard-ft">' +
            '<div class="sr-qmeta">' +
              '<span>我的得分率：<b class="' + (isWrong ? 'low' : '') + '">' + myRate + '</b></span>' +
              '<span>满分：<b>' + q.full + '</b></span>' +
              '<span>班级得分率：<b>' + q.classRate + '</b></span>' +
              '<span>年级得分率：<b>' + q.gradeRate + '</b></span>' +
              '<span class="sr-explain-toggle ' + (needExplain ? 'on' : '') + '" data-toggle-explain="' + q.no + '">' +
                '<span>讲解情况：' + (needExplain ? '需要讲解' : '不需讲解') + '</span><i class="sr-switch"></i>' +
              '</span>' +
            '</div>' +
            '<div class="sr-qacts">' +
              '<button type="button" class="sr-qact-btn" data-open-sheet="' + hw.id + '">▤ 我的作答</button>' +
              '<button type="button" class="sr-qact-btn" data-demo-toast="进入第' + q.no + '题类题加练">⊕ 类题加练(' + q.similar + ')</button>' +
            '</div>' +
          '</div>' +
        '</article>'
      );
    }).join('');
  }

  function renderCorrectionTab(hw) {
    const latest = hw.rounds[hw.rounds.length - 1];
    const badge = corrBadgeInfo(hw) || { label: '已订正', fullLabel: '已订正', cls: 'submitted' };

    $('srCorrStatusBadge').textContent = badge.label;
    $('srCorrStatusBadge').className = 'stu-corr-badge ' + badge.cls;

    const cmtEl = $('srCorrComment');
    const wrapEl = $('srCorrBadgeWrap');
    if (latest.comment) {
      cmtEl.hidden = false;
      cmtEl.textContent = '老师评语：' + latest.comment;
      if (wrapEl) wrapEl.classList.add('has-cmt');
    } else {
      cmtEl.hidden = true;
      if (wrapEl) wrapEl.classList.remove('has-cmt');
    }

    const mBtn = $('srMarksToggle');
    mBtn.classList.toggle('on', viewer.showMarks);
    mBtn.setAttribute('aria-checked', String(viewer.showMarks));

    renderViewerCanvas(hw, latest);
  }

  function renderViewerCanvas(hw, latest) {
    document.querySelectorAll('[data-stu-img]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-stu-img') === viewer.mode);
    });

    const pages = getHwPages(hw);
    viewer.pageIndex = Math.max(0, Math.min(viewer.pageIndex, pages.length - 1));
    const curPg = pages[viewer.pageIndex];
    const vb = curPg.markType === 1 ? '0 0 667 1024' : '0 0 667 1044';

    document.querySelectorAll('#srAbGroup [data-sr-ab]').forEach((b) => {
      b.classList.toggle('active', Number(b.getAttribute('data-sr-ab')) === viewer.pageIndex);
    });
    $('srPrevPageBtn').disabled = viewer.pageIndex <= 0;
    $('srNextPageBtn').disabled = viewer.pageIndex >= pages.length - 1;

    const stage = $('srViewerStage');
    stage.classList.toggle('fit-page', viewer.fit === 'fit');
    stage.classList.toggle('fill-width', viewer.fit === 'fill');
    $('srFitBtn').classList.toggle('active', viewer.fit === 'fit' && viewer.zoom === 1);
    $('srFillBtn').classList.toggle('active', viewer.fit === 'fill' && viewer.zoom === 1);

    const isCompare = viewer.mode === 'compare';
    $('srViewerImgWrap').hidden = isCompare;
    $('srComparePair').hidden = !isCompare;

    if (isCompare) {
      $('srCmpInitImg').src = curPg.initial;
      $('srCmpCorrImg').src = curPg.corrected || curPg.initial;
      $('srCmpInitMarks').setAttribute('viewBox', vb);
      $('srCmpCorrMarks').setAttribute('viewBox', vb);
      const svgHtml = buildMarksSvg(hw, viewer.showMarks, curPg.markType);
      $('srCmpInitMarks').innerHTML = svgHtml;
      $('srCmpCorrMarks').innerHTML = svgHtml;
      $('srCmpInitTag').textContent = '原卷 · 第 ' + curPg.no + ' 页';
      $('srCmpCorrTag').textContent = curPg.corrected ? ('订正卷 · 第 ' + curPg.no + ' 页') : ('第 ' + curPg.no + ' 页（原卷）');
      S.applyCorrStamp($('srCmpCorrStamp'), viewer.pageIndex === 0 && Boolean(curPg.corrected) && Boolean(hw.gradeLevel || hw.status === 'pending'), hw.gradeLevel || 'pending', latest && latest.comment);
      S.applyCorrStamp($('srCorrStamp'), false);
      $('srComparePair').style.transform = 'scale(' + viewer.zoom + ') rotate(' + viewer.rotate + 'deg)';
    } else {
      $('srViewerImg').src = viewer.mode === 'initial' ? curPg.initial : (curPg.corrected || curPg.initial);
      $('srMarksSvg').setAttribute('viewBox', vb);
      $('srMarksSvg').innerHTML = buildMarksSvg(hw, viewer.showMarks, curPg.markType);
      const hasCorrRec = Boolean(hw.rounds && hw.rounds.length > 0);
      S.applyCorrStamp($('srCorrStamp'), viewer.pageIndex === 0 && hasCorrRec && Boolean(hw.gradeLevel || hw.status === 'pending'), hw.gradeLevel || 'pending', latest && latest.comment);
      S.applyCorrStamp($('srCmpCorrStamp'), false);
      $('srViewerImgWrap').style.transform = 'scale(' + viewer.zoom + ') rotate(' + viewer.rotate + 'deg)';
    }
  }

  /* ================= 原卷弹层（全屏白底答题卡弹窗，还原现状 + 订正卷/批阅痕迹） ================= */
  let modalZoom = 1;
  let modalFit = 'fit';

  function openSheetModal(hwId) {
    modalHw = buildStudentHomeworkList().find((h) => h.id === hwId);
    if (!modalHw) return;
    const stu = getCurrentStudent();
    const hasCorr = modalHw.rounds && modalHw.rounds.length > 0;
    modalImgMode = hasCorr ? 'corrected' : 'initial';
    modalPageIndex = 0;
    modalZoom = 1;
    modalFit = 'fit';

    $('sheetModalTitle').textContent = (stu ? stu.name : '学生') + '的答题卡';
    $('sheetModalHwSub').textContent = modalHw.title;
    $('sheetModalModes').hidden = !hasCorr;
    $('sheetModalCorrSep').hidden = !hasCorr;
    renderSheetModalImg();
    $('sheetModalMask').hidden = false;
  }

  let modalShowMarks = true;
  function renderSheetModalImg() {
    if (!modalHw) return;
    document.querySelectorAll('[data-modal-img]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-modal-img') === modalImgMode);
    });
    const pages = getHwPages(modalHw);
    modalPageIndex = Math.max(0, Math.min(modalPageIndex, pages.length - 1));
    const curPg = pages[modalPageIndex];
    const vb = curPg.markType === 1 ? '0 0 667 1024' : '0 0 667 1044';

    document.querySelectorAll('#modalAbGroup [data-modal-ab]').forEach((b) => {
      b.classList.toggle('active', Number(b.getAttribute('data-modal-ab')) === modalPageIndex);
    });
    $('modalPageTxt').textContent = '第 ' + curPg.no + ' 页 共 ' + pages.length + ' 页';
    $('modalPrevPageBtn').disabled = modalPageIndex <= 0;
    $('modalNextPageBtn').disabled = modalPageIndex >= pages.length - 1;
    $('modalZoomFit').classList.toggle('active', modalFit === 'fit' && modalZoom === 1);
    $('modalZoom11').classList.toggle('active', modalFit === 'fill' && modalZoom === 1);
    $('sheetModalStage').className = 'stu-sheet-stage ' + (modalFit === 'fit' ? 'fit-page' : 'fill-width');
    $('sheetModalImgWrap').style.transform = modalZoom === 1 ? '' : ('scale(' + modalZoom + ')');

    $('sheetModalImg').src = (modalImgMode === 'corrected' && curPg.corrected) ? curPg.corrected : curPg.initial;
    $('sheetModalMarksSvg').setAttribute('viewBox', vb);
    $('sheetModalMarksSvg').innerHTML = buildMarksSvg(modalHw, modalShowMarks, curPg.markType);
    const hasModalCorr = Boolean(modalHw.rounds && modalHw.rounds.length > 0);
    S.applyCorrStamp($('sheetModalCorrStamp'), modalPageIndex === 0 && hasModalCorr && Boolean(modalHw.gradeLevel || modalHw.status === 'pending'), modalHw.gradeLevel || 'pending', modalHw.comment);
    const mBtn = $('sheetModalMarksToggle');
    mBtn.classList.toggle('on', modalShowMarks);
    mBtn.setAttribute('aria-checked', String(modalShowMarks));
  }

  /* ================= 事件绑定 ================= */
  $('demoStudentSelect').addEventListener('change', (e) => {
    currentStudentId = e.target.value;
    renderAll();
  });

  $('stuResetBtn').addEventListener('click', () => {
    state = S.resetState();
    renderAll();
    toast('已重置演示数据');
  });
  $('stuOpenWorkbookBtn').addEventListener('click', (e) => {
    if (isEmbed && window.parent && window.parent !== window) {
      e.preventDefault();
      window.parent.postMessage({ type: 'duxue-open-subpage', url: 'workbook.html' }, '*');
    }
  });

  $('stuNavHw').addEventListener('click', () => { activeView = 'list'; renderAll(); });
  $('srBackBtn').addEventListener('click', () => { activeView = 'list'; renderAll(); });
  $('stuSearchInput').addEventListener('input', (e) => { searchKw = e.target.value; renderListView(); });

  $('stuListTabs').addEventListener('click', (e) => {
    const tab = e.target.closest('[data-list-tab]');
    if (!tab) return;
    listTab = tab.getAttribute('data-list-tab');
    renderListView();
  });

  $('srBannerGoBtn').addEventListener('click', () => {
    activeReportTab = 'correction';
    renderReportView();
  });

  $('srMarksToggle').addEventListener('click', () => {
    viewer.showMarks = !viewer.showMarks;
    renderReportView();
  });

  document.querySelectorAll('.sr-tab').forEach((t) => {
    t.addEventListener('click', () => {
      activeReportTab = t.getAttribute('data-sr-tab');
      renderReportView();
    });
  });

  document.querySelectorAll('[data-stu-img]').forEach((b) => {
    b.addEventListener('click', () => { viewer.mode = b.getAttribute('data-stu-img'); viewer.zoom = 1; viewer.rotate = 0; renderReportView(); });
  });
  document.querySelectorAll('#srAbGroup [data-sr-ab]').forEach((b) => {
    b.addEventListener('click', () => { viewer.pageIndex = Number(b.getAttribute('data-sr-ab')); renderReportView(); });
  });
  $('srPrevPageBtn').addEventListener('click', () => { if (viewer.pageIndex > 0) { viewer.pageIndex -= 1; renderReportView(); } });
  $('srNextPageBtn').addEventListener('click', () => { if (viewer.pageIndex < 1) { viewer.pageIndex += 1; renderReportView(); } });
  $('srFitBtn').addEventListener('click', () => { viewer.fit = 'fit'; viewer.zoom = 1; viewer.rotate = 0; renderReportView(); });
  $('srFillBtn').addEventListener('click', () => { viewer.fit = 'fill'; viewer.zoom = 1; viewer.rotate = 0; renderReportView(); });
  $('srZoomIn').addEventListener('click', () => { viewer.fit = 'fill'; viewer.zoom = Math.min(1.8, +(viewer.zoom + 0.15).toFixed(2)); renderReportView(); });
  $('srZoomOut').addEventListener('click', () => { viewer.zoom = Math.max(0.7, +(viewer.zoom - 0.15).toFixed(2)); renderReportView(); });

  $('sheetModalClose').addEventListener('click', () => { $('sheetModalMask').hidden = true; });
  $('modalZoomIn').addEventListener('click', () => { modalFit = 'fill'; modalZoom = Math.min(1.8, +(modalZoom + 0.15).toFixed(2)); renderSheetModalImg(); });
  $('modalZoomOut').addEventListener('click', () => { modalZoom = Math.max(0.7, +(modalZoom - 0.15).toFixed(2)); renderSheetModalImg(); });
  $('modalZoom11').addEventListener('click', () => { modalFit = 'fill'; modalZoom = 1; renderSheetModalImg(); });
  $('modalZoomFit').addEventListener('click', () => { modalFit = 'fit'; modalZoom = 1; renderSheetModalImg(); });
  document.querySelectorAll('#modalAbGroup [data-modal-ab]').forEach((b) => {
    b.addEventListener('click', () => { modalPageIndex = Number(b.getAttribute('data-modal-ab')); renderSheetModalImg(); });
  });
  $('modalPrevPageBtn').addEventListener('click', () => { if (modalPageIndex > 0) { modalPageIndex -= 1; renderSheetModalImg(); } });
  $('modalNextPageBtn').addEventListener('click', () => { if (modalPageIndex < 1) { modalPageIndex += 1; renderSheetModalImg(); } });
  $('sheetModalMarksToggle').addEventListener('click', () => {
    modalShowMarks = !modalShowMarks;
    renderSheetModalImg();
  });
  $('sheetModalMask').addEventListener('click', (e) => {
    if (e.target === $('sheetModalMask')) { $('sheetModalMask').hidden = true; return; }
    const m = e.target.closest('[data-modal-img]');
    if (m) { modalImgMode = m.getAttribute('data-modal-img'); renderSheetModalImg(); }
  });

  document.addEventListener('click', (e) => {
    const openRep = e.target.closest('[data-open-report]');
    if (openRep) { openReport(openRep.getAttribute('data-open-report'), 'answers'); return; }

    const openCorrRep = e.target.closest('[data-open-corr-report]');
    if (openCorrRep) { openReport(openCorrRep.getAttribute('data-open-corr-report'), 'correction'); return; }

    const openSh = e.target.closest('[data-open-sheet]');
    if (openSh) { openSheetModal(openSh.getAttribute('data-open-sheet')); return; }

    const scrollQ = e.target.closest('[data-scroll-q]');
    if (scrollQ) {
      const n = scrollQ.getAttribute('data-scroll-q');
      const card = document.getElementById('srQCard_' + n);
      if (card) {
        card.scrollIntoView({ behavior: 'smooth', block: 'center' });
        card.classList.remove('flash');
        void card.offsetWidth;
        card.classList.add('flash');
      } else {
        toast('演示展示第 1、9、13、14 题完整题卡，第 ' + n + ' 题可点击上方「订正情况」看整卷');
      }
      return;
    }

    const exp = e.target.closest('[data-toggle-explain]');
    if (exp) {
      const no = exp.getAttribute('data-toggle-explain');
      const k = activeHwId + '_' + no;
      explainFlags[k] = !explainFlags[k];
      renderReportView();
      return;
    }

    const demoT = e.target.closest('[data-demo-toast]');
    if (demoT) toast(demoT.getAttribute('data-demo-toast'));
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') $('sheetModalMask').hidden = true;
  });

  function getProtoState() {
    if (!$('sheetModalMask').hidden) return 'sheet-modal';
    if (activeView === 'report') {
      if (activeReportTab === 'correction') {
        return viewer.mode === 'compare' ? 'report-compare' : 'report-correction';
      }
      return 'report-answers';
    }
    return 'default';
  }

  function syncProtoState() {
    document.documentElement.dataset.protoState = getProtoState();
  }

  function enterProtoState(stateId) {
    const valid = new Set(['default', 'report-answers', 'report-correction', 'report-compare', 'sheet-modal']);
    if (!valid.has(stateId)) throw new Error('未知页面状态: ' + stateId);
    $('sheetModalMask').hidden = true;
    if (stateId === 'default') {
      activeView = 'list';
      renderAll();
    } else if (stateId === 'report-answers') {
      openReport('hw_live', 'answers');
    } else if (stateId === 'report-correction') {
      const curLive = getLiveStudent();
      if (!curLive || !curLive.rounds || !curLive.rounds.length) {
        currentStudentId = 's6';
        $('demoStudentSelect').value = 's6';
      }
      openReport('hw_live', 'correction');
      viewer.mode = 'corrected';
      renderReportView();
    } else if (stateId === 'report-compare') {
      const curLive = getLiveStudent();
      if (!curLive || !curLive.rounds || !curLive.rounds.length) {
        currentStudentId = 's6';
        $('demoStudentSelect').value = 's6';
      }
      openReport('hw_live', 'correction');
      viewer.mode = 'compare';
      renderReportView();
    } else if (stateId === 'sheet-modal') {
      activeView = 'list';
      renderAll();
      openSheetModal('hw_live');
    }
    syncProtoState();
  }

  window.PrototypeBridge = { enter: enterProtoState, getState: getProtoState };
  document.addEventListener('click', () => setTimeout(syncProtoState, 0), true);
  document.addEventListener('keydown', () => setTimeout(syncProtoState, 0), true);

  renderAll();
  syncProtoState();
})();
