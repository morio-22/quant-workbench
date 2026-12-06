import {readFileSync} from 'node:fs'
import {replay} from '../server/replay.mjs'
import {verifyAnalysis} from '../server/research.mjs'

try{
 if(!process.argv[2])throw Error('请指定文件，例如 node scripts/replay.mjs run.json')
 const snapshot=JSON.parse(readFileSync(process.argv[2],'utf8'))
 const mode=snapshot?.mode==='demo'?'合成行情':'来源按快照自述'
 if(snapshot?.kind==='analysis'){
   const {quality:q}=verifyAnalysis(snapshot)
   console.log('研究快照复核一致 · '+mode+' · '+snapshot.symbol+' · '+snapshot.start+' 至 '+snapshot.end)
   console.log('日线 SHA-256 一致 · 有效 '+q.valid+'/'+q.total+' 行 · 异常 '+q.invalid+' 行 · 停牌或无量 '+q.zero+' 行')
   console.log('已复核指标及证据 · '+snapshot.report.findings.map(x=>x.title).join('、'))
 }else{
   const metrics=replay(snapshot)
   console.log('快照复核一致 · '+mode+' · '+snapshot.symbol+' · v'+snapshot.version)
   console.log('累计收益 '+metrics.returnPct.toFixed(2)+'%　最大回撤 '+metrics.maxDrawdown.toFixed(2)+'%　成交 '+metrics.tradeCount+' 笔　换手率 '+metrics.turnover.toFixed(2)+'%')
 }
 console.log('复算仅证明输入与计算结果一致，无法认证数据来源或投资表现。')
}catch(error){
 console.error('复核失败：'+error.message)
 process.exitCode=1
}
