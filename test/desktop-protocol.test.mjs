import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {desktopHandler,internalURL} from '../desktop/protocol.mjs'

const root='quantlab://app'
const make=(path,body)=>new Request(root+path,body?{
  method:'POST',headers:{origin:root,'content-type':'application/json'},body:JSON.stringify(body)
}:undefined)
async function workspace(t){
  const dataDir=await mkdtemp(join(tmpdir(),'quantlab-protocol-'))
  t.after(()=>rm(dataDir,{recursive:true,force:true}))
  const handle=desktopHandler({dataDir})
  const {token}=await (await handle(make('/api/account/register',{email:'test@example.test',password:'a good password'}))).json()
  return req=>{req.headers.set('authorization','Bearer '+token);return handle(req)}
}
test('Desktop rejects external locations, foreign origins and unexpected methods',async t=>{
  const handle=await workspace(t)
  for(const bad of ['file:///app/index.html','https://app/','quantlab://app.attacker/','quantlab://user@app/','quantlab://app:1234/','quantlab://app.evil/?q=1','not a URL']){
    assert.equal(internalURL(bad),false,bad)
  }
  assert.ok(internalURL(root+'/#home'))
  for(const req of [new Request('https://app/api/state?mode=demo'),new Request(root+'/api/state?mode=demo',{headers:{origin:'https://other.invalid'}}),new Request(root+'/',{method:'DELETE'})]){
    assert.equal((await handle(req)).status,403)
  }
  for(const path of ['/server/app.mjs','/.env','/connections.enc','/../data/market.sqlite','/desktop/main.mjs','//outside.invalid/']){
    assert.equal((await handle(make(path))).status,404,path)
  }
})
test('Desktop serves the same protected HTML, scripts and bounded JSON requests without listening',async t=>{
  const handle=await workspace(t)
  const page=await handle(make('/'))
  assert.equal(page.status,200)
  assert.match(page.headers.get('content-security-policy'),/frame-ancestors 'none'/)
  assert.match(await page.text(),/id="app"/)
  assert.match((await handle(make('/app.js'))).headers.get('content-type'),/javascript/)
  assert.equal((await handle(make('/api/validate',{text:'X'.repeat(65537)}))).status,400)
  const state=await (await handle(make('/api/state?mode=demo'))).json()
  assert.equal(state.mode,'demo')
  assert.deepEqual(state.runs,[])
})
test('Desktop streams demo research and retains results within its own profile',async t=>{
  const handle=await workspace(t)
  const state=()=>handle(make('/api/state?mode=demo')).then(r=>r.json())
  const body={mode:'demo',planner:'local',symbol:'600519',start:'2024-01-01',end:'2025-12-31',prompt:'Analyze the price trend and maximum drawdown.'}
  const response=await handle(make('/api/run',body))
  assert.match(response.headers.get('content-type'),/ndjson/)
  const events=(await response.text()).trim().split('\n').map(line=>JSON.parse(line))
  assert.ok(events.length>1)
  assert.equal(events.at(-1).type,'analysis',events.at(-1).error)
  assert.equal((await state()).analyses[0].id,events.at(-1).analysis.id)
  const other=await workspace(t)
  assert.deepEqual((await (await other(make('/api/state?mode=demo'))).json()).analyses,[])
})
