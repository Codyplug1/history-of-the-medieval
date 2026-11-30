// Roblox-style knight with metal armour, cape, sword, faces, name tag + health bar, and animations.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const COLORS = ['#c0141c', '#1f6fe0', '#1fa64a', '#f0b020', '#8a2be2', '#ff6a00', '#e0e0e0', '#222222', '#00b5c0', '#ff4fa0'];

const GEO = {};
const box = (w, h, d, r = 0.08) => (GEO[`${w},${h},${d},${r}`] ||= new RoundedBoxGeometry(w, h, d, 3, r));
const headGeo = new THREE.CylinderGeometry(0.62, 0.62, 1.2, 40, 1, false, Math.PI, Math.PI * 2);
const helmGeo = new THREE.CylinderGeometry(0.69, 0.69, 0.55, 40);
const bandGeo = new THREE.CylinderGeometry(0.71, 0.71, 0.12, 40);
const gripGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.6, 12);
const pommelGeo = new THREE.SphereGeometry(0.2, 14, 10);

function faceTexture(expr) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#e3ac86'; g.fillRect(0, 0, 512, 256);
  const cx = 256, ey = 108, my = 176;
  g.fillStyle = '#0a0a0d'; g.beginPath(); g.roundRect(cx - 58, ey - 22, 50, 40, 8); g.roundRect(cx + 8, ey - 22, 50, 40, 8); g.fill();
  g.fillStyle = 'rgba(140,180,255,0.35)'; g.fillRect(cx - 50, ey - 16, 14, 6); g.fillRect(cx + 16, ey - 16, 14, 6);
  g.fillStyle = '#d9a52c'; g.fillRect(cx - 64, ey - 26, 128, 7); g.fillRect(cx - 9, ey - 8, 18, 6);
  g.fillStyle = '#111'; g.strokeStyle = '#111'; g.lineCap = 'round'; g.lineWidth = 9;
  if (expr === 'cool') { g.beginPath(); g.moveTo(cx - 6, my); g.lineTo(cx + 28, my - 2); g.stroke(); }
  if (expr === 'smirk') { g.beginPath(); g.moveTo(cx - 22, my + 4); g.quadraticCurveTo(cx + 10, my + 6, cx + 30, my - 10); g.stroke(); }
  if (expr === 'grin') { g.beginPath(); g.roundRect(cx - 34, my - 14, 68, 32, 12); g.fill(); g.fillStyle = '#f4f1ea'; g.fillRect(cx - 28, my - 10, 56, 10); }
  if (expr === 'scared') { g.beginPath(); g.ellipse(cx, my, 11, 15, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#9fd8ff'; g.beginPath(); g.ellipse(cx + 70, ey + 24, 8, 13, 0, 0, Math.PI * 2); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
let FACES = null;

const bump = (x) => Math.sin(Math.PI * Math.min(1, Math.max(0, x)));
const ease = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };

export class Knight {
  constructor(scene, envMap, colorIndex, name, isMe) {
    FACES ||= { cool: faceTexture('cool'), smirk: faceTexture('smirk'), grin: faceTexture('grin'), scared: faceTexture('scared') };
    const team = new THREE.Color(COLORS[colorIndex % COLORS.length]);
    const steel = new THREE.MeshStandardMaterial({ color: 0x8c96a3, metalness: 0.9, roughness: 0.3, envMap, envMapIntensity: 0.55 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1c2027, metalness: 0.85, roughness: 0.35, envMap, envMapIntensity: 0.5 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xd9a33a, metalness: 1, roughness: 0.25, envMap, envMapIntensity: 0.7 });
    const leather = new THREE.MeshStandardMaterial({ color: 0x4a2a14, roughness: 0.75 });
    const cloth = new THREE.MeshStandardMaterial({ color: team, roughness: 0.8, side: THREE.DoubleSide });
    const blade = new THREE.MeshStandardMaterial({ color: 0xc9cfd8, metalness: 1, roughness: 0.15, envMap, envMapIntensity: 0.9 });
    this.faceMat = new THREE.MeshStandardMaterial({ map: FACES.cool, roughness: 0.5 });
    const skinTop = new THREE.MeshStandardMaterial({ color: 0xe3ac86, roughness: 0.5 });
    this.flashMats = [steel, dark];

    const add = (parent, geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
    this.root = new THREE.Group(); scene.add(this.root);
    this.body = new THREE.Group(); this.root.add(this.body);

    this.legL = new THREE.Group(); this.legL.position.set(0.5, 2, 0);
    this.legR = new THREE.Group(); this.legR.position.set(-0.5, 2, 0);
    for (const leg of [this.legL, this.legR]) { add(leg, box(0.98, 2, 0.98), steel, 0, -1, 0); this.body.add(leg); }
    add(this.body, box(2, 2, 1, 0.1), steel, 0, 3, 0);
    add(this.body, box(2.06, 0.28, 1.06, 0.05), leather, 0, 2.15, 0);
    add(this.body, box(0.4, 0.3, 0.08, 0.03), gold, 0, 2.15, 0.54);
    add(this.body, box(0.22, 1.0, 0.06, 0.02), team.getHex() === 0x222222 ? gold : cloth, 0, 3.15, 0.52);
    add(this.body, box(0.7, 0.22, 0.06, 0.02), team.getHex() === 0x222222 ? gold : cloth, 0, 3.35, 0.52);
    for (const sx of [-1.5, 1.5]) add(this.body, box(1.25, 0.5, 1.2, 0.15), dark, sx, 3.95, 0);
    this.armL = new THREE.Group(); this.armL.position.set(1.5, 3.8, 0);
    this.armR = new THREE.Group(); this.armR.position.set(-1.5, 3.8, 0);
    for (const arm of [this.armL, this.armR]) { add(arm, box(0.98, 2, 0.98), steel, 0, -0.8, 0); add(arm, box(1.02, 0.5, 1.02), dark, 0, -1.55, 0); this.body.add(arm); }
    this.head = new THREE.Group(); this.head.position.set(0, 4.62, 0); this.body.add(this.head);
    const hm = new THREE.Mesh(headGeo, [this.faceMat, skinTop, skinTop]); hm.castShadow = true; this.head.add(hm);
    add(this.head, helmGeo, steel, 0, 0.42, 0); add(this.head, bandGeo, gold, 0, 0.18, 0);
    add(this.head, box(0.22, 0.45, 1.1, 0.1), cloth, 0, 0.85, -0.15);

    // cape
    this.capeGeo = new THREE.PlaneGeometry(2.0, 3.4, 8, 14); this.capeGeo.translate(0, -1.7, 0);
    this.capeRest = this.capeGeo.attributes.position.array.slice();
    const cape = new THREE.Mesh(this.capeGeo, cloth); cape.position.set(0, 3.95, -0.6); cape.castShadow = true; this.body.add(cape);

    // sword in the left hand, blade forward
    const sword = new THREE.Group();
    add(sword, box(0.32, 2.6, 0.1, 0.03), blade, 0, -1.6, 0); add(sword, box(1.3, 0.26, 0.3, 0.06), gold, 0, -0.35, 0);
    add(sword, gripGeo, leather, 0, 0, 0); add(sword, pommelGeo, gold, 0, 0.4, 0);
    sword.position.set(0, -1.6, 0.1); sword.rotation.set(-Math.PI / 2, 0, 0); this.armL.add(sword);

    // name tag + health bar (sprite always faces the camera)
    this.tagCanvas = document.createElement('canvas'); this.tagCanvas.width = 256; this.tagCanvas.height = 64;
    this.tagTex = new THREE.CanvasTexture(this.tagCanvas); this.tagTex.colorSpace = THREE.SRGBColorSpace;
    this.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tagTex, depthWrite: false, transparent: true }));
    this.tag.scale.set(4, 1, 1); this.tag.position.set(0, 6.4, 0); this.root.add(this.tag);
    this.name = name; this.isMe = isMe; this.tag.visible = !isMe;
    this.drawTag(100);

    // shield bubble (Shield ability)
    this.bubble = new THREE.Mesh(new THREE.SphereGeometry(3.2, 32, 16), new THREE.MeshBasicMaterial({
      color: 0x6fd8ff, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.bubble.position.y = 3; this.bubble.visible = false; this.root.add(this.bubble);

    this.phase = 0; this.attackT = -1; this.hurtT = -1; this.deadT = -1; this.exprT = 0; this.flash = 0;
    this.finT = -1; this.finDriven = false; this.atkType = 2;
    this.prev = new THREE.Vector3(); this.speed = 0; this.status = 0; this.scaleNow = 1; this.lift = 0;
    this.tint = new THREE.Color();
  }

  // status effects from abilities: 1 shield, 4 rage, 8 vampire, 16 invisible, 32 frozen, 64 slow, 128 thorns, 256 giant, 512 in the air
  setStatus(bits) {
    this.status = bits;
    this.bubble.visible = !!(bits & 1);
    const invis = !!(bits & 16);
    this.body.visible = !invis || this.isMe;
    this.tag.visible = !invis && !this.isMe && this.deadT < 0;
    this.tint.setRGB(0, 0, 0);
    if (bits & 32) this.tint.setRGB(0.25, 0.6, 1.0);
    else if (bits & 4) this.tint.setRGB(0.8, 0.08, 0.02);
    else if (bits & 8) this.tint.setRGB(0.45, 0.05, 0.6);
    else if (bits & 128) this.tint.setRGB(0.1, 0.5, 0.1);
    else if (bits & 64) this.tint.setRGB(0.1, 0.3, 0.5);
    if (invis && this.isMe) this.tint.setRGB(0.15, 0.15, 0.3);
  }

  drawTag(hp) {
    const g = this.tagCanvas.getContext('2d'); g.clearRect(0, 0, 256, 64);
    g.font = 'bold 26px Segoe UI, system-ui'; g.textAlign = 'center'; g.lineWidth = 5; g.strokeStyle = 'rgba(0,0,0,0.75)';
    g.strokeText(this.name, 128, 28); g.fillStyle = '#fff'; g.fillText(this.name, 128, 28);
    g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(48, 40, 160, 12);
    g.fillStyle = hp > 50 ? '#5ee06b' : hp > 25 ? '#ffc34d' : '#ff5050'; g.fillRect(50, 42, 156 * (hp / 100), 8);
    this.tagTex.needsUpdate = true;
  }

  setFace(expr, t = 0.7) { this.faceMat.map = FACES[expr]; this.exprT = t; }
  attack(type = 2) { this.attackT = 0; this.atkType = type; this.setFace('grin', 0.5); }
  finisher(role, kind) { this.finT = 0; this.finRole = role; this.finKind = kind; this.setFace(role === 'a' ? 'smirk' : 'scared', 2.2); }
  hurt(hp) { this.hurtT = 0; this.flash = 1; this.setFace('scared', 0.6); this.drawTag(hp); }
  die() { this.deadT = 0; this.tag.visible = false; this.setFace('scared', 99); }
  respawn(hp) { this.deadT = -1; this.finT = -1; this.root.rotation.x = 0; this.root.rotation.z = 0; this.body.position.set(0, 0, 0); this.tag.visible = !this.isMe; this.setFace('cool', 0); this.drawTag(hp); }
  dispose(scene) { scene.remove(this.root); this.tagTex.dispose(); }

  place(x, y, z, yaw, dt) {
    this.root.position.set(x, y, z); this.root.rotation.y = yaw;
    const moved = Math.hypot(x - this.prev.x, z - this.prev.z);
    this.speed = THREE.MathUtils.lerp(this.speed, dt > 0 ? moved / dt : 0, 0.25); this.prev.set(x, y, z);
  }

  update(dt, time) {
    const amp = Math.min(1, this.speed / 8);
    this.phase += dt * (4 + this.speed * 0.9);
    const s = Math.sin(this.phase);
    const p = { y: Math.abs(s) * 0.12 * amp + Math.sin(time * 2) * 0.02, rotX: 0, rotY: 0,
      legL: 0.65 * amp * s, legR: -0.65 * amp * s, armRx: -0.55 * amp * s, armRz: -0.1, armLx: -0.9 + 0.15 * amp * s, armLz: 0.15, headX: 0 };

    const st = this.status;
    if (st & 1024) { p.armLx = -1.55; p.armLz = 1.15; p.rotY = -0.3; p.legL *= 0.4; p.legR *= 0.4; }       // blocking: sword across the body
    if (st & 2048) { p.rotX -= 0.35; p.armLx = 0.2; p.armRx = 0.3; }                                       // staggered
    if (this.attackT >= 0) {
      const heavy = this.atkType === 3, dur = heavy ? 0.6 : 0.36;
      this.attackT += dt; const k = this.attackT / dur;
      if (this.atkType === 2 || heavy) {           // overhead / heavy slash
        const top = heavy ? -3.0 : -2.8;
        if (k < 0.35) { const w = ease(k / 0.35); p.armLx = THREE.MathUtils.lerp(p.armLx, top, w); p.armLz = 0.15 + 0.5 * w; p.rotY = (heavy ? 0.7 : 0.35) * w; }
        else { const w = ease((k - 0.35) / 0.65); p.armLx = THREE.MathUtils.lerp(top, -0.3, w); p.armLz = 0.65 - 1.0 * w; p.rotY = (heavy ? 0.7 : 0.35) - (heavy ? 1.4 : 0.7) * w; p.y -= (heavy ? 0.35 : 0.15) * bump(w); }
      } else {                                     // horizontal slashes, alternating direction
        const dir = this.atkType === 0 ? 1 : -1, w = ease(k);
        p.armLx = -1.5; p.armLz = 0.15 + (1.3 - 2.0 * w) * (dir > 0 ? 1 : -0.4) ;
        p.rotY = dir * (0.6 - 1.2 * w);
      }
      if (k >= 1) this.attackT = -1;
    }
    let off = null, spinZ = 0, tipX = 0;
    if (this.finT >= 0 && this.finT !== undefined) {          // finishing moves (time = cinematic clock, impact around 1.2)
      if (!this.finDriven) this.finT += dt;
      this.finDriven = false;
      const t = this.finT, L = THREE.MathUtils.lerp, seg = (a, b) => ease((t - a) / (b - a));
      p.legL = p.legR = 0;
      if (this.finRole === 'a') {
        if (this.finKind === 0) {                  // SKYBREAKER: leap high, slam down
          const crouch = seg(0, 0.45) * (1 - seg(0.45, 0.6)), up = seg(0.5, 1.0) * (1 - seg(1.0, 1.2));
          p.y += -0.6 * crouch + 4.2 * up - 0.4 * seg(1.15, 1.25) * (1 - seg(1.8, 2.4));
          p.armLx = L(L(-0.9, -0.2, crouch), -3.1, seg(0.45, 0.95)); if (t > 1.0) p.armLx = L(-3.1, -0.5, seg(1.0, 1.2));
          p.armLz = 0.3; p.armRx = -1.2 * up; p.rotX = 0.35 * seg(1.0, 1.2) * (1 - seg(1.8, 2.4));
          p.legL = p.legR = -0.9 * crouch + 0.5 * up;
        } else if (this.finKind === 1) {           // TEMPEST: wind up, double spin, final slash
          const wind = seg(0, 0.6), spin = seg(0.6, 1.2);
          p.rotY = -0.9 * wind * (1 - spin) + spin * Math.PI * 4;
          p.armLx = -1.55; p.armLz = L(0.4, 1.4, wind); p.armRz = -1.3 * spin; p.y += 0.6 * bump(spin);
          if (t > 1.2) { p.armLz = L(1.4, -0.4, seg(1.2, 1.35)); }
        } else {                                   // JUDGEMENT: uppercut, leap, overhead slam
          const low = seg(0, 0.6) * (1 - seg(0.6, 0.9)), up = seg(0.95, 1.35) * (1 - seg(1.45, 1.7));
          p.y += -0.7 * low + 0.8 * seg(0.6, 0.9) * (1 - seg(0.9, 1.0)) + 4.5 * up;
          p.armLx = t < 0.9 ? L(0.4, -3.0, seg(0.6, 0.9)) : t < 1.35 ? -3.1 : L(-3.1, -0.4, seg(1.35, 1.5));
          p.armLz = 0.25; p.legL = p.legR = -0.8 * low; p.rotX = 0.3 * seg(1.35, 1.5) * (1 - seg(2.0, 2.5));
        }
      } else {                                     // the victim
        if (this.finKind === 0) {                  // looks up, gets crushed, falls flat
          p.rotX = -0.35 * seg(0, 0.6);
          if (t > 1.2) { const k = seg(1.2, 1.3); p.y -= 1.1 * k; p.legL = p.legR = -1.4 * k; p.rotX = L(-0.35, 0.3, k); tipX = 1.45 * seg(1.5, 2.1); }
        } else if (this.finKind === 1) {           // launched sideways, spinning
          p.rotX = -0.2 * seg(0, 0.5);
          const fly = seg(1.2, 2.0); off = [7 * fly, 3.2 * bump(fly), -1.5 * fly]; spinZ = fly * Math.PI * 3.5 + (t > 2.0 ? 0 : 0);
          if (t > 2.0) { spinZ = Math.PI * 3.5; tipX = 0; }
        } else {                                   // launched up by the uppercut, slammed down
          const rise = seg(0.9, 1.4), slam = seg(1.45, 1.6);
          off = [0, 5.5 * rise * (1 - slam), -1.0 * rise]; tipX = -1.2 * rise + 2.6 * slam;
          p.armLx = 0.6 * rise; p.armRx = 0.6 * rise;
        }
        p.armLx = Math.max(p.armLx, 0.2); p.armRx = Math.max(p.armRx, 0.2);
      }
      if (t > 2.65 && this.finRole === 'a') this.finT = -1;
    }
    if (this.hurtT >= 0) { this.hurtT += dt; p.rotX -= 0.3 * bump(this.hurtT / 0.3); if (this.hurtT > 0.3) this.hurtT = -1; }
    const finVictim = this.finT >= 0 && this.finRole === 'v';
    if (this.deadT >= 0 && !finVictim) { this.deadT += dt; this.root.rotation.x = -Math.PI / 2 * ease(this.deadT / 0.5); p.legL = p.legR = 0; p.armLx = -0.3; p.armRx = 0; }

    this.body.position.set(off ? off[0] : 0, p.y + (off ? off[1] : 0), off ? off[2] : 0);
    this.body.rotation.set(p.rotX + tipX, p.rotY, spinZ);
    this.armL.rotation.set(p.armLx, 0, p.armLz); this.armR.rotation.set(p.armRx, 0, p.armRz);
    this.legL.rotation.x = p.legL; this.legR.rotation.x = p.legR;

    if (this.exprT > 0) { this.exprT -= dt; if (this.exprT <= 0) this.faceMat.map = FACES.cool; }
    this.flash = Math.max(0, this.flash - dt * 5);
    const pulse = 0.75 + 0.25 * Math.sin(time * 8);
    for (const m of this.flashMats) m.emissive.setRGB(this.tint.r * pulse + this.flash * 0.9, this.tint.g * pulse + this.flash * 0.15, this.tint.b * pulse + this.flash * 0.1);
    // Giant grows, Leap Slam lifts him into the air
    this.scaleNow = THREE.MathUtils.lerp(this.scaleNow, this.status & 256 ? 1.5 : 1, Math.min(1, dt * 6));
    this.root.scale.setScalar(this.scaleNow);
    this.lift = THREE.MathUtils.lerp(this.lift, this.status & 512 ? 3 : 0, Math.min(1, dt * 10));
    this.body.position.y += this.lift;
    this.bubble.material.opacity = 0.12 + 0.06 * Math.sin(time * 5);

    // cape: flows back more when running
    const pos = this.capeGeo.attributes.position, rest = this.capeRest, wind = 0.35 + amp * 0.9;
    for (let i = 0; i < pos.count; i++) {
      const x = rest[i * 3], y = rest[i * 3 + 1], v = -y / 3.4, u = x / 2;
      const flutter = Math.sin(time * (4 + amp * 3) + v * 5 + u * 2.5 + this.phase * 0.2) * 0.18 * v;
      pos.setXYZ(i, x * (1 + 0.12 * v) + Math.sin(time * 2.1 + v * 3) * 0.1 * v, y + v * v * 0.6 * wind, -v * v * (0.5 + 1.3 * wind) + flutter);
    }
    pos.needsUpdate = true; this.capeGeo.computeVertexNormals();
  }
}
