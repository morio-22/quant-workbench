/** Exercise multi-symbol research with a disposable account and synthetic daily prices. */
import assert from 'node:assert/strict'
import {mkdir,mkdtemp,readFile,rm} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {registerTestSession} from './test-session.mjs'

for(const key of ['ARCHIVE_DB','MODEL_BASE_URL','MODEL_NAME','MODEL_API_KEY','TUSHARE_TOKEN'])delete process.env[key]
const {createApp}=await import('../server/app.mjs')
const {chromium}=createRequire(import.meta.url)('playwright')
const dataDir=await mkdtemp(join(tmpdir(),'quant-scan-'))
const desktop={width:1440,height:960}
const symbols=['600519','601012','601318','000001','002594']
const errors=[],runs=[],scans=[]
const direct=globalThis.fetch
let browser,server
try{
  globalThis.fetch=async()=>{
    errors.push('Unexpected provider request in demo mode')
    throw Error('This test has no external data sources')
  }
  server=await createApp({dataDir})
  await new Promise((resolve,reject)=>{
    server.once('error',reject)
    server.listen(0,'127.0.0.1',resolve)
  })
  const root='http://127.0.0.1:'+server.address().port
  browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||'chrome',headless:true})
  const page=await browser.newPage({viewport:desktop,locale:'zh-CN'})
  page.setDefaultTimeout(15000)
  page.on('pageerror',e=>errors.push(e.stack||e.message))
  await page.route('**/*',route=>{
    const req=route.request(),url=new URL(req.url())
    if(url.origin!==root){
      // Managed browser extensions may inject their own startup requests.
      if(url.hostname==='filtering.adblock360.com'&&['/config/settings-manager','/config/in-browser-notifications','/ab/set-current-domain'].includes(url.pathname))
        return route.fulfill({status:200,contentType:'application/json',body:'{}',headers:{'Access-Control-Allow-Origin':root,'Access-Control-Allow-Credentials':'true'}})
      errors.push('Unexpected external browser request')
      return route.abort()
    }
    if(req.method()==='POST'){
      if(url.pathname==='/api/run')runs.push(req.postDataJSON())
      if(url.pathname==='/api/scan')scans.push(req.postDataJSON())
    }
    return route.continue()
  })
  const el=selector=>page.locator(selector).first()
  const click=selector=>el(selector).click()
  const wait=selector=>el(selector).waitFor()
  const heading=name=>page.getByRole('heading',{name,exact:true}).first().waitFor()
  const settle=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
  const codes=()=>page.locator('#scan-rows tr[data-symbol]:visible').evaluateAll(rows=>rows.map(row=>row.dataset.symbol).sort())
  const field=name=>el('#editor [name="'+name+'"]')
  async function shot(name){
    if(!process.env.SCREENSHOT_DIR)return
    await mkdir(process.env.SCREENSHOT_DIR,{recursive:true})
    await settle()
    await page.screenshot({path:join(process.env.SCREENSHOT_DIR,'scan-'+name+'.png'),fullPage:true,animations:'disabled'})
  }
  async function saveWatchlist(button,count){
    const [res]=await Promise.all([
      page.waitForResponse(r=>r.url()===root+'/api/watchlist'&&r.request().method()==='POST'),
      click(button)
    ])
    assert.ok(res.ok(),'Failed to save watchlist')
    await page.waitForFunction(n=>document.querySelectorAll('[data-scan-remove]').length===n,count)
  }

  const privateGet=await registerTestSession(page,root)
  const state=async(mode='demo')=>(await privateGet('/api/state?mode='+mode)).json()
  await page.goto(root,{waitUntil:'commit'})
  await click('header .mode')
  await click('#dialog [data-mode="demo"]')
  await wait('header .mode.demo')
  await wait('#performance canvas')
  await click('nav [data-page="scan"]')
  await heading('信号扫描')
  await wait('#scan-panel [data-act="new"]')
  assert.equal((await state()).versions.length,0)
  await shot('empty')
  await click('#scan-panel [data-act="new"]')
  await wait('#editor')
  await field('symbol').fill('600519')
  await el('#prompt').fill('收盘价上穿20日均线时买入，跌破20日均线时卖出。')
  await click('[data-act="send"]')
  await wait('.response [data-act="result"]')
  const original=await state()
  assert.equal(original.versions.length,1)
  const version=original.versions[0]
  assert.equal(version.strategy.params.ma,20)
  await click('.response [data-act="scan-version"]')
  await wait('#scan-symbols')
  assert.equal(await el('#scan-version').inputValue(),version.id)
  const input=el('#scan-symbols')
  await input.fill('12345')
  if(await el('#scan-add').isEnabled())await click('#scan-add')
  assert.equal(await page.locator('[data-scan-remove]').count(),0)
  assert.deepEqual((await state()).watchlist,[])
  await input.fill(symbols.join(', '))
  await saveWatchlist('#scan-add',symbols.length)
  await saveWatchlist('[data-scan-remove="002594"]',symbols.length-1)
  assert.ok(!(await state()).watchlist.includes('002594'))
  await input.fill('002594')
  await saveWatchlist('#scan-add',symbols.length)
  await page.reload({waitUntil:'commit'})
  await wait('header .mode.demo')
  await wait('#scan-run')
  assert.equal(await page.locator('[data-scan-remove]').count(),symbols.length)
  assert.deepEqual((await state()).watchlist.sort(),[...symbols].sort())
  assert.deepEqual((await state('archive')).watchlist,[])
  assert.equal(scans.length,0)
  assert.equal(await el('#scan-start').inputValue(),version.start)
  assert.equal(await el('#scan-end').inputValue(),version.end)
  console.log('PASS: explicit demo, empty state, a user-authored rule, validation and source-specific watchlist persistence')

  await click('#scan-run')
  await wait('#scan-results')
  await wait('#scan-rows tr[data-symbol]')
  assert.deepEqual(await codes(),[...symbols].sort())
  assert.equal(scans[0].mode,'demo')
  assert.equal(scans[0].versionId,version.id)
  assert.deepEqual([...scans[0].symbols].sort(),[...symbols].sort())
  await click('.scan-rules summary')
  assert.match(await el('.scan-rules').innerText(),/ma = 20/)
  await click('.scan-rules summary')
  const [snapshot]=await Promise.all([page.waitForEvent('download'),click('#scan-export')])
  const report=JSON.parse(await readFile(await snapshot.path(),'utf8'))
  assert.equal(report.asOf,'2025-12-31')
  assert.deepEqual(report.strategy,version.strategy)
  assert.equal(report.versionId,version.id)
  assert.ok(report.rows.every(row=>row.hash.length===64))
  await shot('zh')
  // These two synthetic series cross MA20 in opposite directions on 2025-12-31.
  await click('[data-scan-filter="buy"]')
  assert.deepEqual(await codes(),['601012'])
  await click('[data-scan-filter="sell"]')
  assert.deepEqual(await codes(),['601318'])
  await click('[data-scan-filter="all"]')
  assert.deepEqual(await codes(),[...symbols].sort())
  await click('header [data-act="language"]')
  await heading('Signal scan')
  await wait('#scan-rows tr[data-symbol]')
  assert.deepEqual(await codes(),[...symbols].sort())
  await shot('en')
  await page.setViewportSize({width:390,height:844})
  await settle()
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390)
  await shot('mobile')
  await page.setViewportSize(desktop)
  await click('header [data-act="language"]')
  await heading('信号扫描')
  await click('[data-scan-filter="buy"]')
  await click('#scan-rows tr[data-symbol]:visible [data-scan-detail]')
  await wait('.scan-evidence')
  const hit=report.rows.find(row=>row.symbol==='601012')
  assert.ok(hit.previous.close<hit.previous.averages[20]&&hit.close>hit.averages[20])
  assert.match(await el('.scan-evidence').innerText(),/2025-12-30 → 2025-12-31/)
  await shot('evidence')
  await click('[data-scan-filter="all"]')
  const first=el('#scan-rows tr[data-symbol]:visible')
  const selected=await first.getAttribute('data-symbol')
  await first.locator('[data-scan-lab]').click()
  await wait('#editor')
  assert.equal(await field('symbol').inputValue(),selected)
  for(const key of ['buy','sell'])assert.equal(await field(key).inputValue(),version.strategy[key])
  assert.equal(await field('ma').inputValue(),'20')
  assert.equal(await field('start').inputValue(),version.start)
  assert.equal(await field('end').inputValue(),version.end)
  const after=await state()
  assert.deepEqual(after.versions,original.versions)
  assert.deepEqual(after.runs,original.runs)
  assert.equal(scans.length,1)
  assert.equal(runs.length,1)
  assert.equal(runs[0].mode,'demo')
  assert.equal(runs[0].planner,'local')
  await click('nav [data-page="home"]')
  await wait('#performance canvas')
  await el('#prompt').fill('扫描我的自选股')
  await click('[data-act="send"]')
  await wait('#scan-symbols')
  assert.equal(scans.length,1)
  assert.equal(runs.length,1)
  await el('#scan-end').fill('2025-12-28')
  await click('#scan-run')
  await wait('#scan-results .scan-caution')
  assert.match(await el('#scan-results .scan-caution').innerText(),/2025-12-26/)
  assert.equal(scans.length,2)
  assert.deepEqual(errors,[])
  console.log('PASS: explicit scans, holiday handling, deterministic signals, details, both languages, narrow layout and an unsaved lab copy without extra backtests')
}finally{
  globalThis.fetch=direct
  await browser?.close()
  if(server?.listening)await new Promise(resolve=>server.close(resolve))
  await rm(dataDir,{recursive:true,force:true})
}
