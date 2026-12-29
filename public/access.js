import {english,setLanguage,tr} from './i18n.js'
import {icon} from './ui.js'

// The illustration is decorative. No market data is read to draw the sign-in page.
function illustration(){
  const closes=[177,164,170,152,137,151,146,122,111,125,107,91,103,115,108,130,123,140,121,112,97,111,87,69,78,64,45,62,53,76,67,47,32]
  const bars=closes.slice(1).map((close,i)=>{
    const open=closes[i]+[3,-4,2,0,-2][i%5],top=Math.min(open,close)
    const wick=6+(i*7)%11,volume=8+Math.abs(close-open)+i*3%16
    return `<g transform="translate(${8+i*16} 0)" fill="${close<open?'#c8d9ff':'#9b8bfa'}">
      <rect x="-0.8" y="${top-wick}" width="1.6" height="${Math.abs(close-open)+wick+6+i%10}"/>
      <rect x="-4.4" y="${top}" width="8.8" height="${Math.max(3,Math.abs(close-open))}" rx="1.3"/>
      <rect x="-4.4" y="${271-volume}" width="8.8" height="${volume}" rx="1" opacity=".23"/>
    </g>`
  }).join('')
  return `<svg class="access-graph" viewBox="0 0 560 272" aria-hidden="true" focusable="false">
    <defs>
      <pattern id="access-grid" width="56" height="44" patternUnits="userSpaceOnUse">
        <path d="M56 0H0V44" stroke="#cbd5ff" stroke-opacity=".22" fill="none"/>
      </pattern>
      <radialGradient id="access-glow"><stop stop-color="#8271ff" stop-opacity=".44"/><stop offset="1" stop-color="#8271ff" stop-opacity="0"/></radialGradient>
      <linearGradient id="access-trend"><stop stop-color="#abc2ff" stop-opacity=".1"/><stop offset=".55" stop-color="#b5c9ff"/><stop offset="1" stop-color="#f7faff"/></linearGradient>
    </defs>
    <ellipse cx="447" cy="92" rx="180" ry="121" fill="url(#access-glow)"/>
    <rect width="560" height="272" fill="url(#access-grid)"/>
    <path d="M0 32H560M504 0V272" fill="none" stroke="#d4dcff" stroke-opacity=".38" stroke-dasharray="3 5"/>
    <path d="M0 196C98 190 132 121 194 130S285 179 362 115 459 116 560 55" fill="none" stroke="url(#access-trend)" stroke-width="2.4"/>
    <path d="M0 144C102 153 162 75 221 106S303 116 358 74 430 72 476 63 534 27 560 26" fill="none" stroke="#b887ff" stroke-opacity=".72" stroke-width="1.8"/>
    ${bars}
    <circle cx="504" cy="32" r="12" fill="#f2f4ff" opacity=".19"/>
    <circle cx="504" cy="32" r="4.5" fill="#fff"/>
  </svg>`
}

function passwordField(id,label,signup){
  return `<div class="access-field">
    <label for="${id}">${label}</label>
    <div class="access-secret"><input id="${id}" required type="password" minlength="8" maxlength="128" autocomplete="${signup?'new-password':'current-password'}" placeholder="${tr('8 至 128 个字符','8–128 characters')}">
    <button type="button" aria-label="${tr('显示密码','Show password')}" aria-pressed="false">${icon('Eye',17)}</button></div></div>`
}

