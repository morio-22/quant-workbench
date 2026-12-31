import {E,icon,btn,num,pct,stock,tone,flag,mini,fmtTime,names} from './ui.js'
import {tr,translate} from './i18n.js'
import {modeNames} from './research.js'

const ticker=/^(?:[03468]\d{5}|92\d{4})$/
export function parseSymbols(text){
 const symbols=text.normalize('NFKC').trim().split(/[\s,;、]+/).filter(Boolean)
 const bad=symbols.find(x=>!ticker.test(x))
 if(!symbols.length||bad)throw Error(tr('请输入六位股票代码，多个代码用逗号或空格分隔。','Enter six-digit stock codes separated by commas or spaces.'))
 return [...new Set(symbols)]
}
export function filterRows(rows,key){
 if(key==='all')return rows
 return rows.filter(row=>key==='unavailable'?row.status!=='ok':row.status==='ok'&&row[key])
}
export function scanIntent(text){
 return /^(?:(?:用(?:这个|当前|已保存的)策略)?(?:扫描|检查)(?:一下)?(?:我的)?自选股(?:信号)?|(?:scan|check) (?:my |the )?watchlist(?: signals)?)[.。！!？?]?$/i.test(text.trim())
}
const labels=()=>({
 warmup:tr('样本不足','Warming up'),stale:tr('日线滞后','Stale'),
 unavailable:tr('无有效行情','Unavailable'),error:tr('取数失败','Fetch failed'),
 all:tr('全部','All'),buy:tr('买入条件','Entry'),sell:tr('退出条件','Exit'),
 miss:tr('未触发','No match'),both:tr('同时满足','Both rules')
})
const signal=r=>r.status&&r.status!=='ok'?r.status:r.buy&&r.sell?'both':r.buy?'buy':r.sell?'sell':'miss'
const chip=r=>`<span class="scan-signal sig-${signal(r)}">${labels()[signal(r)]}</span>`
const caption=code=>names[code]?stock(code):tr('A 股','A-share')
const versionText=v=>[v.strategy.name,'v'+v.version,v.symbol,fmtTime(v.createdAt,true)].join(' · ')
function reasonOf(r){
 const label={
  warmup:tr('有效日线不足，指标仍在预热','Not enough valid bars to initialize the indicators'),
  stale:tr('最新日线早于扫描基准日','The last bar is older than the scan date.'),
  unavailable:tr('基准日停牌、无成交量或行情无效','The scan date has a suspension, zero volume or invalid prices.')
 }[r.status]
 return label||translate(r.reason||'')
}
const dateField=(id,label,date,disabled)=>`<label>${label}<input id="scan-${id}" type="date" value="${E(date)}" ${disabled}></label>`
function rules(version){
 const {buy,sell,params}=version.strategy
 const rule=(side,text)=>`<div><span class="sig-${side}">${labels()[side]}</span><code>${E(text)}</code></div>`
 const used=Object.entries(params).filter(([key])=>['lookback','threshold','ma','fast','slow'].includes(key)&&new RegExp('\\b'+key+'\\b(?!\\s*\\()','i').test(buy+' '+sell))
 return `<details class="scan-rules"><summary>${tr('查看买卖规则和参数','Review rules and parameters')}</summary>
 ${rule('buy',buy)}${rule('sell',sell)}<p>${used.map(([key,value])=>E(key)+' = '+E(value)).join(' · ')}</p></details>`
}
function evidence(row,result){
 const {strategy}=result
 const pair=(before,now)=>row.previous?num(before)+' → '+num(now):num(now)
 const avg=Object.entries(row.averages||{}).map(([n,v])=>['MA'+n,pair(row.previous?.averages[n],v)])
 const data=[
  [tr('有效日线日期','Observation dates'),row.previous?row.previous.date+' → '+row.date:row.date||'—'],
  [tr('收盘价','Close'),pair(row.previous?.close,row.close)],
  [tr('有效日线 / 所需','Valid / required'),(row.validCount??0)+' / '+(row.requiredBars??'—')],
  ...avg,[tr('距近 '+strategy.params.lookback+' 日高点回落','Below '+strategy.params.lookback+'-day high'),pct(row.priceDrawdown)]
 ]
 return `<tr><td colspan="6" class="scan-expanded"><div class="scan-evidence">
  ${row.status!=='ok'?`<p class="scan-caution">${E(reasonOf(row))}</p>`:''}
  <div class="scan-readings">${data.map(([key,value])=>`<div><small>${E(key)}</small><b>${E(value)}</b></div>`).join('')}</div>
  <div class="scan-events"><small>${tr('近 5 根有效日线的信号','Signals in the last 5 valid bars')}</small>
   ${row.recent?.length?row.recent.map(r=>`<span>${E(r.date)} ${chip(r)}</span>`).join(''):tr('无记录','No records')}</div>
  <p>${E([translate(row.source),translate(row.adjustment)].filter(Boolean).join(' · '))}</p>
  ${row.hash?`<code>SHA-256 · ${E(row.hash)}</code>`:''}
 </div></td></tr>`
}
function resultRow(row,scan){
 const {symbol,close,changePct,spark}=row
 const expanded=scan.open===symbol
 const curve=spark?.length>1&&spark[0]>0?mini(spark.map(n=>n/spark[0])):'—'
 return `<tr data-symbol="${E(symbol)}" class="${expanded?'is-open':''}">
  <td><button data-scan-detail="${symbol}" aria-expanded="${expanded}">${icon(expanded?'ChevronDown':'ChevronRight',15)}<span>${E(caption(symbol))}<small>${symbol}</small></span></button></td>
  <td>${chip(row)}${row.status!=='ok'?`<small title="${E(reasonOf(row))}">${E(row.date||'—')}</small>`:''}</td>
  <td class="scan-last">${num(close)}</td><td class="scan-change ${tone(changePct)}">${pct(changePct,true)}</td>
  <td class="scan-trend">${curve}</td>
  <td><button class="link" data-scan-lab="${symbol}" title="${tr('复制规则到实验室，不自动回测','Copy the rules to the lab without running a backtest')}">${tr('去复核','Review')}${icon('ArrowUpRight',15)}</button></td>
 </tr>${expanded?evidence(row,scan.result):''}`
}
function renderResults(scan){
 const r=scan.result
 const filters={all:tr('全部','All'),buy:tr('买入条件','Entry'),sell:tr('退出条件','Exit'),unavailable:tr('无法判断','Unavailable')}
 const visible=filterRows(r.rows,scan.filter)
 const both=r.rows.filter(row=>row.status==='ok'&&row.buy&&row.sell).length
 const ok=r.rows.filter(row=>row.status==='ok').length
 return `<section class="card" id="scan-results">
  <div class="scan-report-title"><div><h2>${tr('扫描结果','Scan results')} <span class="scan-date">${E(r.asOf||'—')}</span></h2>
   <p>${E(r.strategy.name)} · v${E(r.version)} · ${E(modeNames[r.mode])} · ${tr('可判断 ','Usable ')}${ok} / ${r.rows.length}</p></div>
   <button class="btn" id="scan-export">${icon('Download',16)}${tr('导出快照','Export JSON')}</button>
  </div>
  <div class="scan-filters">${Object.entries(filters).map(([key,name])=>`<button data-scan-filter="${key}" aria-pressed="${scan.filter===key}">${name}<b>${filterRows(r.rows,key).length}</b></button>`).join('')}</div>
  ${r.asOf&&r.asOf<r.end?`<p class="scan-caution">${tr('截止日期为 '+r.end+'，返回的最新日线为 '+r.asOf+'。下列信号仅对应 '+r.asOf+'。','Requested through '+r.end+'. The latest returned bar is dated '+r.asOf+'. Signals apply to that date only.')}</p>`:''}
  ${both?`<p class="scan-caution">${tr('有 '+both+' 只股票同时满足两条规则，两个筛选中都会显示。',both+' stock(s) match both rules and appear under both filters.')}</p>`:''}
  ${!ok?`<p class="scan-caution">${tr('没有可判断的股票。展开股票行查看原因。','No usable observations. Expand a row to see why.')}</p>`:''}
  ${visible.length?`<table class="scan-table"><thead><tr>
   <th>${tr('股票 / 详情','Stock / details')}</th><th>${tr('收盘信号','Signal')}</th>
   <th class="scan-last">${tr('最新收盘','Last close')}</th><th class="scan-change" title="${tr('相对前一根有效日线的涨跌幅','Relative to the previous valid close')}">${tr('较前收','Change')}</th>
   <th class="scan-trend">${tr('近 24 日收盘','Last 24 closes')}</th><th>${tr('实验室','Lab')}</th></tr></thead>
   <tbody id="scan-rows">${visible.map(row=>resultRow(row,scan)).join('')}</tbody></table>`:
   `<p class="scan-none">${tr('没有符合当前筛选条件的股票。','No stocks match this filter.')}</p>`}
  <p class="scan-report-foot">${icon('Info',15)}${tr('基准日取区间内各标的最新日线中的最晚日期。点击股票名核对指标与数据摘要。','The scan date is the latest bar date across the list. Select a stock to inspect indicators and its data digest.')}</p>
 </section>`
}
function renderWatchlist(s,state,disabled){
 const list=s.data.watchlist||[]
 const placeholder=tr('输入六位代码，支持批量粘贴','Paste one or more six-digit codes')
 return `<section class="card scan-watch">
 <div class="scan-subhead"><h2>${icon('ListFilter',18)}${tr('我的自选','Watchlist')}<span class="count">${list.length} / 30</span></h2>
  ${s.mode==='archive'?btn('goto',tr('浏览行情','Browse stocks'),'Database','textbtn','data-page="market"'):''}
 </div>
 <div class="scan-addbar"><input id="scan-symbols" aria-label="${placeholder}" placeholder="${placeholder}" autocomplete="off" maxlength="500" value="${E(state.input)}" ${disabled}>
 <button type="button" class="btn" id="scan-add" ${disabled}>${icon('Plus',16)}${tr('添加','Add')}</button></div>
 ${state.listError?`<p role="alert" class="scan-error">${E(translate(state.listError))}</p>`:''}
 <div class="scan-chips">${list.map(code=>`<button type="button" title="${tr('移除','Remove')} ${code}" aria-label="${tr('移除','Remove')} ${code}" data-scan-remove="${code}" ${disabled}><b>${E(caption(code))}</b> ${code} ${icon('X',13)}</button>`).join('')}
 ${!list.length?`<p>${tr('多个代码用逗号或空格分隔。列表仅保存在当前账户和数据源下。','Separate tickers with commas or spaces. Your list is saved for this account and source.')}</p>`:''}</div>
 ${s.mode==='demo'&&!list.length?`<button type="button" class="link" id="scan-example" ${disabled}>${icon('FlaskConical',15)}${tr('填入 6 个示例代码','Fill in 6 demo tickers')}</button>`:''}
 </section>`
}
function panel(s,scan){
 const versions=s.data.versions
 const v=versions.find(v=>v.id===scan.id)
 const count=s.data.watchlist?.length||0
 const disabled=scan.pending?'disabled':''
 const block=disabled||(!v||!count||s.mode==='real'&&!scan.consent?'disabled':'')
 const waiting=scan.pending==='scan'
 const copy=s.mode==='demo'?tr('本机合成日线，仅供演示。','Synthetic daily bars for demonstration only.'):s.mode==='archive'?tr('本机历史库，复权口径未核实。','Local archive with unverified price adjustments.'):tr('在线原始日线，不复权。','Unadjusted online daily bars.')
 return `<div class="scan-heading"><div><h1>${tr('信号扫描','Signal scan')}</h1>
 <p>${tr('用同一版策略检查多只股票，按收盘条件筛选。','Evaluate one strategy version across your watchlist at the close.')}</p></div>
 <button type="button" id="scan-run" class="btn primary" ${block}>${icon(waiting?'LoaderCircle':'ScanLine',18,waiting?'spin':'')}${waiting?tr('正在扫描…','Scanning…'):tr('开始扫描','Run scan')+(count?' · '+count:'')}</button></div>
 <div class="scan-grid"><section class="card scan-config"><div class="scan-subhead"><h2>${icon('SlidersHorizontal',18)}${tr('策略与区间','Strategy and dates')}</h2>
 <span class="scan-source">${modeNames[s.mode]} · ${tr('日线','Daily')}</span></div>
 ${v?`<select id="scan-version" aria-label="${tr('策略版本','Strategy version')}" ${disabled}>${versions.map(x=>`<option value="${E(x.id)}" ${x===v?'selected':''}>${E(versionText(x))}</option>`).join('')}</select>
 <div class="scan-dates">${dateField('start',tr('开始日期','Start date'),scan.start,disabled)}${dateField('end',tr('截止日期','End date'),scan.end,disabled)}</div>
 ${rules(v)}`:`<div class="scan-no-version"><p>${tr('当前数据源还没有已保存的策略。请先在实验室描述买卖条件，保存或回测后再扫描。','No saved strategy for this data source. Define your own entry and exit rules in the lab, then save or backtest them.')}</p>
 ${btn('new',tr('新建研究','New study'),'Plus','primary')}</div>`}
 </section>${renderWatchlist(s,scan,disabled)}</div>
 ${s.mode==='real'?`<label class="scan-consent"><input type="checkbox" id="scan-consent" ${scan.consent?'checked':''} ${disabled}>${tr('本次允许向 Tushare 查询以上股票的日线和涨跌停价，会使用接口额度。','Allow this scan to request daily bars and price limits for these stocks from Tushare. This uses API quota.')}</label>`:''}
 ${scan.error?flag(scan.error,'error'):''}
 ${waiting?`<div class="card loading" role="status">${icon('LoaderCircle',20,'spin')}${tr('正在获取日线并逐只校验信号…','Loading daily bars and evaluating each stock…')}</div>`:
 scan.result?renderResults(scan):`<section class="card scan-empty">${icon('ScanLine',29)}
 <div><h2>${tr('等待扫描','Ready for a scan')}</h2><p>${tr('选择已保存的版本，添加股票后点击「开始扫描」。可分别筛选买入、退出和数据异常。','Select a saved version, add stocks and choose Run scan. Filter entries, exits and unavailable observations separately.')}</p></div></section>`}
 <footer>${icon('Info',15)}<span>${copy} ${tr('只核对收盘时的规则，不考虑持仓。信号不代表成交，回测最早于下一交易日撮合。','Rules are evaluated at the close without positions. A signal is not a fill. Backtests can fill from the next session.')}</span></footer>`
}

