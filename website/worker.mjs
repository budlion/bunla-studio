import { selectBytes, invalidRange } from "./ranges.mjs"
import { publish } from "./publisher.mjs"
const types={wasm:"application/wasm",webmanifest:"application/manifest+json",zip:"application/zip",html:"text/html",css:"text/css",js:"text/javascript",json:"application/json",txt:"text/plain",md:"text/plain",xml:"application/xml",bandroom:"application/json",mp3:"audio/mpeg",mp4:"video/mp4",pdf:"application/pdf",webp:"image/webp",png:"image/png",svg:"image/svg+xml",woff2:"font/woff2"}
function headersFor(path,etag){
  const mime=types[path.split(".").pop()]||"application/octet-stream"
  const studio=path.startsWith("/studio/")
  const scripts=studio ? "script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'" : "script-src 'self'"
  return new Headers({
    ...(path.startsWith("/downloads/") ? {"Content-Disposition":"attachment"} : {}),
    "Content-Type":mime+(mime.startsWith("text/")?"; charset=utf-8":""),
    "ETag":etag, "Accept-Ranges":"bytes","Cache-Control":"public, max-age=0, must-revalidate, no-transform",
    "X-Content-Type-Options":"nosniff","Referrer-Policy":"strict-origin-when-cross-origin",
    "X-Frame-Options":"SAMEORIGIN","Permissions-Policy":["/studio/sketch.html","/studio/remote.html","/studio/index.html"].includes(path)
      ? "camera=(), microphone=(self), geolocation=()"
      : "camera=(), microphone=(), geolocation=()",
    "Content-Security-Policy":"default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; object-src 'none'; "+scripts+"; style-src 'self' 'unsafe-inline'; frame-ancestors 'self'; base-uri 'self'"
  })
}
export default {
  async fetch(request, env) {
    const url=new URL(request.url)
    if(url.pathname.startsWith("/_publisher/"))return publish(request,env.CONTENT)
    if(!["GET","HEAD"].includes(request.method))return new Response(null,{status:405,headers:{Allow:"GET, HEAD"}})
    if(url.pathname.startsWith("/download/")) {
      return env.RELEASES.fetch("https://download.bunla-studio.app"+url.pathname.slice(9),{method:request.method,headers:request.headers})
    }
    if (url.pathname==="/studio" || url.pathname==="/play") {
      url.pathname+="/"
      return Response.redirect(url.href,308)
    }
    if (url.pathname==="/studio/" || url.pathname==="/play/") url.pathname+="index.html"
    const status=url.pathname==="/build.json"
    const live=await env.CONTENT.get("live","json").catch(()=>null)
    if(status)return Response.json(live||{},{headers:{"Cache-Control":"no-store"},status:live?200:503})
    if(url.pathname==="/")url.pathname="/index.html"
    const file=live?.files[url.pathname]
    if(live&&!file)return new Response("Not found",{status:404})
    let bytes=file && await env.CONTENT.get("blob:"+file.sha256,"arrayBuffer").catch(()=>null)
    // Built-in assets keep the initial deployment available during KV propagation.
    let tag=file && '"'+file.sha256+'"'
    if(!bytes) {
      const fallback=await env.ASSETS.fetch(url)
      if(!fallback.ok)return fallback
      bytes=await fallback.arrayBuffer()
      tag=fallback.headers.get("ETag")||'"bootstrap"'
    }
    const headers=headersFor(url.pathname,tag)
    if(request.headers.get("If-None-Match")===tag)return new Response(null,{status:304,headers})
    const length=bytes.byteLength
    const {start,end,status:code}=selectBytes(request,length,tag)
    if(code===416)return invalidRange(length)
    if(code===206)headers.set("Content-Range","bytes "+start+"-"+end+"/"+length)
    headers.set("Content-Length",String(end-start+1))
    return new Response(request.method==="HEAD"?null:new Uint8Array(bytes,start,end-start+1),{headers,status:code})
  }
}
