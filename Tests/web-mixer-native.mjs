// Apple silicon, from the repository root, with BUNLA_BIN set to Bunla.app/Contents/MacOS/Bunla.
// node Tests/web-mixer-native.mjs
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,readFileSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const moduleAt=name=>import(pathToFileURL(resolve('website/studio',name+'.js')));
const {toNative,fromJSON}=await moduleAt('score');
const {demo}=await moduleAt('presets');
assert.ok(process.env.BUNLA_BIN,'Set BUNLA_BIN to the built arm64 executable');
const dir=mkdtempSync(join(tmpdir(),'bunla-web-mix-'));
const home=join(dir,'home'),tmp=join(dir,'tmp');
mkdirSync(home);mkdirSync(tmp);
const save=(name,data)=>writeFileSync(join(dir,name),JSON.stringify(data,null,2)+'\n',{flag:'wx'});
const cli=(...args)=>execFileSync(resolve(process.env.BUNLA_BIN),['--cli','studio',...args],{
  cwd:dir,env:{HOME:home,CFFIXED_USER_HOME:home,TMPDIR:tmp+'/',PATH:'/usr/bin:/bin'},encoding:'utf8'
});
console.log('Results:',dir);

const sceneStudy=process.argv.includes('--scenes');
const web=demo(sceneStudy?'scenes':'parallel');
if(sceneStudy){
  assert.deepEqual(web.tracks[0].rigCues.map(c=>c.beat),[8,16,24]);
  assert.deepEqual(web.rooms.map(c=>c.beat),[16,24]);
}
const title=sceneStudy?'Four guitar sounds':'Parallel Canon';
const warnings=[],native=toNative(web,warnings);
assert.deepEqual(warnings,[]);
save(title+'.web.json',web);
save(title+'.native.json',native);
const source=join(dir,title+'.native.json');
assert.equal(native.parts[2].sidechain,native.parts[3].id);
assert.deepEqual(fromJSON(readFileSync(source,'utf8')),{score:web,warnings:[]});
cli('--from',source);
cli('--from',source,'--rate','48000','--bits','24','--tail','3','--only','audio','--out',join(dir,'render'));
const rendered=name=>readFileSync(join(dir,'render',name));
const report=JSON.parse(rendered('report.json'));
assert.ok(Number.isFinite(report.LUFS)&&Number.isFinite(report.dBTP)&&report.dBTP<0);
const wav=rendered('mix.wav');
assert.equal(wav.toString('ascii',0,4),'RIFF');
assert.equal(wav.toString('ascii',8,12),'WAVE');
assert.equal(wav.readUInt16LE(22),2);
assert.equal(wav.readUInt32LE(24),48000);
assert.equal(wav.readUInt16LE(34),24);
assert.ok(wav.length>48000*6*20&&wav.subarray(48000,48000*6).some(Boolean));
assert.deepEqual(fromJSON(rendered('project.json').toString()),{score:web,warnings:[]});
console.log('PASS native render and full Web round-trip',report.LUFS,'LUFS',report.dBTP,'dBTP');
