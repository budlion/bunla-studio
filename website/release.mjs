// Shared by the publisher and the distribution Worker. Old unsigned KV entries
// and the original bootstrap predate these flags. They can never confer trust.
export function releaseTrust(release, key) {
  const {version,files}=release
  const tag=version.replace(/^audio-/,"")
  const audio=tag!==version
  const valid=audio
    ? /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-(dev|preview|beta|rc)\.(0|[1-9]\d*))?$/
    : /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)*)?$/
  const suffix=tag.slice(tag.indexOf("-")+1)
  if (tag.includes("-") && suffix.split(".").some(id=>/^0\d+$/.test(id))) throw Error("Invalid prerelease")
  const channel=tag.includes("-")?"preview":"stable"
  const expected=audio?"audio-"+channel:channel
  if (!valid.test(tag) || tag.length>65 || (key!==undefined && key!==expected) ||
      (release.channel!==undefined && release.channel!==expected) ||
      release.chunkSize!==8388608 || Object.keys(files).length!==(audio?1:2)) throw Error("Invalid channel")
  const {signed=false,notarized=false}=release
  if (typeof signed!=="boolean" || signed!==notarized ||
      ("signed" in release)!==("notarized" in release)) throw Error("Invalid trust flags")
  if (!signed && (audio || ("notarization" in release) ||
      (channel==="stable" && !/^v3\.2\.[012]$/.test(version)))) throw Error("Expected notarized Mac release")

  function archive(suffix) {
    const name=(audio?"Bunla-Audio-":"Bunla-Studio-")+tag.slice(1)+"-"+suffix+".zip"
    const file=files["/"+version+"/"+name]
    if (file?.name!==name || typeof file.sha256!=="string" || !/^[0-9a-f]{64}$/.test(file.sha256) ||
        !Number.isSafeInteger(file.bytes) || file.bytes<=0) throw Error("Invalid archive")
    // Only the Studio bootstrap can resolve an archive without KV parts.
    if (audio || "parts" in file) {
      if (!Array.isArray(file.parts) || file.parts.length!==Math.ceil(file.bytes/release.chunkSize) ||
          file.parts.some(hash=>typeof hash!=="string" || !/^[0-9a-f]{64}$/.test(hash)) ||
          (file.parts.length===1 && file.parts[0]!==file.sha256)) throw Error("Invalid archive parts")
    }
    return file
  }
  if (!audio) archive("docs-and-skill")
  const mac=archive(audio?"macOS-arm64":signed?"macOS-arm64-signed":"macOS-arm64-unsigned")
  if (mac.bytes>536870912) throw Error("Oversized Mac update")
  if (signed) {
    const proof=release.notarization
    if (proof?.status!=="Accepted" || proof.teamID!=="5H73P267XH" ||
        proof.version!==tag.slice(1) || proof.file!==mac.name ||
        proof.sha256!==mac.sha256 || Object.keys(proof).length!==5)
      throw Error("Invalid Mac notarization record")
  }
  return {channel,signed,notarized}
}
