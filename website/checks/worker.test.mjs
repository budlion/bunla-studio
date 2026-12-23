import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {generateKeyPair,SignJWT} from "jose"
import {identity,publish,audience,references} from "../publisher.mjs"
import {selectBytes} from "../ranges.mjs"
import distribution from "../distribution/worker.mjs"
import website from "../worker.mjs"
const sha="a".repeat(40)
const audioFiles=["/audio.html","/bunla-audio.js","/bunla-audio.css","/navigation.js",
  "/assets/BunlaAudio.svg","/assets/audio-console.png","/assets/audio-overview.png"]
const siteFiles=file=>Object.fromEntries(["/index.html","/room.js","/SHA256SUMS.txt",...audioFiles].map(path=>[path,file]))
const claims={repository:"budlion/bunla-studio",repository_id:"1501636673",repository_owner_id:"2281857",
  workflow_ref:"budlion/bunla-studio/.github/workflows/site.yml@refs/heads/main",
  event_name:"push",ref:"refs/heads/main",sha,run_number:"12",runner_environment:"github-hosted",environment:"website"}
test("only the selected main workflow may publish",async()=>{
  const {privateKey,publicKey}=await generateKeyPair("RS256")
  const sign=changes=>new SignJWT({...claims,...changes}).setProtectedHeader({alg:"RS256"})
    .setIssuedAt().setNotBefore("0s").setExpirationTime("5m")
    .setIssuer("https://token.actions.githubusercontent.com").setAudience(audience).sign(privateKey)
  assert.equal((await identity(await sign({}),publicKey)).sha,sha)
  for(const patch of [{event_name:"pull_request"},{ref:"refs/heads/dev"},{repository_id:1},{environment:"other"},{workflow_ref:"other"}])
    await assert.rejects(identity(await sign(patch),publicKey))
})
test("unauthorized, incomplete and stale uploads cannot switch the live pointer",async()=>{
  const hash="a".repeat(64), file={bytes:4,sha256:hash}
  const version="v3.2.0-preview.1",files={}
  for (const suffix of ["macOS-arm64-unsigned","docs-and-skill"]){
    const name="Bunla-Studio-3.2.0-preview.1-"+suffix+".zip"
    files["/"+version+"/"+name]={...file,name,parts:[hash]}
  }
  const plan={commit:sha,files:siteFiles(file),
    channels:{preview:{files,version,chunkSize:8388608}}}
  assert.equal(references(plan).size,1)
  for (const path of audioFiles) {
    const next = structuredClone(plan)
    delete next.files[path]
    assert.throws(()=>references(next), /Missing entry point/)
  }
  const db=new Map()
  const store={get:key=>JSON.parse(db.get(key)||"null"),put:(k,v)=>db.set(k,v),
    list:()=>({keys:[...db.keys()].map(name=>({name})),list_complete:true})}
  const put=(body,verify=async()=>claims,key="manifest",auth="Bearer test")=>publish(new Request(audience+"/"+key,
    {method:"PUT",body,headers:{Authorization:auth,"Content-Length":String(body.length)}}),store,verify)
  assert.equal((await put("test",undefined,hash,"")).status,401)
  assert.equal((await put("bad",undefined,hash)).status,422)
  const body=JSON.stringify(plan)
  assert.equal((await put(body)).status,409)
  assert.equal(db.size,0)
  db.set("blob:"+hash,"test")
  assert.equal((await put(body)).status,200)
  assert.equal(store.get("live").run,12)
  assert.equal((await put(body,async()=>({...claims,run_number:"9"}))).status,409)
  assert.equal((await put(body,async()=>({...claims,sha:"other"}))).status,409)
  assert.equal(store.get("live").run,12)
  db.set("live",JSON.stringify({...store.get("live"),channels:{preview:studioRelease("3.2.0-preview.10",false)}}))
  const rollback=await put(body)
  assert.equal(rollback.status,409)
  assert.match(await rollback.text(),/Older release/)
})
test("range requests across chunks and beyond the end",()=>{
  const range=Range=>selectBytes(new Request(audience,{headers:{Range}}),8388612,"tag")
  assert.deepEqual(range("bytes=-8"),{start:8388604,end:8388611,status:206})
  assert.equal(range("bytes=8388612-").status,416)
})

