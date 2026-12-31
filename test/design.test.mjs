import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'

import {chartColors,candleRows} from '../public/charts.js'
import {mini,tone} from '../public/ui.js'

test('market direction uses red for gains, green for losses and gray for flat bars',()=>{
  const {up,down,flat}=chartColors
  assert.deepEqual([up,down,flat],['#D23B54','#008052','#778298'])
  const css=readFileSync(new URL('../public/style.css',import.meta.url),'utf8').toUpperCase()
  assert.ok(css.includes('--RED:'+up))
  assert.ok(css.includes('--DOWN:'+down))
  for(const [close,color,cls] of [[12,up,'positive'],[8,down,'negative'],[10,flat,'']]){
    const bar={open:10,close,high:12,low:8,volume:100}
    const rows=candleRows(bar,[],0,[])
    assert.equal(rows[0][2],color)
    assert.equal(rows.find(r=>r[0]==='成交量')[2],color)
    assert.ok(mini([1,close/10]).includes('stroke="'+color+'"'))
    assert.equal(tone(close-10),cls)
  }
})

test('the workspace stays indigo outside market data',()=>{
  const publicDir=new URL('../public/',import.meta.url)
  const unexpected=new Set()
  for(const file of readdirSync(publicDir).filter(x=>/\.(css|svg|js)$/.test(x))){
    const content=readFileSync(new URL(file,publicDir),'utf8')
    for(const [value,hex] of content.matchAll(/#([0-9a-f]{6})(?:[0-9a-f]{2})?\b/gi)){
      const [r,g,b]=hex.match(/../g).map(x=>parseInt(x,16))
      if(['charts.js','style.css'].includes(file)&&value.toUpperCase()===chartColors.down)continue
      if(g>r+8 && g>b+2) unexpected.add(file+' '+value)
    }
  }
  assert.deepEqual([...unexpected],[])
})

test('quick find searches the current list, combining terms across fields and keeping the right destination',async()=>{
  const {recordMatches}=await import('../public/finder.js')
  const data={
    runs:[{id:'a',strategy:{name:'Signal'},version:1,symbol:'600519',createdAt:'2025-01-01'},
          {id:'b',strategy:{name:'Signal'},version:2,symbol:'600519',createdAt:'2025-02-01'}],
    analyses:[{id:'c',prompt:'测试 123456789012345678901234 分析',symbol:'600519',createdAt:'2025-01-25'}]
  }
  const paths=q=>recordMatches(data,q).map(x=>x.path)
  assert.deepEqual(paths(''),['detail/b','report/c','detail/a'])
  assert.deepEqual(paths('  ６００５１９  signal   V2 '),['detail/b'])
  assert.deepEqual(paths('分析 600519'),['report/c'])
  assert.deepEqual(paths('000001'),[])
  assert.deepEqual(paths('v1'),['detail/a'])
  assert.deepEqual(paths('v20'),[])
  assert.deepEqual(recordMatches({runs:[],analyses:[]},'600519'),[])
  assert.equal(data.runs[0].id,'a')
})
