// Lumaquill: invented input content in en-US and zh-CN, built from the company's facts.md.
export default {
  id: 'lumaquill',
  template: null,
  name: { 'en-US': 'Lumaquill', 'zh-CN': 'Lumaquill' },
  brief: {
    'en-US': [
      '- Lumaquill · Production Postgres, without the pager · reliability briefing, Q1 2027',
      '- Median failover time fell from 41 seconds in Q1 to 33 seconds in Q2, 19 seconds in Q3 and 9 seconds in Q4, a drop of 78%.',
      '- The managed Postgres platform ran 1,240 production clusters across 86 customers in Q4.',
      '- Automated failover handled 92% of incident recoveries in Q4, up from 48% in Q1.',
      '- Pageable on-call alerts fell from 610 a month in Q1 to 140 a month in Q4.',
      '- Planned maintenance completed without an unplanned failover in 98.6% of cases in Q4.',
      '- Ask: extend automated failover to the remaining 96 production clusters by the end of Q2 2027.',
    ].join('\n'),
    'zh-CN': [
      '- Lumaquill · 生产环境的 Postgres，不用再带传呼机 · 可靠性简报，2027 年第一季度',
      '- 故障切换中位时间从第一季度的 41 秒降到第二季度 33 秒、第三季度 19 秒、第四季度 9 秒，下降 78%。',
      '- 第四季度，托管 Postgres 平台运行着 86 家客户的 1,240 个生产集群。',
      '- 第四季度自动故障切换处理了 92% 的事故恢复，第一季度是 48%。',
      '- 可呼叫值班的告警从第一季度每月 610 次降到第四季度每月 140 次。',
      '- 第四季度计划维护中有 98.6% 没有发生非计划故障切换。',
      '- 请求：在 2027 年第二季度结束前，把自动故障切换扩展到剩余 96 个生产集群。',
    ].join('\n'),
  },
  notes: {
    'en-US': [
      'reliability briefing prep q1 2027',
      'failover median 41s q1 / 33s q2 / 19s q3 / 9s q4 - down 78%',
      '1,240 production clusters, 86 customers (q4)',
      'auto failover 92% of recoveries q4 vs 48% q1',
      'pageable alerts 610/mo q1 -> 140/mo q4',
      'planned maintenance 98.6% no unplanned failover q4',
      'remaining manual clusters: 96 - why? customer policy / old config? plan waves q1+q2',
      'risks: false failover, split brain, multi-region - canary + maintenance freeze',
      'availability 99.98% q4? support tickets -34%? keep numbers simple',
      'code panel idea: promote replica SQL... keep it short',
      'ask: extend to all by end q2 2027 - target median <10s, auto >=95%, alerts <100/mo',
    ].join('\n'),
    'zh-CN': [
      '可靠性简报准备 - 2027 第一季度',
      '故障切换中位数 41 秒 Q1 / 33 秒 Q2 / 19 秒 Q3 / 9 秒 Q4 - 降 78%',
      '1,240 个生产集群，86 家客户（Q4）',
      '自动切换处理 92% 恢复（Q4），Q1 是 48%',
      '可呼叫告警 610 次/月 Q1 -> 140 次/月 Q4',
      '计划维护 98.6% 无非计划切换（Q4）',
      '还剩 96 个手动集群 - 为什么？客户策略 / 旧配置？分两批 Q1 Q2',
      '风险：误切换、脑裂、跨区域 - 金丝雀 + 维护冻结',
      '可用性 99.98% Q4？工单 -34%？数字别太多',
      '代码面板想法：提升副本 SQL……简短',
      '请求：Q2 2027 底扩展到全部 - 目标中位 <10 秒、自动 >=95%、告警 <100/月',
    ].join('\n'),
  },
  slides: {
    'en-US': [
      { title: 'Production Postgres, without the pager', subtitle: 'Reliability briefing · Q1 2027 · 1,240 production clusters across 86 customers' },
      { title: 'Failover in four quarters', bullets: ['Median failover time: 41 s in Q1, 33 s in Q2, 19 s in Q3, 9 s in Q4', 'The Q1 to Q4 drop is 78%', '1,240 production clusters across 86 customers in Q4', 'Availability reached 99.98% in Q4'] },
      { title: 'What automated failover changed', bullets: ['Automated failover handled 92% of recoveries in Q4, up from 48% in Q1', 'Pageable on-call alerts fell from 610 a month to 140 a month', 'Planned maintenance without an unplanned failover: 98.6% in Q4', 'Support tickets fell 34% from Q1 to Q4'] },
      { title: 'How we measure failover', bullets: ['Time from primary loss to client reconnect', 'Median across all recovered incidents in the quarter', 'Planned maintenance excluded from the median', 'Each quarter uses the same 1,240-cluster estate'] },
      { title: 'The remaining manual clusters', bullets: ['96 of 1,240 production clusters still require manual failover', 'Most were configured before automated promotion existed', 'Others keep manual control for a customer policy', 'Target: automate all 96 by the end of Q2 2027'] },
      { title: 'What still pages a human', bullets: ['8% of Q4 recoveries needed a human decision', 'Replica lag and network partitions are the main causes', 'A human approves cross-region promotion', 'Runbooks are kept in the same repository as the cluster configuration'] },
      { title: 'Guardrails before wider rollout', bullets: ['Canary clusters receive changes first for 14 days', 'Failover is frozen during planned maintenance windows', 'Cross-region failover needs manual approval', 'Every automated action is recorded with a cluster and timestamp'] },
      { title: 'Plan for Q1 and Q2 2027', bullets: ['Wave one: 30 clusters in Q1', 'Wave two: 66 clusters in Q2', 'All 1,240 production clusters automated by 30 June 2027', 'Training for customer teams in each wave'] },
      { title: 'What we ask', bullets: ['Approve extending automated failover to the remaining 96 clusters', 'Target median failover below 10 seconds', 'Target automated recovery above 95%; pageable alerts below 100 a month', 'brand@lumaquill.example.com'] },
    ],
    'zh-CN': [
      { title: '生产环境的 Postgres，不用再带传呼机', subtitle: '可靠性简报 · 2027 年第一季度 · 86 家客户的 1,240 个生产集群' },
      { title: '四个季度的故障切换', bullets: ['故障切换中位时间：第一季度 41 秒、第二季度 33 秒、第三季度 19 秒、第四季度 9 秒', '第一季度到第四季度下降 78%', '第四季度共 86 家客户、1,240 个生产集群', '第四季度可用性达到 99.98%'] },
      { title: '自动故障切换带来了什么', bullets: ['第四季度自动故障切换处理 92% 的恢复，第一季度为 48%', '可呼叫值班告警从每月 610 次降到 140 次', '第四季度计划维护中 98.6% 没有非计划故障切换', '支持工单比第一季度减少 34%'] },
      { title: '我们怎样衡量故障切换', bullets: ['从主节点失联到客户端重新连接的时间', '取当季所有已恢复事故的中位数', '计划维护不计入中位数', '每个季度统计同一批 1,240 个集群'] },
      { title: '仍然手动切换的集群', bullets: ['1,240 个生产集群中还有 96 个需要手动切换', '多数是在自动提升功能出现前配置的', '另一些是客户策略要求保留手动控制', '目标：2027 年第二季度结束前全部自动化'] },
      { title: '仍然会呼叫人工的情况', bullets: ['第四季度 8% 的恢复需要人工决定', '副本延迟和网络分区是主要原因', '跨区域提升由人工批准', '运行手册和集群配置放在同一个仓库'] },
      { title: '扩大范围前的护栏', bullets: ['变更先在金丝雀集群运行 14 天', '计划维护窗口期间冻结故障切换', '跨区域切换需要人工批准', '每次自动操作都记录集群和时间'] },
      { title: '2027 年第一、二季度计划', bullets: ['第一批：第一季度 30 个集群', '第二批：第二季度 66 个集群', '2027 年 6 月 30 日前全部 1,240 个生产集群自动化', '每一批都为客户团队安排培训'] },
      { title: '请求批准', bullets: ['批准把自动故障切换扩展到剩余 96 个集群', '目标故障切换中位数低于 10 秒', '自动恢复目标高于 95%；可呼叫告警低于每月 100 次', 'brand@lumaquill.example.com'] },
    ],
  },
  report: {
    'en-US': {
      title: 'Production Postgres, without the pager',
      subtitle: 'Reliability briefing and 2027 failover plan',
      meta: ['Lumaquill · Internal · lumaquill.example.com', 'Q1 2027', 'All figures are invented.'],
      sections: [
        { heading: '1. Summary and recommendation', paragraphs: [
          'Median failover time on the Lumaquill managed Postgres platform fell from 41 seconds in Q1 2026 to 33 seconds in Q2, 19 seconds in Q3 and 9 seconds in Q4. The Q1 to Q4 drop is 78%. In Q4 the platform ran 1,240 production clusters across 86 customers.',
          'Automated failover handled 92% of incident recoveries in Q4, up from 48% in Q1. Pageable on-call alerts fell from 610 a month to 140 a month. We ask the product board to approve extending automated failover to the remaining 96 production clusters by the end of Q2 2027.',
        ] },
        { heading: '2. How we measure failover', paragraphs: [
          'Failover time is the time from primary loss to client reconnect. The quarterly figure is the median across all recovered incidents in that quarter, excluding planned maintenance. Every quarter uses the same 1,240-cluster estate.',
          'We report the median rather than the mean because a small number of long recoveries would hide the typical experience. The median answers the question a customer asks: how long will a normal failover take?',
        ], table: {
          caption: 'Median failover time and automation, 2026',
          head: ['Quarter', 'Median failover', 'Automated recoveries', 'Pageable alerts / month', 'Maintenance without unplanned failover'],
          rows: [['Q1 2026', '41 s', '48%', '610', '94.2%'], ['Q2 2026', '33 s', '61%', '420', '96.0%'], ['Q3 2026', '19 s', '79%', '260', '97.4%'], ['Q4 2026', '9 s', '92%', '140', '98.6%']],
          note: 'Figures are invented.',
        } },
        { heading: '3. What changed in the platform', paragraphs: [
          'Three changes drove the improvement. Health checks became more accurate, so a failed primary was detected sooner. Promotion of the replica moved into the same region, cutting the client reconnect path. Runbooks were simplified and moved into the same repository as the cluster configuration.',
          'The result is visible in the quarterly table: median failover fell each quarter, automated recovery rose from 48% to 92%, and pageable alerts fell by 77% from 610 a month to 140. Planned maintenance without an unplanned failover reached 98.6% in Q4.',
        ] },
        { heading: '4. The remaining manual clusters', paragraphs: [
          'Of the 1,240 production clusters, 96 still require manual failover. Most were configured before automated promotion existed. Others keep manual control because a customer policy requires a human to approve every promotion.',
          'The plan is to move those 96 clusters in two waves: 30 in Q1 2027 and 66 in Q2 2027. Customer teams receive training in each wave. The target is to have all 1,240 production clusters on automated failover by 30 June 2027.',
        ] },
        { heading: '5. What still pages a human', paragraphs: [
          'Eight percent of Q4 recoveries needed a human decision. Replica lag and network partitions are the main causes. Cross-region promotion also needs a human approval, even on a fully automated cluster.',
          'The target is not zero pages: it is fewer, better pages. We aim for automatic recovery above 95% and pageable alerts below 100 a month, with a median failover below 10 seconds. Those three measures are reported together at each quarterly review.',
        ] },
        { heading: '6. Risks and guardrails', paragraphs: [
          'False failover is the main risk: a healthy primary marked as failed could create a split brain. Guardrails include canary clusters that receive changes first for 14 days, a failover freeze during planned maintenance windows, and a manual approval for cross-region promotion.',
          'Every automated action is recorded with the cluster and the timestamp. A failed canary rolls the change back before the next wave. The internal runbook uses short mono labels so on-call engineers can read the event log quickly.',
        ] },
        { heading: '7. Plan for Q1 and Q2 2027', paragraphs: [
          'Wave one covers 30 clusters in Q1 2027. Wave two covers the remaining 66 in Q2 2027. Each wave starts with canary clusters, then moves to the rest after 14 days without a regression.',
          'Customer teams receive a training session in each wave and a short runbook for the new behaviour. By 30 June 2027 all 1,240 production clusters should be on automated failover, and the three targets should be reported at the quarterly review.',
        ] },
        { heading: '8. Decision requested', paragraphs: [
          'We ask the product board to approve extending automated failover to the remaining 96 production clusters by the end of Q2 2027, with the wave plan above and the three success measures: median failover below 10 seconds, automated recovery above 95%, and pageable alerts below 100 a month.',
          'The platform is managed Postgres for production, and the goal is plain: production Postgres without the pager. Questions may go to brand@lumaquill.example.com.',
        ] },
      ],
    },
    'zh-CN': {
      title: '生产环境的 Postgres，不用再带传呼机',
      subtitle: '可靠性简报与 2027 年故障切换计划',
      meta: ['Lumaquill · 内部 · lumaquill.example.com', '2027 年第一季度', '所有数字均为虚构。'],
      sections: [
        { heading: '1. 摘要与建议', paragraphs: [
          'Lumaquill 托管 Postgres 平台的故障切换中位时间从 2026 年第一季度的 41 秒降到第二季度 33 秒、第三季度 19 秒、第四季度 9 秒，第一季度到第四季度下降 78%。第四季度平台运行着 86 家客户的 1,240 个生产集群。',
          '第四季度自动故障切换处理了 92% 的事故恢复，第一季度为 48%。可呼叫值班告警从每月 610 次降到每月 140 次。请产品委员会批准在 2027 年第二季度结束前，把自动故障切换扩展到剩余 96 个生产集群。',
        ] },
        { heading: '2. 我们怎样衡量故障切换', paragraphs: [
          '故障切换时间指从主节点失联到客户端重新连接的时间。季度数字取当季所有已恢复事故的中位数，计划维护不计入。每个季度统计同一批 1,240 个集群。',
          '我们报告的是中位数而不是平均数，因为少数长时间恢复会掩盖多数人的实际体验。中位数回答的是客户真正关心的问题：一次正常切换需要多久？',
        ], table: {
          caption: '2026 年故障切换中位时间与自动化程度',
          head: ['季度', '中位切换时间', '自动恢复占比', '可呼叫告警/月', '计划维护无非计划切换'],
          rows: [['2026 Q1', '41 秒', '48%', '610', '94.2%'], ['2026 Q2', '33 秒', '61%', '420', '96.0%'], ['2026 Q3', '19 秒', '79%', '260', '97.4%'], ['2026 Q4', '9 秒', '92%', '140', '98.6%']],
          note: '数字均为虚构。',
        } },
        { heading: '3. 平台改了什么', paragraphs: [
          '改善来自三项改动。健康检查更准确，主节点失败能更早发现。副本提升移到同一区域，缩短客户端重连路径。运行手册简化后与集群配置放在同一个仓库。',
          '季度表能看出结果：中位切换时间逐季下降，自动恢复占比从 48% 升到 92%，可呼叫告警从每月 610 次降到 140 次，降幅 77%。第四季度计划维护中 98.6% 没有发生非计划切换。',
        ] },
        { heading: '4. 仍然手动切换的集群', paragraphs: [
          '1,240 个生产集群中还有 96 个需要手动切换。多数是在自动提升功能出现前配置的；另一些是客户策略要求每次提升都由人工批准。',
          '计划分两批迁移这 96 个集群：2027 年第一季度 30 个，第二季度 66 个。每一批都为客户团队安排培训。目标是 2027 年 6 月 30 日前全部 1,240 个生产集群使用自动故障切换。',
        ] },
        { heading: '5. 仍然会呼叫人工的情况', paragraphs: [
          '第四季度 8% 的恢复需要人工决定。主要原因是副本延迟和网络分区。跨区域提升即使在全自动集群上也需要人工批准。',
          '目标不是零呼叫，而是更少、更有用的呼叫。我们要求自动恢复高于 95%、可呼叫告警低于每月 100 次，故障切换中位数低于 10 秒。这三项指标在每次季度回顾一起报告。',
        ] },
        { heading: '6. 风险与护栏', paragraphs: [
          '主要风险是误切换：健康的主节点被误判为失败，可能造成脑裂。护栏包括变更先在金丝雀集群运行 14 天、计划维护窗口期间冻结切换，以及跨区域提升必须人工批准。',
          '每次自动操作都记录集群和时间。金丝雀如果失败，下一批开始前就回滚变更。内部运行手册使用简短的等宽标签，值班工程师可以快速读懂事件记录。',
        ] },
        { heading: '7. 2027 年第一、二季度计划', paragraphs: [
          '第一批在 2027 年第一季度覆盖 30 个集群；第二批在第二季度覆盖剩余 66 个。每批先运行金丝雀集群，14 天没有回退后再推进其余集群。',
          '每批都给客户团队安排一次培训和一份简短运行手册。到 2027 年 6 月 30 日，全部 1,240 个生产集群应使用自动故障切换，三项指标在季度回顾报告。',
        ] },
        { heading: '8. 请求决定', paragraphs: [
          '请产品委员会批准在 2027 年第二季度结束前把自动故障切换扩展到剩余 96 个生产集群，采用上述分批计划，并接受三项成功标准：故障切换中位数低于 10 秒、自动恢复高于 95%、可呼叫告警低于每月 100 次。',
          '平台为生产环境提供托管 Postgres，目标很直接：生产环境的 Postgres，不用再带传呼机。问题请联系 brand@lumaquill.example.com。',
        ] },
      ],
    },
  },
};
