// Measure the exact stereo PCM16 bounce in a worker. Adapt the native Meter3
// K-weighting coefficients to 48 kHz and use the same three fractional phases.
function biquad(b0,b1,b2,a0,a1,a2){
  const b=b0/a0,c=b1/a0,d=b2/a0,f=a1/a0,g=a2/a0;
  let z1=0,z2=0;
  return x=>{
    const y=b*x+z1;
    z1=c*x-f*y+z2;
    z2=d*x-g*y;
    return y;
  };
}
function weighted(rate){
  const q=.7071752369554196,k=Math.tan(Math.PI*1681.974450955533/rate);
  const h=10**(3.999843853973347/20),b=h**.4996667741545416;
  const shelf=biquad(h+b*k/q+k*k,2*(k*k-h),h-b*k/q+k*k,1+k/q+k*k,2*(k*k-1),1-k/q+k*k);
  const j=Math.tan(Math.PI*38.13547087602444/rate),a=j/.5003270373238773,d=1+a+j*j;
  const high=biquad(1,-2,1,1,2*(j*j-1)/d,(1-a+j*j)/d);
  return x=>high(shelf(x));
}
const phases=[1,2,3].map(phase=>{
  const taps=Float64Array.from({length:32},(_,i)=>{
    const x=(i-15-phase/4)*Math.PI;
    return Math.sin(x)/x*(.42+.5*Math.cos(x/16)+.08*Math.cos(x/8));
  });
  const sum=taps.reduce((n,v)=>n+v,0);
  return taps.map(v=>v/sum);
});
const db=p=>p>0?20*Math.log10(p):null;
export function measure(pcm,rate=48000){
  const frames=pcm.length/2, step=rate/10, left=weighted(rate),right=weighted(rate);
  const energy=[],gates=[],wave=new Float32Array(128);
  let chunk=0,peak=0,sample=0;
  // A fixed scratch block includes zero padding and overlaps at both edges.
  const block=8192,buffer=new Float32Array(2*(block+32));
  for(let offset=0;offset<frames;offset+=block){
    const n=Math.min(block,frames-offset),start=Math.max(0,offset-15);
    buffer.fill(0);
    buffer.set(pcm.subarray(2*start,2*(offset+n+16)),2*(start+15-offset));
    for(let i=0;i<n;i++){
      const pos=(offset+i)*2,l=pcm[pos]/32768,r=pcm[pos+1]/32768;
      const amp=Math.max(Math.abs(l),Math.abs(r)),bin=Math.floor((offset+i)*128/frames);
      wave[bin]=Math.max(wave[bin],amp);
      sample=Math.max(sample,amp);
      chunk+=left(l)**2+right(r)**2;
      if((offset+i+1)%step===0){
        const m=energy.push(chunk);chunk=0;
        if(m>=4)gates.push((energy[m-4]+energy[m-3]+energy[m-2]+energy[m-1])/(4*step));
      }
    }
    for(const taps of phases){
      for(let i=0;i<2*n;i+=2){
        let l=0,r=0;
        for(let k=0;k<32;k++){
          const t=taps[k];
          l+=t*buffer[i+2*k];r+=t*buffer[i+2*k+1];
        }
        peak=Math.max(peak,Math.abs(l),Math.abs(r));
      }
    }
  }
  if(!gates.length)gates.push((energy.reduce((sum,x)=>sum+x,0)+chunk)/Math.max(frames,1));
  const mean=a=>a.reduce((sum,v)=>sum+v,0)/Math.max(a.length,1);
  const absolute=gates.filter(e=>e>10**((-70+.691)/10));
  const threshold=mean(absolute)/10;
  const gated=mean(absolute.filter(e=>e>threshold));
  return {wave,seconds:frames/rate,peak:db(Math.max(sample,peak/32768)),
    sample:db(sample),lufs:gated>0?-.691+10*Math.log10(gated):null};
}

if(typeof WorkerGlobalScope!=='undefined'&&self instanceof WorkerGlobalScope){
  self.onmessage=({data})=>self.postMessage(measure(new Int16Array(data,44)));
}
