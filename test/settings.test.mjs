import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {request} from 'node:http';
import {createApp} from '../server/app.mjs';

const model={kind:'model',baseUrl:'https://model.invalid/v1',model:'quant-fixture',key:'private-fixture-model'};
const market={kind:'market',key:'private-fixture-market'};
const scope={symbol:'600519',start:'2025-02-10',end:'2025-02-14',prompt:'分析走势'};
const chat=object=>Response.json({choices:[{message:{content:JSON.stringify(object)}}]});
function quote(api){
  const fields=api==='daily'?['ts_code','trade_date','open','high','low','close','vol']:['ts_code','trade_date','up_limit','down_limit'];
  const items=['20250210','20250211'].map((date,i)=>['600519.SH',date,...(api==='daily'?[10,11,9,10+i,100]:[11,9])]);
  return Response.json({code:0,data:{fields,items}});
}

// 只改当前测试进程的临时环境。用命名管道走真实本机 HTTP 路由；所有外部 fetch 均替换成夹具。
function isolate(t,reply=()=>{throw Error('不应发起网络请求')}) {
  for(const key of ['MODEL_API_KEY','MODEL_NAME','MODEL_BASE_URL','TUSHARE_TOKEN']){
    const previous=process.env[key];
    delete process.env[key];
    t.after(()=>{if(previous===undefined)delete process.env[key];else process.env[key]=previous});
  }
  const calls=[];
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    const call={url:String(url),body:JSON.parse(options.body),auth:new Headers(options.headers).get('authorization'),redirect:options.redirect};
    calls.push(call);
    return reply(call);
  });
  return calls;
}
async function client(t,dir){
  const dataDir=dir??await mkdtemp(join(tmpdir(),'quant-settings-'));
  const server=await createApp({dataDir});
  const socketPath=process.platform==='win32'?'\\\\.\\pipe\\quant-'+randomUUID():join(dataDir,'api.sock');
  const close=async()=>{if(server.listening)await new Promise(resolve=>server.close(resolve))};
  t.after(async()=>{await close();if(!dir)await rm(dataDir,{recursive:true,force:true})});
  await new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.listen(socketPath,()=>{server.off('error',reject);resolve()});
  });
  let token
  const send=(path,body,origin='http://127.0.0.1')=>new Promise((resolve,reject)=>{
    const headers={Host:'127.0.0.1',Origin:origin,'Content-Type':'application/json'};
    if(token)headers.Authorization='Bearer '+token
    const req=request({socketPath,path:'/api/'+path,method:body?'POST':'GET',headers,agent:false},res=>{
      let output='';
      res.setEncoding('utf8');
      res.on('data',chunk=>{output+=chunk});
      res.on('error',reject);
      res.on('end',()=>{
        try{
          assert.equal(output.includes('private-fixture-'),false,'设置、错误和运行快照不得回传密钥');
          resolve(path==='run'?JSON.parse(output.trim().split('\n').at(-1)):JSON.parse(output));
        }catch(e){reject(e)}
      });
    });
    req.on('error',reject);
    req.end(body?JSON.stringify(body):undefined);
  });
  const account=await send(dir?'account/login':'account/register',{email:'test@example.test',password:'a good password'})
  token=account.token
  assert.ok(token)
  return {dataDir,close,send,config:async()=>(await send('state?mode=archive')).config,
    settings:(action,params,origin)=>send('settings',{action,...params},origin)};
}

test('设置保存立即生效，不主动出网，同目录重启保留，其他研究目录隔离，清除互不干扰',async t=>{
  const calls=isolate(t);
  const app=await client(t);
  assert.equal((await app.config()).model,false);
  assert.equal((await app.settings('save',model)).ok,true);
  assert.equal((await app.settings('save',market)).ok,true);
  const config=await app.config();
  assert.equal(config.model,true);assert.equal(config.market,true);
  assert.equal(config.baseUrl,model.baseUrl);assert.equal(config.modelName,model.model);
  const other=await client(t);
  assert.equal((await other.config()).model,false);assert.equal((await other.config()).market,false);
  await app.close();
  const reopened=await client(t,app.dataDir);
  assert.equal((await reopened.config()).modelName,model.model);
  assert.equal((await reopened.config()).market,true);
  assert.equal((await reopened.settings('clear',{kind:'model'})).ok,true);
  assert.equal((await reopened.config()).model,false);assert.equal((await reopened.config()).market,true);
  assert.equal((await reopened.settings('clear',{kind:'market'})).ok,true);
  assert.equal((await reopened.config()).market,false);
  assert.equal(calls.length,0);
  await reopened.close();
});

