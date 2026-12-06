import {existsSync, readFileSync, renameSync, unlinkSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {parseEnv} from 'node:util'
import {getBars} from './market.mjs'

const fields=['MODEL_BASE_URL','MODEL_NAME','MODEL_API_KEY','TUSHARE_TOKEN']
const localHosts=['localhost','127.0.0.1','[::1]']
function check(ok,reason){if(!ok)throw Error(reason)}
function clean(value,max,label){
  if(value==null)return ''
  check(typeof value==='string'&&value.length<=max&&!/[\x00-\x1f\x7f'"]/.test(value),label+' 含无效字符或过长。')
  return value.trim()
}
export function modelBase(value){
  const raw=clean(value,512,'接口地址')
  let url
  try{url=new URL(raw)}catch{throw Error('请填写完整的模型接口地址。')}
  check((url.protocol==='https:'||url.protocol==='http:'&&localHosts.includes(url.hostname))
    &&!url.username&&!url.password&&!/[?#\\\s]/.test(raw),'请使用 HTTPS 或本机 HTTP，地址中不要包含账号、密钥、查询参数或片段。')
  return url.origin+url.pathname.replace(/\/+$/,'').replace(/\/chat\/completions$/i,'').replace(/\/+$/,'')
}
export const hasModel=env=>fields.slice(0,3).every(k=>!!env[k]?.trim())
function publicInfo(env){
  let baseUrl=''
  if(env.MODEL_BASE_URL)try{baseUrl=modelBase(env.MODEL_BASE_URL)}catch{}
  // 对外只公开非敏感字段。拒绝将现有密钥误当成模型名或接口地址回显。
  let modelName=env.MODEL_NAME?.trim()||''
  for(const key of [env.MODEL_API_KEY,env.TUSHARE_TOKEN]){
    if(!key)continue
    if(baseUrl.includes(key))baseUrl=''
    if(modelName.includes(key))modelName=''
  }
  return {model:hasModel(env)&&!!baseUrl,market:!!env.TUSHARE_TOKEN?.trim(),baseUrl,modelName}
}

async function probeModel(env){
  let result
  try{
    result=await fetch(env.MODEL_BASE_URL+'/chat/completions',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(25000),
      headers:{Authorization:'Bearer '+env.MODEL_API_KEY,'Content-Type':'application/json'},
      body:JSON.stringify({model:env.MODEL_NAME,response_format:{type:'json_object'},
        messages:[{role:'user',content:'这是连接测试。请只返回 JSON 对象 {"ok":true}，不要附带其它内容。'}]})
    })
  }catch{throw Error('模型服务连接失败或超时，请检查接口地址及网络。')}
  const suggestion=({401:'密钥无效或已过期',403:'密钥或模型访问权限不足',404:'检查接口地址与模型名',429:'检查调用额度及频率限制'})[result.status]||'请检查模型、余额和 JSON 输出支持'
  check(result.ok,'模型接口 HTTP '+result.status+'，'+suggestion+'。')
  let answer
  try{answer=JSON.parse((await result.json()).choices[0].message.content)}catch{}
  check(answer?.ok===true,'已收到响应，但没有得到预期的 JSON。请核对模型是否支持 Chat Completions 和 JSON 模式。')
}

// 每个工作区独立加载后端环境覆盖值。并发运行只使用启动该任务时的快照。
export function settingsStore(dataDir,secretStore){
  // Desktop credentials belong to the OS account. Never import a web profile or its environment.
  const encrypted=secretStore!==undefined
  const file=join(dataDir,encrypted?'connections.enc':'connections.env')
  let overrides={}
  if(existsSync(file)){
    let values
    if(encrypted){
      try{
        if(!secretStore.isEncryptionAvailable())throw Error()
        values=JSON.parse(secretStore.decryptString(readFileSync(file)))
        if(!values||Array.isArray(values)||typeof values!=='object'||
          Object.keys(values).some(k=>!fields.includes(k)||typeof values[k]!=='string'))throw Error()
      }catch{
        throw Error('无法解密桌面版接口设置。请使用保存时的系统账户重试。原配置未变。')
      }
    }else values=parseEnv(readFileSync(file,'utf8'))
    overrides=Object.fromEntries(fields.filter(k=>Object.hasOwn(values,k)).map(k=>[k,values[k]]))
  }
  function env(){
    return Object.fromEntries(fields.map(k=>[k,overrides[k]??(encrypted?'':process.env[k]??'')]))
  }
  function persist(next){
    let payload
    if(encrypted){
      try{
        if(!secretStore.isEncryptionAvailable())throw Error()
        payload=secretStore.encryptString(JSON.stringify(next))
        if(!Buffer.isBuffer(payload)||!payload.length)throw Error()
      }catch{
        throw Error('系统加密不可用，未保存桌面版接口设置。原配置未变。')
      }
    }else payload=fields.filter(k=>Object.hasOwn(next,k)).map(k=>k+"='"+next[k]+"'").join('\n')+'\n'
    const tmp=file+'.'+randomUUID()+'.tmp'
    try{
      writeFileSync(tmp,payload,{flag:'wx',mode:0o600})
      renameSync(tmp,file)
    }catch{
      try{unlinkSync(tmp)}catch{}
      throw Error('无法保存本机设置，请检查研究目录的写入权限。原配置未变。')
    }
    overrides=next
  }
  function candidate(kind,input,before){
    const model=kind==='model'
    check(input&&typeof input==='object','请检查接口设置。')
    let key=clean(input.key,4096,model?'API Key':'Token')
    const values={}
    if(model){
      const base=modelBase(input.baseUrl)
      const name=clean(input.model,160,'模型名称')
      check(name&&!/\s/.test(name),'请填写服务商提供的模型名称。')
      if(!key&&before.MODEL_API_KEY){
        check(base===modelBase(before.MODEL_BASE_URL),'接口地址已更改，请重新输入 API Key。')
        key=before.MODEL_API_KEY
      }
      for(const secret of [key,before.MODEL_API_KEY,before.TUSHARE_TOKEN]){
        check(!secret||!(base.includes(secret)||name.includes(secret)),'请只在密钥栏填写密钥。')
      }
      Object.assign(values,{MODEL_BASE_URL:base,MODEL_NAME:name,MODEL_API_KEY:key})
    }else{
      key=key||before.TUSHARE_TOKEN
      values.TUSHARE_TOKEN=key
    }
    check(key&&/^[!-~]+$/.test(key)&&!/['"]/.test(key),'请填写有效的 '+(model?'API Key':'Tushare Token')+'，不要包含空格或引号。')
    return values
  }
  async function handle(input){
    const {kind,action}=input
    if(kind==='both'&&action==='save'){
      const before=env()
      const quote=candidate('market',input.marketDraft,before)
      const llm=candidate('model',input.modelDraft,{...before,...quote})
      persist({...overrides,...llm,...quote})
      return {ok:true,message:'模型和行情设置已保存。',config:publicInfo(env())}
    }
    check(['model','market'].includes(kind)&&['save','test','clear'].includes(action),'不支持的接口或设置操作。')
    const before=env()
    const model=kind==='model'
    const label=model?'模型':'行情'
    if(action==='clear'){
      // 清除后用空值遮盖可能存在的启动环境，避免无提示地换到另一个账户。
      const blank=model?{MODEL_BASE_URL:'',MODEL_NAME:'',MODEL_API_KEY:''}:{TUSHARE_TOKEN:''}
      persist({...overrides,...blank})
      return {ok:true,message:'已清除本机'+label+'配置。',config:publicInfo(env())}
    }
    const values=candidate(kind,input,before)
    if(action==='test'){
      if(model)await probeModel(values)
      else await getBars({mode:'real',symbol:'600519',start:'2025-02-10',end:'2025-02-14'},values)
      return {ok:true,message:model?'连接成功，模型已返回有效 JSON。':'连接成功，日线和涨跌停价均可用。',config:publicInfo(env())}
    }
    persist({...overrides,...values})
    return {ok:true,message:label+'配置已保存，立即生效。',config:publicInfo(env())}
  }
  return {env,handle,config:()=>publicInfo(env())}
}
