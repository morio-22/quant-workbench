import test from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {Readable} from 'node:stream'
import {createArchiveOpener} from '../server/archive-download.mjs'

const raw='https://files.example.org/prices.sqlite?signature=private-fixture'
const good={address:'93.184.216.34',family:4}
function mock({answers=[good],status=200,headers={},error,resolve}={}){
  const calls=[],lookups=[]
  const response=Object.assign(Readable.from([Buffer.from('first'),Buffer.from('second')]),{statusCode:status,headers})
  const open=createArchiveOpener({
    resolve:resolve||((name,options)=>{lookups.push([name,options]);return answers}),
    get(url,options,ready){
      calls.push({url,options})
      const request=new EventEmitter()
      request.setTimeout=(ms,action)=>{request.idle=ms;request.on('timeout',action)}
      request.destroy=e=>request.emit('error',e)
      queueMicrotask(()=>error?request.emit('error',error):ready(response))
      return request
    }
  })
  return {open,calls,lookups,response}
}
const safe=code=>error=>error.code===code && error.message===code && !error.cause

test('invalid schemes, credentials, fragments, local names and internal addresses never connect',async()=>{
  const {open,calls,lookups}=mock()
  for(const url of [
    '', 'file:///market.sqlite','http://files.example.org/','https:files.example.org/prices',
    'https://u:p@files.example.org/','https://@files.example.org/',raw+'#token',raw+'#',
    'https://localhost./','https://team.localhost/','https://router/','https://metadata.google.internal/',
    'https://server.local/','https://127.1/','https://0x7f000001/', 'https://0.0.0.0/',
    'https://10.0.0.5/','https://172.16.0.1/','https://169.254.169.254/latest','https://192.168.0.1/',
    'https://100.64.0.1/','https://224.0.0.1/','https://198.19.0.3/','https://[::1]/',
    'https://[::ffff:127.0.0.1]/','https://[fc00::1]/','https://[fe80::1]/','https://[2002:7f00:1::]/'
  ])await assert.rejects(open(url),safe('INVALID_URL'),url)
  assert.equal(calls.length,0)
  assert.equal(lookups.length,0)
})

test('any private DNS answer rejects the whole set including mapped IPv6 addresses',async()=>{
  for(const bad of [{address:'127.0.0.1',family:4},{address:'fd01::1',family:6},
    {address:'::ffff:192.168.1.1',family:6},{address:'192.0.2.22',family:4},
    {address:'2001:db8::a',family:6},{address:'2001:0000:1::f',family:6}]){
    const {open,calls}=mock({answers:[good,bad]})
    await assert.rejects(open(raw),safe('INVALID_URL'))
    assert.equal(calls.length,0)
  }
})

test('the socket gets a pinned public IP and validates TLS for the original host',async()=>{
  for(const answer of [good,{address:'2606:4700:4700::1111',family:6}]){
    const {open,calls,lookups,response}=mock({answers:[answer]})
    const result=await open(raw)
    assert.equal(result,response)
    assert.equal(lookups.length,1)
    assert.equal(lookups[0][1].all,true)
    const {url,options}=calls[0]
    assert.equal(new URL(url).hostname,'files.example.org')
    assert.equal(options.servername,'files.example.org')
    assert.equal(options.agent,false)
    assert.equal(options.rejectUnauthorized,true)
    const headers=new Headers(options.headers)
    assert.equal(headers.get('accept-encoding'),'identity')
    assert.equal(headers.has('authorization'),false)
    assert.equal(headers.has('cookie'),false)
    for(let i=0;i<2;i++){
      await new Promise((resolve,reject)=>options.lookup('files.example.org',{},(err,address,family)=>{
        if(err)return reject(err)
        assert.deepEqual({address,family},answer)
        resolve()
      }))
    }
    assert.equal(lookups.length,1)
    const chunks=[]
    for await(const chunk of result)chunks.push(chunk)
    assert.equal(Buffer.concat(chunks).toString(),'firstsecond')
  }
})

test('redirects, partial results, encoded and oversized responses are closed',async()=>{
  for(const options of [{status:301,headers:{location:'https://127.1/'}},{status:206},{status:404},
    {headers:{'content-encoding':'gzip'}},{headers:{'content-length':String(512*1024*1024+1)}},
    {headers:{'content-length':'invalid'}}]){
    const {open,calls,response}=mock(options)
    await assert.rejects(open(raw),safe('DOWNLOAD_FAILED'))
    assert.equal(calls.length,1)
    assert.equal(response.destroyed,true)
  }
})

test('resolver and transport failures are sanitized and cancellation prevents connection',async()=>{
  for(const options of [{resolve:()=>{throw Error(raw)}},{error:Error(raw)},{answers:[]}]){
    await assert.rejects(mock(options).open(raw),safe('DOWNLOAD_FAILED'))
  }
  const controller=new AbortController()
  const {open,calls}=mock({resolve:()=>{controller.abort();return [good]}})
  await assert.rejects(open(raw,controller.signal),safe('DOWNLOAD_FAILED'))
  await assert.rejects(open(raw,controller.signal),safe('DOWNLOAD_FAILED'))
  assert.equal(calls.length,0)
})
