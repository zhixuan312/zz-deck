// Wrenholt Private Bank: invented input content in en-US and zh-CN, built from the company's facts.md.
export default {
  id: 'wrenholt',
  template: null,
  name: { 'en-US': 'Wrenholt Private Bank', 'zh-CN': 'Wrenholt 私人银行' },
  brief: {
    'en-US': [
      '- Wrenholt Private Bank · Strategic Allocation Review 2027 · Investment memorandum for the Harrowgate Family Foundation',
      '- Portfolio value: £412.0 million as at 30 November 2026.',
      '- Proposed shifts: global equities +3.0 pp to 41.0%, inflation-linked bonds +2.0 pp to 8.0%, real assets +2.0 pp to 12.0%.',
      '- Funded by investment-grade bonds -1.0 pp to 26.0%, private markets -2.0 pp to 8.0% and cash -4.0 pp to 5.0%.',
      '- Proposed values: global equities £168.9m, inflation-linked bonds £33.0m, real assets £49.4m, cash £20.6m.',
      '- Keep liquidity above 5% and review the allocation at the next scheduled committee.',
      '- Ask: approve the proposed strategic allocation at the Investment Committee meeting.',
    ].join('\n'),
    'zh-CN': [
      '- Wrenholt 私人银行 · 2027 年战略配置回顾 · 致 Harrowgate 家族基金会的投资备忘录',
      '- 截至 2026 年 11 月 30 日，组合规模 4.12 亿英镑。',
      '- 建议调整：全球股票提高 3.0 个百分点至 41.0%，通胀挂钩债券提高 2.0 个百分点至 8.0%，实物资产提高 2.0 个百分点至 12.0%。',
      '- 资金来源：投资级债券降低 1.0 个百分点至 26.0%，私募市场降低 2.0 个百分点至 8.0%，现金降低 4.0 个百分点至 5.0%。',
      '- 建议配置金额：全球股票 1.689 亿英镑，通胀挂钩债券 3,300 万英镑，实物资产 4,940 万英镑，现金 2,060 万英镑。',
      '- 保持 5% 以上的流动性，并在下一次既定委员会会议上回顾配置。',
      '- 请求：在投资委员会会议上批准建议的战略配置。',
    ].join('\n'),
  },
  notes: {
    'en-US': [
      'IM 2027-014 prep notes - harrowgate foundation - portfolio 412.0m at 30 nov',
      'shift equities +3.0 pp to 41.0% (168.9m)',
      'ILBs +2.0 pp to 8.0% (33.0m); real assets +2.0 pp to 12.0% (49.4m)',
      'fund from IG -1.0 to 26.0 (107.1m); private -2.0 to 8.0 (33.0m); cash -4.0 to 5.0 (20.6m)',
      'total 412.0m - current/proposed table in section 3 - keep cash above 5%? yes 20.6m',
      'risks: rates/inflation, equity drawdown, real assets illiquid, private pacing - 4 H3 items',
      'next steps: approve, transition, liquidity report, next quarterly review',
      'draft is 21 dec 2026; strictly private & confidential on every page',
      'contact foundations@wrenholt.example.com',
    ].join('\n'),
    'zh-CN': [
      '投资备忘录 2027-014 准备记录 - Harrowgate 基金会 - 截至 11 月 30 日组合 4.12 亿',
      '股票 +3.0 个百分点至 41.0%（1.689 亿）',
      '通胀挂钩债券 +2.0 至 8.0%（3,300 万）；实物资产 +2.0 至 12.0%（4,940 万）',
      '资金从：投资级债券 -1.0 至 26.0（1.071 亿）；私募 -2.0 至 8.0（3,300 万）；现金 -4.0 至 5.0（2,060 万）',
      '合计 4.12 亿 - 当前与建议配置表放第 3 节 - 现金保持 5% 以上？2,060 万对',
      '风险：利率与通胀、股票回撤、实物资产流动性、私募节奏 - 四条三级标题',
      '下一步：批准、执行过渡、流动性报告、下季度复核',
      '文件日期 2026 年 12 月 21 日；每页标注严格保密',
      '联系 foundations@wrenholt.example.com',
    ].join('\n'),
  },
  slides: {
    'en-US': [
      { title: 'Strategic Allocation Review 2027', subtitle: 'Investment memorandum for the Harrowgate Family Foundation · 21 December 2026' },
      { title: 'Purpose and recommendation', bullets: ['Portfolio value: £412.0 million at 30 November 2026', 'Shift +3.0 pp into global equities, +2.0 pp into inflation-linked bonds and +2.0 pp into real assets', 'Fund from investment-grade bonds -1.0 pp, private markets -2.0 pp and cash -4.0 pp', 'Keep cash at 5.0% and liquidity above 5%'] },
      { title: 'Market context', bullets: ['Higher cash yields raise the cost of holding excess liquidity', 'Inflation-linked bonds protect the foundation\'s spending plan', 'Real assets add long-dated income with lower liquidity', 'The proposal keeps the portfolio diversified across six asset classes'] },
      { title: 'Proposed strategic allocation', bullets: ['Global equities: 38.0% to 41.0%, +3.0 pp, £168.9m', 'Investment-grade bonds: 27.0% to 26.0%, -1.0 pp, £107.1m', 'Inflation-linked bonds: 6.0% to 8.0%, +2.0 pp, £33.0m', 'Real assets: 10.0% to 12.0%, +2.0 pp, £49.4m', 'Private markets: 10.0% to 8.0%, -2.0 pp, £33.0m', 'Cash and short-term deposits: 9.0% to 5.0%, -4.0 pp, £20.6m'] },
      { title: 'What changes in the portfolio', bullets: ['Equities rise by 3.0 pp to 41.0% (£168.9m)', 'Inflation-linked bonds rise to 8.0% (£33.0m)', 'Real assets rise to 12.0% (£49.4m)', 'Cash falls to 5.0% (£20.6m), still above the 5% floor'] },
      { title: 'Risks and mitigations', bullets: ['Inflation and rates: inflation-linked bonds and real assets', 'Equity drawdown: 41.0% weight stays within the agreed range', 'Real asset liquidity: long holding period and staged funding', 'Private markets: reduce the allocation by 2.0 pp to 8.0%'] },
      { title: 'Liquidity and cash', bullets: ['Proposed cash and short-term deposits: £20.6 million (5.0%)', 'Cash floor: at least 5.0% of the portfolio', 'Distribution needs met from cash and bond income', 'Liquidity reported at each quarterly review'] },
      { title: 'Implementation and next steps', bullets: ['Approve the proposed allocation at the Investment Committee', 'Instruct the transition within 10 business days of approval', 'Confirm the 5.0% cash floor with the foundation', 'Report the new allocation at the next quarterly review'] },
      { title: 'Decision requested', bullets: ['Approve the proposed strategic allocation for 2027', 'Portfolio value: £412.0 million at 30 November 2026', 'Reference: WRN-IM-2027-014', 'Contact: foundations@wrenholt.example.com'] },
    ],
    'zh-CN': [
      { title: '2027 年战略配置回顾', subtitle: '致 Harrowgate 家族基金会的投资备忘录 · 2026 年 12 月 21 日' },
      { title: '目的与建议', bullets: ['截至 2026 年 11 月 30 日，组合规模 4.12 亿英镑', '全球股票提高 3.0 个百分点，通胀挂钩债券提高 2.0 个百分点，实物资产提高 2.0 个百分点', '资金来源为投资级债券降低 1.0 个百分点、私募市场降低 2.0 个百分点、现金降低 4.0 个百分点', '现金保持在 5.0%，流动性保持在 5% 以上'] },
      { title: '市场背景', bullets: ['现金收益率上升，持有过多流动性的成本提高', '通胀挂钩债券保护基金会的支出计划', '实物资产提供长期收入，但流动性较低', '建议在六类资产之间保持分散'] },
      { title: '建议的战略配置', bullets: ['全球股票：38.0% 提高到 41.0%，+3.0 个百分点，1.689 亿英镑', '投资级债券：27.0% 降到 26.0%，-1.0 个百分点，1.071 亿英镑', '通胀挂钩债券：6.0% 提高到 8.0%，+2.0 个百分点，3,300 万英镑', '实物资产：10.0% 提高到 12.0%，+2.0 个百分点，4,940 万英镑', '私募市场：10.0% 降到 8.0%，-2.0 个百分点，3,300 万英镑', '现金及短期存款：9.0% 降到 5.0%，-4.0 个百分点，2,060 万英镑'] },
      { title: '组合有哪些变化', bullets: ['股票提高 3.0 个百分点至 41.0%（1.689 亿英镑）', '通胀挂钩债券提高到 8.0%（3,300 万英镑）', '实物资产提高到 12.0%（4,940 万英镑）', '现金降到 5.0%（2,060 万英镑），仍高于 5% 下限'] },
      { title: '风险与缓解', bullets: ['通胀与利率：通胀挂钩债券和实物资产', '股票回撤：41.0% 的权重仍在约定区间内', '实物资产流动性：长期持有、分批投入', '私募市场：降低 2.0 个百分点至 8.0%'] },
      { title: '流动性与现金', bullets: ['建议现金及短期存款：2,060 万英镑（5.0%）', '现金下限：不低于组合的 5.0%', '分配需求由现金和债券收入覆盖', '每次季度回顾报告流动性'] },
      { title: '执行与下一步', bullets: ['在投资委员会批准建议配置', '批准后 10 个工作日内发出过渡指令', '与基金会确认 5.0% 现金下限', '在下次季度回顾报告新配置'] },
      { title: '请求决定', bullets: ['批准 2027 年建议的战略配置', '截至 2026 年 11 月 30 日组合规模 4.12 亿英镑', '编号：WRN-IM-2027-014', '联系：foundations@wrenholt.example.com'] },
    ],
  },
  report: {
    'en-US': {
      title: 'Strategic Allocation Review 2027',
      subtitle: 'Investment memorandum for the Harrowgate Family Foundation',
      meta: ['Wrenholt Private Bank · Investment Office', 'Reference WRN-IM-2027-014 · 21 December 2026', 'Strictly private & confidential. All figures are invented.'],
      sections: [
        { heading: '1. Purpose and recommendation', paragraphs: [
          'This memorandum reviews the strategic allocation of the Harrowgate Family Foundation portfolio, valued at £412.0 million at 30 November 2026. We recommend that the Investment Committee approve the proposed allocation below and keep cash at 5.0% of the portfolio.',
          'The proposal raises global equities by 3.0 percentage points to 41.0%, inflation-linked bonds by 2.0 points to 8.0% and real assets by 2.0 points to 12.0%. It funds those increases by reducing investment-grade bonds by 1.0 point to 26.0%, private markets by 2.0 points to 8.0% and cash by 4.0 points to 5.0%.',
        ] },
        { heading: '2. Market context', paragraphs: [
          'Cash yields are higher than they were when the current allocation was set, so holding 9.0% in cash now carries a larger opportunity cost. At the same time, the foundation\'s spending plan needs protection from inflation, and long-dated real assets can supply income that moves with prices.',
          'The proposal keeps the portfolio diversified across six asset classes. It does not add a new asset class or change the foundation\'s risk range. The largest weight remains global equities at 41.0%, and cash stays at the 5.0% floor the foundation has set.',
        ] },
        { heading: '3. Proposed allocation', paragraphs: [
          'The table sets out the current and proposed strategic allocation as at 30 November 2026. The portfolio value is £412.0 million. Proposed values are in GBP million and are rounded to one decimal place.',
          'The largest increase is global equities, from 38.0% to 41.0%, or £168.9 million. Inflation-linked bonds rise from 6.0% to 8.0% and real assets from 10.0% to 12.0%. Investment-grade bonds fall from 27.0% to 26.0%, private markets from 10.0% to 8.0% and cash from 9.0% to 5.0%.',
        ], table: {
          caption: 'Table 1. Current and proposed strategic allocation, as at 30 November 2026 (all figures invented for illustration)',
          head: ['Asset class', 'Current (%)', 'Proposed (%)', 'Change (pp)', 'Proposed value (GBP m)'],
          rows: [['Global equities', '38.0', '41.0', '+3.0', '168.9'], ['Investment-grade bonds', '27.0', '26.0', '-1.0', '107.1'], ['Inflation-linked bonds', '6.0', '8.0', '+2.0', '33.0'], ['Real assets (land and infrastructure)', '10.0', '12.0', '+2.0', '49.4'], ['Private markets', '10.0', '8.0', '-2.0', '33.0'], ['Cash and short-term deposits', '9.0', '5.0', '-4.0', '20.6'], ['Total', '100.0', '100.0', '0.0', '412.0']],
          note: 'Currency: GBP. Portfolio value: GBP 412.0 million. Figures are invented for illustration.',
        } },
        { heading: '4. What the changes do', paragraphs: [
          'The increase in global equities raises the portfolio\'s growth exposure while keeping equities at 41.0%, inside the range the foundation has approved. Inflation-linked bonds rise to 8.0%, adding protection for spending that is exposed to inflation. Real assets rise to 12.0%, adding land and infrastructure income with a lower liquidity profile.',
          'On the funding side, investment-grade bonds fall by 1.0 point to 26.0%, reducing fixed-interest exposure where yields are lower. Private markets fall by 2.0 points to 8.0%, which also lowers the pace of future capital calls. Cash falls from 9.0% to 5.0%, leaving £20.6 million at the floor.',
        ] },
        { heading: '5. Risks and mitigations', paragraphs: [
          'Inflation and rates. Higher inflation would hurt nominal bonds and cash; inflation-linked bonds and real assets are the mitigation. The proposed weights raise both, and the total remains within the agreed risk range.',
          'Equity drawdown. A 41.0% equity weight can fall sharply in a market drawdown. The mitigation is the agreed range and a diversified portfolio; the proposal does not add leverage or derivatives. Real asset liquidity and private markets pacing are handled by the long holding period and staged funding described below.',
        ] },
        { heading: '6. Liquidity and cash', paragraphs: [
          'Cash and short-term deposits are proposed at £20.6 million, or 5.0% of the £412.0 million portfolio. The foundation\'s cash floor is 5.0%, so the proposal meets it exactly. Investment-grade bonds at £107.1 million provide a second source of liquidity.',
          'The foundation\'s distribution needs are met from cash and bond income. Private markets at £33.0 million are the least liquid holding; the reduction from 10.0% to 8.0% lowers future capital calls. Liquidity will be reported at each quarterly review.',
        ] },
        { heading: '7. Implementation and next steps', paragraphs: [
          'If the Investment Committee approves the proposal, the Investment Office will instruct the transition within 10 business days. The transition will sell the reductions in investment-grade bonds, private markets and cash to fund the increases in global equities, inflation-linked bonds and real assets.',
          'The foundation will confirm the 5.0% cash floor in writing before the transition starts. The Investment Office will report the new allocation at the next quarterly review, with a liquidity statement and a note on any deviation from the proposed weights.',
        ] },
        { heading: '8. Decision', paragraphs: [
          'The Investment Committee is asked to approve the proposed strategic allocation for the Harrowgate Family Foundation: global equities 41.0%, investment-grade bonds 26.0%, inflation-linked bonds 8.0%, real assets 12.0%, private markets 8.0%, and cash and short-term deposits 5.0%.',
          'The portfolio value behind this proposal is £412.0 million at 30 November 2026. The reference is WRN-IM-2027-014. Questions may go to the Investment Office or to foundations@wrenholt.example.com.',
        ] },
      ],
    },
    'zh-CN': {
      title: '2027 年战略配置回顾',
      subtitle: '致 Harrowgate 家族基金会的投资备忘录',
      meta: ['Wrenholt 私人银行 · 投资办公室', '编号 WRN-IM-2027-014 · 2026 年 12 月 21 日', '严格保密。所有数字均为虚构。'],
      sections: [
        { heading: '1. 目的与建议', paragraphs: [
          '本备忘录回顾 Harrowgate 家族基金会的战略配置。截至 2026 年 11 月 30 日，组合规模为 4.12 亿英镑。建议投资委员会批准下列建议配置，并把现金保持在组合的 5.0%。',
          '建议把全球股票提高 3.0 个百分点至 41.0%，通胀挂钩债券提高 2.0 个百分点至 8.0%，实物资产提高 2.0 个百分点至 12.0%。资金来源是投资级债券降低 1.0 个百分点至 26.0%，私募市场降低 2.0 个百分点至 8.0%，现金降低 4.0 个百分点至 5.0%。',
        ] },
        { heading: '2. 市场背景', paragraphs: [
          '目前现金收益率高于制定现行配置时，持有 9.0% 现金的机会成本更大。同时，基金会的支出计划需要抵御通胀，长期实物资产可以提供随价格变动的收入。',
          '建议继续保持六类资产的分散配置，不增加新的资产类别，也不改变基金会的风险区间。最大权重仍是全球股票 41.0%，现金保持在基金会设定的 5.0% 下限。',
        ] },
        { heading: '3. 建议配置', paragraphs: [
          '下表列出截至 2026 年 11 月 30 日的当前配置与建议配置。组合规模为 4.12 亿英镑，建议金额单位为百万英镑，保留一位小数。',
          '增幅最大的是全球股票，从 38.0% 提高到 41.0%，即 1.689 亿英镑。通胀挂钩债券从 6.0% 提高到 8.0%，实物资产从 10.0% 提高到 12.0%。投资级债券从 27.0% 降到 26.0%，私募市场从 10.0% 降到 8.0%，现金从 9.0% 降到 5.0%。',
        ], table: {
          caption: '表 1. 截至 2026 年 11 月 30 日的当前与建议战略配置（数字均为虚构说明）',
          head: ['资产类别', '当前（%）', '建议（%）', '变化（百分点）', '建议金额（百万英镑）'],
          rows: [['全球股票', '38.0', '41.0', '+3.0', '168.9'], ['投资级债券', '27.0', '26.0', '-1.0', '107.1'], ['通胀挂钩债券', '6.0', '8.0', '+2.0', '33.0'], ['实物资产（土地与基础设施）', '10.0', '12.0', '+2.0', '49.4'], ['私募市场', '10.0', '8.0', '-2.0', '33.0'], ['现金及短期存款', '9.0', '5.0', '-4.0', '20.6'], ['合计', '100.0', '100.0', '0.0', '412.0']],
          note: '币种：英镑。组合规模 4.12 亿英镑。数字为虚构说明。',
        } },
        { heading: '4. 调整的作用', paragraphs: [
          '提高全球股票增加组合的增长敞口，同时把股票权重保持在 41.0%，仍在基金会批准的区间内。通胀挂钩债券提高到 8.0%，为受通胀影响的支出增加保护。实物资产提高到 12.0%，增加土地和基础设施收入，但流动性较低。',
          '资金来源方面，投资级债券降低 1.0 个百分点至 26.0%，减少收益率较低的固定利息敞口。私募市场降低 2.0 个百分点至 8.0%，也降低未来出资节奏。现金从 9.0% 降到 5.0%，正好保留 2,060 万英镑的下限。',
        ] },
        { heading: '5. 风险与缓解', paragraphs: [
          '通胀与利率。通胀上升会伤害名义债券和现金，缓解工具是通胀挂钩债券和实物资产。建议提高这两类权重，总风险仍在约定区间内。',
          '股票回撤。41.0% 的股票权重在市场下跌时可能明显缩水。缓解依靠约定区间和分散配置；建议不使用杠杆或衍生品。实物资产流动性和私募节奏通过长期持有和分批投入管理。',
        ] },
        { heading: '6. 流动性与现金', paragraphs: [
          '建议现金及短期存款为 2,060 万英镑，占 4.12 亿英镑组合的 5.0%。基金会的现金下限是 5.0%，建议正好满足。1.071 亿英镑的投资级债券提供第二层流动性。',
          '基金会的分配需求由现金和债券收入覆盖。私募市场 3,300 万英镑是流动性最低的持仓；从 10.0% 降到 8.0% 可以降低未来出资。每次季度回顾都会报告流动性。',
        ] },
        { heading: '7. 执行与下一步', paragraphs: [
          '如果投资委员会批准建议，投资办公室将在 10 个工作日内发出过渡指令。过渡会卖出投资级债券、私募市场和现金的减仓部分，为全球股票、通胀挂钩债券和实物资产的增仓提供资金。',
          '基金会在过渡开始前以书面确认 5.0% 现金下限。投资办公室将在下次季度回顾报告新配置，并附流动性说明和任何偏离建议权重的情况。',
        ] },
        { heading: '8. 决定', paragraphs: [
          '请投资委员会批准 Harrowgate 家族基金会的建议战略配置：全球股票 41.0%、投资级债券 26.0%、通胀挂钩债券 8.0%、实物资产 12.0%、私募市场 8.0%、现金及短期存款 5.0%。',
          '本建议对应的组合规模为截至 2026 年 11 月 30 日的 4.12 亿英镑。编号 WRN-IM-2027-014。问题可联系投资办公室或 foundations@wrenholt.example.com。',
        ] },
      ],
    },
  },
};
