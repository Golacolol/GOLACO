import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// A single draw per section. The material tag keeps skin, hair and trousers
// independent of the per-instance shirt colour.
function figure() {
  const parts: THREE.BufferGeometry[] = [];
  function part(g: THREE.BufferGeometry, x: number, y: number, z: number, tag: number, arm = 0) {
    const data = new Float32Array(g.attributes.position.count * 2);
    for (let i = 0; i < data.length; i += 2) { data[i] = tag; data[i+1] = arm; }
    g.setAttribute("part", new THREE.BufferAttribute(data, 2));
    parts.push(g.translate(x, y, z));
  }
  part(new THREE.CylinderGeometry(.24, .18, .53, 7).scale(1,1,.64), 0,.23,0,0);
  part(new THREE.SphereGeometry(.132, 7, 5).scale(.91,1.18,1),0,.67,.035,1);
  part(new THREE.SphereGeometry(.14, 7, 3, 0, Math.PI*2, 0, 1.28).scale(.94,1.15,1),0,.68,.019,2);
  part(new THREE.CylinderGeometry(.16,.18,.084,7).scale(1,1,.82),0,.49,0,4);
  part(new THREE.BoxGeometry(.09,.28,.045),-.093,.34,.14,4);
  for (const side of [-1,1]) {
    part(new THREE.CylinderGeometry(.092,.07,.7,5),side*.095,-.35,0,3);
    part(new THREE.CylinderGeometry(.079,.059,.48,5),side*.243,.21,0,0,side);
    part(new THREE.SphereGeometry(.065,5,3),side*.243,-.04,0,1,side);
  }
  const geometry = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return geometry;
}

export function supporters(seats: number) {
  const mood = { value: 0 }, clock = { value: 0 };
  const thrower = {value:new THREE.Vector3(0,0,0)};
  const mat = new THREE.MeshLambertMaterial();
  mat.onBeforeCompile = shader => {
    shader.uniforms.thrower = thrower;
    shader.uniforms.cheer = mood;
    shader.uniforms.clockTime = clock;
    shader.vertexShader = `
      attribute vec2 part;
      uniform float cheer, clockTime;
      uniform vec3 thrower;
    ` + shader.vertexShader.replace("#include <color_vertex>", `
      #include <color_vertex>
      float seed = fract(sin(dot(vec2(instanceMatrix[3].z,instanceMatrix[0].y + instanceMatrix[1].y),vec2(12.98,78.23))) * 4375.55);
      if (part.x == 1.) vColor.rgb = mix(vec3(.19,.075,.04),vec3(.96,.63,.42),seed);
      if (part.x == 2.) vColor.rgb = mix(vec3(.026,.015,.01),vec3(.54,.33,.11),pow(seed,4.));
      if (part.x == 3.) vColor.rgb = mix(vec3(.018,.025,.04),vec3(.10,.15,.22),seed);
      if (part.x == 4.) vColor.rgb = seed > .48 ? vec3(.94,.91,.8) : instanceColor.rgb * .56;
    `).replace("#include <begin_vertex>", `
      #include <begin_vertex>
      if (part.y != 0.) {
        float a = part.y * (.12 + .09*sin(clockTime*2.+seed*32.) +
          cheer * (2.46 + .38*sin(clockTime*6.+seed*24.)) * smoothstep(.05,.33,seed));
        float throwing = distance(instanceMatrix[3].xz,thrower.xy) < .18 ? thrower.z : 0.;
        vec2 shoulder = vec2(part.y*.243,.45);
        transformed.xy = shoulder + mat2(cos(a),sin(a),-sin(a),cos(a)) * (position.xy - shoulder);
        if (throwing > 0.) {
          float reach = .45-position.y;
          float pitch = 3.12*throwing;
          transformed.x = position.x-part.y*reach*.39*throwing;
          transformed.y = .45-reach*cos(pitch);
          transformed.z = position.z + reach*sin(pitch) + .14*throwing;
        }
      }
    `);
  };
  const mesh = new THREE.InstancedMesh(figure(), mat, seats);
  // Even empty blocks need the instance colour attribute for shader compilation.
  if (seats) mesh.setColorAt(0,new THREE.Color(0xffffff));
  mesh.name = "supporters";
  mesh.userData.thrower = thrower;
  mesh.userData.cheer = mood;
  mesh.userData.clock = clock;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  return mesh;
}
