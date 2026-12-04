/* =========================================================
   纸质答题卡二次扫描订正 · 三端联动核心逻辑
   ========================================================= */
(function () {
  let state = window.DEMO_DATA_FACTORY();
  let scanningTimer = null;
  let reviewState = {
    open: false,
    studentId: null,
    roundIndex: 0,
    imgMode: 'corrected', // corrected | compare
    holdingOriginal: false,
    zoom: 1,
    rotate: 0,
    grade: '订正合格',
    rejectQuestions: []
  };

  /* ================= 工具函数 ================= */
  const $ = (id) => document.getElementById(id);
  function escHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  let toastTimer = null;
  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
  }

  function getScopeKey() {
    return state.activeAssignmentScope === 'course'
      ? ('course:' + state.teacherClass)
      : state.activeAssignmentScope;
  }

  function getActiveUnlinked() {
    if (!state.activeAssignmentScope.startsWith('unlinked:')) return null;
    const uid = state.activeAssignmentScope.slice('unlinked:'.length);
    return state.unlinkedAssignments.find((u) => u.id === uid) || null;
  }

  function getClassStudents(clsName) {
    if (clsName) return state.classes[clsName] || [];
    const u = getActiveUnlinked();
    if (u) return u.students;
    return state.classes[state.teacherClass] || [];
  }

  function getCurrentAnomalies() {
    return state.anomaliesByScope[getScopeKey()] || [];
  }

  function computeClassStats(students) {
    const submittedFirst = students.filter((s) => s.status !== 'missing').length;
    const missingFirst = students.filter((s) => s.status === 'missing').length;
    const scored = students.filter((s) => typeof s.score === 'number');
    const avgScore = scored.length ? (scored.reduce((a, b) => a + b.score, 0) / scored.length).toFixed(1) : '--';

    // 核心统计口径：应订正 = 排除满分无需订正 & 排除初扫未交
    const needList = students.filter((s) => s.status !== 'exempt' && s.status !== 'missing');
    const pendingList = needList.filter((s) => s.status === 'pending' || s.status === 'resubmit');
    const passedList = needList.filter((s) => s.status === 'passed');
    const rejectedList = needList.filter((s) => s.status === 'rejected');
    const unsubmittedList = needList.filter((s) => s.status === 'unsubmitted');
    const exemptList = students.filter((s) => s.status === 'exempt');

    const submittedCorr = pendingList.length + passedList.length + rejectedList.length;
    const reviewedCorr = passedList.length + rejectedList.length;

    return {
      submittedFirst,
      missingFirst,
      avgScore,
      need: needList.length,
      submittedCorr,
      pending: pendingList.length,
      passed: passedList.length,
      rejected: rejectedList.length,
      unsubmitted: unsubmittedList.length,
      exempt: exemptList.length,
      reviewedCorr,
      submitRate: needList.length ? Math.round((submittedCorr / needList.length) * 100) : 100,
      reviewRate: submittedCorr ? Math.round((reviewedCorr / submittedCorr) * 100) : 100
    };
  }

  function statusMeta(st) {
    const map = {
      resubmit: { label: '已重订', cls: 'st-resubmit' },
      pending: { label: '已提交', cls: 'st-pending' },
      passed: { label: '已通过', cls: 'st-passed' },
      rejected: { label: '已打回', cls: 'st-rejected' },
      unsubmitted: { label: '未订正', cls: 'st-unsubmitted' },
      exempt: { label: '满分无需订正', cls: 'st-exempt' },
      missing: { label: '初扫未交', cls: 'st-exempt' }
    };
    return map[st] || { label: st, cls: 'st-unsubmitted' };
  }

  /* ================= 顶部角色切换 ================= */
  function switchRole(role) {
    state.activeRole = role;
    if (typeof hideUnlinkedPop === 'function') hideUnlinkedPop();
    if (typeof closeAnomalyModal === 'function') closeAnomalyModal();
    document.querySelectorAll('.demo-tab').forEach((btn) => {
      const on = btn.getAttribute('data-role-view') === role;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', String(on));
    });
    $('stageScanner').classList.toggle('active', role === 'scanner');
    $('stageTeacher').classList.toggle('active', role === 'teacher');
    $('stageSchool').classList.toggle('active', role === 'school');

    if (role === 'teacher') renderTeacherAll();
    if (role === 'school') renderSchoolAll();
    updateGlobalBadges();
  }

  function updateGlobalBadges() {
    const stats = computeClassStats(state.classes['高二(6)班']);
    const anom6 = (state.anomaliesByScope['course:高二(6)班'] || []).length;
    const unlinkedAnom = state.unlinkedAssignments.reduce((sum, u) => sum + (state.anomaliesByScope['unlinked:' + u.id] || []).length, 0);
    // 弱化“待审”强提醒：顶部与课程树仅体现订正进度，铃铛仅轻提示异常与待设题卡
    const badge = $('demoTeacherPendingBadge');
    badge.textContent = '订正 ' + stats.submittedCorr + '/' + stats.need;
    badge.className = 'demo-badge';
    $('treeLessonCorrTag').textContent = stats.submittedCorr + '/' + stats.need;

    const bellTotal = anom6 + unlinkedAnom + 2; // 异常卷 + 2 张待设置通用题卡
    $('dxBellBadge').textContent = String(bellTotal);
    $('dxBellBadge').hidden = bellTotal === 0;
  }

  /* =========================================================
     视角 1：扫描仪端交互（还原 P1 + 订正扫描 + 智能防错）
     ========================================================= */
  function setScannerMode(mode) {
    state.scannerMode = mode;
    const device = $('scannerDevice');
    device.setAttribute('data-mode', mode);

    document.querySelectorAll('.sc-mode-opt').forEach((btn) => {
      const active = btn.getAttribute('data-scan-mode') === mode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-checked', String(active));
    });

    const isCorr = mode === 'correction';
    $('scAutoResetNote').hidden = !isCorr;
    $('scMiniScreenTxt').textContent = isCorr ? '订正留痕' : '开始扫描';
    $('scHint').textContent = isCorr
      ? '订正模式：识别原卷二维码与学号自动归档留痕，不重新批改、不覆盖原成绩'
      : '可扫描作业、学案以及新教育平台制作带二维码的考试答卷';
    $('scStartBtn').textContent = isCorr ? '开始订正扫描' : '开始扫描';
    $('scTriggerMistakeBtn').hidden = isCorr || state.scannerBatchScanned;
  }

  function runCorrectionScanBatch(viaAutoConvert) {
    if (scanningTimer) return;
    if (state.scannerBatchScanned) {
      toast('本批 5 张演示订正卷已扫入并同步，可前往教师端查看或点击右上角「重置数据」');
      $('scGotoTeacherBtn').hidden = false;
      return;
    }

    if (viaAutoConvert) {
      setScannerMode('correction');
    }

    const device = $('scannerDevice');
    const pill = $('scStatePill');
    const livePanel = $('scLivePanel');
    const liveList = $('scLiveList');
    const summary = $('scLiveSummary');
    const illus = $('scIllustration');

    pill.className = 'sc-state-pill scanning';
    $('scStateText').textContent = '正在扫描订正卷（留痕不批改）…';
    illus.classList.add('is-scanning');
    livePanel.hidden = false;
    summary.hidden = true;
    liveList.innerHTML = '';
    $('scStartBtn').disabled = true;
    $('scTriggerMistakeBtn').hidden = true;

    // 模拟 5 张典型真实纸质卷进纸：1重订 + 2首订 + 1满分误放 + 1缺交异常
    const feedQueue = [
      { code: '20250606', name: '陈思远', tag: '第2轮重订 · 置顶待审', cls: 're', stuId: 's6', action: 'resubmit' },
      { code: '20250610', name: '林嘉豪', tag: '订正留痕已归档', cls: 'ok', stuId: 's10', action: 'submit' },
      { code: '20250611', name: '周雨彤', tag: '订正留痕已归档', cls: 'ok', stuId: 's11', action: 'submit' },
      { code: '20250613', name: '何佳琪', tag: '初扫满分 · 自动分流不占待审', cls: 'skip', stuId: 's13', action: 'exempt' },
      { code: '20250615', name: '黄子墨', tag: '无初扫记录 · 标记待教师确认', cls: 'warn', stuId: 's15', action: 'anomaly' }
    ];

    let idx = 0;
    $('scLiveCounter').textContent = '0 / ' + feedQueue.length + ' 张';
    $('scLiveTag').textContent = '第五章 作业1 · 高二(6)班（识别二维码自动归档）';

    scanningTimer = setInterval(() => {
      const item = feedQueue[idx];
      idx += 1;
      $('scLiveCounter').textContent = idx + ' / ' + feedQueue.length + ' 张';
      const row = document.createElement('div');
      row.className = 'sc-live-item';
      row.innerHTML =
        '<div><span class="sc-live-stu">' + item.name + '</span><span class="sc-live-sub">学号 ' + item.code + '</span></div>' +
        '<span class="sc-live-pill ' + item.cls + '">' + item.tag + '</span>';
      liveList.appendChild(row);
      liveList.scrollTop = liveList.scrollHeight;

      if (idx >= feedQueue.length) {
        clearInterval(scanningTimer);
        scanningTimer = null;
        finishCorrectionScanBatch();
      }
    }, 520);
  }

  function finishCorrectionScanBatch() {
    $('scIllustration').classList.remove('is-scanning');
    $('scStatePill').className = 'sc-state-pill done';
    $('scStateText').textContent = '订正扫描完成 · 已上传同步';
    $('scStartBtn').disabled = false;

    // 真实写入共享业务状态，驱动教师端 & 校级端实时联动
    const cls6 = state.classes['高二(6)班'];
    const nowLabel = '刚刚（新扫入）';

    const s6 = cls6.find((s) => s.id === 's6'); // 陈思远：被打回 -> 第2轮已重订
    if (s6) {
      s6.status = 'resubmit';
      s6.rounds.push({ round: 2, time: nowLabel, img: 'assets/sheet-full-page-1.jpg', status: 'pending', comment: '' });
    }
    const s10 = cls6.find((s) => s.id === 's10'); // 林嘉豪：未订正 -> 已提交
    if (s10) {
      s10.status = 'pending';
      s10.rounds.push({ round: 1, time: nowLabel, img: 'assets/sheet-full-page-1.jpg', status: 'pending', comment: '' });
    }
    const s11 = cls6.find((s) => s.id === 's11'); // 周雨彤：未订正 -> 已提交
    if (s11) {
      s11.status = 'pending';
      s11.rounds.push({ round: 1, time: nowLabel, img: 'assets/sheet-full-page-1.jpg', status: 'pending', comment: '' });
    }

    // 追加“无初扫记录但匹配到初扫无名卷”异常至高二(6)班异常队列
    const anomList = state.anomaliesByScope['course:高二(6)班'];
    if (!anomList.some((a) => a.id === 'anom-noinit-1')) {
      anomList.unshift({
        id: 'anom-noinit-1',
        type: 'no_initial_match_unnamed',
        title: '黄子墨（无初扫记录 · 疑为无名卷 #03）',
        time: nowLabel,
        studentId: 's15',
        studentCode: '20250615',
        studentName: '黄子墨',
        scanImg: 'assets/sheet-full-page-1.jpg',
        unnamedInitial: {
          code: '无名卷 #03',
          score: 78,
          img: 'assets/sheet-full-page-1-initial.jpg',
          wrongQuestions: [
            { q: '第13题(1)', reason: '甲醇燃烧热方程式系数与 ΔH 有误', box: { top: 6, left: 51, width: 48, height: 13 } },
            { q: '第14题(2)', reason: '白磷 P—O 键能计算 x 算错', box: { top: 60, left: 51, width: 48, height: 26 } }
          ]
        },
        reason: '扫描仪识别到学号 20250615（黄子墨），但该生初扫为未交状态；同时系统在初扫池检测到 1 份「无名卷 #03（原分 78 分）」。请对比左右整卷笔迹后选择处理方式。'
      });
    }

    state.scannerBatchScanned = true;
    state.lastSyncMsg = '刚刚通过扫描仪同步高二(6)班 3 份新订正卷（含陈思远第2轮重订），另分流 1 份满分卷、新增 1 份缺交异常卷待处理。';
    state.scannerBatches.unshift({
      time: '刚刚',
      type: 'correction',
      title: '第五章 作业1 硫和二氧化硫 · 高二(6)班',
      count: 5,
      status: '已同步（3待审/1分流/1异常）'
    });

    const summary = $('scLiveSummary');
    summary.hidden = false;
    summary.innerHTML = '<span>共扫描 <b>5 张</b>：3 份进入待审，1 份满分自动分流，1 份异常已提示教师。3 秒后自动恢复常规模式。</span>';
    $('scGotoTeacherBtn').hidden = false;
    updateGlobalBadges();
    toast('已上传 3 份有效订正留痕至教师端，不重新批改');

    // 体现“公用扫描仪防误扫自动回退”设计
    setTimeout(() => {
      if (state.scannerMode === 'correction') {
        setScannerMode('normal');
        $('scStatePill').className = 'sc-state-pill';
        $('scStateText').textContent = '已自动恢复常规模式 · 待扫描…';
      }
    }, 3200);
  }

  function renderScannerStatModal() {
    $('scStatTbody').innerHTML = state.scannerBatches.map((b) => {
      const pill = b.type === 'correction'
        ? '<span class="st-tag st-pending">订正留痕</span>'
        : '<span class="st-tag st-resubmit">常规批改</span>';
      return '<tr><td>' + b.time + '</td><td>' + pill + '</td><td>' + b.title + '</td><td>' + b.count + ' 张</td><td>' + b.status + '</td></tr>';
    }).join('');
  }

  /* =========================================================
     视角 2：教师端 · 作业详情与订正闭环
     ========================================================= */
  function renderTeacherAll() {
    const activeUnlinked = getActiveUnlinked();
    const students = getClassStudents();
    const stats = computeClassStats(students);
    const anomalies = getCurrentAnomalies();

    // 作业标题与未加入课程上下文切换
    if (activeUnlinked) {
      $('awTitleText').textContent = activeUnlinked.title + '　【未加入课程】';
      $('btnBackToCourseHw').hidden = false;
      $('awUnlinkedTip').hidden = false;
      $('teacherClassSelect').hidden = true;
      $('awUnlinkedCls').hidden = false;
      $('awUnlinkedCls').textContent = activeUnlinked.classesText;
      document.querySelectorAll('.sl-tree .tree-row.lesson').forEach((r) => r.classList.remove('active'));
      $('unlinkedDockBtn').classList.add('active');
    } else {
      $('awTitleText').textContent = '第一章　作业4　化学反应的热效应　【配套作业】';
      $('btnBackToCourseHw').hidden = true;
      $('awUnlinkedTip').hidden = true;
      $('teacherClassSelect').hidden = false;
      $('awUnlinkedCls').hidden = true;
      const firstLesson = document.querySelector('.sl-tree .tree-row.lesson');
      if (firstLesson) firstLesson.classList.add('active');
      $('unlinkedDockBtn').classList.remove('active');
    }

    $('tbSubmitted').textContent = String(stats.submittedFirst);
    $('tbMissing').textContent = String(stats.missingFirst);
    $('tbAvgScore').textContent = String(stats.avgScore);
    $('tbCorrRate').textContent = stats.submittedCorr + '/' + stats.need;

    // 异常弱化为紧跟在订正进度后的迷你「!」图标，点击直达异常处理
    const anomIcon = $('tbAnomalyIcon');
    anomIcon.hidden = anomalies.length === 0;
    anomIcon.title = '存在 ' + anomalies.length + ' 份订正异常卷，点击处理';

    // 同步横幅
    const syncBanner = $('awSyncBanner');
    if (state.lastSyncMsg && !activeUnlinked && state.teacherClass === '高二(6)班') {
      syncBanner.hidden = false;
      $('awSyncBannerText').textContent = state.lastSyncMsg;
    } else {
      syncBanner.hidden = true;
    }

    // 视图切换态（工具条保持紧凑「审阅」按钮，不再重复显示「返回题目分析」）
    const isCorr = state.teacherView === 'correction';
    $('viewAnalysis').hidden = isCorr;
    $('viewCorrection').hidden = !isCorr;
    const entryBtn = $('btnToggleCorrView');
    entryBtn.textContent = '审阅';
    entryBtn.classList.toggle('active-view', isCorr);

    renderAnalysisQuestions();
    renderCorrectionWorkspace(students, stats);
    renderReportPanel(students, stats);
    renderUnlinkedDockAndPop();
    updateGlobalBadges();
  }

  function renderAnalysisQuestions() {
    const students = getClassStudents();
    const wrap = $('questionCardList');
    wrap.innerHTML = state.questions.map((q) => {
      const wrongStus = q.wrongStudentIds
        .map((id) => students.find((s) => s.id === id))
        .filter(Boolean);
      const correctedCount = wrongStus.filter((s) => ['pending', 'resubmit', 'passed', 'rejected'].includes(s.status)).length;
      const optionsHtml = q.options.length
        ? '<div class="q-options">' + q.options.map((o) => '<span>' + o + '</span>').join('') + '</div>'
        : '';
      const wrongNamesHtml = wrongStus.length
        ? '<div class="q-wrong-names"><b>本题错题学生（' + wrongStus.length + '人）：</b>' +
          wrongStus.map((s) => s.name + (s.status === 'passed' ? '(已过)' : s.status === 'unsubmitted' ? '(未订)' : '')).join('、') + '</div>'
        : '';

      return (
        '<article class="question-card">' +
          '<div class="q-head">' +
            '<div class="q-head-left"><span class="q-no">第' + q.no + '题</span><span class="q-type">' + q.type + '</span></div>' +
            (wrongStus.length
              ? '<button type="button" class="q-corr-link" data-jump-corr="1">已交订正 ' + correctedCount + '/' + wrongStus.length + ' · 去查订正 →</button>'
              : '') +
          '</div>' +
          '<div class="q-body">' +
            '<div>' + q.stem + '</div>' +
            optionsHtml +
            '<div class="q-meta">' +
              '<span>班级得分率：<b class="' + (q.rate < 70 ? 'q-rate-low' : '') + '">' + q.rate + '%</b>　年级得分率：' + q.gradeRate + '%</span>' +
              '<span>参考答案：' + q.answer + '</span>' +
            '</div>' +
            wrongNamesHtml +
          '</div>' +
        '</article>'
      );
    }).join('');
  }

  function renderCorrectionWorkspace(students, stats) {
    $('corrKpiInline').innerHTML =
      '<span>应订正<b>' + stats.need + '</b>人</span>' +
      '<span>已提交<b>' + stats.submittedCorr + '</b>人（' + stats.submitRate + '%）</span>' +
      '<span>已通过<b class="green">' + stats.passed + '</b></span>' +
      '<span>已打回<b class="red">' + stats.rejected + '</b></span>' +
      '<span>未订正<b>' + stats.unsubmitted + '</b></span>';

    // 筛选胶囊（弱化强制待审，改用中性的“已提交”）
    const filters = [
      { id: 'all', label: '全部应订正', cnt: stats.need },
      { id: 'pending', label: '已提交', cnt: stats.pending },
      { id: 'rejected', label: '已打回', cnt: stats.rejected },
      { id: 'unsubmitted', label: '未订正', cnt: stats.unsubmitted },
      { id: 'passed', label: '已通过', cnt: stats.passed },
      { id: 'exempt', label: '满分无需订正', cnt: stats.exempt }
    ];
    $('corrStatusPills').innerHTML = filters.map((f) =>
      '<button type="button" class="corr-pill ' + (state.corrFilter === f.id ? 'active' : '') + '" data-corr-filter="' + f.id + '">' +
        f.label + '<span class="cnt">' + f.cnt + '</span>' +
      '</button>'
    ).join('');

    // 过滤 & 排序（重订待审 > 待审阅 > 已打回 > 未订正 > 已通过 > 满分）
    const order = { resubmit: 0, pending: 1, rejected: 2, unsubmitted: 3, passed: 4, exempt: 5, missing: 6 };
    const kw = state.corrSearch.trim();
    const rows = students.filter((s) => {
      if (s.status === 'missing') return false;
      if (state.corrFilter === 'all' && s.status === 'exempt') return false;
      if (state.corrFilter === 'pending' && s.status !== 'pending' && s.status !== 'resubmit') return false;
      if (state.corrFilter !== 'all' && state.corrFilter !== 'pending' && s.status !== state.corrFilter) return false;
      if (kw && !s.name.includes(kw) && !s.code.includes(kw)) return false;
      return true;
    }).sort((a, b) => order[a.status] - order[b.status]);

    const tbody = $('corrTableBody');
    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="9" style="text-align:center;padding:28px;color:#8a94ab;">当前筛选条件下暂无学生记录</td></tr>';
    } else {
      tbody.innerHTML = rows.map((s) => {
        const meta = statusMeta(s.status);
        const latest = s.rounds[s.rounds.length - 1];
        const canCheck = s.status === 'pending' || s.status === 'resubmit';
        const checked = state.selectedIds.includes(s.id);
        const roundText = latest ? ('第 ' + latest.round + ' 次 · <span class="tb-sub-time">' + latest.time + '</span>') : '<span class="tb-sub-time">—</span>';

        let commentHtml = '<span class="tb-sub-time">—</span>';
        if (s.status === 'passed' && latest) {
          const safeCmt = escHtml(latest.comment || '已通过');
          commentHtml = '<div class="tb-comment-preview" title="' + safeCmt + '">[' + escHtml(latest.grade || '合格') + '] ' + safeCmt + '</div>';
        } else if (s.status === 'rejected' && latest) {
          const reason = (latest.rejectReasons || []).join('、');
          const safeRej = escHtml(latest.comment || reason);
          commentHtml = '<div class="tb-comment-preview reject" title="' + safeRej + '">打回：' + safeRej + '</div>';
        } else if (s.status === 'resubmit') {
          commentHtml = '<div class="tb-comment-preview" style="color:#4338ca;">已按上次打回重订，请优先复查</div>';
        } else if (s.status === 'exempt') {
          commentHtml = '<span class="tb-sub-time">初扫满分，不计入应订正</span>';
        }

        let actHtml = '<span class="tb-act-link muted">等待扫描</span>';
        if (s.status === 'pending' || s.status === 'resubmit') {
          actHtml = '<button type="button" class="tb-act-link" data-open-review="' + s.id + '">审阅原卷</button>';
        } else if (s.status === 'passed' || s.status === 'rejected') {
          actHtml = '<button type="button" class="tb-act-link" data-open-review="' + s.id + '">查看 / 修改</button>';
        } else if (s.status === 'exempt') {
          actHtml = '<span class="tb-act-link muted">无需操作</span>';
        }

        return (
          '<tr>' +
            '<td class="col-check">' + (canCheck ? '<input type="checkbox" class="corr-row-check" data-sid="' + s.id + '" ' + (checked ? 'checked' : '') + '>' : '') + '</td>' +
            '<td>' + s.code + '</td>' +
            '<td><b>' + s.name + '</b></td>' +
            '<td>' + s.score + ' 分</td>' +
            '<td>' + (s.wrongQuestions.length ? s.wrongQuestions.length + ' 题' : '0 题') + '</td>' +
            '<td><span class="st-tag ' + meta.cls + '">' + meta.label + '</span></td>' +
            '<td>' + roundText + '</td>' +
            '<td>' + commentHtml + '</td>' +
            '<td class="col-act">' + actHtml + '</td>' +
          '</tr>'
        );
      }).join('');
    }

    // 批量选择条与全选框真实联动
    const selectableIds = rows.filter((s) => s.status === 'pending' || s.status === 'resubmit').map((s) => s.id);
    const validSelected = state.selectedIds.filter((id) => selectableIds.includes(id));
    state.selectedIds = validSelected;
    $('corrBatchBar').hidden = validSelected.length === 0;
    $('corrBatchCount').textContent = String(validSelected.length);
    const selectAllEl = $('corrSelectAll');
    selectAllEl.disabled = selectableIds.length === 0;
    selectAllEl.checked = selectableIds.length > 0 && validSelected.length === selectableIds.length;
    selectAllEl.indeterminate = validSelected.length > 0 && validSelected.length < selectableIds.length;

    // 异常卷提醒卡片（支持多条异常卷）
    const anomalies = getCurrentAnomalies();
    const anom = $('corrAnomalyCard');
    if (anomalies.length > 0) {
      anom.hidden = false;
      $('corrAnomalyCountBadge').textContent = anomalies.length + ' 份异常卷';
      $('corrAnomalyText').textContent = anomalies.map((a) => a.title).join('；') + ' — 需人工核对认领，避免遗漏学生订正记录。';
    } else {
      anom.hidden = true;
    }

    $('btnStartQueueReview').disabled = stats.submittedCorr === 0;
    $('btnStartQueueReview').textContent = stats.submittedCorr > 0 ? '查看订正整卷 (' + stats.submittedCorr + ')' : '暂无已交订正';
  }

  function renderReportPanel(students, stats) {
    document.querySelectorAll('.rp-tab').forEach((t) => {
      t.classList.toggle('active', t.getAttribute('data-rp-tab') === state.teacherRpTab);
    });
    const body = $('rpBody');

    if (state.teacherRpTab === 'report') {
      // 还原原项目纯粹的题目得分率明细，去掉多余的订正快捷概览卡片
      body.innerHTML =
        '<div style="color:#6b7690;margin-bottom:8px;font-weight:600;">题目得分率明细</div>' +
        '<table class="score-table"><thead><tr><th>题号</th><th>年级得分率</th><th>本班得分率</th></tr></thead><tbody>' +
        '<tr><td>8</td><td>92.4%</td><td>92.9%</td></tr>' +
        '<tr><td>9</td><td>71.2%</td><td class="low">64.3%</td></tr>' +
        '<tr><td>10</td><td>87.1%</td><td>85.7%</td></tr>' +
        '<tr><td>11</td><td>78.4%</td><td>78.6%</td></tr>' +
        '<tr><td>12</td><td>74.0%</td><td>71.4%</td></tr>' +
        '<tr><td>13</td><td>58.6%</td><td class="low">52.8%</td></tr>' +
        '<tr><td>14</td><td>66.0%</td><td class="low">61.5%</td></tr>' +
        '</tbody></table>';
    } else if (state.teacherRpTab === 'correction') {
      const submittedStus = students.filter((s) => s.rounds && s.rounds.length > 0);
      body.innerHTML =
        '<div class="rp-corr-ring-card">' +
          '<div style="font-weight:700;color:#22315e;">本班订正进度</div>' +
          '<div class="rp-bar"><i style="width:' + stats.submitRate + '%"></i></div>' +
          '<div class="rp-corr-row"><span>应订正人数（除满分）</span><b>' + stats.need + ' 人</b></div>' +
          '<div class="rp-corr-row"><span>已扫描提交</span><b>' + stats.submittedCorr + ' 人（' + stats.submitRate + '%）</b></div>' +
          '<div class="rp-corr-row"><span>已评价 / 通过</span><b>' + stats.passed + ' 人</b></div>' +
          '<div class="rp-corr-row"><span>已打回待重订</span><b style="color:#dc2626;">' + stats.rejected + ' 人</b></div>' +
        '</div>' +
        '<div style="font-weight:700;color:#22315e;margin-bottom:6px;">已交订正学生（点击看整卷）</div>' +
        '<div class="rp-pending-list">' +
          (submittedStus.length
            ? submittedStus.map((s) =>
                '<div class="rp-stu-item" data-open-review="' + s.id + '">' +
                  '<div><b>' + s.name + '</b> <span style="color:#8a94ab;font-size:11px;">' + s.score + '分</span></div>' +
                  '<span class="st-tag ' + statusMeta(s.status).cls + '">' + statusMeta(s.status).label + '</span>' +
                '</div>'
              ).join('')
            : '<div style="padding:18px;text-align:center;color:#8a94ab;background:#fff;border-radius:8px;">暂无已提交订正卷</div>') +
        '</div>';
    } else if (state.teacherRpTab === 'scores') {
      const sorted = students.filter((s) => typeof s.score === 'number').sort((a, b) => b.score - a.score);
      body.innerHTML =
        '<table class="score-table"><thead><tr><th>姓名</th><th>原成绩</th><th>订正状态</th></tr></thead><tbody>' +
        sorted.map((s) => '<tr><td>' + s.name + '</td><td><b>' + s.score + '</b></td><td>' + statusMeta(s.status).label + '</td></tr>').join('') +
        '</tbody></table>';
    } else {
      body.innerHTML = '<div style="padding:24px 10px;text-align:center;color:#8a94ab;">作业本原卷按学生归档，保留「初扫原卷」与「订正卷」双影像，互不覆盖。</div>';
    }
  }

  /* =========================================================
     沉浸式原卷订正审阅工作台
     ========================================================= */
  function getReviewableQueue() {
    const order = { resubmit: 0, pending: 1, rejected: 2, passed: 3 };
    return getClassStudents()
      .filter((s) => s.rounds && s.rounds.length > 0)
      .sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9));
  }

  function openReviewModal(studentId) {
    const students = getClassStudents();
    const stu = students.find((s) => s.id === studentId);
    if (!stu || !stu.rounds.length) {
      toast('该生尚未扫描上传订正卷');
      return;
    }
    reviewState.open = true;
    reviewState.studentId = studentId;
    reviewState.roundIndex = stu.rounds.length - 1;
    reviewState.imgMode = 'corrected';
    reviewState.holdingOriginal = false;
    reviewState.zoom = 1;
    reviewState.rotate = 0;
    reviewState.grade = stu.grade || '订正合格';
    reviewState.rejectQuestions = [];

    $('rvRejectPanel').hidden = true;
    $('rvHighlightBox').hidden = true;
    $('reviewMask').hidden = false;
    renderReviewModal();
  }

  function closeReviewModal() {
    reviewState.open = false;
    $('reviewMask').hidden = true;
  }

  function renderReviewModal() {
    const queue = getReviewableQueue();
    const idx = queue.findIndex((s) => s.id === reviewState.studentId);
    const stu = queue[idx];
    if (!stu) {
      closeReviewModal();
      return;
    }

    const round = stu.rounds[reviewState.roundIndex] || stu.rounds[stu.rounds.length - 1];
    const meta = statusMeta(stu.status);

    $('rvRoundBadge').textContent = '第 ' + round.round + ' 次订正';
    $('rvStudentTitle').textContent = stu.name;
    $('rvStudentSub').textContent = '学号 ' + stu.code + ' · 初扫 ' + stu.score + ' 分 · 错 ' + stu.wrongQuestions.length + ' 题';
    $('rvStatusTag').textContent = meta.label;
    $('rvStatusTag').className = 'rv-status-tag st-tag ' + meta.cls;
    $('rvQueuePos').textContent = (idx + 1) + ' / ' + queue.length;
    $('rvPrevBtn').disabled = idx <= 0;
    $('rvNextBtn').disabled = idx >= queue.length - 1;

    // 图像模式与增强
    const enhanced = $('rvRedEnhance').checked;
    const isCompare = reviewState.imgMode === 'compare';
    $('rvSingleStage').hidden = isCompare;
    $('rvCompareStage').hidden = !isCompare;

    document.querySelectorAll('.rv-mode-btn[data-img-mode]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-img-mode') === reviewState.imgMode);
    });

    const showingInitial = reviewState.holdingOriginal;
    const isHistoryRound = reviewState.roundIndex < stu.rounds.length - 1;
    $('rvMainImg').src = showingInitial ? stu.initialImg : round.img;
    $('rvMainImg').classList.toggle('red-enhanced', enhanced && !showingInitial);
    $('rvSheetWatermark').textContent = showingInitial
      ? '初扫批改整卷（松开恢复订正卷）'
      : '二次扫描 · 第 ' + round.round + ' 次订正整卷' + (isHistoryRound ? '（历史轮次 · 仅回看）' : '（可拖动浏览，点击错题定位）');
    $('rvSheetWatermark').classList.toggle('initial', showingInitial);
    $('rvPassBtn').textContent = isHistoryRound ? '通过最新第 ' + stu.rounds.length + ' 轮' : '通过订正';

    $('rvCompareInitialImg').src = stu.initialImg;
    $('rvCompareCorrectedImg').src = round.img;
    $('rvCompareCorrectedImg').classList.toggle('red-enhanced', enhanced);

    $('rvZoomVal').textContent = Math.round(reviewState.zoom * 100) + '%';
    $('rvSheetFrame').style.transform = 'scale(' + reviewState.zoom + ') rotate(' + reviewState.rotate + 'deg)';

    // 错题锚点定位芯片
    $('rvAnchorChips').innerHTML = stu.wrongQuestions.map((wq, i) =>
      '<button type="button" class="rv-anchor-chip" data-anchor-idx="' + i + '">' + wq.q + '</button>'
    ).join('') + '<button type="button" class="rv-anchor-chip" data-anchor-clear="1" style="border-color:rgba(148,163,184,.4);background:transparent;color:#cbd5e1;">清除框选</button>';

    // 时间线（多轮留痕）
    $('rvRoundTip').textContent = stu.rounds.length > 1 ? '共 ' + stu.rounds.length + ' 轮，点击切换历史卷' : '首次提交';
    $('rvTimeline').innerHTML = stu.rounds.map((r, i) => {
      const stTxt = r.status === 'passed' ? '已通过' : r.status === 'rejected' ? '已打回' : '已提交';
      const stCls = r.status === 'passed' ? 'st-passed' : r.status === 'rejected' ? 'st-rejected' : 'st-pending';
      return (
        '<div class="rv-tl-item ' + (i === reviewState.roundIndex ? 'active' : '') + '" data-round-idx="' + i + '">' +
          '<div class="rv-tl-top"><span>第 ' + r.round + ' 次扫描 · ' + escHtml(r.time) + '</span><span class="st-tag ' + stCls + '">' + stTxt + '</span></div>' +
          (r.comment ? '<div class="rv-tl-note">' + escHtml(r.comment) + '</div>' : '<div class="rv-tl-note">已归档订正整卷，可浏览或按需评价</div>') +
        '</div>'
      );
    }).join('');

    // 右侧错题清单
    $('rvWrongList').innerHTML = stu.wrongQuestions.map((wq, i) =>
      '<div class="rv-wrong-item" data-anchor-idx="' + i + '">' +
        '<span class="rv-wrong-q">' + wq.q + '</span>' +
        '<span>' + wq.reason + '</span>' +
      '</div>'
    ).join('');

    // 评价档位与评语回显
    document.querySelectorAll('.rv-grade-opt').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-grade') === reviewState.grade);
    });
    $('rvCommentInput').value = round.status === 'passed' ? (round.comment || '') : '';

    // 打回题号芯片
    $('rvRejectQChips').innerHTML = stu.wrongQuestions.map((wq) =>
      '<button type="button" class="rv-rq-chip ' + (reviewState.rejectQuestions.includes(wq.q) ? 'selected' : '') + '" data-rq="' + wq.q + '">' + wq.q + '</button>'
    ).join('');
  }

  function highlightQuestionBox(qIdx) {
    const stu = getClassStudents().find((s) => s.id === reviewState.studentId);
    if (!stu || !stu.wrongQuestions[qIdx]) return;
    if (reviewState.imgMode === 'compare') {
      reviewState.imgMode = 'corrected';
      renderReviewModal();
    }
    const wq = stu.wrongQuestions[qIdx];
    const box = $('rvHighlightBox');
    box.hidden = false;
    box.style.top = wq.box.top + '%';
    box.style.left = wq.box.left + '%';
    box.style.width = wq.box.width + '%';
    box.style.height = wq.box.height + '%';
    $('rvHlTag').textContent = wq.q + ' · ' + wq.reason;

    document.querySelectorAll('.rv-anchor-chip').forEach((c) => {
      c.classList.toggle('active', Number(c.getAttribute('data-anchor-idx')) === qIdx);
    });
    box.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function advanceToNextPending(currentId) {
    if (!$('rvAutoNext').checked) {
      renderReviewModal();
      return;
    }
    const pendingNext = getReviewableQueue().find((s) => s.id !== currentId && (s.status === 'pending' || s.status === 'resubmit'));
    if (pendingNext) {
      openReviewModal(pendingNext.id);
    } else {
      closeReviewModal();
      toast('太棒了！本班所有待审阅订正卷已全部处理完毕');
    }
  }

  function handlePassStudent() {
    const stu = getClassStudents().find((s) => s.id === reviewState.studentId);
    if (!stu) return;
    const latest = stu.rounds[stu.rounds.length - 1];
    const comment = $('rvCommentInput').value.trim() || '订正合格，已确认原卷订正痕迹。';
    stu.status = 'passed';
    stu.grade = reviewState.grade;
    latest.status = 'passed';
    latest.grade = reviewState.grade;
    latest.comment = comment;

    renderTeacherAll();
    toast('已通过「' + stu.name + '」的订正（' + reviewState.grade + '）');
    advanceToNextPending(stu.id);
  }

  function handleRejectStudent() {
    const checkedReasons = Array.from(document.querySelectorAll('#rvRejectReasons input:checked')).map((i) => i.value);
    if (!checkedReasons.length) {
      toast('请至少勾选一项打回原因，方便学生明确如何重订');
      return;
    }
    const stu = getClassStudents().find((s) => s.id === reviewState.studentId);
    if (!stu) return;
    const latest = stu.rounds[stu.rounds.length - 1];
    const extraNote = $('rvRejectNote').value.trim();
    const qPrefix = reviewState.rejectQuestions.length ? ('[' + reviewState.rejectQuestions.join('、') + '] ') : '';
    const finalMsg = qPrefix + checkedReasons.join('、') + (extraNote ? '；' + extraNote : '');

    stu.status = 'rejected';
    latest.status = 'rejected';
    latest.rejectReasons = checkedReasons;
    latest.rejectQuestions = reviewState.rejectQuestions.slice();
    latest.comment = finalMsg;

    // 清空表单状态
    document.querySelectorAll('#rvRejectReasons input').forEach((i) => { i.checked = false; });
    $('rvRejectNote').value = '';
    $('rvRejectPanel').hidden = true;

    renderTeacherAll();
    toast('已打回「' + stu.name + '」重订，重扫后将自动置顶为「重订待审」');
    advanceToNextPending(stu.id);
  }

  /* =========================================================
     视角 3：校级端 · 订正情况统计（实时联动教师端数据）
     ========================================================= */
  let schoolActiveTab = 'class';

  function getMergedSchoolRows() {
    const rangeMul = $('schRange').value === 'week' ? 0.35 : $('schRange').value === 'term' ? 2.4 : 1;
    const gradeFilter = $('schGrade').value;
    const subjectFilter = $('schSubject').value;

    return state.schoolBase.classes
      .map((row) => {
        let need = Math.round(row.baseNeed * rangeMul);
        let submitted = Math.round(row.baseSubmitted * rangeMul);
        let reviewed = Math.round(row.baseReviewed * rangeMul);
        let passed = Math.round(row.basePassed * rangeMul);
        let rejected = Math.round(row.baseRejected * rangeMul);

        // 把当前实时操作的 6班 / 7班本次作业数据实时叠加进去！
        if (row.liveClassKey && state.classes[row.liveClassKey]) {
          const live = computeClassStats(state.classes[row.liveClassKey]);
          need += live.need;
          submitted += live.submittedCorr;
          reviewed += live.reviewedCorr;
          passed += live.passed;
          rejected += live.rejected;
        }
        const pending = Math.max(0, submitted - reviewed);
        const submitRate = need ? Math.round((submitted / need) * 1000) / 10 : 0;
        const reviewRate = submitted ? Math.round((reviewed / submitted) * 1000) / 10 : 0;
        const passRate = reviewed ? Math.round((passed / reviewed) * 1000) / 10 : 0;
        const warn = submitRate < 75 || pending >= 20;

        return {
          ...row,
          need, submitted, reviewed, passed, rejected, pending,
          submitRate, reviewRate, passRate, warn
        };
      })
      .filter((r) => (gradeFilter === 'all' || r.grade === gradeFilter) && (subjectFilter === 'all' || r.subject === subjectFilter));
  }

  function renderSchoolAll() {
    const rows = getMergedSchoolRows();
    const totalAssignments = rows.reduce((a, r) => a + r.assignments, 0);
    const totalNeed = rows.reduce((a, r) => a + r.need, 0);
    const totalSub = rows.reduce((a, r) => a + r.submitted, 0);
    const totalRev = rows.reduce((a, r) => a + r.reviewed, 0);
    const totalPass = rows.reduce((a, r) => a + r.passed, 0);
    const totalPending = rows.reduce((a, r) => a + r.pending, 0);

    const avgSubRate = totalNeed ? ((totalSub / totalNeed) * 100).toFixed(1) : '0.0';
    const avgRevRate = totalSub ? ((totalRev / totalSub) * 100).toFixed(1) : '0.0';
    const avgPassRate = totalRev ? ((totalPass / totalRev) * 100).toFixed(1) : '0.0';

    $('schKpiGrid').innerHTML =
      '<div class="sch-kpi">' +
        '<div class="sch-kpi-hd"><span>开展二次订正作业</span><span>覆盖率 78.5%</span></div>' +
        '<div class="sch-kpi-val">' + totalAssignments + '<small>份</small></div>' +
        '<div class="sch-kpi-sub"><span>累计应订正 ' + totalNeed.toLocaleString() + ' 人次</span><span class="sch-delta up">+12.4% 环比</span></div>' +
      '</div>' +
      '<div class="sch-kpi">' +
        '<div class="sch-kpi-hd"><span>学生订正提交率</span><span>排除满分学生</span></div>' +
        '<div class="sch-kpi-val">' + avgSubRate + '<small>%</small></div>' +
        '<div class="sch-kpi-sub"><span>已二次扫描 ' + totalSub.toLocaleString() + ' 人次</span><span class="sch-delta up">+3.2%</span></div>' +
      '</div>' +
      '<div class="sch-kpi">' +
        '<div class="sch-kpi-hd"><span>教师审阅完成率</span><span>含通过与打回</span></div>' +
        '<div class="sch-kpi-val">' + avgRevRate + '<small>%</small></div>' +
        '<div class="sch-kpi-sub"><span>待审积压 ' + totalPending + ' 份</span><span class="sch-delta ' + (totalPending > 80 ? 'warn' : 'up') + '">' + (totalPending > 80 ? '需督促审阅' : '进度良好') + '</span></div>' +
      '</div>' +
      '<div class="sch-kpi">' +
        '<div class="sch-kpi-hd"><span>订正审阅通过率</span><span>反映讲评实效</span></div>' +
        '<div class="sch-kpi-val">' + avgPassRate + '<small>%</small></div>' +
        '<div class="sch-kpi-sub"><span>累计打回重订 ' + (totalRev - totalPass) + ' 人次</span><span class="sch-delta up">闭环有效</span></div>' +
      '</div>';

    // 学科对比柱状条
    const subjectMap = {};
    rows.forEach((r) => {
      if (!subjectMap[r.subject]) subjectMap[r.subject] = { name: r.subject, need: 0, sub: 0, rev: 0, pass: 0, assignments: 0 };
      const s = subjectMap[r.subject];
      s.need += r.need; s.sub += r.submitted; s.rev += r.reviewed; s.pass += r.passed; s.assignments += r.assignments;
    });
    const subjectList = Object.values(subjectMap).map((s) => ({
      ...s,
      submitRate: s.need ? Math.round((s.sub / s.need) * 100) : 0,
      reviewRate: s.sub ? Math.round((s.rev / s.sub) * 100) : 0,
      passRate: s.rev ? Math.round((s.pass / s.rev) * 100) : 0
    }));

    $('schSubjectBars').innerHTML = subjectList.length
      ? subjectList.map((s) =>
          '<div class="ssb-row">' +
            '<span class="ssb-name">' + s.name + '</span>' +
            '<div class="ssb-tracks">' +
              '<div class="ssb-track p" title="学生订正率 ' + s.submitRate + '%"><i style="width:' + s.submitRate + '%"></i></div>' +
              '<div class="ssb-track g" title="教师审阅率 ' + s.reviewRate + '%"><i style="width:' + s.reviewRate + '%"></i></div>' +
            '</div>' +
            '<span class="ssb-vals">' + s.submitRate + '% / ' + s.reviewRate + '%</span>' +
          '</div>'
        ).join('')
      : '<div style="padding:20px;text-align:center;color:#94a3b8;">当前筛选条件下暂无学科数据</div>';

    // 近 6 周趋势图（最后一点“本周”与当前实时计算口径同步）
    const trend = state.schoolBase.weeklyTrend.map((d, i, arr) => (
      i === arr.length - 1
        ? { week: d.week, submit: Math.round(Number(avgSubRate)), review: Math.round(Number(avgRevRate)) }
        : d
    ));
    const ptsSub = trend.map((d, i) => (28 + i * 64) + ',' + (132 - d.submit * 1.15)).join(' ');
    const ptsRev = trend.map((d, i) => (28 + i * 64) + ',' + (132 - d.review * 1.15)).join(' ');
    $('schTrendWrap').innerHTML =
      '<svg viewBox="0 0 380 156" preserveAspectRatio="none">' +
        '<line x1="20" y1="30" x2="365" y2="30" stroke="#edf1f8" stroke-dasharray="3 3"/>' +
        '<line x1="20" y1="70" x2="365" y2="70" stroke="#edf1f8" stroke-dasharray="3 3"/>' +
        '<line x1="20" y1="110" x2="365" y2="110" stroke="#edf1f8" stroke-dasharray="3 3"/>' +
        '<polyline fill="none" stroke="#6a4df4" stroke-width="2.4" points="' + ptsSub + '"/>' +
        '<polyline fill="none" stroke="#20b86a" stroke-width="2.4" stroke-dasharray="5 3" points="' + ptsRev + '"/>' +
        trend.map((d, i) =>
          '<circle cx="' + (28 + i * 64) + '" cy="' + (132 - d.submit * 1.15) + '" r="3.5" fill="#6a4df4"/>' +
          '<text x="' + (28 + i * 64) + '" y="149" text-anchor="middle" font-size="10.5" fill="#7a869e">' + d.week + '</text>'
        ).join('') +
      '</svg>';

    renderSchoolTable(rows, subjectList);
  }

  function renderSchoolTable(rows, subjectList) {
    const onlyWarn = $('schOnlyWarn').checked;
    const head = $('schTableHead');
    const body = $('schTableBody');

    if (schoolActiveTab === 'class') {
      head.innerHTML = '<tr><th>班级</th><th>学科 / 任课教师</th><th>订正作业数</th><th>应订正人次</th><th>学生订正率</th><th>教师审阅率</th><th>待审积压</th><th>通过率</th><th>操作</th></tr>';
      const list = onlyWarn ? rows.filter((r) => r.warn) : rows;
      body.innerHTML = list.length ? list.map((r) =>
        '<tr>' +
          '<td><b>' + r.name + '</b>' + (r.liveClassKey ? ' <span class="st-tag st-resubmit">实时联动</span>' : '') + '</td>' +
          '<td>' + r.subject + ' · ' + r.teacher + '</td>' +
          '<td>' + r.assignments + ' 份</td>' +
          '<td>' + r.need + '</td>' +
          '<td><span class="sch-rate-bar"><span class="sch-rate-track ' + (r.submitRate < 75 ? 'low' : '') + '"><i style="width:' + r.submitRate + '%"></i></span><span class="' + (r.submitRate < 75 ? 'sch-warn-txt' : '') + '">' + r.submitRate + '%</span></span></td>' +
          '<td>' + r.reviewRate + '%</td>' +
          '<td class="' + (r.pending >= 20 ? 'sch-warn-txt' : '') + '">' + r.pending + ' 份</td>' +
          '<td>' + r.passRate + '%</td>' +
          '<td>' + (r.liveClassKey
            ? '<button type="button" class="tb-act-link" data-drill-class="' + r.liveClassKey + '">查看明细</button>'
            : '<button type="button" class="tb-act-link" data-demo-toast="已打开 ' + r.name + ' 订正明细抽屉">查看明细</button>') + '</td>' +
        '</tr>'
      ).join('') : '<tr><td colspan="9" style="text-align:center;padding:22px;color:#8a94ab;">当前无预警班级</td></tr>';
    } else if (schoolActiveTab === 'subject') {
      head.innerHTML = '<tr><th>学科</th><th>开展订正作业数</th><th>应订正总人次</th><th>已提交订正</th><th>学生订正率</th><th>教师审阅率</th><th>审阅通过率</th></tr>';
      body.innerHTML = subjectList.map((s) =>
        '<tr><td><b>' + s.name + '</b></td><td>' + s.assignments + ' 份</td><td>' + s.need + '</td><td>' + s.sub + '</td><td><b>' + s.submitRate + '%</b></td><td>' + s.reviewRate + '%</td><td>' + s.passRate + '%</td></tr>'
      ).join('');
    } else {
      head.innerHTML = '<tr><th>教师</th><th>任教学科</th><th>负责班级</th><th>收到订正卷</th><th>已审阅卷数</th><th>审阅完成率</th><th>待审积压</th></tr>';
      const list = onlyWarn ? rows.filter((r) => r.pending >= 20) : rows;
      body.innerHTML = list.map((r) =>
        '<tr><td><b>' + r.teacher + '</b></td><td>' + r.subject + '</td><td>' + r.name + '</td><td>' + r.submitted + '</td><td>' + r.reviewed + '</td><td>' + r.reviewRate + '%</td><td class="' + (r.pending >= 20 ? 'sch-warn-txt' : '') + '">' + r.pending + ' 份</td></tr>'
      ).join('');
    }
  }

  /* =========================================================
     事件绑定
     ========================================================= */
  // 顶部角色切换
  document.querySelectorAll('.demo-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchRole(btn.getAttribute('data-role-view')));
  });

  // 方案要点抽屉 & 重置数据
  $('btnOpenGuide').addEventListener('click', () => { $('guideMask').hidden = false; });
  $('guideClose').addEventListener('click', () => { $('guideMask').hidden = true; });
  $('guideMask').addEventListener('click', (e) => { if (e.target === $('guideMask')) $('guideMask').hidden = true; });

  $('btnResetDemo').addEventListener('click', () => {
    if (scanningTimer) { clearInterval(scanningTimer); scanningTimer = null; }
    state = window.DEMO_DATA_FACTORY();
    $('scLivePanel').hidden = true;
    $('scGotoTeacherBtn').hidden = true;
    $('scStatePill').className = 'sc-state-pill';
    $('scStateText').textContent = '待扫描…';
    $('scIllustration').classList.remove('is-scanning');
    $('scStartBtn').disabled = false;
    $('teacherClassSelect').value = '高二(6)班';
    setScannerMode('normal');
    closeReviewModal();
    closeAnomalyModal();
    hideUnlinkedPop();
    renderTeacherAll();
    renderSchoolAll();
    toast('已重置全部演示数据');
  });

  // 扫描仪事件
  document.querySelectorAll('.sc-mode-opt').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (scanningTimer) return;
      setScannerMode(btn.getAttribute('data-scan-mode'));
    });
  });

  document.querySelectorAll('.sc-nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-sc-nav');
      if (target !== 'quick') {
        toast('演示聚焦「一键扫描」订正流程，「' + btn.textContent.trim() + '」保持原有功能不变');
      }
    });
  });

  $('scSettingsBtn').addEventListener('click', () => toast('扫描仪设置：已开启“订正模式闲置 3 分钟自动恢复常规扫描”'));

  $('scStartBtn').addEventListener('click', () => {
    if (state.scannerMode === 'correction') {
      runCorrectionScanBatch(false);
    } else {
      toast('常规批改扫描：识别新作业并走云端阅卷出分流程（可切到「订正扫描」体验二次扫描留痕）');
    }
  });

  // 演示“忘切模式”智能拦截
  $('scTriggerMistakeBtn').addEventListener('click', () => {
    $('scDetectMask').hidden = false;
  });
  $('scDetectCancel').addEventListener('click', () => { $('scDetectMask').hidden = true; });
  $('scDetectOverwrite').addEventListener('click', () => {
    $('scDetectMask').hidden = true;
    toast('已按常规重扫覆盖原扫描图（仅用于卡纸/模糊补扫）');
  });
  $('scDetectConvert').addEventListener('click', () => {
    $('scDetectMask').hidden = true;
    runCorrectionScanBatch(true);
  });

  $('scStatLink').addEventListener('click', () => {
    renderScannerStatModal();
    $('scStatMask').hidden = false;
  });
  $('scStatClose').addEventListener('click', () => { $('scStatMask').hidden = true; });
  $('scStatMask').addEventListener('click', (e) => { if (e.target === $('scStatMask')) $('scStatMask').hidden = true; });

  $('scGotoTeacherBtn').addEventListener('click', () => {
    state.activeAssignmentScope = 'course';
    state.teacherClass = '高二(6)班';
    $('teacherClassSelect').value = '高二(6)班';
    state.teacherView = 'correction';
    state.corrFilter = 'pending';
    switchRole('teacher');
  });

  // 教师端事件
  $('teacherClassSelect').addEventListener('change', (e) => {
    state.teacherClass = e.target.value;
    state.selectedIds = [];
    renderTeacherAll();
  });

  $('btnToggleCorrView').addEventListener('click', () => {
    state.teacherView = state.teacherView === 'correction' ? 'analysis' : 'correction';
    renderTeacherAll();
  });
  $('btnBackToAnalysis').addEventListener('click', () => {
    state.teacherView = 'analysis';
    renderTeacherAll();
  });
  $('awSyncGoBtn').addEventListener('click', () => {
    state.teacherView = 'correction';
    state.corrFilter = 'pending';
    renderTeacherAll();
  });
  $('dxBellBtn').addEventListener('click', () => {
    const anoms = getCurrentAnomalies();
    if (anoms.length > 0) {
      openAnomalyModal();
    } else {
      state.teacherView = 'correction';
      renderTeacherAll();
      toast('已定位至订正列表');
    }
  });

  $('btnStartQueueReview').addEventListener('click', () => {
    const queue = getReviewableQueue();
    if (queue.length > 0) openReviewModal(queue[0].id);
    else toast('当前暂无已提交订正卷');
  });

  // 整卷视口支持鼠标拖拽平移（放大看双栏局部更跟手）
  (function initViewportDragPan() {
    const vp = $('rvViewport');
    let panning = false, startX = 0, startY = 0, sl = 0, st = 0;
    vp.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || reviewState.imgMode === 'compare') return;
      panning = true;
      startX = e.clientX;
      startY = e.clientY;
      sl = vp.scrollLeft;
      st = vp.scrollTop;
      vp.classList.add('dragging');
    });
    window.addEventListener('mousemove', (e) => {
      if (!panning) return;
      vp.scrollLeft = sl - (e.clientX - startX);
      vp.scrollTop = st - (e.clientY - startY);
    });
    window.addEventListener('mouseup', () => {
      if (!panning) return;
      panning = false;
      vp.classList.remove('dragging');
    });
  })();

  $('corrSearchInput').addEventListener('input', (e) => {
    state.corrSearch = e.target.value;
    renderTeacherAll();
  });

  $('corrSelectAll').addEventListener('change', (e) => {
    const checked = e.target.checked;
    const boxes = document.querySelectorAll('.corr-row-check');
    state.selectedIds = checked ? Array.from(boxes).map((b) => b.getAttribute('data-sid')) : [];
    renderTeacherAll();
  });

  $('btnBatchPass').addEventListener('click', () => {
    const students = getClassStudents();
    let count = 0;
    state.selectedIds.forEach((id) => {
      const s = students.find((x) => x.id === id);
      if (s && (s.status === 'pending' || s.status === 'resubmit')) {
        s.status = 'passed';
        s.grade = '订正合格';
        const latest = s.rounds[s.rounds.length - 1];
        if (latest) { latest.status = 'passed'; latest.grade = '订正合格'; latest.comment = '批量确认订正合格'; }
        count += 1;
      }
    });
    state.selectedIds = [];
    renderTeacherAll();
    toast('已批量通过 ' + count + ' 名学生的订正');
  });
  $('btnBatchClear').addEventListener('click', () => {
    state.selectedIds = [];
    renderTeacherAll();
  });

  /* =========================================================
     左下角：其他未加入课程作业入口 + Hover 浮窗订正提醒
     ========================================================= */
  const unlinkedDock = $('unlinkedDock');
  const unlinkedDockBtn = $('unlinkedDockBtn');
  const unlinkedPop = $('unlinkedPop');
  document.body.appendChild(unlinkedPop);
  let unlinkedHideTimer = null;

  function positionUnlinkedPop() {
    const r = unlinkedDockBtn.getBoundingClientRect();
    const w = unlinkedPop.offsetWidth || 388;
    const h = unlinkedPop.offsetHeight || 420;
    unlinkedPop.style.left = Math.max(12, Math.min(r.right + 10, window.innerWidth - w - 12)) + 'px';
    unlinkedPop.style.top = Math.max(50, Math.min(r.bottom - h, window.innerHeight - h - 12)) + 'px';
  }
  function showUnlinkedPop() {
    clearTimeout(unlinkedHideTimer);
    renderUnlinkedDockAndPop();
    unlinkedPop.classList.add('show');
    unlinkedDockBtn.classList.add('open');
    unlinkedDockBtn.setAttribute('aria-expanded', 'true');
    positionUnlinkedPop();
  }
  function hideUnlinkedPop() {
    clearTimeout(unlinkedHideTimer);
    unlinkedPop.classList.remove('show');
    unlinkedDockBtn.classList.remove('open');
    unlinkedDockBtn.setAttribute('aria-expanded', 'false');
  }
  function scheduleHideUnlinkedPop() {
    clearTimeout(unlinkedHideTimer);
    unlinkedHideTimer = setTimeout(hideUnlinkedPop, 220);
  }

  function renderUnlinkedDockAndPop() {
    const listHtml = state.unlinkedAssignments.map((u) => {
      const st = computeClassStats(u.students);
      const anoms = state.anomaliesByScope['unlinked:' + u.id] || [];

      const isActive = state.activeAssignmentScope === ('unlinked:' + u.id);
      let tagsHtml = '';
      if (st.submittedCorr > 0 || anoms.length > 0) {
        tagsHtml =
          '<div class="upi-corr-tags">' +
            '<span class="upi-tag prog">订正 ' + st.submittedCorr + '/' + st.need + '</span>' +
            (anoms.length > 0
              ? '<button type="button" class="upi-warn-ic" data-unlinked-anom="' + u.id + '" title="存在 ' + anoms.length + ' 份订正异常卷，点击处理">!</button>'
              : '') +
            '<span class="upi-quick-go">查看 →</span>' +
          '</div>';
      }

      return (
        '<div class="upi-card ' + (isActive ? 'active' : '') + '" data-unlinked-id="' + u.id + '">' +
          '<div class="upi-top"><span class="upi-name">' + escHtml(u.title) + '</span></div>' +
          '<div class="upi-meta"><span>班级 ' + escHtml(u.classesText) + '</span><span>时间 ' + escHtml(u.time) + '</span></div>' +
          tagsHtml +
        '</div>'
      );
    }).join('');

    $('unlinkedList').innerHTML = listHtml;
    $('unlinkedDockCount').textContent = String(state.unlinkedAssignments.length);
    $('unlinkedPopCount').textContent = String(state.unlinkedAssignments.length);
    $('unlinkedDockPendingTxt').textContent = '2 张通用题卡待设置';
    unlinkedDockBtn.classList.add('has-pending');

    if (unlinkedPop.classList.contains('show')) positionUnlinkedPop();
  }

  unlinkedDockBtn.addEventListener('mouseenter', showUnlinkedPop);
  unlinkedDockBtn.addEventListener('mouseleave', scheduleHideUnlinkedPop);
  unlinkedDockBtn.addEventListener('click', (e) => { e.stopPropagation(); showUnlinkedPop(); });
  unlinkedPop.addEventListener('mouseenter', () => clearTimeout(unlinkedHideTimer));
  unlinkedPop.addEventListener('mouseleave', scheduleHideUnlinkedPop);
  document.addEventListener('click', (e) => {
    if (unlinkedPop.classList.contains('show') && !unlinkedDock.contains(e.target) && !unlinkedPop.contains(e.target)) {
      hideUnlinkedPop();
    }
  });
  window.addEventListener('resize', () => { if (unlinkedPop.classList.contains('show')) positionUnlinkedPop(); });

  unlinkedPop.addEventListener('click', (e) => {
    const anomBtn = e.target.closest('[data-unlinked-anom]');
    if (anomBtn) {
      e.stopPropagation();
      const uid = anomBtn.getAttribute('data-unlinked-anom');
      state.activeAssignmentScope = 'unlinked:' + uid;
      state.teacherView = 'correction';
      state.corrFilter = 'all';
      state.selectedIds = [];
      hideUnlinkedPop();
      renderTeacherAll();
      openAnomalyModal();
      return;
    }
    const card = e.target.closest('[data-unlinked-id]');
    if (card) {
      const uid = card.getAttribute('data-unlinked-id');
      state.activeAssignmentScope = 'unlinked:' + uid;
      state.teacherView = 'correction';
      state.corrFilter = 'all';
      state.selectedIds = [];
      hideUnlinkedPop();
      renderTeacherAll();
      return;
    }
  });

  $('btnBackToCourseHw').addEventListener('click', () => {
    state.activeAssignmentScope = 'course';
    state.selectedIds = [];
    renderTeacherAll();
  });
  document.querySelectorAll('.sl-tree .tree-row.lesson').forEach((row, idx) => {
    row.addEventListener('click', () => {
      if (idx === 0) {
        state.activeAssignmentScope = 'course';
        state.selectedIds = [];
        renderTeacherAll();
      } else {
        toast('演示聚焦「课时1 硫和二氧化硫」及左下角未加入课程作业订正');
      }
    });
  });

  /* =========================================================
     订正异常卷核对与处理弹窗（学号识别失败 + 无初扫匹配无名卷）
     ========================================================= */
  let activeAnomId = null;

  function openAnomalyModal() {
    const list = getCurrentAnomalies();
    if (!list.length) {
      toast('当前作业已无待处理异常卷');
      return;
    }
    activeAnomId = list[0].id;
    $('anomalyMask').hidden = false;
    renderAnomalyModal();
  }

  function closeAnomalyModal() {
    $('anomalyMask').hidden = true;
    activeAnomId = null;
  }

  function removeAnomalyById(anomId) {
    const key = getScopeKey();
    state.anomaliesByScope[key] = (state.anomaliesByScope[key] || []).filter((a) => a.id !== anomId);
    const left = state.anomaliesByScope[key];
    renderTeacherAll();
    if (left.length > 0) {
      activeAnomId = left[0].id;
      renderAnomalyModal();
    } else {
      closeAnomalyModal();
      toast('当前作业所有订正异常卷已全部处理完毕');
    }
  }

  function renderAnomalyModal() {
    const list = getCurrentAnomalies();
    if (!list.length) { closeAnomalyModal(); return; }
    let cur = list.find((a) => a.id === activeAnomId) || list[0];
    activeAnomId = cur.id;
    const curIdx = list.indexOf(cur);
    $('anomModalProgress').textContent = (curIdx + 1) + ' / ' + list.length + ' 份待处理';

    $('anomList').innerHTML = list.map((a) => {
      const isNoInit = a.type === 'no_initial_match_unnamed';
      return (
        '<div class="anom-item ' + (a.id === cur.id ? 'active' : '') + '" data-anom-select="' + a.id + '">' +
          '<div class="anom-item-top"><span>' + escHtml(a.title) + '</span></div>' +
          '<div class="anom-item-sub">' +
            '<span class="anom-type-tag ' + (isNoInit ? 'noinit' : 'idfail') + '">' + (isNoInit ? '无初扫·疑无名卷' : '学号识别失败') + '</span> · ' + escHtml(a.time) +
          '</div>' +
        '</div>'
      );
    }).join('');

    const detail = $('anomDetail');
    const students = getClassStudents();

    if (cur.type === 'id_unrecognized') {
      // 优先列出未订正 / 已打回学生方便快速定位
      const candidates = students
        .filter((s) => s.status !== 'exempt' && s.status !== 'missing')
        .sort((a, b) => {
          const pri = { unsubmitted: 0, rejected: 1, pending: 2, resubmit: 2, passed: 3 };
          return (pri[a.status] ?? 9) - (pri[b.status] ?? 9);
        });
      const opts = candidates.map((s) =>
        '<option value="' + s.id + '">' + escHtml(s.name) + '（学号 ' + s.code + ' · 初扫 ' + s.score + '分 · ' + statusMeta(s.status).label + '）</option>'
      ).join('');

      detail.innerHTML =
        '<div class="anom-explain"><b>异常说明：</b>' + escHtml(cur.reason) + '</div>' +
        '<div class="anom-imgs-grid">' +
          '<div class="anom-img-box">' +
            '<div class="anom-img-cap corr">二次扫描订正卷原图（请核对手写姓名与笔迹）</div>' +
            '<div class="anom-img-scroll"><img src="' + cur.scanImg + '" alt="异常订正扫描卷"></div>' +
          '</div>' +
        '</div>' +
        '<div class="anom-action-box">' +
          '<div class="anom-action-title">选择归属学生并归档（自动置顶未订正 / 已打回学生）</div>' +
          '<div class="anom-bind-row">' +
            '<select id="anomBindSelect" class="anom-select">' + opts + '</select>' +
            '<button type="button" class="btn primary" id="anomDoBindBtn">确认归档为该生订正卷</button>' +
            '<button type="button" class="btn" id="anomDoIgnoreBtn">作废 / 忽略此卷</button>' +
          '</div>' +
        '</div>';
    } else {
      const un = cur.unnamedInitial;
      detail.innerHTML =
        '<div class="anom-explain"><b>异常说明：</b>' + escHtml(cur.reason) + '</div>' +
        '<div class="anom-imgs-grid">' +
          '<div class="anom-img-box">' +
            '<div class="anom-img-cap">初扫池匹配到：' + escHtml(un.code) + '（原分 ' + un.score + ' 分）</div>' +
            '<div class="anom-img-scroll"><img src="' + un.img + '" alt="初扫无名卷"></div>' +
          '</div>' +
          '<div class="anom-img-box">' +
            '<div class="anom-img-cap corr">本次订正扫描：' + escHtml(cur.studentName) + '（' + cur.studentCode + '）</div>' +
            '<div class="anom-img-scroll"><img src="' + cur.scanImg + '" alt="本次订正卷"></div>' +
          '</div>' +
        '</div>' +
        '<div class="anom-action-box">' +
          '<div class="anom-action-title">核对左右笔迹后选择处理方式</div>' +
          '<div class="anom-btn-row">' +
            '<button type="button" class="btn primary" id="anomMergeUnnamedBtn">笔迹一致：认领' + escHtml(un.code) + '并归档为订正卷（推荐）</button>' +
            '<button type="button" class="btn outline-purple" id="anomToInitialBtn">非同一人：转为初扫补交（走批改）</button>' +
            '<button type="button" class="btn" id="anomDoIgnoreBtn">作废 / 忽略此卷</button>' +
          '</div>' +
        '</div>';
    }
  }

  $('btnOpenAnomalyModal').addEventListener('click', openAnomalyModal);
  $('tbAnomalyIcon').addEventListener('click', () => {
    openAnomalyModal();
  });
  $('anomModalClose').addEventListener('click', closeAnomalyModal);
  $('anomalyMask').addEventListener('click', (e) => { if (e.target === $('anomalyMask')) closeAnomalyModal(); });

  $('anomalyMask').addEventListener('click', (e) => {
    const item = e.target.closest('[data-anom-select]');
    if (item) {
      activeAnomId = item.getAttribute('data-anom-select');
      renderAnomalyModal();
      return;
    }
    const cur = getCurrentAnomalies().find((a) => a.id === activeAnomId);
    if (!cur) return;

    if (e.target.closest('#anomDoBindBtn')) {
      const sid = $('anomBindSelect')?.value;
      const stu = getClassStudents().find((s) => s.id === sid);
      if (!stu) return;
      const nextRound = (stu.rounds?.length || 0) + 1;
      stu.status = stu.status === 'rejected' ? 'resubmit' : 'pending';
      stu.rounds.push({ round: nextRound, time: cur.time + '（异常认领）', img: cur.scanImg, status: 'pending', comment: '' });
      toast('已将异常卷绑定至「' + stu.name + '」，进入待审阅列表');
      removeAnomalyById(cur.id);
      return;
    }

    if (e.target.closest('#anomMergeUnnamedBtn')) {
      const stu = getClassStudents().find((s) => s.id === cur.studentId);
      if (stu) {
        const un = cur.unnamedInitial;
        stu.score = un.score;
        stu.initialImg = un.img;
        stu.wrongQuestions = un.wrongQuestions;
        stu.status = 'pending';
        stu.rounds = [{ round: 1, time: cur.time + '（关联无名卷）', img: cur.scanImg, status: 'pending', comment: '' }];
      }
      toast('已认领初扫无名卷 #03（78分）至黄子墨，并将本次扫描归档为待审订正卷');
      removeAnomalyById(cur.id);
      return;
    }

    if (e.target.closest('#anomToInitialBtn')) {
      const stu = getClassStudents().find((s) => s.id === cur.studentId);
      if (stu) {
        stu.status = 'unsubmitted';
        stu.score = 84;
        stu.initialImg = cur.scanImg;
        stu.wrongQuestions = [{ q: '第11题(4)', reason: '补交初扫：精制顺序错误', box: { top: 65, left: 3, width: 94, height: 17 } }];
      }
      toast('已将黄子墨答卷转为「初扫补交」（84分），纳入应订正名单');
      removeAnomalyById(cur.id);
      return;
    }

    if (e.target.closest('#anomDoIgnoreBtn')) {
      toast('已作废并移出该异常卷');
      removeAnomalyById(cur.id);
    }
  });

  // 生成未订正/已打回名单弹窗
  $('btnExportReminder').addEventListener('click', () => {
    const students = getClassStudents();
    const unsub = students.filter((s) => s.status === 'unsubmitted');
    const rej = students.filter((s) => s.status === 'rejected');
    const activeU = getActiveUnlinked();
    const hwName = activeU ? activeU.title : '第五章 作业1 硫和二氧化硫';
    const scopeLabel = activeU ? activeU.classesText : state.teacherClass;
    const text =
      '【化学作业订正提醒 · ' + scopeLabel + '】\n' +
      '作业：《' + hwName + '》\n\n' +
      '一、尚未提交订正（' + unsub.length + '人）：\n' +
      (unsub.length ? unsub.map((s) => '· ' + s.name + '（错 ' + s.wrongQuestions.length + ' 题）').join('\n') : '· 全部已提交') + '\n\n' +
      '二、已打回需重订（' + rej.length + '人）：\n' +
      (rej.length ? rej.map((s) => '· ' + s.name + '：' + (s.rounds[s.rounds.length - 1]?.comment || '请补充订正')).join('\n') : '· 暂无打回') + '\n\n' +
      '请相关同学使用红笔在原答题卡上完成订正后，于今日晚自习前交课代表统一二次扫描。';
    $('reminderTitle').textContent = scopeLabel + ' · 订正催交与重订名单';
    const remBlock = document.createElement('div');
    remBlock.className = 'reminder-block';
    remBlock.id = 'reminderTextContent';
    remBlock.textContent = text;
    $('reminderBody').innerHTML = '';
    $('reminderBody').appendChild(remBlock);
    $('reminderMask').hidden = false;
  });
  $('reminderClose').addEventListener('click', () => { $('reminderMask').hidden = true; });
  $('reminderOkBtn').addEventListener('click', () => { $('reminderMask').hidden = true; });
  $('reminderCopyBtn').addEventListener('click', () => {
    const txt = $('reminderTextContent')?.textContent || '';
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(() => toast('已复制催交名单，可直接粘贴至班级群')).catch(() => toast('已选中文本，请手动复制'));
    } else {
      toast('已生成催交名单文本');
    }
  });

  // 委托点击：教师端内部所有动态按钮
  $('stageTeacher').addEventListener('click', (e) => {
    const jump = e.target.closest('[data-jump-corr]');
    if (jump) {
      state.teacherView = 'correction';
      renderTeacherAll();
      return;
    }
    const filterBtn = e.target.closest('[data-corr-filter]');
    if (filterBtn) {
      state.corrFilter = filterBtn.getAttribute('data-corr-filter');
      state.selectedIds = [];
      renderTeacherAll();
      return;
    }
    const check = e.target.closest('.corr-row-check');
    if (check) {
      const sid = check.getAttribute('data-sid');
      if (check.checked) {
        if (!state.selectedIds.includes(sid)) state.selectedIds.push(sid);
      } else {
        state.selectedIds = state.selectedIds.filter((x) => x !== sid);
      }
      renderTeacherAll();
      return;
    }
    const openBtn = e.target.closest('[data-open-review]');
    if (openBtn) {
      openReviewModal(openBtn.getAttribute('data-open-review'));
      return;
    }
    const rpTab = e.target.closest('[data-rp-tab]');
    if (rpTab) {
      state.teacherRpTab = rpTab.getAttribute('data-rp-tab');
      renderReportPanel(getClassStudents(), computeClassStats(getClassStudents()));
      return;
    }
  });

  // 审阅台交互
  $('rvCloseBtn').addEventListener('click', closeReviewModal);
  $('reviewMask').addEventListener('click', (e) => { if (e.target === $('reviewMask')) closeReviewModal(); });

  $('rvPrevBtn').addEventListener('click', () => {
    const q = getReviewableQueue();
    const i = q.findIndex((s) => s.id === reviewState.studentId);
    if (i > 0) openReviewModal(q[i - 1].id);
  });
  $('rvNextBtn').addEventListener('click', () => {
    const q = getReviewableQueue();
    const i = q.findIndex((s) => s.id === reviewState.studentId);
    if (i < q.length - 1) openReviewModal(q[i + 1].id);
  });

  document.querySelectorAll('.rv-mode-btn[data-img-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      reviewState.imgMode = btn.getAttribute('data-img-mode');
      renderReviewModal();
    });
  });

  // 按住看初扫原卷
  const holdBtn = $('rvHoldOriginalBtn');
  const startHold = () => {
    if (reviewState.imgMode === 'compare') reviewState.imgMode = 'corrected';
    reviewState.holdingOriginal = true;
    holdBtn.classList.add('active');
    renderReviewModal();
  };
  const endHold = () => {
    if (!reviewState.holdingOriginal) return;
    reviewState.holdingOriginal = false;
    holdBtn.classList.remove('active');
    renderReviewModal();
  };
  holdBtn.addEventListener('mousedown', startHold);
  holdBtn.addEventListener('touchstart', startHold, { passive: true });
  window.addEventListener('mouseup', endHold);
  window.addEventListener('touchend', endHold);

  $('rvRedEnhance').addEventListener('change', renderReviewModal);
  $('rvZoomIn').addEventListener('click', () => { reviewState.zoom = Math.min(1.8, +(reviewState.zoom + 0.15).toFixed(2)); renderReviewModal(); });
  $('rvZoomOut').addEventListener('click', () => { reviewState.zoom = Math.max(0.7, +(reviewState.zoom - 0.15).toFixed(2)); renderReviewModal(); });
  $('rvRotate').addEventListener('click', () => { reviewState.rotate = (reviewState.rotate + 90) % 360; renderReviewModal(); });
  $('rvResetView').addEventListener('click', () => { reviewState.zoom = 1; reviewState.rotate = 0; $('rvHighlightBox').hidden = true; renderReviewModal(); });

  $('reviewMask').addEventListener('click', (e) => {
    const anchor = e.target.closest('[data-anchor-idx]');
    if (anchor) { highlightQuestionBox(Number(anchor.getAttribute('data-anchor-idx'))); return; }
    if (e.target.closest('[data-anchor-clear]')) {
      $('rvHighlightBox').hidden = true;
      document.querySelectorAll('.rv-anchor-chip').forEach((c) => c.classList.remove('active'));
      return;
    }
    const tl = e.target.closest('[data-round-idx]');
    if (tl) {
      reviewState.roundIndex = Number(tl.getAttribute('data-round-idx'));
      renderReviewModal();
      return;
    }
    const grade = e.target.closest('.rv-grade-opt');
    if (grade) {
      reviewState.grade = grade.getAttribute('data-grade');
      document.querySelectorAll('.rv-grade-opt').forEach((b) => b.classList.toggle('active', b === grade));
      return;
    }
    const qtag = e.target.closest('.rv-qtag');
    if (qtag) {
      const box = $('rvCommentInput');
      const val = qtag.textContent.trim();
      box.value = box.value ? (box.value.includes(val) ? box.value : box.value + '；' + val) : val;
      return;
    }
    const rq = e.target.closest('[data-rq]');
    if (rq) {
      const q = rq.getAttribute('data-rq');
      if (reviewState.rejectQuestions.includes(q)) {
        reviewState.rejectQuestions = reviewState.rejectQuestions.filter((x) => x !== q);
      } else {
        reviewState.rejectQuestions.push(q);
      }
      rq.classList.toggle('selected');
    }
  });

  $('rvOpenRejectBtn').addEventListener('click', () => {
    const panel = $('rvRejectPanel');
    panel.hidden = false;
    panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
  $('rvRejectCancel').addEventListener('click', () => { $('rvRejectPanel').hidden = true; });
  $('rvPassBtn').addEventListener('click', handlePassStudent);
  $('rvConfirmRejectBtn').addEventListener('click', handleRejectStudent);

  // 键盘快捷键（Esc 关闭 / 左右切学生）
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (reviewState.open) closeReviewModal();
      closeAnomalyModal();
      hideUnlinkedPop();
      $('guideMask').hidden = true;
      $('reminderMask').hidden = true;
      $('scStatMask').hidden = true;
      $('scDetectMask').hidden = true;
    }
    if (reviewState.open && document.activeElement.tagName !== 'TEXTAREA' && document.activeElement.tagName !== 'INPUT') {
      if (e.key === 'ArrowLeft') $('rvPrevBtn').click();
      if (e.key === 'ArrowRight') $('rvNextBtn').click();
    }
  });

  // 校级统计交互
  $('dxGoSchoolBtn').addEventListener('click', () => switchRole('school'));
  $('railGoSchool').addEventListener('click', () => switchRole('school'));
  $('railGoScanner').addEventListener('click', () => switchRole('scanner'));
  $('schBackTeacherBtn').addEventListener('click', () => switchRole('teacher'));

  ['schRange', 'schGrade', 'schSubject', 'schOnlyWarn'].forEach((id) => {
    $(id).addEventListener('change', renderSchoolAll);
  });

  document.querySelectorAll('.sch-subtab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.sch-subtab').forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      schoolActiveTab = tab.getAttribute('data-sch-tab');
      renderSchoolAll();
    });
  });

  $('stageSchool').addEventListener('click', (e) => {
    const drill = e.target.closest('[data-drill-class]');
    if (drill) {
      state.teacherClass = drill.getAttribute('data-drill-class');
      $('teacherClassSelect').value = state.teacherClass;
      state.teacherView = 'correction';
      switchRole('teacher');
      toast('已下钻至 ' + state.teacherClass + ' 订正详情');
    }
  });

  // 通用演示提示
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-demo-toast]');
    if (el) toast(el.getAttribute('data-demo-toast'));
  });

  // 初始化渲染
  setScannerMode('normal');
  renderTeacherAll();
  renderSchoolAll();
  updateGlobalBadges();
})();
