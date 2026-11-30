// The night battlefield: terrain, sky, stars, moon, trees, rocks, grass, clouds, far peaks, lights.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { ARENA_R, heightAt, vnoise, mulberry32, decorations } from '/shared/terrain.js';

function glowTexture(inner, outer) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, inner); gr.addColorStop(0.35, outer); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function createWorld(scene, low = false) {
  const rand = mulberry32(21);
  scene.fog = new THREE.FogExp2(0x070d20, 0.0048);

  // sky dome
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec3 vDir; void main(){
      float h = clamp(vDir.y * 1.6 + 0.12, 0.0, 1.0);
      gl_FragColor = vec4(mix(vec3(0.06,0.11,0.24), vec3(0.008,0.014,0.045), pow(h, 0.7)), 1.0); }`,
  })));

  // stars
  const N = 2600, sp = new Float32Array(N * 3), sc = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const u = rand() * Math.PI * 2, v = Math.acos(rand() * 0.95), r = 800;
    sp.set([Math.sin(v) * Math.cos(u) * r, Math.cos(v) * r, Math.sin(v) * Math.sin(u) * r], i * 3);
    const b = 0.5 + rand() * 0.5; sc.set([b, b, b], i * 3);
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); sg.setAttribute('color', new THREE.BufferAttribute(sc, 3));
  scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true, fog: false })));

  // moon + halo
  const moonDir = new THREE.Vector3(-0.55, 0.36, -0.75).normalize();
  const moon = new THREE.Mesh(new THREE.SphereGeometry(22, 32, 16), new THREE.MeshBasicMaterial({ color: 0xfff4dc, fog: false }));
  moon.position.copy(moonDir).multiplyScalar(700); scene.add(moon);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('rgba(255,245,220,0.9)', 'rgba(150,180,255,0.18)'),
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true }));
  halo.scale.set(240, 240, 1); halo.position.copy(moon.position); scene.add(halo);

  // lights (moonlight shadow follows the local player)
  scene.add(new THREE.HemisphereLight(0x3d5590, 0x0c1608, 0.65));
  const moonLight = new THREE.DirectionalLight(0xa9bdff, 1.7);
  moonLight.castShadow = true; moonLight.shadow.mapSize.set(low ? 1024 : 2048, low ? 1024 : 2048);
  Object.assign(moonLight.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 200 });
  moonLight.shadow.bias = -0.0004; moonLight.shadow.normalBias = 0.04;
  scene.add(moonLight, moonLight.target);
  const fill = new THREE.DirectionalLight(0x7f95d8, 0.4); fill.position.set(40, 60, 60); scene.add(fill);

  // terrain with grass / dirt / rock colours
  const SIZE = 520, SEG = 260;
  const tg = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG); tg.rotateX(-Math.PI / 2);
  const tp = tg.attributes.position;
  for (let i = 0; i < tp.count; i++) tp.setY(i, heightAt(tp.getX(i), tp.getZ(i)));
  tg.computeVertexNormals();
  const tn = tg.attributes.normal, cols = new Float32Array(tp.count * 3);
  const gA = new THREE.Color(0x173f0d), gB = new THREE.Color(0x2e6016), dirt = new THREE.Color(0x2c1f13), rock = new THREE.Color(0x3c3936), snow = new THREE.Color(0xb8c4dc);
  const c = new THREE.Color();
  for (let i = 0; i < tp.count; i++) {
    const x = tp.getX(i), z = tp.getZ(i), y = tp.getY(i);
    c.copy(gA).lerp(gB, (vnoise(x * 0.12, z * 0.12) + 1) / 2);
    if (vnoise(x * 0.06 + 40, z * 0.06) > 0.5) c.lerp(dirt, 0.55);
    c.lerp(rock, 1 - THREE.MathUtils.smoothstep(tn.getY(i), 0.55, 0.75));
    if (y > 38) c.lerp(snow, THREE.MathUtils.smoothstep(y, 38, 50));
    cols.set([c.r, c.g, c.b], i * 3);
  }
  tg.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  const terrain = new THREE.Mesh(tg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
  terrain.receiveShadow = true; scene.add(terrain);

  // wind-blown grass across the battlefield
  const blade = new THREE.ConeGeometry(0.04, 0.42, 3); blade.translate(0, 0.21, 0);
  const grassMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 });
  const U = { uTime: { value: 0 } };
  grassMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float k = position.y / 0.42; float ph = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.5;
      transformed.x += sin(uTime * 2.2 + ph) * 0.1 * k * k; transformed.z += cos(uTime * 1.7 + ph) * 0.06 * k * k;`);
  };
  const GN = low ? 18000 : 80000, grass = new THREE.InstancedMesh(blade, grassMat, GN);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s3 = new THREE.Vector3(), p3 = new THREE.Vector3(), e = new THREE.Euler();
  for (let i = 0; i < GN; i++) {
    const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * (ARENA_R - 4), x = Math.cos(a) * r, z = Math.sin(a) * r;
    e.set((rand() - 0.5) * 0.3, rand() * Math.PI, (rand() - 0.5) * 0.3); q.setFromEuler(e);
    m4.compose(p3.set(x, heightAt(x, z), z), q, s3.set(1, 0.7 + rand() * 0.8, 1)); grass.setMatrixAt(i, m4);
    c.setHSL(0.26 + rand() * 0.05, 0.6, 0.12 + rand() * 0.1); grass.setColorAt(i, c);
  }
  grass.receiveShadow = true; scene.add(grass);

  // trees and rocks at the same spots the server uses for collisions
  const { trees, rocks } = decorations();
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.33, 0.42, 2.4, 10),
    new THREE.MeshStandardMaterial({ color: 0x3b2414, roughness: 0.9 }), trees.length);
  const leaves = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.7, 3),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75 }), trees.length);
  trees.forEach(([x, z, s], i) => {
    const y = heightAt(x, z);
    m4.compose(p3.set(x, y + 1.1 * s, z), q.identity(), s3.set(s, s, s)); trunks.setMatrixAt(i, m4);
    m4.compose(p3.set(x, y + 3.2 * s, z), q.identity(), s3.set(s, s * 1.1, s)); leaves.setMatrixAt(i, m4);
    c.setHSL(0.3 + rand() * 0.04, 0.55, 0.1 + rand() * 0.07); leaves.setColorAt(i, c);
  });
  trunks.castShadow = leaves.castShadow = true; leaves.receiveShadow = true; scene.add(trunks, leaves);
  const rockGeo = new RoundedBoxGeometry(1.6, 1.0, 1.3, 3, 0.25);
  const rockMesh = new THREE.InstancedMesh(rockGeo, new THREE.MeshStandardMaterial({ color: 0x6d6d70, roughness: 0.85 }), rocks.length);
  rocks.forEach(([x, z, s, ry], i) => {
    q.setFromEuler(e.set(0, ry, 0));
    m4.compose(p3.set(x, heightAt(x, z) + 0.35 * s, z), q, s3.set(s, s, s)); rockMesh.setMatrixAt(i, m4);
  });
  rockMesh.castShadow = rockMesh.receiveShadow = true; scene.add(rockMesh);

  // far snowy peaks
  const farMat = new THREE.MeshStandardMaterial({ color: 0x0e1426, roughness: 0.9, flatShading: true });
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xc9d3ea, roughness: 0.6, flatShading: true });
  for (let k = 0; k < 22; k++) {
    const a = (k / 22) * Math.PI * 2 + (rand() - 0.5) * 0.25, r = 330 + rand() * 90;
    const R = 80 + rand() * 50, Hh = 110 + rand() * 60, rz = rand() * Math.PI;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(R, Hh, 9), farMat);
    cone.position.set(Math.cos(a) * r, -20 + Hh / 2, Math.sin(a) * r); cone.rotation.y = rz; scene.add(cone);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(R * 0.25, Hh * 0.25, 9), snowMat);
    cap.position.set(cone.position.x, -20 + Hh - Hh * 0.125 + 0.2, cone.position.z); cap.rotation.y = rz; scene.add(cap);
  }

  // clouds drifting around the mountains
  const clouds = new THREE.Group();
  const cloudMat = new THREE.MeshStandardMaterial({ color: 0xc8d2ee, roughness: 1, transparent: true, opacity: 0.8, emissive: 0x1a2340, emissiveIntensity: 0.6 });
  const puff = new THREE.IcosahedronGeometry(1, 2);
  for (let k = 0; k < 40; k++) {
    const a = rand() * Math.PI * 2, r = 170 + rand() * 120, cy = 45 + rand() * 25;
    for (let p = 0; p < 4 + Math.floor(rand() * 4); p++) {
      const s = 6 + rand() * 7, m = new THREE.Mesh(puff, cloudMat);
      m.position.set(Math.cos(a) * r + (rand() - 0.5) * 24, cy + rand() * 4, Math.sin(a) * r + (rand() - 0.5) * 14);
      m.scale.set(s, s * 0.5, s * 0.9); clouds.add(m);
    }
  }
  scene.add(clouds);

  // fire braziers around the battlefield (flickering warm light)
  const braziers = [];
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x3a3a3e, roughness: 0.8, metalness: 0.2 });
  const flameTex = glowTexture('rgba(255,240,180,1)', 'rgba(255,120,20,0.55)');
  const bowlGeo = new THREE.CylinderGeometry(1.1, 0.6, 0.8, 16), postGeo = new THREE.CylinderGeometry(0.35, 0.5, 2.6, 10);
  const spots = [[0, 0, 12], ...Array.from({ length: 8 }, (_, k) => [k * Math.PI / 4, 1, 45]),
    ...Array.from({ length: 10 }, (_, k) => [k * Math.PI / 5 + 0.3, 2, 105])];
  for (const [a, ring, r] of spots) {
    for (const off of ring ? [0] : [0, Math.PI * 2 / 3, Math.PI * 4 / 3]) {
      const x = Math.cos(a + off) * r, z = Math.sin(a + off) * r, y = heightAt(x, z);
      const post = new THREE.Mesh(postGeo, stoneMat); post.position.set(x, y + 1.3, z); post.castShadow = true; scene.add(post);
      const bowl = new THREE.Mesh(bowlGeo, stoneMat); bowl.position.set(x, y + 2.9, z); bowl.castShadow = true; scene.add(bowl);
      const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      flame.position.set(x, y + 4, z); flame.scale.set(2.6, 3.4, 1); scene.add(flame);
      let light = null;
      if ((!low || !ring) && ring !== 2) { light = new THREE.PointLight(0xff8a3a, 60, 26, 2); light.position.set(x, y + 4.2, z); scene.add(light); }
      braziers.push({ flame, light, seed: rand() * 100 });
    }
  }

  // fireflies drifting near the camera target
  const FN = low ? 150 : 400, fpos = new Float32Array(FN * 3), fseed = [];
  for (let i = 0; i < FN; i++) fseed.push({ x: (rand() - 0.5) * 120, z: (rand() - 0.5) * 120, h: 0.5 + rand() * 4, s: rand() * 10 });
  const fgeo = new THREE.BufferGeometry(); fgeo.setAttribute('position', new THREE.BufferAttribute(fpos, 3));
  const fireflies = new THREE.Points(fgeo, new THREE.PointsMaterial({ size: 0.22, color: 0xd8ff7a, map: glowTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0.35)'),
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  scene.add(fireflies);
  let fx = 0, fz = 0;

  return {
    follow(x, y, z) {
      moonLight.position.set(x + moonDir.x * 80, y + 70, z + moonDir.z * 80);
      moonLight.target.position.set(x, y, z);
      fx = x; fz = z;
    },
    update(time, dt) {
      U.uTime.value = time; clouds.rotation.y += dt * 0.004;
      for (const b of braziers) {
        const f = 0.8 + 0.2 * Math.sin(time * 13 + b.seed) + 0.1 * Math.sin(time * 29 + b.seed * 2);
        if (b.light) b.light.intensity = 60 * f;
        b.flame.scale.set(2.4 * f, 3.4 * f, 1);
      }
      for (let i = 0; i < FN; i++) {
        const s = fseed[i];
        let x = s.x + Math.sin(time * 0.4 + s.s) * 3, z = s.z + Math.cos(time * 0.33 + s.s) * 3;
        x = fx + ((((x - fx) % 120) + 180) % 120) - 60; z = fz + ((((z - fz) % 120) + 180) % 120) - 60;   // wrap around the player
        fpos[i * 3] = x; fpos[i * 3 + 1] = heightAt(x, z) + s.h + Math.sin(time * 1.3 + s.s) * 0.4; fpos[i * 3 + 2] = z;
      }
      fgeo.attributes.position.needsUpdate = true;
    },
  };
}
