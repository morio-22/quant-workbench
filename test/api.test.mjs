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
