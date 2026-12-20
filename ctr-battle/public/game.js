// =====================================================================
//  game.js — bagian game yang berjalan di browser pemain:
//  gambar 3D (kamera belakang kendaraan), kontrol (laptop & HP), tampilan
//  menu/lobi/kuis, dan komunikasi dengan server.
//  Server adalah "wasit" (semua hitungan penting ada di server). Browser
//  hanya mengirim masukan kemudi (gas & stir) dan menampilkan hasilnya.
// =====================================================================
import * as THREE from 'three';
import * as W from '/shared/world.js';
import { ANIMALS, ANIMAL_LIST, TEAM_HEX, lam, flat, part, bake, buildPlayerRig, buildBall,
  makeLabel, drawLabel, makeTextSprite, setTextSprite, renderThumbnails } from './models.js';
import { initAudio, sfx, volByDist, setMuted, isMuted, setMusic, isMusicOn } from './audio.js';

const $ = (id) => document.getElementById(id);
const isTouch = (window.matchMedia && matchMedia('(pointer: coarse)').matches) || 'ontouchstart' in window;
const TAU = Math.PI * 2;
const wrap = (a) => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* abaikan */ } };
const ssGet = (k) => { try { return sessionStorage.getItem(k); } catch (e) { return null; } };
const ssSet = (k, v) => { try { if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch (e) { /* abaikan */ } };
const hex = (n) => '#' + n.toString(16).padStart(6, '0');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const damp = (dt, rate) => 1 - Math.exp(-dt * rate);            // pelembutan yang tidak tergantung frame-rate

const CX = W.WORLD_W / 2, CZ = W.WORLD_H / 2;

// =====================================================================
//  1. RENDERER, ADEGAN, KAMERA
// =====================================================================
const canvas = $('gl');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: !isTouch, powerPreference: 'high-performance' });
} catch (e) {
  $('boot').innerHTML = 'Browsermu tidak mendukung WebGL (grafik 3D).<br><small style="font-weight:600;color:#aab3e0">Coba Chrome / Edge / Safari terbaru.</small>';
  throw e;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isTouch ? 1.75 : 2));
const scene = new THREE.Scene();
const SKY = 0x8fd8ff;
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, 260, 760);
const camera = new THREE.PerspectiveCamera(62, 1, 0.5, 1400);
scene.add(new THREE.HemisphereLight(0xffffff, 0x7d8aa6, 2.3));
const sun = new THREE.DirectionalLight(0xffffff, 1.7); sun.position.set(-60, 120, 40); scene.add(sun);

// kamera belakang kendaraan (chase camera)
const CAMCFG = { dist: 9.5, height: 4.7, look: 11, lookH: 1.7, fovLand: 62, fovPort: 76, lag: 7 };
const cam = { h: 0, gy: 0, dist: CAMCFG.dist, x: CX, z: CZ, fov: 62, shake: 0, shakeT: 0, init: false, orbit: 0,
  yaw: 0, pitch: 0, lastLook: -99, zoom: 1.5, zoomS: 1.5 };      // yaw/pitch = putaran kamera oleh pemain; zoom = pengali jarak pandang
const ZOOM_MIN = 0.6, ZOOM_MAX = 4.2;
try { const z = parseFloat(localStorage.getItem('ctr_zoom')); if (z >= ZOOM_MIN && z <= ZOOM_MAX) cam.zoom = cam.zoomS = z; } catch (e) { /* abaikan */ }
function setZoom(z) { cam.zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z)); try { localStorage.setItem('ctr_zoom', cam.zoom.toFixed(3)); } catch (e) { /* abaikan */ } }
function lookDelta(dx, dy) {            // dx>0 = pandangan ke kanan; dy>0 = pandangan menunduk (kamera naik)
  cam.yaw = wrap(cam.yaw - dx * 0.0042); cam.pitch = clamp(cam.pitch + dy * 0.0032, -0.22, 1.1); cam.lastLook = performance.now() / 1000;
}
function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  cam.baseFov = (w / h) < 0.85 ? CAMCFG.fovPort : CAMCFG.fovLand;
  camera.fov = cam.baseFov;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', onResize); onResize();

// =====================================================================
//  2. MEMBANGUN DUNIA 3D DARI DATA PETA
// =====================================================================
const worldGroup = new THREE.Group(); scene.add(worldGroup);
const doorViews = [];
const groundH = W.groundHeight;
const ROOF = [0x6c7a89, 0xc2410c, 0x15803d, 0x0369a1];   // atap tiap wilayah (hanya hiasan atap gedung)
const FLOOR = 0xc9d3dc;                                    // WARNA LANTAI (satu warna untuk semua wilayah)
const FLOOR_SIDE = 0x8b97a5;                               // sisi tebing

function insidePoly(x, z, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1], xj = poly[j][0], zj = poly[j][1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}
// garis kisi tipis di lantai: membantu mata merasakan kecepatan saat kamera mengikuti dari belakang
function gridLines(poly, level, color, step = 8, seg = 2) {
  let minx = 1e9, maxx = -1e9, minz = 1e9, maxz = -1e9;
  for (const [x, z] of poly) { minx = Math.min(minx, x); maxx = Math.max(maxx, x); minz = Math.min(minz, z); maxz = Math.max(maxz, z); }
  const pts = [], y = level + 0.04;
  for (let x = Math.ceil(minx / step) * step; x <= maxx; x += step)
    for (let z = minz; z < maxz; z += seg)
      if (insidePoly(x, z + 0.1, poly) && insidePoly(x, z + seg - 0.1, poly)) pts.push(x, y, z, x, y, z + seg);
  for (let z = Math.ceil(minz / step) * step; z <= maxz; z += step)
    for (let x = minx; x < maxx; x += seg)
      if (insidePoly(x + 0.1, z, poly) && insidePoly(x + seg - 0.1, z, poly)) pts.push(x, y, z, x + seg, y, z);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.16 }));
}

