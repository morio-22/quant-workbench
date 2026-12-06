/** Smoke-test an installed copy on an isolated Windows runner, without a user profile. */
import assert from 'node:assert/strict'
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
    await page.locator('.archive-welcome [data-act="demo"]').waitFor({timeout:15000})
    assert.equal(new URL(page.url()).protocol,'quantlab:')
    await page.locator('.archive-welcome [data-act="demo"]').click()
    await page.locator('#performance canvas').waitFor({timeout:15000})
    console.log('PASS: Installed app rendered the synthetic chart from the bundled assets.')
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
