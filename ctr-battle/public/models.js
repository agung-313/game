// =====================================================================
//  models.js — 8 karakter hewan di atas kart + meriam + bola meriam.
//  Semua dibuat dari bentuk sederhana (low-poly), jadi tidak perlu file
//  gambar/model apa pun. Arah depan kendaraan = sumbu +Z.
// =====================================================================
import * as THREE from 'three';

export const TEAM_HEX = { red: 0xff3b4a, blue: 0x3b82ff };

// kart = warna khas tiap karakter (dipakai di kartu pilihan & garis hias kart).
// Badan kart di dalam game memakai warna TIM supaya merah/biru jelas terlihat.
export const ANIMALS = {
  musang:   { label: 'Musang',    kart: 0x2f6fe0 },
  harimau:  { label: 'Harimau',   kart: 0xe53935 },
  panda:    { label: 'Panda',     kart: 0x2fbf4f },
  redpanda: { label: 'Red Panda', kart: 0xf57c1f },
  singa:    { label: 'Singa',     kart: 0xf2c01e },
  kucing:   { label: 'Kucing',    kart: 0x8e44d6 },
  anjing:   { label: 'Anjing',    kart: 0x1fb5a0 },
  monyet:   { label: 'Monyet',    kart: 0xe8399a },
};
export const ANIMAL_LIST = Object.keys(ANIMALS);

// ---------- pembantu ----------
const matCache = new Map();
export function lam(color) {
  let m = matCache.get(color);
  if (!m) { m = new THREE.MeshLambertMaterial({ color }); matCache.set(color, m); }
  return m;
}
export function flat(geo) {            // tampilan "low poly": tiap sisi datar
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  return g;
}
export function part(geo, color, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(flat(geo), lam(color));
  m.position.set(x, y, z);
  return m;
}
function basic(color, opts = {}) { return new THREE.MeshBasicMaterial(Object.assign({ color }, opts)); }
const V = (x, y, z) => new THREE.Vector3(x, y, z);
function limb(a, b, r, color, seg = 6) {   // batang dari titik a ke b
  const dir = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = dir.length();
  const m = new THREE.Mesh(flat(new THREE.CylinderGeometry(r, r * 0.92, len, seg)), lam(color));
  m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  m.quaternion.setFromUnitVectors(V(0, 1, 0), dir.normalize());
  return m;
}
const ico = (r, d = 1) => new THREE.IcosahedronGeometry(r, d);
function blob(g, r, color, x, y, z, sx = 1, sy = 1, sz = 1, d = 1) {   // bola lonjong
  const m = part(ico(r, d), color, x, y, z); m.scale.set(sx, sy, sz); g.add(m); return m;
}
function cone(g, r, h, color, x, y, z, rx = 0, ry = 0, rz = 0, seg = 4) {
  const m = part(new THREE.ConeGeometry(r, h, seg), color, x, y, z); m.rotation.set(rx, ry, rz); g.add(m); return m;
}
function box(g, w, h, d, color, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = part(new THREE.BoxGeometry(w, h, d), color, x, y, z); m.rotation.set(rx, ry, rz); g.add(m); return m;
}

// ---------- bagian wajah ----------
// mata besar dengan alis menukik (tampang "galak tapi lucu" seperti contoh)
function eyes(g, o = {}) {
  const x = o.x ?? 0.26, y = o.y ?? 0.14, z = o.z ?? 0.5, r = o.r ?? 0.16;
  const iris = o.iris ?? 0x3a2412, brow = o.brow ?? 0x2a1a10, ang = o.ang ?? 0.42;
  for (const s of [-1, 1]) {
    const sc = part(new THREE.SphereGeometry(r, 8, 6), o.sclera ?? 0xffffff, s * x, y, z); sc.scale.z = 0.75; g.add(sc);
    g.add(part(new THREE.SphereGeometry(r * 0.62, 7, 5), iris, s * (x - 0.012), y - 0.015, z + r * 0.5));
    g.add(part(new THREE.SphereGeometry(r * 0.32, 6, 4), 0x050505, s * (x - 0.012), y - 0.015, z + r * 0.82));
    g.add(part(new THREE.SphereGeometry(r * 0.15, 4, 3), 0xffffff, s * (x + 0.02), y + 0.05, z + r * 0.98));
    if (brow !== null) box(g, 0.36, 0.085, 0.09, brow, s * x, y + r + 0.07, z - 0.04, 0, 0, s * ang);
  }
}
function nose(g, color, y = -0.06, z = 0.78, s = 1) {
  const n = blob(g, 0.11 * s, color, 0, y, z, 1.35, 0.95, 1, 0); return n;
}
function mouth(g, o = {}) {
  const y = o.y ?? -0.34, z = o.z ?? 0.62, w = o.w ?? 0.4;
  box(g, w, o.h ?? 0.15, 0.12, 0x2a0d12, 0, y, z);
  if (o.teeth !== false) for (const s of [-1, 1]) {
    box(g, 0.07, 0.085, 0.05, 0xffffff, s * w * 0.32, y + (o.h ?? 0.15) / 2 - 0.02, z + 0.06);
    if (o.fang) cone(g, 0.045, 0.14, 0xffffff, s * w * 0.46, y + 0.0, z + 0.06, Math.PI, 0, 0, 4);
  }
  if (o.tongue) box(g, 0.17, 0.05, o.tongueLen ?? 0.12, 0xff5d7a, 0, y - 0.09, z + 0.06, o.tongueRot ?? 0.3);
}

