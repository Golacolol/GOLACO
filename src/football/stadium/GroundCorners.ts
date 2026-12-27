import * as THREE from "three";
import { HALF_LENGTH, HALF_WIDTH } from "../constants";
import type { DeluxeCornerSpec } from "./Crowd";
import type { StandSide } from "./HomePark";
import { profiles } from "./StandProfiles";
import { grounds } from "./PremierGrounds";

type Scene = "church"|"grove"|"bank"|"gate"|"homes"|"flats"|"boxes"|"terrace"|"bowl";
// West and east, in game coordinates. Joined bowls continue on the camera side.
// Optional second pair describes the south-west and south-east joins.
const layouts:Record<string,[Scene,Scene]|[Scene,Scene,Scene,Scene]>={
  central_park_pitch:["grove","bank","grove","grove"],
  bickland_park:["bank","grove","gate","bank"],
  highbury:["homes","gate","homes","boxes"],
  highfield_road:["boxes","homes","gate","boxes"],
  goodison_park:["church","homes","gate","homes"],
  ibrox:["boxes","boxes","bowl","bowl"],
  de_meer:["grove","homes","gate","grove"],
  maksimir:["bank","grove","gate","grove"],
  ali_sami_yen:["flats","gate","homes","flats"],
  parkens_stadion:["boxes","boxes","boxes","boxes"],
  st_andrews:["gate","boxes","bowl","homes"],
  ewood_park:["boxes","gate","grove","gate"],
  toughsheet_community_stadium:["terrace","terrace","terrace","terrace"],
  ashton_gate:["bowl","gate","bowl","homes"],
  turf_moor:["boxes","gate","boxes","bank"],
  cardiff_city_stadium:["bowl","bowl","bowl","bowl"],
  the_valley:["bowl","gate","bowl","bank"],
  pride_park:["bowl","bowl","bowl","bowl"],
  sincil_bank:["gate","homes","grove","boxes"],
  riverside_stadium:["bowl","bowl","bowl","bowl"],
  the_den:["gate","grove","gate","gate"],
  carrow_road:["flats","bowl","boxes","bowl"],
  fratton_park:["homes","gate","boxes","homes"],
  deepdale:["gate","gate","boxes","gate"],
  loftus_road:["boxes","homes","homes","boxes"],
  bramall_lane:["gate","bowl","terrace","bowl"],
  bet365_stadium:["gate","gate","bowl","bowl"],
  swansea_com_stadium:["bowl","bowl","bowl","bowl"],
  vicarage_road:["boxes","gate","flats","boxes"],
  the_hawthorns:["bowl","bowl","boxes","gate"],
  london_stadium:["bowl","bowl","bowl","bowl"],
  molineux:["bowl","gate","gate","terrace"],
  racecourse_ground:["gate","grove","homes","gate"],
  st_marys:["bowl","bowl","bowl","bowl"],
  anfield:["gate","gate"],
  oakwell:["boxes","grove"], plough_lane:["flats","gate"],
  bloomfield_road:["bowl","gate"], valley_parade:["terrace","homes"],
  hayes_lane:["grove","bank"], prow_pilsner_stadium:["gate","grove"],
  abbey_stadium:["grove","homes"], ecopower_stadium:["bowl","bowl"],
  kirklees_stadium:["bank","gate"], brisbane_road:["flats","flats"],
  kenilworth_road:["homes","homes"], field_mill:["gate","homes"],
  stadium_mk:["bowl","bowl"], meadow_lane:["gate","boxes"],
  kassam_stadium:["gate","grove"], london_road:["homes","gate"],
  madejski_stadium:["bowl","bowl"], hillsborough:["terrace","gate"],
  broadhall_way:["gate","grove"], edgeley_park:["homes","grove"],
  dw_stadium:["gate","gate"], adams_park:["bank","bank"],
};

/** Stand-local X reverses at the north and east sides. */
export function joinedCorner(id:string,side:StandSide,sign:number){
  const west=side==="west" || (side==="north" && sign>0) || (side==="south" && sign<0);
  const north=side==="north" || (side==="east" && sign>0) || (side==="west" && sign<0);
  const layout=layouts[id], end=west?0:1;
  const scene=layout?.[(north?0:2)+end] ?? (layout?.[end]==="bowl"?"bowl":undefined);
  return scene==="bowl" || scene==="terrace";
}

