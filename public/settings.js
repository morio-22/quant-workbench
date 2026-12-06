import {tr,translate} from './i18n.js'
import {E,icon,btn} from './ui.js'
import {modeNames,agentNames} from './research.js'

const defaults={base:'https://api.deepseek.com',model:'deepseek-flash'}
const kinds=['model','market']
const keyLabel=kind=>kind==='model'?'API Key':'Tushare Token'
const card=(act,code,label,current)=>`<button type="button" class="modecard ${current===code?'chosen':''}" data-act="${act}" data-mode="${code}" aria-pressed="${current===code}">${label}</button>`
const testRow=(kind,active)=>`<div class="config-field">
  <div class="config-label"><label for="${kind}-key">${keyLabel(kind)}</label>${active?`<button type="button" class="remove-credential" id="clear-${kind}" data-kind="${kind}" data-op="clear">${tr("清除配置","Remove")}</button>`:''}</div>
  <div class="credential-row"><input type="password" autocomplete="new-password" name="${kind}-credential" id="${kind}-key" maxlength="4096" spellcheck="false" autocapitalize="off" placeholder="${active?tr('已保存，留空可沿用原密钥','Saved. Leave blank to keep it.'):tr('粘贴 ','Paste your ')+keyLabel(kind)}">
  <button class="btn probe" type="button" data-kind="${kind}" data-op="test" id="test-${kind}">${icon('Cable',16)}${tr("测试连接","Test connection")}</button></div>
  <div class="connection-result" role="status" aria-live="polite" id="${kind}-result"></div>
</div>`
function title(title,ico,ok){
  return `<div class="connection-title">${icon(ico,18)}<h3>${title}</h3><span class="connection-state ${ok?'set':''}">${ok?tr('已配置','Configured'):tr('未配置','Not set')}</span></div>`
}
export function settingsBody(s){
  const c=s.data.config
  return `<form class="config-panel" autocomplete="off">
  <div class="connection">
    <div class="connection-heading">${title(tr('大模型','AI model'),'Sparkles',c.model)}
      <div class="mode-pills">${Object.entries(agentNames).map(([k,v])=>card('planner',k,v,s.planner)).join('')}</div>
    </div>
    <p>${tr('默认使用 DeepSeek，只需填写 API Key。也可改用兼容 Chat Completions 和 JSON 输出的服务。','Paste a DeepSeek key to use the defaults, or choose a service that supports Chat Completions and JSON output.')}</p>
    <div class="endpoint-fields">
      <label class="config-field">${tr('接口地址（Base URL）','Base URL')}<input id="model-base" type="url" value="${E(c.baseUrl||defaults.base)}" maxlength="512" autocomplete="off" spellcheck="false" placeholder="https://…/v1"></label>
      <label class="config-field">${tr("模型名称","Model name")}<input id="model-name" type="text" value="${E(c.modelName||defaults.model)}" maxlength="160" autocomplete="off" spellcheck="false" placeholder="${tr('模型 ID','Model ID')}"></label>
    </div>
    ${testRow('model',c.model)}
  </div>
  <div class="connection">
    <div class="connection-heading">${title(tr('股票行情','Market data'),'Database',c.market)}
      <div class="mode-pills">${Object.entries(modeNames).map(([k,v])=>card('mode',k,v,s.mode)).join('')}</div>
    </div>
    <p>${tr('在线行情使用 Tushare 日线和涨跌停价。历史存档和示例行情无需 Token。','Online mode uses Tushare daily bars and price limits. Archive and demo data work without a token.')}</p>
    ${testRow('market',c.market)}
  </div>
  <div class="config-privacy">${icon('Lock',14)}<span>${globalThis.location?.protocol==='quantlab:'?tr('密钥由 Windows 加密，保存在当前用户的电脑上。','Windows encrypts keys for this user on this computer. '):tr('密钥保存在本机服务端的明文配置文件中。','Keys are stored in a plaintext file on your local server. ')}${tr('测试会请求对应服务，可能消耗额度。使用模型时会向所填地址发送研究问题和必要的上下文。','Connection tests call the selected provider and may use credits. Your model receives your question and relevant context.')}</span></div>
  <div class="config-footer"><span id="save-effect" aria-live="polite"></span>${btn('close',tr('取消','Cancel'),'','') }<button id="save-model" type="submit" class="btn primary">${tr('保存并启用','Save and enable')}</button></div>
  </form>`
}