// ---------- ekor (rantai bola kecil yang melengkung) ----------
function curlTail(o) {
  const g = new THREE.Group();
  const n = o.n ?? 7;
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const y = (o.rise ?? 1.0) * u + (o.curlUp ?? 0) * u * u * u;
    const z = -(o.back ?? 0.8) * Math.sin(u * Math.PI * (o.arc ?? 0.7)) + (o.fwd ?? 0) * u * u * u;
    const x = (o.side ?? 0) * Math.sin(u * Math.PI);
    const r = (o.r0 ?? 0.16) + ((o.r1 ?? 0.16) - (o.r0 ?? 0.16)) * u + (o.bulge ?? 0) * Math.sin(u * Math.PI);
    const col = typeof o.col === 'function' ? o.col(i, n) : o.col;
    const b = blob(g, r, col, x, y, z, 1, 1, 1, 0);
    if (o.long) b.scale.set(1, 1, 1.25);
  }
  return g;
}

// ---------- kepala per hewan ----------
function buildHead(type) {
  const g = new THREE.Group();
  const skull = (fur) => blob(g, 0.62, fur, 0, 0, 0, 1.1, 0.97, 1.0);
  const muzzleBase = (col, noseCol, sx = 1.15, sy = 0.8, sz = 1.0, z = 0.46) => {
    blob(g, 0.3, col, 0, -0.2, z, sx, sy, sz);
    nose(g, noseCol, -0.07, z + 0.3);
  };
  if (type === 'musang') {
    const fur = 0x7d5a3a, dark = 0x3a281b, light = 0xe0cca8;
    skull(fur);
    for (const s of [-1, 1]) {
      cone(g, 0.22, 0.5, fur, s * 0.42, 0.62, -0.02, 0, 0, -s * 0.28);
      cone(g, 0.12, 0.28, light, s * 0.43, 0.62, 0.05, 0, 0, -s * 0.28);
      blob(g, 0.21, dark, s * 0.27, 0.13, 0.43, 1.25, 1.0, 0.55, 0);        // topeng mata gelap
      blob(g, 0.14, light, s * 0.14, 0.42, 0.42, 1, 0.8, 0.6, 0);          // bercak alis
    }
    blob(g, 0.3, light, 0, -0.2, 0.5, 1.0, 0.8, 1.2);
    nose(g, 0x1a1210, -0.08, 0.86, 1.1);
    eyes(g, { iris: 0x6b3d17, brow: 0x1e130c });
    mouth(g, { z: 0.7, y: -0.38, w: 0.34, fang: true, tongue: true });
  } else if (type === 'harimau') {
    const fur = 0xf28a1f, dark = 0x1c120a, light = 0xfff1de;
    skull(fur);
    for (const s of [-1, 1]) {
      blob(g, 0.21, fur, s * 0.47, 0.5, -0.06, 1, 1, 0.75);
      blob(g, 0.12, light, s * 0.47, 0.5, 0.03, 1, 1, 0.6, 0);
      blob(g, 0.24, light, s * 0.5, -0.2, 0.26, 1, 0.9, 0.9, 0);          // pipi putih
      for (let i = 0; i < 2; i++) box(g, 0.2, 0.05, 0.07, dark, s * 0.63, 0.0 - i * 0.14, 0.14 + i * 0.03, 0, s * 0.5, s * (0.25 - i * 0.2));
      box(g, 0.06, 0.2, 0.05, dark, s * 0.2, 0.5, 0.36, 0.5, 0, -s * 0.18);
    }
    box(g, 0.07, 0.24, 0.05, dark, 0, 0.53, 0.38, 0.5);
    blob(g, 0.3, light, 0, -0.2, 0.46, 1.2, 0.8, 1.0);
    nose(g, 0xff7b8a, -0.06, 0.76, 1.2);
    eyes(g, { iris: 0xa6781b, brow: dark, ang: 0.5 });
    mouth(g, { fang: true, tongue: true, w: 0.44 });
  } else if (type === 'panda') {
    const fur = 0xf6f6f6, dark = 0x1b1b21;
    skull(fur);
    for (const s of [-1, 1]) {
      blob(g, 0.23, dark, s * 0.46, 0.5, -0.06, 1, 1, 0.8);
      const p = blob(g, 0.2, dark, s * 0.28, 0.12, 0.43, 0.9, 1.35, 0.5, 1); p.rotation.z = s * 0.45;
    }
    blob(g, 0.3, 0xffffff, 0, -0.2, 0.46, 1.1, 0.8, 1.0);
    nose(g, dark, -0.06, 0.77, 1.5);
    eyes(g, { x: 0.28, r: 0.11, iris: 0x1b1b21, brow: null, sclera: 0xffffff });
    for (const s of [-1, 1]) box(g, 0.28, 0.075, 0.08, dark, s * 0.28, 0.32, 0.43, 0, 0, s * 0.4);
    mouth(g, { w: 0.36, tongue: false });
  } else if (type === 'redpanda') {
    const fur = 0xc9531c, dark = 0x3b1a10, light = 0xfff2e4;
    skull(fur);
    for (const s of [-1, 1]) {
      cone(g, 0.27, 0.5, fur, s * 0.44, 0.62, -0.02, 0, 0, -s * 0.34);
      cone(g, 0.15, 0.3, light, s * 0.45, 0.62, 0.06, 0, 0, -s * 0.34);
      blob(g, 0.24, light, s * 0.5, -0.12, 0.26, 1, 0.9, 0.9, 0);        // pipi putih
      box(g, 0.06, 0.22, 0.05, dark, s * 0.25, -0.08, 0.53, 0, 0, s * 0.12);   // garis air mata
      blob(g, 0.1, light, s * 0.2, 0.42, 0.45, 1.3, 0.8, 0.5, 0);
    }
    blob(g, 0.3, light, 0, -0.2, 0.46, 1.15, 0.8, 1.0);
    nose(g, 0x1a1010, -0.07, 0.77, 1.1);
    eyes(g, { iris: 0x4a2a12, brow: dark });
    mouth(g, { w: 0.36, tongue: true });
  } else if (type === 'singa') {
    const fur = 0xe9a73c, light = 0xf6dba4, mane1 = 0xb4501b, mane2 = 0xd0701f;
    // surai: cincin bola di belakang & sekeliling wajah
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2, rr = 0.76;
      blob(g, 0.3 + (i % 2) * 0.05, i % 2 ? mane1 : mane2, Math.cos(a) * rr * 1.05, Math.sin(a) * rr * 0.95, -0.2, 1, 1, 1.15);
    }
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.3, rr = 0.5;
      blob(g, 0.32, i % 2 ? mane2 : mane1, Math.cos(a) * rr, Math.sin(a) * rr, -0.42, 1, 1, 1.1);
    }
    skull(fur);
    for (const s of [-1, 1]) blob(g, 0.15, fur, s * 0.38, 0.5, 0.05, 1, 1, 0.7, 0);
    blob(g, 0.31, light, 0, -0.2, 0.46, 1.2, 0.8, 1.0);
    nose(g, 0x6b3a2a, -0.06, 0.77, 1.3);
    eyes(g, { iris: 0x8a4a14, brow: 0x5a280e, ang: 0.55 });
    mouth(g, { w: 0.46, h: 0.22, fang: true, tongue: true, y: -0.37 });
  } else if (type === 'kucing') {
    const fur = 0x7d8798, dark = 0x474e5e, light = 0xf3f3f3;
    skull(fur);
    for (const s of [-1, 1]) {
      cone(g, 0.23, 0.52, fur, s * 0.38, 0.65, 0, 0, 0, -s * 0.22);
      cone(g, 0.13, 0.32, 0xffa0b8, s * 0.38, 0.63, 0.07, 0, 0, -s * 0.22);
      for (let i = 0; i < 3; i++) box(g, 0.52, 0.016, 0.016, 0xffffff, s * 0.55, -0.12 + i * 0.07, 0.5, 0, 0, s * (i - 1) * 0.16);
      blob(g, 0.15, light, s * 0.36, -0.2, 0.32, 1, 0.8, 0.9, 0);
    }
    for (const x of [-0.12, 0, 0.12]) box(g, 0.05, 0.18, 0.04, dark, x, 0.48, 0.36, 0.5);
    blob(g, 0.28, light, 0, -0.2, 0.46, 1.1, 0.8, 1.0);
    nose(g, 0xff8aa5, -0.07, 0.75, 0.9);
    eyes(g, { iris: 0x4f8a2f, brow: dark, ang: 0.5 });
    mouth(g, { w: 0.34, fang: true, tongue: false });
  } else if (type === 'anjing') {
    const fur = 0xdb9140, dark = 0x8a4a1c, light = 0xfff3e3;
    skull(fur);
    for (const s of [-1, 1]) {
      const e = blob(g, 0.27, dark, s * 0.64, 0.1, -0.05, 0.55, 1.45, 0.95); e.rotation.z = s * 0.28;   // telinga terkulai
      blob(g, 0.2, light, s * 0.3, -0.18, 0.35, 1, 0.85, 0.9, 0);
    }
    box(g, 0.2, 0.5, 0.05, light, 0, 0.3, 0.52, 0.6);            // garis putih di dahi
    blob(g, 0.3, light, 0, -0.2, 0.46, 1.2, 0.8, 1.05);
    nose(g, 0x151515, -0.05, 0.78, 1.6);
    eyes(g, { iris: 0x3a2412, brow: 0x5a2d0e, ang: 0.3 });
    mouth(g, { w: 0.4, tongue: true, tongueLen: 0.22, tongueRot: 0.5, fang: false });
  } else if (type === 'monyet') {
    const fur = 0x7d4c2b, face = 0xf1cba5, inner = 0xf0a58a;
    skull(fur);
    for (const s of [-1, 1]) {
      blob(g, 0.3, fur, s * 0.72, 0.12, -0.05, 0.6, 1, 1);
      blob(g, 0.2, inner, s * 0.78, 0.12, 0.0, 0.5, 0.9, 0.9, 0);
      blob(g, 0.16, face, s * 0.2, 0.12, 0.43, 1.2, 1.0, 0.5, 0);
    }
    blob(g, 0.44, face, 0, -0.06, 0.36, 1.0, 0.9, 0.5);            // topeng wajah
    blob(g, 0.26, face, 0, -0.24, 0.5, 1.1, 0.75, 1.0);
    for (const s of [-1, 1]) blob(g, 0.1, 0x4a2c18, s * 0.06, -0.08, 0.76, 0.8, 1.2, 0.6, 0);
    eyes(g, { x: 0.22, iris: 0x2f7be0, brow: 0x3a2312, ang: 0.45 });
    mouth(g, { w: 0.4, y: -0.34, z: 0.66, tongue: false, fang: false });
  }
  return g;
}

