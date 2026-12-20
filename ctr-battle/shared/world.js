// =====================================================================
//  world.js  —  DUNIA GAME (peta, ketinggian, tabrakan, gerak kendaraan)
//  File ini dipakai oleh SERVER dan oleh BROWSER supaya keduanya
//  menghitung gerakan dengan cara yang persis sama.
//  Data peta dibuat dari gambar peta final yang kamu kirim
//  (satuan di data = piksel gambar; 1 piksel = PX meter).
//
//  REVISI: arena diperbesar 2x (PX 0,25 -> 0,5), kendaraan sekarang
//  dikemudikan seperti mobil/kart (gas, rem, belok kiri-kanan).
// =====================================================================

export const PX = 0.5;             // 1 piksel gambar = 0,5 meter di dunia game (dulu 0,25)
export const WORLD_W = 530 * PX;   // lebar seluruh arena (meter)
export const WORLD_H = 705 * PX;   // panjang seluruh arena (meter)
export const DT = 1 / 30;          // 1 langkah simulasi = 1/30 detik

// ---------- Kendaraan ----------
export const PLAYER_R = 1.4;       // jari-jari tabrakan kendaraan (meter)
export const MAX_SPEED = 22;       // kecepatan maju maksimal (m/detik)
export const REVERSE_SPEED = 9;    // kecepatan mundur maksimal
export const ACCEL = 16;           // percepatan saat gas
export const BRAKE = 36;           // pengereman
export const DRAG = 10;            // perlambatan alami saat gas dilepas
export const TURN_LOW = 2.6;       // kecepatan belok (rad/detik) saat pelan
export const TURN_HIGH = 1.5;      // kecepatan belok (rad/detik) saat ngebut
export const STEER_RESP = 10;      // kehalusan stir (makin besar makin responsif)
export const KNOCK_DECAY = 4.5;    // seberapa cepat dorongan benturan mereda
export const ENTER_R = 6.5;        // jarak maksimal ke pintu agar bisa masuk (meter)
export const BUILDING_HEIGHT = 9;  // tinggi gedung (meter), disesuaikan dengan arena yang lebih besar

// ---------- Wilayah (poligon, piksel). level = ketinggian (meter) ----------
export const AREAS = [
  { id: 'gray',   name: 'Abu-abu', color: '#bcbec0', level: 3, poly: [[38.5,13.5],[203,13.5],[203,650.5],[38.5,650.5]] },
  { id: 'orange', name: 'Oranye',  color: '#f58220', level: 2, poly: [[203,138],[330,138],[330,650.5],[203,650.5]] },
  { id: 'green',  name: 'Hijau',   color: '#00a651', level: 1, poly: [[330,138],[366,138],[431.5,285],[431.5,650.5],[330,650.5]] },
  { id: 'blue',   name: 'Biru',    color: '#00aeef', level: 0, poly: [[431.5,285],[503,491],[515,590],[519,698],[431.5,698]] },
];
const AREA_RIGHT = [203, 330, 431.5];   // batas kanan abu-abu, oranye, hijau (piksel)

// ---------- Tanjakan (kotak kuning): turun ke kanan (timur), panjang RAMP_LEN piksel ----------
const RAMP_LEN = 14;
const RAMP_DEF = [
  // xb = garis tebing, y0..y1 = lebar tanjakan, hi/lo = ketinggian atas/bawah
  { id: 'R1',  xb: 203,   y0: 140, y1: 164, hi: 3, lo: 2 },
  { id: 'R2',  xb: 203,   y0: 223, y1: 247, hi: 3, lo: 2 },
  { id: 'R3',  xb: 203,   y0: 363, y1: 423, hi: 3, lo: 2 },
  { id: 'R4',  xb: 203,   y0: 623, y1: 648, hi: 3, lo: 2 },
  { id: 'R5',  xb: 330,   y0: 196, y1: 221, hi: 2, lo: 1 },
  { id: 'R6',  xb: 330,   y0: 256, y1: 280, hi: 2, lo: 1 },
  { id: 'R7',  xb: 330,   y0: 394, y1: 419, hi: 2, lo: 1 },
  { id: 'R8',  xb: 330,   y0: 625, y1: 649, hi: 2, lo: 1 },
  { id: 'R9',  xb: 431.5, y0: 486, y1: 510, hi: 1, lo: 0 },
  { id: 'R10', xb: 431.5, y0: 626, y1: 650, hi: 1, lo: 0 },
];
export const RAMPS = RAMP_DEF.map(r => ({
  id: r.id, hi: r.hi, lo: r.lo,
  x0: r.xb * PX, x1: (r.xb + RAMP_LEN) * PX, z0: r.y0 * PX, z1: r.y1 * PX,
}));

