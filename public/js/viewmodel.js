// First-person arms + sword attached to the camera, with swing animations and a glowing sword trail.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const ease = (x) => { x = Math.min(1, Math.max(0, x)); return 1 - Math.pow(1 - x, 3); };   // fast start, soft end
const smooth = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };

// poses for the sword hand, in camera space (camera looks down -Z). Euler order YXZ. The blade points along +Y.
const P = (x, y, z, rx, ry, rz) => ({ pos: new THREE.Vector3(x, y, z), rot: new THREE.Euler(rx, ry, rz, 'YXZ') });
const POSE = {
  idle: P(0.36, -0.40, -0.72, -0.35, 0.0, 0.35),
  block: P(0.05, -0.12, -0.62, -0.15, 0.0, 1.5),
  charge: P(0.62, 0.02, -0.40, -0.25, -1.5, 0.9),
};
const SWINGS = [
  [P(0.60, -0.22, -0.50, -1.45, -1.3, 0.4), P(-0.48, -0.36, -0.56, -1.45, 1.35, 0.4)],   // right -> left
  [P(-0.55, -0.22, -0.50, -1.45, 1.3, -0.4), P(0.52, -0.38, -0.56, -1.45, -1.35, -0.4)], // left -> right
  [P(0.18, 0.22, -0.46, 0.45, 0.0, 0.1), P(0.04, -0.58, -0.70, -2.3, 0.0, 0.1)],          // overhead chop
  [P(0.62, 0.02, -0.40, -0.25, -1.5, 0.9), P(-0.55, -0.58, -0.62, -1.9, 1.45, -0.3)],    // heavy diagonal
];

export class ViewModel {
  constructor(camera, envMap) {
    this.camera = camera;
    const steel = new THREE.MeshStandardMaterial({ color: 0x9aa4b2, metalness: 0.9, roughness: 0.28, envMap, envMapIntensity: 0.8 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1c2027, metalness: 0.85, roughness: 0.35, envMap, envMapIntensity: 0.6 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xd9a33a, metalness: 1, roughness: 0.25, envMap, envMapIntensity: 0.9 });
    const blade = new THREE.MeshStandardMaterial({ color: 0xd6dce6, metalness: 1, roughness: 0.12, envMap, envMapIntensity: 1.2 });
    const leather = new THREE.MeshStandardMaterial({ color: 0x4a2a14, roughness: 0.75 });
    const mk = (geo, mat, x, y, z, parent) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.renderOrder = 10; parent.add(m); return m; };

    this.root = new THREE.Group(); camera.add(this.root);
    // sword hand
    this.hand = new THREE.Group(); this.root.add(this.hand);
    mk(new RoundedBoxGeometry(0.06, 1.25, 0.018, 2, 0.008), blade, 0, 0.78, 0, this.hand);          // blade
    mk(new THREE.BoxGeometry(0.018, 1.05, 0.022), dark, 0, 0.72, 0, this.hand);                      // fuller groove
    mk(new RoundedBoxGeometry(0.34, 0.05, 0.07, 2, 0.015), gold, 0, 0.14, 0, this.hand);             // guard
    mk(new THREE.CylinderGeometry(0.025, 0.025, 0.18, 10), leather, 0, 0.04, 0, this.hand);          // grip
    mk(new THREE.SphereGeometry(0.04, 12, 8), gold, 0, -0.07, 0, this.hand);                         // pommel
    mk(new RoundedBoxGeometry(0.14, 0.13, 0.16, 2, 0.03), dark, 0, 0.03, 0.02, this.hand);           // gauntlet fist
    const fore = mk(new RoundedBoxGeometry(0.15, 0.15, 0.6, 2, 0.04), steel, 0.04, -0.08, 0.34, this.hand); // forearm reaching back to you
    fore.rotation.x = 0.25;
    // off hand (left), stays low on screen
    this.off = new THREE.Group(); this.root.add(this.off);
    mk(new RoundedBoxGeometry(0.14, 0.13, 0.16, 2, 0.03), dark, 0, 0, 0, this.off);
    mk(new RoundedBoxGeometry(0.15, 0.15, 0.6, 2, 0.04), steel, 0, -0.04, 0.33, this.off).rotation.x = 0.3;
    this.off.position.set(-0.42, -0.5, -0.62);

