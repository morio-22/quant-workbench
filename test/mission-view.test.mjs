import test from 'node:test'
import assert from 'node:assert/strict'
import {setLanguage} from '../public/i18n.js'
import {missionEvidence,missionSummary} from '../public/mission.js'

const stock={
  symbol:'600519',start:'2025-01-02',end:'2025-07-01',source:'Fixture',
  adjustment:'raw',validBars:118,requiredBars:22,hash:'ab'.repeat(32),
  status:'ok',metrics:{returnPct:6.5,maxDrawdown:-1.1,tradeCount:4,turnover:192.3},
  benchmarkMetrics:{returnPct:-2.25},buy:true,sell:false
}
const empty={...stock,symbol:'000001',status:'no_trades',buy:false,sell:true,
  metrics:{returnPct:0,maxDrawdown:0,tradeCount:0,turnover:0}}
const excluded={...stock,symbol:'300750',status:'range',metrics:null,benchmarkMetrics:null,buy:false}
const report=(rows,comparable,withTrades,beatBenchmark)=>({mode:'demo',results:{basket:{
  asOf:stock.end,first:stock.start,rows,comparable,withTrades,beatBenchmark
}}})
const mixed=report([stock,empty,excluded],2,1,1)

test('Backtests without a watchlist experiment get no extra panel or evidence',()=>{
  assert.equal(missionSummary({results:{audit:{}}}),'')
  assert.equal(missionEvidence({results:{}}),'')
})

test('Watchlist summary separates the full universe, comparable and traded samples',()=>{
  setLanguage('zh')
  const line=missionSummary(mixed)
  assert.match(line,/3 只/)
  assert.match(line,/2 只可比/)
  assert.match(line,/1 只.*成交/)
  assert.match(line,/1 只跑赢/)
  assert.doesNotMatch(line,/<|100%/)
  setLanguage('en')
  const summary=missionSummary(mixed)
  assert.match(summary,/2 of 3/)
  assert.match(summary,/1 with fills/)
  assert.match(summary,/1 beat buy and hold/)
  assert.doesNotMatch(summary,/[\u4e00-\u9fff]/)
})

test('English watchlist rows preserve signed returns, excess points, dates and digest',()=>{
  setLanguage('en')
  const html=missionEvidence(mixed)
  assert.match(html,/data-symbol="600519"/)
  assert.match(html,/class="positive">\+6\.50%/)
  assert.match(html,/class="negative">-2\.25%/)
  assert.match(html,/\+8\.75 pp/)
  assert.match(html,/Kweichow Moutai/)
  assert.match(html,/2025-01-02/)
  assert.ok(html.includes(stock.hash))
  assert.match(html,/No fills/)
  assert.match(html,/Date mismatch/)
  assert.match(html,/Buy condition/)
  assert.match(html,/Exit condition/)
  assert.doesNotMatch(html,/[\u4e00-\u9fff]|null|undefined|NaN/)
})

test('Unavailable rows reveal no metrics or signals and untrusted provider fields render as text',()=>{
  setLanguage('zh')
  const bad={...stock,status:'error',source:'<b>quote provider</b>',hash:'"><img src=x>'}
  const r=report([bad],0,0,0)
  const html=missionEvidence(r)
  assert.match(html,/取数失败/)
  assert.match(html,/&lt;b&gt;quote provider&lt;\/b&gt;/)
  assert.doesNotMatch(html,/<img|6\.50%|买入条件|跑赢率/)
  assert.match(missionSummary(r),/没有可比/)
})

test('No fills never produces a winning-rate estimate against a losing benchmark',()=>{
  setLanguage('en')
  const summary=missionSummary(report([empty],1,0,0))
  assert.match(summary,/no fills/i)
  assert.doesNotMatch(summary,/beat|0%|0\/0|NaN/)
})

test('Recent conditions and the reason for a mismatched calendar stay with their own stock',()=>{
  setLanguage('zh')
  const active={...stock,recent:[{date:'2025-06-27',sell:true}]}
  const r=report([active,{...excluded,recent:[{date:'2025-06-26',buy:true}]}],1,1,1)
  const html=missionEvidence(r)
  assert.match(html,/2025-06-27/)
  assert.match(html,/退出条件/)
  assert.doesNotMatch(html,/2025-06-26/)
  assert.match(html,/交易日期/)
})