// ---------- Gedung (kotak putih) & pintu (kotak hitam) ----------
// cx,cy = pusat; hx,hy = setengah ukuran; ux,uy = arah sumbu-x gedung (untuk gedung miring)
const BUILDINGS_PX = [
  {id:'A1',area:0,cx:94.9,cy:68.9,hx:14.5,hy:51.6,ux:0.9144,uy:0.4047,doors:[{x:94.8,y:33.2,nx:-0.914,ny:-0.405},{x:68.1,y:93.7,nx:-0.914,ny:-0.405}]},
  {id:'A2',area:0,cx:131.6,cy:100.9,hx:11.2,hy:40.1,ux:0.9138,uy:0.4061,doors:[{x:128.2,y:80.9,nx:-0.914,ny:-0.406},{x:112.4,y:116.6,nx:-0.914,ny:-0.406}]},
  {id:'A3',area:0,cx:158.2,cy:186.8,hx:28.9,hy:33.5,ux:0.7071,uy:-0.7071,doors:[]},
  {id:'A4',area:0,cx:92.0,cy:279.5,hx:23.0,hy:49.5,ux:1.0000,uy:0.0000,doors:[{x:115.0,y:239.9,nx:1.000,ny:0.000},{x:115.0,y:272.0,nx:1.000,ny:0.000},{x:115.0,y:307.1,nx:1.000,ny:0.000}]},
  {id:'A5',area:0,cx:173.5,cy:286.0,hx:22.5,hy:32.0,ux:1.0000,uy:0.0000,doors:[{x:151.0,y:267.1,nx:-1.000,ny:0.000},{x:151.0,y:298.5,nx:-1.000,ny:0.000}]},
  {id:'A6',area:0,cx:91.5,cy:378.5,hx:22.5,hy:26.5,ux:1.0000,uy:0.0000,doors:[{x:114.0,y:369.0,nx:1.000,ny:0.000}]},
  {id:'O1',area:1,cx:276.0,cy:167.5,hx:51.0,hy:15.5,ux:1.0000,uy:0.0000,doors:[{x:257.0,y:183.0,nx:0.000,ny:1.000},{x:297.0,y:183.0,nx:0.000,ny:1.000}]},
  {id:'O2',area:1,cx:278.5,cy:216.0,hx:37.5,hy:22.0,ux:1.0000,uy:0.0000,doors:[{x:262.5,y:238.0,nx:0.000,ny:1.000},{x:296.5,y:238.0,nx:0.000,ny:1.000}]},
  {id:'O3',area:1,cx:240.0,cy:303.5,hx:20.0,hy:52.5,ux:1.0000,uy:0.0000,doors:[{x:220.0,y:265.5,nx:-1.000,ny:0.000},{x:220.0,y:300.5,nx:-1.000,ny:0.000},{x:220.0,y:340.9,nx:-1.000,ny:0.000}]},
  {id:'O4',area:1,cx:264.5,cy:450.5,hx:54.5,hy:22.5,ux:1.0000,uy:0.0000,doors:[{x:218.0,y:428.0,nx:0.000,ny:-1.000},{x:245.6,y:428.0,nx:0.000,ny:-1.000},{x:274.5,y:428.0,nx:0.000,ny:-1.000},{x:302.6,y:428.0,nx:0.000,ny:-1.000}]},
  {id:'O5',area:1,cx:218.5,cy:512.5,hx:9.5,hy:18.5,ux:1.0000,uy:0.0000,doors:[{x:217.0,y:494.0,nx:0.000,ny:-1.000}]},
  {id:'O6',area:1,cx:246.0,cy:516.0,hx:11.0,hy:22.0,ux:1.0000,uy:0.0000,doors:[{x:245.5,y:494.0,nx:0.000,ny:-1.000}]},
  {id:'O7',area:1,cx:293.0,cy:544.0,hx:20.5,hy:59.0,ux:1.0000,uy:0.0000,doors:[{x:272.5,y:509.2,nx:-1.000,ny:0.000},{x:272.5,y:549.2,nx:-1.000,ny:0.000},{x:272.5,y:590.8,nx:-1.000,ny:0.000}]},
  {id:'H1',area:2,cx:358.6,cy:172.5,hx:15.0,hy:28.1,ux:0.9087,uy:-0.4175,doors:[{x:342.6,y:173.6,nx:-0.909,ny:0.417}]},
  {id:'H2',area:2,cx:364.8,cy:248.1,hx:27.3,hy:14.7,ux:0.7809,uy:0.6247,doors:[{x:343.8,y:250.1,nx:-0.625,ny:0.781},{x:369.8,y:270.9,nx:-0.625,ny:0.781}]},
  {id:'H3',area:2,cx:409.0,cy:320.5,hx:17.0,hy:35.5,ux:1.0000,uy:0.0000,doors:[{x:392.0,y:300.6,nx:-1.000,ny:0.000},{x:392.0,y:342.5,nx:-1.000,ny:0.000}]},
  {id:'H4',area:2,cx:348.0,cy:337.5,hx:16.0,hy:53.5,ux:1.0000,uy:0.0000,doors:[{x:332.0,y:306.4,nx:-1.000,ny:0.000},{x:332.0,y:336.4,nx:-1.000,ny:0.000},{x:332.0,y:376.0,nx:-1.000,ny:0.000}]},
  {id:'H5',area:2,cx:411.0,cy:430.5,hx:19.0,hy:49.5,ux:1.0000,uy:0.0000,doors:[{x:392.0,y:397.5,nx:-1.000,ny:0.000},{x:392.0,y:429.0,nx:-1.000,ny:0.000},{x:392.0,y:465.5,nx:-1.000,ny:0.000}]},
  {id:'H6',area:2,cx:347.5,cy:476.5,hx:15.5,hy:52.5,ux:1.0000,uy:0.0000,doors:[{x:332.0,y:427.6,nx:-1.000,ny:0.000},{x:332.0,y:468.0,nx:-1.000,ny:0.000},{x:332.0,y:509.5,nx:-1.000,ny:0.000}]},
  {id:'H7',area:2,cx:348.0,cy:559.5,hx:16.0,hy:20.5,ux:1.0000,uy:0.0000,doors:[{x:345.8,y:539.0,nx:0.000,ny:-1.000}]},
  {id:'H8',area:2,cx:410.5,cy:568.5,hx:18.5,hy:55.5,ux:1.0000,uy:0.0000,doors:[{x:392.0,y:525.1,nx:-1.000,ny:0.000},{x:392.0,y:555.5,nx:-1.000,ny:0.000},{x:392.0,y:592.5,nx:-1.000,ny:0.000}]},
  {id:'H9',area:2,cx:350.5,cy:599.5,hx:12.5,hy:17.5,ux:1.0000,uy:0.0000,doors:[{x:338.0,y:598.5,nx:-1.000,ny:0.000}]},
  {id:'B1',area:3,cx:477.5,cy:542.5,hx:15.5,hy:41.5,ux:1.0000,uy:0.0000,doors:[{x:462.0,y:520.0,nx:-1.000,ny:0.000},{x:462.0,y:556.0,nx:-1.000,ny:0.000}]},
  {id:'B2',area:3,cx:477.0,cy:636.5,hx:15.0,hy:41.5,ux:1.0000,uy:0.0000,doors:[{x:462.0,y:617.0,nx:-1.000,ny:0.000},{x:462.0,y:656.8,nx:-1.000,ny:0.000}]}
];

