import {createHash} from 'node:crypto'
import {createWriteStream,linkSync,lstatSync} from 'node:fs'
import {mkdir,mkdtemp,rm} from 'node:fs/promises'
import {dirname,isAbsolute,join} from 'node:path'
import {Transform} from 'node:stream'
import {pipeline} from 'node:stream/promises'

const limit=512*1024*1024
class InstallError extends Error {
  constructor(code){super(code);this.code=code}
}
function check(ok,code){if(!ok)throw new InstallError(code)}

// The caller owns the target path, source metadata and stream factory. Never
// derive a destination from a URL, a response header or a client filename.
export async function installArchive({target,consent,source,openStream,validate,onProgress,signal}) {
  check(consent===true,'CONSENT_REQUIRED')
  const active=()=>check(!signal?.aborted,'CANCELLED')
  active()
  check(typeof target==='string' && isAbsolute(target) && !target.includes('\0'),'INVALID_TARGET')
  const {bytes:expected,sha256,local}=source||{}
  check(expected===undefined && local!==true ||
    Number.isSafeInteger(expected) && expected>0 && expected<=limit,'INVALID_SOURCE')
  check(sha256===undefined && local===true ||
    typeof sha256==='string' && /^[a-f\d]{64}$/i.test(sha256),'INVALID_SOURCE')
  check(typeof openStream==='function' && typeof validate==='function','INVALID_SOURCE')

  let staging
  try {
    check(!lstatSync(target,{throwIfNoEntry:false}),'ALREADY_INSTALLED')
    const dir=dirname(target)
    await mkdir(dir,{recursive:true,mode:0o700})
    staging=await mkdtemp(join(dir,'.archive-'))
    const file=join(staging,'staging.sqlite')
    const hash=createHash('sha256')
    let bytes=0
    const meter=new Transform({
      writableObjectMode:true,
      transform(chunk,_encoding,callback){
        try {
          active()
          check(chunk instanceof Uint8Array,'TRANSFER_FAILED')
          bytes+=chunk.byteLength
          check(bytes<=(expected??limit),'SIZE_MISMATCH')
          hash.update(chunk)
          onProgress?.(bytes)
          callback(null,chunk)
        }catch(error){callback(error)}
      }
    })
    active()
    const input=await openStream(signal)
    check(typeof input?.[Symbol.asyncIterator]==='function','TRANSFER_FAILED')
    await pipeline(input,meter,createWriteStream(file,{flags:'wx',mode:0o600}),{signal})
    active()
    check(bytes>0 && (expected===undefined||bytes===expected),'SIZE_MISMATCH')
    const digest=hash.digest('hex')
    check(sha256===undefined||digest===sha256.toLowerCase(),'HASH_MISMATCH')
    let info
    try { info=await validate(file) }
    catch { throw new InstallError('INVALID_ARCHIVE') }
    active()
    check(info?.available===true,'INVALID_ARCHIVE')
    // Same-volume hard linking publishes the complete file atomically. Unlike
    // rename, it cannot replace an archive created during the transfer.
    try { linkSync(file,target) }
    catch(error) {
      if(error.code==='EEXIST')throw new InstallError('ALREADY_INSTALLED')
      throw error
    }
    return {...info,bytes,sha256:digest}
  }catch(error){
    active()
    if(error instanceof InstallError)throw error
    throw new InstallError('TRANSFER_FAILED')
  }finally{
    // This directory is exclusively allocated by mkdtemp, including any sidecar
    // files created while inspecting SQLite. Never remove the destination.
    if(staging)await rm(staging,{recursive:true,force:true,maxRetries:3,retryDelay:100})
  }
}