// ---------- ekor ----------
function buildTail(type) {
  const base = { n: 8, back: 0.9, rise: 1.2, arc: 0.6 };
  if (type === 'musang') return curlTail({ ...base, r0: 0.2, r1: 0.18, bulge: 0.1, long: true, col: (i, n) => (i % 2 ? 0x3a281b : 0xd9c29c) });
  if (type === 'harimau') return curlTail({ ...base, r0: 0.18, r1: 0.14, bulge: 0.04, col: (i) => (i % 2 ? 0x1c120a : 0xf28a1f) });
  if (type === 'panda') return curlTail({ n: 2, back: 0.15, rise: 0.15, r0: 0.18, r1: 0.18, col: 0xf6f6f6 });
  if (type === 'redpanda') return curlTail({ ...base, back: 1.1, rise: 1.0, r0: 0.28, r1: 0.26, bulge: 0.14, col: (i) => (i % 2 ? 0x3b1a10 : 0xc9531c) });
  if (type === 'singa') {
    const g = curlTail({ ...base, n: 6, r0: 0.09, r1: 0.09, col: 0xe9a73c });
    blob(g, 0.24, 0xb4501b, 0, 1.28, -0.85, 1, 1.3, 1, 1);
    return g;
  }
  if (type === 'kucing') return curlTail({ ...base, n: 9, rise: 1.5, r0: 0.12, r1: 0.12, col: (i, n) => (i >= n - 2 ? 0xffffff : 0x7d8798) });
  if (type === 'anjing') return curlTail({ n: 5, back: 0.55, rise: 0.8, arc: 0.7, r0: 0.17, r1: 0.12, col: (i) => (i > 3 ? 0xfff3e3 : 0xdb9140) });
  // monyet: ekor panjang melengkung
  return curlTail({ n: 10, back: 0.8, rise: 1.5, curlUp: 0.2, fwd: 0.5, arc: 0.8, r0: 0.1, r1: 0.1, side: 0.2, col: 0x7d4c2b });
}

