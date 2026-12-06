import {tr} from './i18n.js'
import {showLogin,offerArchive} from './access.js'

const messages={
  EMAIL_INVALID:['请输入有效的邮箱地址。','Enter a valid email address.'],
  PASSWORD_INVALID:['密码须为 8 至 128 个字符，不能全为空格。','Use 8–128 characters, not all spaces.'],
  EMAIL_EXISTS:['这个邮箱已在本机注册，请返回登录。','This email is registered on this device. Sign in instead.'],
  LOGIN_FAILED:['邮箱或密码不正确，请重试。','Incorrect email or password. Try again.'],
  RATE_LIMIT:['尝试次数过多，请稍等一分钟再试。','Too many attempts. Try again in a minute.'],
  ACCOUNT_STORAGE:['无法访问本机账户，请检查工作区的读写权限。','Cannot access local accounts. Check workspace permissions.'],
  INVALID_URL:['请使用可信来源的 HTTPS 公网直链，不支持内网地址或跳转。','Use a direct public HTTPS link. Private addresses and redirects are blocked.'],
  DOWNLOAD_FAILED:['下载失败。请核对授权是否过期，并使用不跳转的 HTTPS 直链。','Download failed. Check the expiry and use a direct HTTPS link without redirects.'],
  CONSENT_REQUIRED:['请先勾选同意。','Please give consent first.'],
  INVALID_ARCHIVE:['文件不是有效的工作台行情库。请检查格式和完整性。','Invalid QuantLab archive. Check the file format and integrity.'],
  INVALID_SOURCE:['请检查文件、下载地址或 SHA-256 校验值。','Check the file, URL or SHA-256 checksum.'],
  SIZE_MISMATCH:['文件不完整或超过 512 MiB。','The file is incomplete or exceeds 512 MiB.'],
  HASH_MISMATCH:['SHA-256 校验失败，未安装行情库。请向提供方核对文件及校验值。','SHA-256 mismatch. Nothing was installed. Verify the file and checksum with your provider.'],
  ALREADY_INSTALLED:['当前账户已有行情库，未覆盖文件。请刷新页面。','This profile already has an archive. Nothing was overwritten. Refresh the page.'],
  TRANSFER_IN_PROGRESS:['正在添加行情库，请等待当前任务结束。','An archive transfer is already in progress.'],
  TRANSFER_FAILED:['传输中断或磁盘空间不足，请检查后重试。','Transfer failed. Check the connection and free disk space.'],
  CANCELLED:['已取消。','Cancelled.']
}
function failure(code){
  return Error(tr(...(messages[code]||['无法连接本机服务，请重试。','Cannot reach the local service. Try again.'])))
}
function reset(){
  sessionStorage.removeItem('quantSession')
  history.replaceState(null,'',location.pathname)
  location.reload()
}
const post=data=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
export async function sessionFetch(path,options={}){
  const headers=new Headers(options.headers)
  headers.set('Authorization','Bearer '+sessionStorage.quantSession)
  const reply=await fetch(path,{...options,headers})
  if(reply.status===401){reset();throw Error(tr('请重新登录。','Sign in again.'))}
  return reply
}
export async function logout(){
  try{await sessionFetch('/api/account/logout',post({}))}
  finally{reset()}
}
async function authenticate({action,email,password}){
  let reply
  try{reply=await fetch('/api/account/'+action,post({email,password}))}
  catch{throw failure()}
  const data=await reply.json()
  if(!reply.ok||!data.token)throw failure(data.code)
  sessionStorage.quantSession=data.token
  return {id:data.id,email:data.email,hasArchive:data.hasArchive}
}
async function install({kind,url,sha256,file,consent,signal,onProgress}){
  if(consent!==true)throw failure('CONSENT_REQUIRED')
  const cancel=()=>sessionFetch('/api/archive/cancel',post({})).catch(()=>{})
  signal.addEventListener('abort',cancel,{once:true})
  try{
    const options=kind==='import'?{
      method:'POST',headers:{'Content-Type':'application/octet-stream','X-Archive-Consent':'yes','X-Archive-Size':String(file.size)},body:file
    }:post({url,sha256,consent})
    const response=await sessionFetch('/api/archive/'+kind,{...options,signal})
    if(!response.ok)throw failure((await response.json()).code)
    let pending=''
    const reader=response.body.pipeThrough(new TextDecoderStream()).getReader()
    while(true){
      const {done,value}=await reader.read()
      if(done)break
      const lines=(pending+value).split('\n')
      pending=lines.pop()
      for(const line of lines){
        if(!line)continue
        const event=JSON.parse(line)
        if(event.type==='progress')onProgress(event.received,event.total)
        if(event.type==='error')throw failure(event.code)
        if(event.type==='done')return
      }
    }
    throw failure('TRANSFER_FAILED')
  }catch(error){
    if(error instanceof TypeError||error instanceof SyntaxError)throw failure('TRANSFER_FAILED')
    throw error
  }finally{signal.removeEventListener('abort',cancel)}
}
export const addArchive=(initial=false)=>offerArchive({initial,install})

export async function loginWorkspace(){
  if(sessionStorage.quantSession){
    try{
      const reply=await fetch('/api/account',{headers:{Authorization:'Bearer '+sessionStorage.quantSession}})
      if(reply.ok)return await reply.json()
    }catch{}
    sessionStorage.removeItem('quantSession')
  }
  const user=await showLogin({authenticate})
  if(!user.hasArchive && await addArchive(true))localStorage['quantSourceV2:'+user.id]='archive'
  return user
}
