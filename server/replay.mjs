import {createHash} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import {runBacktest} from './engine.mjs'

// 一致性复核只读取快照，不向行情或模型服务发起请求。
export function replay(snapshot){
 if(snapshot?.status!=='done'||!snapshot.result||!Array.isArray(snapshot.bars))throw Error('请选择成功运行后导出的完整 JSON 快照')
 const hash=createHash('sha256').update(JSON.stringify(snapshot.bars)).digest('hex')
 if(hash!==snapshot.hash)throw Error('日线数据与快照中的 SHA-256 摘要不符')
 const result=runBacktest(snapshot.bars,snapshot.strategy)
 for(const [key,value] of Object.entries(result)){
   if(!isDeepStrictEqual(JSON.parse(JSON.stringify(value)),snapshot.result[key]))throw Error('复算不一致，检查 '+key+'、策略参数或回测引擎版本')
 }
 return result.metrics
}
