import {createRequestHandler} from '../server/app.mjs'

export const appOrigin='quantlab://app'

export function internalURL(value) {
  try {
    const url=new URL(value)
    return url.protocol==='quantlab:' && url.host==='app' && !url.username && !url.password
  } catch { return false }
}

// Bridge the same request handler used on the web without a listening port,
// a preload API, renderer credentials, or a network proxy.
export function desktopHandler(options) {
  const dispatch=createRequestHandler(options)
  return function handle(request) {
    const origin=request.headers.get('origin')
    if(!internalURL(request.url) || (origin && origin!==appOrigin) ||
       !['GET','POST'].includes(request.method)) {
      return new Response('Forbidden',{status:403})
    }
    const {pathname,search}=new URL(request.url)
    if(pathname.startsWith('//'))return new Response('Not found',{status:404})
    const abort=new AbortController()
    const headers={host:'localhost'}
    for(const key of ['content-type','authorization','x-archive-consent','x-archive-size']){
      if(request.headers.has(key))headers[key]=request.headers.get(key)
    }
    const req={
      method:request.method, url:pathname+search,
      headers, signal:AbortSignal.any([request.signal,abort.signal]),
      async *[Symbol.asyncIterator]() {
        if(request.body) yield* request.body
      }
    }
    return new Promise((resolve,reject)=>{
      const headers=new Headers()
      let controller,closed=false
      const res={
        headersSent:false,
        setHeader(key,value){headers.set(key,value)},
        writeHead(status,extra){
          for(const [key,value] of Object.entries(extra))headers.set(key,value)
          const body=new ReadableStream({
            start(stream){controller=stream},
            cancel(){closed=true;abort.abort()}
          })
          this.headersSent=true
          resolve(new Response(body,{status,headers}))
        },
        write(chunk){
          if(!closed)controller.enqueue(typeof chunk==='string'?Buffer.from(chunk):chunk)
        },
        end(chunk){
          if(chunk!==undefined)this.write(chunk)
          if(!closed)controller.close()
          closed=true
        }
      }
      dispatch(req,res).catch(error=>{
        if(!res.headersSent)reject(error)
        else if(!closed)controller.error(error)
      })
    })
  }
}