const clouds = [];
function buildWorld() {
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(2600, 2600), new THREE.MeshLambertMaterial({ color: 0x2f8fd8 }));
  sea.rotation.x = -Math.PI / 2; sea.position.set(CX, -2.6, CZ); worldGroup.add(sea);

  // wilayah bertingkat — SEMUA lantai satu warna (tinggi berbeda terlihat dari tebing di sisinya)
  const topMat = new THREE.MeshLambertMaterial({ color: FLOOR });
  const sideMat = new THREE.MeshLambertMaterial({ color: FLOOR_SIDE });
  W.AREAS.forEach((a) => {
    const poly = a.poly.map(([x, y]) => [x * W.PX, y * W.PX]);
    const shape = new THREE.Shape();
    poly.forEach(([x, z], k) => { if (k === 0) shape.moveTo(x, -z); else shape.lineTo(x, -z); });
    const geo = new THREE.ExtrudeGeometry(shape, { depth: a.level + 3, bevelEnabled: false, steps: 1 });
    geo.rotateX(-Math.PI / 2); geo.translate(0, -3, 0);
    worldGroup.add(new THREE.Mesh(geo, [topMat, sideMat]));
    worldGroup.add(gridLines(poly, a.level, 0x3a4658));
  });

  // tanjakan kuning
  for (const r of W.RAMPS) {
    const sh = new THREE.Shape();
    sh.moveTo(r.x0, r.lo); sh.lineTo(r.x1, r.lo); sh.lineTo(r.x0, r.hi);
    const g = new THREE.ExtrudeGeometry(sh, { depth: r.z1 - r.z0, bevelEnabled: false });
    g.translate(0, 0, r.z0);
    worldGroup.add(new THREE.Mesh(g, lam(0xffd400)));
    const len = r.x1 - r.x0, ang = -Math.atan((r.hi - r.lo) / len);
    for (const u of [0.15, 0.35, 0.55, 0.75, 0.92]) {
      const s = part(new THREE.BoxGeometry(0.45, 0.08, r.z1 - r.z0 - 0.6), 0x3a3000, r.x0 + u * len, r.hi + (r.lo - r.hi) * u + 0.05, (r.z0 + r.z1) / 2);
      s.rotation.z = ang; worldGroup.add(s);
    }
  }

  // pagar pembatas luar
  for (const w of W.OUTER_WALLS) {
    const dx = w.bx - w.ax, dz = w.bz - w.az, len = Math.hypot(dx, dz);
    const mx = (w.ax + w.bx) / 2, mz = (w.az + w.bz) / 2;
    const fence = part(new THREE.BoxGeometry(len, 1.6, 0.7), 0xff5a5a, mx, groundH(mx, mz) + 0.8, mz);
    fence.rotation.y = -Math.atan2(dz, dx);
    worldGroup.add(fence);
    const top = part(new THREE.BoxGeometry(len, 0.22, 0.85), 0xffffff, mx, groundH(mx, mz) + 1.7, mz);
    top.rotation.y = fence.rotation.y; worldGroup.add(top);
  }

  // gedung
  for (const b of W.BUILDINGS) {
    const g = new THREE.Group();
    g.position.set(b.x, b.level, b.z);
    g.rotation.y = -Math.atan2(b.uz, b.ux);
    const H = W.BUILDING_HEIGHT;
    g.add(part(new THREE.BoxGeometry(b.hx * 2, H, b.hz * 2), 0xf7f5ee, 0, H / 2, 0));
    g.add(part(new THREE.BoxGeometry(b.hx * 2 + 0.08, 0.6, b.hz * 2 + 0.08), ROOF[b.area], 0, H * 0.55, 0));
    g.add(part(new THREE.BoxGeometry(b.hx * 2 + 0.9, 0.7, b.hz * 2 + 0.9), ROOF[b.area], 0, H + 0.35, 0));
    g.add(part(new THREE.BoxGeometry(Math.max(1.4, b.hx * 1.2), 0.9, Math.max(1.4, b.hz * 1.2)), 0xffffff, 0, H + 1.1, 0));
    bake(g); worldGroup.add(g);
    const lab = makeTextSprite(b.id, '#ffffff', 4.4);
    lab.sprite.position.set(b.x, b.level + H + 4, b.z); worldGroup.add(lab.sprite);
  }

  // pintu
  for (const d of W.DOORS) {
    const g = new THREE.Group();
    g.position.set(d.x, d.level, d.z);
    g.rotation.y = Math.atan2(d.nx, d.nz);
    const fr = new THREE.Group(); fr.scale.setScalar(1.35); g.add(fr);
    fr.add(part(new THREE.BoxGeometry(2.5, 3.3, 0.5), 0x3a2e2e, 0, 1.65, 0));
    const panel = new THREE.Mesh(flat(new THREE.BoxGeometry(1.8, 2.8, 0.6)), new THREE.MeshLambertMaterial({ color: 0x151515, emissive: 0x000000 }));
    panel.position.set(0, 1.4, 0); fr.add(panel);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.4, 6, 4), new THREE.MeshBasicMaterial({ color: 0x555555 }));
    lamp.position.set(0, 3.9, 0.2); fr.add(lamp);
    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, 28, 10, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x4dff88, transparent: true, opacity: 0.26, depthWrite: false, side: THREE.DoubleSide }));
    beacon.position.set(0, 14, 1.2); beacon.visible = false; g.add(beacon);
    const ring = new THREE.Mesh(new THREE.RingGeometry(W.ENTER_R - 0.5, W.ENTER_R, 40),
      new THREE.MeshBasicMaterial({ color: 0x4dff88, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(0, 0.12, 0); ring.visible = false; g.add(ring);
    worldGroup.add(g);
    doorViews[d.id] = { g, panel, lamp, beacon, ring, state: -1, label: null, labelText: '' };
  }

  // awan hiasan
  for (let i = 0; i < 12; i++) {
    const c = new THREE.Group();
    for (let k = 0; k < 4; k++) { const p = part(new THREE.IcosahedronGeometry(7 + Math.random() * 5, 0), 0xffffff, k * 8 - 12, Math.random() * 3, Math.random() * 5); c.add(p); }
    c.position.set(-120 + Math.random() * (W.WORLD_W + 240), 90 + Math.random() * 40, -80 + Math.random() * (W.WORLD_H + 160));
    c.userData.speed = 0.8 + Math.random() * 1.0;
    worldGroup.add(c); clouds.push(c);
  }
}
buildWorld();

// =====================================================================
//  3. STATUS GAME
// =====================================================================
const G = {
  ws: null, wsReady: false, session: null, screen: 'menu', booted: false,
  you: null, code: null, host: null, team: null, cfg: null, lobby: null,
  players: new Map(), balls: new Map(), running: false, ended: false,
  // kendaraan milikku (diprediksi di browser, dicocokkan dengan server):
  me: { x: 0, z: 0, h: 0, sp: 0, st: 0, kx: 0, kz: 0, vx: 0, vz: 0, init: false },
  prev: { x: 0, z: 0, h: 0 }, off: { x: 0, z: 0, h: 0 }, hist: [], seq: 0, epoch: -1, acc: 0,
  rpos: { x: 0, z: 0, h: 0, ok: false },
  clockOff: null, lastK: 0, evq: [],
  active: new Set(), cdEnd: new Map(),
  barred: null, nearDoor: null, quiz: null, spec: null, warn: [], lastWarnBeep: 0,
  lastFire: 0, fireHeld: false, lastToast: '', lastToastAt: 0,
  name: lsGet('ctr_name', ''), animal: lsGet('ctr_animal', 'musang'),
  thumbs: {},
};
if (!ANIMALS[G.animal]) G.animal = 'musang';
const fx = [];                 // efek: ledakan, debu, percikan
const keys = new Set();
const nowS = () => performance.now() / 1000;
const me = () => G.players.get(G.you);
const meAlive = () => { const p = me(); return !!(p && p.alive); };
const DELAY = 0.12;            // pemain lain & bola ditampilkan 0,12 dtk di belakang server (supaya mulus)
const renderT = (now) => (G.clockOff === null ? 0 : now - G.clockOff - DELAY);

// =====================================================================
//  4. JARINGAN
// =====================================================================
function wsUrl() { return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws'; }
let reconnectTimer = null, connectPromise = null;
function connect() {
  if (G.wsReady) return Promise.resolve();
  if (connectPromise) return connectPromise;
  connectPromise = new Promise((resolve, reject) => {
    let ws;
    try { ws = new WebSocket(wsUrl()); } catch (e) { connectPromise = null; reject(e); return; }
    let opened = false;
    ws.onopen = () => {
      opened = true; G.ws = ws; G.wsReady = true; connectPromise = null;
      $('conn').classList.add('hidden');
      if (G.session) ws.send(JSON.stringify({ t: 'rejoin', code: G.session.code, token: G.session.token }));
      resolve();
    };
    ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch (err) { return; } onServer(m); };
    ws.onclose = () => {
      G.wsReady = false; G.ws = null; connectPromise = null;
      if (!opened) reject(new Error('gagal'));
      if (G.session) {
        $('conn').classList.remove('hidden');
        clearTimeout(reconnectTimer);
        reconnectTimer = setTimeout(() => connect().catch(() => {}), 1500);
      }
    };
    ws.onerror = () => {};
  });
  return connectPromise;
}
function send(o) { if (G.ws && G.wsReady) G.ws.send(JSON.stringify(o)); }

function onServer(m) {
  switch (m.t) {
    case 'joined':
      G.you = m.you; G.code = m.code; G.session = { code: m.code, token: m.token }; ssSet('ctr_session', JSON.stringify(G.session));
      $('conn').classList.add('hidden');
      return;
    case 'lobby': return onLobby(m);
    case 'start': return onStart(m);
    case 'doors': return applyDoors(m);
    case 'snap': return onSnap(m);
    case 'ev': return onEvent(m);
    case 'quiz': return showQuiz(m);
    case 'quizres': return onQuizRes(m);
    case 'toast': return toast(m.msg);
    case 'end': return onEnd(m);
    case 'err': toast(m.msg); $('menumsg').textContent = G.screen === 'menu' ? m.msg : ''; $('lmsg').textContent = G.screen === 'lobby' ? m.msg : ''; return;
    case 'closed': toast('Room ditutup'); return backToMenu();
    case 'rejoinfail': ssSet('ctr_session', null); G.session = null; $('conn').classList.add('hidden'); return backToMenu();
    case 'pong': return;
  }
}

// =====================================================================
//  5. LAYAR: MENU & LOBI
// =====================================================================
function show(screen) {
  G.screen = screen;
  $('menu').classList.toggle('hidden', screen !== 'menu');
  $('lobby').classList.toggle('hidden', screen !== 'lobby');
  const inGame = screen === 'game';
  $('hud').classList.toggle('hidden', !inGame);
  $('touch').classList.toggle('hidden', !inGame);
}
function toast(msg) {
  const t = nowS();
  if (msg === G.lastToast && t - G.lastToastAt < 1.5) return;
  G.lastToast = msg; G.lastToastAt = t;
  const d = document.createElement('div'); d.textContent = msg; $('toast').appendChild(d);
  setTimeout(() => d.remove(), 2800);
  while ($('toast').children.length > 3) $('toast').firstChild.remove();
}
function animalCard(a, img) {
  return img ? `<img alt="${a}" src="${img}">` : `<div class="ph">🐾</div>`;
}
function buildAnimalPicker() {
  const box = $('animals'); box.innerHTML = '';
  for (const a of ANIMAL_LIST) {
    const b = document.createElement('button');
    b.className = 'an' + (a === G.animal ? ' sel' : ''); b.type = 'button';
    b.innerHTML = animalCard(a, G.thumbs[a]) + `<span>${ANIMALS[a].label}</span>`;
    b.onclick = () => { G.animal = a; lsSet('ctr_animal', a); initAudio(); sfx.click(); buildAnimalPicker(); };
    box.appendChild(b);
  }
}
function getName() {
  const n = $('name').value.trim().slice(0, 14);
  G.name = n; lsSet('ctr_name', n);
  return n || 'Pemain';
}
async function doCreate() {
  initAudio(); sfx.click(); $('menumsg').textContent = '';
  try { await connect(); } catch (e) { $('menumsg').textContent = 'Tidak bisa terhubung ke server'; return; }
  send({ t: 'create', name: getName(), animal: G.animal });
}
async function doJoin() {
  initAudio(); sfx.click(); $('menumsg').textContent = '';
  const code = $('code').value.trim().toUpperCase();
  if (code.length < 4) { $('menumsg').textContent = 'Masukkan kode room dari temanmu'; return; }
  try { await connect(); } catch (e) { $('menumsg').textContent = 'Tidak bisa terhubung ke server'; return; }
  send({ t: 'join', code, name: getName(), animal: G.animal });
}
function onLobby(m) {
  G.lobby = m; G.host = m.host; G.code = m.code;
  if (G.running && m.state === 'lobby') { resetGameScene(); }
  if (m.state === 'ended') return;      // layar hasil sedang tampil
  if (G.screen === 'game' && m.state === 'playing') return;
  $('end').classList.add('hidden');
  show('lobby');
  $('lcode').textContent = m.code;
  const isHost = m.host === G.you;
  const connected = m.players.filter((p) => p.connected).length;
  $('plist').innerHTML = m.players.map((p) => `
    <div class="pl ${p.connected ? '' : 'off'}">${animalCard(p.animal, G.thumbs[p.animal])}
      <b>${esc(p.name)}${p.id === G.you ? ' (kamu)' : ''}</b>
      ${p.id === m.host ? '<em>PEMBUAT ROOM</em>' : ''}${p.connected ? '' : '<em>terputus</em>'}</div>`).join('');
  $('btn-start').classList.toggle('hidden', !isHost);
  $('btn-start').disabled = connected < m.min;
  $('lnote').innerHTML = isHost
    ? `Pemain: <b>${connected}/${m.max}</b> · Minimal ${m.min} pemain untuk mulai.<br>Tim dibagi <b>acak</b> (merah vs biru). Setelah dimulai, <b>tidak ada pemain baru</b> yang bisa masuk.`
    : `Pemain: <b>${connected}/${m.max}</b><br>Menunggu pembuat room memulai permainan...`;
  $('lmsg').textContent = '';
}
function backToMenu() {
  unlockMouse();
  G.session = null; ssSet('ctr_session', null);
  resetGameScene(); G.lobby = null; G.you = null; G.code = null;
  $('end').classList.add('hidden'); $('quiz').classList.add('hidden');
  show('menu'); $('conn').classList.add('hidden');
}
function leave() { send({ t: 'leave' }); backToMenu(); }
function copyText(txt, okMsg) {
  const done = () => toast(okMsg);
  if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(txt).then(done, () => fallbackCopy(txt, done));
  else fallbackCopy(txt, done);
}
function fallbackCopy(txt, done) {
  const t = document.createElement('textarea'); t.value = txt; document.body.appendChild(t); t.select();
  try { document.execCommand('copy'); done(); } catch (e) { toast('Salin manual: ' + txt); }
  t.remove();
}

// =====================================================================
//  6. MULAI GAME, SNAPSHOT, EVENT
// =====================================================================
const ballShadowGeo = new THREE.CircleGeometry(1, 14);
const ballShadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false });
function removeBall(B) { scene.remove(B.mesh); scene.remove(B.shadow); G.balls.delete(B.id); }
function resetGameScene() {
  for (const P of G.players.values()) { scene.remove(P.rig.root); scene.remove(P.label.sprite); }
  G.players.clear();
  for (const B of [...G.balls.values()]) removeBall(B);
  for (const f of fx) { scene.remove(f.m); if (f.r) scene.remove(f.r); }
  fx.length = 0; G.evq.length = 0;
  G.running = false; G.ended = false; G.quiz = null; G.barred = null; G.spec = null; G.warn = [];
  G.active = new Set(); G.cdEnd = new Map();
  G.me = { x: 0, z: 0, h: 0, sp: 0, st: 0, kx: 0, kz: 0, vx: 0, vz: 0, init: false };
  G.prev = { x: 0, z: 0, h: 0 }; G.off = { x: 0, z: 0, h: 0 }; G.hist = []; G.seq = 0; G.epoch = -1; G.acc = 0;
  G.rpos = { x: 0, z: 0, h: 0, ok: false }; G.clockOff = null; G.lastK = 0; G.fireHeld = false;
  cam.init = false;
  for (const dv of doorViews) dv.state = -1;
  keys.clear(); resetSticks();
}
function onStart(m) {
  resetGameScene();
  G.team = m.team; G.you = m.you; G.cfg = m.cfg; G.running = true; G.ended = false;
  for (const info of m.players) {
    const rig = buildPlayerRig(info.animal, info.team);
    scene.add(rig.root);
    const label = makeLabel(); scene.add(label.sprite);
    G.players.set(info.id, { id: info.id, name: info.name, animal: info.animal, team: info.team, rig, label, buf: [], hp: m.cfg.hp, ammo: 0,
      flags: 0, alive: true, speed: 0, sp: 0, st: 0, lx: 0, lz: 0, pitch: 0, roll: 0, spinT: 0, recoil: 0, wheelSteer: 0, srv: null });
  }
  show('game');
  $('end').classList.add('hidden'); $('quiz').classList.add('hidden');
  $('feed').innerHTML = '';
  $('touchhint').classList.toggle('hidden', !isTouch);
  $('rot').classList.toggle('hidden', !(isTouch && innerHeight > innerWidth));
  for (const id of ['firebtn', 'entbtn', 'joy', 'btn-lay']) $(id).classList.toggle('hidden', !isTouch);
  if (isTouch) applyLayout();
  unlockMouse();
  if (isTouch) { setTimeout(() => $('touchhint').classList.add('hidden'), 9000); setTimeout(() => $('rot').classList.add('hidden'), 8000); }
  const col = m.team === 'red' ? 'var(--red)' : 'var(--blue)';
  banner(`Kamu di <span style="color:${col}">TIM ${m.team === 'red' ? 'MERAH' : 'BIRU'}</span>`,
    isTouch ? 'Pintu hijau = soal = peluru. Geser layar: putar kamera · Cubit: zoom' : 'Pintu hijau = soal = peluru. Klik kiri / Enter: masuk · Klik kanan / Spasi: tembak · Scroll: zoom', 4500);
  sfx.go();
  updateHud(true);
}
let bannerTimer = null;
function banner(html, sub, ms) {
  const b = $('banner'); b.innerHTML = html + (sub ? `<small>${sub}</small>` : ''); b.classList.remove('hidden');
  clearTimeout(bannerTimer); bannerTimer = setTimeout(() => b.classList.add('hidden'), ms || 3000);
}
function applyDoors(m) {
  const t = nowS();
  G.active = new Set(m.active);
  G.cdEnd = new Map(m.cd.map(([id, s]) => [id, t + s]));
}
// snapshot: p = [id,x,z,h,sp,hp,ammo,flags,st], b = bola [id,sx,sz,dx,dz,tim,t0], w = peringatan, me = acuan kendaraanku
function onSnap(m) {
  if (!G.running) return;
  const t = nowS(), Ts = m.k * W.DT;
  G.lastK = m.k;
  const off = t - Ts;
  if (G.clockOff === null || off < G.clockOff) G.clockOff = off; else G.clockOff += (off - G.clockOff) * 0.01;
  for (const a of m.p) {
    const P = G.players.get(a[0]); if (!P) continue;
    P.hp = a[5]; P.ammo = a[6]; P.flags = a[7]; if (!(a[7] & 8)) P.alive = true; else P.alive = false;
    P.buf.push({ T: Ts, x: a[1], z: a[2], h: a[3], sp: a[4], st: a[8] });
    if (P.buf.length > 24) P.buf.shift();
    P.srv = { x: a[1], z: a[2], h: a[3], sp: a[4] };
  }
  reconcile(m.me);
  // bola meriam: lintasan lurus ditentukan SEKALI saat ditembakkan, setelah itu tidak berubah
  for (const a of m.b) {
    if (G.balls.has(a[0])) continue;
    const mesh = buildBall(a[5], G.cfg.ballR); scene.add(mesh);
    const shadow = new THREE.Mesh(ballShadowGeo, ballShadowMat); shadow.rotation.x = -Math.PI / 2; shadow.scale.setScalar(G.cfg.ballR * 1.1); scene.add(shadow);
    mesh.visible = shadow.visible = false;
    G.balls.set(a[0], { id: a[0], mesh, shadow, sx: a[1], sz: a[2], dx: a[3], dz: a[4], team: a[5], T0: a[6] * W.DT, trav: 0, puff: 0, x: a[1], z: a[2] });
  }
  G.warn = m.w || [];
  updateHud(false);
}
function predictable() {
  const P = me(); if (!P) return false;
  return P.alive && !(P.flags & (1 | 4)) && !G.quiz && G.running && !G.ended;
}
// cocokkan prediksi dengan server: mulai dari keadaan server, putar ulang masukan yang belum diakui,
// selisihnya dihilangkan perlahan (bukan loncat) supaya kendaraan tidak terlihat bergetar
function reconcile(a) {
  const M = G.me; if (!a) return;
  const [ack, ep, x, z, h, sp, kx, kz, st] = a;
  const hard = !M.init || ep !== G.epoch || !predictable();
  if (hard) {
    G.epoch = ep; G.hist.length = 0;
    Object.assign(M, { x, z, h, sp, kx, kz, st, vx: 0, vz: 0, init: true });
    G.prev.x = x; G.prev.z = z; G.prev.h = h; G.off.x = G.off.z = G.off.h = 0; G.acc = 0;
    return;
  }
  while (G.hist.length && G.hist[0].s <= ack) G.hist.shift();
  const R = { x, z, h, sp, kx, kz, st, vx: 0, vz: 0 };
  for (const i of G.hist) W.stepPlayer(R, i.th, i.st);
  const ex = M.x - R.x, ez = M.z - R.z, eh = wrap(M.h - R.h);
  if (Math.hypot(ex, ez) > 8) { G.off.x = G.off.z = G.off.h = 0; G.prev.x = R.x; G.prev.z = R.z; G.prev.h = R.h; }
  else { G.off.x += ex; G.off.z += ez; G.off.h += eh; G.prev.x -= ex; G.prev.z -= ez; G.prev.h -= eh; }
  M.x = R.x; M.z = R.z; M.h = R.h; M.sp = R.sp; M.kx = R.kx; M.kz = R.kz; M.st = R.st;
}

