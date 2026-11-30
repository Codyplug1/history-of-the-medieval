// Knight: Aura Arena - authoritative game server.
// Lobbies: the main "Public Lobby" (+ automatic overflow lobbies when full) and private lobbies joined by code.
// Every lobby: max 20 knights, bots fill empty slots, 20 abilities (4 random per life).
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer } from 'ws';
import { ARENA_R, MAX_PLAYERS, decorations } from './shared/terrain.js';
import { ABILITIES, ST } from './shared/abilities.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;
const TICK = 1 / 20;

// ---------- static files ----------
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  if (url === '/health') { res.writeHead(200); res.end('ok'); return; }
  const base = url.startsWith('/shared/') ? ROOT : path.join(ROOT, 'public');
  const file = path.normalize(path.join(base, url === '/' ? 'index.html' : url));
  if (!file.startsWith(base)) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': (MIME[path.extname(file)] || 'application/octet-stream') + '; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

// ---------- shared map data ----------
const { trees, rocks } = decorations();
const OBSTACLES = [
  ...trees.filter(([x, z]) => Math.hypot(x, z) < ARENA_R).map(([x, z, s]) => [x, z, 0.55 * s]),
  ...rocks.map(([x, z, s]) => [x, z, 0.8 * s]),
];
const BOT_NAMES = ['Sir Bolt', 'Ironclad', 'Nightfang', 'Steelheart', 'Ravenblade', 'Grimtusk', 'Ashborne', 'Frostbite',
  'Duskwalker', 'Stormcaller', 'Moonshade', 'Brightsword', 'Thornwall', 'Blackmoor', 'Silverhelm', 'Cinderfall',
  'Wolfsbane', 'Hollowpeak', 'Embercrest', 'Valecrown', 'Shadowmere', 'Goldcrest'];
const rnd4 = () => { const pool = [...ABILITIES.keys()]; const out = []; while (out.length < 4) out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]); return out; };
const has = (p, s) => (p.st[s] || 0) > 0;
const fwd = (p) => [Math.sin(p.yaw), Math.cos(p.yaw)];
let nextId = 1;
const OFFENSE_NEAR = new Set([1, 2, 15]), BUFFS = new Set([4, 5, 11, 12, 17, 19]), GAP = new Set([0, 6, 14, 18]), RANGED = new Set([7, 8, 9, 13, 16]);

// ---------- one lobby = one match ----------
class Room {
  constructor(code, isPublic, label) {
    Object.assign(this, { code, isPublic, label, players: new Map(), clients: new Set(), events: [], fx: [], projectiles: [], delayed: [], emptySince: Date.now() });
    this.balanceBots();
  }
  humans() { return [...this.players.values()].filter((p) => !p.bot); }
  bots() { return [...this.players.values()].filter((p) => p.bot); }

  freeSpot() {
    for (let i = 0; i < 40; i++) {
      const a = Math.random() * Math.PI * 2, r = 20 + Math.random() * (ARENA_R - 30), x = Math.cos(a) * r, z = Math.sin(a) * r;
      let ok = true;
      for (const p of this.players.values()) if (p.alive && Math.hypot(p.x - x, p.z - z) < 12) { ok = false; break; }
      if (ok) return [x, z];
    }
    return [0, 0];
  }
  makePlayer(name, bot) {
    const [x, z] = this.freeSpot();
    const p = { id: nextId++, name, bot, x, z, yaw: Math.random() * Math.PI * 2, hp: 100, alive: true, respawn: 0,
      kills: 0, deaths: 0, cooldown: 0, swings: 0, lastHit: 0, input: { mx: 0, mz: 0, yaw: 0, attack: false, cast: -1 },
      skill: bot ? 0.45 + Math.random() * 0.5 : 1, wander: null, color: Math.floor(Math.random() * 10),
      ab: rnd4(), cds: [0, 0, 0, 0], st: {}, vel: null, blocking: false, combo: 0, swingType: 0, fin: null, blockT: 0 };
    this.players.set(p.id, p); return p;
  }
  balanceBots() {
    while (this.players.size < MAX_PLAYERS) {
      const used = new Set(this.bots().map((b) => b.name));
      this.makePlayer(BOT_NAMES.find((n) => !used.has(n)) || `Bot ${nextId}`, true);
    }
    while (this.players.size > MAX_PLAYERS && this.bots().length) this.players.delete(this.bots()[0].id);
  }