const AREA_NAMES = ['Abu-abu', 'Oranye', 'Hijau', 'Biru'];
export const BUILDINGS = BUILDINGS_PX.map(b => ({
  id: b.id,
  name: 'Gedung ' + b.id + ' (' + AREA_NAMES[b.area] + ')',
  area: b.area,
  level: AREAS[b.area].level,
  x: b.cx * PX, z: b.cy * PX, hx: b.hx * PX, hz: b.hy * PX,
  ux: b.ux, uz: b.uy,                     // sumbu lokal x (dunia)
  doors: b.doors,
}));

// Daftar pintu datar. id pintu = nomor urut.
export const DOORS = [];
for (const b of BUILDINGS) {
  b.doors = b.doors.map(d => {
    const door = { id: DOORS.length, building: b.id, level: b.level, x: d.x * PX, z: d.y * PX, nx: d.nx, nz: d.ny, ex: 0, ez: 0 };
    DOORS.push(door);
    return door;
  });
}
export const ROOMS = BUILDINGS.map(b => ({ id: b.id, name: b.name, doors: b.doors.length }));

// ---------- Titik awal tim (piksel -> meter) ----------
// Merah: baris di area abu-abu bawah, menghadap timur (ke tanjakan R4).
// Biru: kolom di lorong biru, menghadap utara (ke tanjakan R9).
export const SPAWNS = {
  red:  [[60, 636], [100, 636], [140, 636]].map(([x, y]) => ({ x: x * PX, z: y * PX, h: Math.PI / 2 })),
  blue: [[447, 540], [447, 578], [447, 616]].map(([x, y]) => ({ x: x * PX, z: y * PX, h: Math.PI })),
};

