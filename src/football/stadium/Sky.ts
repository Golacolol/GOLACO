import * as THREE from "three";
import type { EnvironmentPreset } from "../environment/Environment";

const palettes = {
  DAY: ["#d9edfa", "#529ada", "#fff9db"],
  EVENING: ["#ffad78", "#394776", "#ffdc99"],
  NIGHT: ["#293957", "#03091a", "#eaf4ff"],
};

/** Render at the far plane, without camera translation or a moving horizon. */
export function createSky() {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, toneMapped: false,
    uniforms: {
      horizon: { value: new THREE.Color() }, zenith: { value: new THREE.Color() },
      lightTint: { value: new THREE.Color() }, direction: { value: new THREE.Vector3() },
      night: { value: 0 }, cloudCover: { value: 0 }, drift: { value: 0 },
    },
    vertexShader: `
      varying vec3 ray;
      void main() {
        ray = position;
        vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
        gl_Position = clip.xyww;
      }`,
    fragmentShader: `
      uniform vec3 horizon, zenith, lightTint, direction;
      uniform float night, cloudCover, drift;
      varying vec3 ray;
      float hash(vec2 v) {
        vec3 p = fract(vec3(v.xyx) * vec3(.1031,.1030,.0973));
        p += dot(p, p.yzx + 33.33);
        return fract((p.x+p.y)*p.z);
      }
      float noise(vec2 v) {
        vec2 i = floor(v), f = fract(v);
        f = f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                   mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      void main() {
        vec3 d = normalize(ray);
        float h = max(0.,d.y);
        vec3 sky = mix(horizon, zenith, 1.-exp(-5.8*h));
        float r = length(d-direction);
        sky += lightTint * (.48-.35*night) * exp(-8.*r);
        sky = mix(sky,lightTint,1.-smoothstep(.015,.017,r));
        if (night > .5) {
          vec2 cell = vec2(atan(d.z,d.x),asin(d.y))*175.;
          float star = smoothstep(.987,1.,hash(floor(cell))) *
            (1.-smoothstep(.04,.22,length(fract(cell)-.5)));
          sky += vec3(star * smoothstep(.02,.18,h));
        }
        vec2 uv = d.xz * 1.85 / (h+.13) + vec2(drift,0.);
        float field = .53*noise(uv)+.27*noise(uv*2.13)+.14*noise(uv*4.31)+.06*noise(uv*8.6);
        float cover = smoothstep(.43,.71,field+cloudCover) * smoothstep(0.,.08,h);
        vec3 clouds = mix(horizon,lightTint,.56) * mix(1.,.07,night);
        sky = mix(sky,clouds * (1.12-.55*field-cloudCover),cover*.86);
        gl_FragColor = vec4(sky,1.);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(2,2,2), material);
  mesh.frustumCulled = false;
  mesh.name = "Stadium sky";
  mesh.renderOrder = 1000;
  const u = material.uniforms;
  let speed = 0;
  return {
    mesh,
    configure(env: EnvironmentPreset) {
      const [horizon, zenith, tint] = palettes[env.timeOfDay];
      u.horizon.value.set(horizon);
      u.zenith.value.set(zenith);
      u.lightTint.value.set(tint);
      u.night.value = Number(env.timeOfDay === "NIGHT");
      u.direction.value.set(-.48, env.timeOfDay === "DAY" ? .47 : env.timeOfDay === "NIGHT" ? .17 : .065, -1).normalize();
      u.cloudCover.value = env.precipitation !== "none" ? .32 : env.weather === "SUNNY" ? -.1 : .02;
      if (env.weather==="FOGGY" || env.weather==="DRIZZLE") {
        const fog = env.weather==="FOGGY";
        const haze = new THREE.Color(env.fogColor);
        u.horizon.value.lerp(haze,fog ? .94 : .6);
        u.zenith.value.lerp(haze,fog ? .47 : .22);
        u.lightTint.value.lerp(haze,fog ? .85 : .44);
        u.cloudCover.value=fog ? .4 : .25;
      }
      speed = .011 + env.windZ * .014;
    },
    update(dt: number) { u.drift.value += speed * dt; },
    dispose() { mesh.geometry.dispose(); material.dispose(); },
  };
}