  // ----- damage -----
  facing(o, x, z, maxAng = 1.2) {          // is o looking toward point (x, z)?
    const [fx_, fz_] = fwd(o), dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz) || 1;
    return Math.acos(Math.max(-1, Math.min(1, (dx * fx_ + dz * fz_) / d))) < maxAng;
  }
  damage(src, o, amount, kb = 1.6, fromX = src.x, fromZ = src.z, melee = false) {
    if (!o.alive || o === src) return;
    if (o.fin && o.fin.other !== src) return;                     // nobody interrupts a finisher
    if (has(src, 'rage')) amount *= 1.5;
    if (has(src, 'giant')) amount *= 1.3;
    if (has(o, 'shield')) amount *= 0.5;
    if (!melee && o.blocking && this.facing(o, fromX, fromZ)) amount *= 0.5;
    o.hp -= amount; o.lastHit = 0;
    if (has(src, 'vampire')) src.hp = Math.min(100, src.hp + amount * 0.5);
    const dx = o.x - fromX, dz = o.z - fromZ, d = Math.hypot(dx, dz) || 1;
    o.x += (dx / d) * kb; o.z += (dz / d) * kb;
    if (has(o, 'thorns') && src.alive) { src.hp -= amount * 0.5; src.lastHit = 0; if (src.hp <= 0) this.kill(o, src); }
    if (o.hp <= 0) this.kill(src, o);
  }
  kill(killer, o) {
    if (!o.alive) return;
    if (o.fin && o.fin.other.fin) { o.fin.other.fin = null; o.fin.other.st.fin = 0; }   // free the other knight
    o.hp = 0; o.alive = false; o.respawn = 3; o.deaths++; o.st = {}; o.vel = null; o.fin = null; o.blocking = false;
    if (killer !== o) killer.kills++;
    this.events.push({ k: killer.name, v: o.name });
  }
  aoe(src, cx, cz, r, dmg, kb) {
    for (const o of this.players.values()) if (o !== src && o.alive && Math.hypot(o.x - cx, o.z - cz) < r) this.damage(src, o, dmg, kb, cx, cz);
  }
  nearestInFront(p, maxD, maxAng) {
    const [fx_, fz_] = fwd(p); let best = null, bd = maxD;
    for (const o of this.players.values()) {
      if (o === p || !o.alive || has(o, 'invis')) continue;
      const dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz);
      if (d > bd || d < 0.01) continue;
      if (Math.acos(Math.max(-1, Math.min(1, (dx * fx_ + dz * fz_) / d))) > maxAng) continue;
      bd = d; best = o;
    }
    return best;
  }
  // light swings alternate direction (0 right-to-left, 1 left-to-right, 2 overhead); heavy = 3
  swing(p, heavy = false) {
    if (p.cooldown > 0 || !p.alive || p.fin || has(p, 'frozen') || has(p, 'stagger')) return;
    p.cooldown = heavy ? 1.0 : 0.48; p.swings++; p.st.invis = 0; p.blocking = false;
    p.swingType = heavy ? 3 : (p.combo = (p.combo + 1) % 3);
    const range = (heavy ? 4.4 : 3.9) * (has(p, 'giant') ? 1.35 : 1), [fx_, fz_] = fwd(p);
    for (const o of this.players.values()) {
      if (o === p || !o.alive) continue;
      const dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz);
      if (d > range || d < 0.01) continue;
      if (Math.acos(Math.max(-1, Math.min(1, (dx * fx_ + dz * fz_) / d))) > (heavy ? 1.15 : 1.0)) continue;
      if (o.blocking && this.facing(o, p.x, p.z)) {
        if (heavy) {                                   // heavy swing breaks the guard
          o.blocking = false; o.st.stagger = 0.9;
          this.fx.push([150, +o.x.toFixed(1), +o.z.toFixed(1), 0, p.id]);
          this.damage(p, o, 20, 2.8, p.x, p.z, true);
        } else {                                       // blocked: sparks, attacker recoils
          this.fx.push([151, +o.x.toFixed(1), +o.z.toFixed(1), 0, p.id]);
          p.cooldown += 0.25;
          this.damage(p, o, 3, 0.6, p.x, p.z, true);
        }
      } else {
        this.fx.push([152, +o.x.toFixed(1), +o.z.toFixed(1), heavy ? 1 : 0, p.id]);
        this.damage(p, o, heavy ? 40 : 20, heavy ? 3.5 : 1.3, p.x, p.z, true);
      }
    }
  }

  // finishing move on a low-health enemy right in front of you
  finisher(p) {
    if (!p.alive || p.fin || has(p, 'frozen') || has(p, 'stagger')) return false;
    const t = this.nearestInFront(p, 4.2, 0.9);
    if (!t || t.hp > 30 || t.fin) return false;
    const [fx_, fz_] = fwd(p), kind = Math.floor(Math.random() * 3);
    p.fin = { role: 'a', other: t, t: 1.9 }; t.fin = { role: 'v', other: p, t: 1.9 };
    p.st.fin = 1.9; t.st.fin = 1.9; p.vel = t.vel = null; p.blocking = t.blocking = false; p.st.invis = 0;
    t.x = p.x + fx_ * 2.4; t.z = p.z + fz_ * 2.4; t.yaw = p.yaw + Math.PI;
    this.fx.push([200, +p.x.toFixed(2), +p.z.toFixed(2), +p.yaw.toFixed(3), p.id, t.id, kind]);
    return true;
  }

  // ----- the 20 abilities -----
  cast(p, slot) {
    if (!p.alive || p.fin || has(p, 'frozen') || has(p, 'stagger') || slot < 0 || slot > 3 || p.cds[slot] > 0) return;
    const id = p.ab[slot]; p.cds[slot] = ABILITIES[id].cd;
    const [fx_, fz_] = fwd(p);
    if (id !== 10) p.st.invis = 0;
    const e = [id, +p.x.toFixed(1), +p.z.toFixed(1), +p.yaw.toFixed(2)];
    switch (id) {
      case 0: p.vel = { x: fx_ * 40, z: fz_ * 40, t: 0.22 }; break;
      case 1: this.aoe(p, p.x, p.z, 4.8, 30, 2.5); break;
      case 2: this.aoe(p, p.x, p.z, 7.5, 15, 7); break;
      case 3: p.hp = Math.min(100, p.hp + 40); break;
      case 4: p.st.shield = 4; break;
      case 5: p.st.sprint = 4; break;
      case 6: p.vel = { x: fx_ * 20, z: fz_ * 20, t: 0.5, land: true }; p.st.air = 0.5; break;
      case 7: this.projectiles.push({ o: p, x: p.x + fx_ * 1.5, z: p.z + fz_ * 1.5, vx: fx_ * 32, vz: fz_ * 32, t: 1.4, type: 7, dmg: 30 }); break;
      case 8: this.projectiles.push({ o: p, x: p.x + fx_ * 1.5, z: p.z + fz_ * 1.5, vx: fx_ * 36, vz: fz_ * 36, t: 1.2, type: 8, dmg: 15 }); break;
      case 9: { const t = this.nearestInFront(p, 26, 1.2); if (t) { this.damage(p, t, 35, 1); e.push(+t.x.toFixed(1), +t.z.toFixed(1)); } break; }
      case 10: p.st.invis = 4; break;
      case 11: p.st.rage = 5; break;
      case 12: p.st.vampire = 6; break;
      case 13: for (const o of this.players.values()) {
        if (o === p || !o.alive) continue;
        const dx = o.x - p.x, dz = o.z - p.z, along = dx * fx_ + dz * fz_, side = Math.abs(dx * fz_ - dz * fx_);
        if (along > 0 && along < 11 && side < 1.8) this.damage(p, o, 30, 1.5);
      } break;
      case 14: p.x += fx_ * 14; p.z += fz_ * 14; break;
      case 15: for (const o of this.players.values()) if (o !== p && o.alive && Math.hypot(o.x - p.x, o.z - p.z) < 6.5) { o.st.frozen = 1.6; this.damage(p, o, 10, 0); } break;
      case 16: { const mx = p.x + fx_ * 12, mz = p.z + fz_ * 12; e[1] = +mx.toFixed(1); e[2] = +mz.toFixed(1);
        this.delayed.push({ t: 1.0, run: () => { this.aoe(p, mx, mz, 5.5, 45, 4); this.fx.push([100, +mx.toFixed(1), +mz.toFixed(1), 0]); } }); break; }
      case 17: p.st.thorns = 5; break;
      case 18: { const t = this.nearestInFront(p, 20, 0.6); if (t) {
        e.push(+t.x.toFixed(1), +t.z.toFixed(1)); t.x = p.x + fx_ * 2.5; t.z = p.z + fz_ * 2.5; this.damage(p, t, 10, 0); } break; }
      case 19: p.st.giant = 6; break;
    }
    this.fx.push(e);
  }

  botThink(b, dt) {
    let target = null, best = 70;
    for (const o of this.players.values()) {
      if (o === b || !o.alive || has(o, 'invis')) continue;
      const d = Math.hypot(o.x - b.x, o.z - b.z);
      if (d < best) { best = d; target = o; }
    }
    const inp = b.input; inp.cast = -1;
    if (target) {
      const dx = target.x - b.x, dz = target.z - b.z, want = Math.atan2(dx, dz);
      const diff = ((want - b.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      inp.yaw = b.yaw + diff * Math.min(1, dt * 6 * b.skill);
      if (best > 2.7) { inp.mx = dx / best; inp.mz = dz / best; }
      else { const side = Math.sin(performance.now() / 600 + b.id) * 0.6; inp.mx = Math.cos(want) * side; inp.mz = -Math.sin(want) * side; }
      inp.attack = best < 3.8 && Math.abs(diff) < 0.6 && Math.random() < b.skill * 0.25;
      inp.heavy = false;
      if (inp.attack && Math.random() < 0.2) { inp.attack = false; inp.heavy = true; }
      // block when the enemy just swung, finish low-health enemies
      b.blockT -= dt;
      if (best < 5 && target.cooldown > 0.2 && b.blockT <= 0 && Math.random() < 0.3 * b.skill) b.blockT = 0.55;
      inp.block = b.blockT > 0;
      inp.fin = target.hp <= 30 && best < 4 && Math.abs(diff) < 0.5 && Math.random() < 0.35 * b.skill;
      if (Math.random() < 0.06 * b.skill) {
        const facing = Math.abs(diff) < 0.35;
        for (let s = 0; s < 4; s++) {
          if (b.cds[s] > 0) continue;
          const id = b.ab[s];
          if ((id === 3 && b.hp < 55) || (OFFENSE_NEAR.has(id) && best < 5) || (BUFFS.has(id) && best < 12) ||
              (GAP.has(id) && facing && best > 6 && best < 18) || (RANGED.has(id) && facing && best < 20) || (id === 10 && b.hp < 40)) { inp.cast = s; break; }
        }
      }
    } else {
      if (!b.wander || Math.hypot(b.wander[0] - b.x, b.wander[1] - b.z) < 3) b.wander = this.freeSpot();
      const dx = b.wander[0] - b.x, dz = b.wander[1] - b.z, d = Math.hypot(dx, dz) || 1;
      inp.mx = (dx / d) * 0.6; inp.mz = (dz / d) * 0.6; inp.yaw = Math.atan2(dx, dz);
      inp.attack = inp.heavy = inp.block = inp.fin = false;
      if (b.hp < 60) { const s = b.ab.indexOf(3); if (s >= 0 && b.cds[s] <= 0) inp.cast = s; }
    }
  }

  tick(dt) {
    for (const p of this.players.values()) {
      if (!p.alive) {
        p.respawn -= dt;
        if (p.respawn <= 0) { const [x, z] = this.freeSpot(); Object.assign(p, { x, z, hp: 100, alive: true, ab: rnd4(), cds: [0, 0, 0, 0], st: {}, fin: null, blocking: false }); }
        continue;
      }
      for (const k in p.st) if (p.st[k] > 0) p.st[k] -= dt;
      for (let s = 0; s < 4; s++) if (p.cds[s] > 0) p.cds[s] -= dt;
      p.cooldown -= dt; p.lastHit += dt;
      const inp = p.input;
      // finishing move in progress: both knights are locked in place
      if (p.fin) {
        p.fin.t -= dt;
        const o = p.fin.other;
        if (p.fin.role === 'a' && p.fin.t <= 0) {          // the attacker's timer decides the kill
          if (o.alive && o.fin) {
            this.kill(p, o); p.hp = Math.min(100, p.hp + 30);
            this.fx.push([201, +o.x.toFixed(1), +o.z.toFixed(1), 0, p.id]);
          }
          p.fin = null; p.st.fin = 0;
        } else if (p.fin && p.fin.role === 'v' && (p.fin.t <= -0.5 || !o.alive || o.fin?.other !== p)) {
          p.fin = null; p.st.fin = 0;                      // safety: release the victim if the attacker is gone
        } else if (p.fin && p.fin.role === 'v') p.st.fin = Math.max(p.st.fin, 0.1);
        if (!p.bot) { inp.attack = inp.heavy = inp.fin = false; inp.cast = -1; }
        continue;
      }
      if (p.bot) this.botThink(p, dt);
      p.blocking = !!inp.block && !has(p, 'frozen') && !has(p, 'stagger') && p.cooldown < 0.3;
      if (p.blocking) p.st.block = 0.12;
      if (!has(p, 'frozen') && !has(p, 'stagger')) {
        let mx = +inp.mx || 0, mz = +inp.mz || 0; const len = Math.hypot(mx, mz);
        if (len > 1) { mx /= len; mz /= len; }
        const sp = (p.bot ? 9 * 0.82 : 9) * (has(p, 'sprint') ? 1.7 : 1) * (has(p, 'slow') ? 0.5 : 1) * (p.blocking ? 0.45 : 1);
        p.x += mx * sp * dt; p.z += mz * sp * dt;
        if (Number.isFinite(+inp.yaw)) p.yaw = +inp.yaw;
      }
      if (p.vel) {
        p.x += p.vel.x * dt; p.z += p.vel.z * dt; p.vel.t -= dt;
        if (p.vel.t <= 0) { if (p.vel.land) { this.aoe(p, p.x, p.z, 4.5, 35, 3); this.fx.push([101, +p.x.toFixed(1), +p.z.toFixed(1), 0]); } p.vel = null; }
      }
      const r = Math.hypot(p.x, p.z);
      if (r > ARENA_R) { p.x *= ARENA_R / r; p.z *= ARENA_R / r; }
      for (const [ox, oz, or] of OBSTACLES) {
        const dx = p.x - ox, dz = p.z - oz, d = Math.hypot(dx, dz), min = or + 0.8;
        if (d < min && d > 0.001) { p.x = ox + (dx / d) * min; p.z = oz + (dz / d) * min; }
      }
      if (inp.fin) this.finisher(p);
      if (!p.fin && inp.heavy) this.swing(p, true);
      else if (!p.fin && inp.attack) this.swing(p);
      if (inp.cast >= 0) this.cast(p, inp.cast);
      if (!p.bot) { inp.attack = inp.heavy = inp.fin = false; inp.cast = -1; }
      if (p.alive && p.lastHit > 4 && p.hp < 100) p.hp = Math.min(100, p.hp + 6 * dt);
    }
    for (const pr of this.projectiles) {
      pr.x += pr.vx * dt; pr.z += pr.vz * dt; pr.t -= dt;
      for (const o of this.players.values()) {
        if (o === pr.o || !o.alive || Math.hypot(o.x - pr.x, o.z - pr.z) > 1.6) continue;
        this.damage(pr.o, o, pr.dmg, 2, pr.x - pr.vx * 0.05, pr.z - pr.vz * 0.05);
        if (pr.type === 8) o.st.slow = 2.5;
        this.fx.push([pr.type === 7 ? 102 : 103, +pr.x.toFixed(1), +pr.z.toFixed(1), 0]); pr.t = 0; break;
      }
    }
    this.projectiles = this.projectiles.filter((p) => p.t > 0);
    for (const d of this.delayed) { d.t -= dt; if (d.t <= 0) d.run(); }
    this.delayed = this.delayed.filter((d) => d.t > 0);
    const list = [...this.players.values()].filter((p) => p.alive);
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
      if (d < 1.9 && d > 0.001) { const push = (1.9 - d) / 2; a.x -= (dx / d) * push; a.z -= (dz / d) * push; b.x += (dx / d) * push; b.z += (dz / d) * push; }
    }
    this.broadcast();
  }

  broadcast() {
    const bits = (q) => { let b = 0; for (const k in ST) if (has(q, k)) b |= ST[k]; return b; };
    const p = [...this.players.values()].map((q) => [q.id, +q.x.toFixed(2), +q.z.toFixed(2), +q.yaw.toFixed(3), Math.round(q.hp),
      q.alive ? 1 : 0, q.swings, q.kills, q.deaths, q.name, q.bot ? 1 : 0, q.color, Math.max(0, +q.respawn.toFixed(1)),
      bits(q), q.ab, q.cds.map((c) => Math.max(0, +c.toFixed(1))), q.swingType]);
    const pr = this.projectiles.map((x) => [+x.x.toFixed(2), +x.z.toFixed(2), x.type]);
    const msg = JSON.stringify({ t: 's', p, pr, fx: this.fx, ev: this.events, h: this.humans().length });
    this.events = []; this.fx = [];
    for (const ws of this.clients) if (ws.readyState === 1) ws.send(msg);
  }

  join(ws, name, color) {
    if (this.bots().length) this.players.delete(this.bots()[0].id);      // a human takes a bot's place
    const p = this.makePlayer(name, false); p.color = color;
    this.clients.add(ws); ws.room = this; ws.player = p;
    this.balanceBots();
    return p;
  }
  leave(ws) {
    this.players.delete(ws.player.id); this.clients.delete(ws); ws.room = null; ws.player = null;
    this.balanceBots();
    if (!this.clients.size) this.emptySince = Date.now();
  }
}

