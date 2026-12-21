import test from 'node:test'
import assert from 'node:assert/strict'
import {generateKeyPair,SignJWT} from "jose"
import {identity,publish,audience,references} from "../publisher.mjs"
import {selectBytes} from "../ranges.mjs"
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
