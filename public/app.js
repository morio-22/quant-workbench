import {loginWorkspace,sessionFetch,addArchive,logout} from './session.js'
import {tr,english,translate,setLanguage,securityName,symbolQuery} from './i18n.js'
import {settingsBody,bindSettings} from './settings.js'
import {modeNames,agentNames,datesFor,quickPreview,market,universe,marketDetail,reportView,chartSpec,qualityDialog} from './research.js'
import {E,$,icon,btn,ib,names,stock,ideas,loading,flag,logs,titleOf} from './ui.js'
import {createScanner,scanIntent} from './scan.js'
import {mountSkills} from './skills.js'
import {openFinder} from './finder.js'
import {mountChart} from './charts.js'
import {pages,shell,home,lab,table,chat,editor} from './workspace.js'
import {both,detail,comparison,compareLines,overlays} from './results.js'

const entryUrl=new URL(location.href)
if(['en','zh'].includes(entryUrl.searchParams.get('lang'))){
 setLanguage(entryUrl.searchParams.get('lang'))
 entryUrl.searchParams.delete('lang')
 history.replaceState(null,'',entryUrl.href)
}
const user=await loginWorkspace()
const sourceKey='quantSourceV2:'+user.id,plannerKey='quantPlanner:'+user.id
const savedMode=Object.hasOwn(modeNames,localStorage[sourceKey])?localStorage[sourceKey]:null
const s={user,mode:savedMode||'archive',planner:localStorage[plannerKey]==='model'?'model':'local',lookup:'',offset:0,inspect:'600519',data:null,fold:localStorage.quantFold==='1',mobile:false,
  page:'home',history:false,tab:0,busy:false,messages:[],quickSymbol:'600519',feature:'',draft:null,cache:new Map()}
