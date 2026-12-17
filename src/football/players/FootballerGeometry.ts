import * as THREE from "three";

// Cross sections in metres from the joint, ordered from bottom to top.
// +Z faces play. The shirt retains the cylinder UV convention used by kit photos.
type Ring = [y: number, halfWidth: number, halfDepth: number, centreZ?: number];
function section(rows: Ring[], segments = 14): THREE.BufferGeometry {
  const geometry = new THREE.CylinderGeometry(1, 1, 1, segments, rows.length - 1, true);
  const { position, uv } = geometry.attributes;
  const bottom = rows[0][0], top = rows[rows.length - 1][0];
  for (let j = 0; j < rows.length; j++) {
    const [y, width, depth, z = 0] = rows[rows.length - 1 - j];
    for (let i = 0; i <= segments; i++) {
      const index = j * (segments + 1) + i;
      const angle = 2 * Math.PI * i / segments;
      position.setXYZ(index, Math.sin(angle) * width, y, z + Math.cos(angle) * depth);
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

export const kitGeometry = {
  shirt: section([
    [0.02, .149, .098], [.045, .178, .122], [.065, .182, .121],
    [.084, .173, .116], [.112, .18, .119], [.18, .16, .11],
    [.25, .166, .112], [.38, .201, .13, .01], [.462, .213, .128, .009],
    [.515, .22, .108], [.55, .19, .092], [.582, .092, .077], [.59, .061, .056],
  ], 28),
  collar: section([[.57,.106,.09],[.585,.093,.081],[.597,.068,.066]],20),
  pelvis: section([[-.092,.116,.086,-.015],[-.052,.17,.117,-.017],[.02,.177,.12,-.01],[.09,.157,.102]],20),
  shorts: section([[-.235,.083,.085],[-.223,.095,.101],[-.185,.093,.099],[-.07,.099,.11,-.012],[0,.093,.102,-.01],[.055,.07,.078]]),
  hem: section([[-.229,.095,.101],[-.215,.096,.102]]),
  thigh: section([[-.449,.047,.052],[-.408,.059,.065,.008],[-.347,.067,.073],[-.24,.081,.088],[-.162,.087,.092]]),
  sock: section([[-.402,.039,.042],[-.34,.038,.044],[-.265,.041,.047,-.004],[-.17,.061,.067,-.014],[-.113,.065,.07,-.012],[-.063,.057,.06],[-.047,.053,.054]]),
  sockBand: section([[-.088,.064,.068,-.007],[-.071,.061,.065,-.003],[-.063,.059,.062]]),
  boot: section([[-.445,.051,.133,.067],[-.418,.054,.14,.067],[-.393,.054,.13,.06],[-.373,.049,.085,.016],[-.34,.046,.058,-.009],[-.328,.037,.044,-.01]],18),
  sole: section([[-.46,.001,.001,.067],[-.455,.05,.134,.067],[-.44,.054,.14,.067]],18),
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
