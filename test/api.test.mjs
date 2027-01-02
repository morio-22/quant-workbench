import test from 'node:test';
import assert from 'node:assert/strict';
import {link,mkdir,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {request} from 'node:http';
import {defaultStrategy} from '../server/agent.mjs';
import {createApp} from '../server/app.mjs';

const selection={mode:'demo',symbol:'600519',start:'2024-01-01',end:'2025-12-31'};
const prompt='股价较近60个交易日最高收盘价回落至少10%，且重新站上20日均线时买入，跌破均线时退出。与买入持有比较。';
async function client(t,seed=false){
 const dataDir=await mkdtemp(join(tmpdir(),'quant-api-'));
 const server=await createApp({dataDir,seed});
 // 保留真实 HTTP 编解码与路由，用本机进程间通信代替 TCP，离线测试不占用端口。
 const socketPath=process.platform==='win32'?'\\\\.\\pipe\\quant-'+randomUUID():join(dataDir,'api.sock');
 t.after(async()=>{
   if(server.listening)await new Promise(resolve=>server.close(resolve));
   await rm(dataDir,{recursive:true,force:true});
 });
 await new Promise((resolve,reject)=>{
   server.once('error',reject);
   server.listen(socketPath,()=>{server.off('error',reject);resolve()});
 });
 let token
 const send=async (path,body)=>{
   const text=await new Promise((resolve,reject)=>{
     const headers={Host:'127.0.0.1'};
     if(token)headers.Authorization='Bearer '+token;
     if(body)headers['Content-Type']='application/json';
     const req=request({socketPath,path:'/api/'+path,method:body?'POST':'GET',headers,agent:false},res=>{
       let output='';
       res.setEncoding('utf8');
       res.on('data',chunk=>{output+=chunk});
       res.on('error',reject);
       res.on('end',()=>resolve(output));
     });
     req.on('error',reject);
     req.end(body?JSON.stringify(body):undefined);
   });
   if(path==='run')return text.trim().split('\n').map(x=>JSON.parse(x));
   return JSON.parse(text);
 }
 const user=await send('account/register',{email:'fixture@example.test',password:'test password'})
 token=user.token
 assert.ok(token)
 if(seed==='archive'){
   // Opt-in integration fixture for developers who already have the private dataset.
   const dir=join(dataDir,'profiles',user.id)
   await mkdir(dir,{recursive:true})
   try{await link(process.env.ARCHIVE_DB||new URL('../data/market.sqlite',import.meta.url),join(dir,'market.sqlite'))}
   catch(e){if(!['ENOENT','EXDEV','EPERM'].includes(e.code))throw e}
 }
 return send
}
test('自然语言运行、修改参数、保存与回看不覆盖原策略和原行情',async t=>{
 const api=await client(t);
 const steps=await api('run',{...selection,prompt});
 const first=steps.at(-1).run;
 assert.equal(first.version,1);
 assert.ok(steps.some(x=>x.stage==='get_bars'));
 assert.ok(first.result.trades.length>=2);
 assert.ok(first.result.series.length>480);
 assert.equal(first.strategy.params.threshold,10);
 const edit=structuredClone(first.strategy);edit.params.threshold=8;
 const v=await api('version',{...selection,studyId:first.studyId,strategy:edit});
 assert.equal(v.version,2);
 const second=(await api('run',{...selection,studyId:first.studyId,strategy:edit})).at(-1).run;
 assert.equal(second.version,2);
 assert.notEqual(first.id,second.id);
 assert.equal((await api('run/'+first.id+'?mode=demo')).strategy.params.threshold,10);
 assert.equal((await api('state?mode=demo')).runs.length,2);
 assert.equal((await api('state?mode=real')).runs.length,0);
 assert.ok((await api('run/'+first.id+'?mode=real')).error);
 assert.ok((await api('version',{...selection,mode:'real',studyId:first.studyId,strategy:edit})).error);
});
test('问题需澄清时不创建运行，非法表达式永不执行，失败可查',async t=>{
 const api=await client(t);
 const x=await api('run',{...selection,prompt:'帮我设计一个好策略'});
 assert.equal(x.at(-1).type,'clarify');
 assert.equal((await api('state?mode=demo')).runs.length,0);
 const {defaults}=await api('state?mode=demo');
 const bad={...defaults,buy:'process.exit()'};
 assert.ok((await api('validate',{strategy:bad})).error);
 const fail=await api('run',{...selection,strategy:bad});
 assert.equal(fail.at(-1).type,'error');
 const {runs}=await api('state?mode=demo');
 assert.equal(runs[0].status,'failed'); assert.ok(runs[0].error);
 assert.equal(runs[0].metrics,undefined);
});

test('空研究库不填充策略或虚构历史，单纯分析不生成策略和回测',async t=>{
 const api=await client(t)
 const initial=await api('state?mode=demo')
 assert.equal(initial.defaults.buy,'')
 assert.equal(initial.defaults.sell,'')
 assert.equal(initial.versions.length+initial.runs.length,0)
 const steps=await api('run',{...selection,prompt:'分析这只股票的走势、波动和最大回撤，检查资金是否够买一手',planner:'local'})
 const event=steps.at(-1)
 assert.equal(event.type,'analysis',JSON.stringify(event.error))
 const x=event.analysis
 assert.equal(x.mode,'demo')
 assert.ok(x.report.stats.quality.valid>450)
 assert.ok(x.report.stats.drawdown.maxDrawdown<0)
 assert.equal(x.strategy,undefined)
 const state=await api('state?mode=demo')
 assert.equal(state.runs.length+state.versions.length,0)
 assert.equal(state.analyses.length,1)
 assert.equal(state.analyses[0].bars,undefined)
 assert.deepEqual((await api('run/'+x.id+'?mode=demo')).report,x.report)
 assert.ok((await api('run/'+x.id+'?mode=archive')).error)
})
test('历史存档与合成隔离，代码及指数同号不混，越界拒绝，用户规则仍可回测',async t=>{
 const api=await client(t,'archive')
 const state=await api('state?mode=archive')
 if(!state.archive?.available){t.skip('本机未安装历史存档');return}
 const arg={...selection,mode:'archive',start:'2024-01-02',planner:'local'}
 assert.ok(state.archive.symbolCount>=5192)
 const symbols=await api('archive/search?q=000905')
 assert.deepEqual(symbols.items.map(x=>x.kind).sort(),['index','stock'])
 const rows=await api('bars?mode=archive&symbol=600519&start=2024-01-02&end=2025-12-31')
 assert.equal(rows.bars.length,485)
 const a=(await api('run',{...arg,prompt:'检查数据质量，这段行情适合回测吗？'})).at(-1)
 assert.equal(a.type,'analysis')
 assert.equal(a.analysis.report.stats.quality.valid,485)
 const err=(await api('run',{...arg,start:'2023-10-01',prompt})).at(-1)
 assert.equal(err.type,'error')
 const r=(await api('run',{...arg,symbol:'600036',prompt})).at(-1).run
 assert.equal(r.mode,'archive');assert.equal(r.result.series.length,485)
 assert.equal(r.result.trades.length,0)
 assert.equal(r.result.metrics.returnPct,0)
 const active=(await api('run',{...arg,symbol:'300750',prompt})).at(-1).run
 assert.equal(active.result.trades[0].signalDate,'2024-07-17')
 assert.equal(active.result.trades[0].date,'2024-07-18')
 assert.equal((await api('state?mode=demo')).runs.length,0)
 assert.ok((await api('run',{...arg,symbol:'000905.SH',prompt})).at(-1).error)
})
test('用户未配置模型时明确阻断模型任务，绝不切到本地分析',async t=>{
 const api=await client(t)
 const original=process.env.MODEL_API_KEY;delete process.env.MODEL_API_KEY
 t.after(()=>{if(original!==undefined)process.env.MODEL_API_KEY=original})
 const events=await api('run',{...selection,planner:'model',prompt:'分析这只股票的走势和风险'})
 assert.equal(events.at(-1).type,'error')
 assert.ok(events.at(-1).error.includes('MODEL_API_KEY'))
 assert.equal((await api('state?mode=demo')).analyses.length,0)
})

test('真实模型复杂修订只产生差异提案，不能先落版、取数或回测',async t=>{
 const api=await client(t);
 const defaults={...defaultStrategy(),name:'原始版本',buy:'close > MA(20)',sell:'close < MA(20)'};
 const real={...selection,mode:'real'};
 const v=await api('version',{...real,strategy:defaults});
 const proposed={...defaults,buy:'close > MA(10) AND volume > 50000',position:60};
 const env={MODEL_API_KEY:'test-key',MODEL_BASE_URL:'https://model.invalid/v1',MODEL_NAME:'fixture'};
 assert.ok((await api('settings',{kind:'model',action:'save',key:env.MODEL_API_KEY,baseUrl:env.MODEL_BASE_URL,model:env.MODEL_NAME})).ok)
 t.mock.method(globalThis,'fetch',async()=>Response.json({choices:[{message:{content:JSON.stringify({action:'run',strategy:proposed})}}]}));
 const event=(await api('run',{...real,studyId:v.studyId,strategy:defaults,prompt:'在买入条件中加入成交量过滤，使用10天均线并降低仓位'})).at(-1);
 assert.equal(event.type,'proposal');
 assert.equal(event.strategy.buy,proposed.buy);
 assert.ok(event.changes.some(x=>x.key==='position'&&x.before===100&&x.after===60));
 const state=await api('state?mode=real');
 assert.equal(state.versions.length,1);assert.equal(state.runs.length,0);
});

test('指数只分析，可连续追问。提案里的沪市指数也不能截断为深市股票下单',async t=>{
 const api=await client(t,'archive')
 if(!(await api('state?mode=archive')).archive.available){t.skip('无本机存档');return}
 const arg={...selection,mode:'archive',start:'2024-01-02',symbol:'000905.SH',planner:'local'}
 const event=(await api('run',{...arg,prompt:'按年度比较收益和波动率'})).at(-1)
 assert.equal(event.type,'analysis');assert.equal(event.analysis.symbol,'000905.SH')
 for(const index of ['000905.SH','SH000905','中证500']){
  const bad=(await api('run',{...arg,symbol:'600519',prompt:index+'上穿20日均线买入，下穿卖出'})).at(-1)
  assert.ok(['clarify','error'].includes(bad.type));assert.match(bad.message||bad.error,/指数/)
 }
 assert.equal((await api('state?mode=archive')).versions.length,0)
})
test('新研究只含研究和成本假设，模型不能在没给买卖条件时选择自己的交易规则',async t=>{
 const api=await client(t)
 const fields=defaultStrategy()
 assert.equal(fields.buy,'');assert.equal(fields.sell,'');assert.equal(fields.name,'')
 const env={MODEL_API_KEY:'mock',MODEL_BASE_URL:'https://model.invalid/v1',MODEL_NAME:'fixture'}
 assert.ok((await api('settings',{kind:'model',action:'save',key:env.MODEL_API_KEY,baseUrl:env.MODEL_BASE_URL,model:env.MODEL_NAME})).ok)
 const unsolicited={...fields,name:'模型擅自给的规则',buy:'close > open',sell:'close < open'}
 t.mock.method(globalThis,'fetch',async()=>Response.json({choices:[{message:{content:JSON.stringify({action:'run',strategy:unsolicited})}}]}))
 for(const text of ['给我制定能赚钱的策略','跌破20日均线时退出','现在直接回测','自己设计一套买入和卖出条件','帮我选择买入卖出时机']){
  const end=(await api('run',{...selection,planner:'model',prompt:text})).at(-1)
  assert.equal(end.type,'clarify')
 }
 const state=await api('state?mode=demo')
 assert.equal(state.versions.length+state.runs.length,0)
})

test('模型规划与行情来源独立。用户问题经过三轮工具决策、记录和离线复算，不生成策略',async t=>{
 const api=await client(t)
 const env={MODEL_API_KEY:'local-test-key',MODEL_BASE_URL:'https://mock.invalid/v1',MODEL_NAME:'fixture'}
 assert.ok((await api('settings',{kind:'model',action:'save',key:env.MODEL_API_KEY,baseUrl:env.MODEL_BASE_URL,model:env.MODEL_NAME})).ok)
 const transcript=[],answers=[
  {action:'inspect',tools:['trend']},
  {action:'inspect',tools:['drawdown']},
  {action:'finish',focus:['drawdown','trend'],interpretation:'瞎编的9999%'}
 ]
 t.mock.method(globalThis,'fetch',async (url,options)=>{
  assert.equal(String(url),'https://mock.invalid/v1/chat/completions')
  transcript.push(JSON.parse(JSON.parse(options.body).messages.at(-1).content))
  return Response.json({choices:[{message:{content:JSON.stringify(answers.shift())}}]})
 })
 const result=(await api('run',{...selection,planner:'model',prompt:'分析走势'})).at(-1)
 assert.equal(result.type,'analysis');assert.equal(result.analysis.planner,'model')
 assert.equal(transcript.length,3);assert.equal(transcript[0].mode,'demo')
 assert.ok(transcript[1].stats.trend);assert.ok(transcript[2].stats.drawdown)
 assert.doesNotMatch(JSON.stringify(transcript),/"bars"|local-test-key/)
 const state=await api('state?mode=demo')
 assert.equal(state.runs.length+state.versions.length,0)
 const saved=await api('run/'+state.analyses[0].id+'?mode=demo')
 assert.doesNotMatch(JSON.stringify(saved.message),/9999|瞎编/)
 const {verifyAnalysis}=await import('../server/research.mjs')
 assert.equal(verifyAnalysis(saved).quality.valid,saved.bars.length)
})

test('Agent Skills replay exactly one saved run, including via chat, without writing another version',async t=>{
 const api=await client(t), state=()=>api('state?mode=demo')
 const first=(await api('run',{...selection,prompt})).at(-1).run
 const input={...selection,studyId:first.studyId,version:1,strategy:first.strategy,skillRunId:first.id}
 const ask=async prompt=>(await api('run',{...input,prompt,planner:'model'})).at(-1)
 const reply=await ask('帮我检查一下这条策略稳不稳定')
 assert.equal(reply.type,'skill')
 const r=reply.report
 assert.equal(r.skill.id,'check')
 assert.equal(r.hash,first.hash)
 assert.equal(r.runId,first.id)
 assert.equal(r.trigger,'chat')
 assert.deepEqual(r.results.audit.baseline.metrics,first.result.metrics)
 assert.equal(r.results.cost.assumptions.commission,first.strategy.commission*2)
 assert.deepEqual(r.logs.map(x=>x.stage),['replay','audit','cost','periods'])
 assert.ok(!Object.hasOwn(r,'bars'))
 assert.equal((await ask('What happens if trading costs double?')).report.skill.id,'cost')
 assert.equal((await ask('/audit')).report.skill.id,'audit')
 assert.equal((await ask('分段复测')).report.skill.id,'periods')
 assert.deepEqual(await api('skills/report/'+r.id+'?mode=demo'),r)
 assert.equal((await state()).skills.recent.length,4)
 assert.equal((await state()).runs.length,1)
 assert.equal((await state()).versions.length,1)
 assert.deepEqual(await api('run/'+first.id+'?mode=demo'),first)
})

test('Skill invocation never guesses a run for drafts, incompatible scopes or unknown commands',async t=>{
 const api=await client(t)
 const first=(await api('run',{...selection,prompt})).at(-1).run
 const check=async info=>(await api('run',{...selection,prompt:'/check',skillRunId:first.id,...info})).at(-1)
 for(const info of [{skillRunId:null},{symbol:'000001'},{end:'2025-05-30'},{version:4},
  {studyId:'wrong-study'},{prompt:'/not-a-skill'},{prompt:'给000001做回测体检'},
  {prompt:'给平安银行做回测体检'},{prompt:'只检查V2回测体检'},{prompt:'只复核今年的回测体检'},
  {prompt:'只把佣金翻倍'},{prompt:'只把滑点翻倍'},{prompt:'只看第一季度回测体检'},
  {strategy:{...first.strategy,slip:0.4}},{skillRunId:'run-unknown'}]){
   assert.equal((await check(info)).type,'skillPicker')
 }
 assert.equal((await api('state?mode=demo')).skills.recent.length,0)
 assert.equal((await api('state?mode=demo')).runs.length,1)
})

test('A private Skill has bounded options, revisions and an opt-in trigger scoped to the source',async t=>{
 const api=await client(t), mode='demo'
 const save=opts=>api('skills/save',{mode,name:'周末复盘',checks:['cost','periods'],options:{multiplier:3,split:70},...opts})
 const v1=await save()
 assert.equal(v1.version,1)
 assert.ok((await save({checks:['eval']})).error)
 assert.ok((await save({options:{split:66}})).error)
 assert.ok((await save({options:{code:'alert(1)'}})).error)
 assert.ok((await save({name:'check'})).error)
 assert.ok((await save({name:'周末复盘'})).error)
 const baseline=(await api('run',{...selection,prompt})).at(-1)
 assert.equal(baseline.report,undefined)
 assert.ok((await api('skills/auto',{mode:'real',skillId:v1.id})).error)
 assert.equal((await api('skills/auto',{mode,skillId:v1.id})).auto,v1.id)
 const events=await api('run',{...selection,prompt})
 const {run,report}=events.at(-1)
 assert.equal(events.at(-1).type,'result')
 assert.equal(report.trigger,'auto')
 assert.equal(report.runId,run.id)
 assert.equal(report.results.cost.assumptions.slip,run.strategy.slip*3)
 assert.equal(report.results.periods.first.bars,Math.floor(run.bars.length*.7))
 const v2=await save({id:v1.id,version:1,checks:['cost'],options:{multiplier:1.5}})
 assert.equal(v2.version,2)
 assert.ok((await save({id:v1.id,version:1})).error)
 const chat=(await api('run',{...selection,skillRunId:run.id,prompt:'/周末复盘'})).at(-1)
 assert.equal(chat.report.skill.version,2)
 assert.equal(chat.report.results.periods,undefined)
 assert.equal(chat.report.results.cost.assumptions.slip,run.strategy.slip*1.5)
 assert.equal((await api('skills/report/'+report.id+'?mode=demo')).skill.version,1)
 assert.equal((await api('state?mode=real')).skills.auto,'')
 assert.equal((await api('state?mode=real')).skills.recent.length,0)
 assert.equal((await api('skills/auto',{mode,skillId:''})).auto,'')
 assert.equal((await api('run',{...selection,prompt})).at(-1).report,undefined)
})

test('Skills accept only server-owned complete backtests and remain private to an account and source',async t=>{
 const api=await client(t), other=await client(t), mode='demo'
 const runId=(await api('run',{...selection,prompt})).at(-1).run.id
 const run=opts=>api('skills/run',{mode,runId,skillId:'check',...opts})
 const report=await run()
 assert.equal(report.runId,runId)
 assert.equal(report.trigger,'manual')
 assert.ok((await run({skillId:'__proto__'})).error)
 assert.ok((await run({mode:'archive'})).error)
 assert.ok((await run({runId:'../account'})).error)
 assert.ok((await other('skills/run',{mode,runId,skillId:'check'})).error)
 assert.ok((await other('skills/report/'+report.id+'?mode=demo')).error)
 assert.ok((await api('skills/report/'+report.id+'?mode=real')).error)
 const analysis=(await api('run',{...selection,prompt:'分析股价波动情况'})).at(-1).analysis
 assert.ok((await run({runId:analysis.id})).error)
 assert.equal((await api('state?mode=demo')).skills.recent.length,1)
})

test('Agent combines the requested checks and applies a frozen rule to a watchlist, with no new strategy or provider',async t=>{
 const api=await client(t),mode='demo',symbols=['600519','000001','300750']
 const run=(await api('run',{...selection,prompt})).at(-1).run
 await api('watchlist',{mode,symbols})
 const transcript=[]
 t.mock.method(globalThis,'fetch',async url=>{transcript.push(url);throw Error('No external tools')})
 const ask=text=>api('run',{...selection,planner:'local',skillRunId:run.id,strategy:run.strategy,prompt:text})
 const events=await ask('帮我看看换到自选股还能用吗，交易成本提高到3倍，再把前后两段按60/40比较。')
 const reply=events.at(-1)
 assert.equal(reply.type,'skill')
 const r=reply.report
 assert.equal(r.skill.id,'agent')
 assert.equal(r.plan.planner,'local')
 assert.deepEqual(r.skill.checks,['cost','periods','basket'])
 assert.deepEqual(r.skill.options,{multiplier:3,split:60})
 assert.equal(r.results.cost.assumptions.slip,run.strategy.slip*3)
 assert.equal(r.results.periods.first.bars,Math.floor(run.bars.length*.6))
 assert.deepEqual(r.results.basket.rows.map(row=>row.symbol),symbols)
 assert.equal(r.results.basket.rows[0].hash,run.hash)
 assert.equal(r.results.basket.rows[0].metrics.returnPct,run.result.metrics.returnPct)
 assert.ok(events.some(e=>e.type==='skillProgress'&&e.completed===symbols.length))
 assert.deepEqual(r.logs.map(x=>x.stage),['plan','replay','audit','cost','periods','basket'])
 assert.deepEqual(await api('skills/report/'+r.id+'?mode=demo'),r)
 assert.equal((await api('state?mode=demo')).versions.length,1)
 assert.equal((await api('state?mode=demo')).runs.length,1)
 assert.deepEqual((await ask('/agent 只检查自选股')).at(-1).report.skill.checks,['basket'])
 assert.equal((await ask('/agent 看行业和财报')).at(-1).type,'skillError')
 assert.deepEqual(transcript,[])
})

test('Plan preview is account bound, immutable and single use, with fresh confirmation after watchlist edits',async t=>{
 const api=await client(t),other=await client(t),mode='demo'
 const runId=(await api('run',{...selection,prompt})).at(-1).run.id
 const preview=text=>api('skills/plan',{mode,planner:'local',runId,prompt:text})
 const run=async (p,extra={})=>(await api('run',{mode,missionId:p.id,...extra})).at(-1)
 assert.ok((await preview('在我的自选股上复测')).error)
 await api('watchlist',{mode,symbols:['000001']})
 const p=await preview('在我的自选股上复测')
 assert.deepEqual(p.skill.checks,['basket'])
 assert.deepEqual(p.symbols,['000001'])
 assert.equal((await api('state?mode=demo')).skills.recent.length,0)
 assert.equal((await other('run',{mode,missionId:p.id})).at(-1).type,'skillError')
 assert.equal((await run(p,{mode:'archive'})).type,'skillError')
 await api('watchlist',{mode,symbols:['600036']})
 assert.equal((await run(p)).type,'skillError')
 const q=await preview('对比前后半段')
 assert.deepEqual(q.skill.checks,['periods'])
 assert.deepEqual(q.symbols,[])
 const done=await run(q,{symbols:['600036'],skill:{checks:['basket']}})
 assert.equal(done.type,'skill')
 assert.deepEqual(done.report.skill.checks,['periods'])
 assert.equal((await run(q)).type,'skillError')
 assert.equal((await api('state?mode=demo')).skills.recent.length,1)
 assert.ok((await preview('把交易成本提高到8倍')).error)
 assert.ok((await preview('按80/20分段')).error)
 for(const text of ['自主研究平安银行这条策略','自主研究上一版','自主研究 2025 年的表现','成本提高 30%','成本降低一半','不要做任何检查','看一看我的行业分布']){
   assert.ok((await preview(text)).error,text)
 }
 assert.deepEqual((await preview('只看成本，不看自选股')).skill.checks,['cost'])
 assert.deepEqual((await preview('Review costs without watchlist')).skill.checks,['cost'])
 assert.equal((await preview('交易成本提高 50%')).skill.options.multiplier,1.5)
 assert.deepEqual((await preview('只对比前后两段，不要检查成本')).skill.checks,['periods'])
 assert.deepEqual((await preview('Review across stocks excluding costs')).skill.checks,['basket'])
 assert.deepEqual((await preview('只核查成交时序')).skill.checks,[])
 assert.deepEqual((await preview('成本提高到两倍，对比前后两段')).skill.checks,['cost','periods'])
})

test('Adaptive planning accounts for no fills and short windows and keeps optional model output bounded',async t=>{
 const api=await client(t),mode='demo'
 const run=(await api('run',{...selection,prompt})).at(-1).run
 const no=(await api('run',{...selection,end:'2024-01-19',strategy:{...run.strategy,buy:'close < 0'}})).at(-1).run
 const preview=(r,planner='local',text='自主研究这条策略')=>api('skills/plan',{mode,planner,runId:r.id,prompt:text})
 const limited=await preview(no)
 assert.deepEqual(limited.skill.checks,[])
 assert.ok(limited.skipped.some(x=>x.reason==='no_trades'))
 assert.ok(limited.skipped.some(x=>x.reason==='warmup'))
 const base=await preview(run)
 assert.deepEqual(base.skill.checks,['cost','periods'])
 await api('watchlist',{mode,symbols:['600036']})
 assert.deepEqual((await preview(run)).skill.checks,['cost','periods','basket'])
 assert.equal((await api('settings',{kind:'model',action:'save',key:'private-model-key',baseUrl:'https://model.invalid/v1',model:'fixture'})).ok,true)
 let output={skills:['periods']}
 const payloads=[]
 t.mock.method(globalThis,'fetch',async(url,init)=>{
   payloads.push(JSON.parse(init.body))
   return Response.json({choices:[{message:{content:JSON.stringify(output)}}]})
 })
 const pick=await preview(run,'model')
 assert.equal(pick.planner,'model')
 assert.deepEqual(pick.skill.checks,['periods'])
 assert.doesNotMatch(JSON.stringify(payloads),/600036|600519|private-model-key|CROSSUP|run-|2024-01-01/)
 for(const bad of [{skills:['order']},{skills:['cost','cost']},{skills:['periods'],strategy:{}},{skills:['basket'],returns:999}]){
   output=bad
   assert.ok((await preview(run,'model')).error)
 }
 output={skills:['periods']}
 assert.ok((await preview(run,'model','只检查成本')).error)
 assert.equal((await api('state?mode=demo')).skills.recent.length,0)
})

test('Online basket waits for affirmative consent to the exact plan, then fetches only the other stock',async t=>{
 const api=await client(t),mode='real'
 const setup=await api('settings',{kind:'market',action:'save',key:'offline-test-token'})
 assert.ok(setup.ok)
 const base=(await api('run',{...selection,prompt})).at(-1).run
 const requests=[]
 t.mock.method(globalThis,'fetch',async(url,init)=>{
   const {api_name,fields,params}=JSON.parse(init.body)
   requests.push([api_name,params.ts_code])
   const items=base.bars.map(b=>api_name==='daily'?[params.ts_code,b.date.replaceAll('-',''),b.open,b.high,b.low,b.close,b.volume/100]:[params.ts_code,b.date.replaceAll('-',''),b.high*2,b.low/2])
   return Response.json({code:0,data:{fields:fields.split(','),items}})
 })
 const input={...selection,mode,strategy:base.strategy}
 const run=(await api('run',input)).at(-1).run
 assert.equal(run.status,'done')
 requests.length=0
 await api('watchlist',{mode,symbols:['600519','000001']})
 const result=(await api('run',{...input,planner:'local',skillRunId:run.id,prompt:'/agent 复测自选股'})).at(-1)
 assert.equal(result.type,'skillPlan')
 assert.equal(result.plan.externalCount,1)
 const launch=async confirmOnline=>(await api('run',{mode,missionId:result.plan.id,confirmOnline})).at(-1)
 assert.equal((await launch('yes')).type,'skillError')
 assert.equal((await launch(false)).type,'skillError')
 assert.deepEqual(requests,[])
 const ok=await launch(true)
 assert.equal(ok.type,'skill')
 assert.equal(ok.report.results.basket.comparable,2)
 assert.equal((await launch(true)).type,'skillError')
 assert.deepEqual(requests,[['daily','000001.SZ'],['stk_limit','000001.SZ']])
})