// ---------- warna badan per hewan ----------
const BODY = {
  musang: { fur: 0x7d5a3a, belly: 0xe0cca8, arm: 0x7d5a3a, paw: 0x3a281b },
  harimau: { fur: 0xf28a1f, belly: 0xfff1de, arm: 0xf28a1f, paw: 0xffc13d },
  panda: { fur: 0xf6f6f6, belly: 0xffffff, arm: 0x1b1b21, paw: 0x1b1b21 },
  redpanda: { fur: 0xc9531c, belly: 0xfff2e4, arm: 0xc9531c, paw: 0x3b1a10 },
  singa: { fur: 0xe9a73c, belly: 0xf6dba4, arm: 0xe9a73c, paw: 0xf2c04a },
  kucing: { fur: 0x7d8798, belly: 0xf3f3f3, arm: 0x7d8798, paw: 0x2c3140 },
  anjing: { fur: 0xdb9140, belly: 0xfff3e3, arm: 0xdb9140, paw: 0xfff3e3 },
  monyet: { fur: 0x7d4c2b, belly: 0xf1cba5, arm: 0x7d4c2b, paw: 0xf1cba5 },
};

// ---------- pengendara (hewan) ----------
function buildRider(type, teamHex) {
  const B = BODY[type];
  const g = new THREE.Group();          // seluruh badan atas (bisa miring saat belok)
  g.position.set(0, 0, 0);
  blob(g, 0.58, B.fur, 0, 1.95, -0.32, 1.0, 1.2, 0.9);
  blob(g, 0.4, B.belly, 0, 1.9, -0.0, 0.95, 1.0, 0.5, 1);
  // kerah / syal warna tim
  const scarf = part(new THREE.TorusGeometry(0.42, 0.11, 5, 9), type === 'anjing' ? 0xe0222d : teamHex, 0, 2.5, -0.2);
  scarf.rotation.x = Math.PI / 2 - 0.15; g.add(scarf);
  if (type === 'anjing') cone(g, 0.3, 0.5, 0xe0222d, 0, 2.2, 0.12, Math.PI * 0.9, 0, 0, 3);
  // lengan ke setir
  for (const s of [-1, 1]) {
    g.add(limb([s * 0.5, 2.25, -0.3], [s * 0.36, 1.92, 0.5], 0.14, B.arm));
    blob(g, 0.17, B.paw, s * 0.36, 1.92, 0.58, 1, 1, 1, 1);
    g.add(limb([s * 0.3, 1.5, -0.4], [s * 0.42, 1.18, 0.55], 0.15, B.fur));
    blob(g, 0.2, B.paw, s * 0.42, 1.1, 0.8, 1, 0.8, 1.3, 0);
  }
  const head = buildHead(type); head.position.set(0, 2.95, 0.0); g.add(head);
  const tail = buildTail(type); tail.scale.setScalar(1.35); tail.position.set(0.55, 1.3, -1.15); tail.rotation.z = -0.22; g.add(tail);
  return { g, head, tail };
}