// ---------- Dinding / tebing (garis) ----------
export const WALLS = [];
function wall(ax, ay, bx, by) { WALLS.push({ ax: ax * PX, az: ay * PX, bx: bx * PX, bz: by * PX }); }
// garis tegak lurus x = xb dari ya..yb dengan celah (tanjakan)
function cliff(xb, ya, yb, gaps) {
  const g = gaps.slice().sort((p, q) => p[0] - q[0]);
  let cur = ya;
  for (const [g0, g1] of g) { if (g0 > cur) wall(xb, cur, xb, g0); cur = Math.max(cur, g1); }
  if (cur < yb) wall(xb, cur, xb, yb);
}
// batas luar
wall(38.5, 13.5, 203, 13.5);      // abu-abu atas
wall(38.5, 13.5, 38.5, 650.5);    // abu-abu kiri
wall(38.5, 650.5, 330, 650.5);    // bawah abu-abu + oranye
wall(203, 13.5, 203, 138);        // abu-abu kanan (atas oranye)
wall(203, 138, 330, 138);         // oranye atas
wall(330, 138, 366, 138);         // hijau atas
wall(366, 138, 431.5, 285);       // hijau miring
wall(330, 650.5, 431.5, 650.5);   // hijau bawah
wall(431.5, 285, 503, 491);       // biru miring
wall(503, 491, 515, 590);         // biru kanan
wall(515, 590, 519, 698);
wall(519, 698, 431.5, 698);       // biru bawah
wall(431.5, 650.5, 431.5, 698);   // biru kiri bawah (luar)
export const OUTER_WALLS = WALLS.slice();   // dinding batas luar (untuk pagar visual)
// tebing antar wilayah (dengan celah tanjakan)
const gapsOf = xb => RAMP_DEF.filter(r => r.xb === xb).map(r => [r.y0, r.y1]);
cliff(203, 138, 650.5, gapsOf(203));
cliff(330, 138, 650.5, gapsOf(330));
cliff(431.5, 285, 650.5, gapsOf(431.5));

// ---------- Ketinggian tanah ----------
export function groundHeight(x, z) {
  for (const r of RAMPS) {
    if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) {
      return r.hi + (r.lo - r.hi) * ((x - r.x0) / (r.x1 - r.x0));
    }
  }
  const px = x / PX;
  if (px < AREA_RIGHT[0]) return 3;
  if (px < AREA_RIGHT[1]) return 2;
  if (px < AREA_RIGHT[2]) return 1;
  return 0;
}