// ---------- event (ditunda sampai waktu tampilnya, supaya sinkron dengan posisi bola) ----------
function onEvent(m) {
  if (m.k === 'dead') { processEvent(m); return; }          // pemain keluar: langsung
  G.evq.push({ T: (m.T ?? G.lastK) * W.DT, m });
}
function distToMe(x, z) { const r = G.rpos; return r.ok ? Math.hypot(x - r.x, z - r.z) : 0; }
function processEvent(m) {
  const d = distToMe(m.x ?? 0, m.z ?? 0), v = volByDist(d);
  if (m.k === 'fire') {
    sfx.cannon(v);
    const P = G.players.get(m.by); if (P) P.recoil = 1;
    spawnPuff(m.x, groundH(m.x, m.z) + 1.0, m.z, 1.8); spawnPuff(m.x, groundH(m.x, m.z) + 1.0, m.z, 1.2);
  } else if (m.k === 'brk') {
    const B = G.balls.get(m.ball); if (B) removeBall(B);
    spawnImpact(m.x, m.z, 0, 0, m.why === 'range' ? 0.6 : 1.0, 0xcfd3dc);
    if (m.why !== 'range') sfx.thud(v);
  } else if (m.k === 'hit') {
    const B = G.balls.get(m.ball); if (B) removeBall(B);
    const P = G.players.get(m.id); if (!P) return;
    P.hp = m.hp; P.spinT = 0.9;
    spawnImpact(m.x, m.z, m.dx, m.dz, 1.6, 0xffc23a);
    spawnExplosion(m.x, m.z, false);
    sfx.boom(v);
    if (m.id === G.you) { sfx.hit(); flash(); cam.shake = 1; cam.shakeT = 0; }
    else if (d < 40) { cam.shake = Math.max(cam.shake, 0.35 * (1 - d / 40)); }
    const by = G.players.get(m.by);
    addFeed(`<span style="color:${hex(TEAM_HEX[by ? by.team : 'red'])}">${esc(by ? by.name : '?')}</span> mengenai <span style="color:${hex(TEAM_HEX[P.team])}">${esc(P.name)}</span> (${m.hp} nyawa)`);
    if (m.dead) killPlayer(P, m.x, m.z, by);
  } else if (m.k === 'bump') {
    const k = clamp(m.p / 16, 0.25, 1.4);
    spawnImpact(m.x, m.z, m.nx, m.nz, 0.5 + k * 0.7, 0xfff0a0);
    for (const id of [m.a, m.b]) { const P = G.players.get(id); if (P) P.bump = 1; }
    sfx.crash(v * clamp(0.4 + k, 0, 1));
    if (m.a === G.you || m.b === G.you) { cam.shake = Math.max(cam.shake, 0.25 + 0.4 * k); cam.shakeT = 0; }
    else if (d < 40) cam.shake = Math.max(cam.shake, 0.2 * k * (1 - d / 40));
  } else if (m.k === 'dead') {
    const P = G.players.get(m.id); if (!P) return;
    killPlayer(P, m.x, m.z, null, true);
  }
}
function killPlayer(P, x, z, by, left) {
  P.alive = false; spawnExplosion(x, z, true);
  addFeed(left ? `<span style="color:${hex(TEAM_HEX[P.team])}">${esc(P.name)}</span> keluar dari permainan`
    : `💥 <span style="color:${hex(TEAM_HEX[P.team])}">${esc(P.name)}</span> dikalahkan oleh <span style="color:${hex(TEAM_HEX[by ? by.team : 'red'])}">${esc(by ? by.name : '?')}</span>`);
  if (P.id === G.you) { banner('Kamu kalah!', 'Kamu sekarang menonton. Ketuk/klik untuk ganti pemain.', 4000); G.spec = null; sfx.lose(); }
}
function addFeed(html) {
  const d = document.createElement('div'); d.innerHTML = html; $('feed').appendChild(d);
  setTimeout(() => d.remove(), 6000);
  while ($('feed').children.length > 5) $('feed').firstChild.remove();
}
function flash() { const f = $('flash'); f.classList.add('on'); requestAnimationFrame(() => requestAnimationFrame(() => f.classList.remove('on'))); }

