// Visual effects for the 20 abilities: rings, bursts, lightning, spikes, meteors, chains, projectiles.
import * as THREE from 'three';
import { heightAt } from '/shared/terrain.js';

const C = { cyan: 0x6fd8ff, orange: 0xff7a1a, red: 0xff3030, green: 0x5dff7a, purple: 0xb04dff, gold: 0xffcf4a, white: 0xffffff, ice: 0xa8ecff, dust: 0xc9b89a };

function glowTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class Effects {
  constructor(scene) {
    this.scene = scene; this.list = []; this.tex = glowTex();
    this.ringGeo = new THREE.RingGeometry(0.85, 1, 64); this.ringGeo.rotateX(-Math.PI / 2);
    this.spikeGeo = new THREE.ConeGeometry(0.35, 2.2, 6);
    this.ballGeo = new THREE.SphereGeometry(0.55, 16, 12);
    // fixed pool of flash lights (adding/removing lights at runtime is slow in three.js)
    this.lights = Array.from({ length: 3 }, () => { const l = new THREE.PointLight(0xffffff, 0, 22, 2); scene.add(l); return { l, t: 0, d: 1, i: 0 }; });
    this.nextLight = 0; this.proj = [];
  }

  add(obj, life, tick) { this.scene.add(obj); this.list.push({ obj, life, t: 0, tick }); }
  y(x, z) { return heightAt(x, z); }

  ring(x, z, color, maxR, dur = 0.5, y0 = 0.15) {
    const m = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.position.set(x, this.y(x, z) + y0, z);
    this.add(m, dur, (k) => { const s = 0.3 + maxR * k; m.scale.set(s, 1, s); m.material.opacity = 1 - k; });
  }
  burst(x, z, color, n = 40, speed = 6, dur = 0.7, up = 2) {
    const pos = new Float32Array(n * 3), vel = [], y = this.y(x, z) + 1.5;
    for (let i = 0; i < n; i++) { pos.set([x, y, z], i * 3); const a = Math.random() * Math.PI * 2, e = Math.random(); vel.push([Math.cos(a) * speed * e, up + Math.random() * up * 2, Math.sin(a) * speed * e]); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color, size: 0.35, map: this.tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    let last = 0;
    this.add(pts, dur, (k) => {
      const dt = (k - last) * dur; last = k;
      for (let i = 0; i < n; i++) { pos[i * 3] += vel[i][0] * dt; pos[i * 3 + 1] += vel[i][1] * dt; pos[i * 3 + 2] += vel[i][2] * dt; vel[i][1] -= 6 * dt; }
      geo.attributes.position.needsUpdate = true; pts.material.opacity = 1 - k;
    });
  }
  flash(x, z, color, intensity = 120, dur = 0.35) {
    const s = this.lights[this.nextLight++ % this.lights.length];
    s.l.color.setHex(color); s.l.position.set(x, this.y(x, z) + 3, z); s.t = 0; s.d = dur; s.i = intensity;
  }
  line(points, color, dur = 0.25, width = 1) {
    const geo = new THREE.BufferGeometry().setFromPoints(points);
    const l = new THREE.Line(geo, new THREE.LineBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, linewidth: width }));
    this.add(l, dur, (k) => { l.material.opacity = 1 - k; });
  }

  spawn([id, x, z, yaw, tx, tz]) {
    const fx_ = Math.sin(yaw), fz_ = Math.cos(yaw);
    switch (id) {
      case 0: this.ring(x, z, C.white, 2, 0.3); this.burst(x, z, C.white, 20, 3, 0.4, 0.5); break;                 // Dash
      case 1: this.ring(x, z, C.cyan, 4.8, 0.4, 1.5); this.ring(x, z, C.white, 4.8, 0.5); this.burst(x, z, C.cyan, 40, 8, 0.5, 1); break;
      case 2: this.ring(x, z, C.orange, 7.5, 0.55); this.ring(x, z, C.white, 6, 0.4, 1); this.flash(x, z, C.orange); break;
      case 3: this.ring(x, z, C.green, 3, 0.6); this.burst(x, z, C.green, 50, 1.5, 1.0, 3); break;
      case 4: this.ring(x, z, C.cyan, 3.2, 0.5, 2); break;
      case 5: this.ring(x, z, C.gold, 3, 0.4); this.burst(x, z, C.gold, 25, 3, 0.5, 1); break;
      case 6: this.burst(x, z, C.dust, 30, 4, 0.6, 1); break;
      case 7: this.flash(x, z, C.orange, 60, 0.2); break;
      case 8: this.flash(x, z, C.ice, 60, 0.2); break;
      case 9: { const ex = tx ?? x + fx_ * 15, ez = tz ?? z + fz_ * 15, ey = this.y(ex, ez);            // Lightning
        for (let b = 0; b < 2; b++) {
          const pts = []; for (let i = 0; i <= 12; i++) { const k = i / 12; pts.push(new THREE.Vector3(ex + (Math.random() - 0.5) * 2.2 * (1 - k), ey + 30 * (1 - k) + 1, ez + (Math.random() - 0.5) * 2.2 * (1 - k))); }
          this.line(pts, b ? 0xffffff : 0x9fd8ff, 0.3);
        }
        this.flash(ex, ez, 0x9fd8ff, 250, 0.3); this.ring(ex, ez, 0x9fd8ff, 3, 0.4); break; }
      case 10: this.burst(x, z, C.purple, 40, 2, 0.7, 1.5); break;
      case 11: this.ring(x, z, C.red, 3.5, 0.5); this.burst(x, z, C.red, 30, 3, 0.5, 2); break;
      case 12: this.ring(x, z, C.purple, 3.5, 0.5); break;
      case 13: for (let i = 1; i <= 8; i++) {                                                                   // Ground Spikes
        const sx = x + fx_ * i * 1.35, sz = z + fz_ * i * 1.35, sy = this.y(sx, sz);
        const m = new THREE.Mesh(this.spikeGeo, new THREE.MeshStandardMaterial({ color: 0x8f97a3, metalness: 0.6, roughness: 0.4, emissive: 0x331100 }));
        m.position.set(sx, sy - 2, sz); m.rotation.set((Math.random() - 0.5) * 0.4, 0, (Math.random() - 0.5) * 0.4); m.castShadow = true;
        const delay = i * 0.04;
        this.add(m, 0.9 + delay, (k) => { const t = k * (0.9 + delay) - delay; m.position.y = sy - 2 + Math.max(0, Math.min(1, t / 0.12)) * 2.6 - Math.max(0, (t - 0.6) / 0.3) * 2.6; });
      } break;
      case 14: this.burst(x, z, C.purple, 30, 2, 0.5, 1); this.burst(x + fx_ * 14, z + fz_ * 14, C.white, 30, 2, 0.5, 1); this.flash(x + fx_ * 14, z + fz_ * 14, C.purple, 80, 0.25); break;
      case 15: this.ring(x, z, C.ice, 6.5, 0.6); this.ring(x, z, C.white, 6.5, 0.45, 1); this.burst(x, z, C.ice, 60, 7, 0.8, 1.5); this.flash(x, z, C.ice, 100); break;
      case 16: { const gy = this.y(x, z);                                                                        // Meteor incoming
        const warn = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color: C.red, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
        warn.position.set(x, gy + 0.2, z); warn.scale.set(5.5, 1, 5.5);
        this.add(warn, 1.0, (k) => { warn.material.opacity = 0.4 + 0.6 * Math.abs(Math.sin(k * 20)); });
        const rock = new THREE.Mesh(this.ballGeo, new THREE.MeshStandardMaterial({ color: 0x331100, emissive: 0xff5a10, emissiveIntensity: 3 }));
        rock.scale.setScalar(2.2);
        this.add(rock, 1.0, (k) => { rock.position.set(x - 25 * (1 - k), gy + 60 * (1 - k), z - 10 * (1 - k)); });
        break; }
      case 17: this.ring(x, z, C.green, 3.5, 0.5); break;
      case 18: if (tx !== undefined) {                                                                           // Chain Hook
        const pts = []; for (let i = 0; i <= 10; i++) { const k = i / 10; const px = x + (tx - x) * k, pz = z + (tz - z) * k; pts.push(new THREE.Vector3(px, this.y(px, pz) + 3, pz)); }
        this.line(pts, 0xd0d0d0, 0.35);
      } break;
      case 19: this.ring(x, z, C.gold, 5, 0.6); this.burst(x, z, C.gold, 40, 3, 0.8, 2); break;
      case 150: this.burst(x, z, C.gold, 50, 7, 0.6, 2); this.ring(x, z, C.gold, 3.5, 0.4, 2.5); this.flash(x, z, C.gold, 120, 0.25); break;   // guard break
      case 151: this.burst(x, z, 0xfff2c0, 22, 5, 0.35, 1.5); break;                                                                       // blocked: sparks
      case 152: this.burst(x, z, yaw ? 0xffb060 : 0xffe0b0, yaw ? 40 : 18, yaw ? 7 : 4, 0.4, 1.5); if (yaw) this.flash(x, z, C.orange, 80, 0.2); break; // hit sparks
      case 201: this.ring(x, z, C.gold, 8, 0.8); this.ring(x, z, C.white, 5, 0.5, 1.5); this.burst(x, z, C.gold, 90, 6, 1.2, 4); this.flash(x, z, C.gold, 300, 0.6); break; // finisher
      case 100: this.ring(x, z, C.orange, 9, 0.7); this.ring(x, z, C.gold, 6, 0.5, 1); this.burst(x, z, C.orange, 80, 10, 1.0, 4); this.flash(x, z, C.orange, 400, 0.5); break;
      case 101: this.ring(x, z, C.dust, 5.5, 0.5); this.burst(x, z, C.dust, 40, 6, 0.6, 1.5); break;
      case 102: this.burst(x, z, C.orange, 40, 6, 0.6, 2); this.flash(x, z, C.orange, 150, 0.3); break;
      case 103: this.burst(x, z, C.ice, 40, 5, 0.6, 2); break;
    }
  }

  // fireballs / ice bolts from the server (drawn as glowing balls)
  projectiles(list) {
    while (this.proj.length < list.length) {
      const g = new THREE.Group();
      const core = new THREE.Mesh(this.ballGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }));
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      glow.scale.set(3, 3, 1); g.add(core, glow); this.scene.add(g); this.proj.push({ g, core, glow, x: 0, z: 0, tx: 0, tz: 0 });
    }
    this.proj.forEach((p, i) => {
      const it = list[i]; p.g.visible = !!it; if (!it) return;
      const [x, z, type] = it; const col = type === 7 ? C.orange : C.ice;
      p.core.material.color.setHex(type === 7 ? 0xffd27a : 0xe8fbff); p.glow.material.color.setHex(col);
      if (!p.live) { p.x = x; p.z = z; } p.tx = x; p.tz = z; p.live = true;
    });
    for (let i = list.length; i < this.proj.length; i++) this.proj[i].live = false;
  }

  update(dt) {
    for (const p of this.proj) {
      if (!p.live) continue;
      p.x += (p.tx - p.x) * Math.min(1, dt * 15); p.z += (p.tz - p.z) * Math.min(1, dt * 15);
      p.g.position.set(p.x, heightAt(p.x, p.z) + 2.6, p.z);
    }
    for (const s of this.lights) { s.t += dt; s.l.intensity = s.t < s.d ? s.i * (1 - s.t / s.d) : 0; }
    this.list = this.list.filter((e) => {
      e.t += dt; const k = Math.min(1, e.t / e.life); e.tick(k);
      if (k >= 1) { this.scene.remove(e.obj); e.obj.geometry !== this.ringGeo && e.obj.geometry !== this.spikeGeo && e.obj.geometry !== this.ballGeo && e.obj.geometry.dispose(); e.obj.material.dispose(); return false; }
      return true;
    });
  }
}