// ---------- Tabrakan ----------
// dorong lingkaran (p.x,p.z) keluar dari titik terdekat; hapus kecepatan yang menabrak
function pushOut(p, nx, nz, pen) {
  p.x += nx * pen; p.z += nz * pen;
  const vn = (p.vx || 0) * nx + (p.vz || 0) * nz;
  if (vn < 0) { p.vx -= vn * nx; p.vz -= vn * nz; }
}
function circleSegment(p, w, r) {
  const sx = w.bx - w.ax, sz = w.bz - w.az;
  const l2 = sx * sx + sz * sz;
  let t = ((p.x - w.ax) * sx + (p.z - w.az) * sz) / l2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const cx = w.ax + sx * t, cz = w.az + sz * t;
  let dx = p.x - cx, dz = p.z - cz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= r * r) return false;
  let d = Math.sqrt(d2);
  if (d < 1e-6) { // tepat di garis: dorong tegak lurus
    const len = Math.sqrt(l2); dx = -sz / len; dz = sx / len; d = 0;
  } else { dx /= d; dz /= d; }
  pushOut(p, dx, dz, r - d);
  return true;
}
function circleBox(p, b, r) {
  const dx = p.x - b.x, dz = p.z - b.z;
  const lx = dx * b.ux + dz * b.uz;
  const lz = -dx * b.uz + dz * b.ux;
  const qx = Math.max(-b.hx, Math.min(b.hx, lx));
  const qz = Math.max(-b.hz, Math.min(b.hz, lz));
  let ex = lx - qx, ez = lz - qz;
  const d2 = ex * ex + ez * ez;
  if (d2 >= r * r) return false;
  let nlx, nlz, pen;
  if (d2 > 1e-9) {
    const d = Math.sqrt(d2); nlx = ex / d; nlz = ez / d; pen = r - d;
  } else { // pusat ada di dalam kotak: keluar lewat sisi terdekat
    const px = b.hx - Math.abs(lx), pz = b.hz - Math.abs(lz);
    if (px < pz) { nlx = lx >= 0 ? 1 : -1; nlz = 0; pen = px + r; }
    else { nlx = 0; nlz = lz >= 0 ? 1 : -1; pen = pz + r; }
  }
  // normal lokal -> dunia
  const nx = nlx * b.ux - nlz * b.uz;
  const nz = nlx * b.uz + nlz * b.ux;
  pushOut(p, nx, nz, pen);
  return true;
}
export function resolveCollisions(p, r = PLAYER_R) {
  for (let it = 0; it < 3; it++) {
    let hit = false;
    for (const w of WALLS) if (circleSegment(p, w, r)) hit = true;
    for (const b of BUILDINGS) if (circleBox(p, b, r)) hit = true;
    if (!hit) break;
  }
}
// apakah titik bebas dari dinding & gedung (untuk uji peta / titik keluar pintu)
export function isFree(x, z, r = PLAYER_R) {
  const p = { x, z, vx: 0, vz: 0 };
  for (const w of WALLS) if (circleSegment(p, w, r)) return false;
  for (const b of BUILDINGS) if (circleBox(p, b, r)) return false;
  return true;
}
// apakah titik menabrak gedung
export function hitsBuilding(x, z, pad = 0) {
  for (const b of BUILDINGS) {
    const dx = x - b.x, dz = z - b.z;
    const lx = dx * b.ux + dz * b.uz, lz = -dx * b.uz + dz * b.ux;
    if (Math.abs(lx) <= b.hx + pad && Math.abs(lz) <= b.hz + pad) return true;
  }
  return false;
}

// ---------- Tabrakan jalur bola meriam (garis dari a ke b, bola berjari-jari r) ----------
function pointSegDist(px, pz, ax, az, bx, bz) {
  const sx = bx - ax, sz = bz - az, l2 = sx * sx + sz * sz;
  let t = l2 > 0 ? ((px - ax) * sx + (pz - az) * sz) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(px - (ax + sx * t), pz - (az + sz * t));
}
function segCross(ax, az, bx, bz, cx, cz, dx, dz) {
  const d1x = bx - ax, d1z = bz - az, d2x = dx - cx, d2z = dz - cz;
  const den = d1x * d2z - d1z * d2x; if (Math.abs(den) < 1e-12) return false;
  const t = ((cx - ax) * d2z - (cz - az) * d2x) / den, u = ((cx - ax) * d1z - (cz - az) * d1x) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}
