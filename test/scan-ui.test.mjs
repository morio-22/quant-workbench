import test from 'node:test'
import assert from 'node:assert/strict'
import {parseSymbols,filterRows,scanIntent} from '../public/scan.js'

test('paste tickers without losing leading zeros or confusing an index with a stock',()=>{
 assert.deepEqual(parseSymbols(' ０００００１，600519； 000001\n600036、300750'),['000001','600519','600036','300750'])
 for(const value of ['000905.SH','', '600519;bad', '1', '000001 600519.0'])assert.throws(()=>parseSymbols(value))
})
test('filter by direction on aligned valid observations only',()=>{
 const a={status:'ok',buy:true,sell:false}, b={status:'ok',sell:true,buy:true},c={status:'stale',buy:true}
 const list=[a,b,c]
 assert.deepEqual(filterRows(list,'buy'),[a,b])
 assert.deepEqual(filterRows(list,'sell'),[b])
 assert.deepEqual(filterRows(list,'unavailable'),[c])
 assert.deepEqual(filterRows(list,'all'),list)
})
test('an explicit scan request can open review without treating a strategy as a command',()=>{
 for(const phrase of ['扫描我的自选股','用这个策略扫描自选股。','Scan my watchlist.','检查自选股信号'])assert.ok(scanIntent(phrase),phrase)
 for(const phrase of ['买入自选股，跌破10日线退出','自选股收益如何？','Write a strategy and scan my watchlist','扫描自选股，超过20日均线时买入'])assert.ok(!scanIntent(phrase),phrase)
})