// ---------- lobbies ----------
const rooms = new Map();
const MAIN = 'PUBLIC';
rooms.set(MAIN, new Room(MAIN, true, 'Public Lobby'));
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';   // no 0/O or 1/I/L to avoid confusion
function newCode() {
  let c; do { c = Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join(''); } while (rooms.has(c));
  return c;
}
function findPublic() {
  for (const r of rooms.values()) if (r.isPublic && r.humans().length < MAX_PLAYERS) return r;
  let n = 2; while (rooms.has(`${MAIN}${n}`)) n++;
  const r = new Room(`${MAIN}${n}`, true, `Public Lobby ${n}`); rooms.set(r.code, r);
  console.log(`opened ${r.label} (others are full)`); return r;
}

setInterval(() => {
  for (const [code, r] of rooms) {
    if (!r.clients.size) {                       // nobody watching: pause; remove extra lobbies after 60 s empty
      if (code !== MAIN && Date.now() - r.emptySince > 60000) { rooms.delete(code); console.log(`closed lobby ${r.label} ${code}`); }
      continue;
    }
    r.tick(TICK);
  }
}, TICK * 1000);

// ---------- networking ----------
const wss = new WebSocketServer({ server });
const send = (ws, m) => ws.readyState === 1 && ws.send(JSON.stringify(m));
wss.on('connection', (ws) => {
  ws.on('message', (raw) => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.t === 'join' && !ws.room) {
      const name = String(m.name || 'Knight').replace(/[^\w \-]/g, '').trim().slice(0, 16) || 'Knight';
      const color = Math.max(0, Math.min(9, m.color | 0));
      let room;
      if (m.mode === 'create') { const code = newCode(); room = new Room(code, false, 'Private Lobby'); rooms.set(code, room); }
      else if (m.mode === 'code') {
        const code = String(m.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
        room = rooms.get(code);
        if (!room || room.isPublic) { send(ws, { t: 'error', msg: `No lobby found with code ${code || '(empty)'}.` }); return; }
        if (room.humans().length >= MAX_PLAYERS) { send(ws, { t: 'error', msg: 'That lobby is full (20 players).' }); return; }
      } else room = findPublic();
      const p = room.join(ws, name, color);
      send(ws, { t: 'welcome', id: p.id, code: room.isPublic ? null : room.code, label: room.label });
      console.log(`join ${name} -> ${room.label} ${room.isPublic ? '' : room.code} (humans: ${room.humans().length})`);
    } else if (m.t === 'leave' && ws.room) {
      ws.room.leave(ws); send(ws, { t: 'left' });
    } else if (m.t === 'in' && ws.player) {
      const i = ws.player.input;
      i.mx = Math.max(-1, Math.min(1, +m.mx || 0)); i.mz = Math.max(-1, Math.min(1, +m.mz || 0));
      if (Number.isFinite(+m.yaw)) i.yaw = +m.yaw;
      if (m.a) i.attack = true;
      if (m.hv) i.heavy = true;
      if (m.f) i.fin = true;
      i.block = !!m.b;
      if (Number.isInteger(m.c) && m.c >= 0 && m.c < 4) i.cast = m.c;
    }
  });
  ws.on('close', () => { if (ws.room) ws.room.leave(ws); });
});

server.listen(PORT, () => console.log(`Knight: Aura Arena running on http://localhost:${PORT}`));
