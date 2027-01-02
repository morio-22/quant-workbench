import {randomUUID} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import {inspectRun} from './skill-tools.mjs'
import {createResearchPlanner,missionIntent} from './skill-planner.mjs'

// A skill is a versioned recipe over local capabilities, never executable text.
// Every recipe verifies the original snapshot and reviews its fill chronology.
const builtins=[
  {id:'check',checks:['cost','periods'],options:{multiplier:2,split:50}},
  {id:'cost',checks:['cost'],options:{multiplier:2}},
  {id:'periods',checks:['periods'],options:{split:50}},
  {id:'audit',checks:[],options:{}}
].map(x=>({...x,version:1}))
const required=(ok,message)=>{if(!ok)throw Error(message)}
const stamp=()=>new Date().toISOString()
const same=(a,b)=>a.normalize('NFKC').toLowerCase()===b.normalize('NFKC').toLowerCase()

function recipe(input,custom){
  const {id,version,checks,options={}}=input
  const name=typeof input.name==='string'?input.name.normalize('NFKC').trim():''
  required(/^[\p{L}\p{N}][\p{L}\p{N} _-]{0,23}$/u.test(name),'技能名称限 1–24 个文字、数字、空格、短横线或下划线。')
  const old=custom.find(s=>s.id===id)
  required(!id||(old&&old.version===version),'技能版本已变更，请刷新后重试。')
  required(old||custom.length<30,'当前数据源最多保存 30 个自定义技能。')
  required(!/^agent(?:\s|$)/i.test(name)&&!builtins.some(s=>same(s.id,name))&&!custom.some(s=>s.id!==id&&same(s.name,name)),'这个技能名称已被使用。')
  required(Array.isArray(checks)&&new Set(checks).size===checks.length&&checks.every(x=>['cost','periods'].includes(x)),'请选择支持的检查步骤。')
  required(options&&typeof options==='object'&&!Array.isArray(options)&&Object.keys(options).every(k=>['multiplier','split'].includes(k)),'不支持的技能参数。')
  const {multiplier=2,split=50}=options
  required([1.5,2,3,4].includes(multiplier)&&[50,60,70].includes(split),'请选择支持的成本倍数与分段比例。')
  return {id:old?.id||'custom-'+randomUUID(),name,version:(old?.version||0)+1,checks,
    options:{...(checks.includes('cost')?{multiplier}:{}),...(checks.includes('periods')?{split}:{})}}
}

function detect(prompt,catalog){
  const q=prompt.normalize('NFKC').trim()
  if(q.startsWith('/'))return catalog.find(s=>same(s.name||s.id,q.slice(1).trim()))?.id||'picker'
  if(/^(?:我的技能|技能库|查看技能|skills|my skills)$/i.test(q))return 'picker'
  // Do not capture an instruction to create or change a strategy.
  if(/买入|卖出|建仓|调参|改成|修改|调整为|(?:buy|sell|change|edit)\b/i.test(q))return
  if(/回测体检|策略体检|稳不稳定|策略.{0,8}(?:稳健|稳定|靠谱|可靠)|(?:体检|复核).{0,6}回测|backtest (?:health |robustness )?check|(?:robust|stable).{0,20}strategy|strategy.{0,16}(?:stable|robust)/i.test(q))return 'check'
  if(/成本压力测试|(?:成本|佣金|手续费|滑点).{0,8}(?:翻倍|加倍|两倍|2倍)|(?:costs?|fees?|slippage).{0,10}(?:double|stress)|double.{0,12}(?:costs?|fees?|slippage)/i.test(q))return 'cost'
  if(/分段复测|分段回测|前后半段|前后两段|split[- ]period|compare (?:both |the two )?halves/i.test(q))return 'periods'
  if(/成交审计|成交时序|核查成交|审计成交|复算回测|(?:audit|verify).{0,12}(?:fills|trades|backtest)/i.test(q))return 'audit'
}

