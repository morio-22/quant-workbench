/** Run against a development Electron executable with an isolated, disposable profile. */
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {existsSync} from 'node:fs'
import {mkdir,mkdtemp,readFile,realpath,rm} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {fixtureArchive} from './archive-fixture.mjs'

const require=createRequire(import.meta.url)
const {_electron}=require('playwright')
const executablePath=resolve(process.env.ELECTRON_PATH||require('electron'))
const cwd=fileURLToPath(new URL('../',import.meta.url))
const profile=await mkdtemp(join(tmpdir(),'quantlab-desktop-'))
const workspace=join(profile,'workspace')
const env={...process.env,ARCHIVE_DB:join(profile,'absent.sqlite'),DATA_DIR:workspace}
for(const key of ['MODEL_BASE_URL','MODEL_NAME','MODEL_API_KEY','TUSHARE_TOKEN','ELECTRON_RUN_AS_NODE'])delete env[key]
const fakeKey='desktop-check-only-invalid-credential'
const email='desktop-check@example.invalid',password=randomUUID()
const errors=[]
let desktop

async function launch(){
  desktop=await _electron.launch({
    executablePath,cwd,env,
    args:[join(cwd,'desktop','main.mjs'),'--user-data-dir='+profile]
  })
  const actual=await desktop.evaluate(({app})=>app.getPath('userData'))
  assert.equal(await realpath(actual),await realpath(profile),'Refusing to use a non-test profile')
  const page=await desktop.firstWindow()
  page.setDefaultTimeout(15000)
  page.on('pageerror',err=>errors.push(err.message))
  await page.locator('#access-email').waitFor()
  assert.equal(await page.locator('header .mode').count(),0)
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('quantSession')),null)
  assert.equal(await page.evaluate(async()=>(await fetch('/api/state?mode=demo')).status),401)
  assert.deepEqual(await page.evaluate(()=>[
    location.protocol,location.host,typeof window.require,typeof window.process
  ]),['quantlab:','app','undefined','undefined'])
  return page
}

async function api(page,settings,path='/api/state?mode=demo'){
  const result=await page.evaluate(async({input,path})=>{
    if(!sessionStorage.quantSession)throw Error('Missing local session')
    const headers={Authorization:'Bearer '+sessionStorage.quantSession}
    const response=input
      ? await fetch('/api/settings',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(input)})
      : await fetch(path,{headers})
    const data=await response.json()
    if(!response.ok)throw Error(data.error||'Unexpected response '+response.status)
    return data
  },{input:settings,path})
  assert.ok(!JSON.stringify(result).includes(fakeKey),'Returned a raw credential')
  return result
}

async function authenticate(page,register){
  if(register)await page.locator('#access-toggle').click()
  await page.locator('#access-email').fill(email)
  await page.locator('#access-password').fill(password)
  if(register)await page.locator('#access-confirm').fill(password)
  await page.locator('#access-submit').click()
  await page.locator('#archive-skip').waitFor()
  assert.equal(await page.locator('#archive-consent').isChecked(),false)
  assert.equal(await page.locator('#archive-submit').isDisabled(),true)
  const account=await api(page,null,'/api/account')
  assert.equal(account.email,email)
  assert.match(account.id,/^[a-f0-9-]{36}$/)
  await page.locator('#archive-skip').click()
  await page.locator('header .mode').waitFor()
  assert.equal((await api(page)).archive.available,false)
  return account.id
}

