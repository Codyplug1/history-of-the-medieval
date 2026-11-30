// Knight: Aura Arena - browser client. First-person sword combat, finishers, lobbies, PC + Chromebook + phone.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { heightAt } from '/shared/terrain.js';
import { ABILITIES } from '/shared/abilities.js';
import { createWorld } from './world.js';
import { Knight, COLORS } from './knight.js';
import { Effects } from './effects.js';
import { ViewModel } from './viewmodel.js';

// ---------- device + quality ----------
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
if (isTouch) document.body.classList.add('touch');
const qualitySetting = localStorage.getItem('quality') || 'auto';
const weak = isTouch || (navigator.hardwareConcurrency || 8) <= 4 || /CrOS/.test(navigator.userAgent);
const LOW = qualitySetting === 'low' || (qualitySetting === 'auto' && weak);

// ---------- renderer ----------
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !LOW, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, LOW ? 1 : 1.75));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = LOW ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.1;
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
let FOV = +(localStorage.getItem('fov') || (isTouch ? 100 : 95));
let viewMode = localStorage.getItem('view') || 'fp';      // 'fp' first person, 'tp' third person
const camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 2000);
camera.rotation.order = 'YXZ'; scene.add(camera);
const envMap = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const world = createWorld(scene, LOW);
const effects = new Effects(scene);
// the sword + arms live in their own little scene with a fixed FOV, drawn on top (no stretching at wide FOV)
const vmScene = new THREE.Scene();
const vmCam = new THREE.PerspectiveCamera(60, 1, 0.01, 10); vmScene.add(vmCam);
vmScene.add(new THREE.HemisphereLight(0x4a5f9a, 0x101810, 1.1));
const vmKey = new THREE.DirectionalLight(0xb7c8ff, 1.6); vmKey.position.set(-1, 2, 1); vmScene.add(vmKey);
const vmFire = new THREE.PointLight(0xff9a50, 0, 4, 2); vmFire.position.set(0.6, 0.3, -0.6); vmScene.add(vmFire);
const vm = new ViewModel(vmCam, envMap); vm.setVisible(false);
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.5, 0.5, 0.85));
composer.addPass(new OutputPass());
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false); composer.setSize(LOW ? w * 0.6 : w, LOW ? h * 0.6 : h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  vmCam.aspect = w / h; vmCam.updateProjectionMatrix();
}
window.addEventListener('resize', resize); resize();

// ---------- sounds ----------
let actx = null;
function sfx(type, vol = 1) {
  if (!actx || vol < 0.03) return;
  const t = actx.currentTime, g = actx.createGain(); g.connect(actx.destination);
  const osc = (f0, f1, dur, wave = 'sine') => { const o = actx.createOscillator(); o.type = wave; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); o.connect(g); o.start(t); o.stop(t + dur + 0.05); };
  const noise = (dur, f0, f1, q = 1) => {
    const len = actx.sampleRate * dur, b = actx.createBuffer(1, len, actx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI);
    const n = actx.createBufferSource(), f = actx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur); n.buffer = b; n.connect(f); f.connect(g); n.start(t);
  };
  if (type === 'swing') { noise(0.22, 500, 2600); g.gain.value = 0.4 * vol; }
  else if (type === 'heavy') { noise(0.35, 250, 1800); g.gain.value = 0.55 * vol; }
  else if (type === 'hit') { noise(0.12, 900, 300, 0.7); osc(160, 60, 0.15); g.gain.setValueAtTime(0.55 * vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2); }
  else if (type === 'clang') { for (const fr of [820, 1230, 1710, 2380]) osc(fr, fr * 0.98, 0.5, 'triangle'); g.gain.setValueAtTime(0.16 * vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5); }
  else if (type === 'boom') { osc(120, 32, 0.6); g.gain.setValueAtTime(0.55 * vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.65); }
  else if (type === 'cast') { osc(500, 1400, 0.25); g.gain.setValueAtTime(0.12 * vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3); }
}