test('测试连接只使用草稿，模型检查 JSON 能力，Tushare 同时检查日线和涨跌停权限',async t=>{
  const calls=isolate(t,({body})=>body.api_name?quote(body.api_name):chat({ok:true}));
  const app=await client(t);
  assert.equal((await app.settings('test',model)).ok,true);
  assert.equal(calls[0].url,model.baseUrl+'/chat/completions');
  assert.equal(calls[0].auth,'Bearer '+model.key);
  assert.equal(calls[0].body.model,model.model);
  assert.equal(calls[0].body.response_format.type,'json_object');
  assert.equal((await app.settings('test',market)).ok,true);
  assert.deepEqual(calls.slice(1).map(x=>x.body.api_name).sort(),['daily','stk_limit']);
  for(const call of calls.slice(1)){
    assert.equal(new URL(call.url).origin,'https://api.tushare.pro');
    assert.equal(call.body.token,market.key);
  }
  assert.ok(calls.every(call=>call.redirect==='error'));
  assert.equal((await app.config()).model,false);assert.equal((await app.config()).market,false);
});

test('探测失败不暴露供应商回显，已保存的模型和行情密钥仍能完成后续研究',async t=>{
  let round=0;
  const calls=isolate(t,({auth,body})=>{
    if(auth==='Bearer private-fixture-bad')return new Response('private-fixture-bad',{status:401});
    if(body.token==='private-fixture-bad'&&body.api_name==='stk_limit')
      return Response.json({code:-2001,msg:'拒绝密钥 private-fixture-bad'});
    if(body.api_name)return quote(body.api_name);
    return chat(round++?{action:'finish',focus:['trend']}:{action:'inspect',tools:['trend']});
  });
  const app=await client(t);
  for(const params of [model,market]){
    assert.equal((await app.settings('save',params)).ok,true);
    const failure=await app.settings('test',{...params,key:'private-fixture-bad'});
    assert.ok(failure.error);
  }
  const result=await app.send('run',{...scope,mode:'real',planner:'model'});
  assert.equal(result.type,'analysis');assert.equal(result.analysis.report.stats.quality.valid,2);
  assert.deepEqual(calls.slice(-4).map(c=>c.body.token||c.auth),
    [market.key,market.key,'Bearer '+model.key,'Bearer '+model.key]);
  const snapshot=await app.send('run/'+result.analysis.id+'?mode=real');
  assert.equal(snapshot.symbol,scope.symbol);
});

test('不能向新地址转交原密钥，禁止跨站设置、凭据 URL 和非本机明文 HTTP',async t=>{
  const calls=isolate(t);
  const app=await client(t);
  assert.ok((await app.settings('save',model,'https://other.invalid')).error);
  assert.equal((await app.config()).model,false);
  assert.equal((await app.settings('save',model)).ok,true);
  for(const action of ['test','save']){
    for(const baseUrl of ['https://other.invalid/v1','https://model.invalid/other']){
      assert.ok((await app.settings(action,{...model,baseUrl,key:''})).error);
    }
    for(const baseUrl of ['http://example.invalid','https://user:pass@model.invalid','https://model.invalid/v1?key=private-fixture-bad']){
      assert.ok((await app.settings(action,{...model,baseUrl})).error);
    }
  }
  assert.equal((await app.config()).baseUrl,model.baseUrl);
  assert.equal(calls.length,0);
});

test('同一地址可留空密钥以更改模型，无法解析 JSON 的模型测试不能显示成功',async t=>{
  const calls=isolate(t,()=>Response.json({choices:[{message:{content:'not-json private-fixture-model'}}]}));
  const app=await client(t);
  assert.equal((await app.settings('save',model)).ok,true);
  const changed={...model,model:'updated-fixture',key:''};
  assert.equal((await app.settings('save',changed)).ok,true);
  assert.equal((await app.config()).modelName,changed.model);
  assert.ok((await app.settings('test',changed)).error);
  assert.equal(calls.length,1);
  assert.equal(calls[0].auth,'Bearer '+model.key);
  assert.equal(calls[0].body.model,changed.model);
});

test('双接口同时保存时任一无效都不会部分更新，完整 endpoint 只拼接一次',async t=>{
  const calls=isolate(t,()=>chat({ok:true}))
  const app=await client(t)
  const joint={kind:'both',marketDraft:market,modelDraft:{...model,baseUrl:'http://not-secure.invalid'}}
  assert.ok((await app.settings('save',joint)).error)
  assert.equal((await app.config()).market,false)
  joint.modelDraft.baseUrl=model.baseUrl+'/chat/completions/'
  assert.ok((await app.settings('save',joint)).ok)
  const c=await app.config()
  assert.ok(c.market&&c.model)
  assert.equal(calls.length,0)
  assert.ok((await app.settings('test',{...model,key:''})).ok)
  assert.equal(calls[0].url,model.baseUrl+'/chat/completions')
})
