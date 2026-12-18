import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// Cross sections in metres from the joint, ordered from bottom to top.
// +Z faces play. The shirt retains the cylinder UV convention used by kit photos.
type Ring = [y: number, halfWidth: number, halfDepth: number, centreZ?: number];
function section(rows: Ring[], segments = 14, folds = false): THREE.BufferGeometry {
  const geometry = new THREE.CylinderGeometry(1, 1, 1, segments, rows.length - 1, true);
  const { position, uv } = geometry.attributes;
  const bottom = rows[0][0], top = rows[rows.length - 1][0];
  for (let j = 0; j < rows.length; j++) {
    const [y, width, depth, z = 0] = rows[rows.length - 1 - j];
    for (let i = 0; i <= segments; i++) {
      const index = j * (segments + 1) + i;
      const angle = 2 * Math.PI * i / segments;
      const x = Math.sin(angle)*width;
      const crease = folds && y>.04 && y<.26
        ? .006*Math.sin(85*y+13*x)*Math.sin((y-.04)*Math.PI/.23) : 0;
      position.setXYZ(index,x,y,z+Math.cos(angle)*(depth+crease));
      uv.setY(index, (y - bottom) / (top - bottom));
    }
  }
  geometry.computeVertexNormals();
  const normal = geometry.attributes.normal;
  // Weld lighting across the UV seam at the centre of the chest.
  for (let j = 0; j < rows.length; ++j) {
    const a = j * (segments + 1), b = a + segments;
    const n = new THREE.Vector3().fromBufferAttribute(normal, a)
      .add(new THREE.Vector3().fromBufferAttribute(normal, b)).normalize();
    normal.setXYZ(a, n.x, n.y, n.z);
    normal.setXYZ(b, n.x, n.y, n.z);
  }
  return geometry;
}

// Build these once for all squads. Fingers, studs and laces each share
// the draw call of their parent material and move with the existing joints.
function handShape(glove: boolean) {
  const palm = new THREE.SphereGeometry(1,10,8).scale(.026,.049,.039);
  const pieces: THREE.BufferGeometry[] = [palm];
  for (let i=0;i<4;i++) {
    const length = [.034,.042,.045,.041][i];
    pieces.push(new THREE.SphereGeometry(1,7,6).scale(.014,length,.011)
      .rotateZ(-.12).translate(-.005,-.026-length*.54,(i-1.5)*.018));
  }
  pieces.push(new THREE.SphereGeometry(1,8,6).scale(.014,.032,.015)
    .rotateX(-.58).translate(-.012,-.003,.038));
  const shape = mergeGeometries(pieces);
  return glove ? shape.scale(1.34,1.2,1.33) : shape;
}

function studdedSole() {
  const pieces: THREE.BufferGeometry[] = [
    section([[-.451,.001,.001,.067],[-.448,.05,.134,.067],[-.44,.054,.14,.067]],18),
  ];
  for (const z of [-.028,.026,.1,.153]) {
    for (const side of [-1,1]) {
      pieces.push(new THREE.CylinderGeometry(.009,.006,.014,6)
        .translate(side*.028,-.453,z));
    }
  }
  return mergeGeometries(pieces);
}

function bootLaces() {
  const strips: THREE.BufferGeometry[] = [];
  for (let i=0;i<4;i++) {
    for (const side of [-1,1]) {
      strips.push(new THREE.BoxGeometry(.045,.004,.005)
        .rotateY(side*.28).rotateX(.22).translate(0,-.375-i*.003,.089+i*.014));
    }
  }
  return mergeGeometries(strips);
}

// Soft off-white sclera, iris and a small catchlight in a single mesh.
function eyeShape() {
  const lens = (x:number,y:number,z:number,depth:number,hex:number) => {
    const shape = new THREE.SphereGeometry(1,10,7).scale(x,y,z).translate(0,0,depth);
    const colours = new THREE.BufferAttribute(new Float32Array(shape.attributes.position.count*3),3);
    const tint = new THREE.Color(hex);
    for(let i=0;i<colours.count;i++) colours.setXYZ(i,tint.r,tint.g,tint.b);
    return shape.setAttribute("color",colours);
  };
  return mergeGeometries([
    lens(.012,.0048,.003,0,0xc3b4a2), lens(.0049,.0046,.002,.002,0x271b16),
    lens(.001,.001,.0006,.004,0xfff6e3).translate(-.0015,.0014,0),
  ]);
}

