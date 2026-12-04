/* =========================================================
   纸质答题卡二次扫描订正 · 拟真数据与初始状态工厂
   （整卷双栏原图 + 精准双栏错题坐标 + 弱化强制审阅语义）
   ========================================================= */
window.DEMO_DATA_FACTORY = function createInitialState() {
  const FULL_INIT = 'assets/sheet-full-page-1-initial.jpg';
  const FULL_CORR = 'assets/sheet-full-page-1.jpg';

  // 真实双栏整卷的精准错题坐标（百分比）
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

  return {
    activeRole: 'scanner', // scanner | teacher | school
    scannerMode: 'normal', // normal | correction
    scannerPendingUpload: 52,
    scannerBatchScanned: false,
    scannerBatches: [
      { time: '今日 09:42', type: 'correction', title: '第一章 作业4 化学反应的热效应 · 高二(6)班', count: 9, status: '已同步教师端' },
      { time: '今日 08:15', type: 'normal', title: '第五章 作业3 不同价态含硫物质的转化 · 高二(7)班', count: 52, status: '待上传（离线缓存）' },
      { time: '昨日 18:40', type: 'normal', title: '第一章 作业4 化学反应的热效应 · 高二(6)班', count: 14, status: '已批改出分' },
      { time: '昨日 17:20', type: 'correction', title: '函数单调性专题练 · 高一(3)班', count: 31, status: '已同步教师端' }
    ],

    teacherView: 'analysis', // analysis | correction
    teacherClass: '高二(6)班',
    teacherRpTab: 'report', // report | correction | scores | workbook
    activeAssignmentScope: 'course', // 'course' | 'unlinked:u1' ...
    corrFilter: 'all',
    corrSearch: '',
    selectedIds: [],
    lastSyncMsg: '',

    // 订正异常卷队列（支持：学号识别失败 & 无初扫记录匹配无名卷）
    anomaliesByScope: {
      'course:高二(6)班': [
        {
          id: 'anom-id-1',
          type: 'id_unrecognized',
          title: '订正无名卷 #D01（学号识别失败）',
          time: '今日 09:42',
          scanImg: FULL_CORR,
          reason: '二次扫描时学号填涂区存在涂改污损，云端未能自动识别学生。请查看整卷手写姓名/笔迹后，手动认领绑定给本班学生。'
        }
      ],
      'course:高二(7)班': [],
      'unlinked:u1': [
        {
          id: 'anom-u1-1',
          type: 'id_unrecognized',
          title: '订正无名卷 #U01（学号缺失）',
          time: '今日 10:05',
          scanImg: FULL_CORR,
          reason: '该份未加入课程作业的订正整卷未识别到学号，请核对卷面笔迹后绑定至对应学生。'
        }
      ],
      'unlinked:u2': [],
      'unlinked:u3': [],
      'unlinked:u4': []
    },

    // 左下角「其他未加入课程作业」列表
    unlinkedAssignments: [
      {
        id: 'u1',
        title: '第五章 作业3 不同价态含硫物质的转化',
        classesText: '高二(6)班',
        time: '今日 10:05',
        students: [
          {
            id: 'u1_s5', code: '20250602', name: '李明哲', score: 75, status: 'resubmit',
            wrongQuestions: [Q_BOX.q9, Q_BOX.q13_1],
            initialImg: FULL_INIT,
            rounds: [
              { round: 1, time: '昨日 19:10', img: FULL_CORR, status: 'rejected', rejectReasons: ['订正过程缺失'], rejectQuestions: ['第13题(1)'], comment: '[第13题(1)] 订正过程缺失，请补写完整方程式' },
              { round: 2, time: '今日 10:08', img: FULL_CORR, status: 'pending', comment: '' }
            ]
          },
          {
            id: 'u1_s1', code: '20250601', name: '张子轩', score: 72, status: 'pending',
            wrongQuestions: [Q_BOX.q13_1, Q_BOX.q14_2],
            initialImg: FULL_INIT,
            rounds: [{ round: 1, time: '今日 10:05', img: FULL_CORR, status: 'pending', comment: '' }]
          },
          {
            id: 'u1_s2', code: '20250603', name: '王语嫣', score: 79, status: 'pending',
            wrongQuestions: [Q_BOX.q14_1, Q_BOX.q14_2],
            initialImg: FULL_INIT,
            rounds: [{ round: 1, time: '今日 10:05', img: FULL_CORR, status: 'pending', comment: '' }]
          },
          {
            id: 'u1_s6', code: '20250606', name: '陈思远', score: 65, status: 'rejected',
            wrongQuestions: [Q_BOX.q9, Q_BOX.q14_2],
            initialImg: FULL_INIT,
            rounds: [{ round: 1, time: '今日 09:40', img: FULL_CORR, status: 'rejected', rejectReasons: ['订正答案仍有误'], rejectQuestions: ['第14题(2)'], comment: '[第14题(2)] 键能计算仍有误，请重新核对' }]
          },
          {
            id: 'u1_s4', code: '20250607', name: '刘思琪', score: 90, status: 'passed', grade: '优秀订正',
            wrongQuestions: [Q_BOX.q14_2],
            initialImg: FULL_INIT,
            rounds: [{ round: 1, time: '今日 09:20', img: FULL_CORR, status: 'passed', grade: '优秀订正', comment: '红笔规范订正。' }]
          },
          {
            id: 'u1_s7', code: '20250608', name: '周浩然', score: 86, status: 'passed', grade: '订正合格',
            wrongQuestions: [Q_BOX.q13_1],
            initialImg: FULL_INIT,
            rounds: [{ round: 1, time: '今日 09:15', img: FULL_CORR, status: 'passed', grade: '订正合格', comment: '思路清晰。' }]
          },
          {
            id: 'u1_s3', code: '20250612', name: '郑博文', score: 61, status: 'unsubmitted',
            wrongQuestions: [Q_BOX.q12, Q_BOX.q13_1, Q_BOX.q14_2],
            initialImg: FULL_INIT,
            rounds: []
          },
          {
            id: 'u1_s8', code: '20250613', name: '何佳琪', score: 100, status: 'exempt',
            wrongQuestions: [],
            initialImg: FULL_INIT,
            rounds: []
          }
        ]
      },
      {
        id: 'u2',
        title: '【通用题卡】化学反应热与键能基础练习',
        classesText: '高二(6)班 · 高二(7)班',
        time: '昨日 16:40',
        students: [
          {
            id: 'u2_s1', code: '20250602', name: '李明哲', score: 76, status: 'pending',
            wrongQuestions: [Q_BOX.q13_1, Q_BOX.q14_2],
            initialImg: FULL_INIT,
            rounds: [{ round: 1, time: '昨日 19:30', img: FULL_CORR, status: 'pending', comment: '' }]
          },
          {
            id: 'u2_s2', code: '20250604', name: '赵宇航', score: 70, status: 'pending',
            wrongQuestions: [Q_BOX.q9, Q_BOX.q14_1],
            initialImg: FULL_INIT,
            rounds: [{ round: 1, time: '昨日 19:30', img: FULL_CORR, status: 'pending', comment: '' }]
          },
          {
            id: 'u2_s3', code: '20250608', name: '周浩然', score: 85, status: 'passed', grade: '订正合格',
            wrongQuestions: [Q_BOX.q13_1],
            initialImg: FULL_INIT,
            rounds: [{ round: 1, time: '昨日 19:30', img: FULL_CORR, status: 'passed', grade: '订正合格', comment: '订正合格。' }]
          }
        ]
      },
      {
        id: 'u3',
        title: '第五章 作业2 硫酸 硫酸根离子的检验',
        classesText: '高二(6)班',
        time: '09-10 09:15',
        students: [
          {
            id: 'u3_s1', code: '20250605', name: '孙佳怡', score: 84, status: 'passed', grade: '订正合格',
            wrongQuestions: [Q_BOX.q13_1],
            initialImg: FULL_INIT,
            rounds: [{ round: 1, time: '09-11 11:00', img: FULL_CORR, status: 'passed', grade: '订正合格', comment: '已核对通过。' }]
          }
        ]
      },
      {
        id: 'u4',
        title: '第五章 单元检测 非金属元素综合训练',
        classesText: '高二(7)班',
        time: '09-18 15:05',
        students: [
          {
            id: 'u4_s1', code: '20250701', name: '许晨曦', score: 78, status: 'unsubmitted',
            wrongQuestions: [Q_BOX.q14_2],
            initialImg: FULL_INIT,
            rounds: []
          }
        ]
      }
    ],

    // 题目分析数据（与真实整卷题目完全对应）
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

    // 班级学生订正完整数据集（均使用双栏整卷图）
    classes: {
      '高二(6)班': [
        {
          id: 's1', code: '20250601', name: '张子轩', score: 66,
          status: 'resubmit',
          wrongQuestions: [Q_BOX.q13_1, Q_BOX.q14_1, Q_BOX.q14_2],
          initialImg: FULL_INIT,
          rounds: [
            {
              round: 1,
              time: '昨日 20:15',
              img: FULL_INIT,
              status: 'rejected',
              rejectReasons: ['漏订部分错题', '订正过程缺失'],
              rejectQuestions: ['第14题(1)', '第14题(2)'],
              comment: '第14题(2)白磷键能计算未订正，请补全计算过程后重新扫描。'
            },
            {
              round: 2,
              time: '今日 09:42',
              img: FULL_CORR,
              status: 'pending',
              comment: ''
            }
          ]
        },
        {
          id: 's2', code: '20250602', name: '李明哲', score: 72,
          status: 'pending',
          wrongQuestions: [Q_BOX.q9, Q_BOX.q13_1, Q_BOX.q14_2],
          initialImg: FULL_INIT,
          rounds: [
            { round: 1, time: '今日 09:42', img: FULL_CORR, status: 'pending', comment: '' }
          ]
        },
        {
          id: 's3', code: '20250603', name: '王语嫣', score: 78,
          status: 'pending',
          wrongQuestions: [Q_BOX.q13_2, Q_BOX.q14_1, Q_BOX.q14_2],
          initialImg: FULL_INIT,
          rounds: [
            { round: 1, time: '今日 09:42', img: FULL_CORR, status: 'pending', comment: '' }
          ]
        },
        {
          id: 's4', code: '20250604', name: '赵宇航', score: 70,
          status: 'pending',
          wrongQuestions: [Q_BOX.q11, Q_BOX.q14_2],
          initialImg: FULL_INIT,
          rounds: [
            { round: 1, time: '今日 09:42', img: FULL_CORR, status: 'pending', comment: '' }
          ]
        },
        {
          id: 's5', code: '20250605', name: '孙佳怡', score: 82,
          status: 'pending',
          wrongQuestions: [Q_BOX.q13_1, Q_BOX.q14_1],
          initialImg: FULL_INIT,
          rounds: [
            { round: 1, time: '今日 09:42', img: FULL_CORR, status: 'pending', comment: '' }
          ]
        },
        {
          id: 's6', code: '20250606', name: '陈思远', score: 62,
          status: 'rejected',
          wrongQuestions: [Q_BOX.q9, Q_BOX.q13_1, Q_BOX.q14_2],
          initialImg: FULL_INIT,
          rounds: [
            {
              round: 1,
              time: '昨日 21:05',
              img: FULL_INIT,
              status: 'rejected',
              rejectReasons: ['疑似未订正重复提交', '漏订部分错题'],
              rejectQuestions: ['第13题(1)', '第14题(2)'],
              comment: '整卷右栏未看到红笔订正痕迹，请认真订正第13、14题后重扫。'
            }
          ]
        },
        {
          id: 's7', code: '20250607', name: '刘思琪', score: 88,
          status: 'passed',
          grade: '优秀订正',
          wrongQuestions: [Q_BOX.q14_2],
          initialImg: FULL_INIT,
          rounds: [
            { round: 1, time: '今日 08:20', img: FULL_CORR, status: 'passed', grade: '优秀订正', comment: '红笔留痕清晰，白磷键能思路已纠正！' }
          ]
        },
        {
          id: 's8', code: '20250608', name: '周浩然', score: 84,
          status: 'passed',
          grade: '订正合格',
          wrongQuestions: [Q_BOX.q14_1],
          initialImg: FULL_INIT,
          rounds: [
            { round: 1, time: '今日 08:20', img: FULL_CORR, status: 'passed', grade: '订正合格', comment: '订正认真，过程完整。' }
          ]
        },
        {
          id: 's9', code: '20250609', name: '吴雨欣', score: 76,
          status: 'passed',
          grade: '订正合格',
          wrongQuestions: [Q_BOX.q13_1, Q_BOX.q14_2],
          initialImg: FULL_INIT,
          rounds: [
            { round: 1, time: '今日 08:20', img: FULL_CORR, status: 'passed', grade: '订正合格', comment: '订正到位。' }
          ]
        },
        {
          id: 's10', code: '20250610', name: '林嘉豪', score: 64,
          status: 'unsubmitted',
          wrongQuestions: [Q_BOX.q9, Q_BOX.q13_1, Q_BOX.q14_2],
          initialImg: FULL_INIT,
          rounds: []
        },
        {
          id: 's11', code: '20250611', name: '周雨彤', score: 74,
          status: 'unsubmitted',
          wrongQuestions: [Q_BOX.q13_2, Q_BOX.q14_2],
          initialImg: FULL_INIT,
          rounds: []
        },
        {
          id: 's12', code: '20250612', name: '郑博文', score: 58,
          status: 'unsubmitted',
          wrongQuestions: [Q_BOX.q12, Q_BOX.q13_1, Q_BOX.q14_1],
          initialImg: FULL_INIT,
          rounds: []
        },
        {
          id: 's13', code: '20250613', name: '何佳琪', score: 100,
          status: 'exempt',
          wrongQuestions: [],
          initialImg: FULL_INIT,
          rounds: []
        },
        {
          id: 's14', code: '20250614', name: '高紫悦', score: 100,
          status: 'exempt',
          wrongQuestions: [],
          initialImg: FULL_INIT,
          rounds: []
        },
        {
          id: 's15', code: '20250615', name: '黄子墨', score: null,
          status: 'missing',
          wrongQuestions: [],
          initialImg: '',
          rounds: []
        }
      ],
      '高二(7)班': [
        {
          id: 'c7_5', code: '20250705', name: '林子轩', score: 77,
          status: 'resubmit',
          wrongQuestions: [Q_BOX.q9, Q_BOX.q14_1],
          initialImg: FULL_INIT,
          rounds: [
            { round: 1, time: '昨日 18:50', img: FULL_CORR, status: 'rejected', rejectReasons: ['漏订部分错题'], rejectQuestions: ['第9题'], comment: '[第9题] 漏订，请补齐' },
            { round: 2, time: '今日 09:25', img: FULL_CORR, status: 'pending', comment: '' }
          ]
        },
        {
          id: 'c7_1', code: '20250701', name: '许晨曦', score: 74,
          status: 'pending',
          wrongQuestions: [Q_BOX.q13_1, Q_BOX.q14_2],
          initialImg: FULL_INIT,
          rounds: [{ round: 1, time: '今日 09:10', img: FULL_CORR, status: 'pending', comment: '' }]
        },
        {
          id: 'c7_6', code: '20250706', name: '沈佳宁', score: 64,
          status: 'rejected',
          wrongQuestions: [Q_BOX.q13_1, Q_BOX.q14_2],
          initialImg: FULL_INIT,
          rounds: [{ round: 1, time: '今日 09:05', img: FULL_CORR, status: 'rejected', rejectReasons: ['订正答案仍有误'], rejectQuestions: ['第14题(2)'], comment: '[第14题(2)] 计算仍有误，请重算' }]
        },
        {
          id: 'c7_2', code: '20250702', name: '马骏驰', score: 68,
          status: 'passed',
          grade: '订正合格',
          wrongQuestions: [Q_BOX.q14_2],
          initialImg: FULL_INIT,
          rounds: [{ round: 1, time: '今日 09:10', img: FULL_CORR, status: 'passed', grade: '订正合格', comment: '思路正确。' }]
        },
        {
          id: 'c7_3', code: '20250703', name: '罗欣怡', score: 60,
          status: 'unsubmitted',
          wrongQuestions: [Q_BOX.q13_1],
          initialImg: FULL_INIT,
          rounds: []
        },
        {
          id: 'c7_4', code: '20250704', name: '宋泽宇', score: 100,
          status: 'exempt',
          wrongQuestions: [],
          initialImg: FULL_INIT,
          rounds: []
        }
      ]
    },

    // 校级基础统计池（高二(6)班与高二(7)班实时合并）
    schoolBase: {
      classes: [
        { grade: '高二', name: '高二(6)班', subject: '化学', teacher: '徐老师', assignments: 12, liveClassKey: '高二(6)班', baseNeed: 410, baseSubmitted: 368, baseReviewed: 356, basePassed: 325, baseRejected: 31 },
        { grade: '高二', name: '高二(7)班', subject: '化学', teacher: '徐老师', assignments: 12, liveClassKey: '高二(7)班', baseNeed: 396, baseSubmitted: 342, baseReviewed: 330, basePassed: 302, baseRejected: 28 },
        { grade: '高二', name: '高二(3)班', subject: '数学', teacher: '邵老师', assignments: 15, baseNeed: 520, baseSubmitted: 482, baseReviewed: 470, basePassed: 432, baseRejected: 38 },
        { grade: '高二', name: '高二(5)班', subject: '物理', teacher: '白老师', assignments: 10, baseNeed: 360, baseSubmitted: 254, baseReviewed: 198, basePassed: 176, baseRejected: 22 },
        { grade: '高一', name: '高一(1)班', subject: '数学', teacher: '穆老师', assignments: 14, baseNeed: 490, baseSubmitted: 446, baseReviewed: 432, basePassed: 398, baseRejected: 34 },
        { grade: '高一', name: '高一(4)班', subject: '英语', teacher: '周老师', assignments: 11, baseNeed: 380, baseSubmitted: 334, baseReviewed: 312, basePassed: 288, baseRejected: 24 },
        { grade: '高三', name: '高三(2)班', subject: '化学', teacher: '林老师', assignments: 16, baseNeed: 540, baseSubmitted: 508, baseReviewed: 495, basePassed: 458, baseRejected: 37 },
        { grade: '高三', name: '高三(1)班', subject: '物理', teacher: '韩老师', assignments: 15, baseNeed: 510, baseSubmitted: 362, baseReviewed: 286, basePassed: 254, baseRejected: 32 },
        { grade: '高三', name: '高三(6)班', subject: '语文', teacher: '宋老师', assignments: 9, baseNeed: 310, baseSubmitted: 264, baseReviewed: 250, basePassed: 235, baseRejected: 15 }
      ],
      weeklyTrend: [
        { week: '第9周', submit: 74, review: 68 },
        { week: '第10周', submit: 79, review: 74 },
        { week: '第11周', submit: 82, review: 79 },
        { week: '第12周', submit: 85, review: 83 },
        { week: '第13周', submit: 87, review: 86 },
        { week: '本周', submit: 89, review: 88 }
      ]
    }
  };
};
