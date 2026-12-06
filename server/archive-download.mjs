import {get as httpsGet} from 'node:https'
import {lookup as resolveHost} from 'node:dns/promises'
import {BlockList,isIP} from 'node:net'

const maxBytes=512*1024*1024
const reserved=new BlockList()
for(const cidr of [
  '0.0.0.0/8','10.0.0.0/8','100.64.0.0/10','127.0.0.0/8','169.254.0.0/16',
  '172.16.0.0/12','192.0.0.0/24','192.0.2.0/24','192.88.99.0/24','192.168.0.0/16',
  '198.18.0.0/15','198.51.100.0/24','203.0.113.0/24','224.0.0.0/4','240.0.0.0/4',
  '2001::/23','2001:db8::/32','2002::/16','3fff::/20'
]){
  const [ip,bits]=cidr.split('/')
  reserved.addSubnet(ip,Number(bits),isIP(ip)===6?'ipv6':'ipv4')
}
const globalV6=new BlockList()
globalV6.addSubnet('2000::',3,'ipv6')

function publicAddress({address,family}){
  if(!family || isIP(address)!==family || address.includes('%'))return false
  // This also rejects IPv4-mapped, NAT64, loopback, link-local and unique local IPv6.
  if(family===6 && !globalV6.check(address,'ipv6'))return false
  return !reserved.check(address,family===6?'ipv6':'ipv4')
}
const failure=(code='DOWNLOAD_FAILED')=>Object.assign(new Error(code),{code})
function parseAddress(raw){
  if(typeof raw!=='string'||raw.length>8192||!/^https:\/\/[^/?#]+/i.test(raw)||
    /[\s\\#\x00-\x1f\x7f]/.test(raw)||/^https:\/\/[^/?#]*@/i.test(raw))throw failure('INVALID_URL')
  let url
  try{url=new URL(raw)}catch{throw failure('INVALID_URL')}
  const host=url.hostname.replace(/^\[|\]$/g,'')
  const name=host.replace(/\.$/,'')
  if(!isIP(host) && (!name.includes('.') || /(^|\.)(localhost|local|internal|lan|home\.arpa|onion)$/i.test(name))){
    throw failure('INVALID_URL')
  }
  return {url,host}
}

async function addresses(host,resolve,signal){
  if(isIP(host))return [{address:host,family:isIP(host)}]
  let abort
  try{
    const cancelled=new Promise((_,reject)=>{
      abort=()=>reject(failure())
      signal.addEventListener('abort',abort,{once:true})
    })
    return await Promise.race([resolve(host,{all:true,verbatim:true}),cancelled])
  }catch{throw failure()}
  finally{signal.removeEventListener('abort',abort)}
}

// Request a new TLS connection for every consent. The OS resolver is consulted
// once, and the socket cannot fall back to a second, possibly rebound lookup.
export function createArchiveOpener({resolve=resolveHost,get=httpsGet}={}){
  return async function openArchiveURL(raw,signal){
    const {url,host}=parseAddress(raw)
    if(signal?.aborted)throw failure()
    const deadline=AbortSignal.timeout(15*60*1000)
    const stop=signal?AbortSignal.any([signal,deadline]):deadline
    const answers=await addresses(host,resolve,AbortSignal.any([stop,AbortSignal.timeout(15000)]))
    if(stop.aborted || !answers?.length)throw failure()
    if(!answers.every(publicAddress))throw failure('INVALID_URL')
    const {address,family}=answers[0]
    const options={
      agent:false,signal:stop,family,autoSelectFamily:false,rejectUnauthorized:true,
      servername:isIP(host)?'':host,
      lookup(_host,opts,callback){
        if(opts.all)callback(null,[{address,family}])
        else callback(null,address,family)
      },
      headers:{Accept:'application/octet-stream, application/vnd.sqlite3','Accept-Encoding':'identity'}
    }
    return new Promise((accept,reject)=>{
      try{
        const request=get(url,options,response=>{
          const size=response.headers['content-length']
          const coding=response.headers['content-encoding']
          if(stop.aborted || response.statusCode!==200 || (coding && coding.toLowerCase()!=='identity') ||
             (size!==undefined && (!/^\d+$/.test(size) || Number(size)>maxBytes || Number(size)<1))){
            response.destroy()
            reject(failure())
            return
          }
          // Pause before adding the meter so the installer sees the first byte.
          let received=0
          response.pause().on('data',chunk=>{
            received+=chunk.byteLength
            if(received>maxBytes)response.destroy(failure())
          })
          accept(response)
        })
        request.on('error',()=>reject(failure()))
        request.setTimeout(30000,()=>request.destroy(failure()))
      }catch{reject(failure())}
    })
  }
}

export const openArchiveURL=createArchiveOpener()
