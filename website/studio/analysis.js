// The audio engine bounces the current score, including mute, solo, effects
// tails and master. Keep the analysis worker separate from the live player.
import {t,btn,clamp} from './ui.js';
import {defaultMaster} from './score.js';

export async function analyzeMix({audio,score,dialog,modal,apply}){
  const title=t('Analyze mix','分析混音');
  const done=btn('close',null,t('Done','完成'));
  dialog(title,'<p id="mix-scan" role="status">'+t('Measuring the stereo mix…','正在分析立体声混音…')+'</p>'+done);
  const pending=modal.querySelector('#mix-scan');
  let worker=null;
  const canceled=()=>!modal.open||!pending.isConnected;
  const controller=new AbortController();
  try{
    const blob=await audio.wav(score);
    if(canceled())return;
    const data=await blob.arrayBuffer();
    if(canceled())return;
    const asset=globalThis.BUNLA_ASSETS?.['meter.js']??new URL('./meter.js',import.meta.url);
    worker=new Worker(asset,{type:'module'});
    const report=await new Promise((resolve,reject)=>{
      modal.addEventListener('close',()=>resolve(null),{signal:controller.signal});
      worker.onmessage=event=>resolve(event.data);
      worker.onerror=()=>reject(Error('Meter unavailable'));
      worker.postMessage(data,[data]);
    });
    if(!report||canceled())return;
    const {wave,peak,sample,lufs}=report;
    const reading=(name,value,unit)=>'<div><small>'+name+'</small><strong>'+(value==null?'—':value.toFixed(1))+'</strong> '+unit+'</div>';
    const bars=Array.from(wave,(a,i)=>{
      const h=Math.max(1,a*68);
      return '<rect x="'+3*i+'" y="'+(36-h/2)+'" width="2" height="'+h+'" rx="1"/>';
    }).join('');
    const summary='<svg viewBox="0 0 384 72" aria-hidden="true" class="mix-wave">'+bars+'</svg>'+
      '<div class="mix-readings">'+reading(t('Integrated','综合响度'),lufs,'LUFS')+reading(t('True peak','真峰值'),peak,'dBTP')+
      reading(t('Sample peak','采样峰值'),sample,'dBFS')+'</div>';
    if(lufs==null||peak==null){
      dialog(title,summary+'<p>'+t('No measurable programme. Check Mute and Solo.','没有可测量的信号，请检查静音和独奏。')+'</p>'+done);
      return;
    }
    const master=score.master??{...defaultMaster(),ratio:1,ceiling:-1};
    const limit=Math.min(-1,master.ceiling);
    dialog(title,summary+
      '<p>'+t('Stereo WAV · 48 kHz · Includes the reverb tail.','立体声 WAV · 48 kHz · 包含混响尾音。')+'</p>'+
      '<label class="field">'+t('Target loudness','目标响度')+' <select id="mix-goal">'+
      [-12,-14,-16,-18,-23].map(n=>'<option '+(n===-14?'selected':'')+' value="'+n+'">'+n+' LUFS</option>').join('')+'</select></label>'+
      '<p id="mix-advice" aria-live="polite"></p><p>'+t(
        'The estimate leaves headroom for true peaks. Measure again after compression or gain changes.',
        '预估值为真峰值保留余量。调整增益或压缩后请重新测量。')+'</p>'+
      '<div class="choices">'+done+'<button type="button" class="mint" id="mix-apply">'+t('Apply gain','应用增益')+'</button></div>');
    const goal=modal.querySelector('#mix-goal'), action=modal.querySelector('#mix-apply');
    let gain=master.gainDB;
    function suggest(){
      const shift=Math.min(Number(goal.value)-lufs,limit-peak);
      gain=clamp(Math.floor((master.gainDB+shift)*10)/10,-60,24);
      modal.querySelector('#mix-advice').textContent=t('Master gain','母带增益')+'  '+master.gainDB.toFixed(1)+' → '+gain.toFixed(1)+' dB';
      action.disabled=Math.abs(gain-master.gainDB)<.01;
    }
    action.onclick=()=>{modal.close();apply({...master,gainDB:gain});};
    goal.onchange=suggest;suggest();
  }catch{
    if(!canceled())dialog(title,'<p>'+t('The mix could not be measured. Try a shorter copy.','暂时无法分析，请尝试较短的工程副本。')+'</p>'+done);
  }finally{
    controller.abort();worker?.terminate();
  }
}
