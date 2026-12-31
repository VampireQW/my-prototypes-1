/* =========================================================
   纸质答题卡二次扫描订正 · 最终版数据与初始状态工厂
   - 仅支持带二维码或数字串的作业答卷
   - A / B / C / D 四档一键定级（全部/大部分/小部分/未订正）
   - 学校统一配置抽查比例（默认 100%，可自定义 1%-100%）
   - 支持「按作业评阅」与「按学生评阅」双模式实时互通
   ========================================================= */
window.DEMO_DATA_FACTORY = function createInitialState() {
  const FULL_INIT = 'assets/sheet-full-page-1-initial.jpg';
  const FULL_CORR = 'assets/sheet-full-page-1.jpg';

  const Q_BOX = {
    q9:    { q: '第9题',    reason: '环丙烷燃烧热计算符号错',       box: { top: 13, left: 1,  width: 48, height: 14 } },
    q10:   { q: '第10题',   reason: '太阳能循环热化学选错项',       box: { top: 27, left: 1,  width: 48, height: 22 } },
    q11:   { q: '第11题',   reason: '卤素单质能量变化判断误',       box: { top: 49, left: 1,  width: 48, height: 22 } },
    q12:   { q: '第12题',   reason: '天然气转化 ΔH 漏除系数 2',    box: { top: 71, left: 1,  width: 48, height: 24 } },
    q13_1: { q: '第13题(1)', reason: '甲醇燃烧热方程式系数与 ΔH 有误', box: { top: 6,  left: 51, width: 48, height: 13 } },
    q13_2: { q: '第13题(2)', reason: '键能代数式漏液态水汽化热',     box: { top: 19, left: 51, width: 48, height: 18 } },
    q14_1: { q: '第14题(1)', reason: '能量图 ①ΔH 符号与 ② 表达式错', box: { top: 39, left: 51, width: 48, height: 21 } },
    q14_2: { q: '第14题(2)', reason: '白磷 P—O 键能计算 x 算错',     box: { top: 60, left: 51, width: 48, height: 26 } }
  };

  const EXTRA_NAMES_6 = [
    '沈墨轩', '顾清羽', '唐梓涵', '许知行', '宋嘉宁', '陆明川', '韩思琪', '董子谦', '萧雨泽', '叶安然',
    '魏景行', '苏晚晴', '吕承泽', '姜语晨', '程子墨', '范欣怡', '袁浩宇', '彭思源', '潘奕辰', '蔡若琳'
  ];
  const EXTRA_NAMES_7 = [
    '谢明远', '邹佳悦', '喻子豪', '柏思涵', '水文博', '窦语嫣', '章俊熙', '云书瑶', '苏致远', '葛星辰',
    '奚若溪', '范宇轩', '彭嘉诚', '郎芷若', '鲁子昂', '韦诗涵', '昌泽宇', '马欣悦', '苗景琛', '凤语桐',
    '花明哲', '方思齐', '俞佳慧', '任浩然', '袁可馨'
  ];
  const Q_POOL = [Q_BOX.q9, Q_BOX.q10, Q_BOX.q11, Q_BOX.q12, Q_BOX.q13_1, Q_BOX.q13_2, Q_BOX.q14_1, Q_BOX.q14_2];

  // 为班级按真实规模补充学生（保留已有演示核心学生，按目标分布补足未评/已评/未交/满分）
  function buildExtraStudents(prefix, codeBase, names, spec, datePrefix) {
    const out = [];
    let idx = 0;
    const makeWrong = (k) => [Q_POOL[k % Q_POOL.length], Q_POOL[(k + 3) % Q_POOL.length]];
    const pad2 = (n) => (n < 10 ? '0' + n : String(n));
    const pushOne = (status, gradeLevel, comment) => {
      const name = names[idx % names.length];
      const code = String(codeBase + idx + 1);
      const id = prefix + '_' + (idx + 1);
      const score = status === 'exempt' ? 100 : (62 + ((idx * 7 + 5) % 29));
      const hour = status === 'pending' ? 9 : 8;
      const min = (12 + idx * 3) % 58;
      const time = datePrefix + ' ' + pad2(hour) + ':' + pad2(min);
      const rounds = (status === 'pending' || status === 'graded')
        ? [{ round: 1, time, img: gradeLevel === 'D' ? FULL_INIT : FULL_CORR, gradeLevel: gradeLevel || null, comment: comment || '' }]
        : [];
      out.push({
        id, code, name, score, status, gradeLevel: gradeLevel || null,
        wrongQuestions: status === 'exempt' ? [] : makeWrong(idx),
        initialImg: FULL_INIT,
        rounds
      });
      idx += 1;
    };
    for (let i = 0; i < (spec.pending || 0); i++) pushOne('pending', null, '');
    for (let i = 0; i < (spec.gradeA || 0); i++) pushOne('graded', 'A', '订正认真，过程完整');
    for (let i = 0; i < (spec.gradeB || 0); i++) pushOne('graded', 'B', '红笔留痕清晰');
    for (let i = 0; i < (spec.gradeC || 0); i++) pushOne('graded', 'C', '漏订部分错题');
    for (let i = 0; i < (spec.gradeD || 0); i++) pushOne('graded', 'D', '订正过程缺失');
    for (let i = 0; i < (spec.unsubmitted || 0); i++) pushOne('unsubmitted', null, '');
    for (let i = 0; i < (spec.exempt || 0); i++) pushOne('exempt', null, '');
    return out;
  }

  return {
    activeRole: 'teacher',
    scannerMode: 'correction',
    scannerPendingUpload: 52,
    scannerBatchScanned: false,
    scannerBatches: [
      { time: '2026-12-08 09:42', type: 'correction', title: '第一章 作业4 化学反应的热效应 · 高二(6)班', count: 9, status: '已同步教师端' },
      { time: '2026-12-08 08:15', type: 'normal', title: '第五章 作业3 不同价态含硫物质的转化 · 高二(7)班', count: 52, status: '待上传（离线缓存）' },
      { time: '2026-12-07 18:40', type: 'normal', title: '第一章 作业4 化学反应的热效应 · 高二(6)班', count: 14, status: '已批改出分' },
      { time: '2026-12-07 17:20', type: 'correction', title: '函数单调性专题练 · 高一(3)班', count: 31, status: '已同步教师端' }
    ],

    // 校级统一配置：抽查比例（默认 100%，学校管理员设置，教师端不可更改）与随机抽查功能开关（默认关闭隐藏）
    schoolSpotRatio: 1, // 默认 100%（支持 0.01 - 1）
    enableRandomSpot: false, // 默认关闭：教师端隐藏随机抽查 Tab；开启后教师 Web/App 呈现随机抽查与逐份检查切换

    teacherView: 'analysis',
    teacherClass: '高二(6)班',
    teacherRpTab: 'workbook',
    activeAssignmentScope: 'course',
    corrFilter: 'all',
    corrSearch: '',
    selectedIds: [],

    // 待认领无名卷队列（直白命名，替代原“! 1异常”）
    anomaliesByScope: {
      'course:高二(6)班': [
        {
          id: 'anom-id-1',
          type: 'id_unrecognized',
          title: '无名卷 #D01（学号未识别）',
          time: '2026-12-08 09:42',
          scanImg: FULL_CORR,
          reason: '二次扫描时学号区涂改污损，未能自动识别学生。请查看卷面姓名后手动认领归属。'
        }
      ],
      'course:高二(7)班': [
        {
          id: 'anom-c7-1',
          type: 'id_unrecognized',
          title: '无名卷 #D07（学号污损）',
          time: '2026-12-08 09:28',
          scanImg: FULL_CORR,
          reason: '二次扫描时学号栏污损未能识别，请核对卷面姓名后认领归属。'
        }
      ],
      'unlinked:u1': [
        {
          id: 'anom-u1-1',
          type: 'id_unrecognized',
          title: '无名卷 #U01（学号缺失）',
          time: '2026-12-08 10:05',
          scanImg: FULL_CORR,
          reason: '该份订正卷未识别到学号，请核对卷面姓名后认领至对应学生。'
        }
      ],
      'unlinked:u2:高二(6)班': [
        {
          id: 'anom-u2-6-1',
          type: 'id_unrecognized',
          title: '无名卷 #U02（高二6班 · 学号未识别）',
          time: '2026-12-07 19:35',
          scanImg: FULL_CORR,
          reason: '二次扫描时学号区折痕遮挡，未能自动识别学生。请核对卷面姓名后认领至本班未交订正学生。'
        }
      ],
      'unlinked:u2:高二(7)班': [
        {
          id: 'anom-u2-7-1',
          type: 'id_unrecognized',
          title: '无名卷 #U03（高二7班 · 学号缺失）',
          time: '2026-12-07 19:42',
          scanImg: FULL_CORR,
          reason: '该份订正卷未识别到学号，请核对卷面姓名后认领至高二(7)班对应学生。'
        }
      ],
      'unlinked:u3': [],
      'unlinked:u4': []
    },

    // 左下角「其他未加入课程作业」列表
    unlinkedAssignments: [
      {
        id: 'u1',
        title: '第五章 作业3 不同价态含硫物质的转化',
        inSchoolScope: true,
        classes: ['高二(6)班'],
        classesText: '高二(6)班',
        time: '2026-12-08 10:05',
        students: [
          {
            id: 'u1_s1', code: '20250601', name: '张子轩', score: 72, status: 'pending', gradeLevel: null,
            wrongQuestions: [Q_BOX.q13_1, Q_BOX.q14_2],
            initialImg: FULL_INIT,
            rounds: [{ round: 1, time: '2026-12-08 10:05', img: FULL_CORR, gradeLevel: null, comment: '' }]
          },
          {
            id: 'u1_s2', code: '20250603', name: '王语嫣', score: 79, status: 'pending', gradeLevel: null,
            wrongQuestions: [Q_BOX.q14_1, Q_BOX.q14_2],
            initialImg: FULL_INIT,
            rounds: [{ round: 1, time: '2026-12-08 10:05', img: FULL_CORR, gradeLevel: null, comment: '' }]
          },
          {
            id: 'u1_s4', code: '20250607', name: '刘思琪', score: 90, status: 'graded', gradeLevel: 'A',
            wrongQuestions: [Q_BOX.q14_2],
            initialImg: FULL_INIT,
            rounds: [{ round: 1, time: '2026-12-08 09:20', img: FULL_CORR, gradeLevel: 'A', comment: '订正认真，过程完整' }]
          },
          {
            id: 'u1_s7', code: '20250608', name: '周浩然', score: 86, status: 'graded', gradeLevel: 'B',
            wrongQuestions: [Q_BOX.q13_1, Q_BOX.q14_1],
            initialImg: FULL_INIT,
            rounds: [{ round: 1, time: '2026-12-08 09:15', img: FULL_CORR, gradeLevel: 'B', comment: '红笔留痕清晰' }]
          },
          {
            id: 'u1_s5', code: '20250602', name: '李明哲', score: 75, status: 'graded', gradeLevel: 'C',
            wrongQuestions: [Q_BOX.q9, Q_BOX.q13_1],
            initialImg: FULL_INIT,
            rounds: [{ round: 1, time: '2026-12-08 09:10', img: FULL_CORR, gradeLevel: 'C', comment: '漏订部分错题' }]
          },
          {
            id: 'u1_s6', code: '20250606', name: '陈思远', score: 65, status: 'graded', gradeLevel: 'D',
            wrongQuestions: [Q_BOX.q9, Q_BOX.q14_2],
            initialImg: FULL_INIT,
            rounds: [{ round: 1, time: '2026-12-08 09:05', img: FULL_INIT, gradeLevel: 'D', comment: '订正过程缺失，未看到有效订正' }]
          },
          {
            id: 'u1_s3', code: '20250612', name: '郑博文', score: 61, status: 'unsubmitted', gradeLevel: null,
            wrongQuestions: [Q_BOX.q12, Q_BOX.q13_1, Q_BOX.q14_2],
            initialImg: FULL_INIT,
            rounds: []
          },
          {
            id: 'u1_s8', code: '20250613', name: '何佳琪', score: 100, status: 'exempt', gradeLevel: null,
            wrongQuestions: [],
            initialImg: FULL_INIT,
            rounds: []
          },
          ...buildExtraStudents('u1_ex', 20250615, EXTRA_NAMES_6, { pending: 14, unsubmitted: 5, exempt: 3 }, '2026-12-08')
        ]
      },
      {
        id: 'u2',
        title: '【通用题卡】化学反应热与键能基础练习',
        inSchoolScope: false,
        classes: ['高二(6)班', '高二(7)班'],
        classesText: '高二(6)班 · 高二(7)班',
        time: '2026-12-07 16:40',
        studentsByClass: {
          '高二(6)班': [
            {
              id: 'u2_s1', code: '20250602', name: '李明哲', score: 76, status: 'pending', gradeLevel: null,
              wrongQuestions: [Q_BOX.q13_1, Q_BOX.q14_2],
              initialImg: FULL_INIT,
              rounds: [{ round: 1, time: '2026-12-07 19:30', img: FULL_CORR, gradeLevel: null, comment: '' }]
            },
            {
              id: 'u2_s3', code: '20250608', name: '周浩然', score: 85, status: 'graded', gradeLevel: 'A',
              wrongQuestions: [Q_BOX.q13_1],
              initialImg: FULL_INIT,
              rounds: [{ round: 1, time: '2026-12-07 19:20', img: FULL_CORR, gradeLevel: 'A', comment: '书写规范工整' }]
            },
            {
              id: 'u2_s2', code: '20250604', name: '赵宇航', score: 70, status: 'unsubmitted', gradeLevel: null,
              wrongQuestions: [Q_BOX.q9, Q_BOX.q14_1],
              initialImg: FULL_INIT,
              rounds: []
            },
            {
              id: 'u2_s4', code: '20250612', name: '郑博文', score: 63, status: 'unsubmitted', gradeLevel: null,
              wrongQuestions: [Q_BOX.q13_1, Q_BOX.q14_2],
              initialImg: FULL_INIT,
              rounds: []
            },
            ...buildExtraStudents('u2_c6', 20250615, EXTRA_NAMES_6, { pending: 13, gradeB: 1, gradeC: 1, gradeD: 1, unsubmitted: 4, exempt: 4 }, '2026-12-07')
          ],
          '高二(7)班': [
            {
              id: 'u2_c7_1', code: '20250701', name: '许晨曦', score: 74, status: 'pending', gradeLevel: null,
              wrongQuestions: [Q_BOX.q13_1, Q_BOX.q14_2],
              initialImg: FULL_INIT,
              rounds: [{ round: 1, time: '2026-12-07 19:35', img: FULL_CORR, gradeLevel: null, comment: '' }]
            },
            {
              id: 'u2_c7_2', code: '20250705', name: '林子轩', score: 82, status: 'graded', gradeLevel: 'A',
              wrongQuestions: [Q_BOX.q9],
              initialImg: FULL_INIT,
              rounds: [{ round: 1, time: '2026-12-07 19:22', img: FULL_CORR, gradeLevel: 'A', comment: '订正认真，过程完整' }]
            },
            ...buildExtraStudents('u2_c7', 20250710, EXTRA_NAMES_7, { pending: 12, gradeB: 1, gradeC: 1, unsubmitted: 6, exempt: 4 }, '2026-12-07')
          ]
        }
      },
      {
        id: 'u3',
        title: '第五章 作业2 硫酸 硫酸根离子的检验',
        inSchoolScope: true,
        classes: ['高二(6)班'],
        classesText: '高二(6)班',
        time: '2026-11-20 09:15',
        students: [
          {
            id: 'u3_s1', code: '20250605', name: '孙佳怡', score: 84, status: 'graded', gradeLevel: 'A',
            wrongQuestions: [Q_BOX.q13_1],
            initialImg: FULL_INIT,
            rounds: [{ round: 1, time: '2026-11-21 11:00', img: FULL_CORR, gradeLevel: 'A', comment: '订正认真，过程完整' }]
          },
          ...buildExtraStudents('u3_ex', 20250615, EXTRA_NAMES_6, { pending: 0, gradeA: 8, gradeB: 5, gradeC: 2, gradeD: 1, unsubmitted: 3, exempt: 4 }, '2026-11-21')
        ]
      },
      {
        id: 'u4',
        title: '第五章 单元检测 非金属元素综合训练',
        inSchoolScope: true,
        classes: ['高二(7)班'],
        classesText: '高二(7)班',
        time: '2026-11-18 15:05',
        students: [
          {
            id: 'u4_s1', code: '20250701', name: '许晨曦', score: 78, status: 'unsubmitted', gradeLevel: null,
            wrongQuestions: [Q_BOX.q14_2],
            initialImg: FULL_INIT,
            rounds: []
          },
          ...buildExtraStudents('u4_ex', 20250710, EXTRA_NAMES_7, { pending: 12, gradeA: 1, gradeB: 1, gradeC: 1, unsubmitted: 4, exempt: 4 }, '2026-11-19')
        ]
      }
    ],

    questions: [
      {
        no: 9,
        type: '单选题 · 4分',
        stem: '已知环丙烷(g)的燃烧热 ΔH = −2092 kJ·mol⁻¹，丙烷(g)的燃烧热 ΔH = −2220 kJ·mol⁻¹，1 mol 液态水蒸发为气态水 ΔH = +44 kJ·mol⁻¹，则 2 mol 氢气完全燃烧生成气态水的 ΔH 为',
        options: ['A. −658', 'B. −482', 'C. −329', 'D. −285'],
        answer: 'B',
        rate: 64.3,
        gradeRate: 71.2,
        wrongStudentIds: ['s1', 's2', 's4', 's6', 's10']
      },
      {
        no: 13,
        type: '填空计算题 · 7分',
        stem: '（1）实验测得 5 g 甲醇(CH₃OH)液体在氧气中充分燃烧生成二氧化碳气体和液态水时释放出 113.5 kJ 的热量，写出表示甲醇燃烧热的热化学方程式；（2）根据键能表求 x 的代数表达式。',
        options: [],
        answer: 'CH₃OH(l) + 3/2 O₂(g) = CO₂(g) + 2H₂O(l)  ΔH = −726.4 kJ·mol⁻¹',
        rate: 52.8,
        gradeRate: 58.6,
        wrongStudentIds: ['s1', 's2', 's3', 's5', 's6', 's9', 's10', 's11', 's12']
      },
      {
        no: 14,
        type: '拓展培优练 · 9分',
        stem: '（1）根据丙烷合成能量变化图判断 ①ΔH 与 0 的大小关系、②用 ΔH₁/ΔH₂/ΔH₃ 表示 ΔH；（2）已知白磷燃烧热为 2982 kJ·mol⁻¹ 及键能表，求 P=O 键能 x。',
        options: [],
        answer: '① >   ② ΔH₁ − ΔH₂ − ΔH₃   (2) x = 594',
        rate: 61.5,
        gradeRate: 66.0,
        wrongStudentIds: ['s1', 's3', 's4', 's5', 's7', 's8', 's9', 's11']
      }
    ],

    // 班级学生订正完整数据集（覆盖 未评 / A / B / C / D / 未交 / 满分 / 初扫未交）
    classes: {
      '高二(6)班': [
        {
          id: 's1', code: '20250601', name: '张子轩', score: 66,
          status: 'pending', gradeLevel: null,
          wrongQuestions: [Q_BOX.q13_1, Q_BOX.q14_1, Q_BOX.q14_2],
          initialImg: FULL_INIT,
          rounds: [{ round: 1, time: '2026-12-08 09:42', img: FULL_CORR, gradeLevel: null, comment: '' }]
        },
        {
          id: 's2', code: '20250602', name: '李明哲', score: 72,
          status: 'pending', gradeLevel: null,
          wrongQuestions: [Q_BOX.q9, Q_BOX.q13_1, Q_BOX.q14_2],
          initialImg: FULL_INIT,
          rounds: [{ round: 1, time: '2026-12-08 09:42', img: FULL_CORR, gradeLevel: null, comment: '' }]
        },
        {
          id: 's3', code: '20250603', name: '王语嫣', score: 78,
          status: 'pending', gradeLevel: null,
          wrongQuestions: [Q_BOX.q13_2, Q_BOX.q14_1, Q_BOX.q14_2],
          initialImg: FULL_INIT,
          rounds: [{ round: 1, time: '2026-12-08 09:42', img: FULL_CORR, gradeLevel: null, comment: '' }]
        },
        {
          id: 's4', code: '20250604', name: '赵宇航', score: 70,
          status: 'graded', gradeLevel: 'B',
          wrongQuestions: [Q_BOX.q11, Q_BOX.q14_2],
          initialImg: FULL_INIT,
          rounds: [{ round: 1, time: '2026-12-08 09:15', img: FULL_CORR, gradeLevel: 'B', comment: '红笔留痕清晰，书写再规范一些' }]
        },
        {
          id: 's5', code: '20250605', name: '孙佳怡', score: 82,
          status: 'graded', gradeLevel: 'C',
          wrongQuestions: [Q_BOX.q13_1, Q_BOX.q14_1],
          initialImg: FULL_INIT,
          rounds: [{ round: 1, time: '2026-12-08 09:10', img: FULL_CORR, gradeLevel: 'C', comment: '漏订部分错题' }]
        },
        {
          id: 's6', code: '20250606', name: '陈思远', score: 62,
          status: 'graded', gradeLevel: 'D',
          wrongQuestions: [Q_BOX.q9, Q_BOX.q13_1, Q_BOX.q14_2],
          initialImg: FULL_INIT,
          rounds: [{ round: 1, time: '2026-12-07 21:05', img: FULL_INIT, gradeLevel: 'D', comment: '卷面未见有效订正，请尽快补齐第13、14题' }]
        },
        {
          id: 's7', code: '20250607', name: '刘思琪', score: 88,
          status: 'graded', gradeLevel: 'A',
          wrongQuestions: [Q_BOX.q14_2],
          initialImg: FULL_INIT,
          rounds: [{ round: 1, time: '2026-12-08 08:20', img: FULL_CORR, gradeLevel: 'A', comment: '订正认真，过程完整' }]
        },
        {
          id: 's8', code: '20250608', name: '周浩然', score: 84,
          status: 'graded', gradeLevel: 'A',
          wrongQuestions: [Q_BOX.q14_1],
          initialImg: FULL_INIT,
          rounds: [{ round: 1, time: '2026-12-08 08:20', img: FULL_CORR, gradeLevel: 'A', comment: '思路已纠正，继续保持' }]
        },
        {
          id: 's9', code: '20250609', name: '吴雨欣', score: 76,
          status: 'graded', gradeLevel: 'B',
          wrongQuestions: [Q_BOX.q13_1, Q_BOX.q14_2],
          initialImg: FULL_INIT,
          rounds: [{ round: 1, time: '2026-12-08 08:20', img: FULL_CORR, gradeLevel: 'B', comment: '' }]
        },
        {
          id: 's10', code: '20250610', name: '林嘉豪', score: 64,
          status: 'unsubmitted', gradeLevel: null,
          wrongQuestions: [Q_BOX.q9, Q_BOX.q13_1, Q_BOX.q14_2],
          initialImg: FULL_INIT,
          rounds: []
        },
        {
          id: 's11', code: '20250611', name: '周雨彤', score: 74,
          status: 'unsubmitted', gradeLevel: null,
          wrongQuestions: [Q_BOX.q13_2, Q_BOX.q14_2],
          initialImg: FULL_INIT,
          rounds: []
        },
        {
          id: 's12', code: '20250612', name: '郑博文', score: 58,
          status: 'unsubmitted', gradeLevel: null,
          wrongQuestions: [Q_BOX.q12, Q_BOX.q13_1, Q_BOX.q14_1],
          initialImg: FULL_INIT,
          rounds: []
        },
        {
          id: 's13', code: '20250613', name: '何佳琪', score: 100,
          status: 'exempt', gradeLevel: null,
          wrongQuestions: [],
          initialImg: FULL_INIT,
          rounds: []
        },
        {
          id: 's14', code: '20250614', name: '高紫悦', score: 100,
          status: 'exempt', gradeLevel: null,
          wrongQuestions: [],
          initialImg: FULL_INIT,
          rounds: []
        },
        {
          id: 's15', code: '20250615', name: '黄子墨', score: null,
          status: 'missing', gradeLevel: null,
          wrongQuestions: [],
          initialImg: '',
          rounds: []
        },
        ...buildExtraStudents('s_ex', 20250615, EXTRA_NAMES_6, { pending: 15, unsubmitted: 3, exempt: 2 }, '2026-12-08')
      ],
      '高二(7)班': [
        {
          id: 'c7_1', code: '20250701', name: '许晨曦', score: 74,
          status: 'pending', gradeLevel: null,
          wrongQuestions: [Q_BOX.q13_1, Q_BOX.q14_2],
          initialImg: FULL_INIT,
          rounds: [{ round: 1, time: '2026-12-08 09:10', img: FULL_CORR, gradeLevel: null, comment: '' }]
        },
        {
          id: 'c7_5', code: '20250705', name: '林子轩', score: 77,
          status: 'graded', gradeLevel: 'A',
          wrongQuestions: [Q_BOX.q9, Q_BOX.q14_1],
          initialImg: FULL_INIT,
          rounds: [{ round: 1, time: '2026-12-08 09:25', img: FULL_CORR, gradeLevel: 'A', comment: '红笔留痕清晰' }]
        },
        {
          id: 'c7_2', code: '20250702', name: '马骏驰', score: 68,
          status: 'graded', gradeLevel: 'B',
          wrongQuestions: [Q_BOX.q14_2],
          initialImg: FULL_INIT,
          rounds: [{ round: 1, time: '2026-12-08 09:10', img: FULL_CORR, gradeLevel: 'B', comment: '思路已纠正，继续保持' }]
        },
        {
          id: 'c7_6', code: '20250706', name: '沈佳宁', score: 64,
          status: 'graded', gradeLevel: 'C',
          wrongQuestions: [Q_BOX.q13_1, Q_BOX.q14_2],
          initialImg: FULL_INIT,
          rounds: [{ round: 1, time: '2026-12-08 09:05', img: FULL_CORR, gradeLevel: 'C', comment: '订正答案仍有误' }]
        },
        {
          id: 'c7_7', code: '20250707', name: '陈宇轩', score: 61,
          status: 'graded', gradeLevel: 'D',
          wrongQuestions: [Q_BOX.q13_1],
          initialImg: FULL_INIT,
          rounds: [{ round: 1, time: '2026-12-08 09:02', img: FULL_INIT, gradeLevel: 'D', comment: '订正过程缺失' }]
        },
        {
          id: 'c7_3', code: '20250703', name: '罗欣怡', score: 60,
          status: 'unsubmitted', gradeLevel: null,
          wrongQuestions: [Q_BOX.q13_1],
          initialImg: FULL_INIT,
          rounds: []
        },
        {
          id: 'c7_4', code: '20250704', name: '宋泽宇', score: 100,
          status: 'exempt', gradeLevel: null,
          wrongQuestions: [],
          initialImg: FULL_INIT,
          rounds: []
        },
        ...buildExtraStudents('c7_ex', 20250710, EXTRA_NAMES_7, { pending: 15, gradeA: 1, unsubmitted: 6, exempt: 3 }, '2026-12-08')
      ]
    },

    // 同课程近期历史作业池（用于「按学生评阅」跨多份作业联动，与校级考核范围及抽查进度实时同步）
    historyAssignments: [
      {
        id: 'h1',
        title: '第一章 作业3 盖斯定律与反应热计算',
        time: '2026-12-04 18:20',
        daysAgo: 4,
        inSchoolScope: true,
        studentsByClass: {
          '高二(6)班': [
            { id: 'h1_s1', code: '20250601', name: '张子轩', score: 70, status: 'pending', gradeLevel: null, wrongQuestions: [Q_BOX.q9, Q_BOX.q13_1], initialImg: FULL_INIT, rounds: [{ round: 1, time: '2026-12-05 08:50', img: FULL_CORR, gradeLevel: null, comment: '' }] },
            { id: 'h1_s2', code: '20250602', name: '李明哲', score: 74, status: 'pending', gradeLevel: null, wrongQuestions: [Q_BOX.q10, Q_BOX.q14_1], initialImg: FULL_INIT, rounds: [{ round: 1, time: '2026-12-05 09:05', img: FULL_CORR, gradeLevel: null, comment: '' }] },
            { id: 'h1_s3', code: '20250603', name: '王语嫣', score: 80, status: 'graded', gradeLevel: 'A', wrongQuestions: [Q_BOX.q14_2], initialImg: FULL_INIT, rounds: [{ round: 1, time: '2026-12-05 09:12', img: FULL_CORR, gradeLevel: 'A', comment: '订正认真，过程完整' }] },
            { id: 'h1_s4', code: '20250604', name: '赵宇航', score: 68, status: 'pending', gradeLevel: null, wrongQuestions: [Q_BOX.q11, Q_BOX.q13_2], initialImg: FULL_INIT, rounds: [{ round: 1, time: '2026-12-05 09:18', img: FULL_CORR, gradeLevel: null, comment: '' }] },
            { id: 'h1_s5', code: '20250605', name: '孙佳怡', score: 75, status: 'graded', gradeLevel: 'C', wrongQuestions: [Q_BOX.q12, Q_BOX.q14_1], initialImg: FULL_INIT, rounds: [{ round: 1, time: '2026-12-05 09:20', img: FULL_CORR, gradeLevel: 'C', comment: '漏订部分错题' }] },
            { id: 'h1_s6', code: '20250606', name: '陈思远', score: 64, status: 'pending', gradeLevel: null, wrongQuestions: [Q_BOX.q9, Q_BOX.q13_1, Q_BOX.q14_2], initialImg: FULL_INIT, rounds: [{ round: 1, time: '2026-12-05 09:25', img: FULL_CORR, gradeLevel: null, comment: '' }] },
            { id: 'h1_s7', code: '20250607', name: '刘思琪', score: 88, status: 'graded', gradeLevel: 'A', wrongQuestions: [Q_BOX.q14_2], initialImg: FULL_INIT, rounds: [{ round: 1, time: '2026-12-05 09:30', img: FULL_CORR, gradeLevel: 'A', comment: '思路已纠正，继续保持' }] },
            { id: 'h1_s8', code: '20250608', name: '周浩然', score: 82, status: 'graded', gradeLevel: 'B', wrongQuestions: [Q_BOX.q13_1], initialImg: FULL_INIT, rounds: [{ round: 1, time: '2026-12-05 09:34', img: FULL_CORR, gradeLevel: 'B', comment: '红笔留痕清晰' }] },
            { id: 'h1_s9', code: '20250609', name: '吴雨欣', score: 77, status: 'pending', gradeLevel: null, wrongQuestions: [Q_BOX.q13_2, Q_BOX.q14_1], initialImg: FULL_INIT, rounds: [{ round: 1, time: '2026-12-05 09:40', img: FULL_CORR, gradeLevel: null, comment: '' }] },
            { id: 'h1_s10', code: '20250610', name: '林嘉豪', score: 65, status: 'unsubmitted', gradeLevel: null, wrongQuestions: [Q_BOX.q9, Q_BOX.q13_1], initialImg: FULL_INIT, rounds: [] },
            ...buildExtraStudents('h1_c6', 20250615, EXTRA_NAMES_6, { pending: 5, gradeA: 6, gradeB: 5, gradeC: 2, unsubmitted: 2 }, '2026-12-05')
          ],
          '高二(7)班': [
            { id: 'h1_c7_1', code: '20250701', name: '许晨曦', score: 71, status: 'pending', gradeLevel: null, wrongQuestions: [Q_BOX.q9, Q_BOX.q13_1], initialImg: FULL_INIT, rounds: [{ round: 1, time: '2026-12-05 09:10', img: FULL_CORR, gradeLevel: null, comment: '' }] },
            { id: 'h1_c7_2', code: '20250702', name: '林子轩', score: 79, status: 'graded', gradeLevel: 'B', wrongQuestions: [Q_BOX.q14_1], initialImg: FULL_INIT, rounds: [{ round: 1, time: '2026-12-05 09:15', img: FULL_CORR, gradeLevel: 'B', comment: '红笔留痕清晰' }] },
            { id: 'h1_c7_3', code: '20250703', name: '罗欣怡', score: 63, status: 'pending', gradeLevel: null, wrongQuestions: [Q_BOX.q13_1, Q_BOX.q14_2], initialImg: FULL_INIT, rounds: [{ round: 1, time: '2026-12-05 09:20', img: FULL_CORR, gradeLevel: null, comment: '' }] },
            ...buildExtraStudents('h1_c7', 20250710, EXTRA_NAMES_7, { pending: 6, gradeA: 5, gradeB: 4, unsubmitted: 3 }, '2026-12-05')
          ]
        }
      },
      {
        id: 'h2',
        title: '第一章 作业2 燃烧热与中和热测定',
        time: '2026-11-26 17:40',
        daysAgo: 12,
        inSchoolScope: true,
        studentsByClass: {
          '高二(6)班': [
            { id: 'h2_s1', code: '20250601', name: '张子轩', score: 68, status: 'graded', gradeLevel: 'B', wrongQuestions: [Q_BOX.q10, Q_BOX.q13_1], initialImg: FULL_INIT, rounds: [{ round: 1, time: '2026-11-27 10:15', img: FULL_CORR, gradeLevel: 'B', comment: '红笔留痕清晰' }] },
            { id: 'h2_s2', code: '20250602', name: '李明哲', score: 76, status: 'graded', gradeLevel: 'A', wrongQuestions: [Q_BOX.q14_1], initialImg: FULL_INIT, rounds: [{ round: 1, time: '2026-11-27 10:18', img: FULL_CORR, gradeLevel: 'A', comment: '订正认真，过程完整' }] },
            { id: 'h2_s3', code: '20250603', name: '王语嫣', score: 81, status: 'pending', gradeLevel: null, wrongQuestions: [Q_BOX.q13_2], initialImg: FULL_INIT, rounds: [{ round: 1, time: '2026-11-27 10:22', img: FULL_CORR, gradeLevel: null, comment: '' }] },
            { id: 'h2_s5', code: '20250605', name: '孙佳怡', score: 73, status: 'graded', gradeLevel: 'B', wrongQuestions: [Q_BOX.q11, Q_BOX.q14_2], initialImg: FULL_INIT, rounds: [{ round: 1, time: '2026-11-27 10:25', img: FULL_CORR, gradeLevel: 'B', comment: '思路已纠正，继续保持' }] },
            { id: 'h2_s6', code: '20250606', name: '陈思远', score: 61, status: 'pending', gradeLevel: null, wrongQuestions: [Q_BOX.q9, Q_BOX.q12, Q_BOX.q14_2], initialImg: FULL_INIT, rounds: [{ round: 1, time: '2026-11-27 10:30', img: FULL_CORR, gradeLevel: null, comment: '' }] },
            { id: 'h2_s7', code: '20250607', name: '刘思琪', score: 91, status: 'graded', gradeLevel: 'A', wrongQuestions: [Q_BOX.q14_2], initialImg: FULL_INIT, rounds: [{ round: 1, time: '2026-11-27 10:35', img: FULL_CORR, gradeLevel: 'A', comment: '书写规范工整' }] },
            { id: 'h2_s10', code: '20250610', name: '林嘉豪', score: 66, status: 'pending', gradeLevel: null, wrongQuestions: [Q_BOX.q10, Q_BOX.q13_1], initialImg: FULL_INIT, rounds: [{ round: 1, time: '2026-11-27 10:42', img: FULL_CORR, gradeLevel: null, comment: '' }] },
            ...buildExtraStudents('h2_c6', 20250615, EXTRA_NAMES_6, { pending: 2, gradeA: 8, gradeB: 6, gradeC: 2, unsubmitted: 2 }, '2026-11-27')
          ],
          '高二(7)班': [
            { id: 'h2_c7_1', code: '20250701', name: '许晨曦', score: 75, status: 'graded', gradeLevel: 'A', wrongQuestions: [Q_BOX.q13_1], initialImg: FULL_INIT, rounds: [{ round: 1, time: '2026-11-27 10:12', img: FULL_CORR, gradeLevel: 'A', comment: '订正认真，过程完整' }] },
            { id: 'h2_c7_2', code: '20250702', name: '林子轩', score: 78, status: 'pending', gradeLevel: null, wrongQuestions: [Q_BOX.q14_2], initialImg: FULL_INIT, rounds: [{ round: 1, time: '2026-11-27 10:20', img: FULL_CORR, gradeLevel: null, comment: '' }] },
            ...buildExtraStudents('h2_c7', 20250710, EXTRA_NAMES_7, { pending: 3, gradeA: 8, gradeB: 5, unsubmitted: 2 }, '2026-11-27')
          ]
        }
      },
      {
        id: 'h3',
        title: '绪言与反应热概念基础训练（期中前）',
        time: '2026-10-25 16:30',
        daysAgo: 44,
        inSchoolScope: true,
        studentsByClass: {
          '高二(6)班': [
            { id: 'h3_s1', code: '20250601', name: '张子轩', score: 73, status: 'graded', gradeLevel: 'A', wrongQuestions: [Q_BOX.q9], initialImg: FULL_INIT, rounds: [{ round: 1, time: '2026-10-26 11:00', img: FULL_CORR, gradeLevel: 'A', comment: '订正认真，过程完整' }] },
            { id: 'h3_s6', code: '20250606', name: '陈思远', score: 59, status: 'graded', gradeLevel: 'C', wrongQuestions: [Q_BOX.q9, Q_BOX.q13_1], initialImg: FULL_INIT, rounds: [{ round: 1, time: '2026-10-26 11:10', img: FULL_CORR, gradeLevel: 'C', comment: '漏订部分错题' }] },
            { id: 'h3_s2', code: '20250602', name: '李明哲', score: 75, status: 'graded', gradeLevel: 'B', wrongQuestions: [Q_BOX.q14_1], initialImg: FULL_INIT, rounds: [{ round: 1, time: '2026-10-26 11:15', img: FULL_CORR, gradeLevel: 'B', comment: '红笔留痕清晰' }] }
          ],
          '高二(7)班': [
            { id: 'h3_c7_1', code: '20250701', name: '许晨曦', score: 76, status: 'graded', gradeLevel: 'B', wrongQuestions: [Q_BOX.q10], initialImg: FULL_INIT, rounds: [{ round: 1, time: '2026-10-26 11:05', img: FULL_CORR, gradeLevel: 'B', comment: '红笔留痕清晰' }] }
          ]
        }
      }
    ],

    // 校级基础统计池（按年级独立统计：高一 / 高二 / 高三 均含多学科与各自近6周趋势）
    schoolBase: {
      classes: [
        // 高二（含实时联动班：高二(6)班、高二(7)班）
        { grade: '高二', name: '高二(6)班', subject: '化学', teacher: '徐老师', assignments: 12, liveClassKey: '高二(6)班', baseNeed: 410, baseSubmitted: 368, baseReviewed: 304, baseA: 148, baseB: 96, baseC: 42, baseD: 18 },
        { grade: '高二', name: '高二(7)班', subject: '化学', teacher: '徐老师', assignments: 12, liveClassKey: '高二(7)班', baseNeed: 396, baseSubmitted: 342, baseReviewed: 275, baseA: 132, baseB: 88, baseC: 39, baseD: 16 },
        { grade: '高二', name: '高二(3)班', subject: '数学', teacher: '邵老师', assignments: 15, baseNeed: 520, baseSubmitted: 482, baseReviewed: 397, baseA: 210, baseB: 120, baseC: 48, baseD: 19 },
        { grade: '高二', name: '高二(5)班', subject: '物理', teacher: '白老师', assignments: 10, baseNeed: 360, baseSubmitted: 254, baseReviewed: 62, baseA: 26, baseB: 18, baseC: 11, baseD: 7 },
        { grade: '高二', name: '高二(2)班', subject: '英语', teacher: '何老师', assignments: 11, baseNeed: 388, baseSubmitted: 341, baseReviewed: 248, baseA: 118, baseB: 82, baseC: 34, baseD: 14 },
        { grade: '高二', name: '高二(8)班', subject: '语文', teacher: '郑老师', assignments: 9, baseNeed: 320, baseSubmitted: 278, baseReviewed: 210, baseA: 104, baseB: 68, baseC: 27, baseD: 11 },

        // 高一
        { grade: '高一', name: '高一(1)班', subject: '数学', teacher: '穆老师', assignments: 14, baseNeed: 490, baseSubmitted: 446, baseReviewed: 360, baseA: 192, baseB: 112, baseC: 41, baseD: 15 },
        { grade: '高一', name: '高一(2)班', subject: '化学', teacher: '唐老师', assignments: 11, baseNeed: 392, baseSubmitted: 345, baseReviewed: 268, baseA: 130, baseB: 86, baseC: 36, baseD: 16 },
        { grade: '高一', name: '高一(3)班', subject: '物理', teacher: '许老师', assignments: 10, baseNeed: 370, baseSubmitted: 272, baseReviewed: 70, baseA: 30, baseB: 21, baseC: 12, baseD: 7 },
        { grade: '高一', name: '高一(4)班', subject: '英语', teacher: '周老师', assignments: 11, baseNeed: 380, baseSubmitted: 334, baseReviewed: 260, baseA: 126, baseB: 84, baseC: 36, baseD: 14 },
        { grade: '高一', name: '高一(5)班', subject: '语文', teacher: '沈老师', assignments: 8, baseNeed: 296, baseSubmitted: 258, baseReviewed: 196, baseA: 98, baseB: 62, baseC: 25, baseD: 11 },

        // 高三
        { grade: '高三', name: '高三(2)班', subject: '化学', teacher: '林老师', assignments: 16, baseNeed: 540, baseSubmitted: 508, baseReviewed: 425, baseA: 235, baseB: 132, baseC: 44, baseD: 14 },
        { grade: '高三', name: '高三(1)班', subject: '物理', teacher: '韩老师', assignments: 15, baseNeed: 510, baseSubmitted: 362, baseReviewed: 95, baseA: 42, baseB: 28, baseC: 16, baseD: 9 },
        { grade: '高三', name: '高三(4)班', subject: '数学', teacher: '范老师', assignments: 18, baseNeed: 580, baseSubmitted: 546, baseReviewed: 452, baseA: 248, baseB: 140, baseC: 48, baseD: 16 },
        { grade: '高三', name: '高三(5)班', subject: '英语', teacher: '梁老师', assignments: 13, baseNeed: 440, baseSubmitted: 405, baseReviewed: 326, baseA: 168, baseB: 104, baseC: 39, baseD: 15 },
        { grade: '高三', name: '高三(6)班', subject: '语文', teacher: '宋老师', assignments: 9, baseNeed: 310, baseSubmitted: 264, baseReviewed: 219, baseA: 112, baseB: 72, baseC: 26, baseD: 9 }
      ],
      weeklyTrendByGrade: {
        '高一': [
          { week: '第9周', submit: 72, spot: 78 },
          { week: '第10周', submit: 76, spot: 83 },
          { week: '第11周', submit: 80, spot: 87 },
          { week: '第12周', submit: 82, spot: 91 },
          { week: '第13周', submit: 84, spot: 94 },
          { week: '本周', submit: 86, spot: 96 }
        ],
        '高二': [
          { week: '第9周', submit: 74, spot: 76 },
          { week: '第10周', submit: 79, spot: 82 },
          { week: '第11周', submit: 82, spot: 88 },
          { week: '第12周', submit: 85, spot: 91 },
          { week: '第13周', submit: 87, spot: 94 },
          { week: '本周', submit: 89, spot: 96 }
        ],
        '高三': [
          { week: '第9周', submit: 80, spot: 84 },
          { week: '第10周', submit: 83, spot: 88 },
          { week: '第11周', submit: 85, spot: 91 },
          { week: '第12周', submit: 86, spot: 93 },
          { week: '第13周', submit: 87, spot: 95 },
          { week: '本周', submit: 88, spot: 97 }
        ]
      },
      weeklyTrend: [
        { week: '第9周', submit: 74, spot: 76 },
        { week: '第10周', submit: 79, spot: 82 },
        { week: '第11周', submit: 82, spot: 88 },
        { week: '第12周', submit: 85, spot: 91 },
        { week: '第13周', submit: 87, spot: 94 },
        { week: '本周', submit: 89, spot: 96 }
      ]
    }
  };
};
