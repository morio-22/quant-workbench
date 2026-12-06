import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {createHash} from 'node:crypto'
import {mkdtempSync,readFileSync,writeFileSync,existsSync,readdirSync,rmSync,unlinkSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {Readable} from 'node:stream'
import {installArchive} from '../server/archive-install.mjs'

function fixture(t) {
  const dir=mkdtempSync(join(tmpdir(),'quantlab-archive-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const target=join(dir,'market.sqlite')
  const db=new DatabaseSync(target)
  try { db.exec("CREATE TABLE meta(value TEXT); INSERT INTO meta VALUES ('fixture')") }
  finally { db.close() }
  const data=readFileSync(target)
  unlinkSync(target)
  const source={bytes:data.length,sha256:createHash('sha256').update(data).digest('hex')}
  let opens=0,checks=0
  const options={
    target,source,consent:true,
    async openStream(){
      opens++
      return Readable.from([data.subarray(0,37),data.subarray(37)])
    },
    validate(file){
      checks++
      assert.equal(existsSync(target),false)
      const db=new DatabaseSync(file,{readOnly:true})
      try {return {available:db.prepare('SELECT value FROM meta').get().value==='fixture'}}
      finally {db.close()}
    }
  }
  return {options,target,source,data,files:()=>readdirSync(dir),counts:()=>[opens,checks]}
}

test('only literal consent allows a stream to be opened',async t=>{
  const {options,files,counts}=fixture(t)
  for(const consent of [undefined,false,'true',1,null]){
    await assert.rejects(installArchive({...options,consent}),{code:'CONSENT_REQUIRED'})
  }
  assert.deepEqual(counts(),[0,0])
  assert.deepEqual(files(),[])
})

test('untrusted metadata and unsafe target paths fail before any download',async t=>{
  const {options,source,counts,files}=fixture(t)
  for(const invalid of [null,{}, {local:true},{bytes:5},{bytes:0,local:true},
    {...source,bytes:1.5},{...source,bytes:512*1024*1024+1},{...source,sha256:'xyz'}]){
    await assert.rejects(installArchive({...options,source:invalid}),{code:'INVALID_SOURCE'})
  }
  await assert.rejects(installArchive({...options,target:'../market.sqlite'}),{code:'INVALID_TARGET'})
  assert.deepEqual(counts(),[0,0])
  assert.deepEqual(files(),[])
})

test('checks the streamed bytes before opening SQLite and publishes one complete file',async t=>{
  const {options,source,target,files,data,counts}=fixture(t)
  const progress=[]
  const info=await installArchive({...options,source:{sha256:source.sha256.toUpperCase()},
    onProgress:bytes=>progress.push(bytes)})
  assert.deepEqual(progress,[37,data.length])
  assert.deepEqual(info,{...source,available:true})
  assert.deepEqual(readFileSync(target),data)
  assert.deepEqual(files(),['market.sqlite'])
  await assert.rejects(installArchive(options),{code:'ALREADY_INSTALLED'})
  assert.deepEqual(counts(),[1,1])
})

test('an explicitly chosen local file can omit its hash and use a Web stream',async t=>{
  const {options,source,data}=fixture(t)
  const info=await installArchive({...options,source:{local:true,bytes:data.length},
    openStream:async()=>new ReadableStream({start(c){c.enqueue(new Uint8Array(data));c.close()}})})
  assert.deepEqual(info,{...source,available:true})
})

test('incomplete, excessive and corrupt transfers never reach SQLite',async t=>{
  const {options,source,counts,files}=fixture(t)
  for(const bytes of [source.bytes+1,source.bytes-1]){
    await assert.rejects(installArchive({...options,source:{...source,bytes}}),{code:'SIZE_MISMATCH'})
    assert.deepEqual(files(),[])
  }
  await assert.rejects(installArchive({...options,source:{...source,sha256:'0'.repeat(64)}}),{code:'HASH_MISMATCH'})
  assert.deepEqual(counts(),[3,0])
  assert.deepEqual(files(),[])
})

test('network and SQLite failures clean up the partial file without leaking provider details',async t=>{
  const {options,files}=fixture(t)
  async function* broken(){yield Buffer.from('partial');throw Error('private-fixture')}
  await assert.rejects(installArchive({...options,openStream:()=>broken()}),err=>
    err.code==='TRANSFER_FAILED'&&!err.message.includes('private-fixture'))
  for(const validate of [()=>({available:false}),async()=>{throw Error('invalid database')}]){
    await assert.rejects(installArchive({...options,validate}),{code:'INVALID_ARCHIVE'})
  }
  assert.deepEqual(files(),[])
})

test('cancellation before, during, and just after validation leaves no database',async t=>{
  const {options,files,counts}=fixture(t)
  const abort=new AbortController()
  abort.abort()
  await assert.rejects(installArchive({...options,signal:abort.signal}),{code:'CANCELLED'})
  assert.deepEqual(counts(),[0,0])
  const mid=new AbortController()
  await assert.rejects(installArchive({...options,signal:mid.signal,onProgress:()=>mid.abort()}),{code:'CANCELLED'})
  const late=new AbortController()
  await assert.rejects(installArchive({...options,signal:late.signal,validate:async()=>{
    late.abort()
    return {available:true}
  }}),{code:'CANCELLED'})
  assert.deepEqual(files(),[])
})

test('a concurrent winner is kept even if it appeared after the transfer started',async t=>{
  const {options,target,files}=fixture(t)
  await assert.rejects(installArchive({...options,validate:async()=>{
    writeFileSync(target,'other file',{flag:'wx'})
    return {available:true}
  }}),{code:'ALREADY_INSTALLED'})
  assert.equal(readFileSync(target,'utf8'),'other file')
  assert.deepEqual(files(),['market.sqlite'])
})
