import {DatabaseSync} from 'node:sqlite'
import {setImmediate as yieldToIO} from 'node:timers/promises'
import {archiveInfo} from './archive.mjs'
import {installArchive} from './archive-install.mjs'
import {openArchiveURL} from './archive-download.mjs'

const schema={
  meta:['key','value'],
  symbols:['code','exchange','kind','first','last','total','valid','invalid','zero','hash'],
  bars:['code','date','open','high','low','close','volume','amount','status']
}

async function validateArchive(file){
  const db=new DatabaseSync(file,{readOnly:true,allowExtension:false})
  try{
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON')
    const tables=db.prepare('PRAGMA main.table_list').all()
    if(tables.some(row=>row.type!=='table') ||
       db.prepare("SELECT 1 FROM sqlite_schema WHERE type='trigger' LIMIT 1").get())return
    for(const [table,fields] of Object.entries(schema)){
      if(!tables.some(row=>row.name===table))return
      const columns=db.prepare('PRAGMA main.table_xinfo('+table+')').all()
      if(!fields.every(name=>columns.some(col=>col.name===name && !col.hidden)))return
    }
    if(db.prepare('PRAGMA quick_check(1)').get()?.quick_check!=='ok')return
    // archiveInfo reads the complete metadata table. Bound it before reading
    // values supplied by an external archive into JS memory.
    if(db.prepare('SELECT 1 FROM meta LIMIT 1 OFFSET 128').get() ||
       db.prepare(`SELECT 1 FROM meta WHERE typeof(key)!='text' OR typeof(value)!='text'
         OR length(CAST(key AS BLOB))>128 OR length(CAST(value AS BLOB))>4096 LIMIT 1`).get())return
    const info=archiveInfo(file)
    if(!info.available || db.prepare('SELECT count(*) AS n FROM bars').get().n!==info.rowCount)return
    // Let any queued cancellation run before the installer publishes the file.
    await yieldToIO()
    return info
  }finally{db.close()}
}

export function archiveTransfers(openURL=openArchiveURL){
  const jobs=new Map()
  function cancel(id){
    const job=jobs.get(id)
    job?.abort()
    return Boolean(job)
  }
  async function transfer({req,res,path,json,body,user,archivePath}){
    if(!user?.id)return json({code:'AUTH_REQUIRED'},401)
    if(path==='/api/archive/cancel')return json({ok:true,cancelled:cancel(user.id)})
    const local=path==='/api/archive/import'
    if(!local && path!=='/api/archive/download')return json({code:'NOT_FOUND'},404)
    let streaming=false
    const begin=()=>{
      res.writeHead(200,{'Content-Type':'application/x-ndjson; charset=utf-8','Cache-Control':'no-store'})
      streaming=true
    }
    const send=event=>{
      if(!res.destroyed && !res.writableEnded)res.write(JSON.stringify(event)+'\n')
    }
    if(jobs.has(user.id)){
      begin()
      send({type:'error',code:'TRANSFER_IN_PROGRESS'})
      return res.end()
    }
    const controller=new AbortController()
    const abort=()=>controller.abort()
    jobs.set(user.id,controller)
    res.once?.('close',abort)
    req.signal?.addEventListener('abort',abort,{once:true})
    if(req.signal?.aborted || res.destroyed)abort()
    let downloadFailure
    try{
      const headers=req.headers
      const input=local?null:await body(req)
      const consent=local?headers['x-archive-consent']==='yes':input?.consent===true
      if(!consent)return json({code:'CONSENT_REQUIRED'},403)
      begin()
      const size=headers['x-archive-size']
      let total=local?Number(size):null, lastUpdate=0
      if(local && (headers['content-type']?.split(';')[0].trim().toLowerCase()!=='application/octet-stream' ||
          !/^[1-9]\d*$/.test(size) || (headers['content-length']!=null && Number(headers['content-length'])!==total))){
        return send({type:'error',code:'INVALID_SOURCE'})
      }
      const result=await installArchive({
        target:archivePath,consent,signal:controller.signal,validate:validateArchive,
        source:local?{local:true,bytes:total}:{sha256:input.sha256},
        async openStream(signal){
          if(local)return req
          try{
            const stream=await openURL(input.url,signal)
            total=Number(stream.headers?.['content-length']) || null
            return stream
          }catch(error){
            downloadFailure=error.code==='INVALID_URL'?'INVALID_URL':'DOWNLOAD_FAILED'
            throw error
          }
        },
        onProgress(received){
          const now=Date.now()
          if(now-lastUpdate>=125 || received===total){
            lastUpdate=now
            send({type:'progress',received,total})
          }
        }
      })
      send({type:'done',bytes:result.bytes,sha256:result.sha256})
    }catch(error){
      if(!res.headersSent)begin()
      const allowed=['INVALID_SOURCE','ALREADY_INSTALLED','SIZE_MISMATCH','HASH_MISMATCH','INVALID_ARCHIVE','CANCELLED']
      const code=controller.signal.aborted?'CANCELLED':downloadFailure ||
        (allowed.includes(error.code)?error.code:'TRANSFER_FAILED')
      send({type:'error',code})
    }finally{
      jobs.delete(user.id)
      req.signal?.removeEventListener('abort',abort)
      res.off?.('close',abort)
      if(streaming && !res.writableEnded && !res.destroyed)res.end()
    }
  }
  transfer.cancel=cancel
  return transfer
}
