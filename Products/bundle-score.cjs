// Reuse Studio's file validators and tempo clock without shipping a server.
const {buildSync} = require(require.resolve('esbuild', {paths:[__dirname + '/../website']}))
const result = buildSync({
  stdin: {
    contents: 'export { fromJSON, fromMidi, describe, validate, webDocument, toMidi } from "./score.js"; export * from "./engine/tempo.js"; export {reviewID} from "./review-notes.js"',
    resolveDir: __dirname + '/../website/studio',
  },
  bundle:true, platform:'browser', format:'iife', globalName:'SuiteScore',
  target:['safari16','chrome110'], minify:true, write:false,
})
process.stdout.write(result.outputFiles[0].text)
