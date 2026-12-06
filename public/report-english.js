// Only translate known output from the research tools. Keep archived evidence,
// user prompts and the input to the offline verifier unchanged.
const labels={
 '行情质量':'Data quality','价格走势':'Price trend','价格回撤与修复':'Price drawdown and recovery',
 '收盘波动':'Close-to-close volatility','分年表现':'Yearly performance','整手资金检查':'Lot affordability',
 '本地模拟日线 · 示例 v1':'Synthetic daily bars · Demo v1',
 '模拟原价（不复权）':'Unadjusted simulated prices','不复权':'Unadjusted',
 '复权口径未核实':'Adjustment method unknown',
 '合成价格只验证研究流程。':'Synthetic prices are for workflow testing only.',
 '存档复权口径未核验。':'The archive’s adjustment method is unknown.',
 '仅基于合成行情。':'Based on synthetic data only.',
 '有效日线不足，无法完整分析。':'Too few valid daily bars for a full analysis.',
 '已按年度分段计算价格变化和波动。':'Price changes and volatility were calculated by year.',
 '有效样本有缺口，波动和修复时间需结合缺口复核。':'Data gaps may affect volatility and recovery times.',
 '区间内最深回撤随后已修复。':'The price recovered from the largest drawdown in this period.',
 '区间内最深回撤尚未修复。':'The price has yet to recover from the largest drawdown in this period.',
 '期末价格高于期初，期间仍经历过下跌。':'The price finished higher despite declines along the way.',
 '所设预算无法覆盖任何一个有效日的一手估算成本。':'The budget fell short of the estimated cost of one lot on every valid day.',
 '不足以计算区间表现。':'There is too little data to calculate the period return.',
 '已排除异常或停牌行，请核查缺口。':'Invalid and suspended rows were excluded. Review the gaps.',
 '已返回的行通过价格与成交量初检。':'All returned rows passed the basic price and volume checks.',
 '存档复权口径未核验，价格变化只能作探索性研究。':'Price changes are exploratory because the archive’s adjustment method is unknown.',
 '行级检查不能证明交易日完整。':'Row checks cannot establish complete trading-day coverage.',
 '此处未计入交易成本。':'This figure excludes trading costs.',
 '有效样本内收盘价未跌破此前峰值。':'No valid closing price fell below a previous peak.',
 '相邻收盘收益率样本不足，无法估计波动。':'There are too few consecutive closing returns to estimate volatility.',
 '首段用首个有效收盘价，其余优先用上年末收盘价。':'The first period starts at its first valid close. Later years use the previous year-end close when available.',
 '仅检查资金，不代表可成交。':'This checks the budget only. Execution is not guaranteed.',
 '准备由模型选择研究工具':'Preparing to select research tools with the model',
 '本地研究流程正在识别问题':'Identifying the research question locally',
 '核对日期、开高低收和交易状态':'Checking dates, OHLC prices and trading status',
 '走势中观察到价格回落，补充最大回撤与修复检查。':'The price declined during this period. Checking maximum drawdown and recovery.',
 '已按模型选择的证据生成解读':'Summarized the evidence selected by the model',
 '已依据本地计算汇总研究结果':'Summarized the local calculations',
 '历史存档复权口径未核验，不具备完整的涨跌停与公司行动信息。价格及整手资金只供探索性估算。':'The archive lacks verified adjustment details and complete price limits and corporate actions. Price and lot cost estimates are exploratory.',
 '停牌、无量和无效行已剔除，回撤修复按有效日计；波动计算跳过跨越剔除行的变动。':'Suspended, zero-volume and invalid rows were excluded. Recovery counts valid days only. Volatility skips returns spanning excluded rows.',
 '指数不是可按一手买入的股票，不估算资金门槛。':'The lot cost check does not apply to an index.',
 '价格与成交量按代码和日期确定性生成，仅供演示，和同名证券的真实行情无关。':'Prices and volumes are generated deterministically by ticker and date. They do not reflect actual market data.',
 '周一至周五均视为交易日，不扣除法定节假日。统一模拟 ±10% 涨跌停，成交量单位为股。':'The simulation uses all weekdays, including holidays, with ±10% price limits. Volume is in shares.',
 '按原始价计算，未模拟分红、送转或配股，除权除息可能导致净值跳变。成交量由手转为股。':'Prices are unadjusted. Dividends, bonus shares and rights issues are excluded, so corporate actions may cause jumps in NAV. Volume was converted from lots to shares.',
 '未返回的交易日不补价，不区分停牌、节假日和供应商缺行。涨跌停价格按日匹配，缺失即停止。':'Missing dates are not filled. Suspensions, holidays and missing rows cannot be distinguished. Missing daily price limits halt the run.',
 '本地历史存档，原始供应商与复权方式未核实。仅供探索，不能据此确认真实投资收益。':'The local archive’s provider and adjustment method are unverified. The data supports exploratory research only and cannot substantiate actual returns.',
 '成交量和成交额保留源文件数值，单位未核实。存档没有涨跌停价格，未推算封板或成交限制。':'Volume and turnover use source values with unverified units. The archive lacks daily price limits, so limit-related execution constraints were not inferred.',
 '这是指数序列，仅供行情分析，不可用作交易标的。':'This index is available for analysis only and cannot be traded.',
 '异常行保留但不参与计算或成交，无法据此认定停牌。':'Invalid rows remain in the archive but are excluded from calculations and fills. They do not establish a trading suspension.',
 '当前一次研究一只标的。请给出要分析的六位代码。':'Research currently supports one security at a time. Enter a six-digit ticker.',
 '请用阿拉伯数字指定预算，例如“本金 100000 元”，以免误读金额。':'Specify the budget in digits, for example “CNY 100000”.',
 '请区分股票代码和唯一的预算金额，例如“股票 600036，本金 100000 元”。':'Identify one ticker and one budget separately, for example “ticker 600036, budget CNY 100000”.',
 '当前研究工具适用于历史日线。可以检查行情质量、价格走势、波动、回撤修复、年度表现或整手资金。请指定其中一项。':'Choose a daily-data analysis such as data quality, price trend, volatility, drawdown and recovery, yearly performance or lot affordability.',
 '无法识别这个股票名称。请直接输入六位代码，避免分析错标的。':'I could not identify this stock by name. Please enter its six-digit ticker.',
 '请核对六位标的代码与交易所。中证500指数仅支持历史存档分析。':'Check the six-digit ticker and exchange. The CSI 500 index is available only in the archive.',
 '请在日期选择器里设置所需区间，或输入所选范围内明确的起止日期。':'Use the date selector or specify both dates within the selected range.',
 '所选区间没有足够的交易日，请扩大区间或缩短观察窗口。':'Too few trading days. Expand the date range or shorten the lookback.',
 '模型需要更明确的历史日线问题，请指定走势、回撤、波动、年度或数据质量。':'Specify a question about daily price trends, drawdown, volatility, yearly results or data quality.'
}
const pct=text=>text==='样本不足'?'insufficient data':text
const patterns=[
 [/^本地日线存档 · ([0-9–-]+)$/, 'Local daily archive · $1'],
 [/^已确定研究标的 (.+) · (\S+) 至 (\S+)$/, 'Selected $1 · $2 to $3'],
 [/^获取 (\S+) 的研究日线$/, 'Fetching daily bars for $1'],
 [/^(.+) · (\d+) 行$/,(_,source,n)=>`${reportEnglish(source)} · ${n} rows`],
 [/^模型正在核对第 (\d+) 轮证据$/, 'Reviewing evidence in model round $1'],
 [/^第 (\d+) 轮选择了 (.+)$/,(_,n,list)=>`Round ${n} selected ${list.split('、').map(reportEnglish).join(', ')}`],
 [/^共 (\d+) 行，(\d+) 行有效。$/, '$2 of $1 rows are valid.'],
 [/^区间共 (\d+) 行，有效 (\d+) 行，无效价格 (\d+) 行，无量 (\d+) 行。$/, 'Of $1 rows, $2 are valid, $3 have invalid prices and $4 have no volume.'],
 [/^(\S+ 至 \S+|无有效区间) · 价格或字段异常 (\d+) 行 · 停牌或无量 (\d+) 行$/,(_,span,bad,zero)=>`${span==='无有效区间'?'No valid dates':span.replace(' 至 ',' to ')} · Invalid fields or prices ${bad} · Suspended or zero volume ${zero}`],
 [/^首末有效收盘价的区间变化为 (\S+)。$/, 'The price changed by $1 between the first and last valid closes.'],
 [/^(\S+) 至 (\S+) · 收盘价 (.+)$/, '$1 to $2 · Close $3'],
 [/^收盘价最大回撤为 (\S+)。$/, 'Maximum closing price drawdown was $1.'],
 [/^在 (\S+) 重回前高，自谷底经过 (\d+) 个有效交易日。$/,(_,date,n)=>`The price regained its previous peak on ${date}, ${n} valid trading day${n==='1'?'':'s'} after the trough.`],
 [/^截至 (\S+) 尚未重回该峰值。$/, 'The price had not regained its peak as of $1.'],
 [/^峰值日 (\S+) · 谷底日 (\S+) · 期末距区间高点 (\S+)$/, 'Peak $1 · Trough $2 · Closing gap to period high $3'],
 [/^期末距区间高点 (\S+)$/, 'Closing gap to period high $1'],
 [/^单日波动率 (\S+)，折算年化波动率 (\S+)。$/, 'Daily volatility was $1, or $2 annualized.'],
 [/^(\d+) 组相邻有效行 · 简单收益率样本标准差 × √252$/, '$1 consecutive valid pairs · Sample standard deviation of simple returns × √252'],
 [/^(\d{4}) 年价格变化 (\S+)，年化波动 (\S+)。$/,(_,year,r,v)=>`${year} price change ${pct(r)}, annualized volatility ${pct(v)}.`],
 [/^(\d{4}-\d\d-\d\d → [\d →·-]+)。$/, '$1.'],
 [/^按 (\S+) 元预算估算，(\d+) 个有效日中有 (\d+) 日可覆盖一手成本。$/, 'An estimated budget of CNY $1 covered one lot on $3 of $2 valid days.'],
 [/^最低 (\S+) 元，末日 (\S+) 元。$/, 'The minimum was CNY $1 and the last valid day required CNY $2.'],
 [/^按 100 股、开盘价和 (\S+) 买入滑点、佣金 (\S+)（最低 (\S+) 元）估算。$/, 'Based on 100 shares at the open, $1 buy slippage and $2 commission with a CNY $3 minimum.']
]
export function reportEnglish(text){
  if(typeof text!=='string'||!text)return text
  if(Object.hasOwn(labels,text))return labels[text]
  // A summary may combine several independent findings and source notes.
  const sentences=text.split(/(?<=。)/)
  if(sentences.length>1){
    const parts=sentences.map(reportEnglish)
    return parts.every((p,i)=>p===sentences[i])?text:parts.join(' ')
  }
  for(const [pattern,translation] of patterns){
    if(pattern.test(text))return text.replace(pattern,translation)
  }
  return text
}
