// The crew neck drops at the sternum and stays high behind the neck.
function neckline(p,a) {
  p.y-=Math.max(0,Math.cos(a))**2*45*fr.smoothstep(p.y,465,575);
}

function cloth(p,a) {
  const x=Math.abs(p.x), y=p.y, front=Math.max(0,Math.cos(a));
  const ripple=3*ce(y-98,65)*Math.sin(.095*y+4*Math.sin(3*a))+
    1.8*Math.sin(11*a+.011*y)*ce(y-190,170)+
    2.4*Math.sin(y*.104+x*.056)*ce(x-158,34)*ce(y-328,72);
  p.x+=Math.sin(a)*ripple;
  // Flatten the front across the ribs, with a subtle dip at the sternum.
  p.z+=Math.cos(a)*ripple+front*(13*ce(x-101,69)*ce(y-405,68)
    -4*ce(x,25)*ce(y-409,55)+4*ce(x-75,61)*ce(y-485+x*.18,15));
  neckline(p,a);
}

function relaxedHand(glove) {
  // Left/right are mirrored at the wrist. Fingertips curl towards the thigh.
  const palm=ri([[-96,4,18],[-89,16,35],[-77,19,42],[-58,21,43],
    [-34,22,38],[-12,21,30],[9,23,29],[28,22,26],[39,12,15],[43,.1,.1]],20,(p)=>{
    p.x-=5*ce(p.y+65,31)*ce(p.z,24);
  });
  const pieces=[palm];
  for(let finger=0;finger<4;finger++){
    const length=[56,72,79,73][finger];
    const radius=[8.3,9,9.6,9.2][finger];
    const start=[-73,-79,-81,-78][finger];
    const z=(finger-1.5)*20;
    const curl=[1.25,1.09,.95,.73][finger];
    pieces.push(ri([[-100,1,1],[-96,6,6],[-86,7,7],[-71,7.7,7.8],
      [-60,7.4,7.4],[-43,8.4,8.2],[-30,8.1,8.1],[0,10,9.6],[13,8,8]],12,p=>{
      const t=-p.y/100, angle=t*curl;
      p.x=p.x*radius/9+5-(1-Math.cos(angle))*length/curl;
      p.y=start-Math.sin(angle)*length/curl;
      p.z=p.z*radius/9+z*(1+.09*t);
    }));
  }
  pieces.push(ri([[-96,1,1],[-93,8,8],[-83,10,10],[-65,11,11],
    [-48,14,14],[-30,16,17],[-11,9,9]],14,p=>{
      const t=-p.y/96;
      p.z+=12+40*Math.sin(t*1.53);
      p.x-=6+19*t*t;
    }));

  // Merge all digits into a single indexed mesh per hand.
  const position=[], normal=[], uv=[], indices=[]
  for(const piece of pieces){
    const start=position.length/3
    for(const i of piece.index.array) indices.push(start+i)
    position.push(...piece.attributes.position.array)
    normal.push(...piece.attributes.normal.array)
    uv.push(...piece.attributes.uv.array)
    piece.dispose()
  }
  const geometry=new En().setIndex(indices)
  geometry.setAttribute('position',new ae(position,3))
  geometry.setAttribute('normal',new ae(normal,3))
  geometry.setAttribute('uv',new ae(uv,2))
  return glove ? geometry.scale(1.23,1.10,1.18) : geometry
}
function studioShapes(){
  return {
    hand:relaxedHand(false),glove:relaxedHand(true),
    jersey:ri([[17,164,108],[32,179,117],[54,181,120],[84,172,116],
      [125,164,111],[184,163,107],[239,171,110],[307,187,113],
      [362,207,118,3],[404,219,121,3],[448,225,116,2],[481,226,110],
      [505,219,102],[521,195,94],[540,151,84],[557,113,78],[570,83,72],[576,70,66]],64,cloth),
    collar:ri([[562,102,80],[567,98,79],[575,82,73],[580,71,67],[579,63,60]],48,neckline),
    neck:ri([[-108,81,64],[-83,83,67],[-59,80,65],[-39,68,60],[-17,58,53],
      [7,54,50],[39,55,53],[64,59,57]],40,(p,a)=>{
        p.z+=3*ce(Math.abs(p.x)-32-p.y*.27,7)*Math.max(0,Math.cos(a));
      }),
    sleeve:ri([[-202,63,68],[-180,68,71],[-157,67,72],[-123,71,77],
      [-84,76,83],[-40,80,90],[-8,80,88],[16,73,79],[34,60,66],[47,38,46],[52,1,1]],32,
      (p,a)=>{p.z+=2*Math.sin(p.y*.14+4*a)*ce(p.y+144,44);}),
    cuff:ri([[-206,65,70],[-203,67,71],[-190,68,72],[-186,68,72]],32),

  }
}
function tailorArm(arm,fore,shapes){
  const side=Math.sign(arm.position.x)
  arm.position.set(side*.198,.469,-.006)
  ze(arm,'sleeve').geometry=shapes.sleeve
  ze(arm,'cuff').geometry=shapes.cuff
  const glove=fore.getObjectByName('glove')
  const hand=glove || ze(fore,'hand')
  hand.geometry=glove ? shapes.glove : shapes.hand
  hand.position.set(0,-.265,0)
  hand.rotation.set(-.04,side*.28,-side*.075)
}
