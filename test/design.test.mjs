import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'

test('workspace assets and chart palette keep the indigo theme free of green accents',()=>{
  const publicDir=new URL('../public/',import.meta.url)
  const unexpected=new Set()
  for(const file of readdirSync(publicDir).filter(x=>/\.(css|svg|js)$/.test(x))){
    const content=readFileSync(new URL(file,publicDir),'utf8')
    for(const [value,hex] of content.matchAll(/#([0-9a-f]{6})(?:[0-9a-f]{2})?\b/gi)){
      const [r,g,b]=hex.match(/../g).map(x=>parseInt(x,16))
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
