import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {mkdir,mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {registerTestSession} from './test-session.mjs'
import {createApp} from '../server/app.mjs'
const {chromium}=createRequire(import.meta.url)('playwright')
const dir=await mkdtemp(join(tmpdir(),'quant-skills-'))
let server,browser
const errors=[]
const requests=[]
const original=globalThis.fetch
try{
  globalThis.fetch=async()=>{errors.push('Unexpected provider request');throw Error('No network')}
  server=await createApp({dataDir:dir})
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)})
  const root='http://127.0.0.1:'+server.address().port
  browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||'chrome',headless:true})
  const page=await browser.newPage({viewport:{width:1440,height:990},locale:'zh-CN'})
  page.setDefaultTimeout(9000)
  page.on('pageerror',err=>errors.push(err.message))
  await page.route('**/*',route=>{
    if(new URL(route.request().url()).origin===root){
      if(route.request().url()===root+'/api/run')requests.push(route.request().postDataJSON())
      return route.continue()
    }
    const url=new URL(route.request().url())
    // Managed extensions can inject their own startup requests. Never forward them.
    if(url.hostname==='filtering.adblock360.com'&&['/config/settings-manager','/config/in-browser-notifications','/ab/set-current-domain'].includes(url.pathname))
      return route.fulfill({status:200,contentType:'application/json',body:'{}',headers:{'Access-Control-Allow-Origin':root,'Access-Control-Allow-Credentials':'true'}})
    errors.push('Unexpected external browser request')
    return route.abort()
  })
  const el=sel=>page.locator(sel).first()
  const click=sel=>el(sel).click()
  const wait=sel=>el(sel).waitFor()
  async function shot(name){
    if(!process.env.SCREENSHOT_DIR)return
    await mkdir(process.env.SCREENSHOT_DIR,{recursive:true})
    await page.screenshot({path:join(process.env.SCREENSHOT_DIR,'skills-'+name+'.png'),fullPage:true,animations:'disabled'})
  }
  const get=await registerTestSession(page,root)
  const state=async()=>(await get('/api/state?mode=demo')).json()
  await page.goto(root,{waitUntil:'commit'})
  await click('header .mode')
  await click('#dialog [data-mode="demo"]')
  await wait('header .mode.demo')
  await click('nav [data-page="skills"]')
  await wait('#skills-panel [data-act="new"]')
  await shot('empty')
  await click('#skills-panel [data-act="new"]')
  async function ask(text){
    await el('#prompt').fill(text)
    await click('[data-act="send"]')
  }
  await ask('收盘价上穿20日均线时买入，跌破20日均线时卖出。')
  await wait('.response [data-act="result"]')
  await ask('检查一下这条策略稳不稳定')
  await click('.chat [data-act="skill-report"]')
  await wait('.sk-evidence')
  const book=(await state()).skills
  assert.equal(book.recent.length,1)
  assert.equal(book.recent[0].trigger,'chat')
  assert.equal(await page.locator('.sk-evidence tbody tr').count(),4)
  await shot('report')
  await page.reload()
  await wait('.sk-evidence')
  const [d]=await Promise.all([page.waitForEvent('download'),click('[data-skill="export"]')])
  assert.match(d.suggestedFilename(),/skill-report-.+\.json$/)
  await click('nav [data-page="skills"]')
  await wait('[data-skill="create"]')
  await shot('library')
  await click('[data-skill="create"]')
  await el('#sk-name').fill('每周检查')
  await el('#sk-factor').selectOption('3')
  await el('#sk-split').selectOption('70')
  await click('[data-skill="save"]')
  await wait('[data-recipe^="custom-"]')
  const custom=(await state()).skills.catalog.find(x=>x.name==='每周检查')
  assert.equal(custom.options.multiplier,3)
  assert.equal(custom.options.split,70)
  await el('#sk-auto').selectOption(custom.id)
  await page.waitForFunction(id=>document.querySelector('#sk-auto')?.dataset.saved===id,custom.id)
  await click('[data-skill="execute"]')
  await wait('.sk-evidence')
  assert.equal((await state()).skills.recent[0].skill.id,custom.id)
  await click('[data-act="language"]')
  await wait('.sk-evidence')
  assert.match(await el('#skills-panel').innerText(),/Commission/)
  await shot('en')
  await page.setViewportSize({width:390,height:844})
  await shot('mobile')
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await page.setViewportSize({width:1440,height:990})
  await click('#skills-panel [data-act="detail"]')
  await click('[data-act="edit"]')
  await click('[data-act="run"]')
  await wait('.chat [data-act="skill-report"]')
  const final=await state()
  assert.equal(final.skills.recent[0].trigger,'auto')
  assert.equal(final.skills.recent[0].skill.id,custom.id)
  assert.equal(final.versions.length,1)
  assert.equal(final.runs.length,2)
  await click('#editor .costs summary')
  await el('#editor [name="slip"]').fill('0.15')
  await ask('/cost')
  await wait('.chat [data-act="skill-picker"]')
  assert.equal((await state()).skills.recent.length,3)
  await ask('/check')
  await page.waitForFunction(()=>document.querySelectorAll('.chat [data-act="skill-picker"]').length===2)
  assert.ok(!JSON.stringify(requests.at(-1).history).includes('/cost'))
  await page.goto(root+'/#detail/'+final.runs[1].id)
  await click('[data-act="edit"]')
  await ask('/audit')
  await wait('.chat [data-act="skill-report"]')
  assert.equal((await state()).skills.recent[0].runId,final.runs[1].id)
  await click('nav [data-page="skills"]')
  await click('[data-skill="create"]')
  await el('#sk-name').fill('check')
  await click('[data-skill="save"]')
  await wait('#sk-feedback .error')
  assert.match(await el('#sk-feedback').innerText(),/already/i)
  assert.deepEqual(errors,[])
  console.log('PASS: chat, offline review, saved report, custom workflow, manual and auto triggers, draft guard, English and mobile layout')
}finally{
  globalThis.fetch=original
  await browser?.close()
  if(server?.listening)await new Promise(resolve=>server.close(resolve))
  await rm(dir,{recursive:true,force:true})
}
