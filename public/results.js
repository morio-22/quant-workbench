import {E,icon,btn,ib,link,stock,titleOf,ver,fmtTime,tone,pct,num,kpis,logs,empty,flag,picker,ranges,legend,metrics,badge} from './ui.js'
import {tr,translate,onLanguageChange} from './i18n.js'

import {chartColors} from './charts.js'
const tabLabels=()=>tr(['概览','K 线与买卖点','净值与回撤','交易记录','数据与日志'],['Overview','Candles & trades','NAV & drawdown','Trades','Data & logs'])
export let tabs=tabLabels()
onLanguageChange(()=>{tabs=tabLabels()})
const span=(start,end)=>start+tr(' 至 ',' to ')+end
const barCount=n=>tr(n+' 根日线',n+(n===1?' daily bar':' daily bars'))
const side=buy=>buy?tr('买入','Buy'):tr('卖出','Sell')
const sourceLabel=mode=>mode==='demo'?tr('合成行情','Synthetic data'):
 mode==='archive'?tr('本地历史存档 · 复权未核实 · 无涨跌停价','Local archive · Adjustments unverified · Price limits unavailable'):
 tr('在线行情 · 不复权','Online data · Unadjusted')

export function overlays(r){
 const colors=chartColors.averages
 const periods=r.result.maPeriods
 if(!periods)return undefined
 return periods.slice(0,4).map((period,i)=>({period,color:colors[i],label:'MA'+period}))
}
export const both=(r,type='returnPct')=>{
 const dd=type==='drawdown',nav=type==='nav'
 const label=dd?tr('策略回撤','Strategy drawdown'):nav?tr('策略净值','Strategy NAV'):tr('策略收益','Strategy return')
 return [{label,color:dd?chartColors.drawdown:chartColors.primary,fill:true,points:r.result.series.map(x=>({date:x.date,value:dd?x.drawdown:nav?x.nav:(x.nav-1)*100}))},
 {label:tr('买入持有','Buy and hold'),color:chartColors.benchmark,dashed:true,points:r.result.series.map(x=>({date:x.date,value:dd?x.benchmarkDrawdown:nav?x.benchmark:(x.benchmark-1)*100}))}]
}
export const chartblock=(id,title,lines,size='')=>`<section class="card chartcard"><div class="bar"><div class="flex titlepair"><h2>${title}</h2>${legend(lines)}</div>${ranges()}</div><div id="${id}" class="plot ${size}"></div></section>`
const hint=()=>`<div class="hint">${icon('MousePointerClick',14)}${tr('悬浮读数 · 滚轮缩放 · 拖动平移 · 双击复位','Hover to inspect · Scroll to zoom · Drag to pan · Double-click to reset')}</div>`
const pairs=(label,value)=>`<div><span>${E(label)}</span><b>${E(value)}</b></div>`
function assumptions(r){
 const a=r.strategy,p=a.params
 const params=Object.entries(p).filter(([k])=>new RegExp('\\b'+k+'\\b','i').test(a.buy+' '+a.sell))
 return `<section class="card pad"><h2>${tr('策略快照','Strategy snapshot')} ${ver(r.version)}</h2>
 <div class="rules"><small class="trade-buy">${side(true)}</small><code>${E(a.buy)}</code><small class="trade-sell">${side(false)}</small><code>${E(a.sell)}</code></div>
 <div class="facts">${params.map(([k,v])=>pairs(k,v)).join('')}
 ${pairs(tr('目标仓位','Target exposure'),a.position+'%')}
 ${pairs(tr('初始资金','Starting capital'),num(a.capital,0)+tr(' 元',' CNY'))}
 ${pairs(tr('双边佣金','Commission per side'),a.commission+tr('% · 最低 '+a.minFee+' 元','% · Min. '+a.minFee+' CNY'))}
 ${pairs(tr('印花税','Stamp duty'),tr('卖出 '+a.stamp+'%',a.stamp+'% on sales'))}
 ${pairs(tr('单边滑点','Slippage per side'),a.slip+'%')}</div></section>`
}
function overview(r){
 const {trades,series,metrics:m,benchmarkMetrics:b}=r.result
 const excess=m.returnPct-b.returnPct
 const diff=Math.abs(excess).toFixed(2)
 const min=series.reduce((a,b)=>a.drawdown<b.drawdown?a:b)
 const buys=trades.filter(t=>t.side==='buy').length,sells=trades.length-buys
 const fee=num(trades.reduce((s,x)=>s+x.fee,0)),slip=num(trades.reduce((s,x)=>s+x.slippage,0))
 const comparison=tr(
   `策略收益比买入持有${excess>=0?'高':'低'} <b>${diff} 个百分点</b>。`,
   excess===0?'The strategy matched buy and hold. ':`The strategy ${excess>0?'beat':'trailed'} buy and hold by <b>${diff} percentage points</b>. `)
 const risk=m.maxDrawdown<0
   ?tr(`净值最大回撤为 ${pct(m.maxDrawdown)}，出现在 ${min.date}。`,`NAV reached its maximum drawdown of ${pct(m.maxDrawdown)} on ${min.date}.`)
   :tr('区间内策略净值没有低于此前峰值。','Strategy NAV never fell below its previous peak.')
 const activity=trades.length?tr(
   `买入 ${buys} 笔，卖出 ${sells} 笔。佣金与印花税共 ${fee} 元，滑点成本 ${slip} 元。`,
   `The strategy made ${buys} ${buys===1?'purchase':'purchases'} and ${sells} ${sells===1?'sale':'sales'}. Commissions and stamp duty totaled ${fee} CNY. Slippage cost ${slip} CNY.`)
   :tr('区间内没有成交，请查看信号条件、资金及数据日志。','No trades were filled. Check the signal rules, available capital and data logs.')
 return `<section class="card">${kpis(r)}</section>
 ${chartblock('returns',tr('累计收益走势','Cumulative return'),both(r),'wide')}
 <div class="twocol"><section class="card pad insight"><h2>${icon('Sparkles',19)}${tr('结果解读','Results')}</h2>
 <p>${comparison}${E(risk)}</p><p>${E(activity)}</p>
 <p class="dim">${r.mode==='demo'?tr('基于合成行情。','Based on synthetic data. '):''}${tr('同一区间内修改参数后的表现属于样本内结果，未做样本外检验。','Retuning on the same period gives in-sample results. There was no out-of-sample test.')}</p>
 <div class="scan-actions">${link('tab',tr('查看交易记录','View trades'),'data-i="3"')}${link('skill-review',tr('回测体检','Run checks'),'data-id="'+r.id+'"')}${link('scan-version',tr('扫描自选股','Scan watchlist'),'data-id="'+r.id+'"')}</div></section>${assumptions(r)}</div>`
}
function candles(r,date){
 const series=r.result.series,x=series.find(d=>d.date===date)||series.at(-1),a=r.strategy.params
 const quotes=[['开','Open',x.open],['高','High',x.high],['低','Low',x.low],['收','Close',x.close]]
 const note=tr(`高点回落按当日收盘价与近 ${a.lookback} 个有效交易日的最高收盘价计算，按正数显示。策略净值回撤见「净值与回撤」。`,
   `The price decline is the positive percentage below the highest close in the last ${a.lookback} valid sessions. For portfolio losses from peak NAV, open “NAV & drawdown”.`)
 return `<section class="card chartcard">
 <div class="bar"><div class="flex titlepair"><h2>${E(stock(r.symbol))} · ${tr('日线','Daily')}</h2>${legend(overlays(r)??[{color:chartColors.averages[0],label:'MA'+a.ma}])}${r.result.maPeriods?.length>4?'<small>'+tr('仅显示前 4 条均线','First 4 MAs shown')+'</small>':''}<div class="key"><b class="trade-buy">B ${side(true)}</b><b class="trade-sell">S ${side(false)}</b></div></div>${ranges(date?-1:126)}</div>
 <div class="quote"><b>${date?tr('成交定位 · ','Trade on '):''}${E(x.date)}</b>${quotes.map(([zh,en,v])=>`<span>${tr(zh,en)} ${num(v)}</span>`).join('')}<span>${tr(`距近 ${a.lookback} 日高点回落`,`Below ${a.lookback}-day high`)} <b class="price-drawdown-value">${pct(x.priceDrawdown)}</b></span></div>
 <div class="plot candles" id="candles"></div>
 <div class="chartfoot">${hint()}<span>${E(translate(r.adjustment||'—'))} · ${tr('红涨绿跌 · 平盘灰色','Red up, green down, gray flat')}</span></div></section>
 ${flag(note)}`
}
function drawdown(r){
 const worst=pct(r.result.metrics.maxDrawdown)
 return `${chartblock('nav',tr('策略净值','Net asset value'),both(r,'nav'),'short')}${chartblock('drawdown',tr('净值回撤','NAV drawdown'),both(r,'drawdown'),'short')}
 ${flag(tr(`起始净值为 1。回撤为当日净值相对截至当日历史最高净值的变化率，最大回撤为 ${worst}。缩放只改变视窗，指标仍按完整回测区间计算。`,
 `NAV starts at 1. Drawdown measures the change from the highest NAV reached so far. Maximum drawdown was ${worst}. Zooming keeps all metrics based on the full backtest.`))}`
}
function trades(r){
 const list=r.result.trades
 const headers=tr(['信号日期','成交日期','方向','成交价','股数','成交额（元）','佣金','印花税','滑点成本','定位'],['Signal date','Fill date','Side','Fill price','Shares','Value (CNY)','Commission','Stamp duty','Slippage','Chart'])
 return `<section class="card"><div class="bar"><div class="flex"><h2>${tr('成交明细','Trade history')}</h2><span class="count">${list.length}${tr(' 笔','')}</span></div>${btn('csv',tr('导出 CSV','Export CSV'),'Download')}</div>
 ${list.length?`<div class="tablewrap"><table class="trades"><thead><tr>${headers.map(h=>`<th>${h}</th>`).join('')}</tr></thead>
 <tbody>${list.map(t=>`<tr role="button" tabindex="0" data-act="trade" data-date="${E(t.date)}"><td>${E(t.signalDate)}</td><td>${E(t.date)}</td><td><b class="${t.side==='buy'?'trade-buy':'trade-sell'}">${side(t.side==='buy')}</b></td><td>${num(t.price,5)}</td><td>${num(t.quantity,0)}</td><td>${num(t.amount)}</td><td>${num(t.commission)}</td><td>${num(t.stamp)}</td><td>${num(t.slippage)}</td><td class="primary-text">${icon('ChartCandlestick',17)}</td></tr>`).join('')}</tbody></table></div>`:empty(tr('区间内没有成交','No trades in this period'),tr('可在数据与日志中核对是否有停牌、封板或资金不足等情况。','Check Data & logs for suspensions, price limits or insufficient capital.'))}
 </section>${flag(tr('点击一笔交易即可定位 K 线。滑点已计入成交价，佣金与印花税另计。成交价格在此保留 5 位小数，精确值见运行快照。','Select a trade to locate its candle. Fill prices include slippage. Commission and stamp duty are separate. The table shows five decimals. The run snapshot keeps full precision.'))}`
}

