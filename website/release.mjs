// Shared by the publisher and the distribution Worker. Old unsigned KV entries
// and the original bootstrap predate these flags. They can never confer trust.
export function releaseTrust(release, channel) {
  const {version,files}=release
  if (!/^v\d+\.\d+\.\d+(-[a-zA-Z0-9.-]+)?$/.test(version) ||
      channel!==(version.includes("-")?"preview":"stable") ||
      release.chunkSize!==8388608 || Object.keys(files).length!==2) throw Error("Invalid channel")
  const {signed=false,notarized=false}=release
  if (typeof signed!=="boolean" || signed!==notarized ||
      ("signed" in release)!==("notarized" in release)) throw Error("Invalid trust flags")
  if (!signed && (("notarization" in release) ||
      (channel==="stable" && !/^v3\.2\.[012]$/.test(version)))) throw Error("Expected notarized Studio release")

  function archive(suffix) {
    const name="Bunla-Studio-"+version.slice(1)+"-"+suffix+".zip"
    const file=files["/"+version+"/"+name]
    if (file?.name!==name || typeof file.sha256!=="string" || !/^[0-9a-f]{64}$/.test(file.sha256) ||
        !Number.isSafeInteger(file.bytes) || file.bytes<=0) throw Error("Invalid archive")
    return file
  }
  archive("docs-and-skill")
  const mac=archive(signed?"macOS-arm64-signed":"macOS-arm64-unsigned")
  if (mac.bytes>536870912) throw Error("Oversized Mac update")
  if (signed) {
    const proof=release.notarization
    if (proof?.status!=="Accepted" || proof.teamID!=="5H73P267XH" ||
        proof.version!==version.slice(1) || proof.file!==mac.name ||
        proof.sha256!==mac.sha256 || Object.keys(proof).length!==5)
      throw Error("Invalid Mac notarization record")
  }
  return {signed,notarized}
}
