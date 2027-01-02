import {E,icon,pct,stock,tone} from './ui.js'
import {tr,translate} from './i18n.js'

export function missionSummary(report){
  const basket=report.results?.basket
  if(!basket)return ''
  const {rows,comparable,withTrades,beatBenchmark}=basket
  if(!comparable)return tr(`自选股中没有可比标的（共 ${rows.length} 只），请查看逐股原因。`,
    `No comparable stocks in the watchlist (${rows.length} tested). See individual results for details.`)
  const sample=tr(`自选股 ${rows.length} 只，${comparable} 只可比`,`${comparable} of ${rows.length} comparable`)
  if(!withTrades)return sample+tr('，均无成交，无法判断跨标的表现。','. No fills in the comparable sample.')
  return sample+tr(`，${withTrades} 只发生了成交，其中 ${beatBenchmark} 只跑赢买入持有。`,
    `, ${withTrades} with fills. Of those, ${beatBenchmark} beat buy and hold.`)
}

const group=status=>status==='ok'?'traded':status==='no_trades'?'idle':'excluded'
const statusLabels=()=>({
  ok:tr('有成交','With fills'),no_trades:tr('无成交','No fills'),
  range:tr('交易日期不符','Date mismatch'),warmup:tr('预热不足','Too few bars'),
  basis:tr('行情口径不同','Price basis differs'),unavailable:tr('行情不可用','Data unavailable'),
  error:tr('取数失败','Data request failed')
})

function closeSignal(row){
  const signals=[]
  if(row.buy)signals.push(`<span class="trade-buy">${tr('买入条件','Buy condition')}</span>`)
  if(row.sell)signals.push(`<span class="trade-sell">${tr('退出条件','Exit condition')}</span>`)
  return signals.join(' · ')||tr('未触发','No match')
}
function signalEvidence(row){
  if(group(row.status)==='excluded'){
    const reason={
      range:tr('交易日期与原快照无法逐日对齐，即使起止日相同也会排除缺少交易日的标的。','The trading dates do not match the original snapshot day by day. Missing sessions count even with matching start and end dates.'),
      warmup:tr('有效日线不足以完成指标预热。','The available bars do not cover indicator warm-up.'),
      basis:tr('行情来源或复权口径与原快照不同。','The source or price adjustments differ from the original snapshot.'),
      unavailable:tr('区间内无行情或存在停牌、无量、无效日线。','No bars returned, or the period includes suspended, zero-volume or invalid sessions.'),
      error:tr('取数或计算过程未完成，请核对数据来源与接口配置。','Data retrieval or calculation failed. Check the source and provider settings.')
    }[row.status]
    return `<small>${E(reason)}</small>`
  }
  if(!Array.isArray(row.recent))return ''
  const matches=row.recent.map(s=>`<span>${E(s.date)} ${closeSignal(s)}</span>`)
  return `<small class="mission-recent">${tr('近 5 根有效日线','Last 5 valid bars')}　${matches.join('')||tr('无匹配','No matches')}</small>`
}
const rate=value=>`<span class="${tone(value)}">${pct(value,true)}</span>`
function excess(row){
  const delta=row.metrics.returnPct-row.benchmarkMetrics.returnPct
  return `<span class="${tone(delta)}">${delta>0?'+':''}${delta.toFixed(2)}${tr(' 个百分点',' pp')}</span>`
}