function audit(r){
 const archive=r.mode==='archive'
 const limits=archive?tr('存档无涨跌停价，无法判断封板，成交可能偏乐观。','The archive lacks price limits, so simulated fills may be optimistic. '):
   tr('开盘涨停不买、跌停不卖，待成交指令顺延。','Buys at the upper opening limit and sales at the lower opening limit are deferred. ')
 const adjustment=archive?tr('存档复权口径和量额单位未核实。','Archive adjustments and units for volume and turnover are unverified. '):tr('日线不复权。','Daily prices are unadjusted. ')
 return `<div class="twocol"><section class="card pad"><div class="bar"><h2>${tr('运行信息','Run details')}</h2>${btn('json',tr('导出快照','Export snapshot'),'Download')}</div><div class="facts audit">
 ${pairs(tr('运行 ID','Run ID'),r.id.slice(4))}${pairs(tr('运行时间','Run time'),fmtTime(r.createdAt))}${pairs(tr('标的','Security'),stock(r.symbol)+' '+r.symbol)}${pairs(tr('请求区间','Requested period'),span(r.start,r.end))}
 ${r.result?pairs(tr('实际区间','Actual period'),span(r.result.series[0].date,r.result.series.at(-1).date))+pairs(tr('日线数量','Daily bars'),r.result.series.length):''}
 ${pairs(tr('数据来源','Data source'),r.source?translate(r.source):tr('未取得行情','No data retrieved'))}${pairs(tr('复权方式','Price adjustment'),translate(r.adjustment||'—'))}${r.hash?pairs('SHA-256',r.hash):''}</div>
 ${r.prompt?`<p>${tr('研究想法','Research prompt')} · ${E(r.prompt)}</p>`:''}
 ${(r.notes||[]).map(n=>`<p class="dim">${E(translate(n))}</p>`).join('')}</section>
 ${r.result?assumptions(r):''}</div>
 <section class="card pad"><h2>${tr('工具调用记录','Tool log')}</h2>${logs(r.logs)}${r.result?.events.map(e=>`<p>${E(e.date)}　${E(translate(e.message))}</p>`).join('')||''}</section>
 <section class="card pad"><h2>${tr('成交与数据处理','Execution and data handling')}</h2>
 <p>${tr('收盘确认信号，最早下一交易日开盘成交。按 100 股整数手买入，卖出全部持仓，期末按收盘价估值。','Signals use the close. Orders can fill from the next session’s open. Buys use 100-share lots and sales close the entire position. Remaining shares are valued at the final close. ')}${limits}${tr('停牌、无量或无效价格行不产生信号，沿用上次估值。缺失日期不生成行情。','Suspended sessions, zero volume and invalid prices generate no signals. The last valuation is carried forward. Missing dates stay blank.')}</p>
 <p>${tr('买入持有基准从首个可买开盘起全仓持有，同资金、费率及滑点。','Buy and hold invests the available capital at the first eligible open using the same fees and slippage. ')}${adjustment}${tr('未单独模拟分红送转。换手率按累计双边成交额除以日末平均权益计算。','Dividends and share distributions are not modeled separately. Turnover equals total purchases and sales divided by average end-of-day equity.')}</p></section>`
}
export function detail(s,r){
 if(!r)return empty(tr('暂无可查看的回测','No backtests yet'),tr('在研究实验室运行一次回测，再查看交易和净值。','Run a backtest in the Research Lab to see trades and NAV.'),btn('new',tr('新建研究','New research'),'Plus','primary'))
 const ok=r.status==='done',i=s.tab
 return `<div class="heading detailheading"><div><div class="flex"><h1>${E(titleOf(r))}</h1>${ver(r.version)}${badge(r)}</div><p>${E(stock(r.symbol))} ${E(r.symbol)}　·　${tr('日线','Daily')}　·　${E(span(r.start,r.end))}　·　${sourceLabel(r.mode)}</p></div>
 <div class="flex">${btn('edit',tr('编辑策略','Edit strategy'),'Pencil')}${ok?btn('compare',tr('加入对比','Compare'),'GitCompareArrows','primary'):''}</div></div>
 ${ok?`<div class="tabs">${tabs.map((name,j)=>`<button class="${j===i?'active':''}" data-act="tab" data-i="${j}">${name}</button>`).join('')}<div class="spacer"></div>${btn('history',tr('切换记录','Switch run'),'History','textbtn')}</div>`:flag(translate(r.error),'error')}
 <div class="stack">${ok?[overview,candles,drawdown,trades,audit][i](r,s.focus):audit(r)}</div>`
}
export function compareLines(a,b,key){
 return [a,b].map((r,i)=>({label:(i?'B · ':'A · ')+titleOf(r)+' v'+r.version,color:i?chartColors.compare:chartColors.primary,dashed:i===1,points:r.result.series.map(x=>({date:x.date,value:x[key]}))}))
}
export function comparison(s,a,b){
 if(!a||!b)return empty(tr('需要两次已完成的回测','Two completed backtests required'),tr('可以在同一研究中调整参数，运行新版本后再来对比。','Adjust the parameters in a study, run another version and return to compare the results.'),btn(a?'edit':'new',a?tr('编辑策略','Edit strategy'):tr('新建研究','New research'),'FlaskConical','primary'))
 const options=s.data.runs.filter(v=>v.status==='done')
 const diff=a.start!==b.start||a.end!==b.end||a.result.series.map(x=>x.date).join()!==b.result.series.map(x=>x.date).join()
 const m=[a,b].map(x=>x.result.metrics)
 const fields=r=>({...r.strategy.params,position:r.strategy.position,capital:r.strategy.capital,commission:r.strategy.commission,stamp:r.strategy.stamp,slip:r.strategy.slip,minFee:r.strategy.minFee,buy:r.strategy.buy,sell:r.strategy.sell})
 const labels=tr(
   {lookback:'高点窗口',threshold:'回落阈值 (%)',ma:'均线周期',fast:'快线',slow:'慢线',position:'仓位 (%)',capital:'资金 (元)',commission:'佣金 (%)',stamp:'印花税 (%)',slip:'滑点 (%)',minFee:'最低佣金 (元)',buy:'买入规则',sell:'卖出规则'},
   {lookback:'Peak window',threshold:'Pullback (%)',ma:'MA period',fast:'Fast MA',slow:'Slow MA',position:'Exposure (%)',capital:'Capital (CNY)',commission:'Commission (%)',stamp:'Stamp duty (%)',slip:'Slippage (%)',minFee:'Minimum fee (CNY)',buy:'Buy rule',sell:'Sell rule'})
 const f=fields(a),g=fields(b)
 const different=Object.keys(f).filter(k=>f[k]!==g[k])
 return `<div class="heading"><h1>${tr('策略对比','Strategy comparison')}</h1>${btn('swap',tr('交换顺序','Swap runs'),'ArrowLeftRight')}</div>
 <div class="stack">
 <div class="twocol selectors">${[a,b].map((r,i)=>`<section class="card"><b class="alpha ${i?'blue':''}">${i?'B':'A'}</b><div>${picker(options,r.id,i?'right':'left','',true)}<p>${E(span(r.result.series[0].date,r.result.series.at(-1).date))} · ${barCount(r.result.series.length)}</p></div>${ib('detail','ArrowUpRight',tr('查看详情','View details'),'data-id="'+r.id+'"')}</section>`).join('')}</div>
 ${diff?flag(tr('回测区间或交易日不一致。曲线按日期并集对齐，缺口留空。指标按各自完整区间计算，请勿直接归因为参数差异。','The periods or trading dates differ. Charts share a timeline with gaps for missing dates. Each run uses its full period, so differences may reflect the dates as well as the parameters.'),'warn'):''}
 ${a.symbol!==b.symbol?flag(tr('两次运行的研究标的不同，请同时考虑标的差异。','These runs use different securities, which may affect the comparison.'),'warn'):''}
 <section class="card"><div class="tablewrap"><table class="comparison"><thead><tr><th>${tr('回测版本','Run')}</th>${metrics.map(([,label])=>'<th>'+label+'</th>').join('')}</tr></thead><tbody>${[a,b].map((r,i)=>`<tr><td><b class="${i?'blue-text':'primary-text'}">${i?'B':'A'}</b>　${E(titleOf(r))} ${ver(r.version)}</td>${metrics.map(([k],j)=>`<td class="number ${j===0?tone(m[i][k]):j===1?'drawdown-value':''}">${j===2?m[i][k]:pct(m[i][k],j===0)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
 <div class="changes"><b>${tr('参数与规则差异','Parameter and rule changes')}</b>${different.length?different.map(k=>`<span>${E(labels[k]||k)}　${E(f[k])} → ${E(g[k])}</span>`).join(''):'<span>'+tr('规则及参数一致','Rules and parameters match')+'</span>'}</div></section>
 ${chartblock('nav',tr('净值对比','NAV comparison'),compareLines(a,b,'nav'),'short')}${chartblock('drawdown',tr('回撤对比','Drawdown comparison'),compareLines(a,b,'drawdown'),'short')}
 ${flag(tr('调参后在同一区间复测仍属样本内研究。图表缩放不改变表格的指标区间。','Retesting the same period after tuning gives in-sample results. Zooming leaves the table metrics unchanged.'))}</div>`
}
