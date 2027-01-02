import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {defaultStrategy} from '../server/agent.mjs'
import {runBacktest} from '../server/engine.mjs'
import {runBasket} from '../server/skill-basket.mjs'

const strategy={...defaultStrategy(),name:'Fixture',buy:'close < 10',sell:'close >= 12',
  capital:11000,minFee:0,commission:0,stamp:0,slip:0}
const day=(n,close)=>({date:'2024-01-0'+n,open:close,high:close,low:close,close,volume:5000})
const data=(...prices)=>({source:'Fixture',adjustment:'none',bars:prices.map((v,i)=>day(i+2,v))})
function snapshot(params={}){
  const run={mode:'demo',symbol:'600519',start:'2024-01-01',end:'2024-01-06',
    ...data(11,8,10,12),strategy:{...strategy,...params}}
  run.hash=createHash('sha256').update(JSON.stringify(run.bars)).digest('hex')
  run.result=runBacktest(run.bars,run.strategy)
  return run
}

test('basket keeps the exact original snapshot and counts active strategies separately from idle cash',async()=>{
  const run=snapshot(),before=structuredClone(run),requests=[]
  const basket=await runBasket(run,['000001','600519','000002'],async scope=>{
    requests.push(scope)
    if(scope.symbol==='000001')return data(14,13,12,10)
    return data(10,9,11,10)
  })
  assert.deepEqual(requests.map(s=>s.symbol).sort(),['000001','000002'])
  for(const {symbol,...scope} of requests)assert.deepEqual(scope,{mode:'demo',start:run.start,end:run.end})
  assert.deepEqual(run,before)
  assert.equal(basket.first,'2024-01-02')
  assert.equal(basket.asOf,'2024-01-05')
  assert.equal(basket.comparable,3)
  assert.equal(basket.withTrades,2)
  assert.equal(basket.beatBenchmark,1)
  const [cash,original,other]=basket.rows
  assert.deepEqual(basket.rows.map(r=>r.status),['no_trades','ok','ok'])
  assert.equal(cash.metrics.tradeCount,0)
  assert.ok(cash.benchmarkMetrics.returnPct<0)
  assert.equal(original.hash,run.hash)
  assert.deepEqual(original.metrics,run.result.metrics)
  assert.deepEqual(original.benchmarkMetrics,run.result.benchmarkMetrics)
  assert.ok(Math.abs(original.metrics.returnPct-20)<1e-9)
  assert.equal(original.metrics.tradeCount,1)
  assert.equal(original.buy,false)
  assert.equal(original.sell,true)
  assert.deepEqual(original.recent,[
    {date:'2024-01-03',buy:true,sell:false},{date:'2024-01-05',buy:false,sell:true}])
  assert.ok(other.metrics.returnPct<0)
  assert.ok(!JSON.stringify(basket).includes('"bars"'))
})

test('every symbol gets the saved cash, target exposure and fees on its own account',async()=>{
  const run=snapshot({capital:10000,position:50,minFee:5})
  const {rows}=await runBasket(run,['000001','000002'],async()=>data(11,8,10,12))
  for(const row of rows){
    // Strategy buys 500 at 10 and pays 5. Benchmark buys 900 at 11 and also pays 5.
    assert.ok(Math.abs(row.metrics.returnPct-9.95)<1e-9)
    assert.ok(Math.abs(row.benchmarkMetrics.returnPct-8.95)<1e-9)
  }
})

test('basket excludes partial date grids, unavailable bars and incompatible price bases',async()=>{
  const run=snapshot(),complete=data(11,8,10,12)
  const slice=bars=>({...complete,bars})
  const inputs=[
    slice(run.bars.slice(0,-1)),slice(run.bars.slice(1)),slice(run.bars.filter((_,i)=>i!==1)),
    slice([...run.bars.slice(0,-1),{...day(5,12),suspended:true}]),
    slice([{...day(2,11),volume:0},...run.bars.slice(1)]),
    slice([]),{...complete,adjustment:'another'},{...complete,source:'another'},
    slice([day(2,11),{...day(3,8),suspended:true},day(4,10),day(5,12)]),
    slice([day(1,9),...run.bars,day(6,15)])
  ]
  const result=await runBasket(run,inputs.map((_,i)=>String(i).padStart(6,'0')),async({symbol})=>inputs[Number(symbol)])
  assert.deepEqual(result.rows.map(r=>r.status),['range','range','range','unavailable','unavailable','unavailable','basis','basis','unavailable','range'])
  assert.equal(result.comparable,0)
  assert.equal(result.asOf,'2024-01-05')
  for(const row of result.rows){
    assert.equal(row.metrics,null)
    assert.equal(row.benchmarkMetrics,null)
    assert.deepEqual(row.recent,[])
    assert.equal(row.buy,false)
    assert.equal(row.sell,false)
  }
})

test('bars beyond the request cannot alter matches, trade metrics or digest',async()=>{
  const run=snapshot()
  const a=await runBasket(run,['600036'],async()=>data(11,8,10,12))
  const b=await runBasket(run,['600036'],async()=>({...data(),bars:[...run.bars,day(7,1)]}))
  assert.equal(b.rows[0].hash,run.hash)
  assert.equal(b.rows[0].sell,true)
  assert.equal(b.rows[0].metrics.tradeCount,1)
  assert.deepEqual(a,b)
})

test('a short window is not evidence even if one rule happens to match',async()=>{
  const run=snapshot({buy:'close > 0',sell:'close > MA(5)'})
  const {rows:[row],comparable}=await runBasket(run,['600519'],async()=>assert.fail('snapshot was fetched again'))
  assert.equal(row.status,'warmup')
  assert.equal(row.validBars,4)
  assert.equal(row.requiredBars,5)
  assert.equal(row.metrics,null)
  assert.equal(comparable,0)
})

test('basket bounds parallel reads, preserves order and isolates failures without recording upstream secrets',async()=>{
  const run=snapshot(),symbols=['000001','000002','000003','000004','000005']
  const progress=[]
  let active=0,peak=0
  const result=await runBasket(run,symbols,async({symbol})=>{
    active++;peak=Math.max(peak,active)
    await new Promise(resolve=>setTimeout(resolve,symbol==='000001'?12:1))
    active--
    if(symbol==='000002')throw Error('https://provider.invalid/private?key=secret')
    if(symbol==='000003')return {...data(),bars:[day(2,10),day(2,12)]}
    return data(11,8,10,12)
  },entry=>progress.push(entry))
  assert.equal(peak,2)
  assert.deepEqual(result.rows.map(r=>r.symbol),symbols)
  assert.deepEqual(result.rows.map(r=>r.status),['ok','error','error','ok','ok'])
  assert.equal(result.comparable,3)
  assert.equal(result.withTrades,3)
  assert.deepEqual(progress.map(x=>x.completed),[1,2,3,4,5])
  assert.ok(progress.every(e=>e.total===5))
  assert.doesNotMatch(JSON.stringify({progress,result}),/provider\.invalid|secret/)
})

test('invalid baskets and changed snapshot prices are refused before any provider call',async()=>{
  const run=snapshot()
  let requests=0
  const load=async()=>{requests++;return data(10,11,12,13)}
  for(const symbols of [[],['000905.SH'],['600519','600519'],Array(31).fill('600519')])
    await assert.rejects(runBasket(run,symbols,load))
  run.bars[1].close=1000
  await assert.rejects(runBasket(run,['000001'],load))
  assert.equal(requests,0)
})
