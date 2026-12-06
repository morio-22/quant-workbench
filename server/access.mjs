import {join,resolve} from 'node:path'
import {accountStore} from './accounts.mjs'
import {archiveInfo} from './archive.mjs'
import {archiveTransfers} from './archive-transfer.mjs'

// Only the local account store can select a profile. Never accept a path or ID from a client.
export function accountGate({dataDir,openURL}){
  const root=resolve(dataDir), accounts=accountStore(root), transfer=archiveTransfers(openURL)
  const directory=id=>join(root,'profiles',id)
  const file=id=>join(directory(id),'market.sqlite')
  function describe(user){
    return {...user,hasArchive:archiveInfo(file(user.id)).available}
  }
  return async function authorize({req,res,path,json,body}){
    const post=req.method==='POST'
    if(post&&(path==='/api/account/register'||path==='/api/account/login')){
      const input=await body(req)
      try{
        const result=path.endsWith('/register')?await accounts.register(input):await accounts.login(input)
        json(describe(result))
      }catch(e){
        const statuses={EMAIL_INVALID:400,PASSWORD_INVALID:400,EMAIL_EXISTS:409,LOGIN_FAILED:401,RATE_LIMIT:429}
        if(Object.hasOwn(statuses,e.code))json({code:e.code},statuses[e.code])
        else json({code:'ACCOUNT_STORAGE'},500)
      }
      return
    }
    const token=/^Bearer ([\w-]{43})$/.exec(req.headers.authorization||'')?.[1]
    const user=accounts.session(token)
    if(!user){json({code:'UNAUTHORIZED'},401);return}
    if(req.method==='GET'&&path==='/api/account'){json(describe(user));return}
    if(post&&path==='/api/account/logout'){
      accounts.logout(token)
      transfer.cancel(user.id)
      json({ok:true})
      return
    }
    const archivePath=file(user.id)
    if(post&&['/api/archive/import','/api/archive/download','/api/archive/cancel'].includes(path)){
      await transfer({req,res,path,json,body,user,archivePath})
      return
    }
    return {id:user.id,dir:directory(user.id),archivePath}
  }
}