try{
  const page=await launch()
  await page.locator('html[lang="zh-CN"] #access-email').waitFor()
  const accountId=await authenticate(page,true)
  const accountDir=join(workspace,'profiles',accountId)
  await page.locator('#account-toggle .avatar').click()
  await page.locator('#account-menu #logout').waitFor()
  assert.equal((await api(page,null,'/api/account')).id,accountId)
  await page.keyboard.press('Escape')
  await page.locator('#account-menu').waitFor({state:'hidden'})
  assert.equal(await page.locator('#account-toggle').getAttribute('aria-expanded'),'false')
  assert.equal((await api(page,null,'/api/account')).id,accountId)
  console.log('PASS: Selecting the avatar and dismissing account options preserves the session')
  console.log('PASS: Registration, mandatory login, unauthenticated API denial and opt-in archive prompt')
  await page.locator('html[lang="zh-CN"] header .mode.archive').waitFor()
  const initial=await api(page)
  assert.equal(initial.archive.available,false)
  assert.equal(initial.config.model,false)
  assert.equal(initial.config.market,false)
  assert.deepEqual(initial.runs,[])
  await page.locator('[data-act="demo"]').click()
  await page.locator('header .mode.demo').waitFor()
  await page.locator('header [data-act="language"]').click()
  await page.locator('html[lang="en"] #performance canvas').waitFor()
  console.log('PASS: Private protocol, isolated renderer, explicit demo and English language switch')

  await page.locator('[data-act="new"]').first().click()
  await page.locator('#editor [name="symbol"]').fill('600519')
  await page.locator('#prompt').fill('Buy when the close crosses above the 20-day moving average and sell when it crosses below.')
  await page.locator('[data-act="send"]').click()
  await page.locator('.response [data-act="result"]').click()
  await page.locator('#returns canvas').waitFor()
  const {runs}=await api(page)
  assert.equal(runs.length,1)
  const [run]=runs
  assert.equal(run.mode,'demo')
  assert.equal(run.planner,'local')
  assert.equal(run.status,'done')
  assert.ok(run.metrics.tradeCount>0)
  await page.getByRole('button',{name:'Trades',exact:true}).click()
  const trades=page.locator('.trades tbody [data-act="trade"]')
  await trades.first().waitFor()
  assert.equal(await trades.count(),run.metrics.tradeCount)
  async function exported(action){
    const file=join(profile,'export.'+action)
    // Use the native Electron event and a disposable destination instead of the OS save dialog.
    await desktop.evaluate(({session},file)=>{
      globalThis.pendingExport=new Promise(resolve=>{
        const timeout=setTimeout(()=>resolve({status:'timeout'}),12000)
        session.defaultSession.once('will-download',(event,item)=>{
          clearTimeout(timeout)
          const name=item.getFilename()
          if(event.defaultPrevented){resolve({status:'blocked',name,source:item.getURL().split('/').slice(0,3).join('/')});return}
          item.setSavePath(file)
          item.once('done',(_event,status)=>resolve({status,name}))
        })
      })
    },file)
    await page.locator('[data-act="'+action+'"]').click()
    const saved=await desktop.evaluate(()=>globalThis.pendingExport)
    assert.deepEqual(saved,{status:'completed',name:'QuantLab-'+run.id+'.'+action})
    return readFile(file,'utf8')
  }
  assert.equal((await exported('csv')).trim().split(/\r?\n/).length,run.metrics.tradeCount+1)
  await page.getByRole('button',{name:'Data & logs',exact:true}).click()
  assert.equal(JSON.parse(await exported('json')).id,run.id)
  console.log('PASS: Trade CSV and backtest snapshot downloads')
  await page.getByRole('button',{name:'NAV & drawdown',exact:true}).click()
  await page.locator('#nav canvas').waitFor()
  await page.locator('#drawdown canvas').waitFor()
  if(process.env.SCREENSHOT_DIR){
    await mkdir(process.env.SCREENSHOT_DIR,{recursive:true})
    await page.screenshot({path:join(process.env.SCREENSHOT_DIR,'desktop-drawdown.png'),fullPage:true,animations:'disabled'})
  }
  console.log('PASS: English backtest, simulated fills, strategy NAV and drawdown')

  const saved=await api(page,{kind:'model',action:'save',baseUrl:'https://example.invalid/v1',model:'desktop-fixture',key:fakeKey})
  assert.equal(saved.config.model,true)
  const encrypted=await readFile(join(accountDir,'connections.enc'))
  assert.ok(encrypted.length>0)
  for(const encoding of ['utf8','utf16le'])assert.ok(!encrypted.includes(Buffer.from(fakeKey,encoding)))
  assert.equal(existsSync(join(workspace,'connections.env')),false)
  assert.equal(existsSync(join(accountDir,'connections.env')),false)
  await desktop.close()
  desktop=undefined

  const reopened=await launch()
  assert.equal(await authenticate(reopened,false),accountId)
  await reopened.locator('html[lang="en"] header .mode.demo').waitFor()
  await reopened.locator('#performance canvas').waitFor()
  const restored=await api(reopened)
  assert.deepEqual(restored.runs.map(r=>r.id),[run.id])
  assert.deepEqual(restored.runs[0].metrics,run.metrics)
  assert.equal(restored.config.model,true)
  assert.equal(restored.config.modelName,'desktop-fixture')
  assert.equal((await api(reopened,{kind:'model',action:'clear'})).config.model,false)
  assert.equal((await api(reopened)).config.model,false)
  assert.equal(existsSync(join(workspace,'connections.env')),false)
  assert.equal(existsSync(join(accountDir,'connections.env')),false)
  console.log('PASS: Encrypted credentials, restart persistence, unchanged results and credential removal')

  const fixture=join(profile,'synthetic.sqlite')
  fixtureArchive(fixture)
  await reopened.locator('#open-archive').click()
  await reopened.locator('#archive-import-tab').click()
  await reopened.locator('#archive-file').setInputFiles(fixture)
  assert.equal(await reopened.locator('#archive-consent').isChecked(),false)
  assert.equal(await reopened.locator('#archive-submit').isDisabled(),true)
  assert.equal((await api(reopened,null,'/api/state?mode=archive')).archive.available,false)
  await reopened.locator('#archive-consent').check()
  await reopened.locator('#archive-submit').click()
  await reopened.waitForFunction(async()=>{
    if(!sessionStorage.quantSession)return false
    const response=await fetch('/api/state?mode=archive',{headers:{Authorization:'Bearer '+sessionStorage.quantSession}})
    return response.ok&&(await response.json()).archive.available
  },null,{polling:250})
  const {archive}=await api(reopened,null,'/api/state?mode=archive')
  assert.equal(archive.source,'Synthetic test fixture')
  assert.equal(archive.rowCount,2)
  assert.deepEqual(errors,[])
  console.log('PASS: Local fixture was installed only after explicit consent')
}finally{
  await desktop?.close()
  await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:250})
}
