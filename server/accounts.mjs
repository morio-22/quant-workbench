import {randomBytes,randomUUID,scrypt,timingSafeEqual} from 'node:crypto'
import {closeSync,lstatSync,mkdirSync,openSync} from 'node:fs'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {promisify} from 'node:util'

const derive=promisify(scrypt)
const parameters={N:32768,r:8,p:3,maxmem:64*1024*1024}
const ttl=12*60*60*1000,minute=60000
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
const fail=code=>{throw Object.assign(new Error(code),{code})}
function normalize(input){
  const email=typeof input?.email==='string'?input.email.trim().toLowerCase():''
  const [local,domain,...extra]=email.split('@')
  if(email.length>254||!local||!domain||extra.length||local.length>64||
     !/^[a-z0-9_+%-]+(?:\.[a-z0-9_+%-]+)*$/.test(local)||
     !domain.includes('.')||domain.split('.').some(label=>!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))){
    fail('EMAIL_INVALID')
  }
  const password=input.password
  if(typeof password!=='string'||!password.trim()||!password.isWellFormed()||password.length>256)fail('PASSWORD_INVALID')
  const length=Array.from(password).length
  if(length<8||length>128)fail('PASSWORD_INVALID')
  return {email,password}
}

// Accounts identify local workspaces. No email verification or external account service is involved.
export function accountStore(root,{now=Date.now}={}){
  mkdirSync(root,{recursive:true,mode:0o700})
  const file=join(root,'accounts.sqlite')
  try{closeSync(openSync(file,'wx',0o600))}catch(error){if(error.code!=='EEXIST')throw error}
  function use(fn){
    const stat=lstatSync(file)
    if(!stat.isFile()||stat.nlink!==1)fail('ACCOUNT_STORAGE')
    const db=new DatabaseSync(file,{allowExtension:false})
    try{
      db.exec('PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=2000;')
      return fn(db)
    }finally{db.close()}
  }
  use(db=>db.exec(`CREATE TABLE IF NOT EXISTS accounts(
    id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE,
    salt BLOB NOT NULL, digest BLOB NOT NULL
  ) STRICT`))

  const sessions=new Map(),failures=new Map(),starts=[]
  const dummySalt=randomBytes(16),dummyDigest=randomBytes(32)
  let inFlight=0
  function admit(email,registration){
    const time=now()
    while(starts.length&&starts[0]<=time-minute)starts.shift()
    for(const [key,counter] of failures)if(counter.until<=time)failures.delete(key)
    for(const [token,account] of sessions)if(account.expires<=time)sessions.delete(token)
    if(inFlight>=2||starts.length>=30||(!registration&&failures.get(email)?.count>=5))fail('RATE_LIMIT')
    starts.push(time)
    inFlight++
  }
  async function authenticate(input,registration){
    const {email,password}=normalize(input)
    admit(email,registration)
    try{
      let id
      if(registration){
        id=randomUUID()
        const salt=randomBytes(16)
        const digest=await derive(password,salt,32,parameters)
        // The unique constraint handles simultaneous registrations atomically.
        const result=use(db=>db.prepare('INSERT INTO accounts(id,email,salt,digest) VALUES(?,?,?,?) ON CONFLICT(email) DO NOTHING')
          .run(id,email,salt,digest))
        if(!result.changes)fail('EMAIL_EXISTS')
      }else{
        const record=use(db=>db.prepare('SELECT id,salt,digest FROM accounts WHERE email=?').get(email))
        // Use the same KDF path for unknown addresses. Never accept a stored ID as a path.
        const digest=await derive(password,record?.salt??dummySalt,32,parameters)
        const expected=record?.digest??dummyDigest
        if(expected.length!==digest.length||!timingSafeEqual(expected,digest)||!record||!uuid.test(record.id)){
          const count=(failures.get(email)?.count??0)+1
          failures.set(email,{count,until:now()+minute})
          fail('LOGIN_FAILED')
        }
        id=record.id
      }
      failures.delete(email)
      const token=randomBytes(32).toString('base64url')
      sessions.set(token,{email,id,expires:now()+ttl})
      return {token,email,id}
    }finally{inFlight--}
  }
  return {
    register:input=>authenticate(input,true),
    login:input=>authenticate(input,false),
    session(token){
      const user=sessions.get(token)
      if(!user)return null
      if(user.expires<=now()){sessions.delete(token);return null}
      return {email:user.email,id:user.id}
    },
    logout(token){sessions.delete(token)}
  }
}