// ---------- kart ----------
function wheel(x, z, r, w) {
  const steer = new THREE.Group(); steer.position.set(x, r, z);
  const spin = new THREE.Group(); steer.add(spin);
  const tire = part(new THREE.CylinderGeometry(r, r, w, 12), 0x1b1b1f); tire.rotation.z = Math.PI / 2; spin.add(tire);
  const hub = part(new THREE.CylinderGeometry(r * 0.62, r * 0.62, w + 0.05, 10), 0xff8a1f); hub.rotation.z = Math.PI / 2; spin.add(hub);
  const cap = part(new THREE.CylinderGeometry(r * 0.22, r * 0.22, w + 0.12, 6), 0x38383f); cap.rotation.z = Math.PI / 2; spin.add(cap);
  for (let k = 0; k < 3; k++) {              // jari-jari gelap supaya putaran roda terlihat
    const sp = part(new THREE.BoxGeometry(w + 0.08, r * 1.15, 0.1), 0x2c2c32); sp.rotation.x = (k * Math.PI) / 3; spin.add(sp);
  }
  return { steer, spin };
}
function buildKart(bodyHex, trimHex) {
  const g = new THREE.Group();
  const wheels = [], steers = [];
  const dark = 0x23242b, silver = 0xb9c0cb;
  g.add(part(new THREE.BoxGeometry(1.5, 0.3, 3.2), dark, 0, 0.62, 0));                   // lantai
  // moncong
  g.add(part(new THREE.BoxGeometry(1.35, 0.55, 1.35), bodyHex, 0, 0.98, 1.0));
  const hood = part(new THREE.BoxGeometry(1.2, 0.32, 1.0), bodyHex, 0, 1.3, 0.75); hood.rotation.x = 0.18; g.add(hood);
  g.add(part(new THREE.BoxGeometry(0.34, 0.06, 1.5), trimHex, 0, 1.5, 0.78));            // garis warna karakter
  const em = part(new THREE.CylinderGeometry(0.22, 0.22, 0.05, 3), 0xffffff, 0, 1.12, 1.7); em.rotation.set(Math.PI / 2, 0, Math.PI / 2 * 0); em.rotation.x = Math.PI / 2; g.add(em);
  // sayap samping
  for (const s of [-1, 1]) {
    g.add(part(new THREE.BoxGeometry(0.5, 0.5, 1.7), bodyHex, s * 0.88, 0.95, -0.1));
    g.add(part(new THREE.BoxGeometry(0.1, 0.12, 1.7), trimHex, s * 1.14, 1.17, -0.1));
  }
  // kap mesin belakang
  g.add(part(new THREE.BoxGeometry(1.25, 0.65, 0.9), bodyHex, 0, 1.0, -1.35));
  g.add(part(new THREE.BoxGeometry(1.0, 0.12, 0.7), 0x2d2f38, 0, 1.38, -1.35));
  // jok
  g.add(part(new THREE.BoxGeometry(1.05, 0.28, 1.0), 0x1f2230, 0, 1.2, -0.45));
  g.add(part(new THREE.BoxGeometry(1.1, 0.5, 0.28), 0x1f2230, 0, 1.45, -1.0));
  // setir
  g.add(limb([0, 1.3, 0.35], [0, 1.82, 0.62], 0.07, dark));
  const sw = part(new THREE.TorusGeometry(0.33, 0.065, 5, 10), 0x15151a, 0, 1.9, 0.66); sw.rotation.x = -0.55; g.add(sw);
  // bumper perak (lengkung di depan)
  const bump = part(new THREE.TorusGeometry(0.82, 0.07, 5, 10, Math.PI), silver, 0, 0.62, 1.55); bump.rotation.x = Math.PI / 2; bump.scale.set(1, 1, 1); g.add(bump);
  for (const s of [-1, 1]) g.add(limb([s * 0.7, 0.62, 1.2], [s * 0.78, 0.62, 1.55], 0.07, silver));
  // knalpot (kiri belakang, mencuat ke atas)
  g.add(limb([-0.55, 1.05, -1.5], [-0.62, 2.0, -2.0], 0.13, 0x5f6573));
  cone(g, 0.24, 0.38, 0x3b3f4a, -0.63, 2.15, -2.05, -0.5, 0, 0, 7);
  // roda: depan (bisa berbelok) & belakang (lebih besar)
  for (const s of [-1, 1]) {
    const f = wheel(s * 1.1, 1.05, 0.56, 0.55); g.add(f.steer); wheels.push(f.spin); steers.push(f.steer);
    const r = wheel(s * 1.12, -1.1, 0.66, 0.72); g.add(r.steer); wheels.push(r.spin);
  }
  // meriam kecil di moncong (arah tembak = arah hadap kendaraan)
  const cannon = new THREE.Group(); cannon.position.set(0, 1.02, 1.45);
  const tube = part(new THREE.CylinderGeometry(0.21, 0.24, 1.0, 8), 0x4a4e5c); tube.rotation.x = Math.PI / 2; tube.position.z = 0.25; cannon.add(tube);
  const lip = part(new THREE.CylinderGeometry(0.29, 0.29, 0.16, 8), 0x2a2c36); lip.rotation.x = Math.PI / 2; lip.position.z = 0.72; cannon.add(lip);
  const mouthIn = part(new THREE.CylinderGeometry(0.17, 0.17, 0.02, 8), 0x050505); mouthIn.rotation.x = Math.PI / 2; mouthIn.position.z = 0.81; cannon.add(mouthIn);
  const band = part(new THREE.CylinderGeometry(0.27, 0.27, 0.1, 8), bodyHex); band.rotation.x = Math.PI / 2; band.position.z = -0.1; cannon.add(band);
  g.add(cannon);
  return { group: g, wheels, steers, cannon };
}


