// Knight: Aura Arena - browser client (PC, Chromebook, phone/tablet).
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
const camera = new THREE.PerspectiveCamera(isTouch ? 68 : 60, 1, 0.1, 2000);
const envMap = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const world = createWorld(scene, LOW);
const effects = new Effects(scene);
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.5, 0.5, 0.85);
composer.addPass(bloom);
composer.addPass(new OutputPass());
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false); composer.setSize(LOW ? w * 0.6 : w, LOW ? h * 0.6 : h);
  bloom.resolution.set(LOW ? w / 2 : w, LOW ? h / 2 : h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize); resize();

// ---------- sounds ----------
let actx = null;
function sfx(type, vol = 1) {
  if (!actx || vol < 0.03) return;
  const t = actx.currentTime, g = actx.createGain(); g.connect(actx.destination);
  const osc = (f0, f1, dur, wave = 'sine') => { const o = actx.createOscillator(); o.type = wave; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); o.connect(g); o.start(t); o.stop(t + dur + 0.05); };
  if (type === 'swing') {
    const len = actx.sampleRate * 0.25, b = actx.createBuffer(1, len, actx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI);
    const n = actx.createBufferSource(), f = actx.createBiquadFilter(); f.type = 'bandpass';
    f.frequency.setValueAtTime(600, t); f.frequency.exponentialRampToValueAtTime(2500, t + 0.2);
    n.buffer = b; n.connect(f); f.connect(g); g.gain.value = 0.35 * vol; n.start(t);
  } else if (type === 'hit') { for (const fr of [820, 1230, 1710]) osc(fr, fr, 0.35, 'triangle'); g.gain.setValueAtTime(0.18 * vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35); }
  else if (type === 'boom') { osc(120, 35, 0.55); g.gain.setValueAtTime(0.5 * vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.6); }
  else if (type === 'cast') { osc(500, 1400, 0.25); g.gain.setValueAtTime(0.12 * vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3); }
}

// ---------- UI ----------
const $ = (id) => document.getElementById(id);
const ui = { title: $('title'), hud: $('hud'), touch: $('touch'), play: $('play'), create: $('create'), join: $('join'), code: $('code'),
  status: $('status'), name: $('name'), colors: $('colors'), quality: $('quality'), feed: $('feed'), board: $('board-list'),
  online: $('online'), kd: $('kd'), hp: $('hp-fill'), dead: $('dead'), deadSub: $('dead-sub'), hint: $('hint'), abilities: $('abilities'),
  lobbyName: $('lobby-name'), copy: $('copy'), leave: $('leave'), attack: $('btn-attack'), stick: $('stick'), knob: $('knob') };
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

