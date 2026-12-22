import test from 'node:test'
import assert from 'node:assert/strict'
import {generateKeyPair,SignJWT} from "jose"
import {identity,publish,audience,references} from "../publisher.mjs"
import {selectBytes} from "../ranges.mjs"
import distribution from "../distribution/worker.mjs"
const sha="a".repeat(40)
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
  const plan={commit:sha,files:{"/index.html":file,"/room.js":file,"/SHA256SUMS.txt":file},
    channels:{preview:{files,version,chunkSize:8388608}}}
  assert.equal(references(plan).size,1)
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
function archiveRefs(stable) {
  const file={bytes:4,sha256:"a".repeat(64)}
  return references({channels:{stable},files:{"/index.html":file,"/room.js":file,"/SHA256SUMS.txt":file}})
}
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