export function showLogin({authenticate}){
  return new Promise(resolve=>{
    const root=document.getElementById('app')
    let signup=false, busy=false
    function paint(keepPassword=false){
      const get=id=>root.querySelector('#'+id)
      const email=get('access-email')?.value||''
      const password=keepPassword?get('access-password')?.value:''
      const confirm=keepPassword?get('access-confirm')?.value:''
      const title=signup?tr('创建本机账户','Create a local account'):tr('登录工作台','Sign in to QuantLab')
      document.title=title+' · QuantLab'
      root.innerHTML=`<div class="access-page"><section class="access-shell">
        <div class="access-visual">
          <div class="access-brand"><img src="/mark.svg" alt="" width="35" height="35">QuantLab</div>
          <div class="access-intro">
            <span>${tr('量化研究工作台','Quantitative research')}</span>
            <p>${tr('用历史数据，检验你的想法。','Test your ideas against historical data.')}</p>
            <div>${tr('提出研究问题，检查策略规则，逐笔复核回测结果。','Ask a question, inspect the rules and review each simulated trade.')}</div>
          </div>
          ${illustration()}
        </div>
        <div class="access-pane">
          <button id="access-language" type="button" class="access-language" lang="${english()?'zh-CN':'en'}">${tr('English','中文')}</button>
          <form class="access-form" novalidate>
            <h1>${title}</h1>
            <p>${signup?tr('邮箱仅用作本机账户名，无需接收验证码。','Your email identifies your account on this device. No email verification is required.'):tr('使用此设备上注册的邮箱和密码。','Use the email and password you registered on this device.')}</p>
            <div class="access-field"><label for="access-email">${tr('邮箱','Email')}</label><input id="access-email" type="email" required maxlength="254" autocomplete="username" autocapitalize="off" spellcheck="false" placeholder="name@example.com"></div>
            ${passwordField('access-password',tr('密码','Password'),signup)}
            ${signup?passwordField('access-confirm',tr('确认密码','Confirm password'),true):''}
            <div class="access-error" role="alert"></div>
            <button type="submit" id="access-submit" class="btn primary">${signup?tr('注册并登录','Create account and sign in'):tr('登录','Sign in')} ${icon('ArrowRight',17)}</button>
            <div class="access-switch">${signup?tr('已有账户？','Already registered?'):tr('第一次使用？','New to QuantLab?')} <button type="button" id="access-toggle">${signup?tr('返回登录','Sign in'):tr('注册本机账户','Create a local account')}</button></div>
          </form>
          <div class="access-note">${icon('Lock',14)}<span>${tr('支持离线使用。账户和研究记录保存在本机。','Works offline. Accounts and studies stay on this device.')}</span></div>
        </div>
      </section></div>`
      const form=root.querySelector('form'),error=form.querySelector('.access-error')
      const emailField=get('access-email'),pass=get('access-password'),repeat=get('access-confirm')
      emailField.value=email
      pass.value=password||''
      if(repeat)repeat.value=confirm||''
      get('access-toggle').onclick=()=>{
        if(busy)return
        signup=!signup
        paint()
        get('access-email').focus()
      }
      get('access-language').onclick=()=>{
        if(busy)return
        setLanguage(english()?'zh':'en')
        paint(true)
        get('access-language').focus()
      }
      for(const button of form.querySelectorAll('.access-secret button')){
        button.onclick=()=>{
          const field=button.previousElementSibling,show=field.type==='password'
          field.type=show?'text':'password'
          button.setAttribute('aria-pressed',String(show))
          button.setAttribute('aria-label',show?tr('隐藏密码','Hide password'):tr('显示密码','Show password'))
        }
      }
      form.oninput=()=>{error.textContent=''}
      form.onsubmit=async event=>{
        event.preventDefault()
        if(busy)return
        function invalid(field,text){
          error.textContent=text
          field.focus()
        }
        if(!emailField.validity.valid)return invalid(emailField,tr('请输入有效的邮箱地址。','Enter a valid email address.'))
        if(pass.value.length<8||pass.value.length>128)return invalid(pass,tr('密码长度为 8 至 128 个字符。','Use 8–128 characters for your password.'))
        if(signup&&pass.value!==repeat.value)return invalid(repeat,tr('两次输入的密码不一致。','Passwords do not match.'))
        busy=true
        error.textContent=''
        const submit=get('access-submit'),label=submit.innerHTML
        const controls=root.querySelectorAll('input,button')
        controls.forEach(c=>{c.disabled=true})
        submit.innerHTML=icon('LoaderCircle',16,'spin')+tr('请稍候…','Please wait…')
        try{
          const result=await authenticate({action:signup?'register':'login',email:emailField.value.trim(),password:pass.value})
          pass.value=''
          if(repeat)repeat.value=''
          resolve(result)
        }catch(e){
          busy=false
          controls.forEach(c=>{c.disabled=false})
          submit.innerHTML=label
          error.textContent=e.message||tr('操作失败，请重试。','Please try again.')
          pass.focus()
        }
      }
    }
    paint()
  })
}

