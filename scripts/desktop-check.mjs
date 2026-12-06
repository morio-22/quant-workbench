/** Run against a development Electron executable with an isolated, disposable profile. */
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {mkdir,mkdtemp,readFile,realpath,rm} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const require=createRequire(import.meta.url)
const {_electron}=require('playwright')
const executablePath=resolve(process.env.ELECTRON_PATH||require('electron'))
const cwd=fileURLToPath(new URL('../',import.meta.url))
const profile=await mkdtemp(join(tmpdir(),'quantlab-desktop-'))
const workspace=join(profile,'workspace')
const env={...process.env,ARCHIVE_DB:join(profile,'absent.sqlite'),DATA_DIR:workspace}
for(const key of ['MODEL_BASE_URL','MODEL_NAME','MODEL_API_KEY','TUSHARE_TOKEN','ELECTRON_RUN_AS_NODE'])delete env[key]
const fakeKey='desktop-check-only-invalid-credential'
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
  await page.locator('header .mode').waitFor()
  assert.deepEqual(await page.evaluate(()=>[
    location.protocol,location.host,typeof window.require,typeof window.process
  ]),['quantlab:','app','undefined','undefined'])
  return page
}

async function api(page,settings){
  const result=await page.evaluate(async input=>{
    const response=input
      ? await fetch('/api/settings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)})
      : await fetch('/api/state?mode=demo')
    const data=await response.json()
    if(!response.ok)throw Error(data.error||'Unexpected response '+response.status)
    return data
  },settings)
  assert.ok(!JSON.stringify(result).includes(fakeKey),'Returned a raw credential')
  return result
}

try{
  const page=await launch()
  await page.locator('html[lang="zh-CN"] header .mode.archive').waitFor()
  assert.match(await page.locator('.archive-welcome-note').innerText(),/market\.sqlite/)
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
  const encrypted=await readFile(join(workspace,'connections.enc'))
  assert.ok(encrypted.length>0)
  for(const encoding of ['utf8','utf16le'])assert.ok(!encrypted.includes(Buffer.from(fakeKey,encoding)))
  assert.equal(existsSync(join(workspace,'connections.env')),false)
  await desktop.close()
  desktop=undefined

  const reopened=await launch()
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
  assert.deepEqual(errors,[])
  console.log('PASS: Encrypted credentials, restart persistence, unchanged results and credential removal')
}finally{
  await desktop?.close()
  await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:250})
}
