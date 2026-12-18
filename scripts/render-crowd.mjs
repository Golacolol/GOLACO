// Deterministic stereo terraces, rendered offline so the match needs no synthesis work.
import {execFileSync} from "node:child_process";
const rate=24000, tau=2*Math.PI;
let seed=4298;
const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
for(const [name,seconds] of [["chant",12],["gasp",2.4],["applause",3.8],["swell",3.6]]){
  const frames=Math.round(rate*seconds), samples=new Float32Array(frames*2);
  function mix(i,v,p){
    samples[i*2]+=v*(1-p);
    samples[i*2+1]+=v*p;
  }
  const chant=name==="chant", gasp=name==="gasp", clap=name==="applause";
  for(let n=0;n<(clap?48:210);n++){
    const pan=.05+.9*rand(), base=chant?(rand()<.28?2:1)*(.945+.11*rand()):120+rand()*148;
    const notes=chant?[147,147,165,196,185,165,147,0,147,147,165,196,220,196,165,147]:[1];
    const lag=rand()*(gasp?.24:chant?.18:1.55);
    for(const [j,note] of notes.entries()){
      if(!note)continue;
      const start=Math.floor(rate*(lag+j*.66+rand()*.04));
      const duration=chant?.52+rand()*.18:gasp?.6+rand()*.86:1+rand()*1.5;
      let phase=rand()*tau,noise=0;
      for(let i=0;i<duration*rate && start+i<frames;i++){
        const t=i/rate,u=t/duration;
        const glide=gasp?1+.35*Math.sin(Math.PI*Math.min(1,u*2))-.32*u:chant?1-.05*u:1+.28*u;
        phase+=tau*base*note*(glide+.022*Math.sin(20*t+n))/rate;
        noise=.76*noise+rand()-.5;
        const voice=Math.sin(phase)+.73*Math.sin(phase*2)+.35*Math.sin(phase*3)+.22*Math.sin(phase*5)+noise*(chant?.5:1.5);
        mix(start+i,voice*Math.min(1,t*(gasp?28:9))*(1-u**3),pan);
      }
    }
  }
  for(let n=0;n<(clap?1750:chant?650:0);n++){
    const start=Math.floor(rate*(clap?rand()*3.1:Math.floor(rand()*16)*.66+rand()*.15));
    const p=rand(),gain=5+rand()*15;
    for(let i=0;i<1400;i++)mix(start+i,(rand()-.5)*gain*Math.exp(-i/242),p);
  }
  let peak=0;
  for(let i=0;i<frames;i++)for(let c=0;c<2;c++){
    const k=i*2+c;
    for(const d of [1429,2903,4909])if(i>d)samples[k]+=.21*samples[k-2*d];
    samples[k]*=Math.min(1,i/(rate*(chant?1.4:.05)),(frames-i)/(rate*(chant?2.3:.8)));
    peak=Math.max(peak,Math.abs(samples[k]));
  }
  for(let i=0;i<samples.length;i++)samples[i]=.86*Math.tanh(2*samples[i]/peak);
  execFileSync("ffmpeg",["-loglevel","error","-y","-f","f32le","-ar",String(rate),"-ac","2","-i","pipe:0",
    "-af","highpass=f=100,lowpass=f=6700","-b:a","112k","audio/"+name+".mp3"],{input:Buffer.from(samples.buffer)});
}
