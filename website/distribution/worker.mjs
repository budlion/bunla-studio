import seed from "./release.json" with { type:"json" }
import { selectBytes, invalidRange } from "../ranges.mjs"
import { releaseTrust } from "../release.mjs"
const home = "https://bunla-studio.app/"
const download = "https://download.bunla-studio.app"
function metadata(release,channel) {
  return JSON.stringify({
    version:release.version,channel,...releaseTrust(release,channel),
    releaseNotes:"https://github.com/budlion/bunla-studio/releases/tag/"+release.version,
    downloads:Object.entries(release.files).map(([path,{bytes,name,sha256}])=>({bytes,name,sha256,url:download+path}))
  },null,2)
}
const missing = () => new Response("Not found", { status: 404 })
function text(request, value, mime) {
  return new Response(request.method === "HEAD" ? null : value, { headers: {
    "Content-Type": mime+"; charset=utf-8", "Cache-Control": "public, max-age=300",
    "X-Content-Type-Options": "nosniff"
  }})
}

// The asset binding serves whole files. Stream whole parts without copying;
// buffer at most one 8 MiB part at a time for an unaligned range boundary.
async function streamParts(destination, env, file, start, end, origin) {
  const size = seed.chunkSize
  try {
    for (let part=Math.floor(start/size); part<=Math.floor(end/size); part++) {
      const res = file.parts
        ? new Response(await env.CONTENT.get("blob:"+file.parts[part],"stream"))
        : await env.ASSETS.fetch(origin+"/"+file.sha256+"-"+part+".bin")
      if (res.status !== 200 || !res.body) throw new Error("Missing release asset")
      const base = part*size
      const limit = Math.min(size, file.bytes-base)
      const low = Math.max(0, start-base)
      const high = Math.min(limit, end-base+1)
      if (!low && high===limit) {
        await res.body.pipeTo(destination, { preventClose: true })
      } else {
        const buf = await res.arrayBuffer()
        const writer = destination.getWriter()
        try { await writer.write(new Uint8Array(buf, low, high-low)) }
        finally { writer.releaseLock() }
      }
    }
    await destination.close()
  } catch (error) {
    await destination.abort(error).catch(()=>{})
  }
}
export default {
  async fetch(request, env, context) {
    const url=new URL(request.url), path=url.pathname
    if (!["GET","HEAD"].includes(request.method)) return new Response(null,{status:405,headers:{Allow:"GET, HEAD"}})
    if (url.hostname === "www.bunla-studio.app")
      return Response.redirect("https://bunla-studio.app"+path+url.search, 301)
    if (url.hostname === "docs.bunla-studio.app") {
      if (!["/","/zh","/zh-CN","/en"].includes(path)) return missing()
      const lang = path === "/en" || (path === "/" && (url.searchParams.get("lang") || request.headers.get("Accept-Language") || "zh").toLowerCase().startsWith("en")) ? "en" : "zh-CN"
      return Response.redirect(home+"Bunla-Studio-Guide-"+lang+".pdf",302)
    }
    if (url.hostname === "update.bunla-studio.app")
      {
        if(!["/","/preview.json","/stable.json"].includes(path)) return missing()
        const live=await env.CONTENT.get("live","json").catch(()=>null)
        const channel=path==="/stable.json"?"stable":"preview"
        const info=live?.channels[channel] || (channel==="preview"?seed:null)
        if (!info) return missing()
        try { return text(request,metadata(info,channel),"application/json") }
        catch { return missing() }
      }
    if (url.hostname !== "download.bunla-studio.app") return missing()
    if (path==="/") return Response.redirect(home+"#download",302)
    const version=path.split("/")[1]
    if (!/^v[0-9a-zA-Z.-]{1,64}$/.test(version))return missing()
    const release=version===seed.version?seed:await env.CONTENT.get("release:"+version,"json")
    if (release?.version!==version)return missing()
    try { releaseTrust(release,version.includes("-")?"preview":"stable") }
    catch { return missing() }
    const checksums=Object.values(release.files).map(f=>f.sha256+"  "+f.name+"\n").join("")
    if (path==="/"+release.version+"/SHA256SUMS") return text(request,checksums,"text/plain")
    const file=release.files[path]
    if (!file) return missing()
    const tag='"'+file.sha256+'"'
    const headers=new Headers({"Content-Type":"application/zip","Content-Disposition":'attachment; filename="'+file.name+'"',
      "Cache-Control":"public, max-age=31536000, immutable, no-transform","Accept-Ranges":"bytes", ETag:tag,
      "X-Content-Type-Options":"nosniff","Access-Control-Allow-Origin":"*","Access-Control-Expose-Headers":"Content-Range, ETag"})
    if (request.headers.get("If-None-Match")===tag) return new Response(null,{status:304,headers})
    const {start,end,status}=selectBytes(request,file.bytes,tag)
    if (status===416) return invalidRange(file.bytes)
    if (status===206) headers.set("Content-Range","bytes "+start+"-"+end+"/"+file.bytes)
    headers.set("Content-Length",String(end-start+1))
    if (request.method==="HEAD") return new Response(null,{headers,status})
    const {readable,writable}=new FixedLengthStream(end-start+1)
    context.waitUntil(streamParts(writable,env,file,start,end,url.origin))
    return new Response(readable,{headers,status})
  }
}