// jarak terdekat antara dua ruas garis (0 jika berpotongan)
export function segSegDist(ax, az, bx, bz, cx, cz, dx, dz) {
  if (segCross(ax, az, bx, bz, cx, cz, dx, dz)) return 0;
  return Math.min(pointSegDist(ax, az, cx, cz, dx, dz), pointSegDist(bx, bz, cx, cz, dx, dz),
    pointSegDist(cx, cz, ax, az, bx, bz), pointSegDist(dx, dz, ax, az, bx, bz));
}
// apakah ruas garis a->b (dengan ketebalan r) mengenai gedung (kotak miring)
function segHitsBox(ax, az, bx, bz, b, r) {
  const hx = b.hx + r, hz = b.hz + r;
  const ax0 = ax - b.x, az0 = az - b.z, bx0 = bx - b.x, bz0 = bz - b.z;
  const lax = ax0 * b.ux + az0 * b.uz, laz = -ax0 * b.uz + az0 * b.ux;
  const lbx = bx0 * b.ux + bz0 * b.uz, lbz = -bx0 * b.uz + bz0 * b.ux;
  let t0 = 0, t1 = 1; const dx = lbx - lax, dz = lbz - laz;
  for (const [p, q, h] of [[lax, dx, hx], [laz, dz, hz]]) {
    if (Math.abs(q) < 1e-12) { if (Math.abs(p) > h) return false; continue; }
    let u0 = (-h - p) / q, u1 = (h - p) / q; if (u0 > u1) { const t = u0; u0 = u1; u1 = t; }
    t0 = Math.max(t0, u0); t1 = Math.min(t1, u1); if (t0 > t1) return false;
  }
  return true;
}
// true jika jalur bola menabrak dinding/tebing/gedung
export function pathBlocked(ax, az, bx, bz, r = 0.85) {
  for (const w of WALLS) if (segSegDist(ax, az, bx, bz, w.ax, w.az, w.bx, w.bz) <= r) return true;
  for (const b of BUILDINGS) if (segHitsBox(ax, az, bx, bz, b, r)) return true;
  return false;
}
export { pointSegDist };

// ---------- Gerak kendaraan (dipakai server & prediksi di browser) ----------
// Keadaan kendaraan p: x, z (posisi), h (arah hadap; depan = (sin h, cos h)),
// sp (kecepatan maju, negatif = mundur), st (stir yang sudah dihaluskan),
// kx, kz (dorongan benturan yang meredup), vx, vz (sementara, untuk tabrakan).
export function wrapAngle(a) { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; }
export function resetState(p, x, z, h) {
  p.x = x; p.z = z; p.h = h; p.sp = 0; p.st = 0; p.kx = 0; p.kz = 0; p.vx = 0; p.vz = 0; return p;
}
// th = gas (-1 mundur .. 1 maju), st = stir (-1 kiri .. 1 kanan)
// ---------- tabrakan antar kendaraan (dipakai server; browser memakainya untuk dirinya sendiri) ----------
export const VEH_R = 1.7;                 // tiap kendaraan = lingkaran jari-jari 1,7 m; kendaraan tidak bisa saling menembus
// Dorong dua kendaraan agar tidak tumpang-tindih, lalu pantulkan sedikit (lenting). wa/wb = porsi
// dorongan (0..1) untuk a dan b. Mengembalikan null bila tidak bersentuhan, atau {x,z,power}.
export function collidePair(a, b, wa = 0.5, wb = 0.5) {
  const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), min = VEH_R * 2;
  if (d >= min) return null;
  const nx = d > 1e-4 ? dx / d : Math.sin(a.h), nz = d > 1e-4 ? dz / d : Math.cos(a.h);
  const depth = Math.min(min - d, 1.2);
  a.x -= nx * depth * wa; a.z -= nz * depth * wa; b.x += nx * depth * wb; b.z += nz * depth * wb;
  const vax = Math.sin(a.h) * a.sp + a.kx, vaz = Math.cos(a.h) * a.sp + a.kz;
  const vbx = Math.sin(b.h) * b.sp + b.kx, vbz = Math.cos(b.h) * b.sp + b.kz;
  const closing = (vax - vbx) * nx + (vaz - vbz) * nz;           // >0 = saling mendekat
  let power = 0;
  if (closing > 0) {
    power = closing; const j = closing * 0.6;
    a.kx -= nx * j * wa * 2; a.kz -= nz * j * wa * 2; b.kx += nx * j * wb * 2; b.kz += nz * j * wb * 2;
    if (wa > 0) a.sp *= 0.8;
    if (wb > 0) b.sp *= 0.8;
  }
  if (wa > 0) resolveCollisions(a);
  if (wb > 0) resolveCollisions(b);
  return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, power, nx, nz };
}

