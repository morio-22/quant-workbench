import {accountGate} from './access.mjs';
import {createServer} from 'node:http';
import {mkdirSync,readdirSync,readFileSync,writeFileSync,renameSync} from 'node:fs';
import {join,resolve,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID,createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {plan,defaultStrategy} from './agent.mjs';
import {getBars} from './market.mjs';
import {archiveInfo,searchArchive,archiveBars} from './archive.mjs';
import {research} from './research.mjs';
import {scanSignals,validateSymbols} from './scan.mjs';
import {skillLibrary} from './skills.mjs';

import {settingsStore,hasModel} from './settings.mjs';
const loadBars=async (scope,env,archivePath)=>scope.mode==='archive'?archiveBars(scope,archivePath):getBars(scope,env);
const baseline=defaultStrategy;
const hashOf=bars=>createHash('sha256').update(JSON.stringify(bars)).digest('hex');
import {validateStrategy,validateAssumptions,runBacktest} from './engine.mjs';

const publicDir=fileURLToPath(new URL('../public/',import.meta.url));
const now=()=>new Date().toISOString();
const check=(ok,why)=>{if(!ok)throw Error(why)};
const checkMode=m=>{check(['demo','archive','real'].includes(m),'请选择示例、历史存档或在线行情');return m};
const checkDate=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
function scope(x,allowIndex=false){
 checkMode(x.mode);
 if(x.symbol==='000905.SH')check(allowIndex&&x.mode==='archive','指数仅供行情分析，不能用于股票回测。');
 else check(typeof x.symbol==='string'&&/^\d{6}$/.test(x.symbol),'请输入 6 位 A 股代码');
 check(checkDate(x.start)&&checkDate(x.end)&&x.start<x.end,'请选择有效区间，开始日须早于结束日');
 check((Date.parse(x.end)-Date.parse(x.start))/86400000<=3653,'单次回测最长支持 10 年');
}
function checked(strategy){
 check(typeof strategy?.name==='string'&&strategy.name.trim().length>0&&strategy.name.length<=60,'策略名称需为 1 至 60 个字符');
 validateStrategy(strategy);
 return strategy;
}
function diff(before,after){
 const fields=({symbol,strategy})=>({symbol,...strategy,...strategy.params,params:undefined});
 const a=fields(before),b=fields(after);
 return Object.keys(a).filter(k=>!isDeepStrictEqual(a[k],b[k]))
   .map(key=>({key,before:a[key],after:b[key]}));
}
function summary({result,bars,...run}){
 if(run.kind==='analysis'){
   const {id,mode,prompt,symbol,start,end,source,createdAt,planner,kind,status}=run;
   return {id,mode,prompt,symbol,start,end,source,createdAt,planner,kind,status};
 }
 return {...run,metrics:result?.metrics,benchmarkMetrics:result?.benchmarkMetrics,
    first:result?.series[0]?.date,last:result?.series.at(-1)?.date,
    spark:result?.series.filter((_,i,a)=>i%Math.max(1,Math.floor(a.length/85))===0||i===a.length-1).map(d=>d.nav)};
}
function repository(dir){
 mkdirSync(dir,{recursive:true});
 const versions=[],runs=[];
 const read=id=>JSON.parse(readFileSync(join(dir,id+'.json'),'utf8'));
 function put(x){
   const path=join(dir,x.id+'.json');
   writeFileSync(path+'.tmp',JSON.stringify(x),{mode:0o600});renameSync(path+'.tmp',path);
 }
 const files=readdirSync(dir);
 for(const f of files.filter(s=>/^(run|version)-[\da-f-]+\.json$/.test(s))){
   const value=read(f.slice(0,-5));
   if(f.startsWith('run-'))runs.push(summary(value));else versions.push(value);
 }
 for(const list of [versions,runs])list.sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
 function save({mode,studyId,symbol,start,end,strategy}){
   scope({mode,symbol,start,end});checked(strategy);
   const prior=studyId&&versions.find(v=>v.studyId===studyId&&v.mode===mode);
   check(!studyId||prior,'当前模式下未找到该研究');
   if(prior&&prior.symbol===symbol&&isDeepStrictEqual(strategy,prior.strategy))return prior;
   const v={id:'version-'+randomUUID(),mode,studyId:studyId||randomUUID(),version:(prior?.version||0)+1,createdAt:now(),symbol,start,end,strategy};
   put(v);versions.unshift(v);return v;
 }
 function record(run){put(run);runs.unshift(summary(run))}
 function get(id,mode){
   check(runs.some(r=>r.id===id&&r.mode===mode&&!r.seed),'未找到当前模式的运行记录');
   return read(id);
 }
 function watchlist(mode,symbols){
   const id='watchlist-'+checkMode(mode);
   if(symbols!==undefined){
     const watchlist=validateSymbols(symbols,true);
     put({id,watchlist});
     return watchlist;
   }
   try{return validateSymbols(read(id).watchlist,true)}
   catch(e){if(e.code==='ENOENT')return [];throw Error('无法读取自选列表。')}
 }
 return {save,record,versions,runs,get,watchlist,skills:skillLibrary({read,put,files,get,watchlist})};
}

async function execute(db,input,send,env,archivePath){
 const {mode,start,end,prompt,history}=input;
 const skillStep=entry=>send({type:'skillProgress',...entry});
 const command=input.missionId?null:db.skills.chat(input);
 if(command||input.missionId){
   if(command?.type==='skillPicker')return send(command);
   try{
     if(input.missionId||command.skillId==='agent'){
       let missionId=input.missionId;
       if(!missionId){
         skillStep({stage:'plan'});
         const plan=await db.skills.prepare({mode,runId:command.runId,prompt,planner:input.planner},env,'chat');
         if(plan.externalCount)return send({type:'skillPlan',plan});
         missionId=plan.id;
       }
       const report=await db.skills.launch({mode,missionId,confirmOnline:input.confirmOnline},
         q=>loadBars(q,env,archivePath),skillStep);
       return send({type:'skill',report});
     }
     const report=db.skills.execute(mode,command.skillId,command.runId,'chat',skillStep);
     send({type:'skill',report});
   }catch(e){send({type:'skillError',error:e.message})}
   return;
 }
 // Take the opt-in setting before the run. A failed review cannot turn a completed run into a failure.
 const auto=db.skills.list(mode).auto;
 const planner=input.planner??(mode==='real'?'model':'local');
 const recent=Array.isArray(history)?history.slice(-8).filter(x=>['user','assistant'].includes(x?.role)&&typeof x.content==='string').map(x=>({role:x.role,content:x.content.slice(0,2000)})):[];
 checkMode(mode);
 let {symbol,strategy,studyId}=input;
 const id='run-'+randomUUID(),createdAt=now(),logs=[];
 let version,source,adjustment,notes,stage='validate_input',agentMessage,tools;
 function step(name,message,status='done'){
   stage=name;
   const entry={time:now(),stage,message,status};
   logs.push(entry);send({type:'progress',...entry});
 }
 function meta(){return {id,studyId,mode,version,planner:prompt?planner:'manual',symbol,start,end,createdAt,finishedAt:now(),source,adjustment,notes,strategy,prompt,agentMessage,tools,logs}}
 try{
   if(studyId)check(db.versions.some(v=>v.studyId===studyId&&v.mode===mode),'该研究不属于当前模式');
   scope({mode,symbol,start,end},!!prompt);
   if(prompt){
     check(typeof prompt==='string'&&prompt.length<=2000,'研究想法限 2000 字');
     check(['local','model'].includes(planner),'未知分析方式');
     if(planner==='model')check(hasModel(env),'请先在「接口设置」填写模型密钥（MODEL_API_KEY）、接口地址和模型名称，或切换为本地分析。');
     const assumptions=baseline();
     for(const key of ['capital','commission','slip','minFee','stamp','position']){
       if(input.assumptions&&Object.hasOwn(input.assumptions,key))assumptions[key]=input.assumptions[key];
       else if(strategy&&Object.hasOwn(strategy,key))assumptions[key]=strategy[key];
     }
     validateAssumptions(assumptions);
     const task=await research({prompt,mode,symbol,start,end,planner,history:recent,env,
       load:async args=>{
         check(args.mode===mode,'请求的数据源与当前选择不一致');
         scope(args,true);
         return loadBars(args,env,archivePath)
       },step,capital:assumptions.capital,commission:assumptions.commission,minFee:assumptions.minFee,slip:assumptions.slip});
     if(task?.type==='analysis'){
       const {report,bars,message}=task;
       check(bars?.length&&report?.findings?.length,'未获得足够证据，未生成报告。');
       const analysis={id,kind:'analysis',mode,planner,prompt,symbol:report.symbol,start:report.start,end:report.end,
         source:report.source,adjustment:report.adjustment,createdAt,finishedAt:now(),status:'done',
         hash:hashOf(bars),assumptions:{capital:report.stats.affordability?.capital??assumptions.capital,commission:assumptions.commission,minFee:assumptions.minFee,slip:assumptions.slip},
         message,report,logs,bars};
       db.record(analysis);send({type:'analysis',analysis});return;
     }
     if(task?.type==='clarify'){send({type:'clarify',message:task.message,logs});return}
     check(symbol!=='000905.SH'&&!/000905\.SH|SH000905|中证500/i.test(prompt.normalize('NFKC').replace(/\s+/g,'')),'中证 500 指数仅供行情分析，不能作为股票执行回测。');
     step('plan',planner==='local'?'本地解析用户给出的规则':'请求模型规划研究任务','running');
     const answer=await plan({prompt,mode:planner==='local'?'demo':'real',strategy:strategy||null,history:recent,assumptions,env});
     tools=answer.tools;
     if(['clarify','compare'].includes(answer.action)){
       step('plan',answer.action==='compare'?'转到版本对比':'等待补充交易条件');
       send({type:answer.action,message:answer.message,logs});return;
     }
     check(answer.action==='run'&&answer.strategy,'模型未返回可执行的策略');
     if(planner==='model'&&!strategy){
       const candidate={strategy:checked(answer.strategy),symbol:answer.symbol||symbol};
       const changes=diff({symbol,strategy:assumptions},candidate);
       const unexpected=changes.some(x=>['symbol','capital','slip','stamp','commission','minFee','position'].includes(x.key));
       if(unexpected){
         step('plan','目标或资金假设发生变化，已列出差异，尚未取数。');
         send({type:'proposal',message:'请核对模型翻译出的交易条件及资金、费率、标的差异。载入编辑器后可修改和运行。',...candidate,changes});
         return;
       }
     }
     if(planner==='model'&&strategy&&!answer.verifiedRevision){
       const candidate={strategy:checked(answer.strategy),symbol:answer.symbol||symbol};
       scope({...candidate,mode,start,end});
       const changes=diff({symbol,strategy},candidate);
       if(changes.length){
         step('plan','已生成修改建议，等待确认。尚未保存或取数。');
         send({type:'proposal',message:'请核对模型提出的改动。载入编辑器后可继续修改，点击运行回测才会执行。',...candidate,changes});
         return;
       }
     }
     strategy=answer.strategy;
     if(answer.symbol)symbol=answer.symbol;
     agentMessage=answer.message;
     step('plan','已生成受限规则，准备校验');
   }
   step('validate_strategy','检查表达式与参数范围','running');
   const v=db.save({mode,studyId,strategy,symbol,start,end});
   studyId=v.studyId;version=v.version;
   step('validate_strategy','规则校验通过 · v'+version);
   send({type:'version',version:v});
   step('get_bars','获取 '+symbol+' 的日线行情','running');
   const response=await loadBars({mode,symbol,start,end},env,archivePath);
   ({source,adjustment,notes}=response);
   const bars=response.bars;
   check(bars?.length>=2,'区间内有效日线不足，请扩大日期范围');
   step('get_bars',source+' · '+bars.length+' 根日线 · '+bars[0].date+' 至 '+bars.at(-1).date);
   if(mode==='archive'){
     const {valid,invalid,zero}=response.quality;
     check(valid>=2,'有效行情不足，无法进行回测。');
     step('quality','有效 '+valid+' 日，异常 '+invalid+' 日，无量 '+zero+' 日。复权与成交量单位待核验，无历史涨跌停价格。');
     if(/\bvolume\b/i.test(strategy.buy+' '+strategy.sell))step('volume_unit','成交量按存档原始数值判断，单位未核实。');
     if(!bars.some(b=>b.status==='ok'&&b.open*100<=strategy.capital)){
       step('affordability','区间内没有一个有效开盘价能以当前本金买入一手。保留此结果，不调整本金。');
     }
   }
   step('run_backtest','逐日计算指标、撮合交易与基准','running');
   const result=runBacktest(bars,strategy);
   step('compute_indicators','已按历史窗口计算 '+result.series.length+' 个交易日的指标');
   step('run_backtest','完成 '+result.trades.length+' 笔成交，记录 '+result.events.length+' 条事件');
   step('buy_and_hold','同一标的、区间、资金与费率计算买入持有基准');
   const hash=hashOf(bars);
   const run={...meta(),status:'done',hash,result,bars,quality:response.quality};
   db.record(run);
   let report,skillError;
   if(auto){
     try{report=db.skills.execute(mode,auto,id,'auto',skillStep)}
     catch(e){skillError=e.message}
   }
   send({type:'result',run,report,skillError});
 }catch(e){
   const error=e.message||'运行中断';
   step(stage,error,'failed');
   const run={...meta(),status:'failed',error};
   if(!studyId||db.versions.some(v=>v.studyId===studyId&&v.mode===mode))db.record(run);
   send({type:'error',error,run});
 }
}
async function body(req){
 check(req.headers['content-type']?.split(';')[0]==='application/json','仅接收 JSON');
 let n=0,parts=[];
 for await(const chunk of req){n+=chunk.length;check(n<=65536,'请求超过大小限制');parts.push(chunk)}
 let value;try{value=JSON.parse(Buffer.concat(parts).toString('utf8'))}catch{throw Error('请求必须是合法的 JSON 对象。')}
 check(value&&typeof value==='object'&&!Array.isArray(value),'请求格式错误');return value;
}
const types={'.html':'text/html','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml'};
export async function createApp(options){
 return createServer(createRequestHandler(options))
}
export function createRequestHandler({dataDir=resolve('.local'),secretStore,openURL}={}){
 const authorize=accountGate({dataDir,openURL}),workspaces=new Map();
 return async(req,res)=>{
   const json=(x,status=200)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(x))};
   res.setHeader('X-Content-Type-Options','nosniff');
   res.setHeader('Cache-Control','no-store');
   res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'");
   try{
     check(/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host||''),'仅允许本地访问');
     if(req.headers.origin)check(req.headers.origin==='http://'+req.headers.host,'不允许跨站请求');
     const url=new URL(req.url,'http://localhost'),path=url.pathname;
     let db,settings,archivePath;
     if(path.startsWith('/api/')){
       const profile=await authorize({req,res,path,json,body});
       if(!profile)return;
       archivePath=profile.archivePath;
       if(!workspaces.has(profile.id)){
         workspaces.set(profile.id,{db:repository(profile.dir),settings:settingsStore(profile.dir,secretStore)});
       }
       ({db,settings}=workspaces.get(profile.id));
     }
     if(req.method==='GET'){
       if(path==='/api/state'){
         const mode=checkMode(url.searchParams.get('mode'));
         const entries=db.runs.filter(r=>r.mode===mode&&!r.seed);
         return json({mode,defaults:baseline(),skills:db.skills.list(mode),watchlist:db.watchlist(mode),runs:entries.filter(r=>r.kind!=='analysis'),
           analyses:entries.filter(r=>r.kind==='analysis'),versions:db.versions.filter(r=>r.mode===mode&&!r.seed),
           archive:archiveInfo(archivePath),config:settings.config()});
       }
       if(path==='/api/archive/search'){
         return json(searchArchive(url.searchParams.get('q')||'',Number(url.searchParams.get('limit')||30),Number(url.searchParams.get('offset')||0),archivePath));
       }
       if(path==='/api/bars'){
         const {mode,symbol,start,end}=Object.fromEntries(url.searchParams);
         check(mode!=='real','在线行情由明确发起的分析或回测请求获取');
         scope({mode,symbol,start,end},true);
         const result=await loadBars({mode,symbol,start,end},undefined,archivePath);
         return json({...result,mode,symbol,start,end,hash:hashOf(result.bars)});
       }
       if(path.startsWith('/api/skills/report/'))return json(db.skills.report(path.slice('/api/skills/report/'.length),checkMode(url.searchParams.get('mode'))));
       if(path.startsWith('/api/run/'))return json(db.get(path.slice(9),checkMode(url.searchParams.get('mode'))));
       const file=path==='/'?'index.html':path.slice(1);
       if(/^[a-zA-Z0-9_-]+\.(js|html|css|svg)$/.test(file)){
         let content;try{content=readFileSync(join(publicDir,file))}catch{return json({error:'文件不存在'},404)}
         res.writeHead(200,{'Content-Type':types[extname(file)]+'; charset=utf-8'});return res.end(content);
       }
     }else if(req.method==='POST'){
       const input=await body(req);
       if(path==='/api/settings')return json(await settings.handle(input));
       if(path.startsWith('/api/skills/')){
         const mode=checkMode(input.mode);
         if(path==='/api/skills/plan')return json(await db.skills.prepare(input,settings.env()));
         if(path==='/api/skills/save')return json(db.skills.save(input));
         if(path==='/api/skills/auto')return json(db.skills.auto(input));
         if(path==='/api/skills/run')return json(db.skills.execute(mode,input.skillId,input.runId));
       }
       if(path==='/api/validate')return json({strategy:checked(input.strategy)});
       if(path==='/api/version')return json(db.save(input));
       if(path==='/api/watchlist'){
         const {mode,symbols}=input;
         check(Array.isArray(symbols),'请输入有效的六位沪深北 A 股代码。');
         return json({mode,watchlist:db.watchlist(mode,symbols)});
       }
       if(path==='/api/scan'){
         const {mode,start,end,versionId,symbols}=input;
         validateSymbols(symbols);
         scope({mode,symbol:symbols[0],start,end});
         const saved=db.versions.find(v=>v.id===versionId&&v.mode===mode&&!v.seed);
         check(saved,'当前模式下未找到该策略版本');
         const env=settings.env();
         return json(await scanSignals(input,saved,q=>loadBars(q,env,archivePath)));
       }
       if(path==='/api/run'){
         checkMode(input.mode);
         res.writeHead(200,{'Content-Type':'application/x-ndjson; charset=utf-8'});
         await execute(db,input,event=>res.write(JSON.stringify(event)+'\n'),settings.env(),archivePath);
         return res.end();
       }
     }
     json({error:'接口不存在'},404);
   }catch(e){if(!res.headersSent)json({error:e.message},400);else res.end()}
 };
}
