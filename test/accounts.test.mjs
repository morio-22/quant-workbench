import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {DatabaseSync} from 'node:sqlite'
import {accountStore} from '../server/accounts.mjs'

const credentials={email:'Learner+1@example.com',password:'demo-local-learner-128'}
function profile(t){
  const root=mkdtempSync(join(tmpdir(),'quantlab-accounts-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  let time=1700000000000
  const open=()=>accountStore(root,{now:()=>time})
  return {root,open,advance:ms=>{time+=ms}}
}

test('Local identities persist across launches, sessions do not and registration never claims legacy data',async t=>{
  const {root,open}=profile(t)
  writeFileSync(join(root,'connections.env'),'OLD_CONFIGURATION')
  writeFileSync(join(root,'run-old.json'),'{}')
  const accounts=open()
  const user=await accounts.register({...credentials,email:'  Learner+1@Example.COM  '})
  assert.equal(user.email,'learner+1@example.com')
  assert.match(user.id,/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/)
  assert.equal(Buffer.from(user.token,'base64url').length,32)
  assert.deepEqual(accounts.session(user.token),{email:user.email,id:user.id})
  assert.deepEqual(Object.keys(user).sort(),['email','id','token'])
  assert.equal(accounts.session(undefined),null)
  assert.equal(accounts.session(''),null)
  assert.equal(accounts.session(user.id),null)
  assert.equal(accounts.session(user.token+'a'),null)
  assert.deepEqual(readdirSync(root).sort(),['accounts.sqlite','connections.env','run-old.json'])
  assert.equal(readFileSync(join(root,'connections.env'),'utf8'),'OLD_CONFIGURATION')
  const reopened=open()
  assert.equal(reopened.session(user.token),null)
  const login=await reopened.login(credentials)
  assert.equal(login.id,user.id)
  assert.notEqual(login.token,user.token)
  reopened.logout(login.token)
  assert.equal(reopened.session(login.token),null)
})

test('Passwords and tokens are not stored as plain text. Each user has a distinct salt and verifier',async t=>{
  const {root,open}=profile(t)
  const accounts=open()
  const a=await accounts.register(credentials)
  const b=await accounts.register({...credentials,email:'another@example.com'})
  assert.notEqual(a.id,b.id)
  assert.notEqual(a.token,b.token)
  const file=join(root,'accounts.sqlite'),raw=readFileSync(file)
  for(const value of [a.token,b.token,credentials.password])assert.equal(raw.includes(value),false)
  const db=new DatabaseSync(file,{readOnly:true})
  try{
    const rows=db.prepare('SELECT salt,digest FROM accounts').all()
    assert.equal(rows.length,2)
    assert.ok(rows[0].salt.length>=16)
    assert.ok(rows[0].digest.length>=32)
    assert.notDeepEqual(rows[0].salt,rows[1].salt)
    assert.notDeepEqual(rows[0].digest,rows[1].digest)
  }finally{db.close()}
})

test('Input validation, normalized duplicates, uniform login rejection and 12-hour expiry',async t=>{
  const {open,advance}=profile(t),accounts=open()
  for(const email of [null,'local','..@a.com','mail@example','name @example.com','x@-invalid.test','x@example..com','../admin@example.com','a'.repeat(65)+'@test.org']){
    await assert.rejects(accounts.register({...credentials,email}),{code:'EMAIL_INVALID'})
  }
  for(const password of [null,12345678,'pass123',' '.repeat(8),'a'.repeat(129)]){
    await assert.rejects(accounts.register({...credentials,password}),{code:'PASSWORD_INVALID'})
  }
  const user=await accounts.register(credentials)
  await assert.rejects(accounts.register({...credentials,email:credentials.email.toUpperCase()}),{code:'EMAIL_EXISTS'})
  await assert.rejects(accounts.login({...credentials,password:'wrong-pass'}),{code:'LOGIN_FAILED'})
  await assert.rejects(accounts.login({...credentials,email:'absent@example.org'}),{code:'LOGIN_FAILED'})
  advance(12*60*60*1000-1)
  assert.equal(accounts.session(user.token).id,user.id)
  advance(1)
  assert.equal(accounts.session(user.token),null)
})

test('Login retries are throttled by normalized identity and recover after the cooldown',async t=>{
  const {open,advance}=profile(t),accounts=open()
  const user=await accounts.register(credentials)
  for(let i=0;i<5;i++){
    await assert.rejects(accounts.login({...credentials,password:'incorrect'}),{code:'LOGIN_FAILED'})
  }
  await assert.rejects(accounts.login({...credentials,email:credentials.email.toUpperCase()}),{code:'RATE_LIMIT'})
  advance(60001)
  assert.equal((await accounts.login(credentials)).id,user.id)
})

test('Concurrent registration cannot duplicate identities or flood the hash queue',async t=>{
  const {open}=profile(t),accounts=open()
  const requests=[credentials,credentials,...Array.from({length:8},(_,i)=>({...credentials,email:'flood'+i+'@example.com'}))]
  const results=await Promise.allSettled(requests.map(input=>accounts.register(input)))
  assert.equal(results.filter(x=>x.status==='fulfilled').length,1)
  assert.equal(results.filter(x=>x.reason?.code==='EMAIL_EXISTS').length,1)
  assert.equal(results.filter(x=>x.reason?.code==='RATE_LIMIT').length,8)
})

test('A modified identity cannot escape its profile root via a stored path',async t=>{
  const {root,open}=profile(t)
  const accounts=open()
  await accounts.register(credentials)
  const db=new DatabaseSync(join(root,'accounts.sqlite'))
  try{db.prepare('UPDATE accounts SET id=?').run('../previous-workspace')}finally{db.close()}
  await assert.rejects(accounts.login(credentials),{code:'LOGIN_FAILED'})
})