// ---------- UI ----------
const $ = (id) => document.getElementById(id);
const ui = { title: $('title'), hud: $('hud'), touch: $('touch'), play: $('play'), create: $('create'), join: $('join'), code: $('code'),
  status: $('status'), name: $('name'), colors: $('colors'), quality: $('quality'), feed: $('feed'), board: $('board-list'),
  online: $('online'), kd: $('kd'), hp: $('hp-fill'), dead: $('dead'), deadSub: $('dead-sub'), hint: $('hint'), abilities: $('abilities'),
  lobbyName: $('lobby-name'), copy: $('copy'), leave: $('leave'), attack: $('btn-attack'), block: $('btn-block'), finBtn: $('btn-fin'),
  stick: $('stick'), knob: $('knob'), bars: $('bars'), hurt: $('hurt'), finPrompt: $('finprompt'), charge: $('charge'), chargeFill: $('charge-fill'),
  fov: $('fov'), fovVal: $('fov-val'), view: $('view'), flash: $('flash'), finName: $('finname'), hitmark: $('hitmark'), viewBtn: $('btn-view'),
  crosshair: $('crosshair') };
ui.fov.value = FOV; ui.fovVal.textContent = `${FOV}°`;
ui.fov.oninput = () => { FOV = +ui.fov.value; ui.fovVal.textContent = `${FOV}°`; localStorage.setItem('fov', FOV); };
ui.view.value = viewMode;
function setView(v) { viewMode = v; localStorage.setItem('view', v); ui.view.value = v; if (playing && !cine) vm.setVisible(v === 'fp'); }
ui.view.onchange = () => setView(ui.view.value);
ui.viewBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); setView(viewMode === 'fp' ? 'tp' : 'fp'); });
let myColor = +(localStorage.getItem('knightColor') ?? Math.floor(Math.random() * COLORS.length));
COLORS.forEach((c, i) => {
  const b = document.createElement('button'); b.style.background = c; if (i === myColor) b.classList.add('sel');
  b.onclick = () => { myColor = i; localStorage.setItem('knightColor', i); [...ui.colors.children].forEach((x) => x.classList.remove('sel')); b.classList.add('sel'); };
  ui.colors.appendChild(b);
});
ui.name.value = localStorage.getItem('knightName') || '';
ui.quality.value = qualitySetting;
ui.quality.onchange = () => { localStorage.setItem('quality', ui.quality.value); location.reload(); };
const urlCode = new URLSearchParams(location.search).get('code');
if (urlCode) { ui.code.value = urlCode.toUpperCase().slice(0, 5); ui.status.textContent = `Invite code ${ui.code.value} filled in. Press JOIN WITH CODE.`; }
ui.code.addEventListener('input', () => { ui.code.value = ui.code.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });

// ability bar (tappable on phones)
let castQueued = -1;
const slots = [0, 1, 2, 3].map((i) => {
  const d = document.createElement('div'); d.className = 'ab';
  d.innerHTML = `<div class="key">${i + 1}</div><div class="ic"></div><div class="nm"></div><div class="cd"></div><div class="cdt"></div>`;
  d.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); castQueued = i; });
  ui.abilities.appendChild(d);
  return { el: d, ic: d.querySelector('.ic'), nm: d.querySelector('.nm'), cd: d.querySelector('.cd'), cdt: d.querySelector('.cdt'), id: -1 };
});
function updateAbilityBar(ab, cds) {
  slots.forEach((s, i) => {
    const id = ab[i];
    if (s.id !== id) { s.id = id; s.ic.textContent = ABILITIES[id].icon; s.nm.textContent = ABILITIES[id].name; s.el.title = ABILITIES[id].desc; }
    const c = cds[i];
    s.cd.style.height = `${c > 0 ? (c / ABILITIES[id].cd) * 100 : 0}%`; s.cdt.textContent = c > 0 ? Math.ceil(c) : '';
    s.el.classList.toggle('ready', c <= 0);
  });
}

