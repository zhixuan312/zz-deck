// Tarvenby Logistics: invented input content in en-US and zh-CN, built from the company's facts.md.
export default {
  id: 'tarvenby',
  template: 'tarvenby',
  name: { 'en-US': 'Tarvenby Logistics', 'zh-CN': 'Tarvenby 物流' },
  brief: {
    'en-US': [
      '- Tarvenby Logistics · Network Review 2026 · Q3 operations update, 14 October 2026',
      '- Container dwell at Port Halden fell to 2.4 days in Q3, down from 3.1 days in Q2.',
      '- Cross-dock productivity reached 38 pallets per labour hour against a target of 35.',
      '- On-time delivery to stores was 96.2% across 1,140 weekly routes; fleet utilisation held at 82%.',
      '- Pallets moved are up 9% year on year; the Q4 forecast is 2.05 million pallets, with a peak week of 172,400 pallets in week 47.',
      '- Four actions for the winter peak: a second Tolland shift from week 44, moving chilled lines from Marrow to Brenmouth, pre-booking 40 trailers at Halden Yard, and reviewing slotting for the 200 fastest-moving SKUs.',
      '- Ask: approve the four winter actions and the Tolland second shift.',
    ].join('\n'),
    'zh-CN': [
      '- Tarvenby 物流 · 2026 网络回顾 · 第三季度运营更新，2026 年 10 月 14 日',
      '- Halden 港的集装箱停留时间在第三季度降到 2.4 天，第二季度是 3.1 天。',
      '- 越库生产率达到每个工时 38 个托盘，目标是 35 个。',
      '- 每周 1,140 条线路的门店准时交付率为 96.2%；车队利用率保持在 82%。',
      '- 托盘运量同比增长 9%；第四季度预测 205 万个托盘，第 47 周高峰为 172,400 个托盘。',
      '- 冬季高峰四项措施：第 44 周起 Tolland 增加第二班；把 Marrow 的冷藏线转到 Brenmouth；在 Halden Yard 预留 40 辆拖车；重新检查 200 个周转最快 SKU 的储位。',
      '- 请求：批准四项冬季措施和 Tolland 第二班。',
    ].join('\n'),
  },
  notes: {
    'en-US': [
      'q3 ops review notes 14 oct',
      'halden dwell 2.4 days vs 3.1 q2 - third quarter falling!',
      'brenmouth-tolland corridor biggest gain - 11 shuttles nightly',
      'cross dock 38 pallets/labour hr target 35',
      'on time 96.2% on 1,140 weekly routes - fleet util 82%',
      'q3 pallets +9% yoy... q4 forecast 2.05m, peak week 172,400 in wk 47',
      'depots: tolland 48,200/wk 87% / brenmouth 36,750 81% / halden yard 61,900 92% / marrow 22,400 76%',
      'winter actions: second shift tolland wk44, move chilled marrow to brenmouth, pre-book 40 trailers at halden, review slotting 200 skus',
      'need approve by 20 oct? week 40 review',
      'planning@tarvenby.example.com',
    ].join('\n'),
    'zh-CN': [
      '第三季度运营复盘记录 - 10 月 14 日',
      'Halden 停留 2.4 天，第二季度 3.1 天 - 连续第三个季度下降！',
      'Brenmouth–Tolland 走廊改善最大 - 每晚 11 班摆渡',
      '越库每工时 38 托盘，目标 35',
      '每周 1,140 条线路准点 96.2%，车队利用率 82%',
      '第三季度托盘量同比 +9%……第四季度预测 205 万，第 47 周高峰 172,400',
      '各仓：Tolland 每周 48,200，87% / Brenmouth 36,750，81% / Halden Yard 61,900，92% / Marrow 22,400，76%',
      '冬季措施：Tolland 第 44 周加第二班；Marrow 冷藏线移到 Brenmouth；Halden 预留 40 辆拖车；重排 200 个快动 SKU 储位',
      '是不是 10 月 20 日前批？第 40 周复盘',
      'planning@tarvenby.example.com',
    ].join('\n'),
  },
  slides: {
    'en-US': [
      { title: 'Network Review 2026', subtitle: 'Q3 operations update · Ports, depots and stores · 14 October 2026' },
      { title: 'Q3 at a glance', bullets: ['Port Halden container dwell: 2.4 days, down from 3.1 in Q2', 'Cross-dock productivity: 38 pallets per labour hour, target 35', 'On-time delivery to stores: 96.2% across 1,140 weekly routes', 'Fleet utilisation held at 82%; pallets moved up 9% year on year'] },
      { title: 'Port and cross-dock performance', bullets: ['Dwell time at Port Halden fell for a third quarter in a row', 'Largest gain on the Brenmouth–Tolland corridor: 11 nightly shuttles', 'Cross-dock productivity reached 38 pallets per labour hour', 'On-time delivery held at 96.2% through the pre-season peak'] },
      { title: 'Depot capacity by site', bullets: ['Tolland DC: 48,200 pallets a week, 87% utilisation', 'Brenmouth XD: 36,750 pallets a week, 81% utilisation', 'Halden Port Yard: 61,900 pallets a week, 92% utilisation', 'Marrow Cold Store: 22,400 pallets a week, 76% utilisation'] },
      { title: 'Volume outlook for Q4', bullets: ['Pallets moved are up 9% year on year', 'Q4 2026 forecast: 2.05 million pallets', 'Peak week: 172,400 pallets in week 47', 'Retail replenishment leads the growth'] },
      { title: 'Four actions for the winter peak', bullets: ['Add a second cross-dock shift at Tolland DC from week 44', 'Move chilled lines from Marrow Cold Store to Brenmouth XD', 'Pre-book 40 extra trailers for Halden Port Yard', 'Review slotting for the 200 fastest-moving SKUs'] },
      { title: 'Why these four actions', bullets: ['Tolland is at 87% utilisation before the peak', 'Marrow Cold Store is the lowest-utilised site at 76%', 'Halden Port Yard holds the highest volume: 61,900 pallets a week', 'Slotting review targets the 200 fastest-moving SKUs'] },
      { title: 'Controls and review', bullets: ['Weekly network review from week 40', 'On-time delivery floor: 96.0% every week', 'Cross-dock productivity target: 35 pallets per labour hour', 'Depot utilisation reported by site each Monday'] },
      { title: 'What we ask', bullets: ['Approve the four winter actions and the Tolland second shift', 'Second shift live from week 44', 'First weekly review in week 40', 'planning@tarvenby.example.com'] },
    ],
    'zh-CN': [
      { title: '2026 网络回顾', subtitle: '第三季度运营更新 · 港口、仓库与门店 · 2026 年 10 月 14 日' },
      { title: '第三季度一览', bullets: ['Halden 港集装箱停留：2.4 天，第二季度 3.1 天', '越库生产率：每工时 38 个托盘，目标 35 个', '每周 1,140 条线路的门店准时率：96.2%', '车队利用率保持 82%；托盘运量同比增长 9%'] },
      { title: '港口与越库表现', bullets: ['Halden 港停留时间连续第三个季度下降', 'Brenmouth–Tolland 走廊改善最大：每晚 11 班摆渡', '越库生产率达到每工时 38 个托盘', '旺季前准时交付率保持在 96.2%'] },
      { title: '各仓产能', bullets: ['Tolland DC：每周 48,200 托盘，利用率 87%', 'Brenmouth XD：每周 36,750 托盘，利用率 81%', 'Halden Port Yard：每周 61,900 托盘，利用率 92%', 'Marrow Cold Store：每周 22,400 托盘，利用率 76%'] },
      { title: '第四季度运量展望', bullets: ['托盘运量同比增长 9%', '2026 年第四季度预测：205 万个托盘', '高峰周：第 47 周 172,400 个托盘', '增长主要来自零售补货'] },
      { title: '冬季高峰四项措施', bullets: ['第 44 周起 Tolland DC 越库增加第二班', '把冷藏线从 Marrow Cold Store 转到 Brenmouth XD', '在 Halden Port Yard 预留 40 辆额外拖车', '重新检查 200 个周转最快 SKU 的储位'] },
      { title: '为什么是这四项', bullets: ['Tolland 旺季前利用率已达 87%', 'Marrow Cold Store 利用率最低，只有 76%', 'Halden Port Yard 运量最高：每周 61,900 托盘', '储位检查针对 200 个周转最快 SKU'] },
      { title: '控制与复盘', bullets: ['第 40 周起每周开网络复盘会', '准时交付下限：每周不低于 96.0%', '越库生产率目标：每工时 35 个托盘', '每周一按仓报告利用率'] },
      { title: '请求批准', bullets: ['批准四项冬季措施和 Tolland 第二班', '第二班从第 44 周上线', '第 40 周第一次周复盘', 'planning@tarvenby.example.com'] },
    ],
  },
  report: {
    'en-US': {
      title: 'Network Review 2026',
      subtitle: 'Q3 operations update: ports, depots and stores',
      meta: ['Tarvenby Logistics · Confidential – Internal use only', '14 October 2026', 'All figures in this review are invented.'],
      sections: [
        { heading: '1. Recommendation', paragraphs: [
          'We ask the operations board to approve the four winter actions and the second cross-dock shift at Tolland DC from week 44. The actions are: add the second Tolland shift, move chilled lines from Marrow Cold Store to Brenmouth XD, pre-book 40 extra trailers at Halden Port Yard, and review slotting for the 200 fastest-moving SKUs.',
          'The network enters the winter peak with on-time delivery at 96.2% across 1,140 weekly routes and fleet utilisation at 82%. The Q4 forecast is 2.05 million pallets, with a peak week of 172,400 pallets in week 47. The four actions protect that service level before the peak arrives.',
        ] },
        { heading: '2. Network at a glance', paragraphs: [
          'Tolland DC handles 48,200 pallets a week at 87% utilisation. Brenmouth XD handles 36,750 pallets a week at 81%, Halden Port Yard 61,900 at 92%, and Marrow Cold Store 22,400 at 76%.',
          'Halden Port Yard is the busiest site by volume and the tightest on utilisation. Marrow Cold Store has the most headroom. The winter plan moves work from the tightest sites to the site with spare capacity and adds a shift where the cross-dock peak lands.',
        ], table: {
          caption: 'Depot capacity and utilisation, Q3 2026',
          head: ['Depot', 'Pallets / week', 'Utilisation'],
          rows: [['Tolland DC', '48,200', '87%'], ['Brenmouth XD', '36,750', '81%'], ['Halden Port Yard', '61,900', '92%'], ['Marrow Cold Store', '22,400', '76%']],
          note: 'Weekly average in Q3 2026. Figures are invented.',
        } },
        { heading: '3. Port and cross-dock performance', paragraphs: [
          'Container dwell at Port Halden fell to 2.4 days in Q3, down from 3.1 days in Q2. This is the third quarter in a row that dwell has fallen. The largest gain came on the Brenmouth–Tolland corridor, where 11 shuttles now run nightly.',
          'Cross-dock productivity reached 38 pallets per labour hour against a target of 35. On-time delivery to stores was 96.2% across 1,140 weekly routes, and fleet utilisation held at 82% through the pre-season peak.',
        ] },
        { heading: '4. Volume outlook', paragraphs: [
          'Pallets moved are up 9% year on year, led by retail replenishment. The Q4 2026 forecast is 2.05 million pallets, and the peak week is 172,400 pallets in week 47.',
          'The peak falls on the same four depots that carry the base network. Tolland DC and Halden Port Yard carry the largest weekly volumes, so the winter actions start there: a second Tolland shift from week 44 and 40 extra trailers pre-booked at Halden Port Yard.',
        ] },
        { heading: '5. The four winter actions', paragraphs: [
          'First, add a second cross-dock shift at Tolland DC from week 44. Tolland is at 87% utilisation before the peak; the second shift adds evening capacity without changing the site footprint. Second, move chilled lines from Marrow Cold Store to Brenmouth XD, using the site that is at 81% utilisation.',
          'Third, pre-book 40 extra trailers for Halden Port Yard ahead of the peak. Fourth, review slotting for the 200 fastest-moving SKUs so the busiest lines are picked from the shortest positions. Each action has an owner in network planning and a weekly review from week 40.',
        ] },
        { heading: '6. Capacity, timing and cost', paragraphs: [
          'The second Tolland shift starts in week 44, four weeks before the forecast peak week 47. It uses the existing cross-dock bays and adds evening labour only for the weeks the forecast requires. The moved chilled lines free space at Marrow Cold Store for slower-moving stock.',
          'The 40 extra trailers are pre-booked at Halden Port Yard for the peak weeks, not for the full quarter. The slotting review is a planning task, not a capital project. Together the actions are planned within the Q4 operating budget; no new site is opened.',
        ] },
        { heading: '7. Risks and controls', paragraphs: [
          'The main risk is that the peak arrives earlier than week 47 or that a site misses a night shift. The network review meets weekly from week 40 and reports on-time delivery, cross-dock productivity and depot utilisation for each site every Monday.',
          'On-time delivery has a floor of 96.0% every week. Cross-dock productivity stays at or above 35 pallets per labour hour. If a site falls below its floor for two weeks, the review moves volume to the next site with headroom before the next peak week.',
        ] },
        { heading: '8. Decision and next steps', paragraphs: [
          'We ask the operations board to approve the four winter actions and the Tolland second shift on 20 October 2026. The first weekly network review is in week 40, and the second shift goes live in week 44.',
          'The network planning team will confirm trailer bookings at Halden Port Yard and issue the slotting list for the 200 fastest-moving SKUs by the end of week 42. Contact: planning@tarvenby.example.com.',
        ] },
      ],
    },
    'zh-CN': {
      title: '2026 网络回顾',
      subtitle: '第三季度运营更新：港口、仓库与门店',
      meta: ['Tarvenby 物流 · 机密 – 仅限内部使用', '2026 年 10 月 14 日', '本回顾中的所有数字均为虚构。'],
      sections: [
        { heading: '1. 建议', paragraphs: [
          '请运营委员会批准四项冬季措施，并批准 Tolland DC 从第 44 周起增加第二班越库班次。四项措施是：Tolland 增加第二班；把冷藏线从 Marrow Cold Store 转到 Brenmouth XD；在 Halden Port Yard 预留 40 辆额外拖车；重新检查 200 个周转最快 SKU 的储位。',
          '网络进入冬季高峰时，每周 1,140 条线路的准时交付率为 96.2%，车队利用率 82%。第四季度预测 205 万个托盘，第 47 周高峰 172,400 个托盘。四项措施要在高峰前守住这个服务水平。',
        ] },
        { heading: '2. 网络一览', paragraphs: [
          'Tolland DC 每周处理 48,200 个托盘，利用率 87%。Brenmouth XD 每周 36,750 个托盘，利用率 81%；Halden Port Yard 每周 61,900 个托盘，利用率 92%；Marrow Cold Store 每周 22,400 个托盘，利用率 76%。',
          'Halden Port Yard 运量最大，利用率也最紧。Marrow Cold Store 余量最多。冬季计划把活从最紧的仓转到有余量的仓，并在越库高峰所在的仓加一个班次。',
        ], table: {
          caption: '2026 年第三季度各仓产能与利用率',
          head: ['仓库', '每周托盘数', '利用率'],
          rows: [['Tolland DC', '48,200', '87%'], ['Brenmouth XD', '36,750', '81%'], ['Halden Port Yard', '61,900', '92%'], ['Marrow Cold Store', '22,400', '76%']],
          note: '2026 年第三季度周均值。数字为虚构。',
        } },
        { heading: '3. 港口与越库表现', paragraphs: [
          'Halden 港的集装箱停留时间在第三季度降到 2.4 天，第二季度是 3.1 天，已连续第三个季度下降。改善最大的是 Brenmouth–Tolland 走廊，现在每晚有 11 班摆渡。',
          '越库生产率达到每工时 38 个托盘，目标是 35 个。每周 1,140 条线路的门店准时交付率为 96.2%，车队利用率在旺季前保持在 82%。',
        ] },
        { heading: '4. 运量展望', paragraphs: [
          '托盘运量同比增长 9%，主要由零售补货带动。2026 年第四季度预测为 205 万个托盘，高峰在第 47 周，达 172,400 个托盘。',
          '高峰仍落在承担基础网络的四个仓。Tolland DC 和 Halden Port Yard 的周运量最大，所以冬季措施先从那里开始：Tolland 第 44 周起加第二班，Halden Port Yard 预留 40 辆拖车。',
        ] },
        { heading: '5. 四项冬季措施', paragraphs: [
          '第一，Tolland DC 从第 44 周起增加第二班越库班次。Tolland 旺季前利用率已达 87%，第二班增加晚班产能，不扩大场地。第二，把冷藏线从 Marrow Cold Store 转到 Brenmouth XD，利用这个利用率 81% 的仓。',
          '第三，在 Halden Port Yard 高峰前预留 40 辆额外拖车。第四，重新检查 200 个周转最快 SKU 的储位，让最忙的货从最近的储位拣出。每项措施都有网络规划负责人，并从第 40 周起每周复盘。',
        ] },
        { heading: '6. 产能、时间与成本', paragraphs: [
          'Tolland 第二班从第 44 周开始，比预测高峰第 47 周早四周。它使用现有越库月台，只在预测需要的周次增加晚班人手。冷藏线转走后，Marrow Cold Store 腾出空间放慢动库存。',
          '40 辆额外拖车只在高峰周预留，不是整个季度。储位检查是规划工作，不是资本项目。几项措施都安排在第四季度运营预算内，不开新仓。',
        ] },
        { heading: '7. 风险与控制', paragraphs: [
          '主要风险是高峰早于第 47 周到来，或者某个仓缺一个夜班。网络复盘从第 40 周起每周开会，每周一按仓报告准时交付、越库生产率和仓库利用率。',
          '准时交付下限是每周 96.0%，越库生产率不低于每工时 35 个托盘。如果某个仓连续两周低于下限，复盘会在下一个高峰周之前把运量转到下一个有余量的仓。',
        ] },
        { heading: '8. 决定与下一步', paragraphs: [
          '请运营委员会在 2026 年 10 月 20 日批准四项冬季措施和 Tolland 第二班。第 40 周开始第一次每周网络复盘，第二班在第 44 周上线。',
          '网络规划团队将在第 42 周结束前确认 Halden Port Yard 的拖车预订，并发出 200 个周转最快 SKU 的储位清单。联系邮箱：planning@tarvenby.example.com。',
        ] },
      ],
    },
  },
};