function studioRelease(tag,signed) {
  const version="v"+tag, files={}
  const mac="Bunla-Studio-"+tag+"-macOS-arm64-"+(signed?"signed":"unsigned")+".zip"
  const hash="a".repeat(64)
  for(const name of [mac,"Bunla-Studio-"+tag+"-docs-and-skill.zip"])
    files["/"+version+"/"+name]={name,bytes:4,sha256:hash,parts:[hash]}
  const release={version,files,chunkSize:8388608}
  if (signed) Object.assign(release,{signed:true,notarized:true,
    notarization:{version:tag,file:mac,sha256:hash,teamID:"5H73P267XH",status:"Accepted"}})
  return release
}
function distributionRequest(stable,url,method="GET") {
  const channels={stable,preview:studioRelease("3.2.0-preview.2",false)}
  return distribution.fetch(new Request("https://"+url,{method}),
    {CONTENT:{get:async key=>key==="live"?{channels}:key==="release:"+stable.version?stable:null}})
}
test("Studio distribution rejects versions the native client cannot parse",async()=>{
  for (const tag of ["3.2.4-beta.01","03.2.4-beta.1","3.2.4-beta..1"]) {
    const release=studioRelease(tag,true)
    const response=await distribution.fetch(new Request("https://update.bunla-studio.app/preview.json"),
      {CONTENT:{get:async()=>({channels:{preview:release}})}})
    assert.equal(response.status,404)
  }
})
function archiveRefs(stable) {
  const file={bytes:4,sha256:"a".repeat(64)}
  return references({channels:{stable},files:siteFiles(file)})
}

function audioRelease(tag) {
  const version="audio-v"+tag, name="Bunla-Audio-"+tag+"-macOS-arm64.zip"
  const hash=createHash("sha256").update("abcd").digest("hex")
  return {version,chunkSize:8388608,signed:true,notarized:true,
    files:{["/"+version+"/"+name]:{name,bytes:4,sha256:hash,parts:[hash]}},
    notarization:{version:tag,file:name,sha256:hash,teamID:"5H73P267XH",status:"Accepted"}}
}
const siteFile={bytes:4,sha256:"a".repeat(64)}
const audioPlan=channels=>({commit:sha,channels,files:siteFiles(siteFile)})
const update="https://update.bunla-studio.app/"
const download="https://download.bunla-studio.app"

test("both Audio feeds publish with Studio and serve only their verified ZIP",async t=>{
  const stable=studioRelease("3.2.3",true),preview=studioRelease("3.2.2-dev.1",false)
  const channels={stable,preview,"audio-stable":audioRelease("3.2.3"),"audio-preview":audioRelease("3.2.3-dev.1")}
  const db=new Map([["live",{channels:{stable,preview},run:11}]])
  const store={get:async key=>db.get(key)||null,put:async(k,v)=>db.set(k,JSON.parse(v)),
    list:()=>({keys:[...db.keys()].map(name=>({name})),list_complete:true})}
  const put=values=>{
    const body=JSON.stringify(audioPlan(values))
    return publish(new Request(audience+"/manifest",{method:"PUT",body,
      headers:{Authorization:"Bearer test","Content-Length":String(body.length)}}),store,async()=>claims)
  }
  db.set("blob:"+"a".repeat(64),"test")
  assert.equal((await put(channels)).status,409)
  assert.equal(db.get("live").run,11)
  db.set("blob:"+channels["audio-stable"].notarization.sha256,"abcd")
  assert.equal((await put(channels)).status,200)
  assert.equal((await put({stable,preview})).status,409)
  const changed=structuredClone(channels)
  Object.values(changed["audio-preview"].files)[0].bytes=3
  assert.equal((await put(changed)).status,409)
  assert.deepEqual(db.get("live").channels,channels)
  const fetch=(url,options)=>distribution.fetch(new Request(url,options),{CONTENT:store},{waitUntil:()=>{}})
  globalThis.FixedLengthStream=class extends TransformStream{constructor(){super()}}
  t.after(()=>{delete globalThis.FixedLengthStream})
  for(const channel of ["stable","preview"]) {
    const feed=await (await fetch(update+"audio-"+channel+".json")).json()
    const release=channels["audio-"+channel], {version}=release
    const [path]=Object.keys(release.files)
    const {name,sha256,bytes}=release.files[path]
    assert.deepEqual(feed,{version,channel,signed:true,notarized:true,
      releaseNotes:"https://github.com/budlion/bunla-studio/releases/tag/"+version,
      downloads:[{name,sha256,bytes,url:download+path}]})
    const head=await fetch(download+path,{method:"HEAD"})
    assert.equal(head.headers.get("Content-Length"),String(bytes))
    assert.equal(head.headers.get("Accept-Ranges"),"bytes")
    assert.equal(await (await fetch(download+"/"+version+"/SHA256SUMS")).text(),sha256+"  "+name+"\n")
    const partial=await fetch(download+path,{headers:{Range:"bytes=1-2"}})
    assert.equal(partial.status,206)
    assert.equal(await partial.text(),"bc")
    const proxy=await website.fetch(new Request("https://bunla-studio.app/download"+path),{RELEASES:{fetch}})
    assert.equal(await proxy.text(),"abcd")
    const studio=await (await fetch(update+channel+".json")).json()
    assert.equal(studio.version,channels[channel].version)
    assert.equal(studio.downloads.length,2)
  }
})

