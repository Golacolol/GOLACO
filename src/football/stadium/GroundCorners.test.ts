import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { groundCorners, joinedCorner } from "./GroundCorners";
import { HALF_LENGTH, HALF_WIDTH } from "../constants";

const championship=[
  "st_andrews","ewood_park","toughsheet_community_stadium","ashton_gate","turf_moor","cardiff_city_stadium",
  "the_valley","pride_park","sincil_bank","riverside_stadium","the_den","carrow_road","fratton_park",
  "deepdale","loftus_road","bramall_lane","bet365_stadium","swansea_com_stadium","vicarage_road",
  "the_hawthorns","london_stadium","molineux","racecourse_ground","st_marys",
];

describe("Stadium corner scenery",()=>{
  it.each([
    ...championship,
    "bickland_park","central_park_pitch","highbury","highfield_road","goodison_park","ibrox","de_meer","maksimir","ali_sami_yen","parkens_stadion",
    "oakwell","plough_lane","bloomfield_road","valley_parade","hayes_lane","prow_pilsner_stadium",
    "abbey_stadium","ecopower_stadium","kirklees_stadium","brisbane_road","kenilworth_road","field_mill",
    "stadium_mk","meadow_lane","kassam_stadium","london_road","madejski_stadium","hillsborough",
    "broadhall_way","edgeley_park","dw_stadium","adams_park",
  ])("keeps individual structures clear of play and batches details at %s",id=>{
    const corners=groundCorners(id);
    if(championship.includes(id)) expect(new Set(corners.map(c=>c.sides.join("/"))).size).toBe(4);
    const apron=new THREE.Box3(new THREE.Vector3(-HALF_LENGTH-3,0,-HALF_WIDTH-3),
      new THREE.Vector3(HALF_LENGTH+3,30,HALF_WIDTH+3));
    expect(corners.length).toBeGreaterThanOrEqual(id==="kassam_stadium"?1:2);
    for(const {object,sides,seating} of corners){
      if(id==="kassam_stadium") expect(sides).not.toContain("west");
      expect(sides).toHaveLength(2);
      expect(object.children.length).toBeLessThanOrEqual(2);
      if(seating) expect(seating.frontRadius).toBe(11);
      object.updateMatrixWorld();
      for(const child of object.children){
        if(!(child instanceof THREE.InstancedMesh)) throw Error("Unbatched corner geometry");
        child.geometry.computeBoundingBox();
        const matrix=new THREE.Matrix4();
        let intrusions=0;
        for(let i=0;i<child.count;i++){
          child.getMatrixAt(i,matrix);
          matrix.premultiply(child.matrixWorld);
          const box=child.geometry.boundingBox!.clone().applyMatrix4(matrix);
          if(box.intersectsBox(apron) || !Number.isFinite(matrix.determinant())) intrusions++;
        }
        expect(intrusions).toBe(0);
      }
    }
  });

  it("keeps the Ashton Gate bowl open to the west and closes the two Atyeo joins",()=>{
    for(const sign of [-1,1]){
      expect(joinedCorner("ashton_gate","west",sign)).toBe(true);
      expect(joinedCorner("ashton_gate","east",sign)).toBe(false);
      expect(joinedCorner("ashton_gate","north",sign)).toBe(sign>0);
      expect(joinedCorner("ashton_gate","south",sign)).toBe(sign<0);
    }
  });

  it("distinguishes housing, woodland and enclosed grounds",()=>{
    expect(groundCorners("brisbane_road").filter(c=>c.object.name.endsWith("flats"))).toHaveLength(4);
    expect(groundCorners("kenilworth_road")[0].object.name).toContain("homes");
    expect(groundCorners("adams_park").every(c=>c.object.getObjectByName("Tree crowns"))).toBe(true);
    expect(groundCorners("madejski_stadium").filter(c=>c.seating && c.object.getObjectByName("standRoof"))).toHaveLength(4);
  });
});