// ---------- networking + lobbies ----------
let ws = null, myId = null, playing = false, lobbyCode = null, myPos = null;
const knights = new Map();
const setButtons = (on) => { ui.play.disabled = ui.create.disabled = ui.join.disabled = !on; ui.play.textContent = on ? 'PLAY' : 'CONNECTING…'; };
function clearWorld() { for (const e of knights.values()) e.k.dispose(scene); knights.clear(); effects.projectiles([]); myPos = null; endCine(); }
function toTitle(msg = '') {
  playing = false; clearWorld(); vm.setVisible(false);
  ui.hud.classList.add('hidden'); ui.touch.classList.add('hidden'); ui.title.classList.remove('hidden');
  ui.status.textContent = msg; document.exitPointerLock?.();
}
function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`);
  ws.onopen = () => { setButtons(true); if (!playing && !ui.status.textContent.startsWith('Invite')) ui.status.textContent = ''; };
  ws.onclose = () => { setButtons(false); if (playing) toTitle('Lost connection to the server. Reconnecting…'); else ui.status.textContent = 'Connecting to the server… (a sleeping server can take up to a minute to wake up)'; setTimeout(connect, 2000); };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.t === 'welcome') {
      myId = m.id; playing = true; lobbyCode = m.code; vm.setVisible(viewMode === 'fp');
      ui.title.classList.add('hidden'); ui.hud.classList.remove('hidden'); if (isTouch) ui.touch.classList.remove('hidden');
      ui.lobbyName.innerHTML = m.code ? `Private lobby &middot; code <b>${m.code}</b>` : esc(m.label);
      ui.copy.classList.toggle('hidden', !m.code);
      if (!isTouch) canvas.requestPointerLock?.();
    } else if (m.t === 'error') ui.status.textContent = m.msg;
    else if (m.t === 'left') toTitle('');
    else if (m.t === 's' && playing) onSnapshot(m);
  };
}
connect();

function join(mode) {
  if (!ws || ws.readyState !== 1) return;
  actx ||= new (window.AudioContext || window.webkitAudioContext)();
  const name = ui.name.value.trim() || 'Knight'; localStorage.setItem('knightName', name);
  const code = ui.code.value.trim();
  if (mode === 'code' && code.length < 5) { ui.status.textContent = 'Type the 5-letter lobby code first.'; return; }
  ui.status.textContent = 'Joining…';
  ws.send(JSON.stringify({ t: 'join', name, color: myColor, mode, code }));
  if (isTouch && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
}
ui.play.onclick = () => join('public');
ui.create.onclick = () => join('create');
ui.join.onclick = () => join('code');
ui.code.addEventListener('keydown', (e) => { if (e.key === 'Enter') join('code'); });
ui.leave.onclick = () => ws?.readyState === 1 && ws.send(JSON.stringify({ t: 'leave' }));
ui.copy.onclick = async () => {
  const link = `${location.origin}/?code=${lobbyCode}`;
  try { await navigator.clipboard.writeText(link); ui.copy.textContent = 'Copied!'; } catch { prompt('Send this link to your friends:', link); }
  setTimeout(() => (ui.copy.textContent = 'Copy invite link'), 1500);
};

// ---------- camera feel ----------
let shake = 0, hurtFlash = 0, hitmark = 0;
const addShake = (s) => { shake = Math.max(shake, s); };

// ---------- finisher cinematic ----------
let cine = null, flashV = 0;
const FIN_NAMES = ['SKYBREAKER', 'TEMPEST', 'JUDGEMENT'];
const FIN_IMPACTS = [[1.2], [1.2], [0.9, 1.45]];
// real seconds -> cinematic seconds: normal, then slow motion through the impact, then fast follow-through (2.6 s total)
const cineClock = (r) => (r < 1.0 ? r : r < 1.8 ? 1.0 + (r - 1.0) * 0.5 : 1.4 + (r - 1.8) * 1.5);
function startCine(aId, vId, kind) {
  const a = knights.get(aId), v = knights.get(vId); if (!a || !v) return;
  cine = { t: 0, ct: 0, a: aId, v: vId, kind, side: Math.random() < 0.5 ? 1 : -1, hits: [...FIN_IMPACTS[kind]],
    ax: a.x, az: a.z, vx: v.x, vz: v.z };
  ui.bars.classList.add('on'); document.body.classList.add('cine'); vm.setVisible(false);
  ui.finName.textContent = FIN_NAMES[kind]; setTimeout(() => ui.finName.classList.add('show'), 150);
}
function endCine() {
  cine = null; ui.bars.classList.remove('on'); ui.finName.classList.remove('show'); document.body.classList.remove('cine');
  if (playing) vm.setVisible(viewMode === 'fp');
}
const camLook = new THREE.Vector3();
function updateCine(dt) {
  cine.t += dt; cine.ct = cineClock(cine.t);
  const a = knights.get(cine.a), v = knights.get(cine.v);
  if (!a || !v || cine.t > 2.75) { endCine(); return; }
  a.k.finT = cine.ct; a.k.finDriven = true; v.k.finT = cine.ct; v.k.finDriven = true;
  if (cine.ct > 1.0) ui.finName.classList.remove('show');
  // impacts: white flash, big shake, shockwave
  while (cine.hits.length && cine.ct >= cine.hits[0]) {
    cine.hits.shift(); flashV = 0.85; addShake(0.9); sfx('boom', 1); sfx('clang', 0.8);
    effects.spawn([201, cine.vx, cine.vz, 0]); effects.ring(cine.vx, cine.vz, 0xffffff, 10, 0.5, 0.3);
  }
  // camera shots relative to the attacker -> victim line
  const fx = cine.vx - cine.ax, fz = cine.vz - cine.az, len = Math.hypot(fx, fz) || 1;
  const F = [fx / len, fz / len], R = [F[1] * cine.side, -F[0] * cine.side];
  const mx = (cine.ax + cine.vx) / 2, mz = (cine.az + cine.vz) / 2, gy = heightAt(mx, mz), ct = cine.ct;
  let px, py, pz, fov, cut = false;
  if (ct < 0.9) {                       // shot 1: close-up on the attacker getting ready, slow push-in
    const k = ct / 0.9;
    px = cine.ax + F[0] * (3.2 - k * 0.8) + R[0] * 1.8; pz = cine.az + F[1] * (3.2 - k * 0.8) + R[1] * 1.8; py = gy + 4.0;
    camLook.set(cine.ax, gy + 4.0 + (cine.kind === 0 ? k * 1.5 : 0), cine.az); fov = 45; cut = cine.shot !== 1; cine.shot = 1;
  } else if (ct < 1.65) {               // shot 2: low wide side angle for the slow-motion impact
    const k = (ct - 0.9) / 0.75;
    px = mx + R[0] * 8.5 - F[0] * (1.5 - k * 2); pz = mz + R[1] * 8.5 - F[1] * (1.5 - k * 2); py = gy + 1.4 + k * 0.8;
    camLook.set(mx, gy + (cine.kind === 2 ? 4.5 : 2.6), mz); fov = 58; cut = cine.shot !== 2; cine.shot = 2;
  } else {                              // shot 3: pull back and rise over the winner
    const k = Math.min(1, (ct - 1.65) / 0.95);
    px = mx + R[0] * (7 + k * 4) - F[0] * (5 + k * 3); pz = mz + R[1] * (7 + k * 4) - F[1] * (5 + k * 3); py = gy + 4 + k * 5;
    camLook.set(mx, gy + 2.2, mz); fov = 52; cut = cine.shot !== 3; cine.shot = 3;
  }
  if (cut) camera.position.set(px, py, pz); else camera.position.lerp(new THREE.Vector3(px, py, pz), 0.18);
  camera.position.y = Math.max(camera.position.y, heightAt(camera.position.x, camera.position.z) + 0.8);
  camera.fov = fov; camera.updateProjectionMatrix();
  camera.lookAt(camLook);
  if (shake > 0) { camera.rotation.x += (Math.random() - 0.5) * shake * 0.06; camera.rotation.y += (Math.random() - 0.5) * shake * 0.06; }
}

function onSnapshot(m) {
  const now = performance.now(), seen = new Set();
  for (const [id, x, z, yaw, hp, alive, swings, kills, deaths, name, bot, color, respawn, status, ab, cds, swingType] of m.p) {
    seen.add(id);
    let e = knights.get(id);
    if (!e) {
      e = { k: new Knight(scene, envMap, color, name, id === myId), buf: [], hp, alive, swings, kills };
      knights.set(id, e); e.k.place(x, heightAt(x, z), z, yaw, 0);
      if (!alive) e.k.die();
    }
    e.buf.push({ t: now, x, z, yaw }); if (e.buf.length > 12) e.buf.shift();
    const dist = myPos ? Math.hypot(x - myPos.x, z - myPos.z) : 99;
    if (swings > e.swings) { e.k.attack(swingType); if (id !== myId) sfx(swingType === 3 ? 'heavy' : 'swing', 1 - dist / 40); }
    if (hp < e.hp && alive) {
      e.k.hurt(hp);
      if (id === myId) { hurtFlash = 1; addShake(e.hp - hp >= 30 ? 0.5 : 0.25); }
    } else if (hp !== e.hp) e.k.drawTag(hp);
    if (!alive && e.alive) e.k.die();
    if (alive && !e.alive) e.k.respawn(hp);
    if (kills > e.kills) e.k.setFace('smirk', 1.2);
    if (status !== e.status) e.k.setStatus(status);
    if (id === myId) updateAbilityBar(ab, cds);
    Object.assign(e, { hp, alive, swings, kills, deaths, name, bot, respawn, status, x, z });
  }
  for (const [id, e] of knights) if (!seen.has(id)) { e.k.dispose(scene); knights.delete(id); }
  for (const ev of m.ev) addFeed(ev);
  effects.projectiles(m.pr || []);
  for (const f of m.fx || []) {
    const d = myPos ? Math.hypot(f[1] - myPos.x, f[2] - myPos.z) : 99, vol = 1 - d / 45;
    if (f[0] === 200) {                                    // finisher started
      const [, , , , aId, vId, kind] = f;
      knights.get(aId)?.k.finisher('a', kind); knights.get(vId)?.k.finisher('v', kind);
      if (aId === myId || vId === myId) startCine(aId, vId, kind);
      sfx('heavy', vol); continue;
    }
    effects.spawn(f);
    const mine = f[4] === myId;
    if (f[0] === 152) { sfx('hit', vol); if (mine) { vm.recoil(f[3] ? 1 : 0.6); addShake(f[3] ? 0.35 : 0.15); hitmark = 1; } }
    else if (f[0] === 151) { sfx('clang', vol); if (mine) { vm.recoil(1.2); addShake(0.2); } }
    else if (f[0] === 150) { sfx('clang', vol); sfx('boom', vol * 0.6); if (mine) addShake(0.3); }
    else if (f[0] === 201) { sfx('boom', vol); if (mine) addShake(0.6); }
    else sfx(f[0] >= 100 || [1, 2, 6, 9, 13, 15, 16].includes(f[0]) ? 'boom' : 'cast', vol);
  }
  updateBoard(m.h);
}
function addFeed({ k, v }) {
  const d = document.createElement('div'); d.innerHTML = `<b>${esc(k)}</b> &#9876; ${esc(v)}`;
  ui.feed.prepend(d); while (ui.feed.children.length > 5) ui.feed.lastChild.remove();
  setTimeout(() => d.remove(), 6000);
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function updateBoard(humans) {
  const list = [...knights.entries()].sort((a, b) => b[1].kills - a[1].kills || a[1].deaths - b[1].deaths).slice(0, 6);
  ui.board.innerHTML = list.map(([id, e]) => `<li class="${id === myId ? 'me' : ''}">${esc(e.name)}${e.bot ? ' 🤖' : ''}<span>${e.kills}</span></li>`).join('');
  ui.online.textContent = `${humans} player${humans === 1 ? '' : 's'} · ${knights.size - humans} bots`;
  const me = knights.get(myId);
  if (me) {
    ui.kd.innerHTML = `${me.kills} kills &middot; ${me.deaths} deaths`; ui.hp.style.width = `${me.hp}%`;
    ui.dead.classList.toggle('hidden', me.alive || !!cine);
    if (!me.alive) ui.deadSub.textContent = `Respawning in ${Math.ceil(me.respawn || 0)}…`;
  }
}

