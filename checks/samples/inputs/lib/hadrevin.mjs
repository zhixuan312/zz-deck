// Hadrevin: invented input content in en-US and zh-CN, built from the company's facts.md.
export default {
  id: 'hadrevin',
  template: 'hadrevin',
  name: { 'en-US': 'Hadrevin', 'zh-CN': 'Hadrevin' },
  brief: {
    'en-US': [
      '- Hadrevin · Q3 2026 project status review · Steering Committee, 14 October 2026',
      '- Portfolio: 14 active projects across 9 manufacturing clients; 11 Green, 2 Amber and 1 Red at 30 September.',
      '- Contract value under delivery £23.4 million; Q3 revenue £5.1 million against a plan of £5.4 million.',
      '- Three ERP go-lives completed in September at Atlas, Delta phase 1 and Fjord pilot; 1,150 users trained in 64 sessions; 212 interfaces migrated.',
      '- Project Cobalt (warehouse management) is 45% complete with 61% of budget used and is Red; Ember is Amber at 82% complete with 91% of budget used.',
      '- Hypercare was extended by two weeks at one site with 17 open defects, 4 critical; the regression test cycle fell from 9 days to 4 days with automation on 5 projects.',
      '- Ask: approve the Cobalt and Ember recovery plans and a re-baseline at the November board.',
    ].join('\n'),
    'zh-CN': [
      '- Hadrevin · 2026 年第三季度项目状态回顾 · 指导委员会，2026 年 10 月 14 日',
      '- 项目组合：9 家制造业客户、14 个在建项目；截至 9 月 30 日，11 个绿色、2 个琥珀色、1 个红色。',
      '- 在执行合同额 2,340 万英镑；第三季度确认收入 510 万英镑，计划为 540 万英镑。',
      '- 9 月完成 Atlas、Delta 一期和 Fjord 试点三个 ERP 上线；培训 1,150 名用户、64 场；迁移 212 个接口。',
      '- Cobalt 仓储管理项目完成 45%、预算已用 61%，评级红色；Ember 完成 82%、预算已用 91%，评级琥珀色。',
      '- 一个现场的超关怀期延长两周，尚有 17 个未关闭缺陷，其中 4 个严重；测试自动化覆盖 5 个项目，回归周期从 9 天降到 4 天。',
      '- 请求：批准 Cobalt 和 Ember 的恢复计划，并在 11 月董事会重新确定基线。',
    ].join('\n'),
  },
  notes: {
    'en-US': [
      'steering prep 14 oct - numbers from PMO 30 sep',
      '14 active projects, 9 clients - 11 G 2 A 1 R',
      'CV 23.4m under delivery; Q3 rev 5.1m vs plan 5.4m - miss 0.3m',
      'three ERP go-lives sept: Atlas, Delta phase 1, Fjord pilot - all in cutover windows',
      '1150 users trained 64 sessions; 212 interfaces migrated',
      'Cobalt WMS 45% complete / 61% budget - RED - 5 weeks behind - handheld scanners + label printers late from supplier - phased go-live by storage zone? new date at next steering',
      'Ember UAT 82% / 91% budget - AMBER - go-live Nov, UAT finish mid-Nov',
      'hypercare +2 weeks one site - 17 open defects, 4 critical',
      'regression 9 days -> 4 days, automation on 5 projects',
      'consultant utilisation 86% vs 82% target - 6 open roles, 2 offers accepted starts Nov',
      'CSAT 4.2 / 5 (Q2 4.0) 38 responses',
      'change requests 46 raised / 31 approved / 9 rejected / 6 pending; approved value 0.9m, 0.3m not invoiced',
      'ask: approve recovery plans + re-baseline Nov board',
    ].join('\n'),
    'zh-CN': [
      '指导委员会准备 - 10 月 14 日，数字来自 PMO 9 月 30 日',
      '14 个在建项目，9 家客户 - 11 绿 2 琥珀 1 红',
      '在执行合同额 2,340 万；第三季度收入 510 万，计划 540 万 - 差 30 万',
      '9 月三个 ERP 上线：Atlas、Delta 一期、Fjord 试点 - 都在切换窗口内',
      '培训 1,150 用户 64 场；迁移 212 个接口',
      'Cobalt 仓储 45% 完成 / 预算 61% - 红 - 落后 5 周 - 手持扫描枪和标签打印机供应商晚交 - 按库区分批上线？下次指导委员会定新日期',
      'Ember 用户验收测试 82% / 预算 91% - 琥珀 - 11 月上线，11 月中完成 UAT',
      '一个现场超关怀 +2 周 - 17 个未关缺陷，4 个严重',
      '回归 9 天降到 4 天，自动化用于 5 个项目',
      '顾问利用率 86%，目标 82% - 6 个空缺，2 个已接受 11 月入职',
      '客户满意度 4.2 / 5（第二季度 4.0），38 份回复',
      '变更单 46 提 / 31 批 / 9 拒 / 6 等客户决定；已批金额 90 万，30 万未开票',
      '请求：批准恢复计划，11 月董事会重定基线',
    ].join('\n'),
  },
  slides: {
    'en-US': [
      { title: 'Q3 2026 Project Status Review', subtitle: 'ERP and Warehouse Integration Programmes · Steering Committee Update · Head of Delivery · 14 October 2026' },
      { title: 'Q3 at a glance', bullets: ['14 active projects across 9 manufacturing clients', '11 Green, 2 Amber and 1 Red at 30 September', 'Contract value under delivery: £23.4 million', 'Q3 revenue: £5.1 million against a plan of £5.4 million'] },
      { title: 'What went well in Q3', bullets: ['Three ERP go-lives completed in September: Atlas, Delta phase 1 and Fjord pilot', '1,150 users trained in 64 classroom sessions', '212 interfaces migrated to the new integration layer', 'Regression test cycle cut from 9 days to 4 days on 5 projects'] },
      { title: 'Project status summary', bullets: ['Atlas ERP: 95% complete, 98% budget used, Green', 'Borealis ERP: 70% / 74%, Green; go-live January 2027', 'Cobalt WMS: 45% / 61%, Red; go-live March 2027', 'Delta ERP: 30% / 28%, Green; Ember WMS: 82% / 91%, Amber', 'Fjord ERP and WMS: 60% / 66%, Amber'] },
      { title: 'Project Cobalt: warehouse management', bullets: ['45% complete with 61% of budget used', 'Five weeks behind the baseline plan', 'Handheld scanners and label printers arrived late from the hardware supplier', 'Mitigation: phased go-live by storage zone; revised date at the next steering committee'] },
      { title: 'Ember, hypercare and the portfolio', bullets: ['Ember user acceptance test: 82% complete, 91% of budget used, Amber', 'Hypercare extended by two weeks at one site: 17 open defects, 4 critical', 'Consultant utilisation at 86% against an 82% target', 'Six open positions; two offers accepted, starting in November'] },
      { title: 'Q4 priorities', bullets: ['Go-live of Ember after user acceptance testing finishes in mid-November', 'Re-plan Cobalt with the hardware supplier and agree a new baseline', 'Decision on phased Cobalt go-live by storage zone', 'Start three data migration rehearsals each for Borealis and Fjord'] },
      { title: 'Risks and resourcing', bullets: ['Year-end freeze periods at customer sites', 'Data migration quality; test environment availability', 'Recruit six integration consultants; onboard two starters', 'Prepare the year-end freeze calendar with all customer sites'] },
      { title: 'What we ask', bullets: ['Approve the Cobalt recovery plan and phased go-live by storage zone', 'Confirm the Ember go-live decision after user acceptance testing', 'Approve a re-baseline for Cobalt at the November board', 'delivery@hadrevin.example.com'] },
    ],
    'zh-CN': [
      { title: '2026 年第三季度项目状态回顾', subtitle: 'ERP 与仓储集成项目 · 指导委员会更新 · 交付负责人 · 2026 年 10 月 14 日' },
      { title: '第三季度一览', bullets: ['9 家制造业客户、14 个在建项目', '截至 9 月 30 日：11 个绿色、2 个琥珀色、1 个红色', '在执行合同额：2,340 万英镑', '第三季度收入：510 万英镑，计划 540 万英镑'] },
      { title: '第三季度完成的工作', bullets: ['9 月完成三个 ERP 上线：Atlas、Delta 一期、Fjord 试点', '培训 1,150 名用户，共 64 场', '212 个接口迁移到新集成层', '5 个项目使用自动化，回归测试周期从 9 天降到 4 天'] },
      { title: '项目状态汇总', bullets: ['Atlas ERP：完成 95%，预算 98%，绿色', 'Borealis ERP：70% / 74%，绿色，2027 年 1 月上线', 'Cobalt WMS：45% / 61%，红色，2027 年 3 月上线', 'Delta ERP：30% / 28%，绿色；Ember WMS：82% / 91%，琥珀色', 'Fjord ERP 与 WMS：60% / 66%，琥珀色'] },
      { title: 'Project Cobalt：仓储管理', bullets: ['完成 45%，预算已用 61%', '比基线计划落后五周', '硬件供应商晚交手持扫描枪和标签打印机', '缓解：按库区分批上线；下次指导委员会确定新日期'] },
      { title: 'Ember、超关怀与项目组合', bullets: ['Ember 用户验收测试：完成 82%，预算已用 91%，琥珀色', '一个现场超关怀期延长两周：17 个未关缺陷，4 个严重', '顾问利用率 86%，目标 82%', '6 个空缺岗位；2 个已接受，11 月入职'] },
      { title: '第四季度重点', bullets: ['用户验收测试 11 月中完成后，Ember 上线', '与硬件供应商重新规划 Cobalt，确定新基线', '就 Cobalt 按库区分批上线做决定', 'Borealis 和 Fjord 各做三次数据迁移演练'] },
      { title: '风险与人员', bullets: ['客户现场年底冻结期', '数据迁移质量；测试环境可用性', '招聘六名集成顾问；两名新人 11 月入职', '与所有客户现场确认年底冻结日历'] },
      { title: '请求批准', bullets: ['批准 Cobalt 恢复计划和按库区分批上线', '用户验收测试结束后确认 Ember 上线决定', '11 月董事会批准 Cobalt 重新确定基线', 'delivery@hadrevin.example.com'] },
    ],
  },
  report: {
    'en-US': {
      title: 'Q3 2026 Project Status Review',
      subtitle: 'ERP and warehouse integration programmes: steering committee update',
      meta: ['Hadrevin · Company Confidential', 'Head of Delivery · 14 October 2026', 'All figures, projects and dates are invented.'],
      sections: [
        { heading: '1. Recommendation', paragraphs: [
          'We ask the steering committee to approve the recovery plans for Project Cobalt and Project Ember, and a re-baseline for Cobalt at the November board. Cobalt is the one Red project in the portfolio: the warehouse management rollout is five weeks behind the baseline plan.',
          'The cause is the late delivery of handheld scanners and label printers by the hardware supplier. The recovery plan is a phased go-live by storage zone, with a revised date to be confirmed at the next steering committee. Approving the plan now protects the Q4 revenue plan.',
        ] },
        { heading: '2. Portfolio at quarter end', paragraphs: [
          'The portfolio holds 14 active projects across 9 manufacturing clients: 11 rated Green, 2 Amber and 1 Red at 30 September 2026. Total contract value under delivery is £23.4 million; revenue recognised in Q3 was £5.1 million against a plan of £5.4 million.',
          'Six projects make up the steering committee view below. Atlas, Borealis and Delta are Green; Ember and Fjord are Amber; Cobalt is Red. The RAG rating is the project manager\'s status at 30 September 2026.',
        ], table: {
          caption: 'Project status summary, Q3 2026',
          head: ['Project', 'Phase', 'Complete', 'Budget used', 'Status'],
          rows: [['Atlas (ERP)', 'Hypercare', '95%', '98%', 'Green'], ['Borealis (ERP)', 'Integration test', '70%', '74%', 'Green'], ['Cobalt (WMS)', 'Build', '45%', '61%', 'Red'], ['Delta (ERP)', 'Design', '30%', '28%', 'Green'], ['Ember (WMS)', 'User acceptance test', '82%', '91%', 'Amber'], ['Fjord (ERP + WMS)', 'Data migration', '60%', '66%', 'Amber']],
          note: 'Status at 30 September 2026. Figures are invented.',
        } },
        { heading: '3. What went well in Q3', paragraphs: [
          'Three ERP go-lives were completed in September at Atlas, Delta phase 1 and Fjord pilot, all within the agreed cut-over windows. Finance, purchasing and production planning modules are live; shop-floor data capture follows in Q4. In total 1,150 users were trained in 64 classroom sessions and 212 interfaces were migrated to the new integration layer.',
          'The new test automation framework is in use on 5 projects and cut the regression test cycle from 9 days to 4 days. Customer satisfaction averaged 4.2 out of 5 from 38 responses, up from 4.0 in Q2. Consultant utilisation was 86% against a target of 82%.',
        ] },
        { heading: '4. Project Cobalt', paragraphs: [
          'Project Cobalt is the warehouse management rollout. It is 45% complete with 61% of budget used and is Red. The project is five weeks behind the baseline plan because handheld scanners and label printers arrived late from the hardware supplier. The revised go-live date is March 2027.',
          'The recovery plan is a phased go-live by storage zone, with the revised date to be confirmed at the next steering committee. We ask the committee to approve that approach and the re-baseline at the November board. The alternative, holding the whole site to one cut-over, would leave the risk of a second delay until the end of the quarter.',
        ] },
        { heading: '5. Ember, hypercare and the rest of the portfolio', paragraphs: [
          'Project Ember is 82% complete with 91% of budget used and is Amber. User acceptance testing is due to finish by mid-November, with go-live planned for November 2026. Hypercare was extended by two weeks at one site because of open interface defects: 17 defects remain open, of which 4 are critical.',
          'Project Fjord is 60% complete with 66% of budget used, in data migration and Amber. Borealis is 70% complete with 74% of budget used and Green for January 2027. Delta is 30% complete with 28% of budget used and Green. A further project in the 14-project portfolio is covered in the full appendix.',
        ] },
        { heading: '6. Q4 priorities, resourcing and changes', paragraphs: [
          'For Q4 the plan is to finish Ember user acceptance testing and go live, re-plan Cobalt with the hardware supplier, decide on the phased go-live, and start three data migration rehearsals each for Borealis and Fjord. Six integration consultants are to be recruited; two offers are accepted and start in November. The year-end freeze calendar is being prepared with all customer sites.',
          'Change requests in the quarter: 46 raised, 31 approved, 9 rejected and 6 pending customer decision. Approved change value is £0.9 million, of which £0.3 million has not yet been invoiced. Project management office reporting moved to a monthly cycle.',
        ] },
        { heading: '7. Risks and controls', paragraphs: [
          'The top risks for Q4 are year-end freeze periods at customer sites, data migration quality and test environment availability. Each has an owner and a due date in the risk register. The steering committee will review the register at each meeting.',
          'The consultant market remains tight: six open positions are the main resourcing constraint. Two accepted offers start in November. The mitigation for test environment availability is to book environments at the start of each data migration rehearsal and to keep a fallback date for each cut-over.',
        ] },
        { heading: '8. Decisions and next steps', paragraphs: [
          'The committee is asked to approve the Cobalt recovery plan and phased go-live by storage zone, confirm the Ember go-live decision after user acceptance testing, and approve the Cobalt re-baseline at the November board.',
          'Owners will bring the revised Cobalt date, the Ember go-live readiness review and the Borealis and Fjord rehearsal dates to the next steering committee. Contact: delivery@hadrevin.example.com.',
        ] },
      ],
    },
    'zh-CN': {
      title: '2026 年第三季度项目状态回顾',
      subtitle: 'ERP 与仓储集成项目：指导委员会更新',
      meta: ['Hadrevin · 公司机密', '交付负责人 · 2026 年 10 月 14 日', '所有数字、项目与日期均为虚构。'],
      sections: [
        { heading: '1. 建议', paragraphs: [
          '请指导委员会批准 Project Cobalt 和 Project Ember 的恢复计划，并在 11 月董事会为 Cobalt 重新确定基线。Cobalt 是项目组合中唯一的红色项目：仓储管理上线比基线计划落后五周。',
          '原因是硬件供应商晚交手持扫描枪和标签打印机。恢复计划是按库区分批上线，修订日期在下次指导委员会确认。现在批准计划可以保护第四季度收入计划。',
        ] },
        { heading: '2. 季末项目组合', paragraphs: [
          '项目组合共有 9 家制造业客户的 14 个在建项目；截至 2026 年 9 月 30 日，11 个绿色、2 个琥珀色、1 个红色。在执行合同额 2,340 万英镑；第三季度确认收入 510 万英镑，计划为 540 万英镑。',
          '下表列出指导委员会关注的六个项目。Atlas、Borealis 和 Delta 为绿色；Ember 和 Fjord 为琥珀色；Cobalt 为红色。评级为项目经理截至 2026 年 9 月 30 日的状态。',
        ], table: {
          caption: '2026 年第三季度项目状态汇总',
          head: ['项目', '阶段', '完成度', '预算已用', '状态'],
          rows: [['Atlas（ERP）', '超关怀', '95%', '98%', '绿色'], ['Borealis（ERP）', '集成测试', '70%', '74%', '绿色'], ['Cobalt（WMS）', '构建', '45%', '61%', '红色'], ['Delta（ERP）', '设计', '30%', '28%', '绿色'], ['Ember（WMS）', '用户验收测试', '82%', '91%', '琥珀色'], ['Fjord（ERP + WMS）', '数据迁移', '60%', '66%', '琥珀色']],
          note: '状态截至 2026 年 9 月 30 日。数字为虚构。',
        } },
        { heading: '3. 第三季度完成的工作', paragraphs: [
          '9 月在 Atlas、Delta 一期和 Fjord 试点完成三个 ERP 上线，都在约定的切换窗口内。财务、采购和生产计划模块已上线，车间数据采集将在第四季度跟进。共计培训 1,150 名用户、64 场，迁移 212 个接口到新集成层。',
          '新的测试自动化框架已在 5 个项目使用，回归测试周期从 9 天降到 4 天。客户满意度 38 份回复平均 4.2 分（满分 5 分），第二季度为 4.0 分。顾问利用率 86%，目标 82%。',
        ] },
        { heading: '4. Project Cobalt', paragraphs: [
          'Project Cobalt 是仓储管理上线项目，完成 45%，预算已用 61%，评级红色。项目比基线计划落后五周，原因是硬件供应商晚交手持扫描枪和标签打印机。修订上线日期为 2027 年 3 月。',
          '恢复计划是按库区分批上线，修订日期在下次指导委员会确认。请委员会批准这个方案，并在 11 月董事会重新确定基线。另一种做法是等整个现场一次切换，那样第二次延误的风险会一直留到季度末。',
        ] },
        { heading: '5. Ember、超关怀与其余项目', paragraphs: [
          'Project Ember 完成 82%，预算已用 91%，评级琥珀色。用户验收测试预计 11 月中完成，计划 2026 年 11 月上线。一个现场因接口缺陷未清而把超关怀延长两周：目前仍有 17 个未关闭缺陷，其中 4 个严重。',
          'Project Fjord 完成 60%，预算已用 66%，处于数据迁移阶段，评级琥珀色。Borealis 完成 70%，预算已用 74%，绿色，计划 2027 年 1 月上线。Delta 完成 30%，预算已用 28%，绿色。14 个项目中的其他项目见完整附录。',
        ] },
        { heading: '6. 第四季度重点、人员与变更', paragraphs: [
          '第四季度计划完成 Ember 用户验收测试并上线；与硬件供应商重新规划 Cobalt，决定分批上线；Borealis 和 Fjord 各开始三次数据迁移演练。还将招聘六名集成顾问，其中两个已接受录用，11 月入职。正在与所有客户现场确认年底冻结日历。',
          '本季度变更单：提出 46 个，批准 31 个，拒绝 9 个，6 个等待客户决定。已批准变更金额 90 万英镑，其中 30 万尚未开票。项目管理办公室报告改为每月一次。',
        ] },
        { heading: '7. 风险与控制', paragraphs: [
          '第四季度主要风险是客户现场年底冻结期、数据迁移质量和测试环境可用性。每项风险在风险登记册中都有负责人和到期日，指导委员会每次会议都会审查。',
          '顾问市场仍然紧张：六个空缺岗位是主要人员约束。两个已接受的录用将于 11 月入职。测试环境的缓解办法是在每次数据迁移演练开始时预订环境，并为每次切换保留备用日期。',
        ] },
        { heading: '8. 决定与下一步', paragraphs: [
          '请委员会批准 Cobalt 恢复计划和按库区分批上线；在用户验收测试结束后确认 Ember 上线决定；并在 11 月董事会批准 Cobalt 重新确定基线。',
          '负责人将把 Cobalt 修订日期、Ember 上线准备评审以及 Borealis 和 Fjord 的演练日期带到下次指导委员会。联系邮箱：delivery@hadrevin.example.com。',
        ] },
      ],
    },
  },
};
