/** Real web UI and local backend. Only the remote archive byte stream is synthetic. */
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdir,mkdtemp,readFile,rm} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Readable} from 'node:stream'
import {fixtureArchive} from './archive-fixture.mjs'
import {createApp} from '../server/app.mjs'

const {chromium}=createRequire(import.meta.url)('playwright')
for(const key of ['ARCHIVE_DB','MODEL_BASE_URL','MODEL_NAME','MODEL_API_KEY','TUSHARE_TOKEN'])delete process.env[key]
const temp=await mkdtemp(join(tmpdir(),'quant-access-'))
const alice='alice@example.test',bob='bob@example.test',password='LocalTest!2026'
const url='https://archive.example.test/private.sqlite?token=fixture-only'
const downloads=[],outside=[],errors=[],archivePosts=[]
let browser,server,logoutRequests=0
try{
  const file=join(temp,'fixture.sqlite')
  fixtureArchive(file)
  const bytes=await readFile(file)
  const digest=createHash('sha256').update(bytes).digest('hex')
  server=await createApp({
    dataDir:join(temp,'data'),
    openURL:async address=>{
      downloads.push(String(address))
      return Readable.from([bytes])
    }
  })
  await new Promise((resolve,reject)=>{
    server.once('error',reject)
    server.listen(0,'127.0.0.1',resolve)
  })
  const root='http://127.0.0.1:'+server.address().port
  const executablePath=process.env.CHROME_PATH||process.env.CHROME_EXECUTABLE_PATH
  browser=await chromium.launch(executablePath?{executablePath}:{channel:process.env.CHROME_CHANNEL||'chrome'})
  const page=await browser.newPage({viewport:{width:1366,height:860},locale:'zh-CN',serviceWorkers:'block'})
  page.setDefaultTimeout(12000)
  page.on('pageerror',error=>errors.push(error.message))
  await page.route('**/*',route=>{
    const request=route.request(),target=new URL(request.url())
    if(target.origin!==root){
      // Block the managed browser's injected filter locally, as in the settings checks.
      if(target.hostname==='filtering.adblock360.com'&&['/config/settings-manager','/config/in-browser-notifications','/ab/set-current-domain'].includes(target.pathname)){
        const wire=JSON.stringify([request.url(),request.headers(),request.postData()])
        for(const value of [alice,bob,password,'fixture-only','Bearer '])assert.ok(!wire.includes(value))
        return route.fulfill({status:200,contentType:'application/json',body:'{}',headers:{'Access-Control-Allow-Origin':root,'Access-Control-Allow-Credentials':'true'}})
      }
      outside.push(target.origin)
      return route.abort()
    }
    if(target.pathname==='/api/account/logout')logoutRequests++
    if(target.pathname.startsWith('/api/archive/')&&request.method()==='POST')archivePosts.push(target.pathname)
    return route.continue()
  })
  const el=selector=>page.locator(selector)
  const click=selector=>el(selector).click()
  const wait=selector=>el(selector).waitFor()
  const session=()=>page.evaluate(()=>sessionStorage.getItem('quantSession'))
  const state=async()=>{
    const response=await page.request.get(root+'/api/state?mode=demo',{headers:{Authorization:'Bearer '+await session()}})
    assert.equal(response.status(),200)
    return response.json()
  }
  async function shot(name){
    if(!process.env.SCREENSHOT_DIR)return
    await mkdir(process.env.SCREENSHOT_DIR,{recursive:true})
    // Full-page captures can resize the mobile viewport and dismiss the fixed popover.
    await page.screenshot({path:join(process.env.SCREENSHOT_DIR,'access-'+name+'.png'),fullPage:!name.startsWith('account-'),animations:'disabled'})
  }
  async function credentials(email,{register=false,secret=password}={}){
    if(register)await click('#access-toggle')
    await el('#access-email').fill(email)
    await el('#access-password').fill(secret)
    if(register)await el('#access-confirm').fill(secret)
    await click('#access-submit')
  }
  async function accountMenu(email,lang){
    const before=logoutRequests,token=await session(),desktop=page.viewportSize()
    const menu=el('#account-menu'),toggle='#account-toggle'
    const closed=async()=>{
      await el('#account-menu[hidden]').waitFor({state:'attached'})
      assert.equal(await menu.isVisible(),false)
      assert.equal(await session(),token)
      assert.equal(logoutRequests,before)
    }
    const open=async variant=>{
      await closed()
      await click('#account-toggle .avatar')
      await wait('#account-menu:not([hidden])')
      assert.ok((await menu.innerText()).includes(email))
      assert.equal((await el('#account-menu [data-act="settings"]').innerText()).trim(),lang==='zh'?'接口设置':'API settings')
      assert.equal((await el('#account-menu #logout').innerText()).trim(),lang==='zh'?'退出登录':'Sign out')
      // Hit testing also catches a menu clipped by an ancestor or hidden behind a backdrop.
      assert.ok(await menu.evaluate(node=>{
        const {left,right,top,bottom}=node.getBoundingClientRect()
        return left>=0&&top>=0&&right<=innerWidth&&bottom<=innerHeight&&
          [left+12,right-12].every(x=>[top+12,bottom-12].every(y=>node.contains(document.elementFromPoint(x,y))))
      }),variant+' account menu must be entirely accessible')
      assert.equal(await session(),token)
      assert.equal(logoutRequests,before)
      if(variant)await shot('account-'+lang+'-'+variant)
    }
    await open('desktop')
    await page.keyboard.press('Escape')
    await closed()
    await open()
    await el('header').click({position:{x:2,y:2}})
    await closed()
    await open()
    await click(toggle)
    await closed()
    await click('header [data-act="toggle"]')
    await wait('.frame.fold')
    await open('collapsed')
    await click(toggle)
    await closed()
    await click('header [data-act="toggle"]')
    await page.setViewportSize({width:390,height:740})
    await click('header [data-act="toggle"]')
    await wait('.frame.menu')
    await open('mobile')
    await click(toggle)
    await closed()
    await el('.mask').click({position:{x:370,y:120}})
    await page.setViewportSize(desktop)
    await open()
    await click('#account-menu [data-act="settings"]')
    await wait('#dialog[open] #model-key')
    await page.keyboard.press('Escape')
    await el('#dialog[open]').waitFor({state:'hidden'})
    await closed()
    await state()
    console.log('PASS: '+lang+' account menu, dismissal, compact and mobile layouts, settings without signing out')
  }
  async function logout(){
    const token=await session()
    assert.ok(token)
    const before=logoutRequests
    await click('#account-toggle')
    await wait('#account-menu #logout')
    assert.equal(logoutRequests,before)
    await click('#logout')
    await wait('#access-email')
    assert.equal(logoutRequests,before+1)
    assert.equal(await session(),null)
    const stale=await page.request.get(root+'/api/state?mode=demo',{headers:{Authorization:'Bearer '+token}})
    assert.equal(stale.status(),401)
  }
  async function offer(title){
    await wait('#archive-skip')
    assert.equal(await el('#archive-question').textContent(),title)
    assert.equal(await el('#archive-url').inputValue(),'')
    assert.equal(await el('#archive-consent').isChecked(),false)
    assert.equal(await el('#archive-submit').isDisabled(),true)
    assert.equal((await state()).archive.available,false)
  }
  async function workspace(){
    await el('#archive-skip').waitFor({state:'detached'})
    await wait('header .mode')
    assert.equal(await el('#account-toggle').count(),1,'The avatar must open a menu instead of immediately signing out')
  }
  async function installed(){
    await workspace()
    const {archive}=await state()
    assert.equal(archive.available,true)
    assert.equal(archive.source,'Synthetic test fixture')
    assert.equal(archive.rowCount,2)
  }

  await page.goto(root)
  await wait('html[lang="zh-CN"] #access-email')
  assert.equal(await session(),null)
  assert.equal((await page.request.get(root+'/api/state?mode=demo')).status(),401)
  assert.equal(await el('header .mode').count(),0)
  await shot('login-zh')
  await credentials(alice,{register:true})
  await offer('是否下载历史行情库？')
  await shot('archive-zh')
  await click('#archive-skip')
  await workspace()
  await accountMenu(alice,'zh')
  await click('#open-archive')
  await offer('是否下载历史行情库？')
  await click('#archive-skip')
  await workspace()
  assert.deepEqual(downloads,[])
  assert.deepEqual(archivePosts,[])
  assert.deepEqual(outside,[])
  const initial=await state()
  assert.equal(initial.archive.available,false)
  const saved=await page.request.post(root+'/api/version',{
    headers:{Authorization:'Bearer '+await session()},
    data:{mode:'demo',symbol:'600519',start:'2024-01-02',end:'2024-01-03',strategy:{...initial.defaults,name:'Test version',buy:'close > open',sell:'close < open'}}
  })
  assert.equal(saved.status(),200)
  const version=(await saved.json()).id
  assert.ok(version)
  await logout()
  console.log('PASS: Local registration, skip, manual prompt, no download or external request, revoked session')

  await credentials(alice,{secret:'WrongPassword!'})
  await wait('.access-form [role="alert"]:not(:empty)')
  assert.equal(await session(),null)
  assert.equal(await el('#archive-question').count(),0)
  await credentials(alice)
  await offer('是否下载历史行情库？')
  await el('#archive-url').fill(url)
  await el('#archive-sha').fill(digest)
  assert.equal(await el('#archive-submit').isDisabled(),true)
  await el('#archive-consent').check()
  await el('#archive-sha').fill('0'.repeat(64))
  assert.equal(await el('#archive-consent').isChecked(),false)
  assert.equal(await el('#archive-submit').isDisabled(),true)
  assert.deepEqual(archivePosts,[])
  assert.deepEqual(downloads,[])
  await el('#archive-consent').check()
  await click('#archive-submit')
  await wait('.archive-offer [role="alert"]:not(:empty)')
  assert.deepEqual(downloads,[url])
  assert.equal((await state()).archive.available,false)
  assert.equal(await el('#archive-consent').isChecked(),false)
  await el('#archive-sha').fill(digest)
  await el('#archive-consent').check()
  await click('#archive-submit')
  await installed()
  assert.deepEqual(downloads,[url,url])
  assert.equal(await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage]).includes('fixture-only')),false)
  await logout()
  await credentials(alice)
  await installed()
  assert.equal(await el('#archive-question').count(),0)
  assert.deepEqual((await state()).versions.map(v=>v.id),[version])
  await logout()
  console.log('PASS: Wrong password, explicit consent, hash mismatch and retry, no prompt for installed data')

  await click('#access-language')
  await wait('html[lang="en"] #access-email')
  await shot('login-en')
  await credentials(bob,{register:true})
  await offer('Download historical data?')
  assert.deepEqual((await state()).versions,[])
  await click('#archive-import-tab')
  await shot('import-en')
  const beforeImport=archivePosts.length
  await el('#archive-file').setInputFiles(file)
  assert.equal(await el('#archive-consent').isChecked(),false)
  assert.equal(await el('#archive-submit').isDisabled(),true)
  assert.equal((await state()).archive.available,false)
  assert.equal(archivePosts.length,beforeImport)
  await el('#archive-consent').check()
  await click('#archive-submit')
  await installed()
  await accountMenu(bob,'en')
  await logout()
  assert.deepEqual(downloads,[url,url])
  assert.deepEqual(outside,[])
  assert.deepEqual(errors,[])
  console.log('PASS: English registration, account isolation, opt-in local import, zero browser requests outside localhost')
}finally{
  await browser?.close()
  if(server?.listening)await new Promise(resolve=>server.close(resolve))
  await rm(temp,{recursive:true,force:true,maxRetries:3})
}