// ---------- combat input ----------
const HEAVY_HOLD = 0.4;
let charging = -1, blockHeld = false, finQueued = false, lightQueued = false, heavyQueued = false, localCd = 0, combo = 0;
function pressAttack() { if (playing && charging < 0) charging = 0; }
function releaseAttack() {
  if (charging < 0) return;
  const heavy = charging >= HEAVY_HOLD; charging = -1;
  if (localCd > 0 || cine) return;
  const me = knights.get(myId); if (!me || !me.alive || (me.status & (32 | 2048 | 4096))) return;
  if (heavy) { heavyQueued = true; localCd = 1.0; vm.swing(3); sfx('heavy'); }
  else { lightQueued = true; localCd = 0.48; combo = (combo + 1) % 3; vm.swing(combo); sfx('swing'); }
}

// keyboard + mouse
const keys = {};
let camYaw = 0, camPitch = 0, locked = false;
addEventListener('keydown', (e) => {
  if (e.target === ui.name || e.target === ui.code) return;
  if (!keys[e.code] && playing) {
    if (e.code === 'Space') { pressAttack(); e.preventDefault(); }
    if (e.code === 'KeyF') finQueued = true;
    if (e.code === 'KeyV') setView(viewMode === 'fp' ? 'tp' : 'fp');
    const n = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code); if (n >= 0) castQueued = n;
  }
  keys[e.code] = true;
});
addEventListener('keyup', (e) => { keys[e.code] = false; if (e.code === 'Space') releaseAttack(); });
document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === canvas; ui.hint.style.opacity = locked ? 0.25 : 0.8; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('mousedown', (e) => {
  if (!playing || isTouch) return;
  if (!locked) { canvas.requestPointerLock?.(); return; }
  if (e.button === 0) pressAttack();
  if (e.button === 2) blockHeld = true;
});
addEventListener('mouseup', (e) => { if (e.button === 0) releaseAttack(); if (e.button === 2) blockHeld = false; });
addEventListener('mousemove', (e) => {
  if (!locked || cine) return;
  camYaw -= e.movementX * 0.0022; camPitch = Math.max(-1.2, Math.min(1.2, camPitch - e.movementY * 0.0022));
});