export function skillLibrary({read,put,files,get,watchlist}){
  const summaries=[]
  function index({id,mode,skill,runId,symbol,version,createdAt,trigger}){
    summaries.unshift({id,mode,skill,runId,symbol,version,createdAt,trigger})
  }
  for(const name of files.filter(f=>/^skill-report-[\da-f-]+\.json$/.test(f)))index(read(name.slice(0,-5)))
  summaries.sort((a,b)=>b.createdAt.localeCompare(a.createdAt))
  function settings(mode){
    const id='skills-'+mode
    try{return read(id)}
    catch(e){if(e.code==='ENOENT')return {id,custom:[],auto:''};throw e}
  }
  function list(mode){
    const {custom,auto}=settings(mode)
    return {catalog:[...builtins,...custom],auto,recent:summaries.filter(s=>s.mode===mode)}
  }
  function save(input){
    const config=settings(input.mode)
    const next=recipe(input,config.custom)
    config.custom=[...config.custom.filter(s=>s.id!==next.id),next]
    put(config)
    return next
  }
  function auto({mode,skillId}){
    const config=settings(mode)
    required(skillId===''||list(mode).catalog.some(x=>x.id===skillId),'找不到这个技能。')
    config.auto=skillId
    put(config)
    return {auto:skillId}
  }
  function report(id,mode){
    required(summaries.some(s=>s.id===id&&s.mode===mode),'找不到当前来源下的技能报告。')
    return read(id)
  }
  function readRun(runId,mode){
    const run=get(runId,mode)
    required(run.status==='done'&&run.result&&run.mode===mode&&run.id===runId,'请选择已完成的回测。')
    return run
  }
  function execute(mode,skillId,runId,trigger='manual',progress=()=>{}){
    const skill=list(mode).catalog.find(s=>s.id===skillId)
    required(skill,'找不到这个技能。')
    const run=readRun(runId,mode)
    const logs=[]
    const results=inspectRun(run,skill.checks,stage=>{
      const entry={stage,time:stamp()}
      logs.push(entry);progress(entry)
    },skill.options)
    return recordResult(run,skill,trigger,results,logs)
  }
  function recordResult(run,skill,trigger,results,logs,plan){
    const {id:runId,mode,version,studyId,symbol,source,adjustment,start,end,hash,strategy,notes}=run
    const record={id:'skill-report-'+randomUUID(),mode,skill,trigger,createdAt:logs[0].time,finishedAt:stamp(),
      runId,version,studyId,symbol,source,adjustment,start,end,hash,strategy,notes,results,logs,plan}
    put(record);index(record)
    return record
  }
  function chat(input){
    if(typeof input.prompt!=='string'||input.prompt.length>2000)return
    const {mode,skillRunId,prompt}=input
    const catalog=list(mode).catalog
    const custom=prompt.startsWith('/')&&catalog.find(s=>s.name&&same(s.name,prompt.slice(1).trim()))
    const skillId=custom?.id||(missionIntent(prompt)?'agent':detect(prompt,catalog))
    if(!skillId)return
    const picker={type:'skillPicker',skillId:skillId==='picker'?'':skillId}
    if(!skillRunId||skillId==='picker')return picker
    // Only bare commands and current-snapshot language can run immediately.
    // Names, other dates and instructions to change one fee need explicit selection.
    const q=prompt.normalize('NFKC').trim()
    if(skillId!=='agent'&&!q.startsWith('/')){
      const current=/请|帮我|给我|我的|给|做个|做|这条|这个|这次|当前|刚才的|这份|跑一下|执行|检查|一下|看看|策略|回测|的|是否|有多|怎么样|呢|吗|和|把|如果|交易|成本|翻倍|加倍|两倍|2倍|稳不稳定|稳定|稳健|靠谱|可靠|体检|分段复测|分段回测|压力测试|成交审计|成交时序|复算|复核|前后半段|前后两段|核查成交|审计成交|[,。?!\s]/gu
      const here=/\b(?:what|happens|if|my|a|is|the|this|current|trading|costs?|double|stress|test|check|compare|halves|periods?|backtest|robustness|robust|stable|strategy|run|audit|verify|fills|trades|please|how|split|both|two)\b|[\s.?!,-]/gi
      if(q.replace(current,'')&&q.replace(here,''))return picker
    }
    let r
    try{r=get(skillRunId,mode)}catch{return picker}
    if(!r.result||r.status!=='done'||['studyId','version','symbol','start','end'].some(k=>input[k]!=null&&input[k]!==r[k])||
      (input.strategy&&!isDeepStrictEqual(input.strategy,r.strategy)))return picker
    return {skillId,runId:r.id}
  }
  const plans=createResearchPlanner({readRun,watchlist,record:recordResult})
  return {list,save,auto,report,execute,chat,...plans}
}
