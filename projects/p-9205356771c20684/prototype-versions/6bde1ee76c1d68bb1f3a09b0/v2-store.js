/* =========================================================
   V2 跨标签页共享数据层（v2.html <-> review.html 实时同步）
   沿用度学改版「新开页 + postMessage + localStorage 兜底」机制
   ========================================================= */
(function () {
  const STORE_KEY = 'duxue.correction.v2.state.v3';

  function loadState() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.classes && parsed.unlinkedAssignments && parsed.anomaliesByScope) {
          return parsed;
        }
      }
    } catch (e) { /* ignore storage parse issues */ }
    const fresh = window.DEMO_DATA_FACTORY();
    saveState(fresh, true);
    return fresh;
  }

  function saveState(state, silent) {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
    } catch (e) { /* ignore quota issues */ }
    if (!silent) {
      try {
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage({ type: 'duxue-corr-v2-sync', state: state }, '*');
        }
      } catch (e) { /* ignore cross-origin */ }
    }
  }

  function resetState() {
    const fresh = window.DEMO_DATA_FACTORY();
    saveState(fresh, false);
    return fresh;
  }

  function escHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getScopeKey(state) {
    return state.activeAssignmentScope === 'course'
      ? ('course:' + state.teacherClass)
      : state.activeAssignmentScope;
  }

  function getActiveUnlinked(state) {
    if (!state.activeAssignmentScope || !state.activeAssignmentScope.startsWith('unlinked:')) return null;
    const uid = state.activeAssignmentScope.slice('unlinked:'.length);
    return state.unlinkedAssignments.find((u) => u.id === uid) || null;
  }

  function getScopeStudents(state, clsName) {
    if (clsName) return state.classes[clsName] || [];
    const u = getActiveUnlinked(state);
    if (u) return u.students;
    return state.classes[state.teacherClass] || [];
  }

  function getScopeAnomalies(state) {
    return state.anomaliesByScope[getScopeKey(state)] || [];
  }

  function computeClassStats(students) {
    const submittedFirst = students.filter((s) => s.status !== 'missing').length;
    const missingFirst = students.filter((s) => s.status === 'missing').length;
    const scored = students.filter((s) => typeof s.score === 'number');
    const avgScore = scored.length ? (scored.reduce((a, b) => a + b.score, 0) / scored.length).toFixed(1) : '--';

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

  function buildReminderText(state) {
    const activeU = getActiveUnlinked(state);
    const students = getScopeStudents(state);
    const unsub = students.filter((s) => s.status === 'unsubmitted');
    const rej = students.filter((s) => s.status === 'rejected');
    const hwName = activeU ? activeU.title : '第一章 作业4 化学反应的热效应';
    const scopeLabel = activeU ? activeU.classesText : state.teacherClass;
    return {
      title: scopeLabel + ' · 订正催交与重订名单',
      text:
        '【化学作业订正提醒 · ' + scopeLabel + '】\n' +
        '作业：《' + hwName + '》\n\n' +
        '一、尚未提交订正（' + unsub.length + '人）：\n' +
        (unsub.length ? unsub.map((s) => '· ' + s.name + '（错 ' + s.wrongQuestions.length + ' 题）').join('\n') : '· 全部已提交') + '\n\n' +
        '二、已打回需重订（' + rej.length + '人）：\n' +
        (rej.length ? rej.map((s) => '· ' + s.name + '：' + (s.rounds[s.rounds.length - 1]?.comment || '请补充订正')).join('\n') : '· 暂无打回') + '\n\n' +
        '请相关同学使用红笔在原答题卡上完成订正后，于今日晚自习前交课代表统一二次扫描。'
    };
  }

  window.V2Store = {
    STORE_KEY,
    loadState,
    saveState,
    resetState,
    escHtml,
    getScopeKey,
    getActiveUnlinked,
    getScopeStudents,
    getScopeAnomalies,
    computeClassStats,
    statusMeta,
    buildReminderText
  };
})();
