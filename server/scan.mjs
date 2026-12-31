import {createHash} from 'node:crypto'
import {signalEvaluator} from './engine.mjs'

export function validateSymbols(symbols,allowEmpty=false){
  if(!Array.isArray(symbols)||symbols.length>30)throw Error('自选列表最多支持 30 只股票')
  if(!allowEmpty&&!symbols.length)throw Error('请至少选择一只股票')
  if(symbols.some(s=>typeof s!=='string'||!/^(?:[03468]\d{5}|92\d{4})$/.test(s)))
    throw Error('请输入有效的六位沪深北 A 股代码。')
  if(new Set(symbols).size!==symbols.length)throw Error('自选股票代码不能重复')
  return symbols
}

export async function scanSignals({mode,symbols,start,end},saved,loadBars){
  validateSymbols(symbols)
  const {id:versionId,version,studyId,strategy}=saved
  const evaluate=signalEvaluator(strategy)
  const rows=new Array(symbols.length)
  let next=0
  async function worker(){
    while(next<symbols.length){
      const index=next++, symbol=symbols[index]
      try{
        const data=await loadBars({mode,symbol,start,end})
        const bars=data.bars.filter(b=>b.date>=start&&b.date<=end)
        if(!bars.length)throw Error('区间内没有行情数据')
        const hash=createHash('sha256').update(JSON.stringify(bars)).digest('hex')
        rows[index]={symbol,date:bars.at(-1).date,...evaluate(bars),hash,
          source:data.source,adjustment:data.adjustment}
      }catch(error){
        rows[index]={symbol,status:'error',reason:error.message,date:null,close:null,changePct:null,
          validCount:0,requiredBars:null,buy:false,sell:false,averages:{},priceDrawdown:null,
          previous:null,spark:[],recent:[],hash:null,source:null,adjustment:null}
      }
    }
  }
  // Bounded workers preserve input order and isolate provider failures.
  await Promise.all([worker(),worker()])
  const asOf=rows.reduce((date,row)=>row.date&&(!date||row.date>date)?row.date:date,null)
  for(const row of rows){
    if(row.date&&row.date!==asOf){
      Object.assign(row,{status:'stale',reason:'最新日线早于扫描基准日',
        buy:false,sell:false,close:null,changePct:null,priceDrawdown:null,averages:{},previous:null,recent:[]})
    }
  }
  return {mode,versionId,version,studyId,strategy,start,end,asOf,createdAt:new Date().toISOString(),rows}
}
