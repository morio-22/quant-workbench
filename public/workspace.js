import {chartColors} from './charts.js'
import {skillMessage} from './skills.js'
import {tr,english,translate,onLanguageChange} from './i18n.js'
import {modeNames,agentNames,caveat,recentReports,noRuns,evidence} from './research.js'
import {E,icon,loading,btn,ib,link,stock,titleOf,badge,mini,ver,fmtTime,tone,pct,runName,kpis,logs,empty,flag,picker,ranges,legend,samples,composer} from './ui.js'

const navigation=()=>({home:[tr('总览','Overview'),'LayoutDashboard'],lab:[tr('研究实验室','Research Lab'),'FlaskConical'],skills:[tr('Agent 技能','Agent Skills'),'Blocks'],market:[tr('行情中心','Market Data'),'Database'],scan:[tr('信号扫描','Signal scan'),'ScanLine'],detail:[tr('回测详情','Backtest Details'),'ChartCandlestick'],compare:[tr('策略对比','Strategy Comparison'),'GitCompareArrows']})
export let pages=navigation()
onLanguageChange(()=>{pages=navigation()})
export const newBtn=()=>btn('new',tr('新建研究','New study'),'Plus','primary')
export const studies=xs=>[...new Map(xs.filter(r=>r.studyId).map(r=>[r.studyId,r])).keys()].map(id=>xs.find(x=>x.studyId===id))
const profileIcons=['ChartSpline','Waypoints','ChartCandlestick','Activity']
export function shell(s,body){
 const recent=[...studies(s.data.versions),...s.data.analyses].sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt)).slice(0,5)
 return `<div class="frame ${s.fold?'fold':''} ${s.mobile?'menu':''}">
 <button class="mask" aria-label="${tr('关闭导航','Close navigation')}" data-act="toggle"></button>
 <aside>
 <button class="brand" data-act="goto" data-page="home"><img src="/mark.svg" alt="" width="33"><span>QuantLab</span></button>
 <button type="button" class="find-trigger" data-act="find" aria-keyshortcuts="Control+k Meta+k" aria-label="${tr('快速查找','Quick find')}" title="${tr('快速查找','Quick find')} · Ctrl K">${icon('Search',16)}<span>${tr('快速查找','Quick find')}</span><kbd>Ctrl K</kbd></button>
 <nav><small>${tr('工作空间','Workspace')}</small>${Object.entries(pages).map(([id,[name,ico]])=>`<button data-act="goto" data-page="${id}" class="${id===s.page?'active':''}" title="${name}">${icon(ico,19)}<span>${name}</span></button>`).join('')}</nav>
 <div class="recent"><small>${tr('最近研究','Recent studies')}</small>${recent.length?recent.map((v,i)=>`<button class="shortcut" data-act="${v.kind==='analysis'||v.planner&&!v.strategy?'report':'open-ver'}" data-id="${v.id}" title="${E(titleOf(v))}"><span class="tiny t${i%4}">${icon(profileIcons[i%4],15)}</span><span>${E(titleOf(v))}</span></button>`).join(''):`<p class="dim">${tr('暂无研究','No studies yet')}</p>`}</div>
 <div class="aside-foot">
 ${s.data.archive.available?'':`<button class="shortcut" id="open-archive" data-act="open-archive" title="${tr('添加历史行情库','Add archive')}">${icon('Database',18)}<span>${tr('添加历史行情库','Add archive')}</span></button>`}
 <button class="shortcut" data-act="settings" title="${tr('接口设置','API settings')}">${icon('Settings',18)}<span>${tr('接口设置','API settings')}</span></button>
 <div class="account-divider"></div>
 <button type="button" class="account" id="account-toggle" data-act="account" aria-expanded="false" aria-controls="account-menu"
   aria-label="${tr('账户菜单','Account options')} · ${E(s.user.email)}" title="${tr('账户菜单','Account options')}">
   <span class="avatar" aria-hidden="true">${E(s.user.email[0].toUpperCase())}</span>
   <span class="account-copy"><b>${E(s.user.email)}</b><small>${tr('本机账户','Local account')}</small></span>
   ${icon('ChevronsUpDown',16)}
 </button></div>
 </aside>
 <div id="account-menu" role="group" aria-label="${tr('账户菜单','Account options')}" hidden>
   <div class="account-identity"><small>${tr('当前登录账户','Signed in as')}</small><b>${E(s.user.email)}</b></div>
   <button type="button" data-act="settings">${icon('Settings',17)}${tr('接口设置','API settings')}</button>
   <button type="button" id="logout" data-act="logout">${icon('LogOut',17)}${tr('退出登录','Sign out')}</button>
 </div>
 <div class="surface"><header><div class="flex">${ib('toggle','PanelLeft',tr('展开或收起导航','Toggle navigation'))}<i class="divider"></i><button class="crumb" data-act="goto" data-page="home">${tr('工作台','Workspace')}</button>${icon('ChevronRight',14)}<b>${s.history?tr('研究历史','Research history'):s.reportPage?tr('研究报告','Research report'):pages[s.page][0]}</b></div>
 <div class="flex header-end"><button type="button" class="language-switch" data-act="language" aria-label="${tr('切换至英语','Switch to Chinese')}" lang="${tr('en','zh-CN')}">${tr('English','中文')}</button><button class="planner-chip" data-act="settings" title="${tr('分析方式','Analysis mode')}">${icon('Sparkles',14)}${agentNames[s.planner]}</button><button class="mode ${s.mode}" data-act="settings">${icon(s.mode==='demo'?'FlaskConical':'Database',14)}${modeNames[s.mode]}${icon('ChevronDown',13)}</button><i class="divider"></i><button class="help" data-act="help">${icon('BookOpen',17)}${tr('使用指南','Guide')}</button></div></header>
 <main>${body}</main></div></div>`
}
export function table(rows,all=false){
 return `<div class="tablewrap"><table class="history"><thead><tr><th>${tr('策略名称','Strategy')}</th><th>${tr('研究标的','Symbol')}</th><th>${tr('运行状态','Status')}</th><th>${tr('累计收益','Total return')}</th><th>${tr('最大回撤','Max drawdown')}</th><th>${tr('净值走势','Equity curve')}</th><th>${tr('运行时间','Run time')}</th><th></th></tr></thead><tbody>${rows.map((r,i)=>`<tr tabindex="0" data-act="detail" data-id="${r.id}"><td><div class="rowtitle"><i class="sq t${i%4}">${icon(profileIcons[i%4],18)}</i><b>${E(titleOf(r))}</b>${ver(r.version)}</div></td><td>${E(stock(r.symbol))} <span class="code">${E(r.symbol)}</span></td><td>${badge(r)}</td><td class="number ${tone(r.metrics?.returnPct)}">${pct(r.metrics?.returnPct,true)}</td><td class="number">${pct(r.metrics?.maxDrawdown)}</td><td>${mini(r.spark)}</td><td class="date" title="${fmtTime(r.createdAt)}">${r.seed?tr('内置示例','Built-in example'):fmtTime(r.createdAt,!all)}</td><td>${icon('ChevronRight',16)}</td></tr>`).join('')}</tbody></table>${!rows.length?empty(tr('没有匹配记录','No matching runs'),tr('请尝试其他关键词或切换筛选条件。','Try a different search or change the filters.')):''}</div>`
}
export function home(s){
 const all=s.data.runs, list=all.filter(r=>r.status==='done')
 const grouped=new Set()
 const recent=all.filter(r=>{const id=r.studyId||r.id;if(grouped.has(id))return false;grouped.add(id);return true}).slice(0,5)
 const r=list.find(v=>v.id===s.feature)||list[0]
 const curves=[{color:chartColors.primary,label:tr('策略收益','Strategy return')},{color:chartColors.benchmark,label:tr('买入持有','Buy and hold'),dashed:true}]
 if(s.history)return `<div class="heading"><h1>${tr('研究历史','Research history')}</h1>${newBtn()}</div>${recentReports(s,true)}<section class="card"><div class="bar"><div class="flex"><h2>${tr('回测记录','Backtests')}</h2><span class="count">${all.length}</span></div><div class="flex"><div class="search">${icon('Search',16)}<input id="filter" placeholder="${tr('搜索策略、标的或代码','Strategy, name or code')}" aria-label="${tr('搜索记录','Search history')}"></div><select id="status" aria-label="${tr('运行状态','Run status')}"><option value="">${tr('全部状态','All statuses')}</option><option value="done">${tr('已完成','Complete')}</option><option value="failed">${tr('失败','Failed')}</option></select></div></div><div id="hist-table">${table(all,true)}</div></section>`
 return `<div class="heading"><h1>${tr('研究总览','Research overview')}</h1>${newBtn()}</div>
 ${s.busy?`<div class="flag success" id="running" role="status">${icon('LoaderCircle',17,'spin')}<span>${E(translate(s.messages.at(-1)?.logs?.at(-1)?.message||tr('研究正在运行…','Research in progress…')))}</span><div class="spacer"></div>${link('goto',tr('查看运行阶段','View progress'),'data-page="lab"')}</div>`:''}
 <div class="dashgrid">
 <section class="card performance">${r?`<div class="bar"><div class="flex titlepair"><h2>${tr('回测表现','Performance')}</h2><i class="divider"></i>${picker(list,r.id,'feature')}</div>${ib('detail','ArrowUpRight',tr('查看回测详情','View backtest'),'data-id="'+r.id+'"')}</div>
 ${kpis(r,true)}<div class="plottools">${legend(curves)}${ranges()}</div><div class="homeplot plot" id="performance"></div>`:s.mode==='real'?empty(tr('在线行情','Online data'),tr('提交问题后才会请求 Tushare 行情。请先在接口设置中检查配置。','Check your API settings. Tushare data is fetched when you submit a question.'),btn('settings',tr('接口设置','API settings'),'Settings')):loading()}</section>
 <section class="card quick"><div class="wave"></div><div class="agent-title">${icon('Sparkles',21)}<h2>${tr('研究 Agent','Research Agent')}</h2></div><p>${tr('提出问题，让 Agent 选择工具、分析数据','Ask a question and the agent will select tools to analyze the data.')}</p>${composer(true)}<div class="exampletitle">${tr('从这些问题开始','Try a question')}</div>${samples()}</section>
 </div>
 ${recentReports(s)}
 ${recent.length?`<section class="card recent-card"><div class="bar"><div class="flex"><h2>${tr('最近回测','Recent backtests')}</h2>${s.busy?`<span class="badge">${tr('运行中','Running')}</span>`:''}</div>${link('history',tr('全部记录','View all'))}</div>${table(recent)}</section>`:noRuns(s)}
 <footer>${icon('Info',14)}${s.mode==='demo'?tr('当前使用本地合成行情，示例结果不代表真实投资收益。','Demo prices are synthetic and do not represent actual returns.'):s.mode==='archive'?caveat:tr('在线行情使用 Tushare 不复权日线。','Online data uses unadjusted daily bars from Tushare.')}${tr('不支持实盘交易。',' Live trading is disabled.')}</footer>`
}