const previousDigest='732b2f20a2ed7102971c690725d43c85f3e54f2ac020ff6dbcfdd886cc57fe52'

function authorizedAddress(value){
  try{
    const u=new URL(value)
    return /^https:\/\//i.test(value)&&u.protocol==='https:'&&!u.username&&!u.password&&!u.hash&&!/[\s\\]/.test(value)
  }catch{return false}
}

export function offerArchive({install,initial=false}){
  return new Promise(resolve=>{
    const dialog=document.createElement('dialog')
    dialog.className='archive-offer'
    dialog.setAttribute('aria-labelledby','archive-question')
    dialog.setAttribute('aria-describedby','archive-description')
    dialog.innerHTML=`<form novalidate autocomplete="off">
      <div class="ao-title"><span>${icon('Database',22)}</span><h2 id="archive-question">${tr('是否下载历史行情库？','Download historical data?')}</h2></div>
      <p id="archive-description">${initial?tr('已登录。','Signed in. '):''}${tr('2024–2025 年历史行情库约 190 MiB，可按需添加。暂不下载也能进入工作台，稍后可从工作台添加。','The optional 2024–2025 archive is about 190 MiB. You can skip it now and add it later in the workspace.')}</p>
      <div class="ao-options" role="group" aria-label="${tr('添加方式','Source')}">
        <button id="archive-download-tab" type="button" aria-pressed="true">${icon('Download',16)}${tr('授权地址下载','Download from URL')}</button>
        <button id="archive-import-tab" type="button" aria-pressed="false">${icon('FolderOpen',16)}${tr('导入本机文件','Import a file')}</button>
      </div>
      <div id="archive-download-source">
        <label class="ao-field" for="archive-url">${tr('授权下载地址','Authorized download URL')}</label>
        <input type="url" autocomplete="off" autocapitalize="off" spellcheck="false" id="archive-url" placeholder="https://…" aria-describedby="archive-private">
        <p id="archive-private">${tr('仅使用可信来源的 HTTPS 链接。链接可能含访问凭证，工作台不会保存它。','Use a trusted HTTPS link. It may contain credentials. QuantLab does not save it.')}</p>
        <label class="ao-field" for="archive-sha">${tr('SHA-256 校验值','SHA-256 checksum')}</label>
        <input id="archive-sha" spellcheck="false" autocapitalize="off" autocomplete="off" value="${previousDigest}" aria-describedby="archive-checksum">
        <p id="archive-checksum">${tr('已填入原历史库的校验值。其他版本请向提供方核对并替换。','The original archive checksum is prefilled. For other versions, enter the verified value from your provider.')}</p>
      </div>
      <div id="archive-import-source" hidden>
        <label class="ao-field" for="archive-file">${tr('选择本机行情库','Choose a local archive')}</label>
        <input type="file" accept=".sqlite" id="archive-file" aria-describedby="archive-file-hint">
        <p id="archive-file-hint">${tr('请选择符合工作台格式的 .sqlite 文件，最大 512 MiB。导入过程只在本机进行。','Choose a compatible .sqlite file up to 512 MiB. The import stays on this device.')}</p>
      </div>
      <label class="ao-consent"><input id="archive-consent" type="checkbox" autocomplete="off"><span></span></label>
      <div class="access-error" role="alert"></div>
      <div class="ao-progress" hidden><progress aria-label="${tr('进度','Progress')}"></progress><span role="status"></span></div>
      <div class="ao-actions"><button class="btn" id="archive-skip" type="button" autofocus>${tr('暂不下载','Not now')}</button>
        <button id="archive-submit" class="btn primary" type="submit" disabled></button></div>
    </form>`
    const q=s=>dialog.querySelector(s)
    const address=q('#archive-url'),sha=q('#archive-sha'),fileInput=q('#archive-file')
    const check=q('#archive-consent'),submit=q('#archive-submit'),skip=q('#archive-skip')
    const error=q('.access-error'),progress=q('progress'),meter=q('.ao-progress')
    const downloadTab=q('#archive-download-tab'),importTab=q('#archive-import-tab')
    let local=false,controller,finished=false
    function finish(installed){
      if(finished)return
      finished=true
      address.value=''
      sha.value=''
      fileInput.value=''
      dialog.close()
      dialog.remove()
      resolve(installed)
    }
    function validProblem(){
      if(local){
        const file=fileInput.files[0]
        if(!file)return tr('请选择行情库文件。','Choose an archive file.')
        if(!/\.sqlite$/i.test(file.name)||!file.size||file.size>512*1024*1024)return tr('请选择不超过 512 MiB 的有效 .sqlite 文件。','Choose a nonempty .sqlite file up to 512 MiB.')
      }else{
        if(!authorizedAddress(address.value.trim()))return tr('请输入有效的 HTTPS 下载地址。','Enter a valid HTTPS URL.')
        if(!/^[a-f\d]{64}$/i.test(sha.value.trim()))return tr('SHA-256 校验值应为 64 位十六进制字符。','The SHA-256 checksum must contain 64 hexadecimal digits.')
      }
      return ''
    }
    function update(){
      submit.disabled=Boolean(controller||!check.checked||validProblem())
    }
    function refresh(){
      for(const control of [downloadTab,importTab,address,sha,fileInput,check])control.disabled=Boolean(controller)
      skip.textContent=controller?tr('取消并跳过','Cancel and skip'):tr('暂不下载','Not now')
      submit.innerHTML=controller?icon('LoaderCircle',16,'spin')+tr('处理中…','Working…'):local?tr('确认导入','Import archive'):tr('同意并下载','Agree and download')
      meter.hidden=!controller
      update()
    }
    function switchSource(useLocal){
      local=useLocal
      check.checked=false
      error.textContent=''
      importTab.setAttribute('aria-pressed',String(local))
      downloadTab.setAttribute('aria-pressed',String(!local))
      q('#archive-download-source').hidden=local
      q('#archive-import-source').hidden=!local
      q('.ao-consent span').textContent=local
        ?tr('我有权使用此文件，同意将它导入本机。','I have permission to use this file and agree to import it on this device.')
        :tr('我有权使用此数据，同意从上述地址下载并保存到本机。','I have permission to use this data and agree to download it to this device.')
      refresh()
    }
    function skipArchive(){
      if(controller)controller.abort()
      else finish(false)
    }
    dialog.oncancel=e=>{e.preventDefault();skipArchive()}
    skip.onclick=skipArchive
    downloadTab.onclick=()=>switchSource(false)
    importTab.onclick=()=>switchSource(true)
    for(const field of [address,sha,fileInput]){
      field.oninput=()=>{check.checked=false;error.textContent='';update()}
      field.onchange=()=>{check.checked=false;error.textContent=validProblem();update()}
    }
    check.onchange=()=>{error.textContent=check.checked?validProblem():'';update()}
    q('form').onsubmit=async event=>{
      event.preventDefault()
      if(controller||!check.checked||validProblem())return
      const url=local?'':address.value.trim()
      controller=new AbortController()
      const {signal}=controller
      function onProgress(received,total){
        if(finished||signal.aborted)return
        const bytes=Math.max(0,Number(received)||0)
        const known=Number.isFinite(total)&&total>0
        if(known){progress.max=total;progress.value=Math.min(bytes,total)}
        else progress.removeAttribute('value')
        q('.ao-progress span').textContent=known&&bytes>=total?tr('正在校验…','Checking…')
          :known?Math.floor(bytes/total*100)+'%':bytes?(bytes/1048576).toFixed(1)+' MiB':tr('准备中…','Preparing…')
      }
      error.textContent=''
      refresh()
      onProgress(0)
      try{
        await install({kind:local?'import':'download',url,sha256:local?'':sha.value.trim().toLowerCase(),
          file:local?fileInput.files[0]:undefined,consent:true,signal,onProgress})
        finish(true)
      }catch(e){
        if(signal.aborted){finish(false);return}
        controller=null
        check.checked=false
        error.textContent=e.message&&!e.message.includes('://')?e.message:tr('无法添加行情库。请检查文件或下载地址。','Could not add the archive. Check the file or link.')
        refresh()
      }
    }
    switchSource(false)
    document.body.append(dialog)
    dialog.showModal()
  })
}