// ---------- gabungkan bentuk statis per warna (jauh lebih ringan untuk HP) ----------
// Tiap grup digabung di ruang lokalnya sendiri, jadi grup yang dianimasikan (roda, kepala, ekor, meriam)
// tetap bisa bergerak sendiri.
export function bake(group) {
  const buckets = new Map();
  const meshes = group.children.filter((c) => c.isMesh && c.material && c.material.isMeshLambertMaterial && c.geometry.attributes.position && !c.geometry.index);
  for (const c of meshes) {
    c.updateMatrix();
    const key = c.material.color.getHex();
    let b = buckets.get(key); if (!b) { b = { pos: [], nor: [], mat: c.material }; buckets.set(key, b); }
    const pa = c.geometry.attributes.position, na = c.geometry.attributes.normal;
    const nm = new THREE.Matrix3().getNormalMatrix(c.matrix), v = new THREE.Vector3();
    for (let i = 0; i < pa.count; i++) {
      v.fromBufferAttribute(pa, i).applyMatrix4(c.matrix); b.pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(na, i).applyMatrix3(nm).normalize(); b.nor.push(v.x, v.y, v.z);
    }
    group.remove(c); c.geometry.dispose();
  }
  for (const b of buckets.values()) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
    group.add(new THREE.Mesh(g, b.mat));
  }
  for (const c of group.children) if (c.isGroup) bake(c);
  return group;
}