function evidenceRow(row,i,headers,labels){
  const key=group(row.status), comparable=key!=='excluded'
  const id='mission-proof-'+i
  const items=[
    `<span class="mission-status">${labels[row.status]||labels.unavailable}</span>`,
    comparable?rate(row.metrics.returnPct):'—',
    comparable?rate(row.benchmarkMetrics.returnPct):'—',
    key==='traded'?excess(row):'—',
    comparable?`<span class="drawdown-value">${pct(row.metrics.maxDrawdown)}</span>`:'—',
    comparable?E(row.metrics.tradeCount):'—',
    comparable?E(pct(row.metrics.turnover)):'—',
    comparable?closeSignal(row):'—'
  ]
  const fields=[
    [tr('实际区间','Actual dates'),[row.start,row.end].filter(Boolean).join(' — ')],
    [tr('有效日线 / 预热所需','Valid bars / required'),row.validBars!=null?row.validBars+' / '+(row.requiredBars??'—'):'—'],
    [tr('行情来源','Source'),translate(row.source)],
    [tr('复权口径','Adjustments'),translate(row.adjustment)]
  ]
  return `<tr data-symbol="${E(row.symbol)}" data-group="${key}">
    <td><button type="button" data-mission-row aria-controls="${id}" aria-expanded="false">
    ${icon('ChevronRight',15)}<span>${E(stock(row.symbol))}<small>${E(row.symbol)}</small></span></button></td>
    ${items.map((item,n)=>`<td data-label="${headers[n+1]}">${item}</td>`).join('')}</tr>
    <tr id="${id}" class="mission-proof" hidden><td colspan="${headers.length}">
    <dl>${fields.map(([name,value])=>`<div><dt>${name}</dt><dd>${E(value||'—')}</dd></div>`).join('')}</dl>
    ${signalEvidence(row)}
    ${row.hash?`<small>SHA-256　<code>${E(row.hash)}</code></small>`:''}</td></tr>`
}

export function missionEvidence(report){
  const basket=report.results?.basket
  if(!basket)return ''
  const {rows,comparable,withTrades,first,asOf}=basket
  const labels=statusLabels()
  const filters=[
    ['all',tr('全部','All'),rows.length],['traded',labels.ok,withTrades],
    ['idle',labels.no_trades,comparable-withTrades],['excluded',tr('不可比','Excluded'),rows.length-comparable]
  ]
  const title=tr('自选股逐股回测','Watchlist backtests')
  const headers=tr(['股票 / 依据','状态','策略收益','买入持有','超额收益','最大回撤','成交笔数','换手率','期末收盘信号'],
    ['Stock / evidence','Status','Return','Buy & hold','Excess','Max DD','Fills','Turnover','Closing signal'])
  return `<section class="card mission-evidence">
    <div class="sk-row"><h2>${icon('Layers3',18)} ${title}</h2><small>${tr('对照区间','Reference period')}　${E(first)} — ${E(asOf)}</small></div>
    <p class="mission-summary">${E(missionSummary(report))}</p>
    <div class="mission-filters" role="group" aria-label="${tr('按回测状态筛选','Filter by backtest status')}">
    ${filters.map(([key,label,n])=>`<button type="button" data-mission-filter="${key}" aria-pressed="${key==='all'}" ${n?'':'disabled'}>${label} <b>${E(n)}</b></button>`).join('')}
    </div>
    <div class="tablewrap"><table id="mission-results" aria-label="${title}">
    <thead><tr>${headers.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((row,i)=>evidenceRow(row,i,headers,labels)).join('')}</tbody></table></div>
    <p class="sk-note">${tr('每只股票用相同初始资金独立回测，结果不可相加为组合收益。超额收益按策略收益减去买入持有计算，仅列出有成交的可比标的。','Each stock starts with the same capital in a separate backtest. Returns cannot be added to estimate portfolio performance. Excess is the return above buy and hold, shown only for comparable stocks with fills.')}</p>
    <p class="sk-note">${tr('收盘信号仅表示条件满足，成交须另行核对。自选股由当前列表选取，可能存在选择偏差，仅供样本内复核。点击股票查看数据依据。','Closing signals show rule matches. Verify actual fills separately. The current watchlist can introduce selection bias. These checks are in-sample. Select a stock for its data source and digest.')}</p>
  </section>`
}

export function bindEvidence(panel){
  const section=panel.querySelector('.mission-evidence')
  if(!section)return
  section.addEventListener('click',event=>{
    const filter=event.target.closest('[data-mission-filter]')
    if(filter){
      const key=filter.dataset.missionFilter
      for(const el of section.querySelectorAll('[data-mission-filter]'))el.setAttribute('aria-pressed',String(el===filter))
      for(const row of section.querySelectorAll('tr[data-group]')){
        row.hidden=key!=='all'&&row.dataset.group!==key
        if(row.hidden){
          row.querySelector('[data-mission-row]').setAttribute('aria-expanded','false')
          row.nextElementSibling.hidden=true
        }
      }
    }
    const button=event.target.closest('[data-mission-row]')
    if(button){
      const detail=button.closest('tr').nextElementSibling
      detail.hidden=!detail.hidden
      button.setAttribute('aria-expanded',String(!detail.hidden))
    }
  })
}
