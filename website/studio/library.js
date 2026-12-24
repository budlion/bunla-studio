// A successful IndexedDB transaction is the boundary between "Saving" and "Saved".
// One tab may never silently overwrite another tab's newer draft.
import {validate,webDocument} from './score.js';
const newId = () => crypto.randomUUID?.() ?? Date.now() + '-' + Math.random();
export class Library {
  constructor() {
    this.jobs=Promise.resolve();
    this.revision=null;
    this.pending=0;
  }
  async open(){
    this.db=await new Promise((resolve,reject)=>{
      const req=indexedDB.open('bunla.studio.web',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('pieces');
      req.onerror=()=>reject(req.error);
      req.onblocked=()=>reject(Error('blocked'));
      req.onsuccess=()=>resolve(req.result);
    });
    this.db.onversionchange=()=>this.db.close();
    const row=await this.run('readonly',store=>store.get('draft'));
    // Own a draft only after reading its exact format. A future or damaged
    // project remains intact if the UI falls back to an example and autosaves.
    this.revision=Symbol('unreadable');
    const score=row ? validate(row.score) : undefined;
    this.revision=row?.id??null;
    return score;
  }
  run(mode,operation) {
    return new Promise((resolve,reject)=>{
      if(!this.db) return reject(Error('disabled'));
      const tx=this.db.transaction('pieces',mode);
      let error;
      tx.onabort=()=>reject(error || tx.error || Error('aborted'));
      const request=operation(tx.objectStore('pieces'),reason=>{error=Error(reason);tx.abort();});
      tx.oncomplete=()=>resolve(request?.result);
    });
  }
  write(score,{preserve=null}={}) {
    const id=newId();
    const value=structuredClone(webDocument(score));
    const previous=preserve&&structuredClone(webDocument(preserve));
    this.pending++;
    const job=this.jobs.then(()=>this.run('readwrite',(store,fail)=>{
      const request=store.get('draft');
      request.onsuccess=()=>{
        if((request.result?.id??null)!==this.revision) return fail('conflict');
        // Keep an accepted rehearsal and the project it displaces in the
        // same transaction. A failed snapshot must leave the draft intact.
        const date=Date.now();
        if(previous){
          const key=newId();
          store.add({id:key,score:previous,date,snapshot:true},key);
        }
        store.put({id,score:value,date},'draft');
      };
    })).then(()=>{this.revision=id;}).finally(()=>{this.pending--;});
    this.jobs=job.catch(()=>{});
    return job;
  }
  async keep(score){
    const id=newId();
    const date=Date.now();
    return this.run('readwrite',s=>s.add({id,date,score:webDocument(score),snapshot:true},id));
  }
  async versions(){
    const entries=await this.run('readonly',s=>s.getAll());
    const versions=[];
    for (const entry of entries) {
      if (!entry.snapshot) continue;
      try { versions.push({...entry,score:validate(entry.score)}); }
      catch { /* Keep unsupported snapshots on disk. Other versions still open. */ }
    }
    return versions.sort((a,b)=>b.date-a.date);
  }
}

export class History {
  constructor(){ this.undo=[];this.redo=[]; }
  push(before) {
    this.undo.push(before);
    if(this.undo.length>48) this.undo.shift();
    this.redo.length=0;
  }
  step(current,forward) {
    const source=forward?this.redo:this.undo;
    if(!source.length) return;
    (forward?this.undo:this.redo).push(current);
    return source.pop();
  }
}