export function stepPlayer(p, th, st, dt = DT) {
  th = th > 1 ? 1 : th < -1 ? -1 : (th || 0);
  st = st > 1 ? 1 : st < -1 ? -1 : (st || 0);
  p.st += (st - p.st) * Math.min(1, STEER_RESP * dt);

  // --- kecepatan maju ---
  if (th > 0.02) {
    if (p.sp < 0) p.sp = Math.min(0, p.sp + BRAKE * dt);
    else {
      const target = MAX_SPEED * th;
      if (p.sp < target) p.sp = Math.min(target, p.sp + ACCEL * (1 - 0.5 * p.sp / MAX_SPEED) * dt);
      else p.sp = Math.max(target, p.sp - DRAG * dt);
    }
  } else if (th < -0.02) {
    if (p.sp > 0) p.sp = Math.max(0, p.sp - BRAKE * dt);
    else p.sp = Math.max(-REVERSE_SPEED * -th, p.sp - ACCEL * 0.7 * dt);
  } else {
    if (p.sp > 0) p.sp = Math.max(0, p.sp - DRAG * dt);
    else if (p.sp < 0) p.sp = Math.min(0, p.sp + DRAG * dt);
  }

  // --- belok: makin cepat makin lebar, diam = tidak bisa belok ---
  const ratio = Math.min(1, Math.abs(p.sp) / MAX_SPEED);
  const turn = (TURN_LOW + (TURN_HIGH - TURN_LOW) * ratio) * Math.min(1, Math.abs(p.sp) / 4);
  p.h = wrapAngle(p.h - p.st * turn * (p.sp >= 0 ? 1 : -1) * dt);

  // --- gerak + tabrakan ---
  const fx = Math.sin(p.h), fz = Math.cos(p.h);
  p.vx = fx * p.sp + p.kx; p.vz = fz * p.sp + p.kz;
  p.x += p.vx * dt; p.z += p.vz * dt;
  const v0x = p.vx, v0z = p.vz;
  resolveCollisions(p);
  if (p.vx !== v0x || p.vz !== v0z) {
    // menabrak: kecepatan yang tersisa searah dinding (menyerempet = tetap meluncur,
    // menabrak lurus = berhenti). Arah hadap pelan-pelan ikut sejajar dengan dinding.
    const sp1 = Math.hypot(p.vx, p.vz);
    const dir = p.sp >= 0 ? 1 : -1;
    p.sp = dir * sp1; p.kx = 0; p.kz = 0;
    if (sp1 > 1) {
      const target = Math.atan2(p.vx, p.vz) + (dir < 0 ? Math.PI : 0);
      p.h = wrapAngle(p.h + wrapAngle(target - p.h) * Math.min(1, 10 * dt));
    }
  } else {
    const kd = Math.exp(-KNOCK_DECAY * dt);
    p.kx *= kd; p.kz *= kd;
  }
}

// ---------- Cari pintu terdekat yang boleh dimasuki ----------
export function nearestDoor(x, z, activeIds) {
  let best = null, bd = ENTER_R;
  for (const id of activeIds) {
    const d = DOORS[id];
    const dist = Math.hypot(d.x - x, d.z - z);
    if (dist <= bd) { bd = dist; best = d; }
  }
  return best;
}

// ---------- Titik keluar pintu (dicari otomatis agar tidak menempel dinding) ----------
for (const d of DOORS) {
  let found = null;
  outer:
  for (let dist = 3.2; dist <= 16 && !found; dist += 0.5) {
    for (const lat of [0, 2, -2, 4, -4, 6, -6]) {
      const x = d.x + d.nx * dist - d.nz * lat, z = d.z + d.nz * dist + d.nx * lat;
      if (isFree(x, z, PLAYER_R + 0.1)) { found = { x, z }; break outer; }
    }
  }
  if (!found) { // cari ke segala arah
    for (let rad = 3; rad <= 16 && !found; rad += 1) {
      for (let a = 0; a < 16; a++) {
        const x = d.x + Math.cos(a * Math.PI / 8) * rad, z = d.z + Math.sin(a * Math.PI / 8) * rad;
        if (isFree(x, z, PLAYER_R + 0.1)) { found = { x, z }; break; }
      }
    }
  }
  d.ex = found ? found.x : d.x; d.ez = found ? found.z : d.z;
}
