import type { SavedSettings } from "./SaveManager";

type Quality = SavedSettings["graphicsPreset"];

// Limit just the 3D drawing buffer. Menus, HUD and input stay in CSS pixels.
export function renderRatio(quality:Quality, width:number, height:number, dpr:number){
  const cap={LOW:1,MEDIUM:1.35,HIGH:2,VERY_HIGH:2.5}[quality];
  const pixels={LOW:1600000,MEDIUM:2500000,HIGH:4400000,VERY_HIGH:8300000}[quality];
  return Math.min(dpr,cap,Math.sqrt(pixels/Math.max(1,width*height)));
}

/** Respond to sustained frame pressure, ignoring single stalls and hidden tabs. */
export class RenderBudget {
  private ceiling=1;
  private last=-1;
  private elapsed=0;
  private frames=0;
  private slow=0;
  private fast=0;
  ratio=1;

  reset(max:number){
    this.last=-1;
    this.elapsed=this.frames=this.slow=this.fast=0;
    this.ceiling=this.ratio=max;
    return max;
  }

  sample(now:number,playing:boolean){
    const delta=now-this.last;
    const start=this.last<0;
    this.last=now;
    if(!playing) {
      if(this.ratio!==this.ceiling) return this.reset(this.ceiling);
      this.elapsed=this.frames=this.slow=this.fast=0;
      return;
    }
    if(start || delta<=0 || delta>250){
      this.elapsed=this.frames=this.slow=this.fast=0;
      return;
    }
    this.elapsed+=Math.min(delta,60);
    this.frames++;
    if(this.elapsed<1000) return;
    const ms=this.elapsed/this.frames;
    this.elapsed=this.frames=0;
    this.slow=ms>23 ? this.slow+1 : 0;
    this.fast=ms<17.8 ? this.fast+1 : 0;
    // Two slow seconds to ease pressure, eight stable seconds to sharpen.
    const floor=Math.min(this.ceiling,Math.max(.85,this.ceiling*.65));
    const next=this.slow>=2 ? Math.max(floor,this.ratio-this.ceiling*.125) :
      this.fast>=8 ? Math.min(this.ceiling,this.ratio+this.ceiling*.125) : this.ratio;
    if(Math.abs(next-this.ratio)<.001) return;
    this.slow=this.fast=0;
    return this.ratio=next;
  }
}
