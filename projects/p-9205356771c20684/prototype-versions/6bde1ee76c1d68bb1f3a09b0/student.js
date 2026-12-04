/* =========================================================
   学生端 · 作业列表与新版作业报告逻辑（与 V2 教师端实时共享数据）
   ========================================================= */
(function () {
  const S = window.V2Store;
  const $ = (id) => document.getElementById(id);

  let state = S.loadState();
  let currentStudentId = 's6'; // 默认陈思远（已打回需重订），顶部可自由切 5 种状态
  let activeView = 'list'; // list | report
  let listTab = 'all'; // all | rework
  let searchKw = '';
  let activeHwId = 'hw_live';
  let activeReportTab = 'answers'; // answers | repractice | micro | correction

  // 整卷查看器控制状态
  const viewer = {
    mode: 'corrected', // corrected | initial | compare
    fit: 'fit',        // fit | fill
    zoom: 1,
    rotate: 0,
    roundIndex: 0
  };
  let modalHw = null;
  let modalImgMode = 'corrected';
  let explainFlags = {}; // 题目“讲解情况”开关状态

  let toastTimer = null;
  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2300);
  }

  // 监听教师端/审阅页的实时修改同步
  window.addEventListener('storage', (e) => {
    if (e.key === S.STORE_KEY) {
      state = S.loadState();
      renderAll();
      toast('教师端订正状态已实时同步');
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

  // 组装学生端作业列表（第 1 条实时联动 V2Store，其余 5 条覆盖笔记/通过/打回/已订正全场景）
  function buildStudentHomeworkList() {
    const stu = getLiveStudent();
    const latest = stu.rounds && stu.rounds[stu.rounds.length - 1];
    // 推断规则演示：高二(6)班已有 ≥30% 同学提交该作业订正卷，因此未订正学生（如林嘉豪）可温和显示“待订正”
    const clsStats = S.computeClassStats(state.classes['高二(6)班'] || []);
    const classActiveCorr = clsStats.submitRate >= 30;

    let liveStatus = 'none';
    if (stu.status === 'rejected') liveStatus = 'rejected';
    else if (stu.status === 'passed') liveStatus = 'passed';
    else if (stu.status === 'resubmit') liveStatus = 'resubmit';
    else if (stu.status === 'pending') liveStatus = 'submitted';
    else if (stu.status === 'unsubmitted' && classActiveCorr) liveStatus = 'wait';

    return [
      {
        id: 'hw_live',
        subject: '化学',
        title: '第一章 作业4 化学反应的热效应',
        time: '2026-12-01 18:40',
        fullScore: 100,
        scoreRate: typeof stu.score === 'number' ? stu.score + '%' : '-',
        classAvgRate: '76.4%',
        corrStatus: liveStatus,
        grade: stu.grade || (latest && latest.grade) || '',
        comment: (latest && latest.comment) || '',
        rejectQuestions: (latest && latest.rejectQuestions) || [],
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
        scoreRate: '84%',
        classAvgRate: '78.2%',
        corrStatus: 'passed',
        grade: '优秀订正',
        comment: '红笔订正步骤清晰，氧化还原配平已掌握。',
        rejectQuestions: [],
        initialImg: 'assets/sheet-full-page-1-initial.jpg',
        rounds: [{ round: 1, time: '2026-11-27 09:10', img: 'assets/sheet-full-page-1.jpg', status: 'passed', grade: '优秀订正', comment: '红笔订正步骤清晰，氧化还原配平已掌握。' }],
        wrongNos: [4, 12]
      },
      {
        id: 'hw_3',
        subject: '化学',
        title: '第五章 笔记2 第一节 课时2 硫酸 硫酸根离子的检验',
        time: '2026-11-22 11:07',
        fullScore: '-',
        scoreRate: '77.78%',
        classAvgRate: '81.5%',
        corrStatus: 'none',
        comment: '',
        rejectQuestions: [],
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
        scoreRate: '50.54%',
        classAvgRate: '68.4%',
        corrStatus: 'rejected',
        comment: '第13题实验除杂步骤未订正，请听回放补全后重新交扫描。',
        rejectQuestions: ['第13题(1)'],
        initialImg: 'assets/sheet-full-page-1-initial.jpg',
        rounds: [{ round: 1, time: '2026-11-21 17:30', img: 'assets/sheet-full-page-1-initial.jpg', status: 'rejected', comment: '第13题实验除杂步骤未订正，请听回放补全后重新交扫描。' }],
        wrongNos: [2, 4, 5, 7, 12, 13]
      },
      {
        id: 'hw_5',
        subject: '化学',
        title: '第五章 笔记1 第一节 课时1 硫和二氧化硫',
        time: '2026-11-15 16:44',
        fullScore: '-',
        scoreRate: '90%',
        classAvgRate: '88.1%',
        corrStatus: 'none',
        comment: '',
        rejectQuestions: [],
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
        scoreRate: '54%',
        classAvgRate: '76.15%',
        corrStatus: 'submitted',
        comment: '',
        rejectQuestions: [],
        initialImg: 'assets/sheet-full-page-1-initial.jpg',
        rounds: [{ round: 1, time: '2026-11-13 18:10', img: 'assets/sheet-full-page-1.jpg', status: 'pending', comment: '' }],
        wrongNos: [2, 4, 5, 7, 12, 13]
      }
    ];
  }

  function corrBadgeInfo(st) {
    const map = {
      rejected: { label: '订正打回', cls: 'rejected' },
      passed: { label: '订正通过', cls: 'passed' },
      resubmit: { label: '已订正', cls: 'submitted' },
      submitted: { label: '已订正', cls: 'submitted' }
    };
    return map[st] || null;
  }

  function getActiveHw() {
    const list = buildStudentHomeworkList();
    return list.find((h) => h.id === activeHwId) || list[0];
  }

  function renderAll() {
    const stu = getLiveStudent();
    $('stuHeaderName').textContent = stu.name + ' · 高二(6)班';
    $('stuHeaderAvatar').textContent = stu.name.slice(0, 1);

    $('stuListView').hidden = activeView !== 'list';
    $('stuReportView').hidden = activeView !== 'report';

    renderListView();
    if (activeView === 'report') renderReportView();
  }

  /* ================= 视图 1：作业列表 ================= */
  function renderListView() {
    const all = buildStudentHomeworkList();
    const reworkList = all.filter((h) => h.corrStatus === 'rejected');

    $('stuReworkTab').hidden = reworkList.length === 0;
    $('stuReworkCount').textContent = String(reworkList.length);
    if (listTab === 'rework' && reworkList.length === 0) listTab = 'all';

    document.querySelectorAll('.stu-ltab').forEach((t) => {
      t.classList.toggle('active', t.getAttribute('data-list-tab') === listTab);
    });

    const kw = searchKw.trim();
    const rows = all.filter((h) => {
      if (listTab === 'rework' && h.corrStatus !== 'rejected') return false;
      if (kw && !h.title.includes(kw)) return false;
      return true;
    });

    $('stuPagerInfo').textContent = '第1-' + rows.length + '项，共' + rows.length + '项';
    $('stuHwTbody').innerHTML = rows.length ? rows.map((h, i) => {
      const badge = corrBadgeInfo(h.corrStatus);
      let statusCell = '<span class="stu-corr-dash">-</span>';
      if (badge) {
        const tip = h.comment
          ? (h.corrStatus === 'rejected' ? '打回原因：' + h.comment : (h.grade ? '[' + h.grade + '] ' : '') + h.comment)
          : (h.corrStatus === 'wait' ? '班级已开展本次作业纸质订正，请尽快完成红笔订正并交扫描' : '已扫描归档订正整卷');
        statusCell = '<span class="stu-corr-badge ' + badge.cls + '" title="' + S.escHtml(tip) + '" ' +
          (h.corrStatus === 'rejected' ? 'data-open-corr-report="' + h.id + '"' : '') + '>' + badge.label + '</span>';
      }

      return (
        '<tr>' +
          '<td>' + (i + 1) + '</td>' +
          '<td>' + h.subject + '</td>' +
          '<td>' + S.escHtml(h.title) + '</td>' +
          '<td>' + h.time + '</td>' +
          '<td>' + h.fullScore + '</td>' +
          '<td>' + h.scoreRate + '</td>' +
          '<td>' + statusCell + '</td>' +
          '<td>' +
            '<button type="button" class="stu-op-link" data-open-report="' + h.id + '">查看报告</button>' +
            '<button type="button" class="stu-op-link" data-open-sheet="' + h.id + '">查看原卷</button>' +
          '</td>' +
        '</tr>'
      );
    }).join('') : '<tr><td colspan="8" style="text-align:center;padding:28px;color:#8a94ab;">暂无匹配作业</td></tr>';
  }

  /* ================= 视图 2：新版作业报告 ================= */
  function openReport(hwId, tab) {
    activeHwId = hwId;
    const hw = getActiveHw();
    const hasCorr = hw.rounds && hw.rounds.length > 0;
    activeReportTab = (tab === 'correction' && hasCorr) ? 'correction' : (tab || 'answers');
    viewer.roundIndex = Math.max(0, (hw.rounds?.length || 1) - 1);
    viewer.mode = 'corrected';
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
    $('srCorrTabDot').hidden = hw.corrStatus !== 'rejected';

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

    // 轻反馈条（仅打回、已通过有评语、或重订时出现，去冗余说明）
    const banner = $('srCorrBanner');
    if (hasCorr && hw.corrStatus === 'rejected') {
      banner.hidden = false;
      banner.className = 'sr-corr-banner rejected';
      const qStr = hw.rejectQuestions.length ? (hw.rejectQuestions.join('、') + ' · ') : '';
      $('srCorrBannerText').innerHTML = '<b>订正已打回</b>' + (qStr || hw.comment ? '<span>' + S.escHtml(qStr + (hw.comment || '')) + '</span>' : '');
    } else if (hasCorr && hw.corrStatus === 'passed' && hw.comment) {
      banner.hidden = false;
      banner.className = 'sr-corr-banner passed';
      $('srCorrBannerText').innerHTML = '<b>订正已通过' + (hw.grade ? ' · ' + S.escHtml(hw.grade) : '') + '</b><span>' + S.escHtml(hw.comment) + '</span>';
    } else if (hasCorr && hw.corrStatus === 'resubmit') {
      banner.hidden = false;
      banner.className = 'sr-corr-banner resubmit';
      $('srCorrBannerText').innerHTML = '<b>已重新提交订正</b>';
    } else {
      banner.hidden = true;
    }

    // 14 题蓝/红圆角题号块
    const reworkNos = hw.rejectQuestions.map((q) => parseInt(q.replace(/^第/, ''), 10)).filter((n) => !Number.isNaN(n));
    const totalQ = 14;
    let qGridHtml = '';
    for (let n = 1; n <= totalQ; n++) {
      const isWrong = hw.wrongNos.includes(n);
      const isRework = reworkNos.includes(n);
      qGridHtml += '<button type="button" class="sr-qbox ' + (isWrong ? 'wrong' : '') + ' ' + (isRework ? 'need-rework' : '') + '" data-scroll-q="' + n + '">' + n + '</button>';
    }
    $('srQGrid').innerHTML = qGridHtml;

    // 题目卡片（100% 还原新报告截图结构）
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
      const isRework = reworkNos.includes(q.no);
      const myRate = isWrong ? '0%' : '100%';
      const needExplain = Boolean(explainFlags[hw.id + '_' + q.no]);
      return (
        '<article class="sr-qcard" id="srQCard_' + q.no + '">' +
          '<div class="sr-qcard-hd">' +
            '<span class="sr-qpill">第' + q.no + '题（' + q.type + '）</span>' +
            (isRework ? '<span class="sr-qcard-rework">老师打回需重订</span>' : '') +
          '</div>' +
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
    const round = hw.rounds[viewer.roundIndex] || hw.rounds[hw.rounds.length - 1];
    const badge = corrBadgeInfo(hw.corrStatus) || { label: '已订正', cls: 'submitted' };

    $('srCorrStatusBadge').textContent = badge.label + (hw.grade && hw.corrStatus === 'passed' ? ' · ' + hw.grade : '');
    $('srCorrStatusBadge').className = 'stu-corr-badge ' + badge.cls;
    $('srCorrTime').textContent = '最新提交：' + round.time + (hw.rounds.length > 1 ? '（第 ' + round.round + ' 轮）' : '');

    const cmtEl = $('srCorrComment');
    if (round.status === 'rejected' && round.comment) {
      cmtEl.hidden = false;
      cmtEl.className = 'sr-ch-comment rejected';
      cmtEl.textContent = round.comment;
    } else if (round.status === 'passed' && round.comment) {
      cmtEl.hidden = false;
      cmtEl.className = 'sr-ch-comment';
      cmtEl.textContent = round.comment;
    } else {
      cmtEl.hidden = true;
    }

    // 需重订题号快捷跳转原题解析
    const rejQs = round.rejectQuestions || hw.rejectQuestions || [];
    $('srReworkRow').hidden = rejQs.length === 0 || round.status !== 'rejected';
    $('srReworkChips').innerHTML = rejQs.map((q) => {
      const no = parseInt(q.replace(/^第/, ''), 10) || 13;
      return '<button type="button" class="sr-ch-qjump" data-jump-q="' + no + '">' + S.escHtml(q) + ' →</button>';
    }).join('');
    $('srOfflineTip').hidden = hw.corrStatus !== 'rejected';

    // 多轮历史悬浮按钮
    $('srHistWrap').hidden = hw.rounds.length <= 1;
    $('srHistBtn').textContent = '历史 (' + hw.rounds.length + ')';
    $('srHistList').innerHTML = hw.rounds.slice().reverse().map((r) => {
      const idx = hw.rounds.indexOf(r);
      const stTxt = r.status === 'passed' ? '已通过' : r.status === 'rejected' ? '已打回' : '已订正';
      const stCls = r.status === 'passed' ? 'st-passed' : r.status === 'rejected' ? 'st-rejected' : 'st-pending';
      return (
        '<div class="rv-tl-item ' + (idx === viewer.roundIndex ? 'active' : '') + '" data-stu-round="' + idx + '">' +
          '<div class="rv-tl-top"><span>第 ' + r.round + ' 轮 · ' + S.escHtml(r.time) + '</span><span class="st-tag ' + stCls + '">' + stTxt + '</span></div>' +
          '<div class="rv-tl-note">' + S.escHtml(r.comment || '已归档订正整卷') + '</div>' +
        '</div>'
      );
    }).join('');

    renderViewerCanvas(hw, round);
  }

  function renderViewerCanvas(hw, round) {
    document.querySelectorAll('[data-stu-img]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-stu-img') === viewer.mode);
    });
    const isCmp = viewer.mode === 'compare';
    $('srViewerImgWrap').hidden = isCmp;
    $('srCompareGrid').hidden = !isCmp;

    const stage = $('srViewerStage');
    stage.classList.toggle('fit-page', viewer.fit === 'fit');
    stage.classList.toggle('fill-width', viewer.fit === 'fill');
    $('srFitBtn').classList.toggle('active', viewer.fit === 'fit' && viewer.zoom === 1);
    $('srFillBtn').classList.toggle('active', viewer.fit === 'fill' && viewer.zoom === 1);

    $('srViewerImg').src = viewer.mode === 'initial' ? hw.initialImg : round.img;
    $('srViewerImgWrap').style.transform = 'scale(' + viewer.zoom + ') rotate(' + viewer.rotate + 'deg)';
    $('srZoomVal').textContent = viewer.zoom === 1 ? (viewer.fit === 'fit' ? '整页' : '撑满') : Math.round(viewer.zoom * 100) + '%';

    $('srCmpInit').src = hw.initialImg;
    $('srCmpCorr').src = round.img;
  }

  /* ================= 原卷弹层（列表「查看原卷」 / 题目「我的作答」） ================= */
  function openSheetModal(hwId) {
    modalHw = buildStudentHomeworkList().find((h) => h.id === hwId);
    if (!modalHw) return;
    const hasCorr = modalHw.rounds && modalHw.rounds.length > 0;
    modalImgMode = hasCorr ? 'corrected' : 'initial';

    $('sheetModalTitle').textContent = modalHw.title;
    const badge = corrBadgeInfo(modalHw.corrStatus);
    $('sheetModalBadge').hidden = !badge;
    if (badge) {
      $('sheetModalBadge').textContent = badge.label;
      $('sheetModalBadge').className = 'stu-corr-badge ' + badge.cls;
    }

    const banner = $('sheetModalBanner');
    if (hasCorr && modalHw.comment) {
      banner.hidden = false;
      banner.className = 'stu-sheet-banner ' + (modalHw.corrStatus === 'rejected' ? 'rejected' : modalHw.corrStatus === 'passed' ? 'passed' : 'submitted');
      banner.textContent = (modalHw.corrStatus === 'rejected' ? '老师打回说明：' : '老师评价：') + modalHw.comment;
    } else {
      banner.hidden = true;
    }

    $('sheetModalModes').hidden = !hasCorr;
    renderSheetModalImg();
    $('sheetModalMask').hidden = false;
  }

  function renderSheetModalImg() {
    if (!modalHw) return;
    document.querySelectorAll('[data-modal-img]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-modal-img') === modalImgMode);
    });
    const latest = modalHw.rounds && modalHw.rounds[modalHw.rounds.length - 1];
    $('sheetModalImg').src = (modalImgMode === 'corrected' && latest) ? latest.img : modalHw.initialImg;
  }

  /* ================= 事件绑定 ================= */
  $('demoStudentSelect').addEventListener('change', (e) => {
    currentStudentId = e.target.value;
    if (activeView === 'report' && activeHwId === 'hw_live') {
      const hw = getActiveHw();
      viewer.roundIndex = Math.max(0, (hw.rounds?.length || 1) - 1);
    }
    renderAll();
  });

  $('stuResetBtn').addEventListener('click', () => {
    state = S.resetState();
    renderAll();
    toast('已重置演示数据');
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

  document.querySelectorAll('.sr-tab').forEach((t) => {
    t.addEventListener('click', () => {
      activeReportTab = t.getAttribute('data-sr-tab');
      renderReportView();
    });
  });

  // 整卷控制按钮
  document.querySelectorAll('[data-stu-img]').forEach((b) => {
    b.addEventListener('click', () => { viewer.mode = b.getAttribute('data-stu-img'); renderReportView(); });
  });
  $('srFitBtn').addEventListener('click', () => { viewer.fit = 'fit'; viewer.zoom = 1; viewer.rotate = 0; renderReportView(); });
  $('srFillBtn').addEventListener('click', () => { viewer.fit = 'fill'; viewer.zoom = 1; viewer.rotate = 0; renderReportView(); });
  $('srZoomIn').addEventListener('click', () => { viewer.fit = 'fill'; viewer.zoom = Math.min(1.8, +(viewer.zoom + 0.15).toFixed(2)); renderReportView(); });
  $('srZoomOut').addEventListener('click', () => { viewer.zoom = Math.max(0.7, +(viewer.zoom - 0.15).toFixed(2)); renderReportView(); });
  $('srRotate').addEventListener('click', () => { viewer.rotate = (viewer.rotate + 90) % 360; renderReportView(); });
  $('srReset').addEventListener('click', () => { viewer.fit = 'fit'; viewer.zoom = 1; viewer.rotate = 0; renderReportView(); });

  // 原卷弹层关闭与切换
  $('sheetModalClose').addEventListener('click', () => { $('sheetModalMask').hidden = true; });
  $('sheetModalMask').addEventListener('click', (e) => {
    if (e.target === $('sheetModalMask')) { $('sheetModalMask').hidden = true; return; }
    const m = e.target.closest('[data-modal-img]');
    if (m) { modalImgMode = m.getAttribute('data-modal-img'); renderSheetModalImg(); }
  });

  // 委托点击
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

    const jumpQ = e.target.closest('[data-jump-q]');
    if (jumpQ) {
      const no = jumpQ.getAttribute('data-jump-q');
      activeReportTab = 'answers';
      renderReportView();
      setTimeout(() => {
        const card = document.getElementById('srQCard_' + no);
        if (card) {
          card.scrollIntoView({ behavior: 'smooth', block: 'center' });
          card.classList.add('flash');
        }
      }, 60);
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

    const stuRound = e.target.closest('[data-stu-round]');
    if (stuRound) {
      viewer.roundIndex = Number(stuRound.getAttribute('data-stu-round'));
      renderReportView();
      return;
    }

    const demoT = e.target.closest('[data-demo-toast]');
    if (demoT) toast(demoT.getAttribute('data-demo-toast'));
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') $('sheetModalMask').hidden = true;
  });

  renderAll();
})();
