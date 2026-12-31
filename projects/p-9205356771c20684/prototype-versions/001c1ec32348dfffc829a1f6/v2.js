/* =========================================================
   作业二次扫描订正 · V2 主页面逻辑（评阅新开独立 review.html）
   ========================================================= */
(function () {
  const S = window.V2Store;
  let state = S.loadState();
  let scanningTimer = null;
  let autoResetTimer = null;
  let scannerLayout = 'standalone'; // inline（方案1：一键扫描内切） | standalone（方案2：左侧独立作业订正入口）
  let schoolActiveTab = 'teacher';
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
    broadcastToEmbeddedFrames();
  }

  function broadcastToEmbeddedFrames() {
    ['studentFrame', 'mobileFrame'].forEach((id) => {
      const f = $(id);
      if (f && f.src && f.contentWindow) {
        try {
          f.contentWindow.postMessage({ type: 'duxue-corr-v2-sync', state }, '*');
        } catch (e) { /* ignore */ }
      }
    });
  }

  function isHostedInIframe() {
    try { return window.self !== window.top; } catch (e) { return true; }
  }

  function openSubpageOverlay(url, showFloatClose) {
    const sep = url.includes('?') ? '&' : '?';
    $('subpageFrame').src = url + sep + 'embed=1';
    $('subpageFloatClose').hidden = !showFloatClose;
    $('subpageMask').hidden = false;
  }

  function closeSubpageOverlay() {
    if ($('subpageMask').hidden) return;
    $('subpageMask').hidden = true;
    $('subpageFloatClose').hidden = true;
    $('subpageFrame').src = 'about:blank';
    reloadFromStorage();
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
    syncDemoRandomSpotBtn();
  }

  // 监听独立评阅页（review.html）的实时回传
  window.addEventListener('storage', (e) => {
    if (e.key === S.STORE_KEY) reloadFromStorage();
  });
  window.addEventListener('message', (e) => {
    if (!e.data) return;
    if (e.data.type === 'duxue-subpage-close') {
      closeSubpageOverlay();
      return;
    }
    if (e.data.type === 'duxue-open-subpage' && e.data.url) {
      openSubpageOverlay(e.data.url, false);
      return;
    }
    if (e.data.type === 'duxue-corr-v2-sync') {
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
        updateGlobalBadges();
        syncDemoRandomSpotBtn();
      } else {
        reloadFromStorage();
      }
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) reloadFromStorage();
  });

  /* ================= 打开独立全屏评阅页 / 班级电子作业本 ================= */
  function openReviewNewTab(studentId, dimMode) {
    persist();
    const params = new URLSearchParams();
    params.set('scope', state.activeAssignmentScope);
    params.set('cls', S.getActiveClassForScope(state));
    if (studentId) params.set('student', studentId);
    if (dimMode === 'student') params.set('mode', 'student');
    const url = 'review.html?' + params.toString();
    // 在标注平台/评审壳 iframe 内直接同框跳转，让外层自动跟随切换至 review.html 的 PRD 与标注
    if (isHostedInIframe()) {
      window.location.href = url;
      return;
    }
    const win = window.open(url, 'duxue_correction_review');
    if (win) {
      try { win.focus(); } catch (e) {}
    } else {
      window.location.href = url;
    }
  }

  function openClassWorkbookTab(studentId, ver) {
    persist();
    const params = new URLSearchParams();
    params.set('mode', 'teacher');
    params.set('scope', state.activeAssignmentScope);
    params.set('cls', S.getActiveClassForScope(state));
    if (studentId) params.set('student', studentId);
    if (ver) params.set('ver', ver);
    const url = 'workbook.html?' + params.toString();
    if (isHostedInIframe()) {
      window.location.href = url;
      return;
    }
    const win = window.open(url, 'duxue_class_workbook');
    if (win) {
      try { win.focus(); } catch (e) {}
    } else {
      window.location.href = url;
    }
  }

  /* ================= 顶部角色切换 ================= */
  function switchRole(role) {
    // 扫描仪 / 学生端 / 移动端 App 各自对应独立 HTML 与 PRD，直接同框跳转以同步工作台左侧目录与右侧 PRD
    if (role === 'scanner') {
      persist();
      window.location.href = 'scanner.html';
      return;
    }
    if (role === 'student') {
      persist();
      window.location.href = 'student.html';
      return;
    }
    if (role === 'mobile') {
      persist();
      window.location.href = 'mobile.html';
      return;
    }
    if (role === 'admin') {
      persist();
      window.location.href = 'admin.html';
      return;
    }
    state.activeRole = role;
    hideUnlinkedPop();
    closeAnomalyModal();
    document.querySelectorAll('.demo-tab').forEach((btn) => {
      const on = btn.getAttribute('data-role-view') === role;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', String(on));
    });
    $('stageScanner').classList.toggle('active', false);
    $('stageTeacher').classList.toggle('active', role === 'teacher');
    $('stageStudent').classList.toggle('active', false);
    $('stageMobile').classList.toggle('active', false);
    $('stageSchool').classList.toggle('active', role === 'school');

    if (role === 'teacher') renderTeacherAll();
    if (role === 'school') renderSchoolAll();
    updateGlobalBadges();
  }

  function updateGlobalBadges() {
    const stats = S.computeClassStats(state.classes['高二(6)班'], state.schoolSpotRatio);
    const anom6 = (state.anomaliesByScope['course:高二(6)班'] || []).length;
    const unlinkedAnom = state.unlinkedAssignments.reduce((sum, u) => sum + (state.anomaliesByScope['unlinked:' + u.id] || []).length, 0);

    $('demoTeacherPendingBadge').textContent = '订正 ' + stats.submittedCorr + '/' + stats.need;
    $('treeLessonCorrTag').textContent = stats.submittedCorr + '/' + stats.need;
    $('treeLessonCorrTag').hidden = stats.submittedCorr === 0;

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
      ? '独立一级入口直观醒目，支持带二维码或数字串的作业答卷订正留痕'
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
    $('scMiniScreenTxt').textContent = isCorr ? '作业订正' : '开始扫描';
    $('scHint').textContent = isCorr
      ? '支持带二维码或数字串的作业答卷，留痕不重新批改'
      : '可扫描作业、学案以及新教育平台制作带二维码的考试答卷';
    $('scStartBtn').textContent = isCorr ? '开始订正扫描' : '开始扫描';
    $('scNonHwGuideLine').textContent = isStandalone
      ? '· 如需扫描学案或考试答卷，请返回左侧「一键扫描」'
      : '· 如需扫描学案或考试答卷，请切换至右上角「常规扫描」';
    $('scNonHwSwitchNormal').textContent = isStandalone ? '切回「一键扫描」' : '切回「常规扫描」';
  }

  function runCorrectionScanBatch(viaAutoConvert) {
    if (scanningTimer) return;
    if (state.scannerBatchScanned) {
      toast('本批 5 张演示订正卷已同步，可切换教师端查看或点击「重置数据」');
      return;
    }
    if (viaAutoConvert) setScannerMode('correction');

    $('scStatePill').className = 'sc-state-pill scanning';
    $('scStateText').textContent = '正在扫描…（0 / 5 张）';
    $('scIllustration').classList.add('is-scanning');
    $('scStartBtn').disabled = true;

    const totalSheets = 5;
    let idx = 0;

    scanningTimer = setInterval(() => {
      idx += 1;
      $('scStateText').textContent = '正在扫描…（' + idx + ' / ' + totalSheets + ' 张）';
      $('scPendingUpload').textContent = (52 + idx) + '张待上传';

      if (idx >= totalSheets) {
        clearInterval(scanningTimer);
        scanningTimer = null;
        finishCorrectionScanBatch();
      }
    }, 480);
  }

  function finishCorrectionScanBatch() {
    $('scIllustration').classList.remove('is-scanning');
    $('scStatePill').className = 'sc-state-pill done';
    $('scStateText').textContent = '扫描完成 · 已上传 5 张';
    $('scPendingUpload').textContent = '52张待上传';
    $('scStartBtn').disabled = false;

    const cls6 = state.classes['高二(6)班'];
    const nowLabel = S.formatNowExact();
    ['s11', 's12', 's_ex_16'].forEach((sid) => {
      const stu = cls6.find((s) => s.id === sid);
      if (stu) { stu.status = 'pending'; stu.gradeLevel = null; stu.rounds.push({ round: (stu.rounds?.length || 0) + 1, time: nowLabel, img: 'assets/sheet-full-page-1.jpg', gradeLevel: null, comment: '' }); }
    });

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
    state.lastSyncMsg = nowLabel + ' 通过扫描仪同步高二(6)班 3 份新订正卷，另分流 1 份满分卷、新增 1 份异常题卡。';
    state.scannerBatches.unshift({
      time: nowLabel,
      type: 'correction',
      title: '第一章 作业4 化学反应的热效应 · 高二(6)班',
      count: 5,
      status: '已同步（3归档/1分流/1异常）'
    });
    persist();

    updateGlobalBadges();
    toast('已扫描上传 5 张订正答卷至教师端');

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
     视角 2：教师端 · 纯净题目分析 + 右侧轻量订正 Tab + 新开评阅页
     ========================================================= */
  function renderTeacherAll() {
    const activeUnlinked = S.getActiveUnlinked(state);
    const clsList = S.getScopeClassList(state);
    const activeCls = S.getActiveClassForScope(state);
    if (state.teacherClass !== activeCls) state.teacherClass = activeCls;
    const students = S.getScopeStudents(state);
    const stats = S.computeClassStats(students, state.schoolSpotRatio);
    const anomalies = S.getScopeAnomalies(state);

    // 同步单班选择器：无论课程作业还是未加入课程作业，同时永远只看一个班的数据
    const clsSel = $('teacherClassSelect');
    const curOpts = Array.from(clsSel.options).map((o) => o.value).join('|');
    if (curOpts !== clsList.join('|')) {
      clsSel.innerHTML = clsList.map((c) => '<option value="' + S.escHtml(c) + '">' + S.escHtml(c) + '</option>').join('');
    }
    clsSel.value = activeCls;

    if (activeUnlinked) {
      $('awTitleText').textContent = activeUnlinked.title + '　【未加入课程】';
      $('btnBackToCourseHw').hidden = false;
      $('awUnlinkedTip').hidden = false;
      clsSel.hidden = clsList.length <= 1;
      $('awUnlinkedCls').hidden = clsList.length > 1;
      $('awUnlinkedCls').textContent = activeCls;
      document.querySelectorAll('.sl-tree .tree-row.lesson').forEach((r) => r.classList.remove('active'));
      $('unlinkedDockBtn').classList.add('active');
    } else {
      $('awTitleText').textContent = '第一章　作业4　化学反应的热效应　【配套作业】';
      $('btnBackToCourseHw').hidden = true;
      $('awUnlinkedTip').hidden = true;
      clsSel.hidden = false;
      $('awUnlinkedCls').hidden = true;
      const firstLesson = document.querySelector('.sl-tree .tree-row.lesson');
      if (firstLesson) firstLesson.classList.add('active');
      $('unlinkedDockBtn').classList.remove('active');
    }

    $('tbSubmitted').textContent = String(stats.submittedFirst);
    $('tbMissing').textContent = String(stats.missingFirst);
    $('tbAvgScore').textContent = String(stats.avgScore);
    $('tbCorrDone').textContent = String(stats.submittedCorr);
    $('tbCorrNeed').textContent = String(stats.need);

    const hasCorr = stats.submittedCorr > 0;
    const hasAnom = anomalies.length > 0;
    $('tbCorrSep').hidden = !(hasCorr || hasAnom);
    $('tbCorrLink').hidden = !hasCorr;
    const reviewBtn = $('btnOpenReviewTab');
    reviewBtn.hidden = !hasCorr;
    if (hasCorr) {
      const ratioPct = Math.round((state.schoolSpotRatio || 1) * 100);
      const pct = stats.reviewRate;
      const isMet = stats.targetMet;
      reviewBtn.classList.toggle('is-met', isMet);
      reviewBtn.innerHTML = (isMet ? '<span class="btn-review-check" aria-hidden="true">✓</span>' : '') + '评阅 ' + pct + '%';
      let tipTxt;
      if (isMet && ratioPct < 100) {
        tipTxt = '已评 ' + stats.graded + '/' + stats.submittedCorr + ' 份（' + pct + '%）· 已达学校抽查目标（' + ratioPct + '%，至少 ' + stats.spotTotal + ' 份）';
      } else if (isMet) {
        tipTxt = '已评 ' + stats.graded + '/' + stats.submittedCorr + ' 份（' + pct + '%）· 已全部评阅';
      } else if (ratioPct < 100) {
        tipTxt = '已评 ' + stats.graded + '/' + stats.submittedCorr + ' 份（' + pct + '%）· 距学校抽查目标（' + ratioPct + '%，至少 ' + stats.spotTotal + ' 份）还差 ' + Math.max(1, stats.spotTotal - stats.graded) + ' 份';
      } else {
        tipTxt = '已评 ' + stats.graded + '/' + stats.submittedCorr + ' 份（' + pct + '%）· 待评 ' + stats.pending + ' 份';
      }
      reviewBtn.setAttribute('data-tip', tipTxt);
    } else {
      reviewBtn.classList.remove('is-met');
      reviewBtn.removeAttribute('data-tip');
    }

    const anomIcon = $('tbAnomalyIcon');
    anomIcon.hidden = !hasAnom;
    anomIcon.setAttribute('data-tip', '处理异常题卡');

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

  let stuEntryScheme = 'panel-top'; // panel-top（方案A：右侧最上方） | workbook-top（方案B：作业本Tab最上方）

  function syncStuEntrySchemeBtn() {
    const btn = $('btnDemoStuEntryScheme');
    if (!btn) return;
    btn.textContent = stuEntryScheme === 'panel-top' ? '入口方案A：右侧顶部' : '入口方案B：作业本顶部';
    btn.classList.toggle('is-on', stuEntryScheme === 'workbook-top');
  }

  function renderReportPanel(students, stats, anomalies) {
    document.querySelectorAll('.rp-tab').forEach((t) => {
      t.classList.toggle('active', t.getAttribute('data-rp-tab') === state.teacherRpTab);
    });
    const body = $('rpBody');

    // 仅当本班有已交未评订正时显示「按学生评阅」入口；支持演示切换 方案A（右侧最上方）与 方案B（作业本Tab最上方）
    const cls = S.getActiveClassForScope(state);
    const stuCat = S.getStudentReviewCatalog(state, cls, '30d');
    const pendingTotal = stuCat.students.reduce((sum, s) => sum + s.pendingCount, 0);
    const hasPending = pendingTotal > 0;
    const entryTxt = '有 ' + pendingTotal + ' 份订正待评';
    if ($('rpCorrEntryLabel')) $('rpCorrEntryLabel').textContent = entryTxt;
    if ($('rpCorrEntryLabelWb')) $('rpCorrEntryLabelWb').textContent = entryTxt;
    if ($('rpCorrEntryBar')) $('rpCorrEntryBar').hidden = !(hasPending && stuEntryScheme === 'panel-top');
    if ($('rpCorrEntryBarWb')) $('rpCorrEntryBarWb').hidden = !(hasPending && stuEntryScheme === 'workbook-top' && state.teacherRpTab === 'workbook');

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
          '<button type="button" class="rp-switch-item ' + (workbookSubTab === 'correction' ? 'active' : '') + '" data-wb-sub="correction" data-proto-id="rp-sub-correction" data-proto-hotspot="true">订正情况</button>' +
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
        const unsubStus = students.filter((s) => s.status === 'unsubmitted');
        const exemptStus = students.filter((s) => s.status === 'exempt');
        const groups = [
          { title: '未交订正', dot: 'unsub', items: unsubStus, ver: 'initial', chipCls: 'unsub', tip: '尚未订正，点击查看原卷' },
          { title: 'A · 全部订正', dot: 'grade-a', items: students.filter((s) => s.status === 'graded' && s.gradeLevel === 'A'), ver: 'corrected', chipCls: '', tip: '订正 A 级，点击查看订正卷' },
          { title: 'B · 大部分订正', dot: 'grade-b', items: students.filter((s) => s.status === 'graded' && s.gradeLevel === 'B'), ver: 'corrected', chipCls: '', tip: '订正 B 级，点击查看订正卷' },
          { title: 'C · 小部分订正', dot: 'grade-c', items: students.filter((s) => s.status === 'graded' && s.gradeLevel === 'C'), ver: 'corrected', chipCls: '', tip: '订正 C 级，点击查看订正卷' },
          { title: 'D · 未订正', dot: 'grade-d', items: students.filter((s) => s.status === 'graded' && s.gradeLevel === 'D'), ver: 'corrected', chipCls: 'grade-d', tip: '订正 D 级，点击查看订正卷' },
          { title: '未评', dot: 'pending', items: students.filter((s) => s.status === 'pending'), ver: 'corrected', chipCls: '', tip: '已交订正（未评），点击查看订正卷' }
        ].filter((g) => g.items.length > 0);

        const exemptHtml = exemptStus.length
          ? '<div class="rp-exempt-wrap">' +
              '<div class="rp-section-sub rp-exempt-hd">' +
                '<span class="rp-sec-title"><span class="rp-exempt-badge">满分</span>无需订正</span>' +
                '<span>' + exemptStus.length + ' 人 · 不计入应订正</span>' +
              '</div>' +
              '<div class="rp-stu-chips">' +
                exemptStus.map((s) =>
                  '<button type="button" class="rp-stu-chip exempt" data-open-workbook="' + s.id + '" data-wb-ver="initial" title="满分无需订正，点击查看原卷">' +
                    S.escHtml(s.name) +
                  '</button>'
                ).join('') +
              '</div>' +
            '</div>'
          : '';

        body.innerHTML =
          switchHtml +
          '<div class="rp-corr-summary-card" data-proto-id="rp-corr-summary">' +
            '<div class="rp-corr-grades-row">' +
              '<div class="rp-cc-item"><div class="rp-g-val ga">' + stats.gradeA + '</div><div class="rp-g-lbl">A级</div></div>' +
              '<div class="rp-cc-item"><div class="rp-g-val gb">' + stats.gradeB + '</div><div class="rp-g-lbl">B级</div></div>' +
              '<div class="rp-cc-item"><div class="rp-g-val gc">' + stats.gradeC + '</div><div class="rp-g-lbl">C级</div></div>' +
              '<div class="rp-cc-item"><div class="rp-g-val gd">' + stats.gradeD + '</div><div class="rp-g-lbl">D级</div></div>' +
              '<div class="rp-cc-item"><div class="rp-g-val gp">' + stats.pending + '</div><div class="rp-g-lbl">未评</div></div>' +
              '<div class="rp-cc-item"><div class="rp-g-val gu">' + stats.unsubmitted + '</div><div class="rp-g-lbl">未交</div></div>' +
            '</div>' +
          '</div>' +
          (groups.length
            ? groups.map((g) =>
                '<div class="rp-section-sub">' +
                  '<span class="rp-sec-title"><i class="rp-chip-dot ' + g.dot + '"></i>' + g.title + '</span>' +
                  '<span>' + g.items.length + ' 人</span>' +
                '</div>' +
                '<div class="rp-stu-chips">' +
                  g.items.map((s) =>
                    '<button type="button" class="rp-stu-chip ' + g.chipCls + '" data-open-workbook="' + s.id + '" data-wb-ver="' + g.ver + '" title="' + g.tip + '">' +
                      S.escHtml(s.name) +
                    '</button>'
                  ).join('') +
                '</div>'
              ).join('')
            : '<div style="padding:18px 0;text-align:center;color:#8a94ab;font-size:12px;">暂无订正数据</div>') +
          exemptHtml;
      }
    } else if (state.teacherRpTab === 'scores') {
      const sorted = students.filter((s) => typeof s.score === 'number').sort((a, b) => b.score - a.score);
      body.innerHTML =
        '<table class="score-table"><thead><tr><th>姓名</th><th>原成绩</th><th>订正状态</th></tr></thead><tbody>' +
        sorted.map((s) => '<tr><td>' + S.escHtml(s.name) + '</td><td><b>' + s.score + '</b></td><td>' + S.statusMeta(s).label + '</td></tr>').join('') +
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
      const clsList = Array.isArray(u.classes) && u.classes.length ? u.classes : [u.classesText];
      const previewCls = clsList.includes(state.teacherClass) ? state.teacherClass : clsList[0];
      const st = S.computeClassStats(S.getUnlinkedStudents(u, previewCls), state.schoolSpotRatio);
      const isActive = state.activeAssignmentScope === ('unlinked:' + u.id);
      const ratioPct = Math.round((state.schoolSpotRatio || 1) * 100);
      let corrInline = '';
      if (st.submittedCorr > 0) {
        const cardTip = st.targetMet
          ? ('已评 ' + st.graded + '/' + st.submittedCorr + ' 份（' + st.reviewRate + '%）· ' + (ratioPct < 100 ? '已达学校抽查目标（' + ratioPct + '%，至少 ' + st.spotTotal + ' 份）' : '已全部评阅'))
          : ('已评 ' + st.graded + '/' + st.submittedCorr + ' 份（' + st.reviewRate + '%）· ' + (ratioPct < 100 ? '距抽查目标（' + ratioPct + '%，至少 ' + st.spotTotal + ' 份）还差 ' + Math.max(1, st.spotTotal - st.graded) + ' 份' : '待评 ' + st.pending + ' 份'));
        corrInline =
          '<span class="upi-meta-corr">' +
            '<span class="upi-tag prog" data-tip="' + S.escHtml(cardTip) + '">订正 ' + st.submittedCorr + '/' + st.need + ' · 已评' + st.reviewRate + '%' + (st.targetMet ? '<span class="upi-met-ck" aria-hidden="true">✓</span>' : '') + '</span>' +
          '</span>';
      }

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
    hideFloatTip();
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
        .sort((a, b) => ({ unsubmitted: 0, pending: 1, graded: 2 }[a.status] ?? 9) - ({ unsubmitted: 0, pending: 1, graded: 2 }[b.status] ?? 9));
      detail.innerHTML =
        '<div class="anom-explain"><b>异常说明：</b>' + S.escHtml(cur.reason) + '</div>' +
        '<div class="anom-imgs-grid"><div class="anom-img-box"><div class="anom-img-cap corr">二次扫描订正卷原图（请核对手写姓名与笔迹）</div><div class="anom-img-scroll"><img src="' + cur.scanImg + '" alt="无名订正卷"></div></div></div>' +
        '<div class="anom-action-box"><div class="anom-action-title">选择归属学生并归档（自动置顶未交订正学生）</div>' +
          '<div class="anom-bind-row">' +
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

  /* =========================================================
     视角 3：校级端 · 按年级独立统计 + 抽查比例配置 + A/B/C/D 统计
     ========================================================= */
  let schoolActiveGrade = '高二';   // 年级平铺必选其一（不混比全校）
  let schoolActiveSubject = 'all';  // 学科默认全部
  let schoolSortByTab = {
    teacher: { key: null, dir: null },
    subject: { key: null, dir: null }
  };

  function toggleSchoolSort(key) {
    const cur = schoolSortByTab[schoolActiveTab] || { key: null, dir: null };
    if (cur.key !== key) {
      schoolSortByTab[schoolActiveTab] = { key, dir: 'desc' };
    } else if (cur.dir === 'desc') {
      schoolSortByTab[schoolActiveTab] = { key, dir: 'asc' };
    } else {
      schoolSortByTab[schoolActiveTab] = { key: null, dir: null };
    }
    renderSchoolAll();
  }

  function sortSchoolList(list, tab) {
    const st = schoolSortByTab[tab];
    if (!st || !st.key || !st.dir) return list;
    const { key, dir } = st;
    const factor = dir === 'asc' ? 1 : -1;
    return list.slice().sort((a, b) => (Number(a[key]) - Number(b[key])) * factor);
  }

  function sortThHtml(label, key, extraClass) {
    const st = schoolSortByTab[schoolActiveTab];
    const isActive = st && st.key === key && st.dir;
    const dirCls = isActive ? (' is-sorted sort-' + st.dir) : '';
    const ariaSort = isActive ? (st.dir === 'asc' ? 'ascending' : 'descending') : 'none';
    const nextTip = !isActive
      ? '点击按「' + label + '」降序排列'
      : (st.dir === 'desc' ? '当前降序，点击切换升序' : '当前升序，点击恢复默认排序');
    return '<th class="sch-th-sortable' + (extraClass ? ' ' + extraClass : '') + dirCls + '" data-sch-sort="' + key + '" aria-sort="' + ariaSort + '" title="' + nextTip + '">' +
      '<button type="button" class="sch-sort-btn"><span>' + label + '</span>' +
      '<span class="sch-sort-carets" aria-hidden="true"><i class="c-up"></i><i class="c-down"></i></span>' +
      '</button></th>';
  }

  function getSchoolBaseClasses() {
    const fresh = window.DEMO_DATA_FACTORY ? window.DEMO_DATA_FACTORY().schoolBase : null;
    // 兼容旧 localStorage 缓存：若缓存班级池缺年级完整学科覆盖，自动补齐最新 schoolBase
    if (fresh && (!state.schoolBase || !state.schoolBase.weeklyTrendByGrade || (state.schoolBase.classes || []).length < fresh.classes.length)) {
      state.schoolBase = fresh;
    }
    return state.schoolBase.classes || [];
  }

  function formatDateYmd(dt) {
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + d;
  }

  function getDefaultSchoolDateRange() {
    const end = new Date();
    const start = new Date(end.getFullYear(), end.getMonth() - 1, end.getDate());
    if (start.getDate() !== end.getDate()) start.setDate(0);
    return { start: formatDateYmd(start), end: formatDateYmd(end) };
  }

  function initSchoolDateRange() {
    const def = getDefaultSchoolDateRange();
    if ($('schStartDate')) $('schStartDate').value = def.start;
    if ($('schEndDate')) $('schEndDate').value = def.end;
  }

  function getSchoolRangeDays() {
    const sVal = $('schStartDate')?.value;
    const eVal = $('schEndDate')?.value;
    if (!sVal || !eVal) return 30;
    const s = new Date(sVal + 'T00:00:00');
    const e = new Date(eVal + 'T00:00:00');
    if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return 30;
    return Math.max(1, Math.round((e - s) / 86400000) + 1);
  }

  function calcRate1(num, den) {
    if (!den || den <= 0 || num <= 0) return 0;
    if (num >= den) return 100;
    return Math.min(99.9, Math.round((num * 1000) / den) / 10);
  }
  function calcRateInt(num, den) {
    if (!den || den <= 0 || num <= 0) return 0;
    if (num >= den) return 100;
    return Math.min(99, Math.round((num * 100) / den));
  }

  function getMergedSchoolRows(ignoreSubject) {
    const days = getSchoolRangeDays();
    const rangeMul = (days >= 28 && days <= 32) ? 1 : Math.max(0.08, Math.min(4, days / 30));
    const yearMul = $('schYear') && $('schYear').value === '2026-2027' ? 1.06 : 1;
    const mul = rangeMul * yearMul;
    const gradeFilter = schoolActiveGrade;
    const subjectFilter = ignoreSubject ? 'all' : schoolActiveSubject;
    const ratio = state.schoolSpotRatio || 1;

    return getSchoolBaseClasses().map((row) => {
      const assignments = Math.max(1, Math.round((row.assignments || 0) * mul));
      const baseNeed = Math.round((row.baseNeed || 0) * mul);
      const baseSubmitted = Math.round((row.baseSubmitted || 0) * mul);
      const baseA = Math.round((row.baseA || 0) * mul);
      const baseB = Math.round((row.baseB || 0) * mul);
      const baseC = Math.round((row.baseC || 0) * mul);
      const baseD = Math.round((row.baseD || 0) * mul);
      const baseReviewed = baseA + baseB + baseC + baseD;

      let need = baseNeed;
      let submitted = baseSubmitted;
      let gradeA = baseA;
      let gradeB = baseB;
      let gradeC = baseC;
      let gradeD = baseD;
      let liveMet = 0;
      const hasLive = Boolean(row.liveClassKey && state.classes[row.liveClassKey]);
      if (hasLive) {
        const live = S.computeClassStats(state.classes[row.liveClassKey], ratio);
        need += live.need;
        submitted += live.submittedCorr;
        gradeA += live.gradeA;
        gradeB += live.gradeB;
        gradeC += live.gradeC;
        gradeD += live.gradeD;
        liveMet = live.targetMet ? 1 : 0;
      }
      // 已评人次严格等于 A/B/C/D 四档真实之和；抽查达标率按单份作业达标数 ÷ 开展作业数计算
      const reviewed = gradeA + gradeB + gradeC + gradeD;
      const baseAssignCount = hasLive ? Math.max(0, assignments - 1) : assignments;
      const baseRevRatio = baseSubmitted ? (baseReviewed / baseSubmitted) : 0;
      const baseMet = baseAssignCount ? Math.min(baseAssignCount, Math.round(baseAssignCount * Math.min(1, baseRevRatio / Math.max(0.05, ratio)))) : 0;
      const metAssignments = Math.max(0, Math.min(assignments, baseMet + liveMet));
      const submitRate = calcRate1(submitted, need);
      const spotRate = calcRate1(metAssignments, assignments);
      return {
        ...row, assignments, metAssignments, need, submitted, reviewed, gradeA, gradeB, gradeC, gradeD,
        submitRate, spotRate,
        warn: submitRate < 75 || spotRate < 100
      };
    }).filter((r) => r.grade === gradeFilter && (subjectFilter === 'all' || r.subject === subjectFilter));
  }

  function gradeCellsHtml(a, b, c, d, mode, scopeKey) {
    const mk = (cnt, lvl, cls) => {
      if (!cnt) return '<td class="sch-td-grade ' + cls + '"><span class="sch-grade-zero">0</span></td>';
      return '<td class="sch-td-grade ' + cls + '">' +
        '<button type="button" class="sch-grade-link ' + cls + '" data-sch-grade-view="' + S.escHtml(mode + '|' + scopeKey + '|' + lvl) + '" data-sch-grade-total="' + cnt + '" title="点击查看 ' + lvl + ' 级学生订正卷与老师评价">' + cnt + '</button>' +
      '</td>';
    };
    return mk(a, 'A', 'ga') + mk(b, 'B', 'gb') + mk(c, 'C', 'gc') + mk(d, 'D', 'gd');
  }

  /* ---------- 考核范围设置弹窗（P2） ---------- */
  const SCOPE_SUBJECTS = ['语文', '数学', '英语', '物理', '化学', '生物', '政治', '历史', '地理', '通用技术', '信息技术', '体育', '日语', '阿拉伯语', '韩语'];
  const SCOPE_Q_OPTIONS = ['一、1', '二、9', '三、13(1)', '三、14(2)'];
  let scopeCfgGrade = '高二';
  let scopeCfgSubject = '化学';
  let scopeEditingQId = null;
  let scopeAssignments = [
    // 高一
    { id: 'sc_g1_yw1', name: '语文填空题整卷批阅步长', grade: '高一', subject: '语文', source: '用户自制', scannedCount: 298, scanRate: 92.5, excludedQs: [], included: true },
    { id: 'sc_g1_yw2', name: '语文填空阅读作文智批流程', grade: '高一', subject: '语文', source: '用户自制', scannedCount: 18, scanRate: 5.6, excludedQs: [], included: false },
    { id: 'sc_g1_yw3', name: '默写《静夜思》与古诗鉴赏', grade: '高一', subject: '语文', source: '用户自制', scannedCount: 284, scanRate: 88.2, excludedQs: ['一、1'], included: true },
    { id: 'sc_g1_sx1', name: '高一数学集合与常用逻辑用语作业2', grade: '高一', subject: '数学', source: '智能校本', scannedCount: 312, scanRate: 96.9, excludedQs: [], included: true },
    { id: 'sc_g1_hx1', name: '高一化学物质的分类及转化作业3', grade: '高一', subject: '化学', source: '智能校本', scannedCount: 304, scanRate: 94.4, excludedQs: [], included: true },
    { id: 'sc_g1_wl1', name: '匀变速直线运动规律巩固练习', grade: '高一', subject: '物理', source: '用户自制', scannedCount: 266, scanRate: 82.6, excludedQs: [], included: true },
    { id: 'sc_g1_yy1', name: '高一英语 Unit2 阅读理解专项', grade: '高一', subject: '英语', source: '智能校本', scannedCount: 295, scanRate: 91.6, excludedQs: [], included: true },
    // 高二
    { id: 'sc_g2_hx1', name: '第一章 作业4 化学反应的热效应', grade: '高二', subject: '化学', source: '智能校本', scannedCount: 318, scanRate: 96.4, excludedQs: [], included: true },
    { id: 'sc_g2_hx2', name: '第五章 作业3 不同价态含硫物质的转化', grade: '高二', subject: '化学', source: '智能校本', scannedCount: 305, scanRate: 92.4, excludedQs: ['一、1'], included: true },
    { id: 'sc_g2_hx3', name: '【通用题卡】化学反应热与键能基础练习', grade: '高二', subject: '化学', source: '用户自制', scannedCount: 22, scanRate: 6.7, excludedQs: [], included: false },
    { id: 'sc_g2_sx1', name: '空间向量与立体几何专题训练', grade: '高二', subject: '数学', source: '智能校本', scannedCount: 322, scanRate: 97.6, excludedQs: [], included: true },
    { id: 'sc_g2_sx2', name: '圆锥曲线综合小测', grade: '高二', subject: '数学', source: '用户自制', scannedCount: 28, scanRate: 8.5, excludedQs: [], included: false },
    { id: 'sc_g2_wl1', name: '电场强度与电势差配套作业', grade: '高二', subject: '物理', source: '智能校本', scannedCount: 274, scanRate: 83.0, excludedQs: [], included: true },
    { id: 'sc_g2_yy1', name: '高二英语完形填空与语法填空周练', grade: '高二', subject: '英语', source: '用户自制', scannedCount: 309, scanRate: 93.6, excludedQs: [], included: true },
    { id: 'sc_g2_yw1', name: '论述类文本阅读与现代文答题规范', grade: '高二', subject: '语文', source: '用户自制', scannedCount: 296, scanRate: 89.7, excludedQs: [], included: true },
    { id: 'sc_g2_yw2', name: '古诗词默写补测卷', grade: '高二', subject: '语文', source: '用户自制', scannedCount: 19, scanRate: 5.8, excludedQs: [], included: false },
    // 高三
    { id: 'sc_g3_hx1', name: '一轮复习 · 化学平衡移动与图像分析', grade: '高三', subject: '化学', source: '智能校本', scannedCount: 342, scanRate: 97.7, excludedQs: [], included: true },
    { id: 'sc_g3_sx1', name: '高考导数压轴题分步过关练', grade: '高三', subject: '数学', source: '智能校本', scannedCount: 346, scanRate: 98.9, excludedQs: [], included: true },
    { id: 'sc_g3_wl1', name: '电磁感应与动量守恒综合卷', grade: '高三', subject: '物理', source: '用户自制', scannedCount: 310, scanRate: 88.6, excludedQs: ['三、14(2)'], included: true },
    { id: 'sc_g3_yy1', name: '高三读后续写模拟讲评卷', grade: '高三', subject: '英语', source: '用户自制', scannedCount: 334, scanRate: 95.4, excludedQs: [], included: true },
    { id: 'sc_g3_yw1', name: '高三文言文断句与翻译专项', grade: '高三', subject: '语文', source: '智能校本', scannedCount: 328, scanRate: 93.7, excludedQs: [], included: true }
  ];

  function openScopeCfgModal() {
    scopeCfgGrade = schoolActiveGrade;
    scopeCfgSubject = schoolActiveSubject === 'all' ? '化学' : schoolActiveSubject;
    scopeEditingQId = null;
    if ($('scopeStartDate') && $('schStartDate')) $('scopeStartDate').value = $('schStartDate').value;
    if ($('scopeEndDate') && $('schEndDate')) $('scopeEndDate').value = $('schEndDate').value;
    $('scopeQEditor').hidden = true;
    renderScopeCfgModal();
    $('scopeCfgMask').hidden = false;
  }

  function closeScopeCfgModal() {
    $('scopeCfgMask').hidden = true;
    scopeEditingQId = null;
    $('scopeQEditor').hidden = true;
  }

  function applyScopeLowScanRule() {
    if (!$('scopeLowScanRule').checked) return;
    const pct = Math.max(0, Math.min(100, Number($('scopeLowScanPct').value) || 0));
    scopeAssignments.forEach((a) => {
      if (a.grade === scopeCfgGrade && a.subject === scopeCfgSubject && a.scanRate < pct) {
        a.included = false;
      }
    });
  }

  function renderScopeCfgModal() {
    document.querySelectorAll('#scopeGradeTabs .scope-tab-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-scope-grade') === scopeCfgGrade);
    });
    $('scopeSubjectTabs').innerHTML = SCOPE_SUBJECTS.map((sub) =>
      '<button type="button" class="scope-tab-btn ' + (sub === scopeCfgSubject ? 'active' : '') + '" data-scope-subject="' + sub + '">' + sub + '</button>'
    ).join('');

    const list = scopeAssignments.filter((a) => a.grade === scopeCfgGrade && a.subject === scopeCfgSubject);
    const incCount = list.filter((a) => a.included).length;
    $('scopeCountSummary').textContent = '共' + incCount + '份作业参与考核';

    $('scopeTableBody').innerHTML = list.length
      ? list.map((a) => {
          const qText = a.excludedQs && a.excludedQs.length ? (a.excludedQs.join('、') + '不参与') : '全部';
          return '<tr class="' + (a.included ? '' : 'is-excluded') + '">' +
            '<td>' + S.escHtml(a.name) + '</td>' +
            '<td>' + S.escHtml(a.grade) + '</td>' +
            '<td>' + S.escHtml(a.subject) + '</td>' +
            '<td>' + S.escHtml(a.source) + '</td>' +
            '<td>' + a.scannedCount + '</td>' +
            '<td>' + a.scanRate.toFixed(2) + '%</td>' +
            '<td><span>' + S.escHtml(qText) + '</span><button type="button" class="scope-link-btn ' + (a.included ? '' : 'muted-q') + '" data-scope-q="' + a.id + '">设置</button></td>' +
            '<td><button type="button" class="scope-link-btn op" data-scope-toggle="' + a.id + '">' + (a.included ? '设为不参与考核' : '设为参与考核') + '</button></td>' +
          '</tr>';
        }).join('')
      : '<tr><td colspan="8" style="text-align:center;padding:24px;color:#94a3b8;">当前年级与学科在该时间范围内暂无作业</td></tr>';

    const editingItem = scopeEditingQId ? scopeAssignments.find((a) => a.id === scopeEditingQId) : null;
    if (editingItem && editingItem.included) {
      $('scopeQEditor').hidden = false;
      $('scopeQChecks').innerHTML = '<b style="color:#1e293b;">「' + S.escHtml(editingItem.name) + '」排除不参与题目：</b>' +
        SCOPE_Q_OPTIONS.map((q) => {
          const checked = (editingItem.excludedQs || []).includes(q);
          return '<label><input type="checkbox" value="' + S.escHtml(q) + '" ' + (checked ? 'checked' : '') + '><span>' + S.escHtml(q) + '不参与</span></label>';
        }).join('');
    } else {
      $('scopeQEditor').hidden = true;
    }
  }

  /* ---------- 校级 A/B/C/D 学生订正详情看卷弹窗 ---------- */
  let sgvState = { items: [], idx: 0, ver: 'corrected', layout: 'dual', page: 0, fit: 'fit', zoom: 1, rotate: 0, showMarks: true, title: '', grade: 'A', totalCount: 0 };
  function buildSgvMarksSvg(score, markType) {
    if (markType === 2) {
      return '<g fill="none" stroke="#ef4444" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.7">' +
        '<path d="M565 180 L576 192 L598 164"/><path d="M565 480 L576 492 L598 464"/><path d="M565 770 L576 782 L598 754"/></g>';
    }
    return '<g opacity="0.86"><text x="546" y="64" fill="#ef4444" font-size="40" font-weight="800" font-family="Georgia,serif">' + (score || 76) + '</text>' +
      '<path d="M538 74 L612 72 M542 82 L606 80" stroke="#ef4444" stroke-width="3" stroke-linecap="round"/></g>' +
      '<g stroke="#ef4444" stroke-width="5.2" stroke-linecap="round" opacity="0.8"><line x1="245" y1="192" x2="271" y2="218"/><line x1="271" y1="192" x2="245" y2="218"/>' +
      '<line x1="585" y1="115" x2="611" y2="141"/><line x1="611" y1="115" x2="585" y2="141"/>' +
      '<line x1="585" y1="532" x2="611" y2="558"/><line x1="611" y1="532" x2="585" y2="558"/></g>' +
      '<path d="M244 394 L254 405 L274 380 M244 634 L254 645 L274 620 M244 807 L254 818 L274 793" fill="none" stroke="#ef4444" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.72"/>';
  }
  const SGV_SAMPLE_NAMES = ['林知远', '周子涵', '陈思源', '沈清禾', '许明轩', '吴诗语', '赵晨阳', '唐语汐', '顾泽宇', '韩若琳', '陆子墨', '宋欣怡'];
  const SGV_COMMENTS_BY_GRADE = {
    A: ['订正认真，过程完整', '红笔留痕清晰', '思路已纠正，继续保持', '书写规范工整'],
    B: ['思路已纠正，继续保持', '红笔留痕清晰', '主体步骤清晰，个别细节可再规范', ''],
    C: ['漏订部分错题', '订正过程缺失', '订正答案仍有误', '字迹潦草，请规范书写'],
    D: ['订正过程缺失，未看到有效订正', '卷面空白未订正，请尽快补齐', '仅抄写答案无订正过程', '']
  };
  const SGV_HW_BY_SUBJECT = {
    '化学': ['第一章 作业4 化学反应的热效应', '第五章 作业3 不同价态含硫物质的转化', '【通用题卡】化学反应热与键能基础练习'],
    '数学': ['空间向量与立体几何专题训练', '圆锥曲线定义与标准方程作业2', '数列求和与放缩综合练习'],
    '物理': ['电场强度与电势差配套作业', '带电粒子在电场中的运动训练', '恒定电流与欧姆定律作业3'],
    '英语': ['高二英语完形填空与语法填空周练', '阅读理解七选五强化训练', '读后续写微技能订正卷'],
    '语文': ['论述类文本阅读与现代文答题规范', '古诗词鉴赏与默写专项作业', '文言文实词推断与翻译巩固']
  };

  function buildSchoolGradeSamples(mode, scopeKey, grade, totalCount) {
    const allRows = getMergedSchoolRows(true);
    const matchedRows = mode === 'teacher'
      ? allRows.filter((r) => r.name === scopeKey)
      : allRows.filter((r) => r.subject === scopeKey);
    const items = [];

    // 1. 优先汇总真实实时联动班级的同等级学生（含教师最新评阅与评语）
    matchedRows.forEach((r) => {
      if (r.liveClassKey && state.classes[r.liveClassKey]) {
        state.classes[r.liveClassKey].forEach((s) => {
          if (s.status === 'graded' && s.gradeLevel === grade) {
            const latest = s.rounds && s.rounds[s.rounds.length - 1];
            items.push({
              studentName: s.name,
              className: r.name,
              subject: r.subject,
              teacher: r.teacher,
              hwTitle: '第一章 作业4 化学反应的热效应',
              score: typeof s.score === 'number' ? s.score : 75,
              time: S.normalizeTime((latest && latest.time) || '2026-12-08 08:30'),
              grade,
              comment: (latest && latest.comment) || '',
              wrongQuestions: (s.wrongQuestions || []).map((w) => w.q),
              corrImg1: (latest && latest.img) || 'assets/sheet-full-page-1.jpg',
              corrImg2: 'assets/sheet-full-page-2.jpg',
              initImg1: s.initialImg || 'assets/sheet-full-page-1-initial.jpg',
              initImg2: 'assets/sheet-full-page-2-initial.jpg',
              isLive: true
            });
          }
        });
      }
    });

    // 2. 按该单元格真实总份数补齐样本（取消 8 份上限），随后随机打乱排序供抽查
    const targetLen = Math.max(items.length, Number(totalCount) || 0);
    const seedBase = (scopeKey + grade).split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
    const baseRow = matchedRows[0] || { name: schoolActiveGrade + '(1)班', subject: scopeKey, teacher: '任课教师' };
    const hwPool = SGV_HW_BY_SUBJECT[baseRow.subject] || ['配套订正作业卷'];
    const cmtPool = SGV_COMMENTS_BY_GRADE[grade] || [''];
    const scoreRange = { A: [82, 94], B: [74, 86], C: [64, 76], D: [54, 68] }[grade] || [70, 85];

    let k = 0;
    while (items.length < targetLen) {
      const r = matchedRows[k % Math.max(1, matchedRows.length)] || baseRow;
      const stuName = SGV_SAMPLE_NAMES[(seedBase + k * 3) % SGV_SAMPLE_NAMES.length];
      const hwTitle = hwPool[(seedBase + k) % hwPool.length];
      const dayNum = Math.max(1, 28 - (k % 28));
      const hour = String(8 + ((seedBase + k * 2) % 10)).padStart(2, '0');
      const min = String((12 + k * 9) % 58).padStart(2, '0');
      const score = scoreRange[0] + ((seedBase + k * 5) % (scoreRange[1] - scoreRange[0] + 1));
      const cmt = cmtPool[(seedBase + k) % cmtPool.length];
      items.push({
        studentName: stuName,
        className: r.name,
        subject: r.subject,
        teacher: r.teacher,
        hwTitle,
        score,
        time: '2026-12-' + String(dayNum).padStart(2, '0') + ' ' + hour + ':' + min,
        grade,
        comment: cmt,
        wrongQuestions: grade === 'A' ? ['第13题(1)'] : ['第9题', '第13题(1)', '第14题(2)'],
        corrImg1: grade === 'D' ? 'assets/sheet-full-page-1-initial.jpg' : 'assets/sheet-full-page-1.jpg',
        corrImg2: grade === 'D' ? 'assets/sheet-full-page-2-initial.jpg' : 'assets/sheet-full-page-2.jpg',
        initImg1: 'assets/sheet-full-page-1-initial.jpg',
        initImg2: 'assets/sheet-full-page-2-initial.jpg',
        isLive: false
      });
      k += 1;
    }
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = items[i];
      items[i] = items[j];
      items[j] = tmp;
    }
    return {
      title: mode === 'teacher' ? (baseRow.teacher + ' · ' + baseRow.name + '（' + baseRow.subject + '）') : (schoolActiveGrade + ' · ' + scopeKey + '学科'),
      items
    };
  }

  function openSchoolGradeViewer(mode, scopeKey, grade, totalCount) {
    const built = buildSchoolGradeSamples(mode, scopeKey, grade, totalCount);
    if (!built.items.length) {
      toast('暂无该等级学生订正记录');
      return;
    }
    sgvState = {
      items: built.items,
      idx: 0,
      ver: 'corrected',
      layout: 'dual',
      page: 0,
      fit: 'fit',
      zoom: 1,
      rotate: 0,
      showMarks: true,
      title: built.title,
      grade,
      totalCount
    };
    renderSchoolGradeViewer();
    $('schGradeViewerMask').hidden = false;
  }

  function closeSchoolGradeViewer() {
    $('schGradeViewerMask').hidden = true;
  }

  function renderSchoolGradeViewer() {
    const item = sgvState.items[sgvState.idx];
    if (!item) return;
    const gm = S.GRADE_META[sgvState.grade] || { fullLabel: sgvState.grade + '级' };
    const gradeCls = 'g' + sgvState.grade.toLowerCase();

    $('sgvTitle').textContent = sgvState.title;
    const pill = $('sgvGradePill');
    pill.className = 'sgv-grade-pill ' + gradeCls;
    pill.textContent = gm.fullLabel;
    $('sgvHdMeta').textContent = '共 ' + sgvState.items.length + ' 份 · 随机排序';

    document.querySelectorAll('[data-sgv-ver]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-sgv-ver') === sgvState.ver);
    });
    const isCompare = sgvState.ver === 'compare';
    const isDual = !isCompare && sgvState.layout === 'dual';
    const isSingle = !isCompare && sgvState.layout === 'single';

    $('sgvLayoutSeg').classList.toggle('is-muted', isCompare);
    document.querySelectorAll('[data-sgv-layout]').forEach((b) => {
      b.classList.toggle('active', !isCompare && b.getAttribute('data-sgv-layout') === sgvState.layout);
    });

    const mBtn = $('sgvMarksToggle');
    mBtn.classList.toggle('on', sgvState.showMarks);
    mBtn.setAttribute('aria-checked', String(sgvState.showMarks));

    const stage = $('sgvStage');
    stage.classList.toggle('fit-page', sgvState.fit === 'fit');
    stage.classList.toggle('fill-width', sgvState.fit === 'fill');
    $('sgvFitBtn').classList.toggle('active', sgvState.fit === 'fit' && sgvState.zoom === 1);
    $('sgvFillBtn').classList.toggle('active', sgvState.fit === 'fill' && sgvState.zoom === 1);
    $('sgvZoomVal').textContent = sgvState.zoom === 1 ? (sgvState.fit === 'fit' ? '适应' : '撑满') : Math.round(sgvState.zoom * 100) + '%';

    const spread = $('sgvSpread');
    spread.className = 'sgv-spread ' + (isCompare ? 'is-compare' : (isDual ? 'is-dual' : 'is-single'));
    spread.style.transform = 'scale(' + sgvState.zoom + ') rotate(' + sgvState.rotate + 'deg)';

    const showPageArrows = isCompare || isSingle;
    $('sgvPrevPageBtn').hidden = !showPageArrows;
    $('sgvNextPageBtn').hidden = !showPageArrows;
    $('sgvPrevPageBtn').disabled = sgvState.page <= 0;
    $('sgvNextPageBtn').disabled = sgvState.page >= 1;

    const leftSheet = $('sgvSheetLeft');
    const rightSheet = $('sgvSheetRight');
    const leftImg = $('sgvPaperImgLeft');
    const rightImg = $('sgvPaperImgRight');
    const leftMarks = $('sgvMarksLeft');
    const rightMarks = $('sgvMarksRight');

    if (isCompare) {
      const pgNo = sgvState.page + 1;
      const vb = pgNo === 1 ? '0 0 667 1024' : '0 0 667 1044';
      const svgHtml = sgvState.showMarks ? buildSgvMarksSvg(item.score, pgNo) : '';
      leftSheet.hidden = false;
      rightSheet.hidden = false;
      leftImg.src = pgNo === 1 ? item.initImg1 : item.initImg2;
      rightImg.src = pgNo === 1 ? item.corrImg1 : item.corrImg2;
      leftMarks.setAttribute('viewBox', vb);
      rightMarks.setAttribute('viewBox', vb);
      leftMarks.innerHTML = svgHtml;
      rightMarks.innerHTML = svgHtml;
      $('sgvPgnoLeft').textContent = '原卷 · 第 ' + pgNo + ' 页';
      $('sgvPgnoRight').textContent = '订正卷 · 第 ' + pgNo + ' 页';
      $('sgvDockPg').textContent = '对比 · 第 ' + pgNo + '/2 页';
      S.applyCorrStamp($('sgvCorrStampLeft'), pgNo === 1 && Boolean(item.grade), item.grade, item.comment);
      S.applyCorrStamp($('sgvCorrStampRight'), pgNo === 1 && Boolean(item.grade), item.grade, item.comment);
    } else if (isDual) {
      const isCorr = sgvState.ver === 'corrected';
      leftSheet.hidden = false;
      rightSheet.hidden = false;
      leftImg.src = isCorr ? item.corrImg1 : item.initImg1;
      rightImg.src = isCorr ? item.corrImg2 : item.initImg2;
      leftMarks.setAttribute('viewBox', '0 0 667 1024');
      rightMarks.setAttribute('viewBox', '0 0 667 1044');
      leftMarks.innerHTML = sgvState.showMarks ? buildSgvMarksSvg(item.score, 1) : '';
      rightMarks.innerHTML = sgvState.showMarks ? buildSgvMarksSvg(item.score, 2) : '';
      const prefix = isCorr ? '订正卷' : '原卷';
      $('sgvPgnoLeft').textContent = prefix + ' · 第 1 页';
      $('sgvPgnoRight').textContent = prefix + ' · 第 2 页';
      $('sgvDockPg').textContent = '双页 1-2/2';
      S.applyCorrStamp($('sgvCorrStampLeft'), Boolean(item.grade), item.grade, item.comment);
      S.applyCorrStamp($('sgvCorrStampRight'), false);
    } else {
      const isCorr = sgvState.ver === 'corrected';
      const pgNo = sgvState.page + 1;
      const vb = pgNo === 1 ? '0 0 667 1024' : '0 0 667 1044';
      leftSheet.hidden = false;
      rightSheet.hidden = true;
      leftImg.src = isCorr ? (pgNo === 1 ? item.corrImg1 : item.corrImg2) : (pgNo === 1 ? item.initImg1 : item.initImg2);
      leftMarks.setAttribute('viewBox', vb);
      leftMarks.innerHTML = sgvState.showMarks ? buildSgvMarksSvg(item.score, pgNo) : '';
      $('sgvPgnoLeft').textContent = (isCorr ? '订正卷' : '原卷') + ' · 第 ' + pgNo + ' 页';
      $('sgvDockPg').textContent = '第 ' + pgNo + '/2 页';
      S.applyCorrStamp($('sgvCorrStampLeft'), pgNo === 1 && Boolean(item.grade), item.grade, item.comment);
      S.applyCorrStamp($('sgvCorrStampRight'), false);
    }

    $('sgvInfoBody').innerHTML =
      '<div class="sgv-stu-card">' +
        '<div class="sgv-stu-top">' +
          '<span class="sgv-stu-name">' + S.escHtml(item.studentName) + (item.isLive ? '<span class="sgv-live-pill">实时联动</span>' : '') + '</span>' +
          '<span class="sgv-stu-score">原成绩 ' + item.score + ' 分</span>' +
        '</div>' +
        '<div class="sgv-stu-meta">' +
          '<div>班级学科：' + S.escHtml(item.className) + ' · ' + S.escHtml(item.subject) + '</div>' +
          '<div>所属作业：' + S.escHtml(item.hwTitle) + '</div>' +
          '<div>订正提交：' + S.escHtml(item.time) + '</div>' +
        '</div>' +
      '</div>' +
      '<div class="sgv-eval-card">' +
        '<div class="sgv-card-lbl">教师订正评价</div>' +
        '<div class="sgv-eval-row">' +
          '<span class="sgv-grade-pill ' + gradeCls + '">' + S.escHtml(gm.fullLabel) + '</span>' +
          '<span class="sgv-eval-teacher">评阅教师：' + S.escHtml(item.teacher) + '</span>' +
        '</div>' +
        '<div class="sgv-card-lbl" style="margin-top:4px;">教师评语</div>' +
        '<div class="sgv-comment-box ' + (item.comment ? '' : 'empty') + '">' +
          (item.comment ? S.escHtml(item.comment) : '老师未填写评语') +
        '</div>' +
      '</div>' +
      '<div class="sgv-eval-card">' +
        '<div class="sgv-card-lbl">原卷错题（共 ' + item.wrongQuestions.length + ' 题）</div>' +
        '<div class="sgv-wrong-chips">' +
          (item.wrongQuestions.length
            ? item.wrongQuestions.map((q) => '<span class="sgv-wchip">' + S.escHtml(q) + '</span>').join('')
            : '<span style="font-size:12px;color:#94a3b8;">无错题记录</span>') +
        '</div>' +
      '</div>';

    $('sgvNavPos').textContent = (sgvState.idx + 1) + ' / ' + sgvState.items.length;
    $('sgvPrevBtn').disabled = sgvState.idx <= 0;
    $('sgvNextBtn').disabled = sgvState.idx >= sgvState.items.length - 1;
  }

  function syncSpotPresetActive(pctVal) {
    document.querySelectorAll('.spot-preset-btn').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.getAttribute('data-spot-preset')) === Number(pctVal));
    });
  }

  function syncDemoRandomSpotBtn() {
    const btn = $('btnDemoRandomSpot');
    if (!btn) return;
    const on = Boolean(state.enableRandomSpot);
    btn.classList.toggle('is-on', on);
    btn.textContent = on ? '随机抽查：开' : '随机抽查：关';
  }

  function openSpotCfgModal() {
    const pct = Math.round((state.schoolSpotRatio || 1) * 100);
    $('spotRatioInput').value = String(pct);
    $('spotRatioErr').textContent = '';
    syncSpotPresetActive(pct);
    $('spotCfgMask').hidden = false;
    setTimeout(() => { $('spotRatioInput').focus(); $('spotRatioInput').select(); }, 20);
  }

  function closeSpotCfgModal() {
    $('spotCfgMask').hidden = true;
    $('spotRatioErr').textContent = '';
  }

  function saveSpotCfgModal() {
    const raw = $('spotRatioInput').value.trim();
    const num = Number(raw);
    if (!raw || !Number.isInteger(num) || num < 1 || num > 100) {
      $('spotRatioErr').textContent = '请输入 1 到 100 之间的整数百分比';
      $('spotRatioInput').focus();
      return;
    }
    state.schoolSpotRatio = num / 100;
    persist();
    closeSpotCfgModal();
    renderSchoolAll();
    toast('全校抽查比例已保存为 ' + num + '%，并已同步至教师评阅工作台');
  }

  function buildNaturalWeekTrend(startStr, endStr, baseTrend, latestSub, latestSpot) {
    const pad2 = (n) => String(n).padStart(2, '0');
    const parseLocalDate = (str, fallback) => {
      if (!str) return new Date(fallback);
      const d = new Date(str + 'T00:00:00');
      return Number.isNaN(d.getTime()) ? new Date(fallback) : d;
    };
    const startDate = parseLocalDate(startStr, '2026-11-30T00:00:00');
    const endDate = parseLocalDate(endStr, '2026-12-30T00:00:00');
    const from = startDate <= endDate ? startDate : endDate;
    const to = startDate <= endDate ? endDate : startDate;

    // 对齐至各自所在自然周的周一（周一至周日）
    const firstMon = new Date(from);
    firstMon.setDate(firstMon.getDate() - ((firstMon.getDay() + 6) % 7));
    const lastMon = new Date(to);
    lastMon.setDate(lastMon.getDate() - ((lastMon.getDay() + 6) % 7));

    const weeks = [];
    const cur = new Date(firstMon);
    while (cur <= lastMon && weeks.length < 53) {
      const sun = new Date(cur);
      sun.setDate(sun.getDate() + 6);
      const startLbl = pad2(cur.getMonth() + 1) + '/' + pad2(cur.getDate());
      const endLbl = pad2(sun.getMonth() + 1) + '/' + pad2(sun.getDate());
      const isLast = cur.getTime() === lastMon.getTime();
      weeks.push({
        label: isLast ? '本周' : startLbl,
        rangeText: startLbl + '–' + endLbl,
        isLast
      });
      cur.setDate(cur.getDate() + 7);
    }
    if (!weeks.length) {
      weeks.push({ label: '本周', rangeText: pad2(to.getMonth() + 1) + '/' + pad2(to.getDate()), isLast: true });
    }
    const base = Array.isArray(baseTrend) && baseTrend.length
      ? baseTrend
      : [{ submit: latestSub, spot: latestSpot }];
    return weeks.map((w, idx) => {
      if (w.isLast) {
        return { week: w.label, rangeText: w.rangeText, submit: latestSub, spot: latestSpot };
      }
      const distFromEnd = weeks.length - 1 - idx;
      const srcIdx = Math.max(0, Math.min(base.length - 1, base.length - 1 - distFromEnd));
      const src = base[srcIdx];
      const spotVal = typeof src.spot === 'number' ? src.spot : (typeof src.review === 'number' ? src.review : 0);
      return { week: w.label, rangeText: w.rangeText, submit: src.submit, spot: spotVal };
    });
  }

  function renderSchoolAll() {
    const serviceOn = state.schoolCorrectionServiceEnabled !== false;
    $('snavCorrStatsItem').hidden = !serviceOn;
    $('schMainStatsBody').hidden = !serviceOn;
    $('schServiceClosedBanner').hidden = serviceOn;
    if (!serviceOn) return;
    const ratio = state.schoolSpotRatio || 1;
    const ratioPct = Math.round(ratio * 100);
    if ($('schSpotCfgVal')) $('schSpotCfgVal').textContent = String(ratioPct);
    document.querySelectorAll('#schGradeTabs .sch-flat-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-sch-grade') === schoolActiveGrade);
    });
    document.querySelectorAll('#schSubjectTabs .sch-flat-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-sch-subject') === schoolActiveSubject);
    });
    const scopeLabel = schoolActiveSubject === 'all' ? schoolActiveGrade : (schoolActiveGrade + ' · ' + schoolActiveSubject);
    if ($('schSubjectChartTitle')) {
      $('schSubjectChartTitle').textContent = schoolActiveSubject === 'all'
        ? (schoolActiveGrade + '各学科数据对比')
        : (schoolActiveGrade + ' · ' + schoolActiveSubject + '高亮');
    }
    if ($('schTrendChartTitle')) $('schTrendChartTitle').textContent = scopeLabel + '订正闭环趋势';

    const rows = getMergedSchoolRows();
    if ($('schExportBtn')) $('schExportBtn').disabled = rows.length === 0;
    const totalAssignments = rows.reduce((a, r) => a + r.assignments, 0);
    const totalMetAssignments = rows.reduce((a, r) => a + r.metAssignments, 0);
    const totalNeed = rows.reduce((a, r) => a + r.need, 0);
    const totalSub = rows.reduce((a, r) => a + r.submitted, 0);
    const totalRev = rows.reduce((a, r) => a + r.reviewed, 0);
    const totalA = rows.reduce((a, r) => a + r.gradeA, 0);
    const totalB = rows.reduce((a, r) => a + r.gradeB, 0);
    const totalC = rows.reduce((a, r) => a + r.gradeC, 0);
    const totalD = rows.reduce((a, r) => a + r.gradeD, 0);
    const totalUnsub = Math.max(0, totalNeed - totalSub);

    const totalExpectedHw = totalAssignments ? Math.max(totalAssignments, Math.round(totalAssignments / 0.785)) : 0;
    const hwCovValHtml = totalExpectedHw > 0 ? (calcRate1(totalAssignments, totalExpectedHw).toFixed(1) + '<small>%</small>') : '-';
    const hwCovSubTxt = totalExpectedHw > 0 ? ('已开展 ' + totalAssignments.toLocaleString() + ' 份 / 应订正 ' + totalExpectedHw.toLocaleString() + ' 份') : '暂无考核作业';
    const subValHtml = totalNeed > 0 ? (calcRate1(totalSub, totalNeed).toFixed(1) + '<small>%</small>') : '-';
    const subSubTxt = totalNeed > 0 ? ('实订正 ' + totalSub.toLocaleString() + ' 人次 / 应订正 ' + totalNeed.toLocaleString() + ' 人次') : '暂无应订正人次';
    const spotValHtml = totalAssignments > 0 ? (calcRate1(totalMetAssignments, totalAssignments).toFixed(1) + '<small>%</small>') : '-';
    const spotSubTxt = totalAssignments > 0 ? ('达标 ' + totalMetAssignments.toLocaleString() + ' 份 / 开展订正 ' + totalAssignments.toLocaleString() + ' 份') : '暂无已开展订正作业';

    const pctATxt = totalRev > 0 ? (((totalA / totalRev) * 100).toFixed(1) + '%') : '-';
    const pctBTxt = totalRev > 0 ? (((totalB / totalRev) * 100).toFixed(1) + '%') : '-';
    const pctCTxt = totalRev > 0 ? (((totalC / totalRev) * 100).toFixed(1) + '%') : '-';
    const pctDTxt = totalRev > 0 ? (((totalD / totalRev) * 100).toFixed(1) + '%') : '-';
    const unsubSubTxt = totalNeed > 0
      ? ('未交订正占比 ' + ((totalUnsub / totalNeed) * 100).toFixed(1) + '%（' + totalUnsub.toLocaleString() + ' 人次）')
      : '未交订正占比 -';

    $('schKpiGrid').innerHTML =
      '<div class="sch-kpi"><div class="sch-kpi-hd"><span>作业订正覆盖率</span></div><div class="sch-kpi-val">' + hwCovValHtml + '</div><div class="sch-kpi-sub"><span>' + hwCovSubTxt + '</span></div></div>' +
      '<div class="sch-kpi"><div class="sch-kpi-hd"><span>学生订正提交率</span></div><div class="sch-kpi-val">' + subValHtml + '</div><div class="sch-kpi-sub"><span>' + subSubTxt + '</span></div></div>' +
      '<div class="sch-kpi"><div class="sch-kpi-hd"><span>教师抽查达标率</span></div><div class="sch-kpi-val">' + spotValHtml + '</div><div class="sch-kpi-sub"><span>' + spotSubTxt + '</span></div></div>' +
      '<div class="sch-kpi">' +
        '<div class="sch-kpi-hd"><span>订正质量分布</span></div>' +
        '<div class="sch-kpi-grades">' +
          '<div class="skg-item"><span class="skg-lbl">A 级</span><b class="skg-pct ga">' + pctATxt + '</b><span class="skg-cnt">' + totalA + '</span></div>' +
          '<div class="skg-item"><span class="skg-lbl">B 级</span><b class="skg-pct gb">' + pctBTxt + '</b><span class="skg-cnt">' + totalB + '</span></div>' +
          '<div class="skg-item"><span class="skg-lbl">C 级</span><b class="skg-pct gc">' + pctCTxt + '</b><span class="skg-cnt">' + totalC + '</span></div>' +
          '<div class="skg-item gd"><span class="skg-lbl">D 未订正</span><b class="skg-pct gd">' + pctDTxt + '</b><span class="skg-cnt">' + totalD + '</span></div>' +
        '</div>' +
        '<div class="sch-kpi-sub"><span>' + unsubSubTxt + '</span></div>' +
      '</div>';

    const subjectMap = {};
    rows.forEach((r) => {
      if (!subjectMap[r.subject]) subjectMap[r.subject] = { name: r.subject, teachers: new Set(), need: 0, sub: 0, rev: 0, assignments: 0, metAssignments: 0, a: 0, b: 0, c: 0, d: 0 };
      const s = subjectMap[r.subject];
      if (r.reviewed > 0 && r.teacher) s.teachers.add(r.teacher);
      s.need += r.need; s.sub += r.submitted; s.rev += r.reviewed; s.assignments += r.assignments; s.metAssignments += r.metAssignments;
      s.a += r.gradeA; s.b += r.gradeB; s.c += r.gradeC; s.d += r.gradeD;
    });
    const subjectList = Object.values(subjectMap).map((s) => ({
      ...s,
      teacherCount: s.teachers.size,
      submitRate: calcRate1(s.sub, s.need),
      spotRate: calcRate1(s.metAssignments, s.assignments)
    }));

    // 左侧各学科对比条始终展示当前年级全部学科，选中单一学科时高亮该学科方便横向参照
    const gradeAllRows = getMergedSchoolRows(true);
    const barSubjectMap = {};
    gradeAllRows.forEach((r) => {
      if (!barSubjectMap[r.subject]) barSubjectMap[r.subject] = { name: r.subject, need: 0, sub: 0, assignments: 0, metAssignments: 0 };
      const s = barSubjectMap[r.subject];
      s.need += r.need; s.sub += r.submitted; s.assignments += r.assignments; s.metAssignments += r.metAssignments;
    });
    const barSubjectList = Object.values(barSubjectMap).map((s) => ({
      ...s,
      submitRate: calcRateInt(s.sub, s.need),
      spotRate: calcRateInt(s.metAssignments, s.assignments)
    }));

    $('schSubjectBars').innerHTML = barSubjectList.map((s) => {
      const cls = schoolActiveSubject === 'all'
        ? 'ssb-row is-clickable'
        : (schoolActiveSubject === s.name ? 'ssb-row is-clickable is-active' : 'ssb-row is-clickable is-dimmed');
      const subBar = s.submitRate >= 22
        ? '<i style="width:' + s.submitRate + '%"><span class="ssb-bar-val in">' + s.submitRate + '%</span></i>'
        : '<i style="width:' + s.submitRate + '%"></i><span class="ssb-bar-val out p">' + s.submitRate + '%</span>';
      const spotBar = s.spotRate >= 22
        ? '<i style="width:' + s.spotRate + '%"><span class="ssb-bar-val in">' + s.spotRate + '%</span></i>'
        : '<i style="width:' + s.spotRate + '%"></i><span class="ssb-bar-val out g">' + s.spotRate + '%</span>';
      return '<div class="' + cls + '" data-bar-subject="' + s.name + '" title="点击筛选「' + s.name + '」"><span class="ssb-name">' + s.name + '</span><div class="ssb-tracks"><div class="ssb-track p" title="学生订正率：' + s.submitRate + '%">' + subBar + '</div><div class="ssb-track g" title="抽查达标率：' + s.spotRate + '%">' + spotBar + '</div></div></div>';
    }).join('') || '<div class="sch-empty-box">当前筛选条件下暂无订正数据</div>';

    if (rows.length === 0) {
      $('schTrendWrap').innerHTML = '<div class="sch-empty-box">当前筛选条件下暂无订正数据</div>';
    } else {
      const rawTrend = (state.schoolBase.weeklyTrendByGrade && state.schoolBase.weeklyTrendByGrade[schoolActiveGrade]) || state.schoolBase.weeklyTrend || [];
      const trend = buildNaturalWeekTrend(
        $('schStartDate') ? $('schStartDate').value : '',
        $('schEndDate') ? $('schEndDate').value : '',
        rawTrend,
        calcRateInt(totalSub, totalNeed),
        calcRateInt(totalMetAssignments, totalAssignments)
      );
      const topY = 22, botY = 140, plotH = botY - topY;
      const isScrollable = trend.length > 8;
      const plotW = isScrollable ? Math.max(436, trend.length * 64 + 24) : 436;
      const padX = 28;
      const xPos = (i) => (trend.length === 1 ? Math.round(plotW / 2) : Math.round(padX + i * ((plotW - padX * 2) / (trend.length - 1))));
      const yPos = (val) => (botY - (Math.max(0, Math.min(100, val)) / 100) * plotH).toFixed(1);

      const yAxisTicks = [100, 75, 50, 25, 0].map((pct) => {
        const y = yPos(pct);
        return '<text x="36" y="' + (Number(y) + 3.5).toFixed(1) + '" text-anchor="end" font-size="10.5" fill="#8a94ab">' + pct + '%</text>';
      }).join('');
      const gridLines = [100, 75, 50, 25, 0].map((pct) => {
        const y = yPos(pct);
        const isZero = pct === 0;
        return '<line x1="0" y1="' + y + '" x2="' + plotW + '" y2="' + y + '" stroke="' + (isZero ? '#dce2ee' : '#edf1f8') + '"' + (isZero ? '' : ' stroke-dasharray="3 3"') + '/>';
      }).join('');
      const ptsSub = trend.map((d, i) => xPos(i) + ',' + yPos(d.submit)).join(' ');
      const ptsSpot = trend.map((d, i) => xPos(i) + ',' + yPos(d.spot)).join(' ');

      $('schTrendWrap').innerHTML =
        '<div class="sch-trend-shell">' +
          '<div class="sch-trend-yaxis">' +
            '<svg viewBox="0 0 42 172" aria-hidden="true">' +
              yAxisTicks +
              '<line x1="41" y1="' + topY + '" x2="41" y2="' + botY + '" stroke="#dce2ee" stroke-width="1"/>' +
            '</svg>' +
          '</div>' +
          '<div class="sch-trend-scroll" id="schTrendScroll">' +
            '<svg viewBox="0 0 ' + plotW + ' 172" style="width:' + (isScrollable ? (plotW + 'px') : '100%') + '" preserveAspectRatio="' + (isScrollable ? 'xMinYMid meet' : 'none') + '">' +
              gridLines +
              (trend.length > 1 ? '<polyline fill="none" stroke="#6a4df4" stroke-width="2.4" points="' + ptsSub + '"/>' : '') +
              (trend.length > 1 ? '<polyline fill="none" stroke="#20b86a" stroke-width="2.4" stroke-dasharray="5 3" points="' + ptsSpot + '"/>' : '') +
              trend.map((d, i) => {
                const cx = xPos(i);
                const cySub = Number(yPos(d.submit));
                const cySpot = Number(yPos(d.spot));
                const close = Math.abs(d.submit - d.spot) < 12;
                let lblSubY = cySub - 8;
                let lblSpotY = cySpot - 8;
                if (close) {
                  if (d.submit >= d.spot) { lblSubY = cySub - 8; lblSpotY = cySpot + 14; }
                  else { lblSpotY = cySpot - 8; lblSubY = cySub + 14; }
                }
                if (lblSubY < 11) lblSubY = cySub + 14;
                if (lblSpotY < 11) lblSpotY = cySpot + 14;
                const tipHead = d.week + '（' + d.rangeText + '）';
                return '<circle cx="' + cx + '" cy="' + cySub.toFixed(1) + '" r="3.6" fill="#6a4df4"><title>' + tipHead + ' 学生订正率：' + d.submit + '%</title></circle>' +
                  '<circle cx="' + cx + '" cy="' + cySpot.toFixed(1) + '" r="3.3" fill="#20b86a"><title>' + tipHead + ' 抽查达标率：' + d.spot + '%</title></circle>' +
                  '<text x="' + cx + '" y="' + lblSubY.toFixed(1) + '" text-anchor="middle" font-size="10" font-weight="700" fill="#6a4df4">' + d.submit + '%</text>' +
                  '<text x="' + cx + '" y="' + lblSpotY.toFixed(1) + '" text-anchor="middle" font-size="10" font-weight="700" fill="#15803d">' + d.spot + '%</text>' +
                  '<text x="' + cx + '" y="160" text-anchor="middle" font-size="11" fill="#7a869e"><title>' + d.rangeText + '</title>' + d.week + '</text>';
              }).join('') +
            '</svg>' +
          '</div>' +
        '</div>';
      const scrollEl = $('schTrendScroll');
      if (scrollEl && isScrollable) {
        scrollEl.scrollLeft = scrollEl.scrollWidth;
      }
    }

    const head = $('schTableHead');
    const body = $('schTableBody');
    if (schoolActiveTab === 'subject') {
      head.innerHTML = '<tr><th>学科</th>' +
        sortThHtml('评阅教师数', 'teacherCount') +
        sortThHtml('应订正人次', 'need') +
        sortThHtml('实订正人次', 'sub') +
        sortThHtml('学生订正率', 'submitRate') +
        sortThHtml('开展作业数', 'assignments') +
        sortThHtml('达标作业数', 'metAssignments') +
        sortThHtml('抽查达标率', 'spotRate') +
        sortThHtml('已评人次', 'rev') +
        sortThHtml('A级', 'a', 'sch-th-grade ga') +
        sortThHtml('B级', 'b', 'sch-th-grade gb') +
        sortThHtml('C级', 'c', 'sch-th-grade gc') +
        sortThHtml('D级', 'd', 'sch-th-grade gd') +
        '</tr>';
      const list = sortSchoolList(subjectList, 'subject');
      body.innerHTML = list.map((s) =>
        '<tr><td><b>' + s.name + '</b></td><td>' + s.teacherCount + ' 人</td><td>' + s.need + '</td><td><b>' + s.sub + '</b></td><td><b>' + s.submitRate + '%</b></td><td>' + s.assignments + ' 份</td><td>' + s.metAssignments + ' 份</td><td class="' + (s.spotRate < 100 ? 'sch-warn-txt' : '') + '"><b>' + s.spotRate + '%</b></td><td><b>' + s.rev + '</b></td>' + gradeCellsHtml(s.a, s.b, s.c, s.d, 'subject', s.name) + '</tr>'
      ).join('') || '<tr><td colspan="13" style="text-align:center;padding:22px;color:#8a94ab;">暂无学科数据</td></tr>';
    } else {
      head.innerHTML = '<tr><th>教师</th><th>学科 / 班级</th>' +
        sortThHtml('应订正人次', 'need') +
        sortThHtml('实订正人次', 'submitted') +
        sortThHtml('学生订正率', 'submitRate') +
        sortThHtml('开展作业数', 'assignments') +
        sortThHtml('达标作业数', 'metAssignments') +
        sortThHtml('抽查达标率', 'spotRate') +
        sortThHtml('已评人次', 'reviewed') +
        sortThHtml('A级', 'gradeA', 'sch-th-grade ga') +
        sortThHtml('B级', 'gradeB', 'sch-th-grade gb') +
        sortThHtml('C级', 'gradeC', 'sch-th-grade gc') +
        sortThHtml('D级', 'gradeD', 'sch-th-grade gd') +
        '</tr>';
      const list = sortSchoolList(rows, 'teacher');
      body.innerHTML = list.map((r) =>
        '<tr><td><b>' + r.teacher + '</b>' + (r.liveClassKey ? ' <span class="st-tag st-resubmit">实时联动</span>' : '') + '</td><td>' + r.subject + ' · ' + r.name + '</td><td>' + r.need + '</td><td><b>' + r.submitted + '</b></td>' +
        '<td class="' + (r.submitRate < 75 ? 'sch-warn-txt' : '') + '"><b>' + r.submitRate + '%</b></td>' +
        '<td>' + r.assignments + ' 份</td><td>' + r.metAssignments + ' 份</td><td class="' + (r.spotRate < 100 ? 'sch-warn-txt' : '') + '"><b>' + r.spotRate + '%</b></td><td><b>' + r.reviewed + '</b></td>' + gradeCellsHtml(r.gradeA, r.gradeB, r.gradeC, r.gradeD, 'teacher', r.name) + '</tr>'
      ).join('') || '<tr><td colspan="13" style="text-align:center;padding:22px;color:#8a94ab;">暂无教师数据</td></tr>';
    }
  }

  /* ================= 事件绑定 ================= */
  document.querySelectorAll('.demo-tab[data-role-view]').forEach((btn) => btn.addEventListener('click', () => switchRole(btn.getAttribute('data-role-view'))));
  $('subpageFloatClose').addEventListener('click', closeSubpageOverlay);
  $('btnDemoStuEntryScheme').addEventListener('click', () => {
    stuEntryScheme = stuEntryScheme === 'panel-top' ? 'workbook-top' : 'panel-top';
    syncStuEntrySchemeBtn();
    if (stuEntryScheme === 'workbook-top') {
      state.teacherRpTab = 'workbook';
    }
    renderTeacherAll();
    toast(stuEntryScheme === 'panel-top' ? '已切至入口方案 A：右侧面板最上方（跨 Tab 可见）' : '已切至入口方案 B：「作业本」Tab 最上方');
  });
  $('btnDemoRandomSpot').addEventListener('click', () => {
    state.enableRandomSpot = !Boolean(state.enableRandomSpot);
    persist();
    syncDemoRandomSpotBtn();
    toast(state.enableRandomSpot ? '演示开关：已开启评阅页「随机抽查」展示' : '演示开关：已隐藏评阅页「随机抽查」');
  });
  $('btnDemoMoreMenu').addEventListener('click', (e) => {
    e.stopPropagation();
    const open = $('demoMorePop').hidden;
    $('demoMorePop').hidden = !open;
    $('btnDemoMoreMenu').setAttribute('aria-expanded', String(open));
  });
  document.addEventListener('click', (e) => {
    if (!$('demoMorePop').hidden && !$('demoMenuWrap').contains(e.target)) {
      $('demoMorePop').hidden = true;
      $('btnDemoMoreMenu').setAttribute('aria-expanded', 'false');
    }
  });
  $('btnOpenGuide').addEventListener('click', () => {
    $('demoMorePop').hidden = true;
    $('btnDemoMoreMenu').setAttribute('aria-expanded', 'false');
    $('guideMask').hidden = false;
  });
  $('guideClose').addEventListener('click', () => { $('guideMask').hidden = true; });
  $('guideMask').addEventListener('click', (e) => { if (e.target === $('guideMask')) $('guideMask').hidden = true; });

  $('btnResetDemo').addEventListener('click', () => {
    if (scanningTimer) { clearInterval(scanningTimer); scanningTimer = null; }
    if (autoResetTimer) { clearTimeout(autoResetTimer); autoResetTimer = null; }
    state = S.resetState();
    state.activeRole = document.querySelector('.demo-tab.active')?.getAttribute('data-role-view') || 'teacher';
    $('scNonHwMask').hidden = true;
    $('scDetectMask').hidden = true;
    $('scStatePill').className = 'sc-state-pill';
    $('scStateText').textContent = '待扫描…';
    $('scPendingUpload').textContent = '52张待上传';
    $('scIllustration').classList.remove('is-scanning');
    $('scStartBtn').disabled = false;
    $('teacherClassSelect').value = '高二(6)班';
    schoolActiveGrade = '高二';
    schoolActiveSubject = 'all';
    schoolSortByTab = {
      teacher: { key: null, dir: null },
      subject: { key: null, dir: null }
    };
    if ($('schYear')) $('schYear').value = '2025-2026';
    initSchoolDateRange();
    setScannerMode('normal');
    closeAnomalyModal();
    closeSpotCfgModal();
    closeScopeCfgModal();
    closeSchoolGradeViewer();
    hideUnlinkedPop();
    renderTeacherAll();
    renderSchoolAll();
    syncDemoRandomSpotBtn();
    broadcastToEmbeddedFrames();
    toast('已重置全部 V2 演示数据（含独立评阅页）');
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
  $('scDetectCancel').addEventListener('click', () => { $('scDetectMask').hidden = true; });
  $('scDetectOverwrite').addEventListener('click', () => { $('scDetectMask').hidden = true; toast('已按常规重扫覆盖原扫描图'); });
  $('scDetectConvert').addEventListener('click', () => { $('scDetectMask').hidden = true; runCorrectionScanBatch(true); });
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

  // 教师端事件
  $('teacherClassSelect').addEventListener('change', (e) => {
    state.teacherClass = e.target.value;
    persist();
    renderTeacherAll();
  });
  $('btnOpenReviewTab').addEventListener('click', () => openReviewNewTab(''));
  if ($('rpStuReviewBtn')) $('rpStuReviewBtn').addEventListener('click', () => openReviewNewTab('', 'student'));
  if ($('rpStuReviewBtnWb')) $('rpStuReviewBtnWb').addEventListener('click', () => openReviewNewTab('', 'student'));
  $('tbCorrLink').addEventListener('click', () => {
    state.teacherRpTab = 'workbook';
    workbookSubTab = 'correction';
    renderTeacherAll();
  });
  // 脱离 overflow 裁剪的全局 fixed 悬浮提示（覆盖工具条及浮窗内所有带 data-tip 的图标按钮）
  const floatTip = document.createElement('div');
  floatTip.className = 'aw-float-tip';
  floatTip.hidden = true;
  document.body.appendChild(floatTip);
  let activeTipTarget = null;
  function showFloatTip(el) {
    if (!el || el.hidden) return;
    activeTipTarget = el;
    const r = el.getBoundingClientRect();
    floatTip.textContent = el.getAttribute('data-tip') || '处理异常题卡';
    floatTip.hidden = false;
    const halfW = floatTip.offsetWidth / 2;
    const rawLeft = Math.round(r.left + r.width / 2);
    const clampedLeft = Math.max(halfW + 12, Math.min(rawLeft, window.innerWidth - halfW - 12));
    floatTip.style.left = Math.round(clampedLeft) + 'px';
    floatTip.style.top = Math.round(r.top - 8) + 'px';
  }
  function hideFloatTip() { activeTipTarget = null; floatTip.hidden = true; }
  document.addEventListener('mouseover', (e) => {
    const t = e.target.closest('[data-tip]');
    if (t) showFloatTip(t);
    else if (activeTipTarget) hideFloatTip();
  });
  document.addEventListener('focusin', (e) => {
    const t = e.target.closest('[data-tip]');
    if (t) showFloatTip(t);
  });
  document.addEventListener('focusout', () => { if (activeTipTarget) hideFloatTip(); });
  document.addEventListener('scroll', hideFloatTip, true);
  $('tbAnomalyIcon').addEventListener('click', () => { hideFloatTip(); openAnomalyModal(); });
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
      stu.status = 'pending';
      stu.gradeLevel = null;
      stu.rounds.push({ round: (stu.rounds?.length || 0) + 1, time: cur.time + '（无名卷认领）', img: cur.scanImg, gradeLevel: null, comment: '' });
      toast('已将无名卷绑定至「' + stu.name + '」');
      removeAnomalyById(cur.id);
    } else if (e.target.closest('#anomMergeUnnamedBtn')) {
      const stu = S.getScopeStudents(state).find((s) => s.id === cur.studentId);
      if (stu) {
        const un = cur.unnamedInitial;
        stu.score = un.score; stu.initialImg = un.img; stu.wrongQuestions = un.wrongQuestions; stu.status = 'pending'; stu.gradeLevel = null;
        stu.rounds = [{ round: 1, time: cur.time + '（关联无名卷）', img: cur.scanImg, gradeLevel: null, comment: '' }];
      }
      toast('已认领无名卷 #03 至黄子墨，并归档订正卷');
      removeAnomalyById(cur.id);
    } else if (e.target.closest('#anomToInitialBtn')) {
      const stu = S.getScopeStudents(state).find((s) => s.id === cur.studentId);
      if (stu) {
        stu.status = 'unsubmitted'; stu.gradeLevel = null; stu.score = 84; stu.initialImg = cur.scanImg;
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
  $('schYear').addEventListener('change', renderSchoolAll);
  $('schStartDate').addEventListener('change', () => {
    const startEl = $('schStartDate');
    const endEl = $('schEndDate');
    if (!startEl.value) { initSchoolDateRange(); renderSchoolAll(); return; }
    if (endEl.value && startEl.value > endEl.value) {
      endEl.value = startEl.value;
      toast('开始日期晚于截止日期，已自动同步截止日期');
    }
    renderSchoolAll();
  });
  $('schEndDate').addEventListener('change', () => {
    const startEl = $('schStartDate');
    const endEl = $('schEndDate');
    if (!endEl.value) { initSchoolDateRange(); renderSchoolAll(); return; }
    if (startEl.value && endEl.value < startEl.value) {
      startEl.value = endEl.value;
      toast('截止日期早于开始日期，已自动同步开始日期');
    }
    renderSchoolAll();
  });
  document.querySelectorAll('#schGradeTabs .sch-flat-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      schoolActiveGrade = btn.getAttribute('data-sch-grade');
      renderSchoolAll();
    });
  });
  document.querySelectorAll('#schSubjectTabs .sch-flat-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      schoolActiveSubject = btn.getAttribute('data-sch-subject');
      renderSchoolAll();
    });
  });
  $('schScopeCfgBtn').addEventListener('click', openScopeCfgModal);
  $('scopeCfgClose').addEventListener('click', closeScopeCfgModal);
  $('scopeCfgMask').addEventListener('click', (e) => { if (e.target === $('scopeCfgMask')) closeScopeCfgModal(); });
  $('scopeSchoolSearch').addEventListener('input', (e) => {
    const v = e.target.value.trim();
    $('scopeSchoolName').textContent = v || '怀仁市第一中学';
  });
  document.querySelectorAll('#scopeGradeTabs .scope-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      scopeCfgGrade = btn.getAttribute('data-scope-grade');
      scopeEditingQId = null;
      applyScopeLowScanRule();
      renderScopeCfgModal();
    });
  });
  $('scopeSubjectTabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-scope-subject]');
    if (!b) return;
    scopeCfgSubject = b.getAttribute('data-scope-subject');
    scopeEditingQId = null;
    applyScopeLowScanRule();
    renderScopeCfgModal();
  });
  $('scopeLowScanRule').addEventListener('change', () => {
    applyScopeLowScanRule();
    renderScopeCfgModal();
  });
  $('scopeLowScanPct').addEventListener('input', () => {
    if ($('scopeLowScanRule').checked) {
      applyScopeLowScanRule();
      renderScopeCfgModal();
    }
  });
  $('scopeTableBody').addEventListener('click', (e) => {
    const tog = e.target.closest('[data-scope-toggle]');
    if (tog) {
      const item = scopeAssignments.find((a) => a.id === tog.getAttribute('data-scope-toggle'));
      if (item) {
        item.included = !item.included;
        if (!item.included && scopeEditingQId === item.id) scopeEditingQId = null;
        renderScopeCfgModal();
      }
      return;
    }
    const qBtn = e.target.closest('[data-scope-q]');
    if (qBtn) {
      const id = qBtn.getAttribute('data-scope-q');
      scopeEditingQId = scopeEditingQId === id ? null : id;
      renderScopeCfgModal();
    }
  });
  $('scopeQCancelBtn').addEventListener('click', () => {
    scopeEditingQId = null;
    renderScopeCfgModal();
  });
  $('scopeQSaveBtn').addEventListener('click', () => {
    const item = scopeEditingQId ? scopeAssignments.find((a) => a.id === scopeEditingQId) : null;
    if (item) {
      item.excludedQs = Array.from($('scopeQChecks').querySelectorAll('input:checked')).map((el) => el.value);
    }
    scopeEditingQId = null;
    renderScopeCfgModal();
    toast('已更新题目考核范围');
  });
  $('scopeCfgConfirmBtn').addEventListener('click', () => {
    const incCnt = scopeAssignments.filter((a) => a.grade === scopeCfgGrade && a.subject === scopeCfgSubject && a.included).length;
    closeScopeCfgModal();
    toast('已保存考核范围设置（' + scopeCfgGrade + scopeCfgSubject + '共 ' + incCnt + ' 份作业参与考核）');
  });

  // 校级 A/B/C/D 看卷弹窗事件（支持双页、原卷/订正卷对比、批阅痕迹与缩放）
  $('sgvCloseBtn').addEventListener('click', closeSchoolGradeViewer);
  $('schGradeViewerMask').addEventListener('click', (e) => { if (e.target === $('schGradeViewerMask')) closeSchoolGradeViewer(); });
  document.querySelectorAll('[data-sgv-ver]').forEach((b) => {
    b.addEventListener('click', () => {
      sgvState.ver = b.getAttribute('data-sgv-ver');
      renderSchoolGradeViewer();
    });
  });
  document.querySelectorAll('[data-sgv-layout]').forEach((b) => {
    b.addEventListener('click', () => {
      sgvState.layout = b.getAttribute('data-sgv-layout');
      if (sgvState.ver === 'compare') sgvState.ver = 'corrected';
      renderSchoolGradeViewer();
    });
  });
  $('sgvMarksToggle').addEventListener('click', () => {
    sgvState.showMarks = !sgvState.showMarks;
    renderSchoolGradeViewer();
  });
  $('sgvPrevPageBtn').addEventListener('click', () => {
    if (sgvState.page > 0) { sgvState.page -= 1; renderSchoolGradeViewer(); }
  });
  $('sgvNextPageBtn').addEventListener('click', () => {
    if (sgvState.page < 1) { sgvState.page += 1; renderSchoolGradeViewer(); }
  });
  $('sgvFitBtn').addEventListener('click', () => { sgvState.fit = 'fit'; sgvState.zoom = 1; sgvState.rotate = 0; renderSchoolGradeViewer(); });
  $('sgvFillBtn').addEventListener('click', () => { sgvState.fit = 'fill'; sgvState.zoom = 1; sgvState.rotate = 0; renderSchoolGradeViewer(); });
  $('sgvZoomIn').addEventListener('click', () => { sgvState.fit = 'fill'; sgvState.zoom = Math.min(2, +(sgvState.zoom + 0.15).toFixed(2)); renderSchoolGradeViewer(); });
  $('sgvZoomOut').addEventListener('click', () => { sgvState.fit = 'fill'; sgvState.zoom = Math.max(0.55, +(sgvState.zoom - 0.15).toFixed(2)); renderSchoolGradeViewer(); });
  $('sgvResetViewBtn').addEventListener('click', () => { sgvState.fit = 'fit'; sgvState.zoom = 1; sgvState.rotate = 0; renderSchoolGradeViewer(); });
  $('sgvPrevBtn').addEventListener('click', () => {
    if (sgvState.idx > 0) { sgvState.idx -= 1; sgvState.page = 0; renderSchoolGradeViewer(); }
  });
  $('sgvNextBtn').addEventListener('click', () => {
    if (sgvState.idx < sgvState.items.length - 1) { sgvState.idx += 1; sgvState.page = 0; renderSchoolGradeViewer(); }
  });

  $('schSpotCfgBtn').addEventListener('click', openSpotCfgModal);
  $('schGoAdminBtn').addEventListener('click', () => { persist(); window.location.href = 'admin.html'; });
  $('spotCfgClose').addEventListener('click', closeSpotCfgModal);
  $('spotCfgCancel').addEventListener('click', closeSpotCfgModal);
  $('spotCfgSaveBtn').addEventListener('click', saveSpotCfgModal);
  $('spotCfgMask').addEventListener('click', (e) => { if (e.target === $('spotCfgMask')) closeSpotCfgModal(); });
  $('spotRatioInput').addEventListener('input', () => {
    $('spotRatioErr').textContent = '';
    syncSpotPresetActive($('spotRatioInput').value.trim());
  });
  $('spotRatioInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); saveSpotCfgModal(); }
  });
  document.querySelectorAll('.spot-preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const val = btn.getAttribute('data-spot-preset');
      $('spotRatioInput').value = val;
      $('spotRatioErr').textContent = '';
      syncSpotPresetActive(val);
    });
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
    const gradeLink = e.target.closest('[data-sch-grade-view]');
    if (gradeLink) {
      const parts = gradeLink.getAttribute('data-sch-grade-view').split('|');
      const totalCnt = Number(gradeLink.getAttribute('data-sch-grade-total')) || 0;
      openSchoolGradeViewer(parts[0], parts[1], parts[2], totalCnt);
      return;
    }
    const sortTh = e.target.closest('[data-sch-sort]');
    if (sortTh) {
      toggleSchoolSort(sortTh.getAttribute('data-sch-sort'));
      return;
    }
    const barSub = e.target.closest('[data-bar-subject]');
    if (barSub) {
      const sub = barSub.getAttribute('data-bar-subject');
      schoolActiveSubject = schoolActiveSubject === sub ? 'all' : sub;
      renderSchoolAll();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!$('subpageMask').hidden) { closeSubpageOverlay(); return; }
      closeAnomalyModal();
      closeSpotCfgModal();
      closeScopeCfgModal();
      closeSchoolGradeViewer();
      hideUnlinkedPop();
      $('guideMask').hidden = true;
      $('scStatMask').hidden = true;
      $('scDetectMask').hidden = true;
      $('scNonHwMask').hidden = true;
    } else if (!$('schGradeViewerMask').hidden) {
      if (e.key === 'ArrowLeft' && sgvState.idx > 0) {
        sgvState.idx -= 1; sgvState.page = 0; renderSchoolGradeViewer();
      } else if (e.key === 'ArrowRight' && sgvState.idx < sgvState.items.length - 1) {
        sgvState.idx += 1; sgvState.page = 0; renderSchoolGradeViewer();
      }
    }
  });
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-demo-toast]');
    if (el) toast(el.getAttribute('data-demo-toast'));
  });

  // 初始化（默认展示教师端；扫描仪端默认预置方案 2「左侧独立作业订正入口」，可随时切回方案 1 对比）
  function getProtoState() {
    if (!$('anomalyMask').hidden) return 'teacher-anomaly';
    if (!$('scopeCfgMask').hidden) return 'school-scope';
    if (!$('spotCfgMask').hidden) return 'school-spot';
    if (!$('schGradeViewerMask').hidden) return 'school-viewer';
    if (state.activeRole === 'school') return 'school';
    if (state.activeRole === 'teacher' && state.teacherRpTab === 'workbook' && workbookSubTab === 'correction') {
      return 'teacher-correction';
    }
    return 'default';
  }

  function syncProtoState() {
    document.documentElement.dataset.protoState = getProtoState();
  }

  function enterProtoState(stateId) {
    const valid = new Set([
      'default', 'teacher-correction', 'teacher-anomaly',
      'school', 'school-scope', 'school-spot', 'school-viewer'
    ]);
    if (!valid.has(stateId)) throw new Error('未知页面状态: ' + stateId);
    closeSubpageOverlay();
    closeAnomalyModal();
    closeSpotCfgModal();
    closeScopeCfgModal();
    closeSchoolGradeViewer();
    hideUnlinkedPop();
    $('guideMask').hidden = true;
    $('scStatMask').hidden = true;
    $('scDetectMask').hidden = true;
    $('scNonHwMask').hidden = true;

    if (stateId === 'default') {
      state.teacherRpTab = 'report';
      switchRole('teacher');
    } else if (stateId === 'teacher-correction') {
      state.teacherRpTab = 'workbook';
      workbookSubTab = 'correction';
      switchRole('teacher');
    } else if (stateId === 'teacher-anomaly') {
      state.activeAssignmentScope = 'course';
      state.teacherClass = '高二(6)班';
      switchRole('teacher');
      openAnomalyModal();
    } else if (stateId === 'school') {
      switchRole('school');
    } else if (stateId === 'school-scope') {
      switchRole('school');
      openScopeCfgModal();
    } else if (stateId === 'school-spot') {
      switchRole('school');
      openSpotCfgModal();
    } else if (stateId === 'school-viewer') {
      schoolActiveGrade = '高二';
      schoolActiveSubject = 'all';
      switchRole('school');
      openSchoolGradeViewer('teacher', '高二(6)班', 'A', 150);
    }
    syncProtoState();
  }

  window.PrototypeBridge = { enter: enterProtoState, getState: getProtoState };
  document.addEventListener('click', () => setTimeout(syncProtoState, 0), true);
  document.addEventListener('keydown', () => setTimeout(syncProtoState, 0), true);

  initSchoolDateRange();
  state.scannerMode = 'correction';
  setScannerLayout('standalone');
  const initRoleParam = new URLSearchParams(window.location.search).get('role');
  if (['scanner', 'teacher', 'student', 'mobile', 'school', 'admin'].includes(initRoleParam)) {
    switchRole(initRoleParam);
  } else {
    renderTeacherAll();
    renderSchoolAll();
    updateGlobalBadges();
  }
  syncStuEntrySchemeBtn();
  syncDemoRandomSpotBtn();
  syncProtoState();
})();
