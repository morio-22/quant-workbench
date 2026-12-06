/** 前端接口配置验收。模型为同一进程内的本机桩，密钥为无效测试字符串。 */
import {createRequire} from 'node:module'
import {createServer} from 'node:http'
import {mkdtemp, rm, mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'
import {registerTestSession} from './test-session.mjs'

const {chromium}=createRequire(import.meta.url)('playwright')
// 隔离本次进程，测试不应沿用用户现有的服务或登录信息。
for(const name of ['MODEL_API_KEY','MODEL_NAME','MODEL_BASE_URL','TUSHARE_TOKEN'])delete process.env[name]
const {createApp}=await import('../server/app.mjs')
const key='sk-local-check-only-nonfunctional-572803'
const model='quantlab-fixture'
const token='test-tushare-token-only'
const quoteCalls=[]
const calls=[],errors=[],blocked=[],modelRequests=[]
const listen=server=>new Promise((resolve,reject)=>{
  server.once('error',reject)
  server.listen(0,'127.0.0.1',()=>resolve('http://127.0.0.1:'+server.address().port))
})
const close=async server=>{
  if(server?.listening)await new Promise(resolve=>server.close(resolve))
}
const fake=createServer(async(req,res)=>{
  const respond=(status,data)=>{
    res.writeHead(status,{'Content-Type':'application/json'})
    res.end(JSON.stringify(data))
  }
  try{
    let body=''
    for await(const chunk of req)body+=chunk
    const request=JSON.parse(body)
    if(req.method!=='POST'||req.url!=='/v1/chat/completions'||request.model!==model||
        request.response_format?.type!=='json_object')return respond(400,{error:'unexpected model request'})
    if(req.headers.authorization!=='Bearer '+key)return respond(401,{error:'unauthorized'})
    let job
    try{job=JSON.parse(request.messages.at(-1).content)}catch{/* 连接检查也可以使用纯文本。 */}
    let answer={ok:true}
    if(Array.isArray(job?.required)){
      calls.push(job)
      answer=job.required.length?{action:'inspect',tools:job.required}:{action:'finish',focus:['trend']}
    }else calls.push('probe')
    respond(200,{choices:[{message:{role:'assistant',content:JSON.stringify(answer)}}]})
  }catch{respond(400,{error:'invalid request'})}
})
const dataDir=await mkdtemp(join(tmpdir(),'quant-settings-browser-'))
const direct=globalThis.fetch
let app,browser
try{
  const modelOrigin=await listen(fake)
  const base=modelOrigin+'/v1'
  globalThis.fetch=(url,options)=>{
    if(String(url)==='https://api.tushare.pro'){
      const body=JSON.parse(options.body)
      if(body.token!==token)throw Error('测试行情口令不符合预期')
      quoteCalls.push(body.api_name)
      const data=body.api_name==='daily'
        ?{fields:['ts_code','trade_date','open','high','low','close','vol'],items:[['600519.SH','20250210',10,11,9,10,100]]}
        :{fields:['ts_code','trade_date','up_limit','down_limit'],items:[['600519.SH','20250210',11,9]]}
      return Promise.resolve(Response.json({code:0,data}))
    }
    if(new URL(url).origin!==modelOrigin){
      blocked.push('后端请求越过本地模拟服务')
      return Promise.reject(new Error('本次验收仅可请求模拟模型'))
    }
    modelRequests.push(new URL(url).pathname)
    return direct(url,options)
  }
  app=await createApp({dataDir})
  const root=await listen(app)
  browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||'chrome',headless:true})
  const desktop={width:1440,height:960}
  const page=await browser.newPage({viewport:desktop,locale:'zh-CN'})
  page.setDefaultTimeout(12000)
  page.on('pageerror',e=>errors.push(e.message))
  let extensionBlocked=0
  await page.route('**/*',route=>{
    if(new URL(route.request().url()).origin===root)return route.continue()
    // 部分受管的 Chrome 在页面内注入过滤脚本。仅在测试进程中拦截其启动请求并明确报告。
    const req=route.request(),u=new URL(req.url())
    if(u.hostname==='filtering.adblock360.com'&&['/config/settings-manager','/config/in-browser-notifications','/ab/set-current-domain'].includes(u.pathname)){
      const wire=JSON.stringify([req.url(),req.headers(),req.postData()])
      assert.ok(!wire.includes(key)&&!wire.includes(token))
      if(!extensionBlocked++)console.log('测试隔离：检测到浏览器附加脚本请求，已在本机拦截并返回空对象。')
      return route.fulfill({status:200,contentType:'application/json',body:'{}',headers:{'Access-Control-Allow-Origin':root,'Access-Control-Allow-Credentials':'true'}})
    }
    blocked.push('页面直接请求了工作台以外的地址')
    return route.abort()
  })
  const el=selector=>page.locator(selector).first()
  const click=selector=>el(selector).click()
  const show=async()=>{
    await click('[data-act="settings"]:visible')
    await el('#dialog[open] #model-key').waitFor()
  }
  const privateGet=await registerTestSession(page,root)
  const state=async()=>{
    const res=await privateGet('/api/state?mode=demo')
    assert.equal(res.ok(),true)
    const text=await res.text()
    assert.ok(!text.includes(key),'状态响应含密钥')
    return JSON.parse(text)
  }
  const noBrowserKey=async()=>{
    const leaked=await page.evaluate(secret=>[
      JSON.stringify(localStorage),JSON.stringify(sessionStorage),document.cookie,
      document.body.innerText,document.body.innerHTML
    ].some(s=>s.includes(secret)),key)
    assert.equal(leaked,false,'浏览器持久存储或页面中留有密钥明文')
  }
  const shot=async file=>{
    if(!process.env.SCREENSHOT_DIR)return
    await mkdir(process.env.SCREENSHOT_DIR,{recursive:true})
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
    await page.screenshot({path:join(process.env.SCREENSHOT_DIR,file+'.png')})
  }
  await page.goto(root+'/#settings',{waitUntil:'commit'})
  await el('#dialog[open] #model-key').waitFor()
  await click('#dialog .modecard[data-mode="demo"]')
  await el('.mode.demo').waitFor()
  await el('#performance canvas').waitFor()
  const prompt='只分析这只股票的走势'
  await el('#prompt').fill(prompt)
  await show()
  assert.equal(await el('#model-key').getAttribute('type'),'password')
  await shot('settings')
  await page.setViewportSize({width:390,height:844})
  await shot('settings-mobile')
  assert.ok(await el('#dialog').evaluate(n=>{
    const r=n.getBoundingClientRect()
    return r.left>=-1&&r.right<=innerWidth+1&&n.scrollWidth<=n.clientWidth+1
  }),'设置弹窗在 390 像素视口中出现横向溢出')
  await page.setViewportSize(desktop)
  await el('#model-base').fill(base)
  await el('#model-name').fill(model)
  await el('#model-key').fill(key)
  await click('#test-model')
  await el('#model-result.success').waitFor()
  assert.equal((await state()).config.model,false,'测试连接不应写入配置')
  assert.deepEqual(calls,['probe'])
  if(!await el('#model-key').inputValue())await el('#model-key').fill(key)
  await click('#save-model')
  await el('#dialog[open]').waitFor({state:'hidden'})
  await el('header .planner-chip').filter({hasText:'模型 Agent'}).waitFor()
  assert.equal(await el('#prompt').inputValue(),prompt)
  await el('.mode.demo').waitFor()
  assert.equal((await state()).config.model,true)
  await noBrowserKey()
  console.log('通过：前端输入、单独测试、保存立即启用、保留示例来源及未发送问题、窄屏弹窗')
  await click('[data-act="send"]')
  await el('#research-plot canvas').waitFor()
  await el('.analysis-panel [data-act="report"]').click()
  await el('#report-plot canvas').waitFor()
  await el('main .logs .log.done').waitFor()
  const {analyses}=await state()
  assert.equal(analyses.length,1)
  const report=await (await privateGet('/api/run/'+analyses[0].id+'?mode=demo')).json()
  assert.equal(report.planner,'model')
  assert.equal(report.mode,'demo')
  assert.ok(report.report.tools.includes('trend'))
  assert.ok(report.logs.some(x=>x.stage==='interpret'&&x.status==='done'))
  assert.ok(!JSON.stringify(report).includes(key),'报告或日志含密钥')
  assert.ok(calls.some(x=>x.required?.includes('trend'))&&calls.some(x=>x.stats?.trend))
  await noBrowserKey()
  console.log('通过：本机模拟模型按需调用走势工具并生成可回看的研究报告，状态、日志、报告和浏览器存储均无密钥')
  await page.reload({waitUntil:'commit'})
  await el('#report-plot canvas').waitFor()
  await show()
  assert.equal(await el('#model-key').inputValue(),'')
  assert.equal(await el('#model-base').inputValue(),base)
  assert.equal(await el('#model-name').inputValue(),model)
  const before=modelRequests.length
  await el('#model-base').fill(modelOrigin+'/other')
  await click('#test-model')
  await el('#model-result.error').waitFor()
  assert.equal((await state()).config.baseUrl,base)
  assert.equal(modelRequests.length,before,'更换接口地址后未提供密钥就不应发送请求')
  await el('#model-base').fill(base)
  await click('#clear-model')
  assert.equal((await state()).config.model,true,'首次点击清除应等待确认')
  const cleared=page.waitForResponse(r=>r.url()===root+'/api/settings'&&r.request().postDataJSON()?.action==='clear')
  await click('#clear-model')
  assert.ok((await cleared).ok())
  await el('#dialog[open]').waitFor({state:'hidden'})
  assert.equal((await state()).config.model,false)
  await noBrowserKey()
  await show()
  await el('#market-key').fill(token)
  await click('#test-market')
  await el('#market-result.success').waitFor()
  assert.deepEqual(quoteCalls,['daily','stk_limit'])
  assert.equal((await state()).config.market,false)
  await click('#save-model')
  await el('header .mode.real').waitFor()
  assert.equal((await state()).config.market,true)
  assert.equal((await state()).config.model,false)
  await show()
  assert.equal(await el('#market-key').inputValue(),'')
  await click('#clear-market')
  await click('#clear-market')
  await el('#dialog[open]').waitFor({state:'hidden'})
  assert.equal((await state()).config.market,false)
  assert.equal(await page.evaluate(secret=>[JSON.stringify(localStorage),JSON.stringify(sessionStorage),document.body.innerHTML].some(s=>s.includes(secret)),token),false)
  console.log('通过：前端测试并启用模拟行情、验证两个行情权限、清除 Token，未改动模型设置')
  assert.deepEqual(errors,[])
  assert.deepEqual(blocked,[])
  console.log('通过：刷新不回填密钥，更换地址不能复用旧密钥，确认后可清除配置。全程仅访问本机服务')
}finally{
  globalThis.fetch=direct
  await browser?.close()
  await close(app)
  await close(fake)
  await rm(dataDir,{recursive:true,force:true})
}
