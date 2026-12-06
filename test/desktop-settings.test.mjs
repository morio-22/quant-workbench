import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {randomUUID} from 'node:crypto'
import {settingsStore} from '../server/settings.mjs'

const modelDraft={baseUrl:'https://desktop.invalid/v1',model:'fixture',key:'fixture-model-secret'}
const marketDraft={key:'fixture-market-secret'}
const save={action:'save',kind:'both',modelDraft,marketDraft}
const empty={MODEL_BASE_URL:'',MODEL_NAME:'',MODEL_API_KEY:'',TUSHARE_TOKEN:''}

function workspace(t){
  const dir=mkdtempSync(join(tmpdir(),'quant-desktop-settings-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  // The fake OS vault gives ciphertext an opaque handle, with no real credentials.
  const vault=new Map()
  const adapter={
    isEncryptionAvailable:()=>true,
    encryptString(text){
      const handle=randomUUID()
      vault.set(handle,text)
      return Buffer.from(handle)
    },
    decryptString(data){
      assert.ok(Buffer.isBuffer(data))
      if(!vault.has(data.toString()))throw Error(marketDraft.key)
      return vault.get(data.toString())
    }
  }
  return {dir,file:join(dir,'connections.enc'),adapter,open:()=>settingsStore(dir,adapter)}
}

test('desktop saves one opaque payload, reopens it and clears each service independently',async t=>{
  const {dir,file,open}=workspace(t)
  const result=await open().handle(save)
  assert.deepEqual(result.config,{model:true,market:true,baseUrl:modelDraft.baseUrl,modelName:modelDraft.model})
  assert.deepEqual(readdirSync(dir),['connections.enc'])
  for(const secret of [modelDraft.key,marketDraft.key]){
    assert.ok(!readFileSync(file).includes(secret))
    assert.ok(!JSON.stringify(result).includes(secret))
  }
  const reopened=open()
  assert.equal(reopened.env().MODEL_API_KEY,modelDraft.key)
  assert.equal(reopened.env().TUSHARE_TOKEN,marketDraft.key)
  await reopened.handle({action:'clear',kind:'model'})
  assert.deepEqual(open().env(),{...empty,TUSHARE_TOKEN:marketDraft.key})
  await open().handle({action:'clear',kind:'market'})
  assert.deepEqual(open().env(),empty)
})

test('desktop ignores inherited credentials and plaintext web settings, even after clearing',async t=>{
  const {dir,open}=workspace(t)
  for(const key of Object.keys(empty)){
    const before=process.env[key]
    process.env[key]='fixture-inherited'
    t.after(()=>{if(before===undefined)delete process.env[key];else process.env[key]=before})
  }
  const plaintext="MODEL_API_KEY='fixture-plaintext'\n"
  for(const name of ['connections.env','.env'])writeFileSync(join(dir,name),plaintext)
  assert.deepEqual(open().env(),empty)
  await open().handle({action:'save',kind:'market',...marketDraft})
  await open().handle({action:'clear',kind:'market'})
  assert.deepEqual(open().env(),empty)
  for(const name of ['connections.env','.env'])assert.equal(readFileSync(join(dir,name),'utf8'),plaintext)
})

test('unavailable system encryption never creates a plaintext file or silently downgrades',async t=>{
  const {dir,adapter,open}=workspace(t)
  adapter.isEncryptionAvailable=()=>false
  const store=open()
  await assert.rejects(store.handle(save),/加密/)
  assert.deepEqual(store.env(),empty)
  assert.deepEqual(readdirSync(dir),[])
})

test('failed encryption preserves both the prior file and the active credentials',async t=>{
  const {dir,file,adapter,open}=workspace(t)
  const store=open()
  await store.handle(save)
  const prior=readFileSync(file)
  adapter.encryptString=()=>{throw Error(modelDraft.key)}
  await assert.rejects(store.handle({action:'clear',kind:'model'}),error=>
    /加密/.test(error.message)&&!error.message.includes(modelDraft.key))
  assert.equal(store.env().MODEL_API_KEY,modelDraft.key)
  assert.deepEqual(readFileSync(file),prior)
  assert.deepEqual(readdirSync(dir),['connections.enc'])
  assert.deepEqual(open().env(),store.env())
})

test('decryption failures surface a safe error without changing the encrypted file',async t=>{
  const {file,adapter,open}=workspace(t)
  await open().handle(save)
  const prior=readFileSync(file)
  adapter.isEncryptionAvailable=()=>false
  assert.throws(open,/解密/)
  adapter.isEncryptionAvailable=()=>true
  writeFileSync(file,'corrupted')
  assert.throws(open,error=>/解密/.test(error.message)&&!error.message.includes(marketDraft.key))
  assert.equal(readFileSync(file,'utf8'),'corrupted')
  writeFileSync(file,prior)
  assert.equal(open().env().TUSHARE_TOKEN,marketDraft.key)
})