// ability bar (also tappable on phones)
let castQueued = -1, attackQueued = false;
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
let ws = null, myId = null, playing = false, lobbyCode = null;
const knights = new Map();
const setButtons = (on) => { ui.play.disabled = ui.create.disabled = ui.join.disabled = !on; ui.play.textContent = on ? 'PLAY' : 'CONNECTING…'; };
function clearWorld() { for (const e of knights.values()) e.k.dispose(scene); knights.clear(); effects.projectiles([]); myPos = null; }
function toTitle(msg = '') {
  playing = false; clearWorld();
  ui.hud.classList.add('hidden'); ui.touch.classList.add('hidden'); ui.title.classList.remove('hidden');
  ui.status.textContent = msg; document.exitPointerLock?.();
}
function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`);
  ws.onopen = () => { setButtons(true); if (!playing) ui.status.textContent = ui.status.textContent.startsWith('Invite') ? ui.status.textContent : ''; };
  ws.onclose = () => { setButtons(false); if (playing) toTitle('Lost connection to the server. Reconnecting…'); else ui.status.textContent = 'Connecting to the server… (a sleeping server can take up to a minute to wake up)'; setTimeout(connect, 2000); };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.t === 'welcome') {
      myId = m.id; playing = true; lobbyCode = m.code;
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

function onSnapshot(m) {
  const now = performance.now(), seen = new Set();
  for (const [id, x, z, yaw, hp, alive, swings, kills, deaths, name, bot, color, respawn, status, ab, cds] of m.p) {
    seen.add(id);
    let e = knights.get(id);
    if (!e) {
      e = { k: new Knight(scene, envMap, color, name, id === myId), buf: [], hp, alive, swings, kills };
      knights.set(id, e); e.k.place(x, heightAt(x, z), z, yaw, 0);
      if (!alive) e.k.die();
    }
    e.buf.push({ t: now, x, z, yaw }); if (e.buf.length > 12) e.buf.shift();
    const dist = myPos ? Math.hypot(x - myPos.x, z - myPos.z) : 99;
    if (swings > e.swings) { e.k.attack(); sfx('swing', 1 - dist / 40); }
    if (hp < e.hp && alive) { e.k.hurt(hp); sfx('hit', 1 - dist / 40); } else if (hp !== e.hp) e.k.drawTag(hp);
    if (!alive && e.alive) e.k.die();
    if (alive && !e.alive) e.k.respawn(hp);
    if (kills > e.kills) e.k.setFace('smirk', 1.2);
    if (status !== e.status) e.k.setStatus(status);
    if (id === myId) updateAbilityBar(ab, cds);
    Object.assign(e, { hp, alive, swings, kills, deaths, name, bot, respawn, status });
  }
  for (const [id, e] of knights) if (!seen.has(id)) { e.k.dispose(scene); knights.delete(id); }
  for (const ev of m.ev) addFeed(ev);
  effects.projectiles(m.pr || []);
  for (const f of m.fx || []) {
    effects.spawn(f);
    const d = myPos ? Math.hypot(f[1] - myPos.x, f[2] - myPos.z) : 99;
    sfx(f[0] >= 100 || [1, 2, 6, 9, 13, 15, 16].includes(f[0]) ? 'boom' : 'cast', 1 - d / 50);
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
    ui.dead.classList.toggle('hidden', me.alive);
    if (!me.alive) ui.deadSub.textContent = `Respawning in ${Math.ceil(me.respawn || 0)}…`;
  }
}

// ---------- controls: keyboard + mouse ----------
const keys = {};
let camYaw = 0, camPitch = 0.32, locked = false;
addEventListener('keydown', (e) => {
  if (e.target === ui.name || e.target === ui.code) return;
  keys[e.code] = true;
  if (!playing) return;
  if (e.code === 'Space') { attackQueued = true; e.preventDefault(); }
  const n = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code); if (n >= 0) castQueued = n;
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === canvas; ui.hint.style.opacity = locked ? 0.25 : 0.8; });
canvas.addEventListener('mousedown', () => { if (!playing || isTouch) return; if (!locked) canvas.requestPointerLock?.(); else attackQueued = true; });
addEventListener('mousemove', (e) => {
  if (!locked) return;
  camYaw -= e.movementX * 0.0025; camPitch = Math.max(-0.1, Math.min(1.1, camPitch + e.movementY * 0.002));
});

// ---------- controls: touch (left thumb joystick, right thumb camera) ----------
let stickId = null, stickOrigin = null, stickVec = { x: 0, y: 0 }, lookId = null, lookLast = null;
canvas.addEventListener('pointerdown', (e) => {
  if (!playing || e.pointerType === 'mouse') return;
  if (e.clientX < window.innerWidth * 0.45 && stickId === null) {
    stickId = e.pointerId; stickOrigin = { x: e.clientX, y: e.clientY };
    ui.stick.style.left = `${e.clientX}px`; ui.stick.style.top = `${e.clientY}px`; ui.stick.style.bottom = 'auto';
    ui.stick.style.transform = 'translate(-50%, -50%)'; ui.stick.classList.add('on');
  } else if (lookId === null) { lookId = e.pointerId; lookLast = { x: e.clientX, y: e.clientY }; }
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId === stickId) {
    let dx = e.clientX - stickOrigin.x, dy = e.clientY - stickOrigin.y; const d = Math.hypot(dx, dy), max = 55;
    if (d > max) { dx *= max / d; dy *= max / d; }
    stickVec = { x: dx / max, y: dy / max }; ui.knob.style.transform = `translate(${dx}px, ${dy}px)`;
  } else if (e.pointerId === lookId) {
    camYaw -= (e.clientX - lookLast.x) * 0.006; camPitch = Math.max(-0.1, Math.min(1.1, camPitch + (e.clientY - lookLast.y) * 0.004));
    lookLast = { x: e.clientX, y: e.clientY };
  }
});
const endTouch = (e) => {
  if (e.pointerId === stickId) { stickId = null; stickVec = { x: 0, y: 0 }; ui.knob.style.transform = ''; ui.stick.classList.remove('on'); }
  if (e.pointerId === lookId) lookId = null;
};
canvas.addEventListener('pointerup', endTouch); canvas.addEventListener('pointercancel', endTouch);
ui.attack.addEventListener('pointerdown', (e) => { e.preventDefault(); attackQueued = true; });

// send input 20x per second
setInterval(() => {
  if (!playing || !ws || ws.readyState !== 1) return;
  let f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
  let r = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  if (stickId !== null) { f = -stickVec.y; r = stickVec.x; }
  if (!locked && !isTouch) { if (keys.KeyQ) camYaw += 0.08; if (keys.KeyE) camYaw -= 0.08; }
  const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
  ws.send(JSON.stringify({ t: 'in', mx: fx * f - fz * r, mz: fz * f + fx * r, yaw: camYaw, a: attackQueued ? 1 : 0, c: castQueued }));
  attackQueued = false; castQueued = -1;
}, 50);

// ---------- render loop ----------
const clock = new THREE.Clock();
let myPos = null;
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
const camGoal = new THREE.Vector3(), target = new THREE.Vector3();
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05), time = clock.elapsedTime, now = performance.now();
  for (const [id, e] of knights) {
    const s = sample(e.buf, now - (id === myId ? 60 : 110)); if (!s) continue;
    e.k.place(s.x, heightAt(s.x, s.z), s.z, id === myId ? camYaw : s.yaw, dt);
    e.k.update(dt, time);
    if (id === myId) myPos = { x: s.x, z: s.z };
  }
  world.update(time, dt); effects.update(dt);
  if (playing && myPos) {
    target.set(myPos.x, heightAt(myPos.x, myPos.z) + 4.2, myPos.z);
    const dist = isTouch ? 12 : 11;
    const cx = target.x - Math.sin(camYaw) * Math.cos(camPitch) * dist, cz = target.z - Math.cos(camYaw) * Math.cos(camPitch) * dist;
    camGoal.set(cx, Math.max(target.y + Math.sin(camPitch) * dist, heightAt(cx, cz) + 1.5), cz);
    camera.position.lerp(camGoal, 0.35);
    camera.lookAt(target.x + Math.sin(camYaw) * 6, target.y + 0.5, target.z + Math.cos(camYaw) * 6);
    world.follow(myPos.x, target.y, myPos.z);
  } else {
    const a = time * 0.05; target.set(0, heightAt(0, 0) + 6, 0);
    camera.position.set(Math.sin(a) * 60, target.y + 22, Math.cos(a) * 60); camera.lookAt(target);
    world.follow(0, target.y, 0);
  }
  composer.render();
}
frame();
