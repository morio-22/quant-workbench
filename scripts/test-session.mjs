import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'

// Use only a disposable loopback server. Seed the tab once so reloads still exercise session restoration.
export async function registerTestSession(page,root){
  const {origin,hostname}=new URL(root)
  assert.equal(hostname,'127.0.0.1')
  await page.goto(origin+'/?check=login',{waitUntil:'commit'})
  await page.locator('#access-toggle').waitFor()
  const email='browser-'+randomUUID()+'@example.test'
  const response=await page.request.post(origin+'/api/account/register',{
    data:{email,password:randomUUID()},maxRedirects:0
  })
  assert.ok(response.ok(),'Local registration failed ('+response.status()+')')
  const account=await response.json()
  assert.equal(account.email,email)
  assert.ok(account.id&&account.token)
  assert.equal(account.hasArchive,false,'A fresh account inherited an archive')
  await page.evaluate(token=>{sessionStorage.quantSession=token},account.token)
  return async path=>{
    assert.ok(path.startsWith('/api/'))
    const result=await page.request.get(origin+path,{
      headers:{Authorization:'Bearer '+account.token},maxRedirects:0
    })
    assert.ok(result.ok(),'GET '+path+' failed ('+result.status()+')')
    return result
  }
}