const scanner=createScanner(s,{api,go,preset,download,toast})
const graphs=new Map(),plots=new Map()
let querySeq=0,quoteSeq=0,lookupTimer
function putPlot(id,data,tab='price',count=0){
 plots.set(id,data)
 graph(id,chartSpec(data,tab),count)
}
async function fetchQuotes(symbol,dates=datesFor(s)){
 return api('bars?'+new URLSearchParams({mode:s.mode,symbol,...dates}))
}
function archiveSetup(reason){
 const missing=reason?.startsWith('未找到历史行情存档。')
 const actions=`<div class="source-actions">${btn('open-archive',tr('添加历史行情库','Add archive'),'Database','primary')}${btn('demo',tr('使用示例数据','Use demo data'),'FlaskConical')}${btn('settings',tr('行情设置','Data settings'),'Settings')}</div>`
 if(!missing)return `<div class="archive-problem">${flag(reason||tr('本地存档不可用，请重新导入或手动切换来源。','Archive unavailable. Import data or choose a different source.'),'error')}
   <p>${tr('也可手动选择示例数据。示例价格由本机合成。','You can still choose demo data. Prices are synthetic and generated on this device.')}</p>${actions}</div>`
 return `<div class="archive-welcome">
   <div class="archive-welcome-body">
     <span class="archive-welcome-mark">${icon('ChartSpline',28)}</span>
     <h2>${tr('未添加历史行情库','No local archive found')}</h2>
     <p>${tr('可以选择本机文件或填写授权下载地址。没有行情库时，也可以选择本机生成的示例数据，体验分析和回测。','Import a file or use an authorized download link. You can also explore analysis and backtests with locally generated demo data.')}</p>
     ${actions}
   </div>
   <div class="archive-welcome-note">${icon('Database',16)}<span>${tr('历史库仅供当前账户使用，未经同意不会下载。','The archive belongs to this profile. Downloads require your consent.')}</span></div>
 </div>`
}
async function preview(){
 const ticket=++quoteSeq,node=$('.performance')
 if(!node||s.mode==='real')return
 graphs.get('performance')?.destroy()
 if(s.mode==='archive'&&!s.data.archive.available){
   node.innerHTML=archiveSetup(s.data.archive.reason)
   return
 }
 node.innerHTML=loading()
 try{
   const data=await fetchQuotes(s.quickSymbol)
   if(!node.isConnected||ticket!==quoteSeq)return
   node.innerHTML=quickPreview(s,data)
   putPlot('performance',data)
 }catch(e){if(node.isConnected&&ticket===quoteSeq)node.innerHTML=flag(e.message,'error')+btn('stock',tr('更换标的','Change ticker'),'Search')}
}
async function search(){
 const node=$('#universe'),ticket=++querySeq
 if(!node)return
 try{
   const data=await api('archive/search?'+new URLSearchParams({q:symbolQuery(s.lookup),offset:s.offset,limit:12}))
   if(node.isConnected&&ticket===querySeq)node.innerHTML=universe(s,data)
 }catch(e){if(node.isConnected&&ticket===querySeq)node.innerHTML=flag(e.message,'error')}
}
async function inspect(dates=datesFor(s)){
 const node=$('#market-detail'),ticket=++quoteSeq
 if(!node)return
 document.querySelectorAll('.ticker').forEach(t=>t.classList.toggle('selected',t.dataset.id===s.inspect))
 s.marketData=null;graphs.get('marketplot')?.destroy()
 node.innerHTML=loading()
 try{
   const data=await fetchQuotes(s.inspect,dates)
   if(!node.isConnected||ticket!==quoteSeq)return
   node.innerHTML=marketDetail(s,data);s.marketData=data
   putPlot('marketplot',data,'k',126)
 }catch(e){if(node.isConnected&&ticket===quoteSeq)node.innerHTML=flag(e.message,'error')+btn('inspect',tr('重置区间','Reset dates'),'RefreshCw','','data-id="'+E(s.inspect)+'"')}
}
function applyReport(r){
 s.analysis=r
 Object.assign(s.draft,{symbol:r.symbol,start:r.start,end:r.end})
 Object.assign(s.draft.strategy,r.assumptions)
}
let seq=0,timer
const good=()=>s.data.runs.filter(r=>r.status==='done')
function toast(text){
 const n=$('#notice');clearTimeout(timer);n.textContent=translate(text);n.classList.add('visible')
 timer=setTimeout(()=>n.classList.remove('visible'),3300)
}
async function api(path,post){
 const response=await sessionFetch('/api/'+path,post?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(post)}:{})
 const value=await response.json()
 if(!response.ok)throw Error(value.error||'服务暂时不可用')
 return value
}
async function refresh(){
 const mode=s.mode
 const state=await api('state?mode='+mode)
 if(mode!==s.mode)return
 s.data=state
}
async function fetchRun(id){
 if(!id)return
 if(!s.cache.has(id)){
   const mode=s.mode, run=await api('run/'+id+'?mode='+mode)
   if(s.mode!==mode)return
   if(s.cache.size>9)s.cache.delete(s.cache.keys().next().value)
   s.cache.set(id,run)
 }
 return s.cache.get(id)
}
function preset(v){
 s.reviewRunId=v?.result?v.id:null
 const {studyId,symbol='600519',start,end,version,strategy}={...datesFor(s),...v}
 s.analysis=null;s.expanded=false
 s.draft={mode:s.mode,studyId,symbol,start,end,version,strategy:structuredClone(strategy||s.data.defaults)}
 s.messages=[];s.dirty=false;s.costOpen=false
}
function graph(id,options,count=0){
 const el=$('#'+id)
 if(!el)return
 const replaced=graphs.has(id)
 graphs.get(id)?.destroy()
 const c=mountChart(el,options); graphs.set(id,c)
 if(count)c.setRange(count)
 if(replaced&&el.dataset.bound)return
 el.dataset.bound='1'
 el.addEventListener('wheel',()=>el.closest('section').querySelector('.ranges .on')?.classList.remove('on'))
 el.addEventListener('dblclick',()=>selectRange(el,0))
}
function selectRange(el,n){
 el.closest('section').querySelectorAll('[data-act="range"]').forEach(x=>x.classList.toggle('on',Number(x.dataset.n)===n))
}
function go(url){
 if(s.busy&&!['home','lab'].includes(url))return toast(tr('研究正在运行，完成后可查看其他记录','Wait for this study to finish before opening another record.'))
 s.mobile=false
 if(location.hash==='#'+url)return render()
 location.hash=url
}
function choosePair(first){
 const all=good(),a=all.find(r=>r.id===first)||all[0]
 const b=all.find(x=>x.studyId===a?.studyId&&x.version!==a?.version)||all.find(x=>x.id!==a?.id)
 return [a?.id||'',b?.id||'']
}
function showCompare(first){
 const [a,b]=choosePair(first)
 go('compare/'+a+'/'+b)
}
function mountLab(){
 const ed=$('#editor')
 const p=s.draft.strategy
 const rules=p.buy+' '+p.sell
 for(const box of ed?.querySelectorAll('[data-param]')||[]){
  const key=box.dataset.param
  const used=key==='ma'?/\bma\b(?!\s*\()/i.test(rules):new RegExp('\\b'+key+'\\b','i').test(rules)
  box.hidden=!used
 }
 const body=$('.chatbody')
 body.scrollTop=body.scrollHeight
 $('#prompt').disabled=s.busy;$('.send').disabled=s.busy
}
function readEditor(){
 const form=$('#editor')
 if(!form||s.busy)return
 const raw=Object.fromEntries(new FormData(form))
 const p=s.draft.strategy
 for(const k of ['symbol','start','end'])s.draft[k]=raw[k].trim()
 for(const k of ['name','buy','sell'])p[k]=raw[k].trim()
 for(const k of ['position','capital','commission','minFee','stamp','slip'])p[k]=raw[k]===''?null:Number(raw[k])
 for(const k of ['ma','threshold','fast','slow','lookback'])p.params[k]=raw[k]===''?null:Number(raw[k])
 s.costOpen=$('.costs').open;s.expanded=$('.custom-rules').open
}
async function render(unsent='',marketRange){
 const ticket=++seq
 const [page,id,t,focus]=location.hash.slice(1).split('/')
 s.reportPage=page==='report';s.page=s.reportPage?'lab':Object.hasOwn(pages,page)?page:'home';s.history=page==='history';s.tab=Number(t)||0;s.focus=focus||''
 if(!Number.isInteger(s.tab)||s.tab<0||s.tab>4)s.tab=0
 document.title=(s.reportPage?tr('研究报告','Research report'):s.history?tr('研究历史','Research history'):pages[s.page][0])+' · QuantLab'
 graphs.forEach(x=>x.destroy());graphs.clear();plots.clear()
 const paint=body=>{
   $('#app').innerHTML=s.data?shell(s,body):body
   if(unsent&&$('#prompt'))$('#prompt').value=unsent
 }
 try{
   if(!s.data)await refresh()
   if(ticket!==seq)return
   if(!s.draft)preset()
   const list=good()
   if(s.page==='home'){
     paint(home(s))
     if(page==='settings'&&!s.busy){history.replaceState(null,'','#home');settings()}
     if(s.history)return
     $('#quick-stock').textContent=names[s.quickSymbol]?securityName(s.quickSymbol):s.quickSymbol
     if(s.busy)for(const el of document.querySelectorAll('main button:not([data-act="goto"]),main textarea,main select'))el.disabled=true
     const selected=list.find(r=>r.id===s.feature)||list[0]
     if(selected){
       $('#performance').innerHTML=loading()
       const r=await fetchRun(selected.id)
       if(ticket!==seq)return
       $('#performance').replaceChildren()
       graph('performance',{type:'nav',lines:both(r),format:'percent',compact:true})
     }else if(s.mode!=='real')await preview()
   }else if(s.page==='skills'){
     paint('<div id="skills-panel"></div>')
     await mountSkills($('#skills-panel'),s,id,t,{api,go,refresh,download,toast,launchPlan})
   }else if(s.page==='scan'){
     paint('<div id="scan-panel"></div>')
     scanner.mount()
   }else if(s.page==='market'){
     if(id&&/^(?:\d{6}|000905\.SH)$/.test(id))s.inspect=id
     paint(market(s))
     if(s.mode==='archive'&&s.data.archive.available)await Promise.all([search(),inspect(marketRange)])
   }else if(s.reportPage){
     paint(loading())
     const r=await fetchRun(id)
     if(ticket!==seq)return
     if(!r?.report)throw Error('找不到这份研究报告，请检查行情来源。')
     s.current=r;paint(reportView(r));putPlot('report-plot',r)
   }else if(s.page==='lab'){
     paint(lab(s));mountLab()
     if(s.analysis)putPlot('research-plot',s.analysis)
   }else if(s.page==='detail'){
     const key=id||s.last||s.data.runs[0]?.id
     if(key&&!s.cache.has(key))paint(loading())
     const r=await fetchRun(key)
     if(ticket!==seq)return
     if(r?.report)return go('report/'+r.id)
     s.current=r;s.last=r?.id;paint(detail(s,r))
     if(!r?.result)return
     if(s.tab===0)graph('returns',{type:'nav',lines:both(r),format:'percent'})
     if(s.tab===1)graph('candles',{type:'candles',bars:r.result.series,trades:r.result.trades,maLabel:'MA'+r.strategy.params.ma,overlays:overlays(r),focusDate:s.focus},s.focus?0:126)
     if(s.tab===2)for(const k of ['nav','drawdown'])graph(k,{type:k,lines:both(r,k),format:k==='nav'?'nav':'percent'})
   }else{
     const [aa,bb]=choosePair(id)
     const aId=id||aa,bId=t||bb
     if(!s.cache.has(aId)||!s.cache.has(bId))paint(loading())
     const [a,b]=await Promise.all([fetchRun(aId),fetchRun(bId)])
     if(ticket!==seq)return
     if((a&&!a.result)||(b&&!b.result))throw Error('只能对比已完成的回测。')
     s.left=a;s.right=b;paint(comparison(s,a,b))
     if(a&&b)for(const k of ['nav','drawdown'])graph(k,{type:k,lines:compareLines(a,b,k),format:k==='nav'?'nav':'percent'})
   }
 }catch(e){if(ticket===seq)paint(flag(e.message,'error')+btn('retry',tr('重新加载','Retry'),'RefreshCw'))}
}
function dialog(title,html){
 const box=$('#dialog')
 box.innerHTML=`<div class="bar"><h2>${title}</h2>${ib('close','X',tr('关闭','Close'))}</div><div class="dialogbody">${html}</div>`
 box.showModal()
}
async function applyConnection(types,op){
 const clear=op==='clear'
 const text=$('#prompt')?.value
 readEditor()
 if(types.includes('model')){
   s.planner=clear?'local':'model'
   localStorage[plannerKey]=s.planner
 }
 if(types.includes('market')&&!clear&&s.mode!=='real'){
   await changeSource('real')
 }else{
   await render(text)
 }
 toast(clear?tr('配置已清除','Settings cleared'):types.length===2?tr('已启用模型和在线行情','AI agent and online prices enabled'):types[0]==='model'?tr('已启用模型 Agent','AI agent enabled'):tr('已启用在线行情','Online prices enabled'))
}
function settings(){
 dialog(tr('接口设置','API settings'),settingsBody(s))
 bindSettings($('#dialog'),s,api,applyConnection)
}
async function changeSource(mode){
 if(mode===s.mode)return
 const next=await api('state?mode='+mode)
 scanner.reset()
 s.mode=mode;localStorage[sourceKey]=mode;s.quickSymbol='600519';s.analysis=null;s.lookup='';s.offset=0
 s.last=s.feature=s.left=s.right=s.current=s.draft=null;s.cache.clear();s.messages=[];s.data=next
 preset();go('home')
}
function info(kind){
 if(english()){
   if(kind==='dsl')return dialog('Rule expressions',`<p>Both entry and exit expressions must evaluate to true or false. Use AND, OR, arithmetic, comparisons and parentheses.</p>
   <p><b>Daily data</b>　open, high, low, close and volume.</p>
   <p><b>Indicators</b>　MA(n) is the moving average of closes. HIGH(n) is the highest close. DRAWDOWN(n) measures the percentage decline from that high. Each window includes the current close and requires 1–500 valid trading days.</p>
   <p><b>Crossovers</b>　CROSSUP(a,b) requires a ≤ b on the previous valid day and a &gt; b today. CROSSDOWN(a,b) reverses both comparisons.</p>
   <p><b>Parameters</b>　Use lookback, threshold, ma, fast and slow to expose editable values in the form.</p>`)
   return dialog('User guide',`<h3>Connect a service</h3><p>Open API settings. Save a model API key to use AI with archived or simulated prices. Add a Tushare token for online daily prices.</p>
   <h3>01　Start a study</h3><p>Ask a question in Overview or create a new study. Inspect historical data in Market Data. Reports include the evidence and the tool log. For a backtest, specify your entry and exit conditions.</p>
   <h3>02　Check the assumptions</h3><p>Review the rules, position size, capital and fees. Select a trade to locate it on the candlestick chart. Hover for values, scroll to zoom, drag to pan or double-click to reset. Export a snapshot under Data &amp; logs.</p>
   <h3>03　Compare versions</h3><p>Run after editing to save a new version. Check the dates before comparing performance. Tuning and testing over the same interval produces an in-sample result.</p>
   ${flag('Demo prices are synthetic and do not reflect actual prices or investment performance.') }${btn('dsl','Rule expressions','CodeXml')}`)
 }
 if(kind==='dsl')return dialog('受限规则表达式',`<p>买入和卖出条件必须返回布尔值。可用 AND、OR 连接比较式，可用 + − * / 和括号。</p>

 <p><b>行情</b>　open、high、low、close、volume。</p><p><b>指标</b>　MA(n) 为收盘均线，HIGH(n) 为最高收盘价，DRAWDOWN(n) 为相对最高收盘价的回落百分点。窗口含当日，满 1 至 500 个有效交易日才计算。</p><p><b>交叉</b>　CROSSUP(a,b) 为前一日 a ≤ b 且当日 a &gt; b。CROSSDOWN(a,b) 方向相反。</p><p><b>参数</b>　lookback 高点窗口、threshold 回落阈值、ma 均线周期、fast 快线、slow 慢线。使用参数名后可在下方设置数值。</p>`)
 dialog('使用指南',`<h3>连接服务</h3><p>打开「接口设置」，粘贴模型 API Key 后点击保存即可启用。历史存档和示例模式可直接配合模型使用。需要在线日线时再填写 Tushare Token。</p><h3>01　提出研究问题</h3><p>在总览输入想法，或从「新建研究」开始。可以先在行情中心查看日线，交给 Agent 分析后继续追问。研究报告保留数据摘要和计算依据。只有你明确给出交易条件后才会生成回测规则。</p>
 <h3>02　核对交易与成本</h3><p>在实验室检查规则、初始资金、仓位和成本。回测详情可以逐笔定位 K 线，并在「数据与日志」导出可复核的 JSON 快照。图表支持悬浮、滚轮缩放、拖动平移和双击复位。</p>
 <h3>03　比较版本</h3><p>编辑参数后再次运行，改动会另存版本。选择两次运行核对区间与指标。调参后的同区间结果仍属样本内表现。</p>
 ${flag('示例行情为按代码生成的合成数据，不代表对应证券的真实价格或投资表现。')}${btn('dsl','查看表达式说明','CodeXml')}`)
}
function newStudy(){
 preset();s.draft.symbol=s.quickSymbol;s.feature=''
}
async function* runEvents(payload){
 const response=await sessionFetch('/api/run',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)})
 if(!response.ok)throw Error((await response.json()).error)
 const reader=response.body.pipeThrough(new TextDecoderStream()).getReader()
 let pending=''
 while(true){
   const {value,done}=await reader.read()
   if(done)break
   const lines=(pending+value).split('\n');pending=lines.pop()
   yield lines.map(line=>JSON.parse(line))
 }
}
async function launchPlan(plan,progress){
 if(s.busy||s.mode!==plan.mode)throw Error(tr('请检查当前行情来源与运行状态。','Check the selected source and active task.'))
 const payload={mode:s.mode,missionId:plan.id,confirmOnline:plan.externalCount>0}
 let report
 for await(const chunk of runEvents(payload)){
   for(const event of chunk){
     if(event.type==='skillProgress')progress(event)
     else if(event.type==='skill')report=event.report
     else throw Error(event.error||tr('研究中断','Research interrupted'))
   }
 }
 if(!report)throw Error(tr('连接中断，请检查技能报告。','Connection lost. Check the skill reports.'))
 return report
}
async function run(prompt,confirmed){
 if(s.busy)return
 readEditor()
 const fromHome=s.page==='home'
 if(fromHome){newStudy();history.pushState(null,'','#lab');s.page='lab'}
 const previous=s.messages.filter(m=>!m.skillOnly).map(({role,content})=>({role,content})).filter(x=>x.content)
 const payload=structuredClone(s.draft)
 payload.planner=s.planner
 payload.assumptions=Object.fromEntries(['capital','commission','minFee','slip','stamp','position'].map(k=>[k,payload.strategy[k]]))
 if(prompt){
   const candidates=good().filter(r=>r.studyId===payload.studyId&&r.version===payload.version&&r.symbol===payload.symbol&&r.start===payload.start&&r.end===payload.end)
   const matched=s.reviewRunId?candidates.find(x=>x.id===s.reviewRunId):candidates.length===1?candidates[0]:null
   if(!s.dirty&&!s.analysis&&payload.studyId&&matched)payload.skillRunId=matched.id
   if(!payload.strategy.buy&&!payload.strategy.sell)payload.strategy=null
   Object.assign(payload,{prompt,history:previous})
 }
 s.busy=true
 const reply={role:'assistant',content:'',logs:[]}
 const question={role:'user',content:confirmed?tr('确认按计划获取在线日线并执行','Confirm online requests and run the plan'):prompt||tr('按编辑器中的规则运行回测','Backtest the rules in the editor')}
 if(confirmed||/^\/|^／/.test(prompt))question.skillOnly=reply.skillOnly=true
 s.messages.push(question,reply)
 await render()
 const draw=()=>{
   const progress=$('#running span')
   if(progress)progress.textContent=translate(reply.logs?.at(-1)?.message||'正在保存运行结果…')
   if(s.page!=='lab'||!$('.chat'))return
   $('.chat').innerHTML=chat(s);mountLab()
 }
 try{
   let ended=false
   for await(const events of runEvents(confirmed?{mode:s.mode,missionId:confirmed.id,confirmOnline:true}:payload)){
     for(const event of events){
       if(event.type==='skillProgress'){reply.skillStage=event;continue}
       if(event.type==='progress'){reply.logs.push(event);continue}
       if(event.type==='version'){
         s.analysis=null
         const v=event.version
         Object.assign(s.draft,{symbol:v.symbol,studyId:v.studyId,version:v.version,strategy:structuredClone(v.strategy)})
         s.dirty=false
         if(!s.data.versions.some(x=>x.id===v.id))s.data.versions.unshift(v)
         if(s.page==='lab'&&$('.editor')){$('.editor').innerHTML=editor(s);mountLab()}
         continue
       }
       ended=true
       reply.skillStage=null
       if(['skillPicker','skill','skillError','skillPlan'].includes(event.type))question.skillOnly=reply.skillOnly=true
       if(event.type==='skillPlan'){
         reply.skillPlan=event.plan;reply.logs=null
       }else if(event.type==='skillPicker'){
         reply.skillPicker=event;reply.logs=null
       }else if(event.type==='skill'){
         reply.skillReport=event.report;reply.logs=null
       }else if(event.type==='skillError'){
         reply.error=event.error;reply.logs=null
       }else if(event.type==='analysis'){
         const x=event.analysis;s.cache.set(x.id,x)
         applyReport(x);reply.content=x.message;reply.analysis=x
       }else if(event.type==='result'){
         const r=event.run;s.cache.set(r.id,r);s.last=r.id;s.feature=r.id
         s.reviewRunId=r.id
         reply.content=r.agentMessage||'已按编辑器中的规则运行。';reply.run=r
         reply.skillReport=event.report;reply.error=event.skillError
       }else if(event.type==='error'){
         reply.error=event.error;s.last=event.run?.id
       }else{
         reply.content=event.message;reply.compare=event.type==='compare';reply.logs=null
         if(event.type==='proposal')reply.proposal=event
       }
     }
     // 结果链接要等历史索引刷新后再展示，否则快速点击会选中旧版本。
     if(!ended)draw()
   }
   if(!ended)throw Error('连接中断，请在回测历史中核对运行状态。')
 }catch(error){reply.error=error.message;reply.skillStage=null}
 finally{
   try{await refresh()}catch{toast(tr('记录刷新失败，请稍后重试','Could not refresh the history. Try again.'))}
   s.busy=false
   await render()
 }
}
async function save(action){
 readEditor()
 const out=$('#check-result')
 try{
   const v=await api(action==='save'?'version':'validate',s.draft)
   if(action==='save'){
     Object.assign(s.draft,{studyId:v.studyId,version:v.version});s.dirty=false
     await refresh();await render();toast(tr('已保存策略 v','Saved strategy v')+v.version)
   }else{out.innerHTML=flag('规则与参数校验通过。','success');toast(tr('校验通过','Validation passed'))}
 }catch(e){out.innerHTML=flag(e.message,'error');out.scrollIntoView({block:'nearest'});toast(e.message)}
}
function download(text,type,name){
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
// Keep the popover outside the scrolling sidebar, including its collapsed and mobile layouts.
function closeAccount(focus=false){
 const menu=$('#account-menu')
 if(!menu||menu.hidden)return false
 menu.hidden=true
 const toggle=$('#account-toggle')
 toggle.setAttribute('aria-expanded','false')
 if(focus)toggle.focus({preventScroll:true})
 return true
}
function toggleAccount(toggle){
 if(closeAccount())return
 const menu=$('#account-menu'),rect=toggle.getBoundingClientRect()
 menu.hidden=false
 toggle.setAttribute('aria-expanded','true')
 menu.style.left=Math.max(12,Math.min(rect.left,innerWidth-menu.offsetWidth-12))+'px'
 menu.style.top=Math.max(12,rect.top-menu.offsetHeight-8)+'px'
}
async function act(el){
 const {act:a,id,i,page,date,mode,n}=el.dataset
 if(s.busy&&!['goto','help','dsl','close','toggle','account'].includes(a))return toast(tr('研究正在运行，请稍候','A study is running. Please wait.'))
 switch(a){
  case 'language':{
    const unsent=$('#prompt')?.value||''
    const q=$('#filter')?.value, status=$('#status')?.value
    const interval=s.page==='market'&&s.marketData?{start:s.marketData.start,end:s.marketData.end}:undefined
    const pos=window.scrollY
    if($('#editor'))readEditor()
    setLanguage(english()?'zh':'en')
    await render(unsent,interval)
    if(q!==undefined&&$('#filter')){$('#filter').value=q;$('#status').value=status;filter()}
    window.scrollTo(0,pos)
    break
  }
  case 'toggle':
   if(innerWidth<=880){s.mobile=!s.mobile;$('.frame').classList.toggle('menu',s.mobile)}
   else{s.fold=!s.fold;localStorage.quantFold=+s.fold;$('.frame').classList.toggle('fold',s.fold)}
   break
  case 'goto':go(page);break
  case 'retry':await refresh();await render();break
  case 'history':go('history');break
  case 'detail':case 'result':go('detail/'+id);break
  case 'tab':go('detail/'+s.current.id+'/'+i);break
  case 'trade':go('detail/'+s.current.id+'/1/'+date);break
  case 'compare':showCompare(s.page==='detail'?s.current?.id:s.last);break
  case 'swap':go('compare/'+s.right.id+'/'+s.left.id);break
  case 'edit':{
   const v=s.page==='compare'?s.left:s.current
   if(v?.strategy?.params)preset(v);else preset()
   go('lab');break
  }
  case 'open-ver':preset(s.data.versions.find(v=>v.id===id));go('lab');break
  case 'range':{
   const p=el.closest('section').querySelector('.plot')
   graphs.get(p.id)?.setRange(+n);selectRange(p,+n);break
  }
  case 'new':newStudy();go('lab');break
  case 'watch':await scanner.addFromMarket(el);break
  case 'scan-version':scanner.review(s.data.runs.find(v=>v.id===id));break
  case 'skill-picker':go('skills//'+(id||''));break
  case 'skill-report':go('skills/'+id);break
  case 'skill-review':go('skills/'+id+'/check');break
  case 'agent-review':go('skills/'+id+'/agent');break
  case 'confirm-plan':{
    const msg=s.messages.at(-1),plan=msg?.skillPlan
    if(!plan||plan.id!==id||plan.mode!==s.mode||s.dirty||s.analysis||s.draft.version!==plan.version||s.draft.symbol!==plan.symbol)
      return toast(tr('上下文已变化，请重新规划。','The context changed. Create a fresh plan.'))
    msg.skillPlan=null
    await run('',plan)
    break
  }
  case 'market':s.inspect=id||s.quickSymbol;go('market');break
  case 'inspect':s.inspect=id;await inspect();break
  case 'interval':{
    const start=$('#mstart').value,end=$('#mend').value,archive=s.data.archive
    if(!start||!end||start>end||start<archive.start||end>archive.end)return toast(tr('请选择存档范围内的有效日期','Select valid dates within the archive.'))
    await inspect({start,end});break
  }
  case 'prev':case 'next':s.offset=Math.max(0,s.offset+(a==='next'?12:-12));await search();break
  case 'quality':dialog(tr('历史存档质量报告','Archive quality report'),qualityDialog(s.data.archive));break
  case 'investigate':{
    const {symbol,start,end}=s.marketData
    const index=symbol==='000905.SH'
    if(!index)s.quickSymbol=symbol
    preset({symbol,start,end});s.page='lab';history.pushState(null,'','#lab')
    await run(index?tr('分析中证500的走势、波动和最大回撤。','Analyze the trend, volatility and maximum drawdown of 000905.SH.'):ideas[0][1]);break
  }
  case 'scope':s.analysis=null;await render();break
  case 'report':go('report/'+id);break
  case 'continue':{
    const r=s.current
    preset();applyReport(r)
    s.messages=[{role:'user',content:r.prompt},{role:'assistant',content:r.message,logs:r.logs,analysis:r}]
    go('lab');break
  }
  case 'plot':{
    const section=el.closest('section'),p=section.querySelector('.plot')
    const count=Number(section.querySelector('.ranges .on')?.dataset.n||0)
    section.querySelectorAll('[data-act="plot"]').forEach(x=>x.classList.toggle('active',x===el))
    putPlot(p.id,plots.get(p.id),el.dataset.key,count);break
  }
  case 'planner':{
    const text=$('#prompt')?.value
    readEditor();s.planner=mode;localStorage[plannerKey]=mode;$('#dialog').close()
    await render(text)
    break
  }
  case 'adopt':{
    const last=s.messages.at(-1),proposal=last?.proposal
    if(!proposal)return toast(tr('此提案已有后续讨论，请使用最新建议','Use the latest proposal in this conversation.'))
    s.analysis=null;s.draft.strategy=structuredClone(proposal.strategy);s.draft.symbol=proposal.symbol
    s.dirty=true;last.proposal=null;last.content='已载入建议，核对后可运行并另存版本。'
    await render();break
  }
  case 'settings':settings();break
  case 'close':$('#dialog').close();break
  case 'find':openFinder(s.data,go);break
  case 'account':toggleAccount(el);break
  case 'logout':await logout();break
  case 'open-archive':
    if(await addArchive()){
      if(s.mode==='archive'){await refresh();preset();go('home')}
      else await changeSource('archive')
      toast(tr('历史行情库已添加','Archive added'))
    }
    break
  case 'demo':await changeSource('demo');break
  case 'help':case 'dsl':info(a);break
  case 'mode':
    $('#dialog').close()
    await changeSource(mode);break
  case 'stock':dialog(tr('选择研究标的','Choose a stock'),`<p>${tr('输入沪深北 A 股六位代码，或选择常用标的。','Enter a six-digit A-share ticker or choose a stock below.')}</p><div class="flex choose"><input id="stockcode" aria-label="${tr('标的代码','Ticker')}" inputmode="numeric" maxlength="6" value="${E(s.page==='lab'?s.draft.symbol:s.quickSymbol)}">${btn('choose',tr('确定','Select'),'','primary')}</div><div class="picks">${Object.entries(names).map(([code,name])=>`<button data-act="choose" data-id="${code}">${E(securityName(code))} <small>${code}</small></button>`).join('')}</div>`);break
  case 'choose':{
    const val=id||$('#stockcode').value
    if(!/^\d{6}$/.test(val))return $('#stockcode').setCustomValidity(tr('请输入六位代码','Enter a six-digit ticker.')),$('#stockcode').reportValidity()
    $('#dialog').close()
    if(s.page==='lab'){
      const input=$('#editor [name="symbol"]')
      input.value=val;input.dispatchEvent(new Event('input',{bubbles:true}))
    }else{
      s.quickSymbol=val;$('#quick-stock').textContent=names[val]?securityName(val):val
      if(!good().length)await preview()
    }
    break
  }
  case 'prefill':case 'idea':$('#prompt').value=a==='idea'?ideas[+i][1]:tr('对比最近两个版本','Compare the last two versions');$('#prompt').focus();break
  case 'send':{
    const text=$('#prompt').value.trim()
    if(!text){$('#prompt').focus();return toast(tr('请先输入研究问题','Enter a question first.'))}
    if(scanIntent(text)){
      const draft=s.page==='lab'&&!s.analysis?s.draft:null
      if(draft&&s.dirty&&!draft.studyId){
        toast(tr('请先保存这份草稿，再用它扫描。','Save this draft before using it in a scan.'))
        break
      }
      scanner.review(draft?.studyId?draft:null,Boolean(draft&&s.dirty))
      break
    }
    await run(text);break
  }
  case 'save':case 'validate':await save(a);break
  case 'run':await run('');break
  case 'json':download(JSON.stringify(s.current,null,2),'application/json','QuantLab-'+s.current.id+'.json');break
  case 'csv':{
    const rows=s.current.result.trades.map(t=>[t.signalDate,t.date,t.side==='buy'?tr('买入','Buy'):tr('卖出','Sell'),t.price,t.quantity,t.amount,t.commission,t.stamp,t.slippage].join(','))
    download('\ufeff'+tr('信号日期,成交日期,方向,成交价,股数,成交额,佣金,印花税,滑点成本','Signal date,Fill date,Side,Price,Shares,Amount,Commission,Stamp duty,Slippage')+'\r\n'+rows.join('\r\n'),'text/csv;charset=utf-8','QuantLab-'+s.current.id+'.csv');break
  }
 }
}
document.addEventListener('focusin',e=>{
 if(!e.target.closest('#account-toggle,#account-menu'))closeAccount()
})
window.addEventListener('resize',()=>closeAccount())
document.addEventListener('scroll',e=>{if(e.target.matches?.('aside'))closeAccount()},{capture:true,passive:true})
document.addEventListener('click',e=>{
 const el=e.target.closest('[data-act]')
 if(!e.target.closest('#account-toggle,#account-menu'))closeAccount()
 else if(el?.closest('#account-menu'))closeAccount(true)
 if(el)act(el).catch(error=>toast(error.message))
 if(e.target===$('#dialog')&&e.target.getBoundingClientRect().left>e.clientX)$('#dialog').close()
})
document.addEventListener('submit',e=>e.preventDefault())
document.addEventListener('keydown',e=>{
 if(e.target.closest?.('.finder'))return
 if((e.ctrlKey||e.metaKey)&&!e.altKey&&e.key.toLowerCase()==='k'&&!e.isComposing&&!$('dialog[open]')){
  const find=$('.find-trigger')
  if(find){e.preventDefault();if(!e.repeat)find.click()}
  return
 }
 if(e.key==='Escape'&&closeAccount(true)){e.preventDefault();return}
 if(e.key==='Escape'&&s.mobile){s.mobile=false;$('.frame').classList.remove('menu')}
 if(e.key!=='Enter'||e.isComposing)return
 if(e.target.id==='prompt'&&!e.shiftKey){e.preventDefault();$('.send').click()}
 if(e.target.tagName==='TR')e.target.click()
 if(e.target.id==='stockcode')$('[data-act="choose"]').click()
})
function filter(){
 const q=$('#filter').value.trim().toLowerCase(),status=$('#status').value
 $('#hist-table').innerHTML=table(s.data.runs.filter(r=>(!status||status===r.status)&&[titleOf(r),stock(r.symbol),r.symbol,'v'+r.version].join(' ').toLowerCase().includes(q)),true)
}
document.addEventListener('input',e=>{
 if(e.target.id==='stockcode')e.target.setCustomValidity('')
 if(e.target.id==='filter')filter()
 if(e.target.id==='lookup'){
   s.lookup=e.target.value;s.offset=0;querySeq++;clearTimeout(lookupTimer);lookupTimer=setTimeout(search,140)
 }
 if(e.target.closest('#editor')){
   readEditor();s.dirty=true;$('#dirty').textContent=tr('未保存','Unsaved');$('#check-result').replaceChildren()
   const p=s.draft.strategy
   $('#cost-summary').textContent=tr('佣金 ','Commission ')+(p.commission??'—')+tr('% · 滑点 ','% · Slippage ')+(p.slip??'—')+'%'
   if(e.target.name==='symbol')e.target.nextElementSibling.textContent=stock(s.draft.symbol)
   if(['buy','sell'].includes(e.target.name))mountLab()
 }
})
document.addEventListener('change',e=>{
 const key=e.target.dataset.select,v=e.target.value
 if(e.target.id==='status')filter()
 if(key==='feature'){s.feature=v;render()}
 if(key==='version'&&!s.busy){preset(s.data.versions.find(x=>x.id===v));render()}
 if(key==='left'||key==='right'){
   const a=key==='left'?v:s.left.id,b=key==='right'?v:s.right.id
   if(a===b)go('compare/'+s.right.id+'/'+s.left.id)
   else go('compare/'+a+'/'+b)
 }
})
window.addEventListener('hashchange',()=>{window.scrollTo(0,0);render()})
render()