// ---------- paket lengkap pemain ----------
// team = 'red' | 'blue' | null (null = pakai warna khas karakter, untuk kartu pilihan)
export function buildPlayerRig(animal, team) {
  const teamHex = TEAM_HEX[team] ?? ANIMALS[animal].kart;
  const root = new THREE.Group();
  const body = new THREE.Group();     // dimiringkan mengikuti tanjakan & belokan
  body.rotation.order = 'YXZ';
  const kart = buildKart(teamHex, ANIMALS[animal].kart);
  body.add(kart.group);
  const R = buildRider(animal, teamHex);
  R.g.scale.setScalar(1.25); R.g.position.set(0, -0.45, 0.0);
  const rider = new THREE.Group(); rider.add(R.g);   // rider dipakai untuk miring saat belok
  body.add(rider);
  bake(body);
  root.add(body);
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(2.3, 14), basic(0x000000, { transparent: true, opacity: 0.26, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.06; root.add(shadow);
  const ring = new THREE.Mesh(new THREE.RingGeometry(2.7, 3.2, 24), basic(teamHex, { transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.1; root.add(ring);
  return { root, body, wheels: kart.wheels, steers: kart.steers, cannon: kart.cannon, rider, head: R.head, tail: R.tail, ring, shadow };
}

// ---------- bola meriam ----------
const ballGeoCache = new Map();
export function buildBall(team, r = 0.85) {
  let geo = ballGeoCache.get(team);
  if (!geo) {
    geo = flat(new THREE.IcosahedronGeometry(1, 1));
    const n = geo.attributes.position.count / 3;
    const col = new Float32Array(n * 9);
    const c = new THREE.Color();
    const tc = team === 0 ? TEAM_HEX.red : TEAM_HEX.blue;
    for (let f = 0; f < n; f++) {
      c.set(f % 5 === 0 ? tc : (f % 3 === 0 ? 0x666b80 : 0x2c2e3a));
      for (let k = 0; k < 3; k++) { col[f * 9 + k * 3] = c.r; col[f * 9 + k * 3 + 1] = c.g; col[f * 9 + k * 3 + 2] = c.b; }
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    ballGeoCache.set(team, geo);
  }
  const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  m.scale.setScalar(r);
  return m;
}

// ---------- label nama + nyawa ----------
function heart(ctx, cx, cy, s, fill) {
  ctx.beginPath();
  ctx.moveTo(cx, cy + s * 0.55);
  ctx.bezierCurveTo(cx - s * 1.2, cy - s * 0.1, cx - s * 0.55, cy - s * 0.95, cx, cy - s * 0.35);
  ctx.bezierCurveTo(cx + s * 0.55, cy - s * 0.95, cx + s * 1.2, cy - s * 0.1, cx, cy + s * 0.55);
  ctx.fillStyle = fill; ctx.fill();
}
export function makeLabel(scaleW = 6.4) {
  const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 96;
  const tex = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sprite.scale.set(scaleW, scaleW * 96 / 256, 1);
  sprite.renderOrder = 20;
  return { sprite, canvas, tex, key: '' };
}
export function drawLabel(L, name, hp, maxHp, teamHex, note) {
  const key = name + '|' + hp + '|' + (note || '');
  if (L.key === key) return;
  L.key = key;
  const ctx = L.canvas.getContext('2d');
  ctx.clearRect(0, 0, 256, 96);
  const col = '#' + teamHex.toString(16).padStart(6, '0');
  ctx.fillStyle = 'rgba(15,20,35,0.72)';
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(6, 6, 244, 84, 22) : ctx.rect(6, 6, 244, 84); ctx.fill();
  ctx.lineWidth = 5; ctx.strokeStyle = col; ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 30px "Trebuchet MS", "Segoe UI", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(name, 128, 34, 220);
  if (note) { ctx.font = 'bold 22px "Trebuchet MS", sans-serif'; ctx.fillStyle = '#ffe14d'; ctx.fillText(note, 128, 68, 220); }
  else for (let i = 0; i < maxHp; i++) heart(ctx, 128 + (i - (maxHp - 1) / 2) * 38, 68, 13, i < hp ? '#ff3d5a' : '#4a4f66');
  L.tex.needsUpdate = true;
}
export function makeTextSprite(text, color = '#ffffff', w = 4, bg = 'rgba(15,20,35,0.7)') {
  const canvas = document.createElement('canvas'); canvas.width = 192; canvas.height = 96;
  const tex = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sprite.scale.set(w, w / 2, 1); sprite.renderOrder = 15;
  const L = { sprite, canvas, tex, text: null, color, bg };
  setTextSprite(L, text);
  return L;
}
export function setTextSprite(L, text) {
  if (L.text === text) return; L.text = text;
  const ctx = L.canvas.getContext('2d'); ctx.clearRect(0, 0, 192, 96);
  ctx.fillStyle = L.bg; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(10, 18, 172, 60, 18) : ctx.rect(10, 18, 172, 60); ctx.fill();
  ctx.fillStyle = L.color; ctx.font = 'bold 40px "Trebuchet MS", "Segoe UI", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, 96, 50, 164);
  L.tex.needsUpdate = true;
}

// ---------- gambar kecil untuk kartu pilihan karakter ----------
export function renderThumbnails(size = 200) {
  const out = {};
  let r;
  try {
    r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  } catch (e) { return out; }
  r.setSize(size, size, false);
  r.setPixelRatio(1);
  r.setClearColor(0x000000, 0);
  const sc = new THREE.Scene();
  sc.add(new THREE.HemisphereLight(0xffffff, 0x8890a8, 2.3));
  const dl = new THREE.DirectionalLight(0xffffff, 1.9); dl.position.set(-3, 7, 6); sc.add(dl);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
  cam.position.set(6.4, 5.4, 8.6); cam.lookAt(0, 1.75, -0.1);
  for (const a of ANIMAL_LIST) {
    const rig = buildPlayerRig(a, null);
    rig.root.rotation.y = 0.5;
    rig.ring.visible = false; rig.shadow.visible = false;
    sc.add(rig.root);
    r.render(sc, cam);
    try { out[a] = r.domElement.toDataURL('image/png'); } catch (e) { /* abaikan */ }
    sc.remove(rig.root);
  }
  r.dispose();
  if (r.forceContextLoss) r.forceContextLoss();
  return out;
}