// touch: left thumb joystick, right thumb look, buttons
let stickId = null, stickOrigin = null, stickVec = { x: 0, y: 0 }, lookId = null, lookLast = null, touchBlock = false;
canvas.addEventListener('pointerdown', (e) => {
  if (!playing || e.pointerType === 'mouse') return;
  if (e.clientX < window.innerWidth * 0.45 && stickId === null) {
    stickId = e.pointerId; stickOrigin = { x: e.clientX, y: e.clientY };
    Object.assign(ui.stick.style, { left: `${e.clientX}px`, top: `${e.clientY}px`, bottom: 'auto', transform: 'translate(-50%, -50%)' });
    ui.stick.classList.add('on');
  } else if (lookId === null) { lookId = e.pointerId; lookLast = { x: e.clientX, y: e.clientY }; }
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId === stickId) {
    let dx = e.clientX - stickOrigin.x, dy = e.clientY - stickOrigin.y; const d = Math.hypot(dx, dy), max = 55;
    if (d > max) { dx *= max / d; dy *= max / d; }
    stickVec = { x: dx / max, y: dy / max }; ui.knob.style.transform = `translate(${dx}px, ${dy}px)`;
  } else if (e.pointerId === lookId && !cine) {
    camYaw -= (e.clientX - lookLast.x) * 0.006; camPitch = Math.max(-1.2, Math.min(1.2, camPitch - (e.clientY - lookLast.y) * 0.005));
    lookLast = { x: e.clientX, y: e.clientY };
  }
});
const endTouch = (e) => {
  if (e.pointerId === stickId) { stickId = null; stickVec = { x: 0, y: 0 }; ui.knob.style.transform = ''; ui.stick.classList.remove('on'); }
  if (e.pointerId === lookId) lookId = null;
};
canvas.addEventListener('pointerup', endTouch); canvas.addEventListener('pointercancel', endTouch);
ui.attack.addEventListener('pointerdown', (e) => { e.preventDefault(); pressAttack(); });
ui.attack.addEventListener('pointerup', (e) => { e.preventDefault(); releaseAttack(); });
ui.attack.addEventListener('pointercancel', () => releaseAttack());
ui.block.addEventListener('pointerdown', (e) => { e.preventDefault(); touchBlock = true; });
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) ui.block.addEventListener(ev, () => { touchBlock = false; });
ui.finBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); finQueued = true; });