// Results are an in-memory snapshot. Only the explicitly saved watchlist is persisted.
export function createScanner(s,{api,go,preset,download,toast}){
 let current
 function invalidate(state){
  Object.assign(state,{consent:false,open:null,filter:'all',result:null,error:''})
 }
 function selectVersion(state,v){
  invalidate(state)
  Object.assign(state,{id:v?.id,start:v?.start,end:v?.end})
 }
 function get(){
  if(!current||current.mode!==s.mode)current={mode:s.mode,input:''}
  if(!current.pending&&!s.data.versions.some(v=>v.id===current.id))selectVersion(current,s.data.versions[0])
  return current
 }
 function redraw(state){
  if(state!==current||state.mode!==s.mode)return
  const root=document.querySelector('#scan-panel')
  if(root){
   const details=root.querySelector('.scan-rules')?.open
   root.innerHTML=panel(s,state)
   if(details&&root.querySelector('.scan-rules'))root.querySelector('.scan-rules').open=true
  }
 }
 async function save(state,symbols){
  if(state.pending)throw Error(tr('请等待当前操作完成','Wait for the current request to finish.'))
  if(symbols.length>30)throw Error(tr('最多添加 30 只股票。','Add up to 30 stocks.'))
  state.pending='save'
  state.listError=''
  redraw(state)
  try{
   const saved=await api('watchlist',{mode:state.mode,symbols})
   if(state!==current||s.mode!==saved.mode)return
   s.data.watchlist=saved.watchlist
   state.input=''
   invalidate(state)
  }finally{
   state.pending=''
   redraw(state)
  }
 }
 async function run(state){
  const {mode,id:versionId,start,end}=state
  const symbols=[...s.data.watchlist]
  if(state.pending||!versionId||!symbols.length||(mode==='real'&&!state.consent))return
  invalidate(state)
  if(!start||!end||start>=end){
   state.error=tr('请选择有效的起止日期，开始日须早于截止日。','Select valid dates with the start before the end.')
   return redraw(state)
  }
  state.pending='scan'
  redraw(state)
  try{
   const result=await api('scan',{mode,versionId,symbols,start,end})
   if(current===state&&s.mode===mode)state.result=result
  }catch(error){state.error=error.message}
  finally{
   state.pending=''
   redraw(state)
  }
 }
 async function click(button){
  const state=get()
  const d=button.dataset
  if(state.pending)return
  if(s.busy&&button.dataset.scanLab)return toast(tr('请等待研究完成后再复核。','Wait for the running study before opening the lab.'))
  if(button.id==='scan-run')return run(state)
  if(button.id==='scan-example'){
   state.input='600519, 601012, 601318, 000001, 002594, 600036'
   state.listError=''
   redraw(state)
   document.querySelector('#scan-symbols').focus()
  }
  if(button.id==='scan-add'||d.scanRemove){
   const list=s.data.watchlist
   try{
    const symbols=d.scanRemove?list.filter(x=>x!==d.scanRemove):[...new Set([...list,...parseSymbols(state.input)])]
    if(symbols.length===list.length)throw Error(tr('所填股票已在自选中。','These stocks are already on your watchlist.'))
    await save(state,symbols)
   }catch(error){state.listError=error.message;redraw(state)}
   return
  }
  const result=state.result
  if(!result)return
  if(d.scanFilter){
   state.filter=d.scanFilter
   state.open=null
  }else if(d.scanDetail){
   state.open=state.open===d.scanDetail?null:d.scanDetail
  }else if(d.scanLab){
   if(s.dirty&&!window.confirm(tr('实验室有未保存的修改。用扫描版本替换当前草稿？','Replace the unsaved draft in the lab with this strategy?')))return
   preset({symbol:d.scanLab,strategy:result.strategy,start:result.start,end:result.end})
   s.dirty=true
   go('lab')
   return
  }else if(button.id==='scan-export'){
   download(JSON.stringify(result,null,2),'application/json','QuantLab-scan-'+(result.asOf||'unavailable')+'.json')
   return
  }else return
  document.querySelector('#scan-results').outerHTML=renderResults(state)
  const attr=d.scanFilter?'data-scan-filter':'data-scan-detail'
  document.querySelector('['+attr+'="'+button.getAttribute(attr)+'"]')?.focus({preventScroll:true})
 }
 function mount(){
  const root=document.querySelector('#scan-panel')
  const state=get()
  redraw(state)
  root.onclick=e=>{
   const button=e.target.closest('button:not([data-act])')
   if(button)click(button).catch(error=>toast(error.message))
  }
  root.oninput=e=>{if(e.target.id==='scan-symbols')state.input=e.target.value}
  root.onkeydown=e=>{
   if(e.target.id==='scan-symbols'&&e.key==='Enter'&&!e.isComposing){
    e.preventDefault()
    root.querySelector('#scan-add').click()
   }
  }
  root.onchange=e=>{
   const {id,value,checked}=e.target
   if(id==='scan-version')selectVersion(state,s.data.versions.find(v=>v.id===value))
   else if(id==='scan-consent')state.consent=checked
   else if(id==='scan-start'||id==='scan-end'){
    state[id.slice(5)]=value
    invalidate(state)
   }else return
   redraw(state)
  }
 }
 return {
  mount,
  reset(){current=null},
  review(run,dirty=false){
   const state=get()
   if(state.pending){
    toast(tr('请等当前扫描或保存完成后再切换版本。','Wait for the current request before switching versions.'))
    return
   }
   if(run){
    const saved=s.data.versions.find(v=>v.studyId===run.studyId&&v.version===run.version)
    if(!saved)return toast(tr('请先保存策略版本。','Save a strategy version first.'))
    selectVersion(state,saved)
    if(dirty)toast(tr('使用已保存的版本，不包含未保存的编辑。','Using the saved version. Unsaved edits are excluded.'))
    else{state.start=run.start;state.end=run.end}
   }
   go('scan')
  },
  async addFromMarket(button){
   const symbol=button.dataset.id
   if(!ticker.test(symbol)||s.data.watchlist.includes(symbol))return go('scan')
   button.disabled=true
   try{
    await save(get(),[...s.data.watchlist,symbol])
    if(button.isConnected){
     button.textContent=tr('查看自选','Watchlist')
     toast(tr('已加入自选，可在信号扫描中查看。','Added to the watchlist in Signal scan.'))
    }
   }finally{button.disabled=false}
  }
 }
}