// ---------- hasil akhir ----------
function onEnd(m) {
  G.ended = true; G.quiz = null; G.fireHeld = false; unlockMouse(); $('quiz').classList.add('hidden'); resetSticks();
  const mine = G.team;
  const draw = m.winner === null;
  const won = !draw && m.winner === mine;
  setTimeout(() => {
    if (!G.ended) return;
    const t = $('endtitle');
    if (draw) { t.textContent = 'SERI!'; t.style.color = '#ffd23f'; }
    else { t.textContent = won ? 'KAMU MENANG!' : 'KAMU KALAH'; t.style.color = won ? '#39e07a' : '#ff6b78'; }
    $('endsub').innerHTML = draw ? 'Kedua tim kalah bersamaan' : `Tim <b style="color:${hex(TEAM_HEX[m.winner])}">${m.winner === 'red' ? 'MERAH' : 'BIRU'}</b> memenangkan pertandingan (${Math.floor(m.seconds / 60)}m ${m.seconds % 60}d)`;
    $('endbody').innerHTML = m.players.slice().sort((a, b) => (a.team > b.team ? 1 : -1) || b.kills - a.kills).map((p) =>
      `<tr><td><i style="background:${hex(TEAM_HEX[p.team])}"></i>${esc(p.name)}${p.id === G.you ? ' (kamu)' : ''}</td><td>${p.kills}</td><td>${p.ok}</td><td>${p.bad}</td></tr>`).join('');
    const isHost = G.host === G.you;
    $('btn-endlobby').classList.toggle('hidden', !isHost);
    $('endnote').textContent = isHost ? 'Tekan "Kembali ke Lobi" agar semua pemain bisa main lagi.' : 'Menunggu pembuat room membuka lobi lagi...';
    $('end').classList.remove('hidden');
  }, 1300);
  if (!draw) (won ? sfx.win : sfx.lose)();
}

// =====================================================================
//  7. KUIS
// =====================================================================
let quizTimer = null;
function showQuiz(m) {
  G.quiz = { end: nowS() + m.secs, total: m.secs, done: false }; unlockMouse(); resetSticks();
  G.fireHeld = false;
  $('qroom').textContent = 'Ruangan ' + m.room;
  $('qtopic').textContent = m.topic;
  $('qtext').textContent = m.q;
  $('qres').textContent = ''; $('qres').style.color = '';
  const box = $('qopts'); box.innerHTML = '';
  m.opts.forEach((o, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'qo';
    b.innerHTML = `<b>${'ABCD'[i]}</b><span>${esc(o)}</span>`;
    b.onclick = () => answer(i);
    box.appendChild(b);
  });
  $('quiz').classList.remove('hidden');
  resetSticks(); sfx.door();
  clearInterval(quizTimer);
  quizTimer = setInterval(() => {
    if (!G.quiz) return;
    const left = Math.max(0, G.quiz.end - nowS());
    $('qbar').firstElementChild.style.transform = `scaleX(${left / G.quiz.total})`;
  }, 100);
}
function answer(i) {
  if (!G.quiz || G.quiz.done) return;
  G.quiz.done = true;
  send({ t: 'ans', i });
  [...$('qopts').children].forEach((b, k) => { b.disabled = true; b.style.opacity = k === i ? 1 : 0.5; });
}
function onQuizRes(m) {
  G.quiz = null; clearInterval(quizTimer);
  const res = $('qres');
  if (m.ok) { res.style.color = '#39e07a'; res.textContent = `BENAR! Peluru sekarang ${m.ammo}`; sfx.correct(); G.barred = null; }
  else {
    res.style.color = '#ff6b78'; G.barred = m.barred;
    res.innerHTML = `${m.timeout ? 'WAKTU HABIS' : 'SALAH'} — jawaban benar: <span style="color:#fff">${esc(m.right)}</span><br><small>Masuk ke ruangan lain untuk mencoba lagi.</small>`;
    sfx.wrong();
  }
  [...$('qopts').children].forEach((b) => { b.disabled = true; });
  setTimeout(() => { if (!G.quiz) $('quiz').classList.add('hidden'); }, m.ok ? 1100 : 2200);
}