    // glowing trail behind the blade tip
    this.N = 16; this.trailPts = [];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.N * 2 * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.N * 2 * 3), 3));
    const idx = []; for (let i = 0; i < this.N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    geo.setIndex(idx);
    this.trail = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    this.trail.frustumCulled = false; this.trail.renderOrder = 11; camera.add(this.trail);

    this.state = 'idle'; this.t = 0; this.swingType = 0; this.charge = 0; this.blocking = false;
    this.cur = { pos: POSE.idle.pos.clone(), rot: POSE.idle.rot.clone() };
    this.phase = 0; this.kick = 0; this.tip = new THREE.Vector3(); this.mid = new THREE.Vector3();
  }

  swing(type) { this.state = 'swing'; this.swingType = type; this.t = 0; this.from = { pos: this.cur.pos.clone(), rot: this.cur.rot.clone() }; }
  setVisible(v) { this.root.visible = v; this.trail.visible = v; }
  recoil(amount = 1) { this.kick = Math.max(this.kick, amount); }

  update(dt, time, speed, blocking, charging) {
    let goal = POSE.idle, trailOn = false;
    if (this.state === 'swing') {
      this.t += dt;
      const [a, b] = SWINGS[this.swingType], heavy = this.swingType === 3;
      const wind = heavy ? 0.05 : 0.07, strike = heavy ? 0.2 : 0.15, back = 0.28;
      if (this.t < wind) { this.lerpTo(this.from, a, smooth(this.t / wind)); }
      else if (this.t < wind + strike) { this.lerpTo(a, b, ease((this.t - wind) / strike)); trailOn = true; }
      else if (this.t < wind + strike + back) { this.lerpTo(b, POSE.idle, smooth((this.t - wind - strike) / back)); trailOn = this.t < wind + strike + 0.06; }
      else this.state = 'idle';
    }
    if (this.state !== 'swing') {
      goal = blocking ? POSE.block : charging > 0 ? POSE.charge : POSE.idle;
      const k = Math.min(1, dt * (blocking ? 18 : 10));
      this.cur.pos.lerp(goal.pos, k);
      this.cur.rot.set(THREE.MathUtils.lerp(this.cur.rot.x, goal.rot.x, k), THREE.MathUtils.lerp(this.cur.rot.y, goal.rot.y, k), THREE.MathUtils.lerp(this.cur.rot.z, goal.rot.z, k));
    }
    // walking bob, breathing, charge shake, recoil kick
    this.phase += dt * (3 + speed * 0.9);
    const amp = Math.min(1, speed / 8);
    this.kick = Math.max(0, this.kick - dt * 6);
    const shake = charging > 0.35 ? (Math.random() - 0.5) * 0.012 * charging : 0;
    this.hand.position.set(this.cur.pos.x + Math.cos(this.phase) * 0.015 * amp + shake,
      this.cur.pos.y + Math.abs(Math.sin(this.phase)) * 0.025 * amp + Math.sin(time * 1.6) * 0.004 + shake, this.cur.pos.z + this.kick * 0.12);
    this.hand.rotation.copy(this.cur.rot); this.hand.rotation.x -= this.kick * 0.3;
    this.off.position.y = -0.5 + Math.abs(Math.sin(this.phase + 1.5)) * 0.02 * amp;

    // trail: blade tip and middle, sampled in camera space
    this.hand.updateMatrix();
    this.tip.set(0, 1.38, 0).applyMatrix4(this.hand.matrix); this.mid.set(0, 0.5, 0).applyMatrix4(this.hand.matrix);
    this.trailPts.unshift([this.tip.clone(), this.mid.clone(), trailOn ? 1 : 0]);
    if (this.trailPts.length > this.N) this.trailPts.pop();
    const pos = this.trail.geometry.attributes.position, col = this.trail.geometry.attributes.color;
    for (let i = 0; i < this.N; i++) {
      const s = this.trailPts[Math.min(i, this.trailPts.length - 1)];
      const f = s[2] * (1 - i / this.N);
      pos.setXYZ(i * 2, s[0].x, s[0].y, s[0].z); pos.setXYZ(i * 2 + 1, s[1].x, s[1].y, s[1].z);
      const c = this.swingType === 3 ? [1, 0.75, 0.35] : [0.75, 0.9, 1];
      col.setXYZ(i * 2, c[0] * f, c[1] * f, c[2] * f); col.setXYZ(i * 2 + 1, 0, 0, 0);
    }
    pos.needsUpdate = col.needsUpdate = true;
  }

  lerpTo(a, b, k) {
    this.cur.pos.lerpVectors(a.pos, b.pos, k);
    this.cur.rot.set(THREE.MathUtils.lerp(a.rot.x, b.rot.x, k), THREE.MathUtils.lerp(a.rot.y, b.rot.y, k), THREE.MathUtils.lerp(a.rot.z, b.rot.z, k));
  }
}
