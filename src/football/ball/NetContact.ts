export type NetPanel = "back" | "roof" | "side";
export interface NetHit { panel:NetPanel; x:number; y:number; z:number; speed:number }

// Damped spring response to a normal impulse. The short roof and side
// cords pull taut sooner than the longer back panel.
export const netRate=(panel:NetPanel)=>panel==="back" ? 15 : 40;

export function netStretch(panel:NetPanel, speed:number, age:number) {
  if(age<=0 || age>=.95) return 0;
  const rate=netRate(panel);
  return Math.min(34,speed)*Math.exp(-rate*age)*Math.sin(rate*age)/rate;
}
