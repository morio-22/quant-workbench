import {createHash} from 'node:crypto'
import {runBacktest,signalEvaluator} from './engine.mjs'
import {validateSymbols} from './scan.mjs'

const digest=bars=>createHash('sha256').update(JSON.stringify(bars)).digest('hex')
const blank=(symbol,status)=>({
  symbol,status,start:null,end:null,source:null,adjustment:null,hash:null,
  validBars:0,requiredBars:null,metrics:null,benchmarkMetrics:null,buy:false,sell:false,recent:[]
})

// Each symbol gets its own account and matched benchmark. No portfolio is implied.
// The caller replays the saved run before allowing any additional data requests.
export async function runBasket(run,symbols,loadBars,progress=()=>{}){
  const targets=[...validateSymbols(symbols)]
  const {mode,start,end,bars:anchor}=run
  if(!['demo','archive','real'].includes(mode)||!anchor?.length||digest(anchor)!==run.hash||
     anchor[0].date<start||anchor.at(-1).date>end||!run.source||!run.adjustment)
    throw Error('无法核对原始回测的行情快照。')
  const strategy=structuredClone(run.strategy)
  const evaluate=signalEvaluator(strategy)
  const rows=new Array(targets.length)

  async function inspect(symbol){
    const data=symbol===run.symbol?run:await loadBars({mode,symbol,start,end})
    const bars=data.bars.filter(b=>b.date>=start&&b.date<=end)
    if(!bars.length)return blank(symbol,'unavailable')
    const signals=evaluate(bars)
    const row={...blank(symbol,'range'),start:bars[0].date,end:bars.at(-1).date,
      hash:digest(bars),requiredBars:signals.requiredBars,validBars:signals.validCount}
    if(data.source!==run.source||data.adjustment!==run.adjustment)return {...row,status:'basis'}
    row.source=run.source
    row.adjustment=run.adjustment
    // Equal endpoints alone would silently admit missing trading sessions.
    if(bars.length!==anchor.length||bars.some((b,i)=>b.date!==anchor[i].date))return row
    if(signals.validCount!==bars.length)return {...row,status:'unavailable'}
    if(signals.validCount<signals.requiredBars)return {...row,status:'warmup'}
    const {metrics,benchmarkMetrics}=runBacktest(bars,strategy)
    return {...row,status:metrics.tradeCount?'ok':'no_trades',metrics,benchmarkMetrics,
      buy:signals.buy,sell:signals.sell,recent:signals.recent}
  }

  let next=0,completed=0
  async function worker(){
    while(next<targets.length){
      const i=next++,symbol=targets[i]
      try{rows[i]=await inspect(symbol)}
      catch{rows[i]=blank(symbol,'error')}
      progress({symbol,status:rows[i].status,completed:++completed,total:targets.length})
    }
  }
  await Promise.all([worker(),worker()])
  const active=rows.filter(row=>row.status==='ok')
  return {first:anchor[0].date,asOf:anchor.at(-1).date,rows,
    comparable:rows.filter(row=>row.metrics!==null).length,withTrades:active.length,
    beatBenchmark:active.filter(row=>row.metrics.returnPct>row.benchmarkMetrics.returnPct).length}
}
