/* =========================================================
   作业二次扫描订正 · V2 主页面逻辑（审阅新开独立 review.html）
   ========================================================= */
(function () {
  const S = window.V2Store;
  let state = S.loadState();
  let scanningTimer = null;
  let autoResetTimer = null;
  let scannerLayout = 'standalone'; // inline（方案1：一键扫描内切） | standalone（方案2：左侧独立作业订正入口）
  let schoolActiveTab = 'class';
  let activeAnomId = null;
  let workbookSubTab = 'initial'; // initial（作答原卷） | correction（订正情况）

  const $ = (id) => document.getElementById(id);
  let toastTimer = null;
  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2500);
  }

  function persist() {
    S.saveState(state);
  }

  function reloadFromStorage() {
    const prevRole = state.activeRole;
    const prevRpTab = state.teacherRpTab;
    const prevScope = state.activeAssignmentScope;
    const prevCls = state.teacherClass;
    const prevScannerMode = state.scannerMode;
    state = S.loadState();
    state.activeRole = prevRole;
    state.teacherRpTab = prevRpTab;
    state.activeAssignmentScope = prevScope;
    state.teacherClass = prevCls;
    state.scannerMode = prevScannerMode;
    renderTeacherAll();
    renderSchoolAll();
  }

  // 监听独立审阅页（review.html）的实时回传
  window.addEventListener('storage', (e) => {
    if (e.key === S.STORE_KEY) reloadFromStorage();
  });
  window.addEventListener('message', (e) => {
    if (e.data && e.data.type === 'duxue-corr-v2-sync') {
      if (e.data.state && e.data.state.classes) {
        const prevRole = state.activeRole;
        const prevRpTab = state.teacherRpTab;
        const prevScope = state.activeAssignmentScope;
        const prevCls = state.teacherClass;
        const prevScannerMode = state.scannerMode;
        state = e.data.state;
        state.activeRole = prevRole;
        state.teacherRpTab = prevRpTab;
        state.activeAssignmentScope = prevScope;
        state.teacherClass = prevCls;
        state.scannerMode = prevScannerMode;
        S.saveState(state, true);
        renderTeacherAll();
        renderSchoolAll();
      } else {
        reloadFromStorage();
      }
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) reloadFromStorage();
  });

  /* ================= 打开独立全屏审阅页 / 班级电子作业本 ================= */
  function openReviewNewTab(studentId) {
    persist();
    const params = new URLSearchParams();
    params.set('scope', state.activeAssignmentScope);
    params.set('cls', state.teacherClass);
    if (studentId) params.set('student', studentId);
    const url = 'review.html?' + params.toString();
    const win = window.open(url, 'duxue_correction_review');
    if (win) {
      try { win.focus(); } catch (e) {}
    } else {
      toast('浏览器拦截了新标签页，请允许弹出窗口后重试');
    }
  }

  function openClassWorkbookTab(studentId, ver) {
    persist();
    const params = new URLSearchParams();
    params.set('mode', 'teacher');
    params.set('scope', state.activeAssignmentScope);
    params.set('cls', state.teacherClass);
    if (studentId) params.set('student', studentId);
    if (ver) params.set('ver', ver);
    const url = 'workbook.html?' + params.toString();
    const win = window.open(url, 'duxue_class_workbook');
    if (win) {
      try { win.focus(); } catch (e) {}
    } else {
      toast('浏览器拦截了新标签页，请允许弹出窗口后重试');
    }
  }

  /* ================= 顶部角色切换 ================= */
  function switchRole(role) {
    state.activeRole = role;
    hideUnlinkedPop();
    closeAnomalyModal();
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
    const stats = S.computeClassStats(state.classes['高二(6)班']);
    const anom6 = (state.anomaliesByScope['course:高二(6)班'] || []).length;
    const unlinkedAnom = state.unlinkedAssignments.reduce((sum, u) => sum + (state.anomaliesByScope['unlinked:' + u.id] || []).length, 0);

    $('demoTeacherPendingBadge').textContent = '订正 ' + stats.submittedCorr + '/' + stats.need;
    $('treeLessonCorrTag').textContent = stats.submittedCorr + '/' + stats.need;

    const bellTotal = anom6 + unlinkedAnom + 2;
    $('dxBellBadge').textContent = String(bellTotal);
    $('dxBellBadge').hidden = bellTotal === 0;
  }

  /* =========================================================
     视角 1：扫描仪端（支持方案 1 内切 & 方案 2 左侧独立入口）
     ========================================================= */
  function setScannerLayout(layout) {
    if (scanningTimer) return;
    if (autoResetTimer) { clearTimeout(autoResetTimer); autoResetTimer = null; }
    scannerLayout = layout === 'inline' ? 'inline' : 'standalone';
    $('scannerDevice').setAttribute('data-layout', scannerLayout);
    document.querySelectorAll('.sc-scheme-btn').forEach((btn) => {
      const active = btn.getAttribute('data-sc-layout') === scannerLayout;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    $('scSchemeDesc').textContent = scannerLayout === 'standalone'
      ? '独立一级入口直观醒目，入口内仅支持带二维码的作业答题卡订正留痕'
      : '保留原 3 个左侧入口，在「一键扫描」右上角快速切换常规批改与订正留痕';
    setScannerMode(state.scannerMode || 'normal');
  }

  function setScannerMode(mode) {
    if (autoResetTimer) { clearTimeout(autoResetTimer); autoResetTimer = null; }
    state.scannerMode = mode;
    const isCorr = mode === 'correction';
    const isStandalone = scannerLayout === 'standalone';

    $('scannerDevice').setAttribute('data-mode', mode);
    document.querySelectorAll('.sc-mode-opt').forEach((btn) => {
      const active = btn.getAttribute('data-scan-mode') === mode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-checked', String(active));
    });

    // 同步左侧触控导航选中态
    document.querySelectorAll('.sc-nav-btn').forEach((btn) => {
      const key = btn.getAttribute('data-sc-nav');
      const active = isStandalone
        ? (isCorr ? key === 'correction' : key === 'quick')
        : (key === 'quick');
      btn.classList.toggle('active', active);
    });

    $('scScopeBadge').hidden = !(isStandalone && isCorr);
    $('scAutoResetNote').hidden = !isCorr;
    $('scAutoResetText').textContent = isStandalone
      ? '本批订正扫完或闲置 3 分钟后，将自动返回「一键扫描」'
      : '本批订正扫完或闲置 3 分钟后，将自动恢复为「常规扫描」';
    $('scMiniScreenTxt').textContent = isCorr ? '作业订正' : '开始扫描';
    $('scHint').textContent = isCorr
      ? '仅支持带二维码的作业答题卡，不重新批改'
      : '可扫描作业、学案以及新教育平台制作带二维码的考试答卷';
    $('scStartBtn').textContent = isCorr ? '开始订正扫描' : '开始扫描';
    $('scTriggerMistakeBtn').textContent = isStandalone
      ? '模拟在「一键扫描」误扫订正卷'
      : '模拟忘切模式误扫订正卷';
    $('scTriggerMistakeBtn').hidden = isCorr || state.scannerBatchScanned;
    $('scTriggerNonHwBtn').hidden = !isCorr || !!scanningTimer;
    $('scNonHwGuideLine').textContent = isStandalone
      ? '· 如需扫描学案或考试答卷，请返回左侧「一键扫描」'
      : '· 如需扫描学案或考试答卷，请切换至右上角「常规扫描」';
    $('scNonHwSwitchNormal').textContent = isStandalone ? '切回「一键扫描」' : '切回「常规扫描」';
  }

  function runCorrectionScanBatch(viaAutoConvert) {
    if (scanningTimer) return;
    if (state.scannerBatchScanned) {
      toast('本批 5 张演示订正卷已同步，可返回教师端查看或点击「重置数据」');
      $('scGotoTeacherBtn').hidden = false;
      return;
    }
    if (viaAutoConvert) setScannerMode('correction');

    $('scStatePill').className = 'sc-state-pill scanning';
    $('scStateText').textContent = '正在扫描订正卷（留痕不批改）…';
    $('scIllustration').classList.add('is-scanning');
    $('scLivePanel').hidden = false;
    $('scLiveSummary').hidden = true;
    $('scLiveList').innerHTML = '';
    $('scStartBtn').disabled = true;
    $('scTriggerMistakeBtn').hidden = true;
    $('scTriggerNonHwBtn').hidden = true;

    const feedQueue = [
      { code: '20250606', name: '陈思远', tag: '第2轮重订已归档', cls: 're' },
      { code: '20250610', name: '林嘉豪', tag: '订正留痕已归档', cls: 'ok' },
      { code: '20250611', name: '周雨彤', tag: '订正留痕已归档', cls: 'ok' },
      { code: '20250613', name: '何佳琪', tag: '初扫满分 · 自动分流', cls: 'skip' },
      { code: '20250615', name: '黄子墨', tag: '无初扫记录 · 标记异常', cls: 'warn' }
    ];

    let idx = 0;
    $('scLiveCounter').textContent = '0 / ' + feedQueue.length + ' 张';
    $('scLiveTag').textContent = '第一章 作业4 · 高二(6)班（识别二维码自动归档）';

    scanningTimer = setInterval(() => {
      const item = feedQueue[idx];
      idx += 1;
      $('scLiveCounter').textContent = idx + ' / ' + feedQueue.length + ' 张';
      const row = document.createElement('div');
      row.className = 'sc-live-item';
      row.innerHTML =
        '<div><span class="sc-live-stu">' + item.name + '</span><span class="sc-live-sub">学号 ' + item.code + '</span></div>' +
        '<span class="sc-live-pill ' + item.cls + '">' + item.tag + '</span>';
      $('scLiveList').appendChild(row);
      $('scLiveList').scrollTop = $('scLiveList').scrollHeight;

      if (idx >= feedQueue.length) {
        clearInterval(scanningTimer);
        scanningTimer = null;
        finishCorrectionScanBatch();
      }
    }, 500);
  }

  function finishCorrectionScanBatch() {
    $('scIllustration').classList.remove('is-scanning');
    $('scStatePill').className = 'sc-state-pill done';
    $('scStateText').textContent = '订正扫描完成 · 已上传同步';
    $('scStartBtn').disabled = false;

    const cls6 = state.classes['高二(6)班'];
    const nowLabel = '刚刚（新扫入）';
    const s6 = cls6.find((s) => s.id === 's6');
    if (s6) { s6.status = 'resubmit'; s6.rounds.push({ round: 2, time: nowLabel, img: 'assets/sheet-full-page-1.jpg', status: 'pending', comment: '' }); }
    const s10 = cls6.find((s) => s.id === 's10');
    if (s10) { s10.status = 'pending'; s10.rounds.push({ round: 1, time: nowLabel, img: 'assets/sheet-full-page-1.jpg', status: 'pending', comment: '' }); }
    const s11 = cls6.find((s) => s.id === 's11');
    if (s11) { s11.status = 'pending'; s11.rounds.push({ round: 1, time: nowLabel, img: 'assets/sheet-full-page-1.jpg', status: 'pending', comment: '' }); }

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
    state.lastSyncMsg = '刚刚通过扫描仪同步高二(6)班 3 份新订正整卷（含陈思远第2轮重订），另分流 1 份满分卷、新增 1 份缺交异常卷。';
    state.scannerBatches.unshift({
      time: '刚刚',
      type: 'correction',
      title: '第一章 作业4 化学反应的热效应 · 高二(6)班',
      count: 5,
      status: '已同步（3归档/1分流/1异常）'
    });
    persist();

    const summary = $('scLiveSummary');
    summary.hidden = false;
    const resetTargetLabel = scannerLayout === 'standalone' ? '返回「一键扫描」' : '恢复常规模式';
    summary.innerHTML = '<span>共扫描 <b>5 张</b>：3 份已归档，1 份满分分流，1 份异常已标记。3 秒后自动' + resetTargetLabel + '。</span>';
    $('scGotoTeacherBtn').hidden = false;
    updateGlobalBadges();
    toast('已上传 3 份有效订正留痕至教师端，不重新批改');

    autoResetTimer = setTimeout(() => {
      autoResetTimer = null;
      if (state.scannerMode === 'correction') {
        setScannerMode('normal');
        $('scStatePill').className = 'sc-state-pill';
        $('scStateText').textContent = scannerLayout === 'standalone'
          ? '已自动返回「一键扫描」· 待扫描…'
          : '已自动恢复常规模式 · 待扫描…';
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
     视角 2：教师端 · 纯净题目分析 + 右侧轻量订正 Tab + 新开审阅页
     ========================================================= */
  function renderTeacherAll() {
    const activeUnlinked = S.getActiveUnlinked(state);
    const students = S.getScopeStudents(state);
    const stats = S.computeClassStats(students);
    const anomalies = S.getScopeAnomalies(state);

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

    const anomIcon = $('tbAnomalyIcon');
    anomIcon.hidden = anomalies.length === 0;
    anomIcon.title = '存在 ' + anomalies.length + ' 份订正异常卷，点击处理';

    renderAnalysisQuestions(students);
    renderReportPanel(students, stats, anomalies);
    renderUnlinkedDockAndPop();
    updateGlobalBadges();
  }

  function renderAnalysisQuestions(students) {
    $('questionCardList').innerHTML = state.questions.map((q, idx) => {
      const optionsHtml = q.options.length
        ? '<div class="q-options">' + q.options.map((o) => '<span>' + o + '</span>').join('') + '</div>'
        : '';

      // 还原原度学 HTML：仅展示原题得分率与选项分布，一期不做单题订正数据统计
      const optionStatsHtml = idx === 0
        ? '<div class="option-stats">' +
            '<div class="stat-lines">' +
              '<div class="stat-line"><span class="opt">A</span><span class="mini-bar wrong"><i style="width:14.3%"></i></span><span>14.3%</span><span>共2人</span></div>' +
              '<div class="stat-line"><span class="opt correct">B</span><span class="mini-bar"><i style="width:64.3%"></i></span><span>64.3%</span><span>共9人</span></div>' +
              '<div class="stat-line"><span class="opt">C</span><span class="mini-bar wrong"><i style="width:14.3%"></i></span><span>14.3%</span><span>共2人</span></div>' +
              '<div class="stat-line"><span class="opt">D</span><span class="mini-bar wrong"><i style="width:7.1%"></i></span><span>7.1%</span><span>共1人</span></div>' +
              '<div class="stat-line"><span class="opt">未答</span><span class="mini-bar"><i style="width:0%"></i></span><span>0%</span><span>共0人</span></div>' +
            '</div>' +
            '<div class="student-names">刘思琪、周浩然、吴雨欣、王语嫣、孙佳怡、周雨彤、郑博文、何佳琪、高紫悦 等 9 人</div>' +
          '</div>'
        : '';

      return (
        '<article class="question-card">' +
          '<div class="q-head">' +
            '<div class="q-head-left"><span class="q-no">第' + q.no + '题</span><span class="q-flag">■</span><span class="q-type">' + q.type + '</span></div>' +
          '</div>' +
          '<div class="q-body">' +
            '<div>' + q.stem + '</div>' +
            optionsHtml +
            '<div class="q-meta">' +
              '<span class="q-meta-left">' +
                '<span>得分率：<b class="' + (q.rate < 70 ? 'q-rate-low' : '') + '">' + q.rate + '%</b>　全部</span>' +
              '</span>' +
              '<span class="q-meta-right">' +
                '<span data-demo-toast="展开数据分析">数据分析</span>' +
                '<span data-demo-toast="查看类题加练">类题加练(3)</span>' +
                '<span data-demo-toast="进入单题授课">授课</span>' +
              '</span>' +
            '</div>' +
            optionStatsHtml +
          '</div>' +
        '</article>'
      );
    }).join('');
  }

  function renderReportPanel(students, stats, anomalies) {
    document.querySelectorAll('.rp-tab').forEach((t) => {
      t.classList.toggle('active', t.getAttribute('data-rp-tab') === state.teacherRpTab);
    });
    const body = $('rpBody');

    if (state.teacherRpTab === 'report') {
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
    } else if (state.teacherRpTab === 'workbook') {
      const switchHtml =
        '<div class="rp-switch" role="tablist">' +
          '<button type="button" class="rp-switch-item ' + (workbookSubTab === 'initial' ? 'active' : '') + '" data-wb-sub="initial">作答原卷</button>' +
          '<button type="button" class="rp-switch-item ' + (workbookSubTab === 'correction' ? 'active' : '') + '" data-wb-sub="correction">订正情况</button>' +
        '</div>';

      if (workbookSubTab === 'initial') {
        const subStus = students.filter((s) => s.status !== 'missing');
        const missStus = students.filter((s) => s.status === 'missing');
        body.innerHTML =
          switchHtml +
          '<div class="wb-grid-hd"><span><span class="ok-ic">✓</span>已交：<b>' + subStus.length + '</b></span><span class="scan-dt">扫描时间：2026-12-01</span></div>' +
          '<div class="wb-name-grid">' +
            subStus.map((s) => {
              let mini = '';
              if (s.score >= 88) mini = '<span class="wb-tag-mini good" title="优秀作答">优</span>';
              else if (s.score < 70) mini = '<span class="wb-tag-mini err" title="错题较多">错</span>';
              return '<button type="button" class="wb-stu-btn" data-open-workbook="' + s.id + '" title="点击打开班级电子作业本查看「' + S.escHtml(s.name) + '」">' + S.escHtml(s.name) + mini + '</button>';
            }).join('') +
          '</div>' +
          (missStus.length
            ? '<div class="wb-grid-hd"><span><span class="miss-ic">⊗</span>未交：<b>' + missStus.length + '</b></span></div>' +
              '<div class="wb-name-grid">' +
                missStus.map((s) => '<span class="wb-stu-btn missing">' + S.escHtml(s.name) + '</span>').join('') +
              '</div>'
            : '');
      } else {
        const orderMap = { rejected: 0, resubmit: 1, pending: 2, passed: 3 };
        const doneOrSubStus = students
          .filter((s) => s.status === 'rejected' || s.status === 'resubmit' || s.status === 'pending' || s.status === 'passed')
          .sort((a, b) => (orderMap[a.status] ?? 9) - (orderMap[b.status] ?? 9));
        const unsubStus = students.filter((s) => s.status === 'unsubmitted');

        body.innerHTML =
          switchHtml +
          '<div class="rp-corr-compact">' +
            '<div class="rp-cc-item">' +
              '<div class="rp-cc-label">应订正<span class="rp-help-ic" title="自动排除初扫满分（' + stats.exempt + '人）及初扫未交学生">?</span></div>' +
              '<div class="rp-cc-val">' + stats.need + '</div>' +
            '</div>' +
            '<div class="rp-cc-item">' +
              '<div class="rp-cc-label">已订正</div>' +
              '<div class="rp-cc-val">' + stats.submittedCorr +
                (anomalies.length ? '<button type="button" class="aw-warn-btn" id="rpAnomBtn" title="存在 ' + anomalies.length + ' 份订正异常卷，点击处理">!</button>' : '') +
              '</div>' +
            '</div>' +
            '<div class="rp-cc-item">' +
              '<div class="rp-cc-label">通过/打回<span class="rp-help-ic" title="已评价通过与被打回重订的学生人数（未评价的已提交学生不计入）">?</span></div>' +
              '<div class="rp-cc-val"><span class="g">' + stats.passed + '</span><span class="sep">/</span><span class="r">' + stats.rejected + '</span></div>' +
            '</div>' +
          '</div>' +
          (unsubStus.length
            ? '<div class="rp-section-sub">未订正<span>' + unsubStus.length + ' 人</span></div>' +
              '<div class="rp-stu-chips">' +
                unsubStus.map((s) => '<button type="button" class="rp-stu-chip unsub" data-open-workbook="' + s.id + '" data-wb-ver="initial" title="尚未订正，点击查看初扫原卷">' + S.escHtml(s.name) + '</button>').join('') +
              '</div>'
            : '') +
          '<div class="rp-section-sub">已订正学生<span>' + doneOrSubStus.length + ' 人</span></div>' +
          '<div class="rp-chip-legend">' +
            '<span><i class="rp-chip-dot rejected"></i>已打回</span>' +
            '<span><i class="rp-chip-dot pending"></i>已提交</span>' +
            '<span><i class="rp-chip-dot resubmit"></i>已重订</span>' +
            '<span><i class="rp-chip-dot passed"></i>已通过</span>' +
          '</div>' +
          '<div class="rp-stu-chips">' +
            (doneOrSubStus.length
              ? doneOrSubStus.map((s) =>
                  '<button type="button" class="rp-stu-chip ' + (s.status === 'rejected' ? 'rej' : '') + '" data-open-workbook="' + s.id + '" data-wb-ver="corrected" title="点击打开班级电子作业本查看「' + S.escHtml(s.name) + '」订正卷">' +
                    '<i class="rp-chip-dot ' + s.status + '"></i>' + S.escHtml(s.name) +
                  '</button>'
                ).join('')
              : '<span style="color:#8a94ab;font-size:12px;">暂无已提交订正学生</span>') +
          '</div>';
      }
    } else if (state.teacherRpTab === 'scores') {
      const sorted = students.filter((s) => typeof s.score === 'number').sort((a, b) => b.score - a.score);
      body.innerHTML =
        '<table class="score-table"><thead><tr><th>姓名</th><th>原成绩</th><th>订正状态</th></tr></thead><tbody>' +
        sorted.map((s) => '<tr><td>' + S.escHtml(s.name) + '</td><td><b>' + s.score + '</b></td><td>' + S.statusMeta(s.status).label + '</td></tr>').join('') +
        '</tbody></table>';
    } else {
      body.innerHTML = '<div style="padding:24px 10px;text-align:center;color:#8a94ab;">保持原系统「对比 / 微课」功能不变。</div>';
    }
  }

  /* =========================================================
     左下角：其他未加入课程作业入口 + Hover 浮窗（仅列表条目展示订正进度）
     ========================================================= */
  const unlinkedDock = $('unlinkedDock');
  const unlinkedDockBtn = $('unlinkedDockBtn');
  const unlinkedPop = $('unlinkedPop');
  document.body.appendChild(unlinkedPop);
  let unlinkedHideTimer = null;

  function positionUnlinkedPop() {
    const r = unlinkedDockBtn.getBoundingClientRect();
    const w = unlinkedPop.offsetWidth || 388;
    const h = unlinkedPop.offsetHeight || 380;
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
    $('unlinkedList').innerHTML = state.unlinkedAssignments.map((u) => {
      const st = S.computeClassStats(u.students);
      const anoms = state.anomaliesByScope['unlinked:' + u.id] || [];
      const isActive = state.activeAssignmentScope === ('unlinked:' + u.id);
      const corrInline = (st.submittedCorr > 0 || anoms.length > 0)
        ? '<span class="upi-meta-corr">' +
            '<span class="upi-tag prog">订正 ' + st.submittedCorr + '/' + st.need + '</span>' +
            (anoms.length > 0
              ? '<button type="button" class="upi-warn-ic" data-unlinked-anom="' + u.id + '" title="存在 ' + anoms.length + ' 份订正异常卷，点击处理">!</button>'
              : '') +
          '</span>'
        : '';

      return (
        '<div class="upi-card ' + (isActive ? 'active' : '') + '" data-unlinked-id="' + u.id + '">' +
          '<div class="upi-top"><span class="upi-name">' + S.escHtml(u.title) + '</span></div>' +
          '<div class="upi-meta-inline">' +
            '<span class="upi-meta-info"><span>' + S.escHtml(u.classesText) + '</span><span>' + S.escHtml(u.time) + '</span></span>' +
            corrInline +
          '</div>' +
        '</div>'
      );
    }).join('');

    $('unlinkedDockCount').textContent = String(state.unlinkedAssignments.length);
    $('unlinkedPopCount').textContent = String(state.unlinkedAssignments.length);
    $('unlinkedDockPendingTxt').textContent = '2 张通用题卡待设置';
    if (unlinkedPop.classList.contains('show')) positionUnlinkedPop();
  }

  unlinkedDockBtn.addEventListener('mouseenter', showUnlinkedPop);
  unlinkedDockBtn.addEventListener('mouseleave', scheduleHideUnlinkedPop);
  unlinkedDockBtn.addEventListener('click', (e) => { e.stopPropagation(); showUnlinkedPop(); });
  unlinkedPop.addEventListener('mouseenter', () => clearTimeout(unlinkedHideTimer));
  unlinkedPop.addEventListener('mouseleave', scheduleHideUnlinkedPop);
  document.addEventListener('click', (e) => {
    if (unlinkedPop.classList.contains('show') && !unlinkedDock.contains(e.target) && !unlinkedPop.contains(e.target)) hideUnlinkedPop();
  });
  window.addEventListener('resize', () => { if (unlinkedPop.classList.contains('show')) positionUnlinkedPop(); });

  unlinkedPop.addEventListener('click', (e) => {
    const anomBtn = e.target.closest('[data-unlinked-anom]');
    if (anomBtn) {
      e.stopPropagation();
      state.activeAssignmentScope = 'unlinked:' + anomBtn.getAttribute('data-unlinked-anom');
      hideUnlinkedPop();
      persist();
      renderTeacherAll();
      openAnomalyModal();
      return;
    }
    const card = e.target.closest('[data-unlinked-id]');
    if (card) {
      state.activeAssignmentScope = 'unlinked:' + card.getAttribute('data-unlinked-id');
      state.teacherRpTab = 'workbook';
      workbookSubTab = 'correction';
      hideUnlinkedPop();
      persist();
      renderTeacherAll();
    }
  });

  /* =========================================================
     当前页异常卷核对与处理弹窗
     ========================================================= */
  function openAnomalyModal() {
    const list = S.getScopeAnomalies(state);
    if (!list.length) { toast('当前作业已无待处理异常卷'); return; }
    activeAnomId = list[0].id;
    $('anomalyMask').hidden = false;
    renderAnomalyModal();
  }
  function closeAnomalyModal() {
    $('anomalyMask').hidden = true;
    activeAnomId = null;
  }
  function removeAnomalyById(anomId) {
    const key = S.getScopeKey(state);
    state.anomaliesByScope[key] = (state.anomaliesByScope[key] || []).filter((a) => a.id !== anomId);
    persist();
    renderTeacherAll();
    const left = state.anomaliesByScope[key];
    if (left.length > 0) {
      activeAnomId = left[0].id;
      renderAnomalyModal();
    } else {
      closeAnomalyModal();
      toast('当前作业所有订正异常卷已处理完毕');
    }
  }

  function renderAnomalyModal() {
    const list = S.getScopeAnomalies(state);
    if (!list.length) { closeAnomalyModal(); return; }
    const cur = list.find((a) => a.id === activeAnomId) || list[0];
    activeAnomId = cur.id;
    $('anomModalProgress').textContent = (list.indexOf(cur) + 1) + ' / ' + list.length + ' 份待处理';

    $('anomList').innerHTML = list.map((a) => {
      const isNoInit = a.type === 'no_initial_match_unnamed';
      return (
        '<div class="anom-item ' + (a.id === cur.id ? 'active' : '') + '" data-anom-select="' + a.id + '">' +
          '<div class="anom-item-top"><span>' + S.escHtml(a.title) + '</span></div>' +
          '<div class="anom-item-sub"><span class="anom-type-tag ' + (isNoInit ? 'noinit' : 'idfail') + '">' + (isNoInit ? '无初扫·疑无名卷' : '学号识别失败') + '</span> · ' + S.escHtml(a.time) + '</div>' +
        '</div>'
      );
    }).join('');

    const detail = $('anomDetail');
    const students = S.getScopeStudents(state);
    if (cur.type === 'id_unrecognized') {
      const candidates = students
        .filter((s) => s.status !== 'exempt' && s.status !== 'missing')
        .sort((a, b) => ({ unsubmitted: 0, rejected: 1, pending: 2, resubmit: 2, passed: 3 }[a.status] ?? 9) - ({ unsubmitted: 0, rejected: 1, pending: 2, resubmit: 2, passed: 3 }[b.status] ?? 9));
      detail.innerHTML =
        '<div class="anom-explain"><b>异常说明：</b>' + S.escHtml(cur.reason) + '</div>' +
        '<div class="anom-imgs-grid"><div class="anom-img-box"><div class="anom-img-cap corr">二次扫描订正整卷原图（请核对手写姓名与笔迹）</div><div class="anom-img-scroll"><img src="' + cur.scanImg + '" alt="异常订正卷"></div></div></div>' +
        '<div class="anom-action-box"><div class="anom-action-title">选择归属学生并归档（自动置顶未订正 / 已打回学生）</div>' +
          '<div class="anom-bind-row">' +
            '<select id="anomBindSelect" class="anom-select">' + candidates.map((s) => '<option value="' + s.id + '">' + S.escHtml(s.name) + '（学号 ' + s.code + ' · 初扫 ' + s.score + '分 · ' + S.statusMeta(s.status).label + '）</option>').join('') + '</select>' +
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

  /* =========================================================
     视角 3：校级端 · 订正情况统计（实时联动）
     ========================================================= */
  function getMergedSchoolRows() {
    const rangeMul = $('schRange').value === 'week' ? 0.35 : $('schRange').value === 'term' ? 2.4 : 1;
    const gradeFilter = $('schGrade').value;
    const subjectFilter = $('schSubject').value;

    return state.schoolBase.classes.map((row) => {
      let need = Math.round(row.baseNeed * rangeMul);
      let submitted = Math.round(row.baseSubmitted * rangeMul);
      let reviewed = Math.round(row.baseReviewed * rangeMul);
      let passed = Math.round(row.basePassed * rangeMul);
      let rejected = Math.round(row.baseRejected * rangeMul);
      if (row.liveClassKey && state.classes[row.liveClassKey]) {
        const live = S.computeClassStats(state.classes[row.liveClassKey]);
        need += live.need; submitted += live.submittedCorr; reviewed += live.reviewedCorr; passed += live.passed; rejected += live.rejected;
      }
      const pending = Math.max(0, submitted - reviewed);
      const submitRate = need ? Math.round((submitted / need) * 1000) / 10 : 0;
      const reviewRate = submitted ? Math.round((reviewed / submitted) * 1000) / 10 : 0;
      const passRate = reviewed ? Math.round((passed / reviewed) * 1000) / 10 : 0;
      return { ...row, need, submitted, reviewed, passed, rejected, pending, submitRate, reviewRate, passRate, warn: submitRate < 75 || pending >= 20 };
    }).filter((r) => (gradeFilter === 'all' || r.grade === gradeFilter) && (subjectFilter === 'all' || r.subject === subjectFilter));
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
      '<div class="sch-kpi"><div class="sch-kpi-hd"><span>开展二次订正作业</span><span>覆盖率 78.5%</span></div><div class="sch-kpi-val">' + totalAssignments + '<small>份</small></div><div class="sch-kpi-sub"><span>累计应订正 ' + totalNeed.toLocaleString() + ' 人次</span><span class="sch-delta up">+12.4% 环比</span></div></div>' +
      '<div class="sch-kpi"><div class="sch-kpi-hd"><span>学生订正提交率</span><span>排除满分学生</span></div><div class="sch-kpi-val">' + avgSubRate + '<small>%</small></div><div class="sch-kpi-sub"><span>已二次扫描 ' + totalSub.toLocaleString() + ' 人次</span><span class="sch-delta up">+3.2%</span></div></div>' +
      '<div class="sch-kpi"><div class="sch-kpi-hd"><span>教师审阅完成率</span><span>含通过与打回</span></div><div class="sch-kpi-val">' + avgRevRate + '<small>%</small></div><div class="sch-kpi-sub"><span>待审积压 ' + totalPending + ' 份</span><span class="sch-delta ' + (totalPending > 80 ? 'warn' : 'up') + '">' + (totalPending > 80 ? '需督促' : '进度良好') + '</span></div></div>' +
      '<div class="sch-kpi"><div class="sch-kpi-hd"><span>订正审阅通过率</span><span>反映讲评实效</span></div><div class="sch-kpi-val">' + avgPassRate + '<small>%</small></div><div class="sch-kpi-sub"><span>累计打回重订 ' + (totalRev - totalPass) + ' 人次</span><span class="sch-delta up">闭环有效</span></div></div>';

    const subjectMap = {};
    rows.forEach((r) => {
      if (!subjectMap[r.subject]) subjectMap[r.subject] = { name: r.subject, need: 0, sub: 0, rev: 0, pass: 0, rej: 0, assignments: 0 };
      const s = subjectMap[r.subject];
      s.need += r.need; s.sub += r.submitted; s.rev += r.reviewed; s.pass += r.passed; s.rej += r.rejected; s.assignments += r.assignments;
    });
    const subjectList = Object.values(subjectMap).map((s) => ({
      ...s,
      submitRate: s.need ? Math.round((s.sub / s.need) * 100) : 0,
      reviewRate: s.sub ? Math.round((s.rev / s.sub) * 100) : 0,
      passRate: s.rev ? Math.round((s.pass / s.rev) * 100) : 0
    }));

    $('schSubjectBars').innerHTML = subjectList.map((s) =>
      '<div class="ssb-row"><span class="ssb-name">' + s.name + '</span><div class="ssb-tracks"><div class="ssb-track p"><i style="width:' + s.submitRate + '%"></i></div><div class="ssb-track g"><i style="width:' + s.reviewRate + '%"></i></div></div><span class="ssb-vals">' + s.submitRate + '% / ' + s.reviewRate + '%</span></div>'
    ).join('') || '<div style="padding:20px;text-align:center;color:#94a3b8;">暂无学科数据</div>';

    const trend = state.schoolBase.weeklyTrend.map((d, i, arr) => i === arr.length - 1 ? { week: d.week, submit: Math.round(Number(avgSubRate)), review: Math.round(Number(avgRevRate)) } : d);
    const ptsSub = trend.map((d, i) => (28 + i * 64) + ',' + (132 - d.submit * 1.15)).join(' ');
    const ptsRev = trend.map((d, i) => (28 + i * 64) + ',' + (132 - d.review * 1.15)).join(' ');
    $('schTrendWrap').innerHTML =
      '<svg viewBox="0 0 380 156" preserveAspectRatio="none">' +
        '<line x1="20" y1="30" x2="365" y2="30" stroke="#edf1f8" stroke-dasharray="3 3"/><line x1="20" y1="70" x2="365" y2="70" stroke="#edf1f8" stroke-dasharray="3 3"/><line x1="20" y1="110" x2="365" y2="110" stroke="#edf1f8" stroke-dasharray="3 3"/>' +
        '<polyline fill="none" stroke="#6a4df4" stroke-width="2.4" points="' + ptsSub + '"/><polyline fill="none" stroke="#20b86a" stroke-width="2.4" stroke-dasharray="5 3" points="' + ptsRev + '"/>' +
        trend.map((d, i) => '<circle cx="' + (28 + i * 64) + '" cy="' + (132 - d.submit * 1.15) + '" r="3.5" fill="#6a4df4"/><text x="' + (28 + i * 64) + '" y="149" text-anchor="middle" font-size="10.5" fill="#7a869e">' + d.week + '</text>').join('') +
      '</svg>';

    const onlyWarn = $('schOnlyWarn').checked;
    const head = $('schTableHead');
    const body = $('schTableBody');
    if (schoolActiveTab === 'class') {
      head.innerHTML = '<tr><th>班级</th><th>学科 / 教师</th><th>订正作业数</th><th>应订正人次</th><th>学生订正率</th><th>教师审阅率</th><th>待审积压</th><th>已打回</th><th>通过率</th><th>操作</th></tr>';
      const list = onlyWarn ? rows.filter((r) => r.warn) : rows;
      body.innerHTML = list.map((r) =>
        '<tr><td><b>' + r.name + '</b>' + (r.liveClassKey ? ' <span class="st-tag st-resubmit">实时联动</span>' : '') + '</td><td>' + r.subject + ' · ' + r.teacher + '</td><td>' + r.assignments + ' 份</td><td>' + r.need + '</td>' +
        '<td><span class="sch-rate-bar"><span class="sch-rate-track ' + (r.submitRate < 75 ? 'low' : '') + '"><i style="width:' + r.submitRate + '%"></i></span><span class="' + (r.submitRate < 75 ? 'sch-warn-txt' : '') + '">' + r.submitRate + '%</span></span></td>' +
        '<td>' + r.reviewRate + '%</td><td class="' + (r.pending >= 20 ? 'sch-warn-txt' : '') + '">' + r.pending + ' 份</td><td style="color:#dc2626;font-weight:600;">' + r.rejected + ' 人次</td><td>' + r.passRate + '%</td>' +
        '<td>' + (r.liveClassKey ? '<button type="button" class="tb-act-link" data-drill-class="' + r.liveClassKey + '">查看详情</button>' : '<button type="button" class="tb-act-link" data-demo-toast="已打开 ' + r.name + ' 订正明细">查看详情</button>') + '</td></tr>'
      ).join('') || '<tr><td colspan="10" style="text-align:center;padding:22px;color:#8a94ab;">当前无预警班级</td></tr>';
    } else if (schoolActiveTab === 'subject') {
      head.innerHTML = '<tr><th>学科</th><th>开展订正作业数</th><th>应订正总人次</th><th>已提交订正</th><th>学生订正率</th><th>教师审阅率</th><th>已打回</th><th>审阅通过率</th></tr>';
      body.innerHTML = subjectList.map((s) => '<tr><td><b>' + s.name + '</b></td><td>' + s.assignments + ' 份</td><td>' + s.need + '</td><td>' + s.sub + '</td><td><b>' + s.submitRate + '%</b></td><td>' + s.reviewRate + '%</td><td style="color:#dc2626;font-weight:600;">' + s.rej + ' 人次</td><td>' + s.passRate + '%</td></tr>').join('');
    } else {
      head.innerHTML = '<tr><th>教师</th><th>任教学科</th><th>负责班级</th><th>收到订正卷</th><th>已审阅卷数</th><th>审阅完成率</th><th>已打回</th><th>待审积压</th></tr>';
      const list = onlyWarn ? rows.filter((r) => r.pending >= 20) : rows;
      body.innerHTML = list.map((r) => '<tr><td><b>' + r.teacher + '</b></td><td>' + r.subject + '</td><td>' + r.name + '</td><td>' + r.submitted + '</td><td>' + r.reviewed + '</td><td>' + r.reviewRate + '%</td><td style="color:#dc2626;font-weight:600;">' + r.rejected + ' 份</td><td class="' + (r.pending >= 20 ? 'sch-warn-txt' : '') + '">' + r.pending + ' 份</td></tr>').join('');
    }
  }

  /* ================= 事件绑定 ================= */
  document.querySelectorAll('.demo-tab[data-role-view]').forEach((btn) => btn.addEventListener('click', () => switchRole(btn.getAttribute('data-role-view'))));
  $('btnOpenGuide').addEventListener('click', () => { $('guideMask').hidden = false; });
  $('guideClose').addEventListener('click', () => { $('guideMask').hidden = true; });
  $('guideMask').addEventListener('click', (e) => { if (e.target === $('guideMask')) $('guideMask').hidden = true; });

  $('btnResetDemo').addEventListener('click', () => {
    if (scanningTimer) { clearInterval(scanningTimer); scanningTimer = null; }
    if (autoResetTimer) { clearTimeout(autoResetTimer); autoResetTimer = null; }
    state = S.resetState();
    state.activeRole = document.querySelector('.demo-tab.active')?.getAttribute('data-role-view') || 'teacher';
    $('scLivePanel').hidden = true;
    $('scGotoTeacherBtn').hidden = true;
    $('scNonHwMask').hidden = true;
    $('scDetectMask').hidden = true;
    $('scStatePill').className = 'sc-state-pill';
    $('scStateText').textContent = '待扫描…';
    $('scIllustration').classList.remove('is-scanning');
    $('scStartBtn').disabled = false;
    $('teacherClassSelect').value = '高二(6)班';
    setScannerMode('normal');
    closeAnomalyModal();
    hideUnlinkedPop();
    renderTeacherAll();
    renderSchoolAll();
    toast('已重置全部 V2 演示数据（含独立审阅页）');
  });

  // 扫描仪事件
  document.querySelectorAll('.sc-scheme-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (scanningTimer) { toast('正在扫描中，请等待本批结束后切换方案'); return; }
      setScannerLayout(btn.getAttribute('data-sc-layout'));
    });
  });
  document.querySelectorAll('.sc-mode-opt').forEach((btn) => btn.addEventListener('click', () => { if (!scanningTimer) setScannerMode(btn.getAttribute('data-scan-mode')); }));
  document.querySelectorAll('.sc-nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nav = btn.getAttribute('data-sc-nav');
      if (scanningTimer) { toast('正在扫描中，请等待本批结束'); return; }
      if (scannerLayout === 'standalone') {
        if (nav === 'quick') {
          setScannerMode('normal');
          if (!state.scannerBatchScanned) {
            $('scStatePill').className = 'sc-state-pill';
            $('scStateText').textContent = '待扫描…';
          }
          return;
        }
        if (nav === 'correction') {
          setScannerMode('correction');
          if (!state.scannerBatchScanned) {
            $('scStatePill').className = 'sc-state-pill';
            $('scStateText').textContent = '待扫描…';
          }
          return;
        }
        toast('演示聚焦「一键扫描」与「作业订正」流程');
      } else {
        if (nav !== 'quick') toast('演示聚焦「一键扫描」订正流程');
      }
    });
  });
  $('scSettingsBtn').addEventListener('click', () => {
    toast(scannerLayout === 'standalone'
      ? '扫描仪设置：「作业订正」扫完或闲置 3 分钟自动返回「一键扫描」'
      : '扫描仪设置：订正模式闲置 3 分钟自动恢复常规扫描');
  });
  $('scStartBtn').addEventListener('click', () => {
    if (state.scannerMode === 'correction') runCorrectionScanBatch(false);
    else toast(scannerLayout === 'standalone'
      ? '常规批改扫描：点击左侧「作业订正」体验二次扫描留痕'
      : '常规批改扫描：切到「订正扫描」体验二次扫描留痕');
  });
  $('scTriggerMistakeBtn').addEventListener('click', () => { $('scDetectMask').hidden = false; });
  $('scDetectCancel').addEventListener('click', () => { $('scDetectMask').hidden = true; });
  $('scDetectOverwrite').addEventListener('click', () => { $('scDetectMask').hidden = true; toast('已按常规重扫覆盖原扫描图'); });
  $('scDetectConvert').addEventListener('click', () => { $('scDetectMask').hidden = true; runCorrectionScanBatch(true); });
  $('scTriggerNonHwBtn').addEventListener('click', () => { $('scNonHwMask').hidden = false; });
  $('scNonHwCancel').addEventListener('click', () => { $('scNonHwMask').hidden = true; });
  $('scNonHwSwitchNormal').addEventListener('click', () => {
    $('scNonHwMask').hidden = true;
    setScannerMode('normal');
    $('scStatePill').className = 'sc-state-pill';
    $('scStateText').textContent = '待扫描…';
    toast(scannerLayout === 'standalone' ? '已切回「一键扫描」，可扫描学案与考试答卷' : '已切回「常规扫描」，可扫描学案与考试答卷');
  });
  $('scNonHwMask').addEventListener('click', (e) => { if (e.target === $('scNonHwMask')) $('scNonHwMask').hidden = true; });
  $('scStatLink').addEventListener('click', () => { renderScannerStatModal(); $('scStatMask').hidden = false; });
  $('scStatClose').addEventListener('click', () => { $('scStatMask').hidden = true; });
  $('scStatMask').addEventListener('click', (e) => { if (e.target === $('scStatMask')) $('scStatMask').hidden = true; });
  $('scGotoTeacherBtn').addEventListener('click', () => {
    state.activeAssignmentScope = 'course';
    state.teacherClass = '高二(6)班';
    state.teacherRpTab = 'workbook';
    workbookSubTab = 'correction';
    $('teacherClassSelect').value = '高二(6)班';
    switchRole('teacher');
  });

  // 教师端事件
  $('teacherClassSelect').addEventListener('change', (e) => {
    state.teacherClass = e.target.value;
    persist();
    renderTeacherAll();
  });
  $('btnOpenReviewTab').addEventListener('click', () => openReviewNewTab(''));
  $('tbCorrLink').addEventListener('click', () => {
    state.teacherRpTab = 'workbook';
    workbookSubTab = 'correction';
    renderTeacherAll();
  });
  $('tbAnomalyIcon').addEventListener('click', openAnomalyModal);
  $('dxBellBtn').addEventListener('click', () => {
    if (S.getScopeAnomalies(state).length) openAnomalyModal();
    else { state.teacherRpTab = 'workbook'; workbookSubTab = 'correction'; renderTeacherAll(); }
  });
  $('btnBackToCourseHw').addEventListener('click', () => {
    state.activeAssignmentScope = 'course';
    persist();
    renderTeacherAll();
  });
  document.querySelectorAll('.sl-tree .tree-row.lesson').forEach((row, idx) => {
    row.addEventListener('click', () => {
      if (idx === 0) { state.activeAssignmentScope = 'course'; persist(); renderTeacherAll(); }
      else toast('演示聚焦「课时1 化学反应的热效应」及左下角未加入作业');
    });
  });

  $('stageTeacher').addEventListener('click', (e) => {
    const openWb = e.target.closest('[data-open-workbook]');
    if (openWb) { openClassWorkbookTab(openWb.getAttribute('data-open-workbook'), openWb.getAttribute('data-wb-ver') || 'initial'); return; }
    const wbSub = e.target.closest('[data-wb-sub]');
    if (wbSub) { workbookSubTab = wbSub.getAttribute('data-wb-sub'); renderTeacherAll(); return; }
    const openTab = e.target.closest('[data-open-tab]');
    if (openTab) { openReviewNewTab(openTab.getAttribute('data-open-tab')); return; }
    const rpTab = e.target.closest('[data-rp-tab]');
    if (rpTab) { state.teacherRpTab = rpTab.getAttribute('data-rp-tab'); renderTeacherAll(); return; }
    if (e.target.closest('#rpAnomBtn')) { openAnomalyModal(); return; }
  });

  // 异常弹窗事件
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
      stu.status = stu.status === 'rejected' ? 'resubmit' : 'pending';
      stu.rounds.push({ round: (stu.rounds?.length || 0) + 1, time: cur.time + '（异常认领）', img: cur.scanImg, status: 'pending', comment: '' });
      toast('已将异常卷绑定至「' + stu.name + '」');
      removeAnomalyById(cur.id);
    } else if (e.target.closest('#anomMergeUnnamedBtn')) {
      const stu = S.getScopeStudents(state).find((s) => s.id === cur.studentId);
      if (stu) {
        const un = cur.unnamedInitial;
        stu.score = un.score; stu.initialImg = un.img; stu.wrongQuestions = un.wrongQuestions; stu.status = 'pending';
        stu.rounds = [{ round: 1, time: cur.time + '（关联无名卷）', img: cur.scanImg, status: 'pending', comment: '' }];
      }
      toast('已认领无名卷 #03 至黄子墨，并归档订正整卷');
      removeAnomalyById(cur.id);
    } else if (e.target.closest('#anomToInitialBtn')) {
      const stu = S.getScopeStudents(state).find((s) => s.id === cur.studentId);
      if (stu) {
        stu.status = 'unsubmitted'; stu.score = 84; stu.initialImg = cur.scanImg;
        stu.wrongQuestions = [{ q: '第13题(1)', reason: '补交初扫：方程式系数有误', box: { top: 6, left: 51, width: 48, height: 13 } }];
      }
      toast('已转为初扫补交（84分）');
      removeAnomalyById(cur.id);
    } else if (e.target.closest('#anomDoIgnoreBtn')) {
      toast('已作废并移出该异常卷');
      removeAnomalyById(cur.id);
    }
  });

  // 校级统计交互
  $('dxGoSchoolBtn').addEventListener('click', () => switchRole('school'));
  $('railGoSchool').addEventListener('click', () => switchRole('school'));
  $('railGoScanner').addEventListener('click', () => switchRole('scanner'));
  $('schBackTeacherBtn').addEventListener('click', () => switchRole('teacher'));
  ['schRange', 'schGrade', 'schSubject', 'schOnlyWarn'].forEach((id) => $(id).addEventListener('change', renderSchoolAll));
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
      state.activeAssignmentScope = 'course';
      state.teacherClass = drill.getAttribute('data-drill-class');
      state.teacherRpTab = 'workbook';
      workbookSubTab = 'correction';
      $('teacherClassSelect').value = state.teacherClass;
      switchRole('teacher');
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeAnomalyModal();
      hideUnlinkedPop();
      $('guideMask').hidden = true;
      $('scStatMask').hidden = true;
      $('scDetectMask').hidden = true;
      $('scNonHwMask').hidden = true;
    }
  });
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-demo-toast]');
    if (el) toast(el.getAttribute('data-demo-toast'));
  });

  // 初始化（默认展示教师端；扫描仪端默认预置方案 2「左侧独立作业订正入口」，可随时切回方案 1 对比）
  state.scannerMode = 'correction';
  setScannerLayout('standalone');
  renderTeacherAll();
  renderSchoolAll();
  updateGlobalBadges();
})();
