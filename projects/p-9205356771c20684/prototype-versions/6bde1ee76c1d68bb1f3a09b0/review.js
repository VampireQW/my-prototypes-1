/* =========================================================
   独立全屏三栏「作业订正审阅工作台」(review.js)
   - P3 极简顶栏（无 Logo / 无催交消息）
   - 中栏整卷无白边完整居中适配 + 撑满宽度/缩放/拖拽
   - 右栏横向精简错题号 + 最新订正时间（悬浮看历史 + 打回重订标记）
   ========================================================= */
(function () {
  const S = window.V2Store;
  const $ = (id) => document.getElementById(id);

  const qs = new URLSearchParams(window.location.search);
  let state = S.loadState();
  if (qs.get('scope')) state.activeAssignmentScope = qs.get('scope');
  if (qs.get('cls')) state.teacherClass = qs.get('cls');

  let filterStatus = 'all';
  let searchKw = '';
  let selectedBatchIds = [];
  let activeAnomId = null;

  const ui = {
    studentId: qs.get('student') || '',
    roundIndex: 0,
    imgMode: 'corrected', // corrected | compare
    fitMode: 'fit',       // fit（默认优先完整显示整图） | fill（横向撑满）
    holdingOriginal: false,
    zoom: 1,
    rotate: 0,
    activeWrongIdx: -1,
    grade: '订正合格',
    rejectQuestions: []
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
      toast('已同步最新订正扫描数据');
    }
  });

  function shortQLabel(qText) {
    return String(qText || '').replace(/^第/, '').replace(/题/, '');
  }

  function getOrderedStudents() {
    // 严格按教师审阅关注优先级排序：待审阅（已重订/已提交）→ 已打回 → 已通过 → 未订正 → 满分
    const order = { resubmit: 0, pending: 1, rejected: 2, passed: 3, unsubmitted: 4, exempt: 5, missing: 6 };
    const kw = searchKw.trim();
    return S.getScopeStudents(state)
      .filter((s) => {
        if (s.status === 'missing') return false;
        if (filterStatus === 'all' && s.status === 'exempt') return false;
        if (filterStatus === 'pending' && s.status !== 'pending' && s.status !== 'resubmit') return false;
        if (filterStatus !== 'all' && filterStatus !== 'pending' && s.status !== filterStatus) return false;
        if (kw && !s.name.includes(kw) && !s.code.includes(kw)) return false;
        return true;
      })
      .sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9));
  }

  function renderStuRowHtml(s, validBatch) {
    const meta = S.statusMeta(s.status);
    const canBatch = s.status === 'pending' || s.status === 'resubmit';
    const latest = s.rounds && s.rounds[s.rounds.length - 1];
    const isMuted = s.status === 'unsubmitted' || s.status === 'exempt';
    const scoreTxt = typeof s.score === 'number' ? s.score + ' 分' : '未交';
    const wrongTxt = s.status === 'exempt' ? '满分无需订正' : ('错' + s.wrongQuestions.length + '题');
    const timeTxt = latest ? latest.time : '';
    return (
      '<div class="rw-stu-row ' + (s.id === ui.studentId ? 'active ' : '') + (isMuted ? 'muted' : '') + '" data-stu-id="' + s.id + '">' +
        (canBatch ? '<input type="checkbox" class="rw-stu-check" data-batch-id="' + s.id + '" ' + (validBatch.includes(s.id) ? 'checked' : '') + '>' : '') +
        '<div class="rw-stu-info">' +
          '<div class="rw-stu-line1"><span class="rw-stu-name">' + S.escHtml(s.name) + '</span><span class="st-tag ' + meta.cls + '">' + meta.label + '</span></div>' +
          '<div class="rw-stu-line2"><span>' + scoreTxt + ' · ' + wrongTxt + '</span>' + (timeTxt ? '<span>' + S.escHtml(timeTxt) + '</span>' : '') + '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function selectStudent(stuId) {
    const stu = S.getScopeStudents(state).find((s) => s.id === stuId);
    if (!stu) return;
    ui.studentId = stu.id;
    ui.roundIndex = Math.max(0, (stu.rounds?.length || 1) - 1);
    ui.holdingOriginal = false;
    ui.fitMode = 'fit';
    ui.zoom = 1;
    ui.rotate = 0;
    ui.activeWrongIdx = -1;
    ui.grade = stu.grade || '订正合格';
    ui.rejectQuestions = [];
    $('rvRejectPanel').hidden = true;
    $('rvHighlightBox').hidden = true;
    $('rvViewport').scrollTo({ top: 0, left: 0 });
    renderAll();
  }

  function renderAll() {
    const activeU = S.getActiveUnlinked(state);
    const allStudents = S.getScopeStudents(state);
    const stats = S.computeClassStats(allStudents);
    const anomalies = S.getScopeAnomalies(state);

    const hwTitle = activeU ? activeU.title : '第一章 作业4 化学反应的热效应';
    const clsLabel = activeU ? activeU.classesText : state.teacherClass;
    $('rwHwTitle').textContent = '作业订正审阅 · ' + hwTitle;
    $('rwClsChip').textContent = clsLabel;
    document.title = '作业订正审阅 · ' + hwTitle;

    $('rwSummaryInline').innerHTML =
      '<span>订正进度<b class="purple">' + stats.submittedCorr + '/' + stats.need + '</b>（' + stats.submitRate + '%）</span>' +
      '<span>待审阅<b class="amber">' + stats.pending + '</b></span>' +
      '<span>已打回<b class="red">' + stats.rejected + '</b></span>' +
      '<span>已通过<b class="green">' + stats.passed + '</b></span>' +
      '<span>未订正<b>' + stats.unsubmitted + '</b></span>';

    $('rwAnomBtn').hidden = anomalies.length === 0;
    $('rwAnomBtnTxt').textContent = anomalies.length + ' 异常';

    // 左栏筛选胶囊：严格按「全部 → 待审阅 → 已打回 → 已通过 → 未订正（→ 满分，有才显示）」排序
    const filters = [
      { id: 'all', label: '全部', cnt: stats.need },
      { id: 'pending', label: '待审阅', cnt: stats.pending, extraCls: 'is-pending' },
      { id: 'rejected', label: '已打回', cnt: stats.rejected, extraCls: 'is-rejected' },
      { id: 'passed', label: '已通过', cnt: stats.passed },
      { id: 'unsubmitted', label: '未订正', cnt: stats.unsubmitted }
    ];
    if (stats.exempt > 0 || filterStatus === 'exempt') {
      filters.push({ id: 'exempt', label: '满分', cnt: stats.exempt });
    }
    $('rwFilterGrid').innerHTML = filters.map((f) => {
      const cls = ['rw-fpill'];
      if (filterStatus === f.id) cls.push('active');
      if (f.extraCls && f.cnt > 0) cls.push(f.extraCls);
      if (f.id !== 'all' && f.cnt === 0) cls.push('is-zero');
      return '<button type="button" class="' + cls.join(' ') + '" data-rw-filter="' + f.id + '"><span>' + f.label + '</span><span class="rw-fcnt">' + f.cnt + '</span></button>';
    }).join('');

    const list = getOrderedStudents();
    if (!ui.studentId || !allStudents.some((s) => s.id === ui.studentId)) {
      const firstSub = list[0];
      if (firstSub) {
        ui.studentId = firstSub.id;
        ui.roundIndex = Math.max(0, (firstSub.rounds?.length || 1) - 1);
      }
    }

    const validBatch = selectedBatchIds.filter((id) => {
      const s = list.find((x) => x.id === id);
      return s && (s.status === 'pending' || s.status === 'resubmit');
    });
    selectedBatchIds = validBatch;
    $('rwBatchStrip').hidden = validBatch.length === 0;
    $('rwBatchCount').textContent = String(validBatch.length);

    if (!list.length) {
      $('rwStuList').innerHTML = '<div class="rw-empty-notice">当前筛选下无学生</div>';
    } else if (filterStatus === 'all') {
      const groups = [
        { key: 'pending', label: '待审阅（已提交）', dot: 'pending', items: list.filter((s) => s.status === 'resubmit' || s.status === 'pending') },
        { key: 'rejected', label: '已打回', dot: 'rejected', items: list.filter((s) => s.status === 'rejected') },
        { key: 'passed', label: '已通过', dot: 'passed', items: list.filter((s) => s.status === 'passed') },
        { key: 'unsubmitted', label: '未订正', dot: 'unsubmitted', items: list.filter((s) => s.status === 'unsubmitted') }
      ].filter((g) => g.items.length > 0);

      $('rwStuList').innerHTML = groups.map((g) => {
        const allPendingChecked = g.key === 'pending' && g.items.length > 0 && g.items.every((s) => validBatch.includes(s.id));
        const actionBtn = g.key === 'pending' && g.items.length > 1
          ? '<button type="button" class="rw-group-all-btn" data-batch-toggle-all="1">' + (allPendingChecked ? '取消全选' : '全选待审') + '</button>'
          : '';
        return (
          '<div class="rw-group-hd">' +
            '<span class="rw-group-title"><span class="rw-group-dot ' + g.dot + '"></span><span>' + g.label + '</span><span class="rw-group-cnt">' + g.items.length + '</span></span>' +
            actionBtn +
          '</div>' +
          g.items.map((s) => renderStuRowHtml(s, validBatch)).join('')
        );
      }).join('');
    } else {
      const allPendingChecked = filterStatus === 'pending' && list.length > 0 && list.every((s) => validBatch.includes(s.id));
      const pendingBar = filterStatus === 'pending' && list.length > 1
        ? '<div class="rw-group-hd"><span class="rw-group-title"><span class="rw-group-dot pending"></span><span>待审阅（已提交）</span><span class="rw-group-cnt">' + list.length + '</span></span><button type="button" class="rw-group-all-btn" data-batch-toggle-all="1">' + (allPendingChecked ? '取消全选' : '全选待审') + '</button></div>'
        : '';
      $('rwStuList').innerHTML = pendingBar + list.map((s) => renderStuRowHtml(s, validBatch)).join('');
    }

    renderCenterAndRight(list);
  }

  function renderCenterAndRight(list) {
    const stu = S.getScopeStudents(state).find((s) => s.id === ui.studentId);
    if (!stu) return;

    const listIdx = list.findIndex((s) => s.id === stu.id);
    $('rwPosTxt').textContent = (listIdx >= 0 ? (listIdx + 1) : 1) + ' / ' + Math.max(list.length, 1);
    $('rwPrevBtn').disabled = listIdx <= 0;
    $('rwNextBtn').disabled = listIdx < 0 || listIdx >= list.length - 1;

    const meta = S.statusMeta(stu.status);
    $('rwStuName').textContent = stu.name;
    $('rwStuStatusTag').textContent = meta.label;
    $('rwStuStatusTag').className = 'st-tag ' + meta.cls;
    $('rwStuSub').textContent = '学号 ' + stu.code + ' · 初扫 ' + stu.score + ' 分 · 错 ' + stu.wrongQuestions.length + ' 题';

    const hasRounds = stu.rounds && stu.rounds.length > 0;
    const round = hasRounds ? (stu.rounds[ui.roundIndex] || stu.rounds[stu.rounds.length - 1]) : null;
    const isHistoryRound = hasRounds && ui.roundIndex < stu.rounds.length - 1;

    // 视图模式与无白边整卷适配
    const isCompare = ui.imgMode === 'compare' && hasRounds;
    $('rvSingleStage').hidden = isCompare;
    $('rvCompareStage').hidden = !isCompare;
    document.querySelectorAll('.rv-mode-btn[data-img-mode]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-img-mode') === (isCompare ? 'compare' : 'corrected'));
    });

    const singleStage = $('rvSingleStage');
    singleStage.classList.toggle('fit-page', ui.fitMode === 'fit');
    singleStage.classList.toggle('fill-width', ui.fitMode === 'fill');
    $('rvFitPageBtn').classList.toggle('active', ui.fitMode === 'fit' && ui.zoom === 1);
    $('rvFillWidthBtn').classList.toggle('active', ui.fitMode === 'fill' && ui.zoom === 1);

    const showingInitial = ui.holdingOriginal || !hasRounds;
    $('rvMainImg').src = showingInitial ? stu.initialImg : round.img;

    // 仅在特殊态（按住看初扫 / 未交 / 回看历史轮次）浮显轻胶囊，平时零遮挡零白边
    const floatPill = $('rwFloatPill');
    if (ui.holdingOriginal) {
      floatPill.hidden = false;
      floatPill.className = 'rw-float-pill initial';
      floatPill.textContent = '原卷';
    } else if (!hasRounds) {
      floatPill.hidden = false;
      floatPill.className = 'rw-float-pill initial';
      floatPill.textContent = stu.status === 'exempt' ? '满分' : '未订正 · 当前为原卷';
    } else if (isHistoryRound) {
      floatPill.hidden = false;
      floatPill.className = 'rw-float-pill';
      floatPill.textContent = '第 ' + round.round + ' 轮历史记录';
    } else {
      floatPill.hidden = true;
    }

    if (hasRounds) {
      $('rvCompareInitialImg').src = stu.initialImg;
      $('rvCompareCorrectedImg').src = round.img;
    }

    $('rvZoomVal').textContent = ui.zoom === 1 ? (ui.fitMode === 'fit' ? '整页' : '撑满') : Math.round(ui.zoom * 100) + '%';
    $('rvImgWrap').style.transform = 'scale(' + ui.zoom + ') rotate(' + ui.rotate + 'deg)';

    // 右侧控制区显示状态
    $('rwEmptyNotice').hidden = hasRounds;
    $('rvTimelineSection').hidden = !hasRounds;
    $('rvEvalSection').hidden = !hasRounds;
    $('rwFooter').hidden = !hasRounds;
    if (!hasRounds) {
      $('rvRejectPanel').hidden = true;
      $('rwEmptyNotice').textContent = stu.status === 'exempt' ? '满分，无需订正' : '暂未提交订正';
    }

    // 右侧初扫错题：只列紧凑横向题号芯片
    $('rvWrongSection').hidden = stu.wrongQuestions.length === 0;
    $('rvWrongChips').innerHTML = stu.wrongQuestions.map((wq, i) =>
      '<button type="button" class="rw-q-chip ' + (ui.activeWrongIdx === i ? 'active' : '') + '" data-anchor-idx="' + i + '" title="' + S.escHtml(wq.q + '：' + wq.reason) + '">' + S.escHtml(shortQLabel(wq.q)) + '</button>'
    ).join('');

    // 右侧订正记录：优先只展示最新时间 + 打回重订标记 + 悬浮看历史
    if (hasRounds) {
      const latestRound = stu.rounds[stu.rounds.length - 1];
      const hasRejectHistory = stu.rounds.some((r) => r.status === 'rejected') || stu.rounds.length > 1;
      $('rwLatestTime').textContent = latestRound.time;

      // 去重：当顶行状态标签已显示「已重订 / 已打回」时，仅补充“第N轮”标记，不再重复打两个“重订”标签
      const reworkTag = $('rwReworkTag');
      if (hasRejectHistory && latestRound.round > 1) {
        reworkTag.hidden = false;
        reworkTag.className = 'rw-rework-tag resubmit';
        reworkTag.textContent = '第' + latestRound.round + '轮';
      } else {
        reworkTag.hidden = true;
      }

      // 悬浮历史记录按钮（有历史或多轮、或曾有评语/打回记录时显示）
      const showHist = stu.rounds.length > 1 || Boolean(latestRound.comment);
      $('rwHistWrap').hidden = !showHist;
      $('rwHistBtn').textContent = '历史 (' + stu.rounds.length + ')';

      $('rvTimeline').innerHTML = stu.rounds.slice().reverse().map((r) => {
        const origIdx = stu.rounds.indexOf(r);
        const stTxt = r.status === 'passed' ? '已通过' : r.status === 'rejected' ? '已打回' : '已提交';
        const stCls = r.status === 'passed' ? 'st-passed' : r.status === 'rejected' ? 'st-rejected' : 'st-pending';
        return (
          '<div class="rv-tl-item ' + (origIdx === ui.roundIndex ? 'active' : '') + '" data-round-idx="' + origIdx + '">' +
            '<div class="rv-tl-top"><span>第 ' + r.round + ' 轮 · ' + S.escHtml(r.time) + '</span><span class="st-tag ' + stCls + '">' + stTxt + '</span></div>' +
            '<div class="rv-tl-note">' + (r.comment ? S.escHtml(r.comment) : '已归档订正整卷') + '</div>' +
          '</div>'
        );
      }).join('');

      document.querySelectorAll('.rv-grade-opt').forEach((b) => b.classList.toggle('active', b.getAttribute('data-grade') === ui.grade));
      $('rvCommentInput').value = round.status === 'passed' ? (round.comment || '') : '';
      $('rvPassBtn').textContent = isHistoryRound ? '通过最新第 ' + stu.rounds.length + ' 轮' : '通过订正';
      $('rvRejectQChips').innerHTML = stu.wrongQuestions.map((wq) =>
        '<button type="button" class="rv-rq-chip ' + (ui.rejectQuestions.includes(wq.q) ? 'selected' : '') + '" data-rq="' + wq.q + '">' + S.escHtml(shortQLabel(wq.q)) + '</button>'
      ).join('');
    }
  }

  function highlightQuestionBox(qIdx) {
    const stu = S.getScopeStudents(state).find((s) => s.id === ui.studentId);
    if (!stu || !stu.wrongQuestions[qIdx]) return;

    // 再次点击同一题号则取消红框
    if (ui.activeWrongIdx === qIdx && !$('rvHighlightBox').hidden) {
      ui.activeWrongIdx = -1;
      $('rvHighlightBox').hidden = true;
      renderCenterAndRight(getOrderedStudents());
      return;
    }

    ui.activeWrongIdx = qIdx;
    if (ui.imgMode === 'compare') ui.imgMode = 'corrected';
    // 切到撑满宽度（可滚动视图）并归零旋转，确保题目清晰且百分比坐标与滚动轴完全一致
    if (ui.fitMode === 'fit') {
      ui.fitMode = 'fill';
      ui.zoom = 1;
    }
    ui.rotate = 0;
    renderCenterAndRight(getOrderedStudents());

    const wq = stu.wrongQuestions[qIdx];
    const box = $('rvHighlightBox');
    box.hidden = false;
    box.style.top = wq.box.top + '%';
    box.style.left = wq.box.left + '%';
    box.style.width = wq.box.width + '%';
    box.style.height = wq.box.height + '%';
    $('rvHlTag').textContent = wq.q;
    box.classList.remove('pulse');
    void box.offsetWidth;
    box.classList.add('pulse');

    // 直接基于整卷容器几何尺寸 + 题目百分比坐标计算精确居中位置（不受 CSS 过渡干扰）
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

      const targetTop = boxTopInContent - (vpRect.height - boxH) / 2;
      const targetLeft = boxLeftInContent - (vpRect.width - boxW) / 2;

      vp.scrollTo({
        top: Math.max(0, Math.round(targetTop)),
        left: Math.max(0, Math.round(targetLeft)),
        behavior: 'smooth'
      });
    };

    const img = $('rvMainImg');
    if (img && !img.complete) {
      img.addEventListener('load', () => requestAnimationFrame(scrollBoxToCenter), { once: true });
    } else {
      requestAnimationFrame(scrollBoxToCenter);
    }
  }

  function stepStudent(delta) {
    const list = getOrderedStudents();
    const idx = list.findIndex((s) => s.id === ui.studentId);
    const target = list[idx + delta];
    if (target) selectStudent(target.id);
  }

  function advanceAfterAction(curId) {
    if (!$('rvAutoNext').checked) return;
    const list = getOrderedStudents();
    const nextPending = list.find((s) => s.id !== curId && (s.status === 'pending' || s.status === 'resubmit'));
    if (nextPending) selectStudent(nextPending.id);
    else toast('当前已提交订正均已处理完毕，数据已同步作业详情页');
  }

  function handlePass() {
    const stu = S.getScopeStudents(state).find((s) => s.id === ui.studentId);
    if (!stu || !stu.rounds.length) return;
    const latest = stu.rounds[stu.rounds.length - 1];
    const cmt = $('rvCommentInput').value.trim() || '订正合格，已确认原卷订正痕迹。';
    stu.status = 'passed'; stu.grade = ui.grade;
    latest.status = 'passed'; latest.grade = ui.grade; latest.comment = cmt;
    persist();
    renderAll();
    toast('已通过「' + stu.name + '」的订正');
    advanceAfterAction(stu.id);
  }

  function handleReject() {
    const reasons = Array.from(document.querySelectorAll('#rvRejectReasons input:checked')).map((i) => i.value);
    if (!reasons.length) { toast('请至少勾选一项打回原因'); return; }
    const stu = S.getScopeStudents(state).find((s) => s.id === ui.studentId);
    if (!stu || !stu.rounds.length) return;
    const latest = stu.rounds[stu.rounds.length - 1];
    const note = $('rvRejectNote').value.trim();
    const prefix = ui.rejectQuestions.length ? ('[' + ui.rejectQuestions.join('、') + '] ') : '';
    const msg = prefix + reasons.join('、') + (note ? '；' + note : '');

    stu.status = 'rejected';
    latest.status = 'rejected'; latest.rejectReasons = reasons; latest.rejectQuestions = ui.rejectQuestions.slice(); latest.comment = msg;
    document.querySelectorAll('#rvRejectReasons input').forEach((i) => { i.checked = false; });
    $('rvRejectNote').value = '';
    $('rvRejectPanel').hidden = true;
    persist();
    renderAll();
    toast('已打回「' + stu.name + '」重订');
    advanceAfterAction(stu.id);
  }

  /* ================= 异常卷处理弹窗 ================= */
  function openAnomalyModal() {
    const list = S.getScopeAnomalies(state);
    if (!list.length) { toast('当前作业已无待处理异常卷'); return; }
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
    else { closeAnomalyModal(); toast('异常卷已全部处理完毕'); }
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
        .sort((a, b) => ({ unsubmitted: 0, rejected: 1, pending: 2, resubmit: 2, passed: 3 }[a.status] ?? 9) - ({ unsubmitted: 0, rejected: 1, pending: 2, resubmit: 2, passed: 3 }[b.status] ?? 9));
      detail.innerHTML =
        '<div class="anom-explain"><b>异常说明：</b>' + S.escHtml(cur.reason) + '</div>' +
        '<div class="anom-imgs-grid"><div class="anom-img-box"><div class="anom-img-cap corr">二次扫描订正整卷原图</div><div class="anom-img-scroll"><img src="' + cur.scanImg + '" alt="异常订正卷"></div></div></div>' +
        '<div class="anom-action-box"><div class="anom-action-title">选择归属学生并归档</div><div class="anom-bind-row">' +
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

  /* ================= 事件绑定 ================= */
  $('rwSearchInput').addEventListener('input', (e) => { searchKw = e.target.value; renderAll(); });
  $('rwFilterGrid').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-rw-filter]');
    if (!btn) return;
    filterStatus = btn.getAttribute('data-rw-filter');
    selectedBatchIds = [];
    const list = getOrderedStudents();
    if (list.length && !list.some((s) => s.id === ui.studentId)) {
      selectStudent(list[0].id);
    } else {
      renderAll();
    }
  });

  $('rwStuList').addEventListener('click', (e) => {
    const toggleAll = e.target.closest('[data-batch-toggle-all]');
    if (toggleAll) {
      e.stopPropagation();
      const pendingIds = getOrderedStudents()
        .filter((s) => s.status === 'pending' || s.status === 'resubmit')
        .map((s) => s.id);
      const allSelected = pendingIds.length > 0 && pendingIds.every((id) => selectedBatchIds.includes(id));
      selectedBatchIds = allSelected ? [] : pendingIds;
      renderAll();
      return;
    }
    const chk = e.target.closest('[data-batch-id]');
    if (chk) {
      e.stopPropagation();
      const id = chk.getAttribute('data-batch-id');
      if (chk.checked) { if (!selectedBatchIds.includes(id)) selectedBatchIds.push(id); }
      else selectedBatchIds = selectedBatchIds.filter((x) => x !== id);
      renderAll();
      return;
    }
    const row = e.target.closest('[data-stu-id]');
    if (row) selectStudent(row.getAttribute('data-stu-id'));
  });

  $('rwBatchPassBtn').addEventListener('click', () => {
    const all = S.getScopeStudents(state);
    let cnt = 0;
    selectedBatchIds.forEach((id) => {
      const s = all.find((x) => x.id === id);
      if (s && (s.status === 'pending' || s.status === 'resubmit')) {
        s.status = 'passed'; s.grade = '订正合格';
        const latest = s.rounds[s.rounds.length - 1];
        if (latest) { latest.status = 'passed'; latest.grade = '订正合格'; latest.comment = '批量确认订正合格'; }
        cnt += 1;
      }
    });
    selectedBatchIds = [];
    persist();
    renderAll();
    toast('已批量通过 ' + cnt + ' 名学生订正');
  });
  $('rwBatchClearBtn').addEventListener('click', () => { selectedBatchIds = []; renderAll(); });

  $('rwPrevBtn').addEventListener('click', () => stepStudent(-1));
  $('rwNextBtn').addEventListener('click', () => stepStudent(1));
  $('rwAnomBtn').addEventListener('click', openAnomalyModal);
  $('rwClosePageBtn').addEventListener('click', () => {
    if (window.opener && !window.opener.closed) window.close();
    else window.location.href = 'v2.html';
  });

  // 影像查看控制（适应整页 / 撑满宽度 / 缩放 / 旋转）
  document.querySelectorAll('.rv-mode-btn[data-img-mode]').forEach((b) => {
    b.addEventListener('click', () => { ui.imgMode = b.getAttribute('data-img-mode'); renderCenterAndRight(getOrderedStudents()); });
  });
  const holdBtn = $('rvHoldOriginalBtn');
  const startHold = () => { ui.imgMode = 'corrected'; ui.holdingOriginal = true; holdBtn.classList.add('active'); renderCenterAndRight(getOrderedStudents()); };
  const endHold = () => { if (!ui.holdingOriginal) return; ui.holdingOriginal = false; holdBtn.classList.remove('active'); renderCenterAndRight(getOrderedStudents()); };
  holdBtn.addEventListener('mousedown', startHold);
  holdBtn.addEventListener('touchstart', startHold, { passive: true });
  window.addEventListener('mouseup', endHold);
  window.addEventListener('touchend', endHold);

  $('rvFitPageBtn').addEventListener('click', () => { ui.fitMode = 'fit'; ui.zoom = 1; ui.rotate = 0; renderCenterAndRight(getOrderedStudents()); });
  $('rvFillWidthBtn').addEventListener('click', () => { ui.fitMode = 'fill'; ui.zoom = 1; ui.rotate = 0; renderCenterAndRight(getOrderedStudents()); });
  $('rvZoomIn').addEventListener('click', () => { ui.fitMode = 'fill'; ui.zoom = Math.min(1.8, +(ui.zoom + 0.15).toFixed(2)); renderCenterAndRight(getOrderedStudents()); });
  $('rvZoomOut').addEventListener('click', () => { ui.zoom = Math.max(0.7, +(ui.zoom - 0.15).toFixed(2)); renderCenterAndRight(getOrderedStudents()); });
  $('rvRotate').addEventListener('click', () => { ui.rotate = (ui.rotate + 90) % 360; renderCenterAndRight(getOrderedStudents()); });
  $('rvResetView').addEventListener('click', () => {
    ui.fitMode = 'fit'; ui.zoom = 1; ui.rotate = 0; ui.activeWrongIdx = -1;
    $('rvHighlightBox').hidden = true;
    renderCenterAndRight(getOrderedStudents());
  });

  // 鼠标拖拽平移
  (function initPan() {
    const vp = $('rvViewport');
    let pan = false, sx = 0, sy = 0, sl = 0, st = 0;
    vp.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || ui.imgMode === 'compare') return;
      pan = true; sx = e.clientX; sy = e.clientY; sl = vp.scrollLeft; st = vp.scrollTop; vp.classList.add('dragging');
    });
    window.addEventListener('mousemove', (e) => { if (!pan) return; vp.scrollLeft = sl - (e.clientX - sx); vp.scrollTop = st - (e.clientY - sy); });
    window.addEventListener('mouseup', () => { pan = false; vp.classList.remove('dragging'); });
  })();

  document.addEventListener('click', (e) => {
    const anchor = e.target.closest('[data-anchor-idx]');
    if (anchor) { highlightQuestionBox(Number(anchor.getAttribute('data-anchor-idx'))); return; }
    const tl = e.target.closest('[data-round-idx]');
    if (tl) { ui.roundIndex = Number(tl.getAttribute('data-round-idx')); renderCenterAndRight(getOrderedStudents()); return; }
    const grade = e.target.closest('.rv-grade-opt');
    if (grade) { ui.grade = grade.getAttribute('data-grade'); document.querySelectorAll('.rv-grade-opt').forEach((b) => b.classList.toggle('active', b === grade)); return; }
    const qtag = e.target.closest('.rv-qtag');
    if (qtag) { const box = $('rvCommentInput'); const v = qtag.textContent.trim(); box.value = box.value ? (box.value.includes(v) ? box.value : box.value + '；' + v) : v; return; }
    const rq = e.target.closest('[data-rq]');
    if (rq) {
      const q = rq.getAttribute('data-rq');
      ui.rejectQuestions = ui.rejectQuestions.includes(q) ? ui.rejectQuestions.filter((x) => x !== q) : ui.rejectQuestions.concat(q);
      rq.classList.toggle('selected');
    }
  });

  $('rvOpenRejectBtn').addEventListener('click', () => { $('rvRejectPanel').hidden = false; $('rvRejectPanel').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); });
  $('rvRejectCancel').addEventListener('click', () => { $('rvRejectPanel').hidden = true; });
  $('rvPassBtn').addEventListener('click', handlePass);
  $('rvConfirmRejectBtn').addEventListener('click', handleReject);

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
      toast('已绑定至「' + stu.name + '」');
      removeAnomaly(cur.id);
    } else if (e.target.closest('#anomMergeUnnamedBtn')) {
      const stu = S.getScopeStudents(state).find((s) => s.id === cur.studentId);
      if (stu) {
        const un = cur.unnamedInitial;
        stu.score = un.score; stu.initialImg = un.img; stu.wrongQuestions = un.wrongQuestions; stu.status = 'pending';
        stu.rounds = [{ round: 1, time: cur.time + '（关联无名卷）', img: cur.scanImg, status: 'pending', comment: '' }];
      }
      toast('已认领无名卷 #03 并归档订正整卷');
      removeAnomaly(cur.id);
    } else if (e.target.closest('#anomToInitialBtn')) {
      const stu = S.getScopeStudents(state).find((s) => s.id === cur.studentId);
      if (stu) {
        stu.status = 'unsubmitted'; stu.score = 84; stu.initialImg = cur.scanImg;
        stu.wrongQuestions = [{ q: '第13题(1)', reason: '补交初扫：方程式系数有误', box: { top: 6, left: 51, width: 48, height: 13 } }];
      }
      toast('已转为初扫补交');
      removeAnomaly(cur.id);
    } else if (e.target.closest('#anomDoIgnoreBtn')) {
      toast('已作废并移出该异常卷');
      removeAnomaly(cur.id);
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeAnomalyModal();
    if (document.activeElement.tagName !== 'TEXTAREA' && document.activeElement.tagName !== 'INPUT') {
      if (e.key === 'ArrowLeft') stepStudent(-1);
      if (e.key === 'ArrowRight') stepStudent(1);
    }
  });

  renderAll();
})();