test("Audio is optional, with no Studio or seed fallback",async()=>{
  const stable=studioRelease("3.2.2",false)
  for(const live of [null,{channels:{stable}}]){
    const fetch=path=>distribution.fetch(new Request(update+path),{CONTENT:{get:async()=>live}})
    for(const path of ["audio-stable.json","audio-preview.json","audio.json"])
      assert.equal((await fetch(path)).status,404)
    assert.equal((await (await fetch("preview.json")).json()).version,"v3.2.0-preview.1")
  }
})

test("publisher and Worker reject invalid Audio proofs, tags, files and mixed channels",async()=>{
  const good=audioRelease("3.2.3-dev.1"), stable=studioRelease("3.2.3",true)
  const key="audio-preview", proof=good.notarization
  const [path]=Object.keys(good.files)
  const withParts=parts=>({...good,files:{[path]:{...good.files[path],parts}}})
  for(const label of ["beta","dev","preview","rc"])
    assert.equal(references(audioPlan({stable,[key]:audioRelease("3.2.3-"+label+".1")})).size,2)
  for(const bad of [audioRelease("3.2.3-dev.01"),audioRelease("3.2.3-other.1"),
    withParts(undefined),withParts([]),withParts(["0".repeat(64)]),{...good,channel:"preview"},
    {...good,signed:false,notarized:false,notarization:undefined},
    {...good,notarized:false},{...good,notarization:null},
    {...good,notarization:{...proof,teamID:"OTHER"}},{...good,notarization:{...proof,version:good.version}},
    {...good,notarization:{...proof,sha256:"0".repeat(64)}},{...good,notarization:{...proof,status:"Rejected"}},
    {...good,files:{...good.files,...stable.files}}]){
    const channels={stable,[key]:bad}
    assert.throws(()=>references(audioPlan(channels)))
    const env={CONTENT:{get:async id=>id==="live"?{channels}:bad}}
    for(const uri of [update+key+".json",download+Object.keys(bad.files)[0]])
      assert.equal((await distribution.fetch(new Request(uri,{method:"HEAD"}),env)).status,404)
  }
  for(const [channel,release] of [["audio-stable",good],["preview",good],["audio-preview",stable],
    ["audio-stable",stable],["stable",audioRelease("3.2.3")]]) {
    const channels={stable,[channel]:release}
    assert.throws(()=>references(audioPlan(channels)))
    const env={CONTENT:{get:async()=>({channels})}}
    assert.equal((await distribution.fetch(new Request(update+channel+".json"),env)).status,404)
  }
})
test("signed stable and unsigned legacy channels keep distinct feed flags and immutable URLs",async()=>{
  for(const [tag,signed] of [["3.2.2",false],["3.2.3",true]]) {
    const release=studioRelease(tag,signed)
    assert.equal(archiveRefs(release).size,1)
    const feed=await (await distributionRequest(release,"update.bunla-studio.app/stable.json")).json()
    assert.equal(feed.signed,signed)
    assert.equal(feed.notarized,signed)
    const name="Bunla-Studio-"+tag+"-macOS-arm64-"+(signed?"signed":"unsigned")+".zip"
    const url="download.bunla-studio.app/v"+tag+"/"+name
    assert.equal(feed.downloads.find(item=>item.name===name).url,"https://"+url)
    const head=await distributionRequest(release,url,"HEAD")
    assert.equal(head.status,200)
    assert.equal(head.headers.get("Content-Length"),"4")
    const preview=await (await distributionRequest(release,"update.bunla-studio.app/preview.json")).json()
    assert.equal(preview.signed,false)
    assert.equal(preview.notarized,false)
  }
})
test("neither publisher nor distribution accepts an unproven signed ZIP or a stable downgrade",async()=>{
  const good=studioRelease("3.2.3",true)
  for (const release of [studioRelease("3.2.3",false),{...good,signed:"true"},{...good,notarized:false},
      {...good,notarization:null},{...good,notarization:{...good.notarization,teamID:"OTHER"}},
      {...good,notarization:{...good.notarization,file:"another.zip"}},
      {...good,notarization:{...good.notarization,version:"3.2.2"}},
      {...good,notarization:{...good.notarization,status:"Rejected"}},
      {...good,notarization:{...good.notarization,sha256:"b".repeat(64)}}]) {
    assert.throws(()=>archiveRefs(release))
    assert.equal((await distributionRequest(release,"update.bunla-studio.app/stable.json")).status,404)
    const path=Object.keys(release.files)[0]
    assert.equal((await distributionRequest(release,"download.bunla-studio.app"+path,"HEAD")).status,404)
  }
})