export function bindSettings(box,s,api,onApplied){
  const form=box.querySelector('.config-panel')
  const get=id=>form.querySelector('#'+id)
  const config=s.data.config
  let busy=false,armed=''
  const draft=kind=>({kind,key:get(kind+'-key').value.trim(),...(kind==='model'?
    {baseUrl:get('model-base').value.trim(),model:get('model-name').value.trim()}:{})})
  function changed(kind){
    return !!get(kind+'-key').value.trim()||kind==='model'&&['model-base','model-name'].some(k=>get(k).value!==get(k).defaultValue)
  }
  function mark(kind,msg='',variant=''){
    const node=get(kind+'-result')
    node.textContent=translate(msg)
    node.className='connection-result '+variant
  }
  function resetArm(){
    if(armed){
      get('clear-'+armed).textContent=tr('清除配置','Remove')
      mark(armed)
      armed=''
    }
  }
  function update(){
    const model=changed('model'),market=changed('market')
    get('save-effect').textContent=market&&s.mode!=='real'?tr('将切换到在线行情并清空当前草稿。','Switching to online data clears your draft.'):
      model||!market?tr('启用模型，保留当前行情来源。','Keep the current data source.'):tr('保存后立即生效。','Changes apply immediately.')
    get('save-model').textContent=market&&model?tr('保存并启用两项','Save and enable both'):market?tr('保存并启用行情','Save and enable data'):tr('保存并启用模型','Save and enable model')
  }
  function setBusy(value){
    busy=value
    for(const el of form.querySelectorAll('input,button'))el.disabled=value
  }
  async function request(op,kind){
    if(busy)return
    if(op==='clear'&&armed!==kind){
      resetArm();armed=kind
      get('clear-'+kind).textContent=tr('确认清除','Confirm removal')
      mark(kind,tr('再次点击将清除本机保存的'+keyLabel(kind)+'，其他接口保持不变。','Click again to remove the saved '+keyLabel(kind)+'. Other settings will stay the same.'),'warning')
      return
    }
    resetArm()
    const types=op==='save'?kinds.filter(changed):[kind]
    if(!types.length)types.push('model')
    const target=types[0]
    if(op!=='clear'){
      for(const k of types){
        const d=draft(k)
        if(k==='model'&&(!d.baseUrl||!d.model)){
          mark(k,tr('请填写接口地址和模型名称。','Enter a base URL and a model name.'),'error')
          get(!d.baseUrl?'model-base':'model-name').focus();return
        }
        if(!d.key&&!config[k]){
          mark(k,tr('请先填写 '+keyLabel(k)+'。','Enter your '+keyLabel(k)+' first.'),'error');get(k+'-key').focus();return
        }
      }
    }
    const data=op==='clear'?{kind,action:op}:types.length>1?
      {kind:'both',action:op,modelDraft:draft('model'),marketDraft:draft('market')}:{...draft(target),action:op}
    mark(target,op==='test'?tr('正在测试连接…','Testing connection…'):op==='save'?tr('正在保存…','Saving…'):tr('正在清除…','Removing…'))
    setBusy(true)
    try{
      const result=await api('settings',data)
      if(!form.isConnected||!box.open)return
      if(op==='test'){
        mark(target,result.message,'success')
        return
      }
      for(const k of kinds)get(k+'-key').value=''
      s.data.config=result.config
      box.close()
      await onApplied(types,op)
    }catch(err){
      if(form.isConnected&&box.open)mark(target,err.message,'error')
    }finally{if(form.isConnected)setBusy(false)}
  }
  form.addEventListener('input',e=>{
    resetArm()
    mark(e.target.id.startsWith('model-')?'model':'market')
    update()
  })
  form.addEventListener('submit',e=>{e.preventDefault();request('save')})
  form.addEventListener('click',e=>{
    const op=e.target.closest('[data-op]')
    if(op){request(op.dataset.op,op.dataset.kind);return}
    const btn=e.target.closest('.modecard')
    if(!btn)return
    if(kinds.some(changed)){
      e.stopPropagation()
      mark(changed('model')?'model':'market',tr('请先保存输入，或取消后再切换模式。','Save or cancel your changes before switching modes.'),'warning')
    }else if(btn.dataset.mode==='model'&&!config.model){
      e.stopPropagation()
      get('model-key').focus();mark('model',tr('填写密钥后点击“保存并启用模型”。','Enter your API key, then click “Save and enable model”.'))
    }
  })
  box.addEventListener('close',()=>{
    for(const k of kinds)get(k+'-key').value=''
    if(form.isConnected)form.remove()
  },{once:true})
  update()
}
