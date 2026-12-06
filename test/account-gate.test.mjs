import test from 'node:test'
import {Readable} from 'node:stream'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,rm,writeFile,readdir} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createHash} from 'node:crypto'
import {fixtureArchive} from '../scripts/archive-fixture.mjs'
import {desktopHandler} from '../desktop/protocol.mjs'

const identity={email:'alice@example.test',password:'a long test password'}
async function fixture(t){
 const dataDir=await mkdtemp(join(tmpdir(),'ql-gate-'))
 t.after(()=>rm(dataDir,{recursive:true,force:true}))
 await writeFile(join(dataDir,'connections.env'),'TUSHARE_TOKEN=legacy')
 const file=join(dataDir,'fixture.sqlite')
 fixtureArchive(file)
 const bytes=await readFile(file)
 const sha256=createHash('sha256').update(bytes).digest('hex')
 let opens=0
 const request=desktopHandler({dataDir,openURL:async()=>{opens++;return Readable.from([bytes])}})
 const send=async(path,post,token,headers={})=>request(new Request('quantlab://app/api/'+path,{
   method:post?'POST':'GET',headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{}),...headers},
   body:post?(Buffer.isBuffer(post)?post:JSON.stringify(post)):undefined
 }))
 const api=async(...args)=>(await send(...args)).json()
 return {send,api,dataDir,sha256,bytes,opens:()=>opens}
}
test('Login protects history, prices, credentials, runs, versions, and installation. Logout revokes access.',async t=>{
 const {send,api,opens}=await fixture(t)
 for(const url of ['state?mode=demo','bars','archive/search','run/abc','settings','run','version','archive/download','archive/import','validate']){
   assert.equal((await send(url,['state?mode=demo','bars','archive/search','run/abc'].includes(url)?null:{consent:true})).status,401,url)
 }
 const a=await api('account/register',identity)
 assert.ok(a.token && a.id)
 assert.equal((await api('state?mode=archive',null,a.token)).config.market,false)
 assert.equal((await api('state?mode=archive',null,a.token)).archive.available,false)
 assert.equal((await api('account',null,a.token)).email,identity.email)
 assert.equal((await api('account/logout',{},a.token)).ok,true)
 assert.equal((await send('state?mode=demo',null,a.token)).status,401)
 assert.equal((await api('account/login',{...identity,password:'incorrect'})).code,'LOGIN_FAILED')
 assert.equal((await api('account/login',identity)).id,a.id)
 assert.equal(opens(),0)
})
test('No network before consent, verified file persists for its owner only, no signed URL in responses',async t=>{
 const {api,send,opens,sha256,dataDir}=await fixture(t)
 const a=await api('account/register',identity)
 const b=await api('account/register',{...identity,email:'bob@example.test'})
 const input={url:'https://example.com/private.sqlite?token=do-not-store',sha256}
 for(const consent of [false,undefined,'true',1]){
   assert.equal((await api('archive/download',{...input,consent},a.token)).code,'CONSENT_REQUIRED')
 }
 assert.equal(opens(),0)
 const out=await (await send('archive/download',{...input,consent:true},a.token)).text()
 assert.equal(opens(),1)
 assert.doesNotMatch(out,/do-not-store/)
 assert.equal(JSON.parse(out.trim().split('\n').at(-1)).type,'done',out)
 assert.equal((await api('state?mode=archive',null,a.token)).archive.available,true)
 assert.equal((await api('state?mode=archive',null,b.token)).archive.available,false)
 assert.ok((await readdir(join(dataDir,'profiles',a.id))).includes('market.sqlite'))
 assert.equal((await api('archive/search?q=600519',null,a.token)).total,1)
 const scope='bars?mode=archive&symbol=600519&start=2024-01-02&end=2024-01-03'
 assert.equal((await api(scope,null,a.token)).bars.length,2)
 assert.equal((await send(scope,null,b.token)).status,400)
 await api('settings',{kind:'market',action:'save',key:'synthetic-only'},a.token)
 assert.equal((await api('state?mode=demo',null,b.token)).config.market,false)
 assert.equal((await api('state?mode=demo',null,a.token)).config.market,true)
 const again=await send('archive/download',{...input,consent:true},a.token)
 assert.match(await again.text(),/ALREADY_INSTALLED/)
 assert.equal(opens(),1)
})
test('Local binary upload requires explicit consent and passes SQLite validation before use',async t=>{
 const {api,send,bytes,opens}=await fixture(t)
 const {token}=await api('account/register',identity)
 const headers={'content-type':'application/octet-stream','x-archive-size':String(bytes.length)}
 assert.equal((await api('archive/import',bytes,token,headers)).code,'CONSENT_REQUIRED')
 headers['x-archive-consent']='yes'
 assert.match(await (await send('archive/import',Buffer.alloc(bytes.length),token,headers)).text(),/INVALID_ARCHIVE/)
 assert.equal((await api('state?mode=archive',null,token)).archive.available,false)
 assert.match(await (await send('archive/import',bytes,token,headers)).text(),/"type":"done"/)
 assert.equal((await api('state?mode=archive',null,token)).archive.available,true)
 assert.equal(opens(),0)
})
