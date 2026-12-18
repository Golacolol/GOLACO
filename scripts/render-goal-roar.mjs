// Offline crowd synthesis. Run with Node and ffmpeg to rebuild the stereo sample.
import {execFileSync} from "node:child_process";
const rate=24000, frames=rate*6, samples=new Float32Array(frames*2);
let seed=4729;
const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
const tau=2*Math.PI;
function mix(i,v,pan){
  samples[i*2]+=v*(1-pan);
  samples[i*2+1]+=v*pan;
}
// Stagger the initial shout, then scatter higher calls and a longer lower roar.
for(let n=0;n<460;n++){
  const base=120+rand()*175, start=Math.floor(rate*(n<330 ? rand()**2*.5 : .4+rand()*2.7));
  const pan=.08+.84*rand(), duration=.7+rand()*2.7, bend=.2+rand()*.52;
  let phase=tau*rand(), noise=0;
  for(let i=0;i<duration*rate && start+i<frames;i++){
    const t=i/rate, u=t/duration;
    const pitch=base*(1+bend*Math.min(1,t*3.5)-.32*u+.042*Math.sin(t*16+base));
    phase+=tau*pitch/rate;
    noise=.7*noise+rand()-.5;
    const voice=Math.sin(phase)+.85*Math.sin(2*phase)+.62*Math.sin(3*phase)+
      .38*Math.sin(4*phase)+.23*Math.sin(6*phase)+.17*Math.sin(9*phase)+noise*1.4;
    mix(start+i,voice*Math.min(1,t*10)*(1-u*u),pan);
  }
}
for(let n=0;n<1800;n++){
  const start=Math.floor(rate*(.32+rand()*5.3)),pan=rand(),gain=4+rand()*11;
  for(let i=0;i<rate*.065;i++) mix(start+i,(rand()-.5)*gain*Math.exp(-i/320),pan);
}
let peak=0;
for(let i=0;i<frames;i++)for(let c=0;c<2;c++){
  const k=i*2+c;
  for (const d of [1081,2539,4273]) if(i>d) samples[k]+=.18*samples[k-2*d];
  samples[k]*=Math.min(1,(frames-i)/rate);
  peak=Math.max(peak,Math.abs(samples[k]));
}
for(let i=0;i<samples.length;i++) samples[i]=.88*Math.tanh(2*samples[i]/peak);
execFileSync("ffmpeg",["-loglevel","error","-y","-f","f32le","-ar",String(rate),"-ac","2","-i","pipe:0",
 "-af","highpass=f=95,lowpass=f=6700","-b:a","128k","audio/goal-roar.mp3"],{input:Buffer.from(samples.buffer)});