export const kitGeometry = {
  shirt: section([
    [0.02, .149, .098], [.045, .178, .122], [.065, .182, .121],
    [.084, .173, .116], [.112, .18, .119], [.18, .16, .11],
    [.25, .166, .112], [.38, .201, .13, .01], [.462, .213, .128, .009],
    [.515, .22, .108], [.55, .19, .092], [.582, .092, .077], [.59, .061, .056],
  ], 28, true),
  eye: eyeShape(),
  nose: section([[-.049,.004,.004,.103],[-.044,.016,.012,.11],
    [-.035,.013,.016,.111],[-.008,.009,.009,.103],[.019,.008,.005,.099]],10),
  hand: handShape(false),
  glove: handShape(true),
  gloveStrap: section([[-.287,.04,.049],[-.279,.043,.05],[-.246,.039,.045],[-.242,.034,.04]]),
  laces: bootLaces(),
  shortsNumber: new THREE.CylinderGeometry(.106,.105,.088,12,1,true,-.55,1.1),
  collar: section([[.57,.106,.09],[.585,.093,.081],[.597,.068,.066]],20),
  pelvis: section([[-.092,.116,.086,-.015],[-.052,.17,.117,-.017],[.02,.177,.12,-.01],[.09,.157,.102]],20),
  shorts: section([[-.235,.083,.085],[-.223,.095,.101],[-.185,.093,.099],[-.07,.099,.11,-.012],[0,.093,.102,-.01],[.055,.07,.078]]),
  hem: section([[-.229,.095,.101],[-.215,.096,.102]]),
  thigh: section([[-.449,.047,.052],[-.408,.059,.065,.008],[-.347,.067,.073],[-.24,.081,.088],[-.162,.087,.092]]),
  sock: section([[-.402,.039,.042],[-.34,.038,.044],[-.265,.041,.047,-.004],[-.17,.061,.067,-.014],[-.113,.065,.07,-.012],[-.063,.057,.06],[-.047,.053,.054]]),
  sockBand: mergeGeometries([
    section([[-.086,.064,.068,-.007],[-.068,.06,.064,-.002]]),
    section([[-.104,.066,.07,-.011],[-.098,.066,.07,-.01]]),
  ]),
  boot: section([[-.445,.051,.133,.067],[-.418,.054,.14,.067],[-.393,.054,.13,.06],[-.373,.049,.085,.016],[-.34,.046,.058,-.009],[-.328,.037,.044,-.01]],18),
  sole: studdedSole(),
  sleeve: section([[-.204,.066,.069],[-.169,.07,.073],[-.08,.075,.085],[0,.079,.083],[.046,.067,.069],[.074,.041,.048],[.082,.001,.001]]),
  cuff: section([[-.206,.067,.071],[-.187,.07,.074]]),
  upperArm: section([[-.337,.036,.04],[-.29,.045,.048],[-.218,.055,.06],[-.155,.059,.065]]),
  forearm: section([[-.267,.028,.031],[-.206,.032,.035],[-.116,.044,.046],[-.055,.048,.05],[0,.043,.044],[.035,.028,.03]]),
  head: section([[-.122,.027,.036,.041],[-.109,.056,.069,.023],[-.07,.076,.09,.01],[-.028,.085,.101,.003],[.019,.087,.101],[.077,.086,.095,-.004],[.107,.065,.074,-.009],[.123,.001,.001]],20),
  hair: section([[.025,.087,.1,-.004],[.074,.094,.105,-.007],[.105,.078,.091,-.005],[.126,.054,.063],[.136,.001,.001]],18),
  neck: new THREE.CylinderGeometry(.056,.066,.106,14),
  detail: new THREE.SphereGeometry(1,10,8),
  joint: new THREE.SphereGeometry(.058,12,10),
};