const isBlocking = () => blockHeld || touchBlock || keys.ShiftLeft || keys.ShiftRight;

// send input 20x per second
setInterval(() => {
  if (!playing || !ws || ws.readyState !== 1) return;
  let f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
  let r = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  if (stickId !== null) { f = -stickVec.y; r = stickVec.x; }
  const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
  ws.send(JSON.stringify({ t: 'in', mx: fx * f - fz * r, mz: fz * f + fx * r, yaw: camYaw,
    a: lightQueued ? 1 : 0, hv: heavyQueued ? 1 : 0, b: isBlocking() && charging < 0 ? 1 : 0, f: finQueued ? 1 : 0, c: castQueued }));
  lightQueued = heavyQueued = finQueued = false; castQueued = -1;
}, 50);

// is there a low-health enemy right in front of me? (shows the finisher prompt)
function finisherTarget() {
  if (!myPos) return null;
  const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
  for (const [id, e] of knights) {
    if (id === myId || !e.alive || e.hp > 30 || (e.status & (16 | 4096))) continue;
    const dx = e.x - myPos.x, dz = e.z - myPos.z, d = Math.hypot(dx, dz);
    if (d < 4.2 && d > 0.01 && Math.acos(Math.max(-1, Math.min(1, (dx * fx + dz * fz) / d))) < 0.9) return e;
  }
  return null;
}

