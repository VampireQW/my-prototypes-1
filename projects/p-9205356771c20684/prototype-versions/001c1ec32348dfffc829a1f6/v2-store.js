/* =========================================================
   V2 跨标签页共享数据层（最终版：A/B/C/D 一键定级 + 校级抽查比例）
   ========================================================= */
(function () {
  const STORE_KEY = 'duxue.correction.v2.state.final2';

  const QUICK_COMMENTS = [
    { text: '订正认真，过程完整', tone: 'pos' },
    { text: '红笔留痕清晰', tone: 'pos' },
    { text: '思路已纠正，继续保持', tone: 'pos' },
    { text: '书写规范工整', tone: 'pos' },
    { text: '漏订部分错题', tone: 'neg' },
    { text: '订正过程缺失', tone: 'neg' },
    { text: '订正答案仍有误', tone: 'neg' },
    { text: '字迹潦草，请规范书写', tone: 'neg' }
  ];

  const GRADE_META = {
    A: { level: 'A', label: 'A', fullLabel: 'A · 全部订正', desc: '全部订正了', cls: 'st-grade-a', color: '#16a34a' },
    B: { level: 'B', label: 'B', fullLabel: 'B · 大部分订正', desc: '大部分订正了', cls: 'st-grade-b', color: '#2563eb' },
    C: { level: 'C', label: 'C', fullLabel: 'C · 小部分订正', desc: '小部分订正了', cls: 'st-grade-c', color: '#d97706' },
    D: { level: 'D', label: 'D', fullLabel: 'D · 未订正', desc: '未订正', cls: 'st-grade-d', color: '#dc2626' }
  };

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function formatNowExact() {
    const d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  // 将旧缓存中的相对时间统一规范为具体日期时间（YYYY-MM-DD HH:mm）
  function normalizeTime(str) {
    if (!str) return '';
    let s = String(str).trim();
    if (/^刚刚（[^）]*）/.test(s)) s = s.replace(/^刚刚（[^）]*）/, '2026-12-08 10:15');
    else if (/^刚刚/.test(s)) s = s.replace(/^刚刚/, '2026-12-08 10:15');
    else if (/^(今日|今天)\s+/.test(s)) s = s.replace(/^(今日|今天)\s+/, '2026-12-08 ');
    else if (/^(昨日|昨天)\s+/.test(s)) s = s.replace(/^(昨日|昨天)\s+/, '2026-12-07 ');
    else if (/^前日\s+/.test(s)) s = s.replace(/^前日\s+/, '2026-12-06 ');
    else if (/^\d{2}-\d{2}\s+\d{1,2}:\d{2}/.test(s)) s = '2026-' + s;
    return s;
  }

  function migrateStateTimestamps(parsed) {
    if (!parsed) return;
    const fixStus = (list) => {
      if (!Array.isArray(list)) return;
      list.forEach((stu) => {
        if (Array.isArray(stu.rounds)) {
          stu.rounds.forEach((r) => { if (r && r.time) r.time = normalizeTime(r.time); });
        }
      });
    };
    if (Array.isArray(parsed.scannerBatches)) {
      parsed.scannerBatches.forEach((b) => { if (b && b.time) b.time = normalizeTime(b.time); });
    }
    if (parsed.classes) {
      Object.values(parsed.classes).forEach(fixStus);
    }
    if (Array.isArray(parsed.unlinkedAssignments)) {
      parsed.unlinkedAssignments.forEach((u) => {
        if (u && u.time) u.time = normalizeTime(u.time);
        fixStus(u && u.students);
        if (u && u.studentsByClass) Object.values(u.studentsByClass).forEach(fixStus);
      });
    }
    if (Array.isArray(parsed.historyAssignments)) {
      parsed.historyAssignments.forEach((h) => {
        if (h && h.time) h.time = normalizeTime(h.time);
        if (h && h.studentsByClass) Object.values(h.studentsByClass).forEach(fixStus);
      });
    }
    if (parsed.anomaliesByScope) {
      Object.values(parsed.anomaliesByScope).forEach((arr) => {
        if (Array.isArray(arr)) arr.forEach((a) => { if (a && a.time) a.time = normalizeTime(a.time); });
      });
    }
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.classes && parsed.unlinkedAssignments && parsed.anomaliesByScope && typeof parsed.schoolSpotRatio === 'number') {
          migrateStateTimestamps(parsed);
          // 一次性升级旧缓存至完整班级人数（每班 24–35 人）与未加入作业分班切换数据结构
          if (!parsed._richRosterV2 && window.DEMO_DATA_FACTORY) {
            const fresh = window.DEMO_DATA_FACTORY();
            parsed.classes = fresh.classes;
            parsed.unlinkedAssignments = fresh.unlinkedAssignments;
            parsed.anomaliesByScope = fresh.anomaliesByScope;
            parsed.schoolBase = fresh.schoolBase;
            parsed._u2AnomV1 = true;
            parsed._richRosterV2 = true;
            parsed._spotDefault100V3 = true;
            parsed._u3PresetDoneV4 = true;
            parsed.schoolSpotRatio = 1;
            parsed.historyAssignments = fresh.historyAssignments;
            saveState(parsed, true);
          } else if (!parsed._spotDefault100V3 && window.DEMO_DATA_FACTORY) {
            const fresh = window.DEMO_DATA_FACTORY();
            parsed.schoolSpotRatio = 1;
            parsed.historyAssignments = fresh.historyAssignments;
            // 同步补齐未加入课程作业的校级考核标记，并升级 u3 预置为 100% 已评达标态
            if (Array.isArray(parsed.unlinkedAssignments)) {
              parsed.unlinkedAssignments.forEach((u) => {
                if (typeof u.inSchoolScope !== 'boolean') u.inSchoolScope = u.id !== 'u2';
              });
              const freshU3 = fresh.unlinkedAssignments && fresh.unlinkedAssignments.find((u) => u.id === 'u3');
              const curU3 = parsed.unlinkedAssignments.find((u) => u.id === 'u3');
              if (freshU3 && curU3) curU3.students = freshU3.students;
            }
            parsed._spotDefault100V3 = true;
            parsed._u3PresetDoneV4 = true;
            if (typeof parsed.enableRandomSpot !== 'boolean') parsed.enableRandomSpot = false;
            saveState(parsed, true);
          } else if (!parsed._u3PresetDoneV4 && window.DEMO_DATA_FACTORY) {
            const fresh = window.DEMO_DATA_FACTORY();
            const freshU3 = fresh.unlinkedAssignments && fresh.unlinkedAssignments.find((u) => u.id === 'u3');
            const curU3 = Array.isArray(parsed.unlinkedAssignments) && parsed.unlinkedAssignments.find((u) => u.id === 'u3');
            if (freshU3 && curU3) curU3.students = freshU3.students;
            parsed._u3PresetDoneV4 = true;
            saveState(parsed, true);
          }
          if (typeof parsed.enableRandomSpot !== 'boolean') parsed.enableRandomSpot = false;
          if (typeof parsed.schoolCorrectionServiceEnabled !== 'boolean') parsed.schoolCorrectionServiceEnabled = true;
          return parsed;
        }
      }
    } catch (e) { /* ignore storage parse issues */ }
    const fresh = window.DEMO_DATA_FACTORY();
    fresh._richRosterV2 = true;
    fresh._spotDefault100V3 = true;
    fresh._u3PresetDoneV4 = true;
    if (typeof fresh.schoolCorrectionServiceEnabled !== 'boolean') fresh.schoolCorrectionServiceEnabled = true;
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
      try {
        if (window.parent && window.parent !== window) {
          window.parent.postMessage({ type: 'duxue-corr-v2-sync', state: state }, '*');
        }
      } catch (e) { /* ignore cross-origin */ }
    }
  }

  function resetState() {
    const fresh = window.DEMO_DATA_FACTORY();
    fresh._richRosterV2 = true;
    fresh._spotDefault100V3 = true;
    fresh._u3PresetDoneV4 = true;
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

  function getScopeClassList(state) {
    const u = getActiveUnlinked(state);
    if (u) {
      if (Array.isArray(u.classes) && u.classes.length) return u.classes;
      if (u.studentsByClass) return Object.keys(u.studentsByClass);
      return [u.classesText || '高二(6)班'];
    }
    return Object.keys(state.classes || {});
  }

  function getActiveClassForScope(state) {
    const list = getScopeClassList(state);
    if (list.includes(state.teacherClass)) return state.teacherClass;
    return list[0] || state.teacherClass || '高二(6)班';
  }

  function getUnlinkedStudents(u, clsName) {
    if (!u) return [];
    if (u.studentsByClass) {
      if (clsName && u.studentsByClass[clsName]) return u.studentsByClass[clsName];
      const firstKey = Object.keys(u.studentsByClass)[0];
      return u.studentsByClass[firstKey] || [];
    }
    return u.students || [];
  }

  function getScopeKey(state) {
    const u = getActiveUnlinked(state);
    if (u) {
      const clsList = getScopeClassList(state);
      if (clsList.length > 1) return 'unlinked:' + u.id + ':' + getActiveClassForScope(state);
      return 'unlinked:' + u.id;
    }
    return 'course:' + getActiveClassForScope(state);
  }

  function getActiveUnlinked(state) {
    if (!state.activeAssignmentScope || !state.activeAssignmentScope.startsWith('unlinked:')) return null;
    const uid = state.activeAssignmentScope.slice('unlinked:'.length);
    return state.unlinkedAssignments.find((u) => u.id === uid) || null;
  }

  function getScopeStudents(state, clsName) {
    const u = getActiveUnlinked(state);
    if (u) return getUnlinkedStudents(u, clsName || getActiveClassForScope(state));
    const targetCls = clsName || getActiveClassForScope(state);
    return state.classes[targetCls] || [];
  }

  function getUnlinkedAnomalies(state, u, clsName) {
    if (!u) return [];
    const clsList = Array.isArray(u.classes) && u.classes.length ? u.classes : (u.studentsByClass ? Object.keys(u.studentsByClass) : [u.classesText]);
    if (clsList.length > 1) {
      if (clsName) return state.anomaliesByScope['unlinked:' + u.id + ':' + clsName] || [];
      return clsList.reduce((acc, c) => acc.concat(state.anomaliesByScope['unlinked:' + u.id + ':' + c] || []), []);
    }
    return state.anomaliesByScope['unlinked:' + u.id] || [];
  }

  function getScopeAnomalies(state) {
    return state.anomaliesByScope[getScopeKey(state)] || [];
  }

  function isSubmittedCorr(s) {
    return s && (s.status === 'pending' || s.status === 'graded');
  }

  // 稳定抽查计算：按学校管理员配置比例计算应评份数（默认 100%）
  function getSpotCheckIds(students, ratio) {
    const r = typeof ratio === 'number' && ratio > 0 ? ratio : 1;
    const submitted = students.filter(isSubmittedCorr);
    if (!submitted.length) return [];
    if (r >= 1) return submitted.map((s) => s.id);
    const ratioPct = Math.round(r * 100);
    const target = ratioPct >= 100
      ? submitted.length
      : Math.max(1, Math.floor((submitted.length * ratioPct + 99) / 100));
    // 用学生 ID 做稳定哈希排序，保证刷新页面或定级后抽查名单不乱跳
    const hash = (str) => {
      let h = 2166136261;
      for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return h >>> 0;
    };
    return submitted
      .slice()
      .sort((a, b) => hash(a.id) - hash(b.id))
      .slice(0, target)
      .map((s) => s.id);
  }

  function computeClassStats(students, spotRatio) {
    const ratio = typeof spotRatio === 'number' && spotRatio > 0 ? spotRatio : 1;
    const submittedFirst = students.filter((s) => s.status !== 'missing').length;
    const missingFirst = students.filter((s) => s.status === 'missing').length;
    const scored = students.filter((s) => typeof s.score === 'number');
    const avgScore = scored.length ? (scored.reduce((a, b) => a + b.score, 0) / scored.length).toFixed(1) : '--';

    const needList = students.filter((s) => s.status !== 'exempt' && s.status !== 'missing');
    const submittedList = needList.filter(isSubmittedCorr);
    const pendingList = needList.filter((s) => s.status === 'pending');
    const gradedList = needList.filter((s) => s.status === 'graded');
    const unsubmittedList = needList.filter((s) => s.status === 'unsubmitted');
    const exemptList = students.filter((s) => s.status === 'exempt');

    const gradeA = gradedList.filter((s) => s.gradeLevel === 'A').length;
    const gradeB = gradedList.filter((s) => s.gradeLevel === 'B').length;
    const gradeC = gradedList.filter((s) => s.gradeLevel === 'C').length;
    const gradeD = gradedList.filter((s) => s.gradeLevel === 'D').length;

    const spotIds = getSpotCheckIds(students, ratio);
    const spotTotal = spotIds.length;
    // 去重累加口径：无论随机抽查还是逐份检查，只要评的是不同学生即累加进达标数
    const spotDone = gradedList.length;
    const spotMet = spotTotal === 0 || spotDone >= spotTotal;
    const targetMet = submittedList.length > 0 && spotDone >= spotTotal;
    const spotRate = spotTotal ? Math.min(100, Math.round((spotDone / spotTotal) * 100)) : 100;

    return {
      submittedFirst,
      missingFirst,
      avgScore,
      need: needList.length,
      submittedCorr: submittedList.length,
      pending: pendingList.length,
      graded: gradedList.length,
      reviewedCorr: gradedList.length,
      gradeA,
      gradeB,
      gradeC,
      gradeD,
      unsubmitted: unsubmittedList.length,
      exempt: exemptList.length,
      spotTotal,
      spotDone,
      spotMet,
      targetMet,
      spotRate,
      submitRate: needList.length ? Math.round((submittedList.length / needList.length) * 100) : 100,
      reviewRate: submittedList.length ? Math.floor((gradedList.length * 100) / submittedList.length) : 0
    };
  }

  function statusMeta(sOrStatus, gradeLevel) {
    const st = typeof sOrStatus === 'object' && sOrStatus ? sOrStatus.status : sOrStatus;
    const gl = typeof sOrStatus === 'object' && sOrStatus ? sOrStatus.gradeLevel : gradeLevel;
    if (st === 'graded' && gl && GRADE_META[gl]) {
      return { label: GRADE_META[gl].fullLabel, short: gl, cls: GRADE_META[gl].cls, desc: GRADE_META[gl].desc };
    }
    const map = {
      pending: { label: '未评', short: '未评', cls: 'st-pending', desc: '已交订正' },
      unsubmitted: { label: '未交', short: '未交', cls: 'st-unsubmitted', desc: '未交订正' },
      exempt: { label: '满分', short: '满分', cls: 'st-exempt', desc: '满分无需订正' },
      missing: { label: '缺交', short: '缺交', cls: 'st-exempt', desc: '初扫未交' }
    };
    return map[st] || { label: st || '', short: st || '', cls: 'st-unsubmitted', desc: '' };
  }

  function getQuickComments(state) {
    if (state && Array.isArray(state.quickComments)) {
      return state.quickComments;
    }
    const copy = QUICK_COMMENTS.map((c) => ({ text: c.text, tone: c.tone }));
    if (state) state.quickComments = copy;
    return copy;
  }

  function buildCorrStampHtml(gradeLevel, comment) {
    if (gradeLevel === 'pending') {
      return '<span class="cps-text">已订正</span>';
    }
    if (!gradeLevel || !GRADE_META[gradeLevel]) return '';
    const cmt = String(comment || '').trim();
    const text = cmt ? ('订正 ' + escHtml(gradeLevel) + '，评语：' + escHtml(cmt)) : ('订正 ' + escHtml(gradeLevel));
    return '<span class="cps-text">' + text + '</span>';
  }

  function applyCorrStamp(el, show, gradeLevel, comment, extraClass) {
    if (!el) return;
    const html = show ? buildCorrStampHtml(gradeLevel, comment) : '';
    if (!html) {
      el.hidden = true;
      el.innerHTML = '';
      return;
    }
    el.className = 'corr-paper-stamp' + (extraClass ? (' ' + extraClass) : '') + ' grade-' + String(gradeLevel).toLowerCase();
    el.innerHTML = html;
    el.hidden = false;
  }

  // 获取某班级全部跨作业列表（用于「按学生评阅」模式，直接引用底层真实记录）
  function getAllAssignmentsForClass(state, clsName) {
    const targetCls = clsName || (state && state.teacherClass) || '高二(6)班';
    const list = [];
    if (state && state.classes && Array.isArray(state.classes[targetCls])) {
      list.push({
        hwId: 'course',
        scopeType: 'course',
        title: '第一章 作业4 化学反应的热效应',
        time: '2026-12-08 09:42',
        daysAgo: 0,
        inSchoolScope: true,
        students: state.classes[targetCls]
      });
    }
    if (state && Array.isArray(state.unlinkedAssignments)) {
      state.unlinkedAssignments.forEach((u) => {
        const clsList = Array.isArray(u.classes) && u.classes.length ? u.classes : [u.classesText];
        if (!clsList.includes(targetCls)) return;
        const stus = getUnlinkedStudents(u, targetCls);
        const daysAgo = u.id === 'u1' ? 0 : (u.id === 'u2' ? 1 : (u.id === 'u3' ? 18 : 20));
        list.push({
          hwId: 'unlinked:' + u.id,
          scopeType: 'unlinked',
          unlinkedId: u.id,
          title: u.title,
          time: u.time || '2026-12-07 18:00',
          daysAgo,
          inSchoolScope: typeof u.inSchoolScope === 'boolean' ? u.inSchoolScope : u.id !== 'u2',
          students: stus
        });
      });
    }
    if (state && Array.isArray(state.historyAssignments)) {
      state.historyAssignments.forEach((h) => {
        const stus = h.studentsByClass && h.studentsByClass[targetCls];
        if (!Array.isArray(stus)) return;
        list.push({
          hwId: 'history:' + h.id,
          scopeType: 'history',
          title: h.title,
          time: h.time || '2026-12-01 18:00',
          daysAgo: typeof h.daysAgo === 'number' ? h.daysAgo : 7,
          inSchoolScope: h.inSchoolScope !== false,
          students: stus
        });
      });
    }
    return list;
  }

  // 按学生聚合跨作业订正清单（按方案 A 返回每份作业的实时校级抽查进度）
  function getStudentReviewCatalog(state, clsName, rangeKey) {
    const targetCls = clsName || (state && state.teacherClass) || '高二(6)班';
    const maxDays = rangeKey === '7d' ? 7 : (rangeKey === 'term' ? 180 : 30);
    const ratio = (state && typeof state.schoolSpotRatio === 'number' && state.schoolSpotRatio > 0) ? state.schoolSpotRatio : 1;
    const assignments = getAllAssignmentsForClass(state, targetCls).filter((hw) => hw.daysAgo <= maxDays);

    // 以主班级花名册为基础，建立学生映射（按学号或姓名聚合）
    const stuMap = new Map();
    const baseRoster = (state && state.classes && state.classes[targetCls]) || [];
    baseRoster.forEach((s) => {
      if (s.status === 'missing') return;
      const key = s.code || s.name;
      if (!stuMap.has(key)) {
        stuMap.set(key, {
          key,
          id: s.id,
          code: s.code,
          name: s.name,
          submittedHws: [],
          unsubmittedHws: []
        });
      }
    });

    assignments.forEach((hw) => {
      const hwStats = computeClassStats(hw.students, ratio);
      hw.students.forEach((rec) => {
        const key = rec.code || rec.name;
        if (!stuMap.has(key)) {
          stuMap.set(key, {
            key,
            id: rec.id,
            code: rec.code,
            name: rec.name,
            submittedHws: [],
            unsubmittedHws: []
          });
        }
        const entry = stuMap.get(key);
        if (isSubmittedCorr(rec)) {
          const latest = rec.rounds && rec.rounds.length ? rec.rounds[rec.rounds.length - 1] : null;
          entry.submittedHws.push({
            hwId: hw.hwId,
            scopeType: hw.scopeType,
            title: hw.title,
            hwTime: hw.time,
            scanTime: latest && latest.time ? normalizeTime(latest.time) : normalizeTime(hw.time),
            daysAgo: hw.daysAgo,
            inSchoolScope: hw.inSchoolScope,
            stuRef: rec,
            score: rec.score,
            status: rec.status,
            gradeLevel: rec.gradeLevel || null,
            comment: (latest && latest.comment) || '',
            wrongQuestions: rec.wrongQuestions || [],
            initialImg: rec.initialImg || 'assets/sheet-full-page-1-initial.jpg',
            rounds: rec.rounds || [],
            classSubmitted: hwStats.submittedCorr,
            classSpotDone: hwStats.spotDone,
            classSpotTotal: hwStats.spotTotal,
            classSpotMet: hwStats.spotMet,
            schoolRatioPct: Math.round(ratio * 100)
          });
        } else if (rec.status === 'unsubmitted') {
          entry.unsubmittedHws.push({
            hwId: hw.hwId,
            title: hw.title,
            time: normalizeTime(hw.time),
            score: rec.score,
            wrongCount: (rec.wrongQuestions || []).length
          });
        }
      });
    });

    const students = [];
    stuMap.forEach((entry) => {
      if (!entry.submittedHws.length) return;
      // 未评作业置顶，已评作业按扫描时间倒序沉底
      entry.submittedHws.sort((a, b) => {
        const pa = a.status === 'pending' ? 0 : 1;
        const pb = b.status === 'pending' ? 0 : 1;
        if (pa !== pb) return pa - pb;
        return String(b.scanTime).localeCompare(String(a.scanTime));
      });
      entry.pendingCount = entry.submittedHws.filter((h) => h.status === 'pending').length;
      entry.gradedCount = entry.submittedHws.filter((h) => h.status === 'graded').length;
      entry.totalCount = entry.submittedHws.length;
      entry.gradeA = entry.submittedHws.filter((h) => h.gradeLevel === 'A').length;
      entry.gradeB = entry.submittedHws.filter((h) => h.gradeLevel === 'B').length;
      entry.gradeC = entry.submittedHws.filter((h) => h.gradeLevel === 'C').length;
      entry.gradeD = entry.submittedHws.filter((h) => h.gradeLevel === 'D').length;
      entry.hasCD = (entry.gradeC + entry.gradeD) > 0;
      entry.hasUnmetHw = entry.submittedHws.some((h) => h.inSchoolScope && !h.classSpotMet);
      students.push(entry);
    });

    // 学生排序：未评份数从多到少 → 含 C/D 重点关注优先 → 学号升序
    students.sort((a, b) => {
      if (b.pendingCount !== a.pendingCount) return b.pendingCount - a.pendingCount;
      if (Number(b.hasCD) !== Number(a.hasCD)) return Number(b.hasCD) - Number(a.hasCD);
      return String(a.code || a.id).localeCompare(String(b.code || b.id));
    });

    return {
      clsName: targetCls,
      rangeKey: rangeKey || '30d',
      assignmentsCount: assignments.length,
      students,
      totalPendingHws: students.reduce((sum, s) => sum + s.pendingCount, 0)
    };
  }

  function gradeStudentRecord(stuRef, gradeLevel, comment) {
    if (!stuRef || !GRADE_META[gradeLevel]) return false;
    const latest = stuRef.rounds && stuRef.rounds.length ? stuRef.rounds[stuRef.rounds.length - 1] : null;
    stuRef.status = 'graded';
    stuRef.gradeLevel = gradeLevel;
    if (latest) {
      latest.gradeLevel = gradeLevel;
      latest.comment = String(comment || '').trim();
    }
    return true;
  }

  function formatStudentDemoLabel(stu) {
    if (!stu) return '';
    if (stu.status === 'graded' && stu.gradeLevel && GRADE_META[stu.gradeLevel]) {
      return stu.name + '（订正 ' + GRADE_META[stu.gradeLevel].fullLabel + '）';
    }
    if (stu.status === 'pending') return stu.name + '（已订正 · 未评）';
    if (stu.status === 'exempt') return stu.name + '（满分 · 无需订正）';
    return stu.name + '（未交订正）';
  }

  window.V2Store = {
    STORE_KEY,
    QUICK_COMMENTS,
    GRADE_META,
    formatNowExact,
    normalizeTime,
    formatStudentDemoLabel,
    loadState,
    saveState,
    resetState,
    escHtml,
    getScopeKey,
    getScopeClassList,
    getActiveClassForScope,
    getUnlinkedStudents,
    getUnlinkedAnomalies,
    getActiveUnlinked,
    getScopeStudents,
    getScopeAnomalies,
    getAllAssignmentsForClass,
    getStudentReviewCatalog,
    gradeStudentRecord,
    getQuickComments,
    isSubmittedCorr,
    getSpotCheckIds,
    computeClassStats,
    statusMeta,
    buildCorrStampHtml,
    applyCorrStamp
  };
})();