// =====================================================================
//  8. MASUKAN (KEYBOARD, MOUSE, SENTUH)
//  Gas/rem + stir. Arah tembakan = arah hadap kendaraan (tidak ada bidik mouse).
// =====================================================================
const stick = { move: { id: null, sx: 0, sy: 0, x: 0, y: 0 } };
const STICK_R = 55;
const joyEl = $('joy'), knobEl = joyEl.firstElementChild;
// ---- posisi joystick & tombol (bisa dipindah, tersimpan di HP) ----
const LAYOUT_DEF = { joy: [0.14, 0.72], ent: [0.68, 0.84], fire: [0.85, 0.78] };
let layout = JSON.parse(JSON.stringify(LAYOUT_DEF));
try { const l = JSON.parse(localStorage.getItem('ctr_layout') || 'null'); if (l) for (const k of Object.keys(LAYOUT_DEF)) if (Array.isArray(l[k])) layout[k] = l[k]; } catch (e) { /* abaikan */ }
const layEls = { joy: joyEl, ent: $('entbtn'), fire: $('firebtn') };
function applyLayout() {
  for (const k of Object.keys(layEls)) {
    const el = layEls[k], f = layout[k];
    const hw = el.offsetWidth / 2 || 50, hh = el.offsetHeight / 2 || 50;
    el.style.left = clamp(f[0] * innerWidth, hw + 4, innerWidth - hw - 4) + 'px';
    el.style.top = clamp(f[1] * innerHeight, hh + 4, innerHeight - hh - 4) + 'px';
  }
}
window.addEventListener('resize', applyLayout); applyLayout();
function joyCenter() { const r = joyEl.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }
function moveKnob(s) {
  const dx = s.x - s.sx, dy = s.y - s.sy, l = Math.hypot(dx, dy), k = l > STICK_R ? STICK_R / l : 1;
  knobEl.style.transform = `translate(${dx * k}px,${dy * k}px)`;
}
function resetSticks() { stick.move.id = null; knobEl.style.transform = ''; lookPtrs.clear(); G.pinch = 0; }
// mode atur posisi: seret joystick / tombol ke tempat yang nyaman
let editing = false;
function setEditing(on) {
  editing = on; document.body.classList.toggle('editing', on); $('layhint').classList.toggle('hidden', !on);
  if (on) releaseAll();
  if (!on) try { localStorage.setItem('ctr_layout', JSON.stringify(layout)); } catch (e) { /* abaikan */ }
}
$('btn-lay').onclick = () => setEditing(!editing);
$('lay-done').onclick = () => setEditing(false);
$('lay-reset').onclick = () => { layout = JSON.parse(JSON.stringify(LAYOUT_DEF)); applyLayout(); };
for (const k of Object.keys(layEls)) {
  const el = layEls[k]; let drag = null;
  el.addEventListener('pointerdown', (e) => {
    if (!editing) return;
    e.preventDefault(); e.stopPropagation(); drag = { id: e.pointerId };
    try { el.setPointerCapture(e.pointerId); } catch (err) { /* abaikan */ }
  }, true);
  el.addEventListener('pointermove', (e) => {
    if (!editing || !drag || drag.id !== e.pointerId) return;
    layout[k] = [clamp(e.clientX / innerWidth, 0.04, 0.96), clamp(e.clientY / innerHeight, 0.06, 0.94)]; applyLayout();
  });
  const end = (e) => { if (drag && drag.id === e.pointerId) drag = null; };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
}
// hasil: th = gas (-1..1), st = stir (-1 kiri .. 1 kanan)
function driveInput() {
  if (G.quiz || !G.running || G.ended || editing) return { th: 0, st: 0 };
  let th = 0, st = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) th += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) th -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) st += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) st -= 1;
  if (stick.move.id !== null) {
    const s = stick.move, dx = s.x - s.sx, dy = s.y - s.sy;
    const nx = clamp(dx / STICK_R, -1, 1), ny = clamp(dy / STICK_R, -1, 1);   // lingkaran penuh = 100%
    if (Math.abs(nx) > 0.12) st += nx;
    if (Math.abs(ny) > 0.2) th += -ny;
  }
  return { th: clamp(th, -1, 1), st: clamp(st, -1, 1) };
}
window.addEventListener('keydown', (e) => {
  if (e.target && e.target.tagName === 'INPUT') { if (e.code === 'Enter') { if (G.screen === 'menu') ($('code').value.trim() ? doJoin() : doCreate()); } return; }
  initAudio();
  if (G.quiz && !G.quiz.done) {
    const k = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, KeyA: 0, KeyB: 1, KeyC: 2, KeyD: 3, Numpad1: 0, Numpad2: 1, Numpad3: 2, Numpad4: 3 }[e.code];
    if (k !== undefined) { answer(k); e.preventDefault(); }
    return;
  }
  if (!G.running) return;
  if (e.code === 'KeyE' || e.code === 'Enter' || e.code === 'NumpadEnter') { if (!e.repeat) tryEnter(); e.preventDefault(); return; }
  if (e.code === 'Space' || e.code === 'KeyF') { if (!e.repeat) fireNow(); G.fireHeld = true; e.preventDefault(); return; }
  if (e.code === 'Tab') { cycleSpectate(); e.preventDefault(); return; }
  if (e.code === 'KeyM') { toggleSound(); return; }
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) { keys.add(e.code); e.preventDefault(); }
});
window.addEventListener('keyup', (e) => { keys.delete(e.code); if (e.code === 'Space' || e.code === 'KeyF') G.fireHeld = false; });
function releaseAll() { keys.clear(); resetSticks(); G.fireHeld = false; G.rmb = false; }
window.addEventListener('blur', releaseAll);
document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll(); });

const touchEl = $('touch');
const lookPtrs = new Map();          // jari/pointer yang sedang menggeser pandangan kamera
touchEl.addEventListener('contextmenu', (e) => e.preventDefault());
touchEl.addEventListener('wheel', (e) => { e.preventDefault(); setZoom(cam.zoom * Math.exp(e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0012))); }, { passive: false });
function unlockMouse() { try { if (document.pointerLockElement) document.exitPointerLock(); } catch (e) { /* abaikan */ } }
touchEl.addEventListener('pointerdown', (e) => {
  initAudio();
  if (!G.running || G.ended || editing) return;
  if (!meAlive()) { cycleSpectate(); return; }
  if (e.pointerType === 'mouse') {
    if (e.button === 0) tryEnter();                                   // klik kiri = masuk ruangan
    else if (e.button === 2) { G.fireHeld = true; fireNow(); }        // klik kanan = tembak meriam
    return;
  }
  e.preventDefault();
  try { touchEl.setPointerCapture(e.pointerId); } catch (err) { /* abaikan */ }
  const [jx, jy] = joyCenter();
  if (stick.move.id === null && Math.hypot(e.clientX - jx, e.clientY - jy) <= joyEl.offsetWidth * 0.75) {
    const s = stick.move; s.id = e.pointerId; s.sx = jx; s.sy = jy; s.x = e.clientX; s.y = e.clientY; moveKnob(s); return;
  }
  lookPtrs.set(e.pointerId, { x: e.clientX, y: e.clientY });       // geser layar = putar kamera; dua jari = zoom
  G.pinch = lookPtrs.size === 2 ? pinchDist() : 0;
});
function pinchDist() { const p = [...lookPtrs.values()]; return p.length < 2 ? 0 : Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y); }
touchEl.addEventListener('pointermove', (e) => {
  const s = stick.move;
  if (s.id === e.pointerId) { s.x = e.clientX; s.y = e.clientY; moveKnob(s); return; }
  const L = lookPtrs.get(e.pointerId); if (!L) return;
  const dx = e.clientX - L.x, dy = e.clientY - L.y; L.x = e.clientX; L.y = e.clientY;
  if (lookPtrs.size >= 2) {
    const d = pinchDist();
    if (G.pinch > 10 && d > 10) setZoom(cam.zoom * G.pinch / d);     // jari merenggang = zoom in (kamera mendekat)
    G.pinch = d;
  } else lookDelta(dx * 1.1, dy * 1.1);
});
function endTouch(e) {
  if (e.pointerType === 'mouse') { if (e.button === 2) G.fireHeld = false; return; }
  if (stick.move.id === e.pointerId) { stick.move.id = null; knobEl.style.transform = ''; return; }
  if (lookPtrs.delete(e.pointerId)) G.pinch = lookPtrs.size === 2 ? pinchDist() : 0;
}
touchEl.addEventListener('pointerup', endTouch);
touchEl.addEventListener('pointercancel', endTouch);
window.addEventListener('pointerup', (e) => { if (e.pointerType === 'mouse' && e.button === 2) G.fireHeld = false; });
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement) G.fireHeld = false; });

// tembak: bola keluar dari moncong, arah = arah hadap kendaraan saat itu
function fireNow() {
  const P = me(); if (!P || !P.alive || G.quiz || G.ended) return;
  const t = nowS();
  if (t - G.lastFire < G.cfg.fireInterval * 0.95) return;
  if (P.ammo <= 0) { G.lastFire = t - G.cfg.fireInterval * 0.5; toast('Peluru habis! Masuk ke pintu yang menyala untuk isi ulang'); sfx.empty(); return; }
  G.lastFire = t;
  send({ t: 'fire' });
}
function tryEnter() {
  if (!G.running || G.ended || G.quiz || !meAlive()) return;
  send({ t: 'enter' });
}
$('entbtn').addEventListener('pointerdown', (e) => { if (editing) return; e.stopPropagation(); e.preventDefault(); initAudio(); tryEnter(); });
$('firebtn').addEventListener('pointerdown', (e) => { if (editing) return; e.stopPropagation(); e.preventDefault(); initAudio(); G.fireHeld = true; fireNow(); });
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) $('firebtn').addEventListener(ev, () => { G.fireHeld = false; });
$('btn-snd').onclick = () => toggleSound();
$('btn-mus').onclick = () => { setMusic(!isMusicOn()); $('btn-mus').style.opacity = isMusicOn() ? 1 : 0.4; };
function toggleSound() { setMuted(!isMuted()); $('btn-snd').textContent = isMuted() ? '🔇' : '🔊'; }
function cycleSpectate() {
  const alive = [...G.players.values()].filter((p) => p.alive && p.id !== G.you);
  if (!alive.length) return;
  const mates = alive.filter((p) => p.team === G.team);
  const list = mates.length ? mates : alive;
  const i = list.findIndex((p) => p.id === G.spec);
  G.spec = list[(i + 1) % list.length].id;
}
setInterval(() => { if (G.wsReady) send({ t: 'ping', c: Date.now() % 100000 }); }, 20000);

