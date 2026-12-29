/** Smoke-test an installed copy on an isolated Windows runner, without a user profile. */
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {spawn,execFileSync} from 'node:child_process'
import {mkdtemp,readFile,stat} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as pause} from 'node:timers/promises'
import {chromium} from 'playwright'

const root=await mkdtemp(join(tmpdir(),'quantlab-install-'))
const exe=process.argv[2]
assert.ok(exe && exe.endsWith('QuantLab.exe') && (await stat(exe)).isFile())
const proc=spawn(exe,['--user-data-dir='+root,'--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--enable-logging=stderr'],{
  stdio:['ignore','pipe','pipe'],windowsHide:true
})
let debugPort,diagnostic='',browser
proc.stderr.on('data',chunk=>{
  diagnostic=(diagnostic+chunk).slice(-2400)
  debugPort=diagnostic.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/)?.[1]||debugPort
})
proc.stdout.on('data',chunk=>{diagnostic=(diagnostic+chunk).slice(-2400)})
try {
  for(let i=0;i<70;i++){
    assert.equal(proc.exitCode,null,'Installed app exited')
    const info=await readFile(join(root,'DevToolsActivePort'),'utf8').catch(()=>'')
    debugPort=info.split(/\r?\n/)[0]||debugPort
    if(debugPort)break
    await pause(250)
  }
  if(debugPort){
    browser=await chromium.connectOverCDP('http://127.0.0.1:'+debugPort,{timeout:10000})
    const context=browser.contexts()[0]
    let page=context.pages().find(p=>p.url().startsWith('quantlab://'))||context.pages()[0]
    if(!page)page=await context.waitForEvent('page',{timeout:10000})
    page.setDefaultTimeout(15000)
    await page.locator('html[lang="zh-CN"] #access-email').waitFor()
    assert.equal(new URL(page.url()).protocol,'quantlab:')
    assert.equal(await page.evaluate(async()=>(await fetch('/api/state?mode=demo')).status),401)
    await page.locator('#access-toggle').click()
    const password=randomUUID()
    await page.locator('#access-email').fill('installation-check@example.invalid')
    await page.locator('#access-password').fill(password)
    await page.locator('#access-confirm').fill(password)
    await page.locator('#access-submit').click()
    await page.locator('#archive-skip').waitFor()
    assert.equal(await page.locator('#archive-consent').isChecked(),false)
    assert.equal(await page.locator('#archive-submit').isDisabled(),true)
    await page.locator('#archive-skip').click()
    await page.locator('.archive-welcome [data-act="demo"]').click()
    await page.locator('#performance canvas').waitFor({timeout:15000})
    await page.keyboard.press('Control+k')
    await page.locator('.finder[open] #find-query').waitFor()
    assert.equal(await page.locator('#find-list [role=option]').count(),0)
    await page.keyboard.press('Escape')
    await page.locator('.finder').waitFor({state:'detached'})
    await page.locator('#account-toggle').click()
    await page.locator('#logout').waitFor()
    await page.keyboard.press('Escape')
    await page.locator('#account-menu').waitFor({state:'hidden'})
    await page.locator('#performance canvas').waitFor()
    console.log('PASS: Ctrl+K and the account menu both dismiss without ending the session.')
    console.log('PASS: Installed app registered a local account, skipped the optional archive and rendered the synthetic chart.')
  }else{
    const title=execFileSync('pwsh',['-NoProfile','-Command','(Get-Process -Id '+proc.pid+').MainWindowTitle'],{encoding:'utf8'})
    assert.match(title,/ · QuantLab/)
    console.log('PASS: Installed app opened the workspace window.')
  }
  assert.ok((await stat(join(root,'workspace'))).isDirectory())
} catch(error){
  console.error(diagnostic)
  console.error('Workspace created:',await stat(join(root,'workspace')).then(()=>true,()=>false))
  throw error
} finally {
  await browser?.close()
  if(proc.exitCode===null)proc.kill()
}
