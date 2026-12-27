import { HALF_LENGTH, HALF_WIDTH } from "../constants";
import { profiles } from "./StandProfiles";
import { worldGrounds } from "./WorldGrounds";
import { leagueGrounds } from "./LeagueGrounds";
import * as THREE from "three";
import type { StandSide } from "./HomePark";

type Design = "bow" | "gable" | "posts" | "fold" | "arch" | "truss" | "portal" |
  "brace" | "dock" | "cottage" | "wave" | "ridge" | "cable" | "gallery" | "halo";
export type Ground = {
  seats:number; trim:number; roof:Design; landmark:string;
  ends:[string,string]; rise:number; bays:number;
};

// Authored against the game's shared bowl. The host ground keeps its colours
// when a neutral match or a classic side uses it.
export const grounds:Record<string,Ground> = {
  ...leagueGrounds,
  ...worldGrounds,
  emirates_stadium:{seats:0xc52130,trim:0x99162b,roof:"bow",landmark:"Emirates curved girders",ends:["NORTH BANK","CLOCK END"],rise:6,bays:16},
  villa_park:{seats:0x771c40,trim:0x682038,roof:"gable",landmark:"Villa Park brick pediment",ends:["HOLTE END","NORTH STAND"],rise:7,bays:12},
  vitality_stadium:{seats:0xc62b34,trim:0x202428,roof:"posts",landmark:"Vitality corner lights",ends:["NORTH STAND","SOUTH STAND"],rise:2,bays:10},
  gtech_community_stadium:{seats:0xc43538,trim:0x312e30,roof:"fold",landmark:"Brentford folded roof",ends:["WEST STAND","EAST STAND"],rise:4,bays:9},
  amex_stadium:{seats:0x125caf,trim:0x124376,roof:"arch",landmark:"Brighton sweeping arch",ends:["NORTH STAND","SOUTH STAND"],rise:9,bays:20},
  stamford_bridge:{seats:0x1451a3,trim:0x0c3e89,roof:"truss",landmark:"Bridge blue lattice",ends:["MATTHEW HARDING STAND","SHED END"],rise:4,bays:16},
  coventry_building_society_arena:{seats:0x68aed4,trim:0x295874,roof:"portal",landmark:"Coventry exhibition hall",ends:["NORTH STAND","SOUTH STAND"],rise:3,bays:12},
  selhurst_park:{seats:0x214e96,trim:0xa12634,roof:"brace",landmark:"Holmesdale steelwork",ends:["HOLMESDALE ROAD","WHITEHORSE LANE"],rise:5,bays:8},
  hill_dickinson_stadium:{seats:0x123686,trim:0x092a60,roof:"dock",landmark:"Everton dockside brickwork",ends:["SOUTH STAND","NORTH STAND"],rise:4,bays:18},
  craven_cottage:{seats:0x303338,trim:0x212831,roof:"cottage",landmark:"Fulham cottage pavilion",ends:["HAMMERSMITH END","PUTNEY END"],rise:3,bays:14},
  mkm_stadium:{seats:0x27272b,trim:0xd48d15,roof:"wave",landmark:"Hull rising canopy",ends:["NORTH STAND","SOUTH STAND"],rise:6,bays:18},
  portman_road:{seats:0x1c55ae,trim:0x153b7e,roof:"ridge",landmark:"Portman Road pitched bays",ends:["SIR BOBBY ROBSON STAND","SIR ALF RAMSEY STAND"],rise:3,bays:12},
  elland_road:{seats:0x22518c,trim:0x163f81,roof:"truss",landmark:"Elland Road deep truss",ends:["DON REVIE STAND","SOUTH STAND"],rise:6,bays:10},
  etihad_stadium:{seats:0x62aed9,trim:0x244f72,roof:"cable",landmark:"Etihad cable masts",ends:["NORTH STAND","SOUTH STAND"],rise:14,bays:12},
  st_james_park:{seats:0x34393e,trim:0x181e26,roof:"gallery",landmark:"Milburn upper gallery",ends:["LEAZES END","GALLOWGATE END"],rise:8,bays:16},
  city_ground:{seats:0xba202c,trim:0xa00e24,roof:"ridge",landmark:"City Ground peaked roof",ends:["TRENT END","BRIDGFORD STAND"],rise:5,bays:6},
  stadium_of_light:{seats:0xc32236,trim:0x991729,roof:"brace",landmark:"Wearside red frames",ends:["ROKER END","NORTH STAND"],rise:7,bays:12},
  tottenham_hotspur_stadium:{seats:0x172747,trim:0x141f3c,roof:"halo",landmark:"Tottenham roof ring",ends:["SOUTH STAND","NORTH STAND"],rise:4,bays:20},
};