// =====================================================================
//  9. EFEK (ledakan, debu, percikan)
// =====================================================================
const sphereGeo = new THREE.IcosahedronGeometry(1, 1);
const ringGeo = new THREE.RingGeometry(0.85, 1, 20);
function spawnExplosion(x, z, big) {
  if (fx.length > 160) return;
  const y = groundH(x, z) + 1.2;
  const m = new THREE.Mesh(sphereGeo, new THREE.MeshBasicMaterial({ color: big ? 0xff6a1a : 0xffa11a, transparent: true, opacity: 0.95 }));
  m.position.set(x, y, z); scene.add(m);
  const r = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xfff1a8, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
  r.rotation.x = -Math.PI / 2; r.position.set(x, y - 1.0, z); scene.add(r);
  fx.push({ kind: 'boom', m, r, t: 0, dur: big ? 1.0 : 0.6, size: big ? 7 : 4 });
}
function spawnPuff(x, y, z, size = 1, color = 0xdddddd) {
  if (fx.length > 200) return;
  const m = new THREE.Mesh(sphereGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, depthWrite: false }));
  m.position.set(x, y, z); m.scale.setScalar(0.3 * size); scene.add(m);
  fx.push({ kind: 'puff', m, t: 0, dur: 0.7, size });
}
// percikan benturan (bintang-bintang kecil yang terpental)
function spawnImpact(x, z, dx, dz, power = 1, color = 0xffc23a) {
  const y = groundH(x, z) + 1.3;
  const n = Math.round(10 * power);
  for (let i = 0; i < n && fx.length < 220; i++) {
    const a = Math.random() * TAU, sp = (4 + Math.random() * 8) * power;
    const m = new THREE.Mesh(sphereGeo, new THREE.MeshBasicMaterial({ color: i % 3 === 0 ? 0xffffff : color, transparent: true, opacity: 1 }));
    m.scale.setScalar(0.16 + Math.random() * 0.14); m.position.set(x, y, z); scene.add(m);
    fx.push({ kind: 'spark', m, t: 0, dur: 0.5 + Math.random() * 0.3, vx: Math.cos(a) * sp + dx * 4 * power, vy: 3 + Math.random() * 6 * power, vz: Math.sin(a) * sp + dz * 4 * power });
  }
  spawnPuff(x, y, z, 2.2 * power, 0xe3e3e8);
}
function updateFx(dt) {
  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i]; f.t += dt; const u = f.t / f.dur;
    if (u >= 1) { scene.remove(f.m); if (f.r) scene.remove(f.r); f.m.material.dispose(); if (f.r) f.r.material.dispose(); fx.splice(i, 1); continue; }
    if (f.kind === 'boom') {
      const e = 1 - Math.pow(1 - u, 3);
      f.m.scale.setScalar(0.5 + f.size * e); f.m.material.opacity = 0.95 * (1 - u);
      f.r.scale.setScalar(0.6 + f.size * 1.3 * e); f.r.material.opacity = 0.9 * (1 - u);
    } else if (f.kind === 'spark') {
      f.vy -= 22 * dt; f.m.position.x += f.vx * dt; f.m.position.y = Math.max(0.2, f.m.position.y + f.vy * dt); f.m.position.z += f.vz * dt;
      f.m.material.opacity = 1 - u * u;
    } else { f.m.scale.setScalar((0.3 + u * 1.3) * f.size); f.m.material.opacity = 0.6 * (1 - u); f.m.position.y += dt * 0.8; }
  }
}

