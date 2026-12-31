import {english,tr,translate,securityName,onLanguageChange} from './i18n.js'
import {icon} from './icons.js'
import {chartColors} from './charts.js'
export {icon}
export const E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
export const $=s=>document.querySelector(s)
export const names={'600519':'贵州茅台','000001':'平安银行','600036':'招商银行','300750':'宁德时代','002594':'比亚迪','601318':'中国平安','000858':'五粮液','000333':'美的集团','000651':'格力电器','601012':'隆基绿能','688981':'中芯国际','300059':'东方财富','601899':'紫金矿业','002463':'沪电股份','002415':'海康威视','600900':'长江电力'}
export const titleOf=r=>r?.strategy?.name||r?.prompt?.slice(0,22)||tr('未命名研究','Untitled study')
export const stock=code=>securityName(code)
export const pct=(v,sign=false)=>Number.isFinite(v)?(v>0&&sign?'+':'')+v.toFixed(2)+'%':'—'
export const num=(v,p=2)=>Number.isFinite(v)?v.toLocaleString(english()?'en-US':'zh-CN',{minimumFractionDigits:p,maximumFractionDigits:p}):'—'
export const fmtTime=(v,short=false)=>new Date(v).toLocaleString('sv-SE',{hour12:false}).slice(short?5:0,16)
export const ver=v=>v?`<span class="ver">v${E(v)}</span>`:''
export const btn=(act,label,ic='',cls='',attrs='')=>`<button type="button" data-act="${act}" class="btn ${cls}" ${attrs}>${ic?icon(ic,17):''}${label}</button>`
export const ib=(act,ic,label,attrs='')=>`<button type="button" data-act="${act}" title="${label}" aria-label="${label}" class="ib" ${attrs}>${icon(ic)}</button>`
export const link=(act,label,attrs='')=>`<button class="link" data-act="${act}" ${attrs}>${label}${icon('ChevronRight',15)}</button>`
export const empty=(title,description,action='',ic='ChartSpline')=>`<div class="empty"><span class="emptyicon">${icon(ic,30)}</span><h3>${E(title)}</h3><p>${E(description)}</p>${action}</div>`
export const loading=()=>`<div class="loading">${icon('LoaderCircle',22,'spin')}${tr('正在加载…','Loading…')}</div>`
export const flag=(message,cls='')=>`<div class="flag ${cls}">${icon(cls==='error'?'CircleAlert':'Info',16)}<div>${E(translate(message))}</div></div>`
export const tone=n=>n>0?'positive':n<0?'negative':''
export const runName=r=>`${titleOf(r)} v${r.version} · ${stock(r.symbol)} ${r.symbol}`
export function picker(runs,id,key,cls='',withDate=false){
 const label=runs.find(r=>r.id===id)
 return `<label class="picker ${cls}"><span>${label?E(runName(label)):tr('选择回测','Select backtest')}</span>${icon('ChevronDown',15)}<select aria-label="${key==='left'?tr('选择左侧回测','Select left backtest'):key==='right'?tr('选择右侧回测','Select right backtest'):tr('选择回测','Select backtest')}" data-select="${key}">${runs.map(r=>`<option value="${r.id}" ${r.id===id?'selected':''}>${E(runName(r))}${withDate?' · '+r.start+' ~ '+r.end:''} · ${fmtTime(r.createdAt,true)} · ${r.id.slice(4,8)}</option>`).join('')}</select></label>`
}
export function legend(lines){
 return `<div class="legend">${lines.map(l=>`<span title="${E(l.label)}"><i style="border-color:${l.color}" class="${l.dashed?'dashed':''}"></i>${E(l.label)}</span>`).join('')}</div>`
}
export function ranges(active=0){
 return `<div class="ranges">${[[21,tr('1月','1M')],[63,tr('3月','3M')],[126,tr('6月','6M')],[252,tr('1年','1Y')],[0,tr('全部','All')]].map(([n,label])=>`<button class="${n===active?'on':''}" data-act="range" data-n="${n}" title="${n?tr('最后 '+n+' 个交易日','Last '+n+' trading days'):tr('显示完整区间','Show full range')}">${label}</button>`).join('')}</div>`
}
export function mini(points){
 if(!points?.length)return '—'
 const lo=Math.min(...points),hi=Math.max(...points),color=points.at(-1)>1?chartColors.up:points.at(-1)<1?chartColors.down:chartColors.flat
 const d=points.map((v,i)=>`${i?'L':'M'}${(i*93/Math.max(1,points.length-1)).toFixed(1)} ${(25-(v-lo)/(hi-lo||1)*22).toFixed(1)}`).join(' ')
 return `<svg class="spark" viewBox="0 0 94 29" preserveAspectRatio="none" aria-hidden="true"><path d="${d} L93 29 L0 29Z" fill="${color}" opacity=".07"/><path d="${d}" stroke="${color}" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`
}
export function badge(r){
 const failed=r.status==='failed'
 return `<span class="badge${failed?' failed':''}"><i></i>${failed?tr('失败','Failed'):tr('已完成','Complete')}</span>`
}
const stageLabels=()=>english()?{
 volume_unit:'Volume units',quality:'Check data quality',trend:'Analyze trends',drawdown:'Measure drawdown',volatility:'Estimate volatility',annual:'Compare years',affordability:'Check lot cost',interpret:'Summarize findings',plan:'Plan research',validate_strategy:'Validate strategy',get_bars:'Get daily bars',compute_indicators:'Compute indicators',run_backtest:'Run backtest',buy_and_hold:'Calculate benchmark',validate_input:'Validate inputs'
}:{volume_unit:'成交量口径',quality:'检查行情质量',trend:'分析价格走势',drawdown:'核算价格回撤',volatility:'估计历史波动',annual:'分年统计',affordability:'核算一手资金',interpret:'归纳研究结果',plan:'理解研究想法',validate_strategy:'校验策略',get_bars:'获取日线',compute_indicators:'计算指标',run_backtest:'运行回测',buy_and_hold:'计算基准',validate_input:'校验输入'}
export function logs(entries,compact=false){
 const show=entries.filter((v,i)=>v.status!=='running'||!entries.slice(i+1).some(e=>e.stage===v.stage))
 return `<div class="logs ${compact?'brief':''}">${show.map(l=>`<div class="log ${l.status}">${icon(l.status==='running'?'LoaderCircle':l.status==='failed'?'CircleX':'CircleCheck',15,l.status==='running'?'spin':'')}<span>${E(logNames[l.stage]||l.stage)}</span>${compact&&l.status==='done'?'':`<small>${E(translate(l.message))}</small>`}${compact?'':`<time>${new Date(l.time).toLocaleTimeString(english()?'en-GB':'zh-CN',{hour12:false})}</time>`}</div>`).join('')}</div>`
}
const questions=()=>[
 [tr('分析走势、波动与回撤','Trend, volatility and drawdown'),tr('分析这只股票的走势、波动和最大回撤，检查资金是否够买一手。','Analyze the price trend, volatility and maximum drawdown. Can I afford one lot?'),'ChartSpline'],
 [tr('按年度比较收益和波动','Compare yearly performance'),tr('按年度比较收益和波动率','Compare annual returns and volatility.'),'Activity'],
 [tr('检查行情数据质量','Check data quality'),tr('检查数据质量，这段行情适合回测吗？','Check data quality. Is this suitable for backtesting?'),'Database']
]
export const samples=()=>`<div class="ideas">${ideas.map(([title,,ic],i)=>`<button data-act="idea" data-i="${i}">${icon(ic,16)}<span>${title}</span>${icon('ArrowUpRight',15)}</button>`).join('')}</div>`
export const composer=(home=false)=>`<div class="composer"><textarea id="prompt" maxlength="2000" aria-label="${tr('描述研究问题','Research question')}" placeholder="${home?tr('想研究什么？可以问走势、回撤、年度表现，或写下自己的买卖条件…','Ask about trends, drawdowns or annual returns, or describe your own entry and exit rules…'):tr('输入研究问题、追问或自己的交易规则…','Ask a question, follow up or describe your trading rules…')}"></textarea><div>${home?`<button data-act="stock" class="stockbtn">${icon('ChartCandlestick',14)}<span id="quick-stock">${E(stock('600519'))}</span>${icon('ChevronDown',13)}</button>`:`<small>${tr('Enter 发送 · Shift + Enter 换行','Enter to send · Shift + Enter for a new line')}</small>`}<button type="button" data-act="send" aria-label="${tr('发送并运行','Send and run')}" title="${tr('发送并运行','Send and run')}" class="send">${icon('ArrowUp',19)}</button></div></div>`
const metricLabels=()=>[['returnPct',tr('累计收益','Total return'),tr('区间末净值相对初始资金的涨跌幅','Percentage change in equity from starting capital to the end of the period')],['maxDrawdown',tr('最大回撤','Max drawdown'),tr('策略净值相对历史峰值的最大跌幅，含初始净值','Largest drop in equity from a previous peak, including initial equity')],['tradeCount',tr('交易次数','Trades'),tr('按实际成交笔数，买卖各计一次','Each executed buy and sell counts as one trade')],['turnover',tr('换手率','Turnover'),tr('双边成交金额合计除以日末平均权益','Total buy and sell value divided by average end-of-day equity')]]
export let metrics=metricLabels(), ideas=questions(), logNames=stageLabels()
onLanguageChange(()=>{
 metrics=metricLabels()
 ideas=questions()
 logNames=stageLabels()
})
export function kpis(r,compact=false){
 const m=r.metrics||r.result.metrics,b=r.benchmarkMetrics||r.result.benchmarkMetrics
 return `<div class="kpis ${compact?'compact':''}">${metrics.map(([k,label,hint],i)=>`<div><div class="klabel" title="${hint}">${label}${compact?'':icon('Info',13)}</div><strong class="${i===0?tone(m[k]):i===1?'drawdown-value':''}">${i===2?m[k]:pct(m[k],!i)}</strong>${compact?'':`<small>${tr('买入持有','Buy and hold')} &nbsp;<span class="${i===0?tone(b[k]):''}">${i===2?b[k]:pct(b[k],!i)}</span></small>`}</div>`).join('')}</div>`
}
