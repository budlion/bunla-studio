// Only the production job on main can publish data. There are no Cloudflare keys in CI.
import {createRemoteJWKSet, jwtVerify} from "jose"
const issuer="https://token.actions.githubusercontent.com"
const repo="budlion/bunla-studio"
const keys=createRemoteJWKSet(new URL(issuer+"/.well-known/jwks"))
const hex=/^[0-9a-f]{64}$/
export const audience="https://bunla-studio.app/_publisher"
export async function identity(token, verifier=keys) {
  const {payload:p}=await jwtVerify(token,verifier,{
    issuer,audience,algorithms:["RS256"],requiredClaims:["exp","iat","nbf","sha","run_number"],maxTokenAge:"6min"
  })
  if (p.repository!==repo || String(p.repository_id)!=="1501636673" ||
      String(p.repository_owner_id)!=="2281857" || p.ref!=="refs/heads/main" ||
      p.workflow_ref!==repo+"/.github/workflows/site.yml@refs/heads/main" ||
      p.environment!=="website" || p.runner_environment!=="github-hosted" ||
      !["push","workflow_dispatch","schedule"].includes(p.event_name) ||
      !/^[0-9a-f]{40}$/.test(p.sha) || !Number.isSafeInteger(Number(p.run_number))) throw Error("Unauthorized job")
  return p
}
const digest=async data=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",data)),v=>v.toString(16).padStart(2,"0")).join("")
export function references(data) {
  const refs=new Map()
  function add(hash,bytes) {
    if (!hex.test(hash)||!Number.isSafeInteger(bytes)||bytes<1||bytes>12*1024**2) throw Error("Invalid file")
    refs.set(hash,bytes)
  }
  if (!data.files["/index.html"] || !data.files["/room.js"] || !data.files["/SHA256SUMS.txt"]) throw Error("Missing entry point")
  for(const [path,file] of Object.entries(data.files)) {
    if(!/^\/[a-zA-Z0-9_.\/-]+$/.test(path)||path.includes("..")) throw Error("Invalid path")
    add(file.sha256,file.bytes)
  }
  if(!data.channels.preview && !data.channels.stable) throw Error("Missing release")
  for(const [channel,release] of Object.entries(data.channels)) {
    if(!/^v\d+\.\d+\.\d+(-[a-zA-Z0-9.-]+)?$/.test(release.version) ||
        channel!==(release.version.includes("-")?"preview":"stable") ||
        release.chunkSize!==8388608 || Object.keys(release.files).length!==2) throw Error("Invalid channel")
    for(const suffix of ["docs-and-skill","macOS-arm64-unsigned"]) {
      const name="Bunla-Studio-"+release.version.slice(1)+"-"+suffix+".zip"
      const file=release.files["/"+release.version+"/"+name]
      if(file.name!==name || !hex.test(file.sha256) || !Number.isSafeInteger(file.bytes) ||
         file.bytes<=0 || file.parts.length!==Math.ceil(file.bytes/release.chunkSize)) throw Error("Invalid archive")
      file.parts.forEach((part,i)=>add(part,Math.min(release.chunkSize,file.bytes-i*release.chunkSize)))
    }
  }
  return refs
}
const reply=(status,message="")=>new Response(message,{status,headers:{"Cache-Control":"no-store"}})
export async function publish(request,store,verify=identity) {
  if(request.method!=="PUT")return reply(405)
  const token=request.headers.get("Authorization")?.match(/^Bearer ([\w.-]+)$/)?.[1]
  if(!token)return reply(401)
  let subject
  try {subject=await verify(token)} catch {return reply(403)}
  const key=new URL(request.url).pathname.slice("/_publisher/".length)
  const size=Number(request.headers.get("content-length"))
  if(!Number.isInteger(size)||size<1||size>(key==="manifest"?131072:12*1024**2))return reply(413)
  if(hex.test(key)){
    const body=await request.arrayBuffer()
    if(await digest(body)!==key)return reply(422)
    await store.put("blob:"+key,body)
    return reply(201,"Stored")
  }
  if(key!=="manifest")return reply(404)
  const plan=await request.json()
  let refs
  try {refs=references(plan)} catch {return reply(422,"Bad manifest")}
  const previous=await store.get("live","json")
  if(plan.commit!==subject.sha || Number(subject.run_number)<(previous?.run||0))return reply(409,"Stale run")
  // Check staged blobs before switching the single live pointer. Never replace a published archive.
  let cursor
  do {
    const page=await store.list({prefix:"blob:",cursor})
    for(const item of page.keys)refs.delete(item.name.slice(5))
    if(page.list_complete||!refs.size)break
    cursor=page.cursor
  }while(cursor)
  if(refs.size)return reply(409,"Waiting for objects")
  const pending=[]
  for(const [channel,release] of Object.entries(plan.channels)) {
    const id="release:"+release.version
    const old=await store.get(id,"json")
    if(old && JSON.stringify(old.files)!==JSON.stringify(release.files))return reply(409,"Immutable release")
    if(!old)pending.push([id,JSON.stringify({...release,channel})])
  }
  for (const [id,data] of pending)await store.put(id,data)
  await store.put("live",JSON.stringify({files:plan.files,channels:plan.channels,commit:plan.commit,run:Number(subject.run_number)}))
  return reply(200,"Published")
}