// =====================================================================
//  10. PEMBARUAN PER FRAME
// =====================================================================
// posisi pemain lain pada waktu tampil T (interpolasi antar snapshot; sedikit prakiraan jika terlambat)
function sample(P, T) {
  const b = P.buf;
  if (!b.length) return { x: P.srv ? P.srv.x : 0, z: P.srv ? P.srv.z : 0, h: P.srv ? P.srv.h : 0, sp: 0, st: 0 };
  if (T <= b[0].T) return b[0];
  const last = b[b.length - 1];
  if (T >= last.T) {
    const e = Math.min(T - last.T, 0.15);
    return { x: last.x + Math.sin(last.h) * last.sp * e, z: last.z + Math.cos(last.h) * last.sp * e, h: last.h, sp: last.sp, st: last.st };
  }
  for (let i = b.length - 1; i > 0; i--) {
    if (b[i - 1].T <= T) {
      const a = b[i - 1], c = b[i], u = clamp((T - a.T) / Math.max(1e-4, c.T - a.T), 0, 1);
      return { x: a.x + (c.x - a.x) * u, z: a.z + (c.z - a.z) * u, h: a.h + wrap(c.h - a.h) * u, sp: a.sp + (c.sp - a.sp) * u, st: a.st + (c.st - a.st) * u };
    }
  }
  return b[0];
}
// langkah simulasi tetap 30x/detik (sama persis dengan server); tiap langkah mengirim satu masukan
function stepLocal(dt) {
  const M = G.me;
  if (!M.init || !predictable()) { G.acc = 0; return; }
  G.acc += Math.min(dt, 0.1);
  let n = 0;
  while (G.acc >= W.DT && n < 4) {
    G.acc -= W.DT; n++;
    const v = driveInput();
    const th = +v.th.toFixed(3), st = +v.st.toFixed(3);
    G.seq++;
    send({ t: 'in', s: G.seq, e: G.epoch, th, st });
    G.hist.push({ s: G.seq, th, st }); if (G.hist.length > 120) G.hist.shift();
    G.prev.x = M.x; G.prev.z = M.z; G.prev.h = M.h;
    W.stepPlayer(M, th, st);
    // tidak bisa menembus kendaraan lain (server memutuskan; ini hanya perkiraan agar terasa mulus)
    for (const P of G.players.values()) {
      if (P.id === G.you || !P.alive || (P.flags & 1) || P.px === undefined) continue;
      W.collidePair(M, { x: P.px, z: P.pz, h: P.ph, sp: P.sp, kx: 0, kz: 0 }, 0.5, 0);
    }
  }
  if (G.acc > W.DT) G.acc = 0;
  if (G.fireHeld) fireNow();
}
// posisi tampil kendaraanku: interpolasi antar dua langkah + koreksi yang meredup perlahan
function updateMyRenderPose(dt) {
  const M = G.me, o = G.off, r = G.rpos;
  if (!M.init) { r.ok = false; return; }
  const k = Math.exp(-dt * 9);
  o.x *= k; o.z *= k; o.h *= k;
  if (Math.abs(o.x) < 1e-4) o.x = 0; if (Math.abs(o.z) < 1e-4) o.z = 0; if (Math.abs(o.h) < 1e-4) o.h = 0;
  const a = predictable() ? clamp(G.acc / W.DT, 0, 1) : 1;
  r.x = G.prev.x + (M.x - G.prev.x) * a + o.x;
  r.z = G.prev.z + (M.z - G.prev.z) * a + o.z;
  r.h = G.prev.h + wrap(M.h - G.prev.h) * a + o.h;
  r.ok = true;
}
function updatePlayers(dt, now, Tr) {
  for (const P of G.players.values()) {
    const isMe = P.id === G.you;
    let x, z, h, sp, st;
    if (isMe && G.me.init && predictable()) { x = G.rpos.x; z = G.rpos.z; h = G.rpos.h; sp = G.me.sp; st = G.me.st; }
    else { const s = sample(P, Tr); x = s.x; z = s.z; h = s.h; sp = s.sp; st = s.st; }
    P.px = x; P.pz = z; P.ph = h; P.sp = sp; P.st = st;
    const gy = groundH(x, z);
    const R = P.rig;
    R.root.position.set(x, gy, z);
    // arah & kemiringan (naik-turun tanjakan, miring saat belok) — dihaluskan agar tidak bergetar
    const fx0 = Math.sin(h) * 1.6, fz0 = Math.cos(h) * 1.6;
    const pitchT = -Math.atan2(groundH(x + fx0, z + fz0) - groundH(x - fx0, z - fz0), 3.2);
    P.pitch += (pitchT - P.pitch) * damp(dt, 12);
    const ratio = clamp(sp / W.MAX_SPEED, -0.5, 1);
    P.roll += (st * ratio * 0.16 - P.roll) * damp(dt, 8);
    let yaw = h, hop = 0;
    if (P.spinT > 0) { P.spinT = Math.max(0, P.spinT - dt); const u = 1 - P.spinT / 0.9; yaw += (1 - Math.pow(1 - u, 2)) * TAU; hop = Math.sin(u * Math.PI) * 0.9; }
    if (P.bump > 0) { P.bump = Math.max(0, P.bump - dt * 3.2); const w = Math.sin(P.bump * 18) * P.bump; R.root.position.y += Math.abs(w) * 0.25; yaw += w * 0.12; }
    R.body.rotation.y = yaw; R.body.rotation.x = P.pitch; R.body.position.y = hop;
    R.rider.rotation.z = P.roll * 0.8;
    R.head.rotation.y = -st * 0.25;
    R.tail.rotation.x = -0.12 * Math.max(0, ratio);
    // roda: berputar sesuai kecepatan, roda depan ikut berbelok
    P.wheelSteer += (-st * 0.5 - P.wheelSteer) * damp(dt, 14);
    for (const s of R.steers) s.rotation.y = P.wheelSteer;
    for (const w of R.wheels) w.rotation.x += (sp * dt) / 0.6;
    // hentakan meriam
    if (P.recoil > 0) { P.recoil = Math.max(0, P.recoil - dt * 5); R.cannon.position.z = 1.45 - P.recoil * 0.35; }
    const dead = !P.alive, inQuiz = !!(P.flags & 1), prot = !!(P.flags & 2), disc = !!(P.flags & 4);
    R.root.visible = !dead;
    R.body.visible = !inQuiz && (!prot || Math.floor(now * 10) % 2 === 0);
    R.ring.visible = !inQuiz; R.shadow.visible = !inQuiz;
    const L = P.label;
    L.sprite.visible = !dead && !isMe && !inQuiz;
    L.sprite.position.set(x, gy + 6.6, z);
    drawLabel(L, P.name, P.hp, G.cfg.hp, TEAM_HEX[P.team], disc ? 'terputus...' : '');
  }
}
// bola meriam: posisi = titik awal + arah * kecepatan * waktu. Tidak pernah mengubah arah.
function updateBalls(dt, now, Tr) {
  const spd = G.cfg.ballSpeed, r = G.cfg.ballR;
  for (const B of [...G.balls.values()]) {
    const el = Tr - B.T0;
    if (el < 0) { B.mesh.visible = B.shadow.visible = false; continue; }
    B.trav = spd * el;
    if (B.trav > G.cfg.ballRange + 6) { removeBall(B); continue; }          // cadangan jika event hilang
    B.x = B.sx + B.dx * B.trav; B.z = B.sz + B.dz * B.trav;
    const gy = groundH(B.x, B.z);
    B.mesh.visible = B.shadow.visible = true;
    B.mesh.position.set(B.x, gy + r, B.z);
    // menggelinding: berputar mengelilingi sumbu tegak lurus arah gerak; sudut = jarak / jari-jari
    B.mesh.quaternion.setFromAxisAngle(new THREE.Vector3(B.dz, 0, -B.dx), B.trav / r);
    B.shadow.position.set(B.x, gy + 0.08, B.z);
    B.puff -= dt; if (B.puff <= 0) { B.puff = 0.07; spawnPuff(B.x - B.dx * r, gy + 0.5, B.z - B.dz * r, 0.8, 0xc8c2b4); }
  }
}
const doorArrow = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.5, 4), new THREE.MeshBasicMaterial({ color: 0x4dff88, transparent: true, opacity: 0.95 }));
doorArrow.visible = false; scene.add(doorArrow);
function updateDoors(now) {
  for (const d of W.DOORS) {
    const dv = doorViews[d.id];
    const cd = G.cdEnd.get(d.id);
    const st = G.active.has(d.id) ? 1 : (cd && cd > now ? 2 : 0);
    if (st !== dv.state) {
      dv.state = st;
      dv.beacon.visible = dv.ring.visible = st === 1;
      dv.lamp.material.color.setHex(st === 1 ? 0x4dff88 : st === 2 ? 0xff4d4d : 0x555555);
      dv.panel.material.color.setHex(st === 2 ? 0x3a1010 : 0x151515);
      if (st !== 1) dv.panel.material.emissive.setHex(0x000000);
      if (st !== 2 && dv.label) dv.label.sprite.visible = false;
    }
    if (st === 1) {
      const p = 0.5 + 0.5 * Math.sin(now * 5 + d.id);
      dv.panel.material.emissive.setRGB(0.05, 0.25 + 0.35 * p, 0.12);
      dv.beacon.material.opacity = 0.18 + 0.14 * p;
      dv.lamp.position.y = 3.9 + 0.2 * p;
    } else if (st === 2) {
      const left = Math.ceil(cd - now), txt = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
      if (!dv.label) { dv.label = makeTextSprite(txt, '#ffb3b3', 3.4); dv.label.sprite.position.set(d.x, d.level + 7, d.z); worldGroup.add(dv.label.sprite); }
      dv.label.sprite.visible = true; setTextSprite(dv.label, txt);
    }
  }
}
function updateDoorHint(now) {
  const P = me(); const prompt = $('prompt'), btn = $('entbtn');
  const ok = G.running && !G.ended && P && P.alive && !G.quiz && G.me.init;
  const mx = G.me.x, mz = G.me.z;
  const door = ok ? W.nearestDoor(mx, mz, G.active) : null;
  G.nearDoor = door;
  // panah hijau melayang di depan kendaraan menunjuk pintu aktif terdekat
  let best = null, bd = 1e9;
  if (ok) for (const id of G.active) { const d = W.DOORS[id]; const dd = Math.hypot(d.x - mx, d.z - mz); if (dd < bd) { bd = dd; best = d; } }
  if (best && bd > 9) {
    const a = Math.atan2(best.x - mx, best.z - mz);       // melayang di atas kendaraan, menunjuk ke pintu
    doorArrow.visible = true;
    doorArrow.position.set(G.rpos.x, groundH(mx, mz) + 6.3 + Math.sin(now * 5) * 0.2, G.rpos.z);
    doorArrow.rotation.set(Math.PI / 2, a, 0);
  } else doorArrow.visible = false;
  let can = false;
  if (door) {
    if (G.barred && door.building === G.barred) { prompt.className = 'bad'; prompt.textContent = `Ruangan ${door.building} terkunci untukmu (jawaban salah). Cari ruangan lain.`; }
    else if (P.ammo >= G.cfg.maxAmmo) { prompt.className = 'bad'; prompt.textContent = 'Pelurumu sudah penuh'; }
    else { can = true; prompt.className = ''; prompt.innerHTML = isTouch ? `Ruangan <b>${door.building}</b> — tekan MASUK` : `<kbd>E</kbd> Masuk ruangan <b>${door.building}</b> & jawab soal`; }
    prompt.classList.remove('hidden');
  } else prompt.classList.add('hidden');
  btn.classList.toggle('ready', can);
}
let lastHud = '';
function updateHud(force) {
  const P = me(); if (!P) return;
  let r = 0, b = 0; for (const p of G.players.values()) if (p.alive) { if (p.team === 'red') r++; else b++; }
  const key = [P.hp, P.ammo, r, b, P.alive].join();
  if (key === lastHud && !force) return; lastHud = key;
  $('sc-red').textContent = r; $('sc-blue').textContent = b;
  const maxHp = G.cfg ? G.cfg.hp : 3, maxA = G.cfg ? G.cfg.maxAmmo : 6;
  $('hearts').innerHTML = Array.from({ length: maxHp }, (_, i) => `<span class="h ${i < P.hp ? '' : 'x'}">♥</span>`).join('');
  $('ammo').innerHTML = Array.from({ length: maxA }, (_, i) => `<i class="${i < P.ammo ? '' : 'x'}"></i>`).join('') + `<span>${P.ammo}/${maxA}</span>`;
}
// peringatan: ada bola meriam yang lintasannya melewati kendaraanmu -> belok kiri/kanan untuk menghindar
const tmpV = new THREE.Vector3();
function updateWarning(now) {
  const P = me();
  const on = G.running && !G.ended && P && P.alive && !G.quiz && G.warn.length > 0 && G.rpos.ok;
  $('warn').classList.toggle('hidden', !on);
  if (!on) return;
  let eta = 99, B = null;
  for (const [id, e] of G.warn) { if (e < eta) { eta = e; B = G.balls.get(id) || B; } }
  let dodge = '';
  if (B) {
    const rx = G.rpos.x - B.x, rz = G.rpos.z - B.z, al = rx * B.dx + rz * B.dz;
    let lx = rx - B.dx * al, lz = rz - B.dz * al;                    // dari garis bola menuju kendaraanku
    if (Math.hypot(lx, lz) < 0.05) { lx = -B.dz; lz = B.dx; }
    const rightX = -Math.cos(G.rpos.h), rightZ = Math.sin(G.rpos.h);  // sisi kanan kendaraan
    dodge = (lx * rightX + lz * rightZ) >= 0 ? 'BELOK KANAN ▶' : '◀ BELOK KIRI';
  }
  $('warntxt').innerHTML = `AWAS! BOLA MERIAM  ${Math.max(0, eta).toFixed(1)}d<small>${dodge}</small>`;
  if (B && B.mesh.visible) {
    tmpV.copy(B.mesh.position).applyMatrix4(camera.matrixWorldInverse);
    const a = tmpV.z > 0 ? Math.atan2(tmpV.y, -tmpV.x) : Math.atan2(-tmpV.y, tmpV.x);   // di belakang kamera: arah dibalik
    const R = Math.min(innerWidth, innerHeight) * 0.3;
    $('warnarrow').firstElementChild.style.transform = `translate(${Math.cos(a) * R}px, ${Math.sin(a) * R}px) rotate(${a}rad)`;
  }
  if (now - G.lastWarnBeep > 0.4) { G.lastWarnBeep = now; sfx.warn(); }
}
// ---------- peta mini (arah utara di atas, tanda segitiga = arah hadapmu) ----------
const mini = $('mini'), mctx = mini.getContext('2d');
const MS = Math.min(mini.width / W.WORLD_W, mini.height / W.WORLD_H);
let miniT = 0;
function drawMini(now, Tr) {
  if (now - miniT < 0.06) return; miniT = now;
  const c = mctx; c.clearRect(0, 0, mini.width, mini.height);
  c.fillStyle = '#2f8fd8'; c.fillRect(0, 0, mini.width, mini.height);
  c.fillStyle = hex(FLOOR);
  for (const a of W.AREAS) {
    c.beginPath(); a.poly.forEach(([x, y], i) => { const X = x * W.PX * MS, Z = y * W.PX * MS; if (i) c.lineTo(X, Z); else c.moveTo(X, Z); });
    c.closePath(); c.fill(); c.strokeStyle = 'rgba(40,50,70,0.45)'; c.lineWidth = 1.5; c.stroke();
  }
  c.fillStyle = '#ffd400'; for (const r of W.RAMPS) c.fillRect(r.x0 * MS, r.z0 * MS, (r.x1 - r.x0) * MS, (r.z1 - r.z0) * MS);
  for (const b of W.BUILDINGS) {
    c.save(); c.translate(b.x * MS, b.z * MS); c.rotate(Math.atan2(b.uz, b.ux));
    c.fillStyle = '#fff'; c.fillRect(-b.hx * MS, -b.hz * MS, b.hx * 2 * MS, b.hz * 2 * MS);
    c.strokeStyle = '#5b6678'; c.lineWidth = 1; c.strokeRect(-b.hx * MS, -b.hz * MS, b.hx * 2 * MS, b.hz * 2 * MS); c.restore();
  }
  const pulse = 0.5 + 0.5 * Math.sin(now * 6);
  for (const id of G.active) { const d = W.DOORS[id]; c.fillStyle = '#16d65c'; c.beginPath(); c.arc(d.x * MS, d.z * MS, 3.5 + 2.5 * pulse, 0, TAU); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.stroke(); }
  const P = me(); const mx = G.rpos.x, mz = G.rpos.z;
  for (const p of G.players.values()) {
    if (!p.alive || p.px === undefined) continue;
    const isMe = p.id === G.you; const same = p.team === G.team;
    if (!same && P && P.alive && Math.hypot(p.px - mx, p.pz - mz) > 90) continue;   // musuh jauh tidak terlihat
    const X = p.px * MS, Z = p.pz * MS;
    if (isMe) {
      c.save(); c.translate(X, Z); c.rotate(-p.ph);          // segitiga menunjuk arah hadap
      c.beginPath(); c.moveTo(0, 11); c.lineTo(-7, -7); c.lineTo(7, -7); c.closePath();
      c.fillStyle = hex(TEAM_HEX[p.team]); c.fill(); c.lineWidth = 2.5; c.strokeStyle = '#fff'; c.stroke(); c.restore();
    } else {
      c.beginPath(); c.arc(X, Z, 6, 0, TAU); c.fillStyle = hex(TEAM_HEX[p.team]); c.fill(); c.lineWidth = 2; c.strokeStyle = '#fff'; c.stroke();
    }
  }
  c.fillStyle = '#222'; c.strokeStyle = '#fff'; c.lineWidth = 1.5;
  for (const B of G.balls.values()) { if (!B.mesh.visible) continue; c.beginPath(); c.arc(B.x * MS, B.z * MS, 3.6, 0, TAU); c.fill(); c.stroke(); }
}
// ---------- kamera belakang kendaraan ----------
// Mengikuti posisi & arah kendaraan secara halus. Arah kamera sedikit tertinggal saat belok
// (seperti Crash Team Racing) sehingga kendaraan terlihat jelas di bagian bawah-tengah layar.
function followPose(now, Tr) {
  const P = me();
  if (P && P.alive && G.me.init && predictable()) return { x: G.rpos.x, z: G.rpos.z, h: G.rpos.h, sp: G.me.sp };
  let T = P && P.alive ? P : null;
  if (!T) {
    let S = G.spec ? G.players.get(G.spec) : null;
    if (!S || !S.alive) { S = [...G.players.values()].find((p) => p.alive && p.team === G.team) || [...G.players.values()].find((p) => p.alive); G.spec = S ? S.id : null; }
    T = S;
  }
  if (!T || T.px === undefined) return null;
  return { x: T.px, z: T.pz, h: T.ph, sp: T.sp };
}
function updateCamera(dt, now, Tr) {
  let px, py, pz, lx, ly, lz, fov = cam.baseFov;
  const f = G.running ? followPose(now, Tr) : null;
  if (f) {
    const gy = groundH(f.x, f.z);
    if (!cam.init) { cam.h = f.h; cam.gy = gy; cam.dist = CAMCFG.dist * cam.zoom; cam.init = true; }
    cam.h += wrap(f.h - cam.h) * damp(dt, CAMCFG.lag);
    cam.gy += (gy - cam.gy) * damp(dt, 5);
    cam.zoomS += (cam.zoom - cam.zoomS) * damp(dt, 10);
    // tidak ada gerakan kamera dari pemain selama beberapa detik -> pelan-pelan kembali ke belakang kendaraan
    if (now - cam.lastLook > 2.2) { const k = damp(dt, 1.3); cam.yaw -= cam.yaw * k; cam.pitch -= cam.pitch * k; }
    const Z = cam.zoomS, D0 = CAMCFG.dist * Z;
    const dirh = cam.h + cam.yaw, sx = Math.sin(dirh), sz = Math.cos(dirh);
    const cp = Math.cos(cam.pitch), sp_ = Math.sin(cam.pitch);
    // jangan tembus gedung: pendekkan jarak kamera jika terhalang
    let want = D0;
    for (; want > 2.5; want -= 1) {
      const cx = f.x - sx * want * cp, cz = f.z - sz * want * cp;
      if (!W.hitsBuilding(cx, cz, 1.6) && !W.hitsBuilding((cx + f.x) / 2, (cz + f.z) / 2, 1.6)) break;
    }
    cam.dist += (want - cam.dist) * damp(dt, want < cam.dist ? 18 : 3);
    px = f.x - sx * cam.dist * cp; pz = f.z - sz * cam.dist * cp;
    py = cam.gy + CAMCFG.height * Z * (0.75 + 0.25 * cam.dist / D0) + sp_ * cam.dist;
    py = Math.max(py, cam.gy + 1.2);
    lx = f.x + sx * CAMCFG.look * Z; lz = f.z + sz * CAMCFG.look * Z; ly = cam.gy + CAMCFG.lookH * Z;
    fov += 7 * clamp(f.sp / W.MAX_SPEED, 0, 1);                 // sensasi ngebut: sudut pandang sedikit melebar
  } else {
    cam.orbit += dt * 0.07; cam.init = false;
    const R = 250;
    px = CX + Math.sin(cam.orbit) * R; pz = CZ + Math.cos(cam.orbit) * R; py = 150;
    lx = CX; ly = 0; lz = CZ;
  }
  camera.position.set(px, py, pz);      // sumbernya (posisi kendaraan) sudah halus, jadi kamera langsung mengikuti
  // getaran saat terkena bola: gelombang sinus singkat (bukan acak) sehingga tidak terlihat "bergetar" terus
  if (cam.shake > 0) {
    cam.shakeT += dt; cam.shake = Math.max(0, cam.shake - dt * 2.2);
    const s = cam.shake * 0.35;
    camera.position.x += Math.sin(cam.shakeT * 38) * s; camera.position.y += Math.cos(cam.shakeT * 31) * s * 0.8;
  }
  camera.lookAt(lx, ly, lz);
  cam.fov += (fov - cam.fov) * damp(dt, 4);
  if (Math.abs(camera.fov - cam.fov) > 0.01) { camera.fov = cam.fov; camera.updateProjectionMatrix(); }
  camera.updateMatrixWorld(); camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
}
function updateSpectate() {
  const el = $('spec'); const P = me();
  const spectating = G.running && !G.ended && P && !P.alive;
  el.classList.toggle('hidden', !spectating);
  if (spectating) { const S = G.spec ? G.players.get(G.spec) : null; el.innerHTML = `Mode menonton${S ? ': <b>' + esc(S.name) + '</b>' : ''}<br><small>${isTouch ? 'Ketuk layar' : 'Klik / Tab'} untuk ganti pemain</small>`; }
}