type Build = (add:(g:THREE.BufferGeometry,colour:number)=>void,
  beam:(a:THREE.Vector3,b:THREE.Vector3,r:number,colour:number)=>void)=>void;
type Section = (name:string,sides:StandSide[],build:Build)=>void;
const V=THREE.Vector3;
const ivory=0xe7edf0, steel=0x778897, glass=0x537384, brick=0x974e3b;

export function leagueArchitecture(id:string,section:Section,deluxe:boolean){
  const g=grounds[id];
  if(!g) return;
  const {roof,rise,trim,bays}=g;
  const newcastle=id==="st_james_park";
  const madrid=id==="santiago_bernabeu", barca=id==="camp_nou";
  if(madrid || barca){
    // Join the four straight elevations with quadrant sections, so the
    // broadcast camera can crop either adjoining side independently.
    const {roof:y,depth}=profiles[id]!.north;
    for(let i=0;i<4;i++){
      const sx=i<2?1:-1, sz=i===0 || i===3?1:-1;
      section(madrid?"Bernabéu video ring":"Camp Nou balconies",[sx>0?"east":"west",sz>0?"south":"north"],add=>{
        function arc(r:number,h:number,height:number,color:number){
          add(new THREE.CylinderGeometry(r,r,height,16,1,true,i*Math.PI/2,Math.PI/2)
            .translate(sx*HALF_LENGTH,h,sz*HALF_WIDTH),color);
        }
        // The stepped rear wall reaches depth + 13.65. Cap the radial
        // seams and carry the external finish clear of that wall.
        const quadrant=(inner:number,outer:number,h:number)=>new THREE.RingGeometry(inner,outer,20,1,i*Math.PI/2,Math.PI/2)
          .rotateX(-Math.PI/2).rotateY(-Math.PI/2).translate(sx*HALF_LENGTH,h,sz*HALF_WIDTH);
        add(quadrant(9,depth+14.5,y+.19),0xaebdc6);
        if(madrid){
          arc(5,y-3.7,4,trim);
          for(const offset of [-2,2]) arc(5,y-3.7+offset,.14,ivory);
          for(let j=0;j<12;j++) arc(depth+14.5,(j+.5)*(y+.55)/12,(y+.55)/12-.14,j%2?0xabb6bf:0xcbd3da);
        }else{
          for(const h of [y*.28,y*.58,y*.88]){
            add(quadrant(depth+9,depth+15,h),ivory);
            arc(depth+15,h,.88,ivory);
            arc(depth+15,h+.9,1,glass);
          }
        }
      });
    }
  }
  if(id==="la_bombonera"){
    const bowl=profiles[id]!;
    const base=bowl.north.roof+.55;
    const step=(bowl.south.roof-base)/6;
    // Turn the hospitality floors around the low corners into the end stands.
    for(const sign of [-1,1]){
      section("Boca corner boxes",["north",sign<0?"west":"east"],add=>{
        const start=sign<0?Math.PI:Math.PI/2;
        function band(r:number,y:number,h:number,color:number){
          add(new THREE.CylinderGeometry(r,r,h,16,1,true,start,Math.PI/2)
            .translate(sign*HALF_LENGTH,y,-HALF_WIDTH),color);
        }
        const r=bowl.north.depth+7;
        for(let j=0;j<6;j++){
          const y=base+j*step;
          band(r+.8,y+step/2,step,glass);
          band(r,y+.7,.92,0x13478a);
          band(r,y,.55,0xffc629);
        }
        band(r+5,base+step*3,step*6,0x174993);
        add(new THREE.RingGeometry(r-1,r+5,16,1,start,Math.PI/2)
          .rotateX(-Math.PI/2).rotateY(-Math.PI/2).translate(sign*HALF_LENGTH,bowl.south.roof,-HALF_WIDTH),0x174993);
      });
    }
  }
  if(newcastle){
    // Continue the cantilever over the high Milburn/Leazes quadrant.
    const spec=profiles[id]!.north;
    const top=spec.roof+.55+rise;
    const lip=spec.roof+1.65;
    section("Milburn – Leazes roof link",["north","west"],(add,beam)=>{
      const rear=spec.depth+9.6;
      const point=(i:number,r:number,y=top)=>new V(
        -HALF_LENGTH-r*Math.sin(i*Math.PI/24),y,-HALF_WIDTH-r*Math.cos(i*Math.PI/24));
      for(let i=0;i<12;i++){
        const a=point(i,8,lip),b=point(i+1,8,lip),c=point(i,rear),d=point(i+1,rear);
        const panel=new THREE.BufferGeometry().setFromPoints([a,b,c,d]);
        panel.setIndex([0,1,2,2,1,3]);
        panel.computeVertexNormals();
        add(panel,i%3===1?0xbcd4dc:0xd9e3e5);
        beam(a,b,.31,ivory);
        beam(c,d,.36,ivory);
        beam(a,c,.22,steel);
        beam(a,point(i,rear,top-rise),.16,steel);
        beam(c,point(i,rear,top-rise),.24,ivory);
      }
    });
  }
  for(const side of ["north","east","west","south"] as const){
    const end=side==="west" || side==="east";
    const sign=side==="west" || side==="north"?-1:1;
    if(side==="west" && !g.ends[0]) continue;
    const town=id==="bickland_park";
    const rows=side==="north"?8:6;
    const half=newcastle ? (end?HALF_WIDTH:HALF_LENGTH) : town ? (end?19:side==="north"?36:33) : deluxe ? (end?37:55) : end?32:side==="north"?49:47;
    const front=newcastle ? (end?HALF_LENGTH:HALF_WIDTH)+6 : town ? (end?57.6:39.1) : deluxe ? (end?59:40) : end?57:38.6;
    const spec=profiles[id]?.[side];
    const depth=spec ? spec.depth+3.6 : town ? rows*.92+4 : deluxe ? (side==="south"?13:end?23:27) : end?19:side==="north"?21:17;
    const base=spec ? spec.roof+.55 : town ? rows*.58+6.4 : deluxe ? (end?20.3:side==="north"?22.8:12.6) : end?16:side==="north"?17.2:14.9;
    const point=(u:number,y:number,d:number)=>end
      ? new V(sign*(front+d),base+y,u) : new V(u,base+y,sign*(front+d));
    section(g.landmark,[side],(add,beam)=>{
      function box(u:number,y:number,d:number,w:number,h:number,l:number,color:number){
        const p=point(u,y,d);
        add(new THREE.BoxGeometry(end?l:w,h,end?w:l).translate(p.x,p.y,p.z),color);
      }
      const span=2*half/bays;
      const high=side==="north" || (!barca && id!=="la_bombonera" && side==="west");
      const length=end?HALF_WIDTH:HALF_LENGTH;
      const setback=(end?HALF_LENGTH:HALF_WIDTH)-front;
      if(madrid){
        const lip=setback+5;
        box(0,-4.25,lip+.15,2*length,4,.3,trim);
        for(const offset of [-2,2]) box(0,-4.25+offset,lip,2*length,.14,.2,ivory);
      }
      if(barca){
        const edge=spec!.depth+15+setback;
        for(const h of [.28,.58,.88]){
          const y=(base-.55)*h-base;
          box(0,y,edge-2.5,2*length,.85,5,ivory);
          box(0,y+.9,edge,2*length,1,.14,glass);
          for(let i=1;i<bays;i++) box(i*span-half,y-4.9,edge-2,.55,9.8,.55,ivory);
        }
      }
      if(newcastle && high){
        for(let i=0;i<bays;i++){
          const u=i*span-half;
          const panel=new THREE.BufferGeometry().setFromPoints([
            point(u,1.1,2),point(u+span,1.1,2),point(u,rise,depth),point(u+span,rise,depth),
          ]);
          panel.setIndex([0,1,2,2,1,3]);
          panel.computeVertexNormals();
          add(panel,i%4===1?0xbcd4dc:0xd9e3e5);
        }
      }
      const level=(i:number)=>{
        const t=i/bays, arch=4*t*(1-t);
        switch(roof){
          case "arch": return id==="olympic_stadium_athens"?1:1+rise*arch*(end?.12:side==="north"?1:.55);
          case "bow": return 1+rise*arch;
          case "wave": return 1+rise*arch*(side==="north"?1:end?.4:.1);
          case "halo": return id==="maracana"?1:2+rise*(1-arch)*.5;
          case "fold": return 1+rise*(i%3===1?1:.18);
          case "ridge": return .8+rise*(i%2);
          case "gallery": return newcastle?1.1:high?rise:1;
          case "truss": return high?rise:1.4;
          default: return 1.1;
        }
      };
      for(let i=0;i<bays;i++){
        const x=i*span-half;
        const h=level(i), next=level(i+1);
        const a=point(x,h,2), b=point(x+span,next,2);
        const rear=point(x,.2,depth);
        beam(a,b,roof==="halo"?.68:.32,roof==="truss"?trim:ivory);
        beam(a,rear,.16,steel);
        beam(a,point(x,0,2),.13,ivory);
        if(id==="kirklees_stadium" || id==="toughsheet_community_stadium" || roof==="fold" || roof==="wave" || roof==="ridge" || roof==="halo" || roof==="dock"){
          // Visible from above. Keep the seams proud of the panels and batch
          // these indexed surfaces separately from the textured box geometry.
          const lip=roof==="halo" ? 4 : 2;
          const panel=new THREE.BufferGeometry().setFromPoints([
            point(x,h-.14,lip),point(x+span,next-.14,lip),
            point(x,.16,depth),point(x+span,.16,depth),
          ]);
          panel.setIndex([0,1,2,2,1,3]);
          panel.computeVertexNormals();
          const light=i%5===1;
          add(panel,light ? 0xaccad7 : roof==="halo" ? 0x768697 : roof==="dock" ? 0xb3bdc2 : 0xd8dee0);
        }
        if(roof==="cable" && id!=="stade_de_france" && i%4===2){
          const tip=point(x,rise,depth+1);
          beam(point(x,-base,depth+1),tip,.48,ivory);
          for(let j=-2;j<=2;j++) beam(tip,point(x+j*span,1,2),.09,steel);
          beam(tip,point(x,-base,depth+8),.14,steel);
        } else if(roof==="brace" && i%2===1){
          const tip=point(x,rise,depth);
          const brace=id==="signal_iduna_park"?0xffd220:trim;
          beam(tip,point(x-span,0,depth),.37,brace);
          beam(tip,point(x+span,0,depth),.37,brace);
          beam(tip,a,.19,ivory);
        } else if(roof==="truss" || roof==="arch" || roof==="bow"){
          beam(point(x,0,2),b,.16,ivory);
          beam(a,point(x+span,0,2),.13,steel);
          if(roof==="bow") beam(point(x,h,depth-2),point(x+span,next,depth-2),.36,ivory);
          if(id==="kirklees_stadium" || id==="toughsheet_community_stadium"){
            beam(a,point(x,h,depth-2),.17,ivory);
            if(i===0 || i===bays-1){
              const u=i===0?-half:half;
              const tip=point(u,id==="toughsheet_community_stadium"?13:5,depth);
              beam(point(u,-base,depth),tip,.49,ivory);
              beam(tip,point(u*.55,level(bays/4),2),.16,steel);
            }
          }
        } else if(roof==="gallery" && high){
          const rearHeight=newcastle?rise:h;
          box(x+span/2,rearHeight/2,depth,span,rearHeight,1,glass);
          box(x,rearHeight/2,depth,.46,rearHeight,1.3,ivory);
          beam(a,point(x,rearHeight,depth),.3,ivory);
          beam(point(x,rearHeight,depth),point(x+span,rearHeight,depth),.35,ivory);
        } else if(roof==="portal" || roof==="dock"){
          const hall=roof==="portal" && side==="north";
          box(x+span/2,(hall?1:0)-base/2,depth+4,span,base+(hall?4:0),6,id==="estadio_de_la_ceramica"?g.seats:hall?steel:brick);
          box(x+span/2,-4,depth+7.1,span-.55,4,.3,glass);
          box(x+span/2,.5,depth+4,span,1,7,ivory);
          if(roof==="dock") beam(point(x,1,depth+6),point(x,-6,depth+7),.24,steel);
        } else if(roof==="halo"){
          beam(point(x,h,depth),point(x+span,next,depth),.54,steel);
          beam(a,point(x+span,next,depth),.12,ivory);
        }
      }
      if(town){
        // Low corrugated shelters, amber bargeboards and black support posts.
        box(0,-.37,.12,2*half,.48,.2,0xeaa429);
        for(let i=0;i<=bays;i+=2){
          const u=i*span-half;
          beam(point(u,-base,1.3),point(u,0,1.3),.105,trim);
          beam(point(u,-2,1.3),point(u,0,4),.09,trim);
        }
      }
      if(madrid || id==="allianz_arena"){
        const bands=madrid?12:6;
        for(let i=0;i<bays;i++){
          const u=(i+.5)*span-half;
          const bulge=2*(1-(u/half)**2);
          for(let j=0;j<bands;j++){
            const y=(j+.5)*base/bands-base;
            if(madrid) box(u,y,spec!.depth+14.5+setback+bulge,span,base/bands-.14,1,j%2?0xabb6bf:0xcbd3da);
            else {
              const p=point(u,y,depth+2+bulge);
              add(new THREE.SphereGeometry(1,6,4).scale(end?1.4:span*.55,base/10,end?span*.55:1.4)
                .translate(p.x,p.y,p.z),j%2?0xdcdfe3:0xb4bec9);
            }
          }
        }
      }
      if((id==="luigi_ferraris" || id==="stadio_luigi_ferraris") && end){
        for(const u of [-half,half]){
          box(u,3-base/2,depth,7,base+6,7,brick);
          for(let j=0;j<4;j++) box(u,1+j*1.5,depth,7.4,.4,7.4,ivory);
          box(u,6,depth,8,.8,8,trim);
        }
      }
      if(id==="stadio_artemio_franchi" && side==="north"){
        box(0,5-base/2,depth+4,4,base+10,5,ivory);
        box(0,10,depth+4,6,2,6,glass);
        beam(point(0,11,depth+4),point(0,17,depth+4),.18,steel);
      }
      if(id==="stade_louis_ii" && side==="west"){
        for(let i=0;i<9;i++){
          const arc=(j:number)=>point((i-4)*8+4*Math.cos(j*Math.PI/10),1+6*Math.sin(j*Math.PI/10),depth);
          for(let j=0;j<10;j++) beam(arc(j),arc(j+1),.62,0xe4c69c);
        }
      }
      if(id==="la_bombonera" && side==="north"){
        // A narrow vertical stack of boxes faces the three steep decks.
        const height=profiles[id]!.south.roof-base;
        for(let j=0;j<6;j++){
          const y=j*height/6;
          box(0,y+height/12,depth,half*2,height/6,4,glass);
          box(0,y,depth-2.6,half*2,.55,2.4,0xffc629);
          box(0,y+.7,depth-3.7,half*2,.92,.16,0x13478a);
          for(let i=0;i<=bays;i++) box(i*span-half,y+height/12,depth-2.1,.24,height/6,.3,ivory);
        }
        box(0,height,depth,half*2,.46,9,0x174993);
      }
      if((id==="highbury" && !end) || (id==="ibrox" && side==="north")){
        const trimStone=id==="ibrox"?0xcca47e:0xf0e7d6;
        const rear=depth+5;
        box(0,-base/2,rear,2*half,base,5,brick);
        for(let i=-5;i<=5;i++){
          const u=i*9;
          box(u,-base*.43,rear+2.55,6.7,base*.52,.32,trimStone);
          for(const dx of [-2,0,2]) box(u+dx,-base*.43,rear+2.8,1.34,base*.45,.28,glass);
        }
        for(const inset of [0,1,2]) box(0,inset,rear,2*half-8*inset,1.1,5.8,trimStone);
        box(0,-base+2,rear+3,17,4,2,trim);
        for(const x of [-8,-4,0,4,8]) box(x,-base+2.2,rear+4.15,.45,4.4,.6,trimStone);
        box(0,-base+4.5,rear+4,18,.5,4,trimStone);
      }
      if(id==="olympiastadion_munich" && side==="north"){
        // A dipping fabric saddle between each pair of cable masts.
        function membrane(i:number,j:number){
          const u=i*span-half, v=j/6;
          const crest=(1+Math.cos((i-2)*Math.PI/2))/2;
          return point(u,1.6+crest*(3+v*9)+v*v*2,1+v*depth);
        }
        for(let i=0;i<bays;i++) for(let j=0;j<6;j++){
          const a=membrane(i,j), b=membrane(i+1,j), c=membrane(i,j+1);
          const panel=new THREE.BufferGeometry().setFromPoints([a,b,c,membrane(i+1,j+1)]);
          panel.setIndex([0,1,2,2,1,3]);
          panel.computeVertexNormals();
          add(panel,(i+j)%2?0x96b7be:0xb3cdd1);
          beam(a,b,.076,ivory);
          beam(a,c,.076,ivory);
        }
      }
      if(id==="london_stadium"){
        for(let i=1;i<bays;i+=6){
          const u=i*span-half+span;
          const tip=point(u,10,depth-3);
          for(const dir of [-1,1]) beam(point(u+dir*6,0,depth-3),tip,.36,ivory);
          for(let row=0;row<3;row++) box(u,3.5+row*1.55,depth-3,7-row*2,1,.65,ivory);
        }
      }
      if(id==="kenilworth_road" && side==="east"){
        for(let i=-5;i<=5;i++){
          const u=i*5.8,d=depth+6;
          box(u,6-base,d,5.8,12,9,i%2?brick:0xb2795a);
          for(const dir of [-1,1]){
            box(u+dir*1.35,9-base,d-4.55,1.2,1.8,.14,ivory);
            const centre=point(u+dir*1.45,13-base,d);
            add(new THREE.BoxGeometry(9.6,.3,3.6).rotateX(dir*.56)
              .translate(centre.x,centre.y,centre.z),0x49474a);
          }
          box(u+2.4,14-base,d,.75,3,.9,brick);
        }
      }
      if(id==="emirates_stadium" && side==="east"){
        // Raised clock face above the end stand, with a dark bezel and tick marks.
        const centre=point(0,3.5,1);
        for(const [radius,offset,color] of [[2.7,0,trim],[2.42,.18,ivory]] as const){
          add(new THREE.CylinderGeometry(radius,radius,.3,40).rotateZ(Math.PI/2)
            .translate(centre.x-offset,centre.y,centre.z),color);
        }
        const hand=(t:number,r:number)=>point(r*Math.sin(t),3.5+r*Math.cos(t),.6);
        for(let i=0;i<12;i++) beam(hand(i*Math.PI/6,1.94),hand(i*Math.PI/6,2.25),.075,trim);
        beam(hand(0,0),hand(0,1.75),.09,trim);
        beam(hand(0,0),hand(Math.PI/2,1.32),.13,trim);
      }
      if(roof==="gable" && side==="west"){
        box(0,-base/2,depth+3,66,base,5,brick);
        for(let x=-30;x<=30;x+=10){
          box(x,0,depth+3,4,6,5.4,brick);
          box(x,3,depth+3,4.6,.6,6,ivory);
        }
        for(const dir of [-1,1]) beam(point(dir*32,1,depth),point(0,rise,depth),.7,ivory);
        for(let i=-14;i<=14;i++) {
          const height=rise*(1-Math.abs(i)/16);
          box(i*2,height/2,depth+2,2,height,3,brick);
        }
      }
    });
  }
  if(roof==="cottage"){
    section(g.landmark,["north","west"],(add,beam)=>{
      const box=(x:number,y:number,z:number,w:number,h:number,d:number,c:number)=>
        add(new THREE.BoxGeometry(w,h,d).translate(x,y,z),c);
      box(-55,13,-60,13,26,9,brick);
      box(-55,23,-55,14,.6,3,ivory);
      for(let i=-2;i<=2;i++) box(-55+i*2.4,24.6,-55.4,1.7,2,.4,glass);
      for(const s of [-1,1]){
        add(new THREE.BoxGeometry(8,.55,11).rotateZ(-s*.47).translate(-55+s*3.5,27.8,-60),0x394750);
        beam(new V(-55,29.6,-54.4),new V(-55+s*7,26,-54.4),.17,ivory);
      }
      box(-59,29,-62,1.3,4,1.3,brick);
    });
  }
}