// ---------- render loop ----------
const clock = new THREE.Clock();
const lerpAngle = (a, b, t) => a + ((((b - a) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2) - Math.PI) * t;
function sample(buf, t) {
  if (!buf.length) return null;
  if (t <= buf[0].t) return buf[0];
  for (let i = buf.length - 1; i > 0; i--) {
    const a = buf[i - 1], b = buf[i];
    if (t >= a.t && t <= b.t) { const k = (t - a.t) / (b.t - a.t || 1); return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, yaw: lerpAngle(a.yaw, b.yaw, k) }; }
  }
  return buf[buf.length - 1];
}
const target = new THREE.Vector3(), camGoal = new THREE.Vector3();
let mySpeed = 0, bob = 0;
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05), time = clock.elapsedTime, now = performance.now();
  localCd -= dt; if (charging >= 0) charging += dt;
  shake = Math.max(0, shake - dt * 2);
  if (cine) updateCine(dt);                              // drives the finisher animations + cinematic camera
  for (const [id, e] of knights) {
    const s = sample(e.buf, now - (id === myId ? 60 : 110)); if (!s) continue;
    e.k.place(s.x, heightAt(s.x, s.z), s.z, id === myId && !cine ? camYaw : s.yaw, dt);
    e.k.update(dt, time);
    if (id === myId) { myPos = { x: s.x, z: s.z }; mySpeed = e.k.speed; e.k.root.visible = !!cine || viewMode === 'tp'; }
  }
  world.update(time, dt); effects.update(dt);

  // HUD feedback
  hurtFlash = Math.max(0, hurtFlash - dt * 2.5); ui.hurt.style.opacity = hurtFlash;
  flashV = Math.max(0, flashV - dt * 3); ui.flash.style.opacity = flashV;
  hitmark = Math.max(0, hitmark - dt * 4); ui.hitmark.style.opacity = hitmark;
  const chargeK = charging >= 0 ? Math.min(1, charging / HEAVY_HOLD) : 0;
  ui.charge.style.opacity = charging > 0.1 ? 1 : 0; ui.chargeFill.style.width = `${chargeK * 100}%`;
  const ft = playing && !cine ? finisherTarget() : null;
  ui.finPrompt.classList.toggle('hidden', !ft || isTouch); ui.finBtn.classList.toggle('hidden', !ft);

  const me = knights.get(myId);
  if (cine) { /* camera already placed by updateCine */ }
  else if (playing && myPos) {
    const gy = heightAt(myPos.x, myPos.z), big = me && (me.status & 256) ? 1.5 : 1, amp = Math.min(1, mySpeed / 8);
    const fovGoal = FOV - chargeK * 10 + (me && (me.status & 2) ? 8 : 0);
    camera.fov = THREE.MathUtils.lerp(camera.fov, fovGoal, 0.15); camera.updateProjectionMatrix();
    const jx = (Math.random() - 0.5) * shake * 0.08, jy = (Math.random() - 0.5) * shake * 0.08;
    if (viewMode === 'fp') {                             // first person
      bob += dt * (2 + mySpeed * 1.1);
      camera.position.set(myPos.x + Math.sin(camYaw) * 0.25, gy + 4.45 * big + Math.abs(Math.sin(bob)) * 0.09 * amp, myPos.z + Math.cos(camYaw) * 0.25);
      camera.rotation.set(camPitch + jx, camYaw + Math.PI + jy, Math.sin(bob * 0.5) * 0.008 * amp);
      vm.update(dt, time, mySpeed, isBlocking() && charging < 0, chargeK);
      vmFire.intensity = me && (me.status & 4) ? 2 : 0;    // Rage makes your sword hand glow
    } else {                                             // third person, over the shoulder
      const dist = 9 * big, pitch = Math.max(-0.5, Math.min(1.0, -camPitch + 0.25));
      const tx = myPos.x - Math.cos(camYaw) * 1.6, tz = myPos.z + Math.sin(camYaw) * 1.6, ty = gy + 4.6 * big;
      camGoal.set(tx - Math.sin(camYaw) * Math.cos(pitch) * dist, ty + Math.sin(pitch) * dist, tz - Math.cos(camYaw) * Math.cos(pitch) * dist);
      camGoal.y = Math.max(camGoal.y, heightAt(camGoal.x, camGoal.z) + 1.2);
      camera.position.lerp(camGoal, 0.4);
      camera.lookAt(tx + Math.sin(camYaw) * 8, ty + Math.sin(camPitch) * 8, tz + Math.cos(camYaw) * 8);
      camera.rotation.x += jx; camera.rotation.y += jy;
    }
    world.follow(myPos.x, gy, myPos.z);
  } else {                                               // title screen: slow orbit over the battlefield
    const a = time * 0.05; target.set(0, heightAt(0, 0) + 6, 0);
    camera.position.set(Math.sin(a) * 70, target.y + 26, Math.cos(a) * 70); camera.lookAt(target);
    if (camera.fov !== 60) { camera.fov = 60; camera.updateProjectionMatrix(); }
    world.follow(0, target.y, 0);
  }
  composer.render();
  if (playing && !cine && viewMode === 'fp' && me && me.alive) {   // sword + arms on top
    renderer.autoClear = false; renderer.clearDepth(); renderer.render(vmScene, vmCam); renderer.autoClear = true;
  }
}
frame();