const field=(k,label,v,suffix='',type='number')=>`<label class="field"><span>${label}</span><span class="inputbox"><input name="${k}" aria-label="${label}" type="${type}" value="${E(v)}" ${type==='number'?'step="any"':''}>${suffix?`<em>${suffix}</em>`:''}</span></label>`
const pair=(key,label,cls,expression)=>`<label class="field rule"><span><b class="${cls}">${label}</b><small>${tr('收盘时判断','Evaluated at the close')}</small></span><textarea spellcheck="false" rows="2" name="${key}" aria-label="${label}" maxlength="512">${E(expression)}</textarea></label>`
export function editor(s){
 if(s.analysis)return evidence(s.analysis)+btn('scope',tr('调整研究范围','Edit research settings'),'SlidersHorizontal','scope-tool')
 const d=s.draft,p=d.strategy,a=p.params
 const versions=s.data.versions.filter(v=>v.studyId===d.studyId)
 return `<div class="bar"><div class="flex"><h2>${p.buy||p.sell?tr('策略编辑器','Strategy editor'):tr('研究设置','Study settings')}</h2>${versions.length?`<label class="picker vv">v${d.version}${icon('ChevronDown',14)}<select data-select="version" aria-label="${tr('策略版本','Strategy version')}">${versions.map(v=>`<option value="${v.id}" ${v.version===d.version?'selected':''}>v${v.version} · ${E(v.strategy.name)} · ${fmtTime(v.createdAt)}</option>`).join('')}</select></label>`:`<span class="ver">${tr('草稿','Draft')}</span>`}<small id="dirty">${s.dirty?tr('未保存','Unsaved'):''}</small></div>${s.mode==='archive'?btn('stock',tr('选择标的','Symbol'),'Search','textbtn'):''}</div>
 <form id="editor" autocomplete="off"><fieldset ${s.busy?'disabled':''}>
 <div class="formbody">
 <div class="grid2 firstrow">${field('symbol',tr('股票代码','Stock code'),d.symbol,stock(d.symbol),'text')}${field('capital',tr('初始资金','Starting capital'),p.capital,tr('元','CNY'))}</div>
 <div class="grid2">${field('start',tr('开始日期','Start date'),d.start,'','date')}${field('end',tr('结束日期','End date'),d.end,'','date')}</div>
 <p class="research-hint">${s.mode==='archive'?caveat:s.mode==='demo'?tr('示例行情由代码合成，仅用于验证流程。','Synthetic data is for testing only.'):tr('Tushare 不复权日线，按需获取。','Unadjusted Tushare daily bars are fetched on demand.')}${p.buy||p.sell?tr('每次变更规则或参数均会保存新版本。',' Each rule or parameter change creates a new version.'):tr('直接提问即可分析行情，无需设置交易规则。',' Ask a question to analyze prices without setting any trading rules.')}</p>
 <details class="custom-rules" ${s.expanded||p.buy||p.sell?'open':''}><summary>${icon('CodeXml',16)}${tr('自定义买卖规则','Custom trading rules')}${p.buy||p.sell?'':tr('（可选）',' (optional)')}${icon('ChevronDown',15)}</summary>
 ${field('name',tr('策略名称','Strategy name'),p.name,'','text')}
 <div class="sectiontitle"><b>${tr('交易规则','Trading rules')}</b>${btn('dsl',tr('表达式说明','Rule syntax'),'CodeXml','textbtn')}</div>
 ${pair('buy',tr('买入条件','Entry condition'),'up',p.buy)}${pair('sell',tr('卖出条件','Exit condition'),'down',p.sell)}
 <div class="sectiontitle"><b>${tr('策略参数','Parameters')}</b><span>${tr('日线 · 仅做多','Daily · Long only')}</span></div>
 <div class="grid3 params">${[['lookback',tr('高点窗口','Peak window'),tr('日','days')],['threshold',tr('回落阈值','Pullback'),'%'],['ma',tr('均线周期','MA period'),tr('日','days')],['fast',tr('快线周期','Fast MA'),tr('日','days')],['slow',tr('慢线周期','Slow MA'),tr('日','days')]].map(([k,l,u])=>'<div data-param="'+k+'">'+field(k,l,a[k],u)+'</div>').join('')}${field('position',tr('目标仓位','Target allocation'),p.position,'%')}</div>
 <div id="check-result"></div>
 <div class="formfoot">${btn('validate',tr('校验规则','Validate'),'CircleCheck','textbtn')}${btn('save',tr('保存版本','Save version'),'Save')}${btn('run',s.busy?tr('运行中…','Running…'):tr('运行回测','Run backtest'),s.busy?'LoaderCircle':'Play','primary')}</div></details>
 <details class="costs" ${s.costOpen?'open':''}><summary>${icon('SlidersHorizontal',16)}${tr('成本与成交假设','Costs and execution')}${icon('ChevronDown',15)}<small id="cost-summary">${tr('佣金','Fee')} ${p.commission}% · ${tr('滑点','Slippage')} ${p.slip}%</small></summary>
 <div class="grid2">${field('commission',tr('双边佣金率','Commission per side'),p.commission,'%')}${field('minFee',tr('单笔最低佣金','Minimum commission'),p.minFee,tr('元','CNY'))}${field('stamp',tr('卖出印花税','Stamp duty on sales'),p.stamp,'%')}${field('slip',tr('单边滑点','Slippage per side'),p.slip,'%')}</div>
 <p>${tr('收盘生成信号，最早次日开盘成交。100 股一手，停牌、无量和异常价格日不成交。','Signals at the close can fill from the next session’s open. Orders use lots of 100 shares. No fills occur on suspended, zero-volume or invalid-price days. ')}${s.mode==='archive'?tr('存档未提供涨跌停价，无法判断封板，复权口径未核实。','The archive lacks daily price limits and has an unknown adjustment basis. Limit restrictions cannot be simulated. '):tr('开盘封住相应涨跌停时顺延，使用不复权日线。','Orders blocked by the opening price limit carry forward. Prices are unadjusted. ')}${tr('期末按收盘价估值。买入持有使用相同成本。','Open positions are valued at the final close. Buy and hold uses the same costs.')}</p></details>
 </div>
 </fieldset></form>`
}
export function chat(s){
 const {messages,busy,draft}=s
 return `<div class="bar"><div class="flex"><div class="aiicon">${icon('Sparkles',17)}</div><h2>${tr('研究 Agent','Research Agent')}</h2></div><span class="subtle">${agentNames[s.planner]}</span></div>
 <div class="chatbody" aria-live="polite">
 ${!messages.length?`<div class="welcome"><div class="aiicon">${icon('Sparkles',25)}</div><h2>${draft.studyId?tr('继续研究这条策略','Continue with this strategy'):tr('你想研究什么？','What would you like to explore?')}</h2><p>${draft.studyId?tr('告诉我你想改的参数。修改会保存为新版本，原有结果仍可查看。','Tell me which parameters to change. I’ll save a new version and keep the previous results available.'):tr('我会先检查日线，再按你的问题计算指标、解释依据。你也可以指定买卖条件，生成可编辑的回测规则。','I’ll check the daily bars, calculate the relevant metrics and explain the results. You can also give me entry and exit conditions to create editable backtest rules.')}</p>${draft.studyId?btn('prefill',tr('对比最近两个版本','Compare the last two versions'),'GitCompareArrows'):`<div class="exampletitle">${tr('研究问题','Try a question')}</div>`+samples()}</div>`:''}
 ${messages.map(m=>m.role==='user'?`<div class="user-msg">${E(m.content)}</div>`:`<div class="ai-msg"><div class="aiicon">${icon('Sparkles',15)}</div><div>${m.content?'<p>'+E(translate(m.content))+'</p>':''}${m.logs?logs(m.logs,true):''}${m.error?flag(m.error,'error'):''}${m.analysis?link('report',tr('查看研究报告','View research report'),'data-id="'+m.analysis.id+'"'):''}${m.run?response(m.run):''}${skillMessage(m)}${m.proposal?proposal(m.proposal):m.compare?btn('compare',tr('前往策略对比','Compare strategies'),'GitCompareArrows'):''}</div></div>`).join('')}
 </div><div class="chatbottom">${composer()}</div>`
}
function response(r){
 const m=r.result.metrics,b=r.result.benchmarkMetrics
 const diff=m.returnPct-b.returnPct
 return `<div class="response"><div class="flex"><b>${tr('回测完成','Backtest complete')}</b>${ver(r.version)}<small>${r.result.series.length}${tr(' 个交易日',' trading days')}</small></div>
 <p>${tr('策略累计收益','Strategy return')} <b class="${tone(m.returnPct)}">${pct(m.returnPct,true)}</b>${tr('，买入持有 ',', buy and hold ')}${pct(b.returnPct,true)}${tr('。策略收益'+(diff>=0?'高于':'低于')+'基准 '+Math.abs(diff).toFixed(2)+' 个百分点，净值最大回撤 '+pct(m.maxDrawdown)+'，共 '+m.tradeCount+' 笔成交。','. The strategy '+(diff>0?'beat the benchmark by '+diff.toFixed(2)+' percentage points':diff<0?'trailed the benchmark by '+Math.abs(diff).toFixed(2)+' percentage points':'matched the benchmark')+'. Maximum equity drawdown was '+pct(m.maxDrawdown)+' across '+m.tradeCount+(m.tradeCount===1?' trade.':' trades.'))}</p>${m.tradeCount===0?`<p>${tr('未成交。请核对指标窗口、触发条件与可用资金，并查看数据与日志。','No trades were filled. Check the indicator windows, triggers and available capital in Data &amp; Logs.')}</p>`:''}
 <div class="scan-actions">${link('result',tr('查看回测详情','View backtest'),'data-id="'+r.id+'"')}${link('agent-review',tr('自主研究','Plan research'),'data-id="'+r.id+'"')}${link('skill-review',tr('回测体检','Run checks'),'data-id="'+r.id+'"')}${link('scan-version',tr('扫描自选股','Scan watchlist'),'data-id="'+r.id+'"')}</div></div>`
}
export function lab(s){
 return `<div class="heading"><h1>${tr('研究实验室','Research Lab')}</h1>${btn('new',tr('新建研究','New study'),'Plus')}</div>
 ${s.mode==='real'&&!s.data.config.market?flag(tr('在线行情需要 Tushare 密钥，请在「接口设置」检查配置。','Online data requires a Tushare token. Add one in API settings.')):''}${s.planner==='model'&&!s.data.config.model?flag(tr('请在「接口设置」填写模型密钥，或切换为本地分析。','Add your model API key in API settings or switch to local analysis.')):''}
 <div class="labgrid"><section class="card chat">${chat(s)}</section><section class="card editor">${editor(s)}</section></div>`
}

function proposal(x){
 const labels={symbol:tr('标的','Symbol'),name:tr('策略名称','Strategy name'),buy:tr('买入','Entry'),sell:tr('退出','Exit'),lookback:tr('回看窗口','Lookback'),threshold:tr('回落阈值','Pullback'),ma:tr('均线','MA'),fast:tr('快线','Fast MA'),slow:tr('慢线','Slow MA'),capital:tr('资金','Capital'),position:tr('仓位','Allocation'),commission:tr('佣金','Commission'),minFee:tr('最低佣金','Minimum fee'),slip:tr('滑点','Slippage'),stamp:tr('印花税','Stamp duty')}
 return `<div class="response">${x.changes.map(d=>`<p><b>${E(labels[d.key]||d.key)}</b>　${E(d.before)} → ${E(d.after)}</p>`).join('')}${btn('adopt',tr('载入编辑器','Load in editor'),'Pencil')}</div>`
}
