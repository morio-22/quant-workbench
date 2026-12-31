import assert from 'node:assert/strict'
import test from 'node:test'
import {createHash} from 'node:crypto'
import {mkdtemp,mkdir,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {appOrigin,desktopHandler} from '../desktop/protocol.mjs'
import {defaultStrategy} from '../server/agent.mjs'
import {scanSignals} from '../server/scan.mjs'
import {fixtureArchive} from '../scripts/archive-fixture.mjs'

const dates={start:'2024-01-02',end:'2024-01-05'}
const strategy={...defaultStrategy(),name:'Rule A',buy:'CROSSUP(close, MA(2))',sell:'close > 10'}
const day=(n,close)=>({date:'2024-01-0'+n,open:close,high:close,low:close,close,volume:100})
const scan=(bySymbol,override={})=>scanSignals({
  mode:'demo',symbols:Object.keys(bySymbol),...dates
},{id:'v',studyId:'s',version:1,strategy:{...strategy,...override}},
async ({symbol})=>({bars:bySymbol[symbol],source:'test',adjustment:'none'}))

test('scan evaluates both raw rules without a position, excluding later bars and invalid rows',async()=>{
  const bars=[day(2,12),day(3,10),{...day(4,99),suspended:true},day(5,11)]
  const {rows:[r],asOf}=await scan({'600519':[...bars,day(6,30)]})
  assert.equal(asOf,dates.end)
  assert.equal(r.date,dates.end)
  assert.equal(r.status,'ok')
  assert.equal(r.buy,true)
  assert.equal(r.sell,true)
  assert.equal(r.requiredBars,3)
  assert.equal(r.validCount,3)
  assert.deepEqual(r.spark,[12,10,11])
  assert.equal(r.close,11)
  assert.ok(Math.abs(r.changePct-10)<1e-8)
  assert.equal(r.averages[2],10.5)
  assert.deepEqual(r.previous,{date:'2024-01-03',close:10,averages:{2:11}})
  assert.equal(r.priceDrawdown,null)
  assert.deepEqual(r.recent.at(-1),{date:dates.end,buy:true,sell:true})
  assert.equal(r.hash,createHash('sha256').update(JSON.stringify(bars)).digest('hex'))
  assert.deepEqual(r,(await scan({'600519':bars})).rows[0])
})

test('latest available batch date rejects stale, suspended, zero-volume and unready signals',async()=>{
  const {rows}=await scan({
    '000001':[day(2,10),day(3,9),day(4,13)],
    '000002':[day(2,10),day(3,9),{...day(5,13),suspended:true}],
    '000003':[day(2,10),day(3,9),{...day(5,13),volume:0}],
    '000004':[day(2,10),day(5,9)]
  })
  assert.deepEqual(rows.map(r=>r.status),['stale','unavailable','unavailable','warmup'])
  for(const row of rows){
    assert.equal(row.buy,false)
    assert.equal(row.sell,false)
    assert.ok(row.reason)
  }
  assert.equal(rows[3].requiredBars,3)
  const {rows:[high]}=await scan({'000001':[day(5,10)]},{buy:'HIGH(20) != close',sell:'DRAWDOWN(20)>0'})
  assert.equal(high.status,'warmup')
  assert.equal(high.requiredBars,20)
  assert.equal(high.buy,false)
})

test('recent hits use only the history at each close and windows come from the saved expression',async()=>{
  const bars=Array.from({length:30},(_,i)=>({
    ...day(1,100-i),date:'2024-01-'+String(i+1).padStart(2,'0')
  }))
  const version={strategy:{...strategy,params:{...strategy.params,lookback:3,ma:9},
    buy:'DRAWDOWN(lookback) > 1 AND close < MA(ma)',sell:'CROSSUP(close, MA(3))'}}
  const run=end=>scanSignals({mode:'demo',start:'2024-01-01',end,symbols:['600519']},version,
    async()=>({bars,source:'test',adjustment:'none'})).then(r=>r.rows[0])
  const current=await run('2024-01-30')
  assert.equal(current.requiredBars,9)
  assert.equal(current.averages[9],75)
  assert.equal(current.averages[3],72)
  assert.ok(Math.abs(current.priceDrawdown-2/73*100)<1e-8)
  assert.equal(current.spark.length,24)
  assert.equal(current.recent.length,5)
  for(const hit of current.recent){
    const earlier=await run(hit.date)
    assert.deepEqual(earlier.recent.at(-1),hit)
  }
})

async function setup(t){
  const dataDir=await mkdtemp(join(tmpdir(),'quant-scan-'))
  t.after(()=>rm(dataDir,{recursive:true,force:true}))
  let handle=desktopHandler({dataDir})
  async function call(path,body,token){
    const res=await handle(new Request(appOrigin+'/api/'+path,{
      method:body?'POST':'GET',headers:{'content-type':'application/json',authorization:'Bearer '+token},
      body:body?JSON.stringify(body):undefined
    }))
    return res.json()
  }
  const user=async(email,action='register')=>{
    const {id,token}=await call('account/'+action,{email,password:'fixture password'})
    assert.ok(token)
    return {id,api:(path,body)=>call(path,body,token)}
  }
  return {dataDir,user,call,restart(){handle=desktopHandler({dataDir})}}
}

test('watchlists survive restart, remain isolated by profile and source and cannot select a foreign version',async t=>{
  const {user,call,restart}=await setup(t)
  const {api}=await user('one@example.test'),other=await user('two@example.test')
  const mode='demo',symbols=['600519','000905']
  assert.equal((await call('watchlist',{mode,symbols})).code,'UNAUTHORIZED')
  assert.equal((await call('scan',{mode,symbols})).code,'UNAUTHORIZED')
  assert.deepEqual(await api('watchlist',{mode,symbols}),{mode,watchlist:symbols})
  for(const invalid of [['000905.SH'],['600519','600519'],['60051'],[600519],['112233'],Array(31).fill('600519'),null]){
    assert.ok((await api('watchlist',{mode,symbols:invalid})).error)
  }
  const {id:versionId}=await api('version',{...dates,mode,symbol:symbols[0],strategy})
  const input={mode,versionId,symbols,...dates}
  assert.ok((await other.api('scan',input)).error)
  assert.ok((await api('scan',{...input,mode:'real'})).error)
  assert.ok((await api('scan',{...input,symbols:[]})).error)
  assert.ok((await api('scan',{...input,start:dates.end})).error)
  assert.deepEqual((await other.api('state?mode=demo')).watchlist,[])
  assert.deepEqual((await api('state?mode=archive')).watchlist,[])
  restart()
  const {api:after}=await user('one@example.test','login')
  const results=await after('scan',{...input,strategy:{...strategy,buy:'close > 0'}})
  assert.deepEqual(results.strategy,strategy)
  assert.equal(results.versionId,versionId)
  assert.deepEqual(results.rows.map(r=>r.symbol),symbols)
  assert.ok(results.rows.every(r=>r.status==='ok'&&r.hash.length===64))
  const state=await after('state?mode=demo')
  assert.deepEqual(state.watchlist,symbols)
  assert.equal(state.versions.length,1)
  assert.deepEqual(state.runs,[])
  assert.deepEqual((await after('watchlist',{mode,symbols:[]})).watchlist,[])
})

test('missing archive symbols fail individually without substituting demo data',async t=>{
  const {user,dataDir}=await setup(t)
  const {id,api}=await user('three@example.test')
  const dir=join(dataDir,'profiles',id)
  await mkdir(dir,{recursive:true})
  fixtureArchive(join(dir,'market.sqlite'))
  const input={...dates,mode:'archive',end:'2024-01-03'}
  const v=await api('version',{...input,symbol:'600519',strategy:{...strategy,buy:'close > MA(2)'}})
  const {rows:[a,b]}=await api('scan',{...input,versionId:v.id,symbols:['600519','600036']})
  assert.equal(a.buy,true)
  assert.equal(a.source,'Synthetic test fixture')
  assert.equal(b.status,'error')
  assert.equal(b.close,null)
  assert.match(b.reason,/历史存档/)
})

test('online scan limits concurrency and filters provider failures without exposing credentials',async t=>{
  const {user}=await setup(t)
  const {api}=await user('four@example.test')
  const mode='real',key='private-fixture',symbols=['600519','600036','000905']
  const v=await api('version',{...dates,mode,symbol:symbols[0],strategy})
  const input={...dates,mode,versionId:v.id,symbols}
  let active=0,peak=0,calls=0
  t.mock.method(globalThis,'fetch',async (_,opts)=>{
    calls++
    const {api_name,fields,params:{ts_code}}=JSON.parse(opts.body)
    peak=Math.max(++active,peak)
    await new Promise(resolve=>setImmediate(resolve))
    active--
    if(ts_code==='600036.SH')throw Error(key)
    const row={ts_code,trade_date:'20240105',open:11,high:11,low:11,close:11,vol:5,up_limit:12,down_limit:10}
    assert.ok(['daily','stk_limit'].includes(api_name))
    const names=fields.split(',')
    return Response.json({code:0,data:{fields:names,items:[names.map(n=>row[n])]}})
  })
  assert.ok((await api('scan',input)).rows.every(r=>r.status==='error'))
  assert.equal(calls,0)
  assert.ok((await api('settings',{kind:'market',action:'save',key})).ok)
  const result=await api('scan',input)
  assert.equal(calls,5)
  assert.ok(peak<=2)
  assert.ok(!JSON.stringify(result).includes(key))
  assert.equal(result.rows[1].status,'error')
  assert.equal(result.rows[0].source,'Tushare Pro · daily + stk_limit')
})
