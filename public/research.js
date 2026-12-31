import {E,icon,btn,ib,link,num,pct,tone,ranges,logs,fmtTime,loading,empty} from './ui.js'
import {tr,translate,securityName,onLanguageChange} from './i18n.js'
import {chartColors} from './charts.js'
export {securityName}
export const modeNames={},agentNames={}
export let caveat
function updateLabels(){
 Object.assign(modeNames,{archive:tr('历史存档','Archive'),demo:tr('示例模式','Demo'),real:tr('在线行情','Online')})
 Object.assign(agentNames,{local:tr('本地分析','Local'),model:tr('模型 Agent','AI Agent')})
 caveat=tr('历史存档的供应商、复权和量额单位未核实，缺少涨跌停价，仅供探索。','Archive provider, adjustments and volume units are unverified. Daily price limits are unavailable. For exploratory research only.')
}
updateLabels()
onLanguageChange(updateLabels)
const value=text=>E(translate(text))
export const label=code=>securityName(code)+' '+code
export const datesFor=(s)=>s.mode==='archive'?{start:s.data.archive.start||'2024-01-02',end:s.data.archive.end||'2025-12-31'}:{start:'2024-01-01',end:'2025-12-31'}
export function priceInfo(bars){
 let first,latest,peak=0,worst=0,valid=0
 const prices=[],dips=[]
 for(const b of bars){
   const ok=b.close>0&&!b.suspended&&b.volume>0&&(!b.status||b.status==='ok')
   if(ok){valid++;first??=b;latest=b;peak=Math.max(peak,b.close);worst=Math.min(worst,(b.close/peak-1)*100)}
   prices.push({date:b.date,value:ok?b.close:null})
   dips.push({date:b.date,value:ok?(b.close/peak-1)*100:null})
 }
 return {first,latest,valid,worst,prices,dips,change:latest?(latest.close/first.close-1)*100:null}
}
export function chartSpec(data,tab='price'){
 if(tab==='k')return {type:'candles',bars:data.bars,overlays:[]}
 const dd=tab==='dd'
 const info=priceInfo(data.bars)
 return {type:dd?'drawdown':'nav',compact:true,format:dd?'percent':'price',lines:[{label:dd?tr('价格回撤','Price drawdown'):tr('收盘价','Close'),color:dd?chartColors.priceDrawdown:chartColors.primary,fill:true,points:dd?info.dips:info.prices}]}
}
function plotChoices(chosen){
 return `<div class="switches">${[['price',tr('收盘价','Close')],['dd',tr('价格回撤','Price drawdown')],['k',tr('K 线','Candles')]].map(([key,n])=>`<button data-act="plot" data-key="${key}" class="${chosen===key?'active':''}">${n}</button>`).join('')}</div>`
}
export function quickPreview(s,d){
 const {latest,valid,worst,change}=priceInfo(d.bars)
 const title=s.mode==='archive'?tr('存档行情','Archive'):tr('模拟行情','Demo quotes')
 return `<div class="bar"><div class="flex titlepair"><h2>${title}</h2><i class="divider"></i><button class="choose-small" data-act="stock">${E(label(d.symbol))} ${icon('ChevronDown',14)}</button></div>${s.mode==='archive'?ib('market','ArrowUpRight',tr('查看历史行情','Browse historical prices'),'data-id="'+d.symbol+'"'):''}</div>
 <div class="kpis compact">${[[tr('期末收盘价','Last close'),num(latest?.close)],[tr('区间涨跌','Change'),pct(change,true),tone(change)],[tr('价格最大回撤','Max. drawdown'),pct(worst),'price-drawdown-value'],[tr('有效日线','Valid bars'),num(valid,0)+tr(' 天',' days')]].map(([k,v,cls])=>`<div><div class="klabel">${k}</div><strong class="${cls||''}">${v}</strong></div>`).join('')}</div>
 <div class="plottools">${plotChoices('price')}${ranges()}</div><div class="homeplot plot" id="performance"></div>
 <div class="source-foot"><span>${E(d.bars[0]?.date)} ${tr("至","to")} ${E(d.bars.at(-1)?.date)}</span><span>${value(d.adjustment)}</span></div>`
}
export function recentReports(s,all=false){
 const entries=s.data.analyses
 if(!entries.length)return ''
 return `<section class="card recent-card analyses"><div class="bar"><div class="flex"><h2>${all?tr('研究报告','Research reports'):tr('最近分析','Recent analyses')}</h2><span class="count">${entries.length}</span></div>${!all&&entries.length>3?link('history',tr('全部记录','View all')):''}</div>
 ${entries.slice(0,all?entries.length:3).map(x=>`<button class="analysis-row" data-act="report" data-id="${x.id}"><i class="sq t0">${icon('ChartSpline',18)}</i><span>${E(x.prompt)}</span><small>${E(label(x.symbol))}</small><small>${E(agentNames[x.planner])}</small><time>${fmtTime(x.createdAt,true)}</time>${icon('ChevronRight',16)}</button>`).join('')}</section>`
}
export function noRuns(s){
 if(s.data.analyses.length)return ''
 if(s.mode!=='archive'||!s.data.archive.available)return `<section class="card pad"><div class="flex"><h2>${tr('研究记录','Research history')}</h2><div class="spacer"></div>${link('history',tr('全部记录','View all'))}</div><p>${tr('提出一个研究问题，分析结果和回测记录会分别保存在本机。','Start with a research question. Analyses and backtests are saved separately on this device.')}</p></section>`
 const a=s.data.archive
 return `<section class="card pad coverage"><div class="bar"><h2>${icon('Database',18)}${tr('本地历史数据','Local archive')}</h2>${link('market',tr('浏览行情','Browse data'))}</div><div class="coverage-grid">${[[tr('股票','Stocks'),num(a.stockCount,0)+tr(' 只','')],[tr('指数','Indices'),num(a.indexCount,0)+tr(' 个','')],[tr('存档日线','Daily bars'),num(a.rowCount,0)+tr(' 条','')],[tr('通过基础检查','Passed basic checks'),pct(100*a.validCount/a.rowCount)]].map(([k,v])=>`<div><small>${k}</small><b>${v}</b></div>`).join('')}</div></section>`
}
export function market(s){
 const a=s.data.archive
 if(s.mode!=='archive')return `<div class="heading"><h1>${tr('行情中心','Market Data')}</h1></div><div class="card">${empty(tr('浏览本地历史存档','Browse the local archive'),tr('当前为'+modeNames[s.mode]+'。请先切换行情来源，已有记录按来源分别保存。','You are using '+modeNames[s.mode]+'. Switch to Archive to browse historical prices. Each source has its own records.'),btn('settings',tr('切换来源','Switch source'),'Database','primary'),'Database')}</div>`
 if(!a.available)return `<div class="card">${empty(tr('历史存档不可用','Archive unavailable'),(a.reason?translate(a.reason):tr('请检查数据库文件或重新导入。','Check the archive file or import it again.')),btn('settings',tr('查看设置','Open settings'),'Settings'),'Database')}</div>`
 return `<div class="heading"><div><h1>${tr('行情中心','Market Data')}</h1><p class="market-note">${E(a.start)} ${tr("至","to")} ${E(a.end)} · ${a.calendarDays} ${tr("个交易日","sessions")} · ${num(a.rowCount,0)} ${tr("条日线","daily bars")}</p></div>${btn('quality',tr('质量报告','Data quality'),'ShieldCheck')}</div>
 <div class="market-grid"><section class="card universe"><div class="search">${icon('Search',16)}<input id="lookup" maxlength="60" autocomplete="off" placeholder="${tr('代码、常用名称或拼音','Ticker, Chinese name or pinyin')}" aria-label="${tr('搜索历史标的','Search archived securities')}" value="${E(s.lookup)}"></div><div id="universe">${loading()}</div></section>
 <div class="stack market-main" id="market-detail">${loading()}</div></div>`
}
export function universe(s,data){
 return `<div class="universe-head">${num(data.total,0)} ${tr("个匹配标的",data.total===1?"match":"matches")}<span>${tr("有效日线","Valid bars")}</span></div><div class="ticker-list">${data.items.map(x=>`<button class="ticker ${x.code===s.inspect?'selected':''}" data-act="inspect" data-id="${x.code}"><span><b>${E(x.name?securityName(x.code):x.code)}</b> <small>${x.name?E(x.code.slice(0,6))+' · ':''}${E(x.exchange)}</small></span><small class="${x.valid<x.total?'warntext':''}">${x.valid} / ${x.total}</small></button>`).join('')||'<p class="pad dim">'+tr('没有匹配的存档。可用六位代码检索全部股票。','No matching records. Try a six-digit ticker.')+'</p>'}</div><div class="pages">${ib('prev','ChevronLeft',tr('上一页','Previous page'),s.offset?'':'disabled')}<small>${data.total?Math.floor(s.offset/12)+1:0} / ${Math.ceil(data.total/12)}</small>${ib('next','ChevronRight',tr('下一页','Next page'),s.offset+12>=data.total?'disabled':'')}</div>`
}
export function marketDetail(s,d){
 const q=d.quality,v=d.security,a=s.data.archive
 const {latest,worst,change}=priceInfo(d.bars)
 return `<section class="card chartcard"><div class="bar"><h2>${E(securityName(v.code))}<small>${E(v.code.slice(0,6))} · ${v.exchange} · ${tr("日线","Daily")}</small></h2>${v.kind==='index'?'<span class="ver">'+tr('指数仅供分析','Analysis only')+'</span>'+btn('investigate',tr('分析指数','Analyze index'),'Sparkles','primary'):btn('investigate',tr('交给 Agent 分析','Run analysis'),'Sparkles','primary')}</div>
 <div class="market-range">${v.kind==='index'?'':btn('watch',s.data.watchlist?.includes(v.code)?tr('查看自选','Watchlist'):tr('加入自选','Watch'),'Plus','textbtn','data-id="'+E(v.code)+'"')}<input type="date" aria-label="${tr('存档开始日','Archive start date')}" id="mstart" value="${d.start}" min="${a.start}" max="${a.end}"><small>${tr("至","to")}</small><input type="date" aria-label="${tr('存档结束日','Archive end date')}" id="mend" value="${d.end}" min="${a.start}" max="${a.end}">${btn('interval',tr('应用区间','Apply dates'),'','textbtn')}</div>
 <div class="quote"><b>${latest.date}</b><span>${tr("收盘","Close")} ${num(latest.close)}</span><span>${tr("区间涨跌","Change")} <b class="${tone(change)}">${pct(change,true)}</b></span><span>${tr("价格最大回撤","Max. price drawdown")} <b class="price-drawdown-value">${pct(worst)}</b></span></div>
 <div class="plottools">${plotChoices('k')}${ranges(126)}</div>
 <div class="plot" id="marketplot"></div>
 <div class="chartfoot"><span>${tr('量额为存档原始值，单位未核实','Raw volume and turnover units are unverified')}</span><span>${tr('滚轮缩放 · 拖动平移 · 双击复位','Scroll to zoom · Drag to pan · Double-click to reset')}</span></div></section>
 <section class="card pad quality"><div class="flex"><h2>${tr('行情自检','Price checks')}</h2><span class="badge">${q.valid} / ${q.total} ${tr("日有效","valid days")}</span></div><p>${tr(`价格异常 ${q.invalid} 行，无量 ${q.zero} 行。异常行不参与指标计算或成交，缺失原因未确认。`,`Invalid prices ${q.invalid} · Zero-volume rows ${q.zero}. These rows are excluded from indicators and trades. The cause of the gaps is unknown.`)}</p><small>${caveat}</small></section>`
}
export function qualityDialog(a){
 return `<p>${value(a.source)}　·　${tr(`${a.stockCount} 只股票，${a.indexCount} 个指数`,`${num(a.stockCount,0)} stocks and ${a.indexCount} ${a.indexCount===1?'index':'indices'}`)}</p><div class="facts audit">${[[tr('日线总数','Daily bars'),a.rowCount],[tr('通过基础检查','Passed basic checks'),a.validCount],[tr('价格异常','Invalid prices'),a.invalidCount],[tr('其余无量','Zero volume only'),a.zeroCount]].map(([k,v])=>`<div><span>${k}</span><b>${num(v,0)}</b></div>`).join('')}</div><p>${tr('先检查价格是否为正、最高价和最低价是否合理，再检查成交量。两类异常互斥。未返回有效价格的日期不生成交易。通过基础检查不代表来源、复权和量额单位已认证。','Prices must be positive and within the daily range. Volume is checked next, so invalid rows count only once. No trades occur without valid prices. These checks cannot verify the provider, adjustments or units.')}</p><p>${tr('六位代码 000905 对应深市股票。中证 500 使用 000905.SH，仅作为指数序列。','000905 identifies the Shenzhen stock. The CSI 500 index uses 000905.SH and is available for analysis only.')}</p><small>${tr('原始数据集 SHA-256','Source dataset SHA-256')}</small><code>${E(a.datasetHash)}</code>`
}
export function evidence(r,full=false){
 const {report:p}=r,q=p.stats.quality
 return `<div class="analysis-panel"><div class="bar"><div class="flex"><h2>${E(label(r.symbol))}</h2><span class="ver">${E(agentNames[r.planner])}</span></div>${!full?link('report',tr('完整报告','Full report'),'data-id="'+r.id+'"'):btn('json',tr('导出快照','Export snapshot'),'Download')}</div>
 <div class="research-caption">${E(p.start)} ${tr("至","to")} ${E(p.end)} · ${q.valid} / ${q.total} ${tr("日有效","valid days")} · ${value(p.adjustment)}</div>
 <section class="analysis-chart"><div class="plottools">${plotChoices('price')}${full?ranges():''}</div><div class="plot" id="${full?'report':'research'}-plot"></div></section>
 <div class="findings">${p.findings.map(x=>`<div class="finding"><div class="finding-title">${icon(({quality:'ShieldCheck',trend:'TrendingUp',volatility:'Activity',drawdown:'TrendingDown',annual:'CalendarDays',affordability:'Scale'})[x.tool]||'ChartSpline',17)}<b>${value(x.title)}</b></div><p>${value(x.text)}</p><small>${value(x.evidence)}</small></div>`).join('')}</div></div>`
}
export function reportView(r){
 return `<div class="heading"><h1>${tr("研究报告","Research report")}</h1>${btn('continue',tr('继续追问','Ask a follow-up'),'MessagesSquare','primary')}</div><div class="stack"><section class="card pad question"><small>${fmtTime(r.createdAt)}　·　${value(r.source)}</small><h2>${E(r.prompt)}</h2></section>
 <section class="card">${evidence(r,true)}</section>
 <section class="card pad"><h2>${tr('研究依据与限制','Sources and limitations')}</h2>${r.report.notes.map(n=>`<p>${value(n)}</p>`).join('')}<p>${tr('日线 SHA-256','Daily bars SHA-256')}</p><code>${E(r.hash)}</code></section>
 <section class="card pad"><h2>${tr('工具调用记录','Tool activity')}</h2>${logs(r.logs)}</section></div>`
}
