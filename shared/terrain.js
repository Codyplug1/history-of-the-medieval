// Shared by the server (Node) and the browser: map size and ground height, so both agree exactly.
export const ARENA_R = 150;     // playable radius
export const MAX_PLAYERS = 20;

function hash(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
export function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// rolling battlefield, a central hill, and a mountain wall around the edge
export function heightAt(x, z) {
  const d = Math.hypot(x, z);
  let h = vnoise(x * 0.025, z * 0.025) * 4 + vnoise(x * 0.07 + 30, z * 0.07) * 1.3;
  h += 11 * Math.exp(-((d / 24) ** 2));                          // central hill ("king of the hill")
  if (d > ARENA_R - 5) {                                          // a capped mountain ring around the arena (max ~55 high)
    const t = Math.min(1, (d - (ARENA_R - 5)) / 45), s = t * t * (3 - 2 * t);
    h += s * (42 + vnoise(x * 0.04 + 7, z * 0.04) * 10);
  }
  return h;
}

// deterministic decoration spots (trees, rocks) so every player sees the same map
export function decorations() {
  const rnd = mulberry32(99), trees = [], rocks = [];
  while (trees.length < 210) {
    const a = rnd() * Math.PI * 2, r = 30 + rnd() * (ARENA_R - 30);
    trees.push([Math.cos(a) * r, Math.sin(a) * r, 0.9 + rnd() * 0.6]);
  }
  for (let k = 0; k < 140; k++) {        // forest on the lower slopes of the edge mountains
    const a = rnd() * Math.PI * 2, r = ARENA_R + 1 + rnd() * 18;
    trees.push([Math.cos(a) * r, Math.sin(a) * r, 1.3 + rnd() * 0.9]);
  }
  for (let k = 0; k < 70; k++) {
    const a = rnd() * Math.PI * 2, r = 12 + rnd() * (ARENA_R - 15);
    rocks.push([Math.cos(a) * r, Math.sin(a) * r, 0.6 + rnd() * 1.4, rnd() * Math.PI]);
  }
  return { trees, rocks };
}