type Corner={object:THREE.Group;sides:StandSide[];seating?:DeluxeCornerSpec};
export function groundCorners(id:string):Corner[] {
  const result:Corner[]=[];
  const club=grounds[id]?.seats??(id==="anfield"?0xb20d28:0x384e50);
  const trim=grounds[id]?.trim??(id==="anfield"?0x912133:0x263a38);
  const metal=0xc2cace, slate=0x37424c, glass=0x49677a;
  for(const sx of [-1,1]){
    if(id==="kassam_stadium" && sx<0) continue;
    const layout=layouts[id];
    const index=sx<0?0:1;
    const north=layout?.[index]??(sx<0?"gate":"grove");
    const wrap=layout?.length===4 || id==="anfield" || north==="bowl" || id==="brisbane_road" || id==="adams_park";
    for(const sz of wrap?[-1,1]:[-1]){
      const scene=sz>0 ? layout?.[index+2]??north : north;
      const object=new THREE.Group();
      object.name="Ground corner: "+scene;
      object.position.set(sx*HALF_LENGTH,0,sz*HALF_WIDTH);
      object.scale.set(sx,1,sz);
      const corner:Corner={object,sides:[sx<0?"west":"east",sz<0?"north":"south"]};
      result.push(corner);
      // Each corner clips independently. Batch repeated details by geometry.
      const part=new THREE.Object3D();
      type Batch=[THREE.Matrix4,number][];
      const solids:Batch=[], foliage:Batch=[], roof:Batch=[];
      function add(x:number,y:number,z:number,w:number,h:number,d:number,c:number,
        angle=0,batch=solids,pitch=0){
        part.position.set(x,y,z);
        part.rotation.set(pitch,angle,0,"YXZ");
        part.scale.set(w,h,d);
        part.updateMatrix();
        batch.push([part.matrix.clone(),c]);
      }
      // Local street runs diagonally between the ends of the two stands.
      function street(u:number,y:number,v:number,w:number,h:number,d:number,c:number,pitch=0){
        add((v+u)*Math.SQRT1_2,y,(v-u)*Math.SQRT1_2,w,h,d,c,Math.PI/4,solids,pitch);
      }
      add(12,-.16,12,30,.18,30,0x555e60);
      if(scene==="bowl" || scene==="terrace"){
        const covered=scene==="bowl";
        const bowl=profiles[id];
        const end=bowl?.[sx<0?"west":"east"], side=bowl?.[sz<0?"north":"south"];
        const lower=covered && end && side ? (end.roof<side.roof?end:side) : undefined;
        const rows=lower?.rows??(covered?16:10);
        const rise=lower ? .62 : .58, depth=lower ? .9 : .92;
        const height=lower?.roof??15.6;
        const inset=sz<0?3.5:5.5;
        const a0=Math.atan2(sz,sx)-Math.PI/4;
        corner.seating={
          id:sz<0?(sx<0?"nw":"ne"):(sx<0?"sw":"se"),
          cx:sx*(HALF_LENGTH-inset),cz:sz*(HALF_WIDTH-2),a0,a1:a0+Math.PI/2,
          rows,rowDepth:depth,rowRise:rise,favorAway:sz>0,frontRadius:11,tierLift:lower?.lift,
        };
        const steps=10, a=Math.PI/2/steps;
        for(let i=0;i<steps;i++){
          const angle=(i+.5)*a;
          function arc(r:number,y:number,h:number,d:number,c:number,batch=solids){
            add(r*Math.sin(angle)-inset,y,r*Math.cos(angle)-2,
              2*(r+d/2)*Math.tan(a/2),h,d,c,angle,batch);
          }
          for(let j=0;j<rows;j++){
            const lift=lower?.lift(j)??0;
            const y=1.15+j*rise+lift;
            arc(11+j*depth,y,rise,depth,i===4||i===8?metal:club);
            if(lower?.breaks.includes(j)) arc(11+j*depth,y-rise/2-1.175,2.35,depth,trim);
          }
          const rear=11+rows*depth;
          const wall=covered?height:rows*rise+1;
          arc(rear,wall/2,wall,.45,slate);
          arc(10.68,1.12,2.35,.24,trim);
          arc(10.68,2.36,.12,.25,metal);
          if(covered){
            const width=(rear+1.5-10.8)/6;
            for(let strip=0;strip<6;strip++) arc(10.8+width*(strip+.5),height,.32,width,strip%2?0x91a1aa:0x9cabb4,roof);
            arc(10.8,height-.48,1,.2,trim,roof);
            arc(rear-3,height+.21,.14,1.3,metal,roof);
          }
        }
      } else {
        // Retaining wall and paired steel access gates, with a clear apron.
        for(const s of [-1,1]){
          street(7.6*s,1.16,10,9.6,2.45,.4,trim);
          street(7.6*s,2.43,10,9.7,.13,.54,metal);
          street(2.85*s,1.4,10,.32,2.86,.55,slate);
          street(1.4*s,1.05,10,2.72,2.15,.16,club);
          for(let i=0;i<6;i++) street((.21+i*.46)*s,1.31,9.89,.065,2.65,.08,metal);
        }
        street(0,2.6,9.89,5.6,.1,.1,metal);
        if(scene==="homes"){
          for(let i=-2;i<=2;i++){
            const u=i*4.6;
            street(u,3,20,4.6,6,6,i%2?0x995641:0xb67351);
            for(const s of [-1,1]){
              street(u,6.87,20+s*1.6,4.64,.23,3.75,slate,s*.51);
              street(u+s,4.45,16.94,1.18,1.52,.16,metal);
              street(u+s,4.45,16.83,.98,1.28,.1,glass);
            }
            street(u+1,1.18,16.94,1.06,2.4,.18,trim);
            street(u-1,1.66,16.94,1.55,1.32,.16,glass);
            street(u+2,7.65,20,.65,2.1,.86,0x854637);
          }
        } else if(scene==="church"){
          // St Luke's between the Goodison Road and Gwladys Street stands.
          const stone=0xb39876;
          street(0,5,21,13,10,9,stone);
          for(const sign of [-1,1]) street(0,11.6,21+sign*2.6,14,.47,6.3,slate,sign*.57);
          street(-4,8,16,5,16,5,stone);
          for(const h of [9,14.5,16]) street(-4,h,16,5.5,.36,5.5,metal);
          for(const x of [-5.8,-2.2]) for(const z of [14.2,17.8]) street(x,16.55,z,.86,1.2,.86,stone);
          for(const x of [-5,-4,-3]) street(x,12,13.43,.55,3,.19,slate);
          for(const x of [0,2,4]) street(x,6,16.41,1,5,.22,glass);
        } else if(scene==="flats" || scene==="boxes"){
          const floors=scene==="boxes"?(id==="turf_moor"?3:2):sx<0?5:6;
          street(0,1.5*floors,18,15,floors*3,7,scene==="boxes"?trim:0xb98865);
          for(let j=0;j<floors;j++){
            const y=j*3;
            street(0,y+1.55,14.39,14.5,2,.25,glass);
            for(let i=-3;i<=3;i++) street(i*2.25,y+1.55,14.2,.14,2,.21,metal);
            street(0,y+.16,13.7,15.4,.23,2,0xddd8cc);
            street(0,y+.7,12.74,15.3,.88,.13,slate);
            street(0,y+1.2,12.74,15.3,.08,.14,metal);
          }
          street(0,floors*3+.16,17.3,15.6,.34,9.3,metal);
          street(2,floors*3+.65,18,5,.7,2,slate);
        } else {
          const bank=scene==="bank";
          if(id==="anfield"){
            // Brick access cores and glazed stair landings in the open joins.
            const levels=sx>0?5:4;
            for(const sign of [-1,1]){
              street(sign*8.6,4.1,17,7.25,8.2,5.5,0x81372d);
              street(sign*8.6,8.3,17,7.4,.28,5.8,metal);
              for(const y of [3,6.4]) street(sign*8.6,y,14.16,6.8,1.3,.2,glass);
            }
            street(0,levels*1.6,17,10,3.2*levels,6,0x964231);
            for(let level=0;level<levels;level++){
              const y=level*3.2;
              street(0,y+1.6,13.91,6,2.3,.2,glass);
              for(let k=-2;k<=2;k++) street(k*1.44,y+1.6,13.75,.11,2.3,.12,metal);
              street(0,y+3.14,17,10.28,.23,6.3,metal);
            }
          } else if(scene==="gate"){
            street(-5,2,17,8,4,5,0x8d5541);
            street(-5,4.18,16.4,9,.36,7,trim);
            for(let i=0;i<3;i++){
              street(-7.5+i*2.5,1.6,14.4,2,3.1,.2,slate);
              street(-7.5+i*2.5,3.34,14.26,2,.26,.1,metal);
            }
            for(const s of [-1,1]) street(s*2.65,.02,16,.12,.05,9,metal);
          }
          if(bank) for(const offset of [-8,0,8]) street(offset,1.3,20,8,3.5,13,0x51703f,-.32);
          const count=id==="anfield"?0:bank?11:scene==="gate"?2:6;
          for(let i=0;i<count;i++){
            const u=scene==="gate"?5+i*4:(i%6)*4-10+(i>=6?2:0);
            const v=i>=6?22:15+(i*7+id.length)%4;
            const h=(bank?10:7)+((id.length+i*3+sx+sz+4)%5)+(i>=6?4:0);
            street(u,h*.32,v,.54,h*.65,.54,0x594534);
            for(let j=-1;j<=1;j++){
              const t=u+j*1.28;
              add((v+t)*Math.SQRT1_2,h*(j===0?.85:.66),(v-t)*Math.SQRT1_2,
                2.35,j===0?3.6:2.48,2.65,[0x33603b,0x47733a,0x284e36,0x628345][(i+j+1)%4],i,foliage);
            }
          }
        }
      }
      for(const batch of [solids,foliage,roof]){
        if(!batch.length) continue;
        const mesh=new THREE.InstancedMesh(batch===foliage?new THREE.IcosahedronGeometry(1,0):new THREE.BoxGeometry(),
          new THREE.MeshStandardMaterial({roughness:.86}),batch.length);
        mesh.name=batch===roof?"standRoof":batch===foliage?"Tree crowns":"Corner structures";
        batch.forEach(([matrix,color],i)=>{
          mesh.setMatrixAt(i,matrix);
          mesh.setColorAt(i,new THREE.Color(color));
        });
        object.add(mesh);
      }
    }
  }
  return result;
}
