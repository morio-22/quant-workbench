import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {defaultStrategy} from '../server/agent.mjs'
import {runBacktest} from '../server/engine.mjs'
import {replay} from '../server/replay.mjs'

test('快照复算核对行情摘要、净值、成交与基准差异',()=>{
 const strategy={...defaultStrategy(),name:'复核测试',buy:'close > 0',sell:'close < 0'}
 const bars=[10,12,13].map((n,i)=>({date:'2025-01-0'+(i+1),open:n,close:n,high:n,low:n,volume:1000}))
 const snap={status:'done',strategy,bars,hash:createHash('sha256').update(JSON.stringify(bars)).digest('hex'),result:runBacktest(bars,strategy)}
 assert.equal(replay(snap).tradeCount,1)
 for(const [mutate,reason] of [
  [s=>s.bars[2].open=9,/摘要/],
  [s=>s.result.trades[0].quantity+=100,/trades/],
  [s=>s.result.series[2].nav=0,/series/],
  [s=>s.result.benchmarkMetrics.returnPct=80,/benchmarkMetrics/],
  [s=>s.result.metrics.maxDrawdown=-99,/metrics/],
  [s=>s.status='failed',/成功/]
 ]){
   const copy=structuredClone(snap)
   mutate(copy)
   assert.throws(()=>replay(copy),reason)
 }
})
