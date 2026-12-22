// Brimmel Oat Co.: invented input content in en-US and zh-CN, built from the company's facts.md.
export default {
  id: 'brimmel',
  template: 'brimmel',
  name: { 'en-US': 'Brimmel Oat Co.', 'zh-CN': 'Brimmel 燕麦公司' },
  brief: {
    'en-US': [
      '- Brimmel Oat Co. · Spring at the breakfast table · range and doorstep review, March 2027',
      '- Weekly doorstep deliveries rose 41%, from 69,000 cartons in September to 97,000 in February.',
      '- Everyday Oat is bought by 8 in 10 subscribing households; Barista Oat passed Choc Oat in November.',
      '- Seven in ten households reorder before the last carton runs out; most order on Sunday for Tuesday.',
      '- One in four new subscribers heard about Brimmel over the fence; the returnable crate is why.',
      '- Parents ask for a smaller carton that fits a lunchbox.',
      '- Proposal: a four-week trial of a 500 ml Everyday Oat lunchbox carton in two districts on the Tuesday round, targeting 600 extra cartons a week.',
    ].join('\n'),
    'zh-CN': [
      '- Brimmel 燕麦公司 · 春季早餐桌 · 产品与送货回顾，2027 年 3 月',
      '- 每周上门送货量从 9 月的 6.9 万盒增加到 2 月的 9.7 万盒，增长 41%。',
      '- 八成订阅家庭会买 Everyday Oat；Barista Oat 在 11 月超过 Choc Oat。',
      '- 十户里有七户在最后一盒喝完前续订，多数在周日晚上订周二那一趟。',
      '- 四分之一的新订户是在篱笆边听邻居说起 Brimmel 的，他们记住的是可回收周转箱。',
      '- 有孩子的家长希望有一款能放进午餐盒的小包装。',
      '- 建议：在两个片区试行四周 500 毫升 Everyday Oat 午餐盒装，目标每周多卖 600 盒。',
    ].join('\n'),
  },
  notes: {
    'en-US': [
      'tuesday round review - mon 16 mar',
      '97k cartons/wk feb vs 69k sep +41% ok',
      'everyday still the base - 8 in 10 households, 63k wk',
      'barista passed choc in nov! 21k wk now, 10k at start',
      'parents keep saying small carton for lunchbox... smaller than 1L, two a sleeve?',
      '7 in 10 reorder before last carton - sunday night mostly - tuesday delivery',
      'crate return 96.4% - don\'t break the crate habit',
      '1 in 4 new subs from neighbour / over the fence',
      'Northfield + Priory maybe for trial? 1,800 households on tuesday',
      'target 600 extra cartons a week - price £1.80? 4p sleeve',
      'stop if round late twice or 1L drops >5%',
      'need range team yes 15 apr, launch 4 may, review 1 jun',
    ].join('\n'),
    'zh-CN': [
      '周二送货复盘 - 3 月 16 日周一',
      '2 月每周 9.7 万盒，9 月 6.9 万盒，+41%，行',
      'Everyday 还是基本盘 - 八成家庭买，每周 6.3 万盒',
      'Barista 11 月超过 Choc！现在每周 2.1 万，9 月才 1 万',
      '家长老说午餐盒要小包装……比一升小，两盒一套？',
      '十户七户在最后一盒前续订 - 周日晚上下单多 - 周二送',
      '周转箱回收率 96.4%，别把箱子习惯弄坏',
      '四分之一新订户是邻居篱笆边介绍的',
      '试销放 Northfield 和 Priory？周二这趟 1,800 户',
      '目标每周多 600 盒 - 定 £1.80？纸套 4p',
      '周二要是连着两次晚 10 分钟就停；一升装掉超过 5% 也停',
      '4 月 15 日产品会批，5 月 4 日上线，6 月 1 日复盘',
    ].join('\n'),
  },
  slides: {
    'en-US': [
      { title: 'Spring at the breakfast table', subtitle: 'Range and doorstep review · March 2027' },
      { title: 'How the doorstep round is doing', bullets: ['Weekly deliveries: 69,000 cartons in September to 97,000 in February, up 41%', '14,200 subscribing households across 18 districts', '42% of weekly orders placed on Sunday for Tuesday', 'Returnable crate return rate: 96.4%'] },
      { title: 'What households told us this winter', bullets: ['7 in 10 reorder before the last carton runs out', '3,200 households answered the winter survey', '62% of families with school-age children want a lunchbox carton', '1 in 4 new subscribers heard about Brimmel over the fence'] },
      { title: 'Two cartons, two kinds of morning', bullets: ['Everyday Oat: bought by 8 in 10 households', 'Everyday Oat: 63,000 cartons a week in February', 'Barista Oat passed Choc Oat in November', 'Barista Oat: 21,000 cartons a week in February'] },
      { title: 'Weekly doorstep deliveries by drink', bullets: ['Everyday Oat: 48,000 to 63,000 cartons a week', 'Barista Oat: 10,000 to 21,000 cartons a week', 'Choc Oat: 11,000 to 13,000 cartons a week', 'Total: 69,000 to 97,000 cartons a week, up 41%'] },
      { title: 'A lunchbox carton', bullets: ['500 ml Everyday Oat, two to a sleeve', '£1.80 a carton; sleeve adds 4p', 'Same crate, same driver, same Tuesday round', 'Target: 600 extra cartons a week'] },
      { title: 'The four-week trial', bullets: ['From 4 May 2027 in Northfield and Priory', '1,800 households on the Tuesday round', 'Review on 1 June 2027', 'Crate returns must stay above 95%'] },
      { title: 'Risks and guardrails', bullets: ['Round delay: stop if more than 10 minutes late twice', 'Trade-down: stop if one-litre orders fall over 5%', 'Capacity: 1,200 small cartons a week spare', 'Drivers record crates per stop daily'] },
      { title: 'What we ask', bullets: ['Approve the four-week trial on 15 April 2027', 'Launch on the Tuesday round from 4 May', 'Extend to four rounds only if all three targets pass', 'hello@brimmel.example.com'] },
    ],
    'zh-CN': [
      { title: '春季早餐桌', subtitle: '产品与送货回顾 · 2027 年 3 月' },
      { title: '上门送货现在怎么样', bullets: ['每周送货量：9 月 6.9 万盒，2 月 9.7 万盒，增长 41%', '18 个片区，14,200 个订阅家庭', '42% 的订单在周日晚上下单，周二送达', '可回收周转箱回收率：96.4%'] },
      { title: '这个冬天家庭告诉我们的事', bullets: ['十户里有七户在最后一盒喝完前续订', '3,200 个家庭参与冬季调查', '有学龄孩子的家庭里，62% 想要午餐盒小包装', '四分之一新订户是在篱笆边听邻居介绍 Brimmel 的'] },
      { title: '两盒燕麦，两种早晨', bullets: ['Everyday Oat：八成家庭购买', 'Everyday Oat：2 月每周 6.3 万盒', 'Barista Oat 在 11 月超过 Choc Oat', 'Barista Oat：2 月每周 2.1 万盒'] },
      { title: '按饮品分的每周上门送货量', bullets: ['Everyday Oat：每周 4.8 万盒增至 6.3 万盒', 'Barista Oat：每周 1 万盒增至 2.1 万盒', 'Choc Oat：每周 1.1 万盒增至 1.3 万盒', '合计：每周 6.9 万盒增至 9.7 万盒，增长 41%'] },
      { title: '午餐盒装', bullets: ['500 毫升 Everyday Oat，两盒一套', '每盒 £1.80，纸套增加 4p', '同一个周转箱、同一位司机、周二同一趟', '目标：每周多卖 600 盒'] },
      { title: '四周试销', bullets: ['2027 年 5 月 4 日起，在 Northfield 和 Priory', '周二这趟覆盖 1,800 个家庭', '2027 年 6 月 1 日复盘', '周转箱回收率必须保持在 95% 以上'] },
      { title: '风险与停试条件', bullets: ['送货延误：连续两次晚超过 10 分钟就停', '降级购买：一升装订单下降超过 5% 就停', '产能：每周还有 1,200 小盒余量', '司机每天记录每站周转箱数'] },
      { title: '请求批准', bullets: ['2027 年 4 月 15 日批准四周试销', '5 月 4 日起在周二这趟上线', '三项指标都达标才扩展到四趟', 'hello@brimmel.example.com'] },
    ],
  },
  report: {
    'en-US': {
      title: 'Spring at the breakfast table',
      subtitle: 'Range and doorstep review 2027',
      meta: ['Brimmel Oat Co. · For our team only', 'March 2027', 'All figures are invented for this review.'],
      sections: [
        { heading: '1. Recommendation', paragraphs: [
          'We recommend a four-week trial of a 500 ml Everyday Oat carton on the Tuesday doorstep round in Northfield and Priory. The trial targets 600 extra cartons a week and keeps the returnable crate unchanged. If it clears its volume and return targets, we would extend it to four more rounds before the autumn.',
          'The case rests on two facts from the winter subscriber survey: parents ask for a smaller carton that fits a lunchbox, and the Tuesday round is already the week\'s largest. A smaller carton adds a morning use without adding a second delivery day.',
        ] },
        { heading: '2. The doorstep round in numbers', paragraphs: [
          'Weekly doorstep deliveries rose from 69,000 cartons in September to 97,000 in February, an increase of 41%. The round serves 14,200 subscribing households across 18 districts, with 42% of weekly orders placed on Sunday evening for Tuesday delivery. The returnable crate comes back on 96.4% of deliveries.',
          'Everyday Oat remains the anchor of the crate, bought by 8 in 10 subscribing households. Barista Oat passed Choc Oat in November and is our fastest-growing carton. One in four new subscribers first heard about Brimmel over the fence from a neighbour.',
        ] },
        { heading: '3. Weekly deliveries by drink', paragraphs: [
          'Barista Oat grew fastest, from 10,000 to 21,000 cartons a week, as households bought it for weekend coffee and kept using it through the week. Choc Oat grew more slowly, from 11,000 to 13,000, and Everyday Oat carried the base, up 31% to 63,000 cartons.',
          'A 500 ml carton would sit beside the one-litre cartons, not replace them. The crate keeps six one-litre cartons; the trial adds up to six lunchbox cartons to the same crate count.',
        ], table: {
          caption: 'Weekly doorstep deliveries by drink, September to February',
          head: ['Drink', 'September', 'February', 'Change'],
          rows: [['Everyday Oat', '48,000', '63,000', '+31%'], ['Barista Oat', '10,000', '21,000', '+110%'], ['Choc Oat', '11,000', '13,000', '+18%'], ['Total', '69,000', '97,000', '+41%']],
          note: 'Cartons a week. Figures are invented.',
        } },
        { heading: '4. What households told us', paragraphs: [
          'Seven in ten households reorder before the last carton runs out, and most order on a Sunday evening for the Tuesday round. In the winter survey of 3,200 households, 62% of families with school-age children said they would buy a smaller carton for lunchboxes.',
          'The returnable crate is what people tell their neighbours about: one in four new subscribers heard about us over the fence. Any change to the round has to protect that habit, so the trial keeps the same crate, the same driver and the same delivery day.',
        ] },
        { heading: '5. The trial design', paragraphs: [
          'The trial runs for four weeks from 4 May 2027 in the Northfield and Priory postcode districts, covering 1,800 households on the Tuesday round. We will offer a 500 ml Everyday Oat carton at £1.80, packed two to a sleeve, with a target of 600 extra cartons a week by week four.',
          'Success needs three measures: at least 600 extra cartons a week, a reorder rate for trial households at or above the 70% round average, and crate returns held above 95%. The current return rate is 96.4%.',
        ] },
        { heading: '6. Capacity and cost', paragraphs: [
          'The carton line has spare capacity of 1,200 small cartons a week without a second shift; a sleeve adds 4p per carton. The trial would use under half of that capacity, and no new driver hours are planned.',
          'If the trial reaches 600 cartons a week, the contribution after packaging and delivery is £0.46 a carton, about £276 a week before fixed costs. A full rollout to four rounds would be reviewed only after the trial.',
        ] },
        { heading: '7. Risks and guardrails', paragraphs: [
          'The main risk is that a small carton takes space in the crate and slows the Tuesday round. Drivers will record crates per stop daily, and the trial stops if the round runs more than 10 minutes late on two consecutive Tuesdays.',
          'The second risk is that a lunchbox buyer trades down from the one-litre carton. We will compare one-litre orders in trial households with the same week last year and stop if they fall by more than 5%.',
        ] },
        { heading: '8. Decision and next steps', paragraphs: [
          'We ask the range team to approve the four-week trial on 15 April 2027, with a launch on the Tuesday round from 4 May. The first review will be on 1 June, using cartons sold, reorder rate and crate returns.',
          'If the trial clears all three measures, we will bring a proposal to extend to four rounds from September. If it misses any measure, the small carton will be withdrawn and the one-litre range left unchanged.',
        ] },
      ],
    },
    'zh-CN': {
      title: '春季早餐桌',
      subtitle: '2027 年产品与上门送货回顾',
      meta: ['Brimmel 燕麦公司 · 仅供内部', '2027 年 3 月', '本回顾中的所有数字均为虚构。'],
      sections: [
        { heading: '1. 建议', paragraphs: [
          '建议在 Northfield 和 Priory 两个片区的周二上门送货中，试行四周 500 毫升 Everyday Oat 午餐盒装。试销目标为每周多卖 600 盒，并保持可回收周转箱不变。如果销量和回收率达标，秋季前再考虑扩展到另外四趟。',
          '依据来自冬季订阅家庭调查的两点：有孩子的家长希望有小包装放进午餐盒；周二的送货趟已经是全周最大的一趟。小包装增加的是早餐场景，不需要再加一个送货日。',
        ] },
        { heading: '2. 上门送货的基本盘', paragraphs: [
          '每周上门送货量从 9 月的 6.9 万盒增加到 2 月的 9.7 万盒，增长 41%。目前覆盖 18 个片区、14,200 个订阅家庭；42% 的每周订单在周日晚上下单，周二送达。可回收周转箱的回收率是 96.4%。',
          'Everyday Oat 仍是周转箱里的主力，八成订阅家庭都会买。Barista Oat 在 11 月超过 Choc Oat，是增长最快的单品。四分之一的新订户是在篱笆边听邻居说起 Brimmel 的。',
        ] },
        { heading: '3. 按饮品分的每周送货量', paragraphs: [
          'Barista Oat 增长最快，从每周 1 万盒增加到 2.1 万盒，家庭周末做咖啡时买它，工作日也继续用。Choc Oat 从 1.1 万盒增加到 1.3 万盒，增长较慢；Everyday Oat 承担基本盘，增长 31% 至每周 6.3 万盒。',
          '500 毫升装与一升装并存，不会取代一升装。周转箱仍按六盒一升装计算，试销只是在同一箱数里最多再加六盒午餐盒装。',
        ], table: {
          caption: '按饮品分的每周上门送货量，9 月到 2 月',
          head: ['饮品', '9 月', '2 月', '变化'],
          rows: [['Everyday Oat', '48,000', '63,000', '+31%'], ['Barista Oat', '10,000', '21,000', '+110%'], ['Choc Oat', '11,000', '13,000', '+18%'], ['合计', '69,000', '97,000', '+41%']],
          note: '单位为每周盒数。数字为虚构。',
        } },
        { heading: '4. 家庭反馈', paragraphs: [
          '十户里有七户在最后一盒喝完前续订，多数在周日晚上下单，等周二那一趟。冬季调查共回收 3,200 个家庭问卷；有学龄孩子的家庭中，62% 表示愿意买小包装放进午餐盒。',
          '可回收周转箱是邻居之间会提起的事：四分之一的新订户是在篱笆边听来的。任何改动都要保护这个习惯，所以试销沿用同一个周转箱、同一位司机、同一个送货日。',
        ] },
        { heading: '5. 试销设计', paragraphs: [
          '试销从 2027 年 5 月 4 日开始，为期四周，范围是 Northfield 和 Priory 两个邮编片区周二这趟的 1,800 个家庭。500 毫升 Everyday Oat 定价 £1.80，两盒一套，目标到第四周每周多卖 600 盒。',
          '达标要同时看三项：每周至少多卖 600 盒；试销家庭的续订率达到或超过全趟平均的 70%；周转箱回收率保持在 95% 以上。当前回收率是 96.4%。',
        ] },
        { heading: '6. 产能与成本', paragraphs: [
          '小盒产线不加班时每周还有 1,200 盒余量；纸套每盒增加 4p。试销只用到其中不到一半，也不需要增加司机工时。',
          '如果达到每周 600 盒，扣除包装和送货后的单盒贡献是 £0.46，固定成本前约每周 £276。是否推广到四趟，要等试销结束再评估。',
        ] },
        { heading: '7. 风险与停试条件', paragraphs: [
          '主要风险是小盒占周转箱空间，拖慢周二这趟。司机每天记录每站周转箱数；如果连续两个周二晚超过 10 分钟，试销立即停止。',
          '第二个风险是午餐盒顾客从一升装降级购买。我们会把试销家庭的一升装订单与去年同一周比较，如果下降超过 5% 就停止试销。',
        ] },
        { heading: '8. 决定与下一步', paragraphs: [
          '请产品会在 2027 年 4 月 15 日批准为期四周的试销，5 月 4 日起在周二这趟上线。6 月 1 日第一次复盘，查看销量、续订率和周转箱回收率。',
          '三项指标全部达标，就在 9 月提交扩展到四趟的方案；任何一项未达标，就撤回小包装，一升装产品线保持不变。',
        ] },
      ],
    },
  },
};