cam.fov = camera.fov;
let last = performance.now();
function frame(ms) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (ms - last) / 1000); last = ms;
  const now = ms / 1000;
  for (const c of clouds) { c.position.x += c.userData.speed * dt; if (c.position.x > W.WORLD_W + 140) c.position.x = -140; }
  let Tr = 0;
  if (G.running) {
    Tr = renderT(now);
    while (G.evq.length && G.evq[0].T <= Tr) processEvent(G.evq.shift().m);
    stepLocal(dt); updateMyRenderPose(dt);
    updatePlayers(dt, now, Tr); updateBalls(dt, now, Tr);
    updateDoors(now); updateDoorHint(now); updateSpectate();
  }
  updateFx(dt); updateCamera(dt, now, Tr);
  if (G.running) { updateWarning(now); drawMini(now, Tr); }
  renderer.render(scene, camera);
}

// =====================================================================
//  11. TOMBOL & MULAI
// =====================================================================
$('btn-create').onclick = doCreate;
$('btn-join').onclick = doJoin;
$('code').addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
$('btn-leave').onclick = () => { sfx.click(); leave(); };
$('btn-start').onclick = () => { initAudio(); sfx.click(); send({ t: 'start' }); };
$('btn-copycode').onclick = () => copyText(G.code || '', 'Kode disalin: ' + G.code);
$('btn-copylink').onclick = () => copyText(location.origin + '/?room=' + G.code, 'Tautan disalin');
$('btn-endleave').onclick = () => { sfx.click(); leave(); };
$('btn-endlobby').onclick = () => { sfx.click(); send({ t: 'lobby' }); };
$('quitbtn').onclick = () => { if (confirm('Keluar dari permainan? Kamu akan dianggap kalah.')) leave(); };
$('name').value = G.name;
$('btn-snd').textContent = isMuted() ? '🔇' : '🔊';
$('btn-mus').style.opacity = isMusicOn() ? 1 : 0.4;
{
  const p = new URLSearchParams(location.search).get('room');
  if (p) $('code').value = p.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}
window.addEventListener('pointerdown', () => initAudio(), { once: false, passive: true });
window.__dbg = { G, camera, W, THREE, cam };           // untuk pengujian otomatis

async function boot() {
  try { G.thumbs = renderThumbnails(200); } catch (e) { G.thumbs = {}; }
  buildAnimalPicker();
  show('menu');
  $('boot').setAttribute('data-ok', '1'); $('boot').classList.add('hidden');
  requestAnimationFrame(frame);
  // masuk kembali jika halaman dimuat ulang saat sedang bermain
  const s = ssGet('ctr_session');
  if (s) {
    try { G.session = JSON.parse(s); await connect(); $('conn').classList.remove('hidden'); } catch (e) { G.session = null; ssSet('ctr_session', null); }
  } else connect().catch(() => {});
}
boot();
