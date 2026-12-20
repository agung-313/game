// =====================================================================
//  server.js — SERVER GAME (tanpa library tambahan, cukup Node.js 18+)
//  Tugasnya:
//   1. Menyajikan halaman game (folder "public") dan halaman admin
//   2. Mengatur room + kode akses (keypass), tim, pintu, kuis, rudal
//   3. Menjadi "wasit": semua hitungan gerak & tembakan ada di sini,
//      jadi pemain tidak bisa curang lewat browser.
// =====================================================================
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as W from './shared/world.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';   // GANTI lewat pengaturan hosting!
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const QUESTIONS_FILE = path.join(DATA_DIR, 'questions.json');
const DEFAULT_QUESTIONS_FILE = path.join(__dirname, 'data', 'questions.json');

// ---------- PENGATURAN GAME (boleh diubah) ----------
export const CFG = {
  MAX_PLAYERS: 6,
  MIN_PLAYERS: 2,
  HP: 3,                 // mati jika kena 3x
  START_AMMO: 0,         // peluru awal
  MAX_AMMO: 6,           // maksimal peluru dibawa
  AMMO_PER_ANSWER: 3,    // jawaban benar = 3 peluru
  ACTIVE_DOORS: 8,       // jumlah pintu menyala bersamaan
  DOOR_COOLDOWN: 120,    // detik
  QUIZ_SECONDS: 25,      // batas waktu menjawab
  FIRE_INTERVAL: 1.0,    // jeda antar tembakan (detik)
  BALL_SPEED: 28,        // kecepatan bola meriam (m/detik), tetap/konstan
  BALL_RANGE: 100,       // jarak maksimal bola (m) -> ~3,6 detik lalu menghilang
  BALL_RADIUS: 0.85,     // jari-jari bola (m)
  VEHICLE_HIT_R: 1.5,    // jari-jari "badan" kendaraan untuk tabrakan bola (m)
  BALL_SPAWN: 2.8,       // bola muncul 2,8 m di depan pusat kendaraan
  KNOCK_SPEED: 12,       // dorongan benturan ke kendaraan yang kena (m/detik)
  SPIN_SECONDS: 0.9,     // lama kendaraan berputar setelah kena
  HIT_PROTECT: 1.0,      // kebal sebentar setelah kena (detik)
  WARN_LATERAL: 5.5,     // peringatan muncul jika lintasan bola lewat dalam jarak ini dari kendaraanmu (m)
  WARN_AHEAD: 75,        // dan bola masih lebih dekat dari ini (m)
  PROTECT_SECONDS: 1.5,  // kebal sebentar setelah keluar dari pintu
  GRACE_SECONDS: 60,     // waktu masuk kembali setelah terputus
  LOBBY_GRACE_SECONDS: 20,
};
const ANIMALS = ['musang', 'harimau', 'panda', 'redpanda', 'singa', 'kucing', 'anjing', 'monyet'];
const TICK_MS = Math.round(W.DT * 1000);

const now = () => Date.now() / 1000;
const rnd = (n) => Math.floor(Math.random() * n);
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;
const r4 = (v) => Math.round(v * 10000) / 10000;

// =====================================================================
//  SOAL
// =====================================================================
let QUESTIONS = [];
function loadQuestions() {
  try {
    if (!fs.existsSync(QUESTIONS_FILE)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.copyFileSync(DEFAULT_QUESTIONS_FILE, QUESTIONS_FILE);
    }
    QUESTIONS = JSON.parse(fs.readFileSync(QUESTIONS_FILE, 'utf8'));
  } catch (e) {
    console.error('Gagal membaca soal:', e.message);
    try { QUESTIONS = JSON.parse(fs.readFileSync(DEFAULT_QUESTIONS_FILE, 'utf8')); } catch { QUESTIONS = []; }
  }
}
function validateQuestions(list) {
  if (!Array.isArray(list)) throw new Error('Format soal salah');
  if (list.length > 500) throw new Error('Maksimal 500 soal');
  const roomIds = new Set(W.BUILDINGS.map(b => b.id));
  const out = [];
  list.forEach((x, i) => {
    const n = i + 1;
    if (!x || typeof x.q !== 'string' || !x.q.trim()) throw new Error(`Soal ${n}: pertanyaan kosong`);
    if (!Array.isArray(x.options) || x.options.length !== 4 || x.options.some(o => typeof o !== 'string' || !o.trim())) throw new Error(`Soal ${n}: harus ada 4 pilihan jawaban terisi`);
    if (!Number.isInteger(x.answer) || x.answer < 0 || x.answer > 3) throw new Error(`Soal ${n}: jawaban benar tidak valid`);
    const rooms = Array.isArray(x.rooms) ? x.rooms.filter(r => roomIds.has(r)) : [];
    out.push({
      id: typeof x.id === 'string' && x.id ? x.id.slice(0, 20) : 'q' + Date.now().toString(36) + i,
      topic: String(x.topic || 'Umum').slice(0, 40),
      q: x.q.trim().slice(0, 500),
      options: x.options.map(o => o.trim().slice(0, 200)),
      answer: x.answer,
      rooms,
    });
  });
  return out;
}
function saveQuestions(list) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = QUESTIONS_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(list, null, 1));
  fs.renameSync(tmp, QUESTIONS_FILE);
  QUESTIONS = list;
}
loadQuestions();

// =====================================================================
//  WEBSOCKET (dibuat sendiri supaya tidak perlu install apa pun)
// =====================================================================
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_FRAME = 64 * 1024;
function wsFrame(op, payload) {
  const len = payload.length; let h;
  if (len < 126) h = Buffer.from([0x80 | op, len]);
  else if (len < 65536) { h = Buffer.alloc(4); h[0] = 0x80 | op; h[1] = 126; h.writeUInt16BE(len, 2); }
  else { h = Buffer.alloc(10); h[0] = 0x80 | op; h[1] = 127; h.writeBigUInt64BE(BigInt(len), 2); }
  return Buffer.concat([h, payload]);
}
class WSConn {
  constructor(socket) {
    this.socket = socket; this.buf = Buffer.alloc(0); this.alive = true; this.closed = false;
    this.frag = null; this.fragLen = 0; this.player = null; this.room = null;
    this.onmessage = () => {}; this.onclose = () => {};
    socket.setNoDelay(true);
    socket.on('data', (c) => this.onData(c));
    socket.on('close', () => this.finish());
    socket.on('error', () => this.finish());
  }
  finish() { if (this.closed) return; this.closed = true; try { this.socket.destroy(); } catch {} this.onclose(); }
  send(str) { if (this.closed) return; try { this.socket.write(wsFrame(1, Buffer.from(str))); } catch { this.finish(); } }
  ping() { if (this.closed) return; try { this.socket.write(wsFrame(9, Buffer.alloc(0))); } catch { this.finish(); } }
  close() { if (this.closed) return; try { this.socket.write(wsFrame(8, Buffer.alloc(0))); } catch {} this.finish(); }
  onData(chunk) {
    this.buf = Buffer.concat([this.buf, chunk]);
    if (this.buf.length > 2 * MAX_FRAME) return this.finish();
    for (;;) {
      if (this.buf.length < 2) return;
      const b0 = this.buf[0], b1 = this.buf[1];
      const fin = !!(b0 & 0x80), op = b0 & 0x0f, masked = !!(b1 & 0x80);
      let len = b1 & 0x7f, off = 2;
      if (len === 126) { if (this.buf.length < 4) return; len = this.buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (this.buf.length < 10) return; const big = this.buf.readBigUInt64BE(2); if (big > BigInt(MAX_FRAME)) return this.finish(); len = Number(big); off = 10; }
      if (!masked || len > MAX_FRAME) return this.finish();
      if (this.buf.length < off + 4 + len) return;
      const mask = this.buf.subarray(off, off + 4);
      const data = Buffer.from(this.buf.subarray(off + 4, off + 4 + len));
      for (let i = 0; i < data.length; i++) data[i] ^= mask[i & 3];
      this.buf = this.buf.subarray(off + 4 + len);
      this.alive = true;
      if (op === 0x8) { this.close(); return; }
      if (op === 0x9) { try { this.socket.write(wsFrame(10, data)); } catch {} continue; }
      if (op === 0xA) continue;
      if (op === 0x1 || op === 0x2 || op === 0x0) {
        if (op !== 0x0) { this.frag = []; this.fragLen = 0; }
        if (!this.frag) continue;
        this.frag.push(data); this.fragLen += data.length;
        if (this.fragLen > MAX_FRAME) return this.finish();
        if (fin) { const msg = Buffer.concat(this.frag).toString('utf8'); this.frag = null; try { this.onmessage(msg); } catch (e) { console.error('msg error', e); } }
      }
    }
  }
}
const conns = new Set();
setInterval(() => {
  for (const c of conns) {
    if (c.closed) { conns.delete(c); continue; }
    if (!c.alive) { c.finish(); conns.delete(c); continue; }
    c.alive = false; c.ping();
  }
}, 25000);

// =====================================================================
//  ROOM & PEMAIN
// =====================================================================
const rooms = new Map();
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function newCode() {
  for (let k = 0; k < 100; k++) {
    let c = ''; for (let i = 0; i < 6; i++) c += CODE_CHARS[crypto.randomInt(CODE_CHARS.length)];
    if (!rooms.has(c)) return c;
  }
  return null;
}
const newId = () => crypto.randomBytes(4).toString('hex');
const newToken = () => crypto.randomBytes(16).toString('hex');

function send(p, obj) { if (p && p.conn && !p.conn.closed) p.conn.send(JSON.stringify(obj)); }
function broadcast(room, obj) { const s = JSON.stringify(obj); for (const p of room.players.values()) if (p.conn && !p.conn.closed) p.conn.send(s); }
const plist = (room) => [...room.players.values()];

function cleanName(s) {
  s = String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 14);
  return s || 'Pemain';
}
function makePlayer(name, animal) {
  return {
    id: newId(), token: newToken(), name: cleanName(name), animal: ANIMALS.includes(animal) ? animal : 'musang',
    conn: null, discAt: 0, team: null,
    x: 0, z: 0, h: 0, sp: 0, st: 0, kx: 0, kz: 0, vx: 0, vz: 0,
    inq: [], th: 0, sin: 0, ack: 0, epoch: 0, credit: 0, idle: 0, spinUntil: 0,
    hp: CFG.HP, ammo: CFG.START_AMMO, alive: true, lastFire: 0, quiz: null, asked: new Set(),
    protectedUntil: 0, lastWrongRoom: null, kills: 0, answersOk: 0, answersBad: 0,
  };
}
function uniqueName(room, name) {
  const names = new Set(plist(room).map(p => p.name));
  if (!names.has(name)) return name;
  for (let i = 2; i < 20; i++) { const n = (name.slice(0, 12) + i); if (!names.has(n)) return n; }
  return name + rnd(100);
}
function lobbyInfo(room) {
  return {
    t: 'lobby', code: room.code, state: room.state, host: room.hostId, max: CFG.MAX_PLAYERS, min: CFG.MIN_PLAYERS,
    players: plist(room).map(p => ({ id: p.id, name: p.name, animal: p.animal, connected: !!p.conn })),
  };
}
const sendLobby = (room) => broadcast(room, lobbyInfo(room));

function attach(conn, room, p) {
  if (p.conn && p.conn !== conn) { const old = p.conn; old.player = null; old.room = null; old.close(); }
  p.conn = conn; p.discAt = 0; conn.player = p; conn.room = room;
}

// ---------- pintu ----------
function fillDoors(room) {
  const t = now(); let changed = false;
  for (const [id, until] of room.doorCd) if (until <= t) { room.doorCd.delete(id); changed = true; }
  const cand = W.DOORS.map(d => d.id).filter(id => !room.active.includes(id) && !room.doorCd.has(id));
  shuffle(cand);
  while (room.active.length < CFG.ACTIVE_DOORS && cand.length) { room.active.push(cand.pop()); changed = true; }
  return changed;
}
function doorsMsg(room) {
  const t = now();
  return { t: 'doors', active: room.active.slice(), cd: [...room.doorCd].map(([id, u]) => [id, Math.max(0, Math.round((u - t) * 10) / 10)]) };
}

// ---------- mulai permainan ----------
function startGame(room) {
  for (const p of plist(room)) if (!p.conn) room.players.delete(p.id);
  const ps = shuffle(plist(room));
  if (ps.length < CFG.MIN_PLAYERS) return false;
  const n = ps.length;
  const redCount = n % 2 === 0 ? n / 2 : (Math.random() < 0.5 ? (n + 1) / 2 : (n - 1) / 2);
  const swap = Math.random() < 0.5;       // sisi arena diacak supaya adil
  const spawnsRed = swap ? W.SPAWNS.blue : W.SPAWNS.red;
  const spawnsBlue = swap ? W.SPAWNS.red : W.SPAWNS.blue;
  let ri = 0, bi = 0;
  ps.forEach((p, i) => {
    p.team = i < redCount ? 'red' : 'blue';
    const s = p.team === 'red' ? spawnsRed[ri++ % 3] : spawnsBlue[bi++ % 3];
    W.resetState(p, s.x, s.z, s.h); p.inq = []; p.ack = 0; p.credit = 0; p.idle = 0; p.th = 0; p.sin = 0; p.epoch++; p.spinUntil = 0;
    Object.assign(p, { hp: CFG.HP, ammo: CFG.START_AMMO, alive: true,
      lastFire: 0, quiz: null, asked: new Set(), lastWrongRoom: null, protectedUntil: now() + 3, kills: 0, answersOk: 0, answersBad: 0 });
  });
  room.state = 'playing'; room.balls = []; room.nextBid = 1; room.tickN = 0; room.result = null;
  room.active = []; room.doorCd = new Map(); fillDoors(room);
  room.startedAt = now(); room.lastSec = 0;
  for (const p of ps) send(p, startMsg(room, p));
  broadcast(room, doorsMsg(room));
  room.timer = setInterval(() => { try { tick(room); } catch (e) { console.error('tick error', e); } }, TICK_MS);
  return true;
}
function startMsg(room, p) {
  return { t: 'start', you: p.id, team: p.team,
    cfg: { ballSpeed: CFG.BALL_SPEED, ballRange: CFG.BALL_RANGE, ballR: CFG.BALL_RADIUS, hitR: CFG.VEHICLE_HIT_R, maxAmmo: CFG.MAX_AMMO, hp: CFG.HP, doorCd: CFG.DOOR_COOLDOWN, fireInterval: CFG.FIRE_INTERVAL, quiz: CFG.QUIZ_SECONDS, dt: W.DT },
    players: plist(room).map(q => ({ id: q.id, name: q.name, animal: q.animal, team: q.team })) };
}

// ---------- kuis ----------
function pickQuestion(p, buildingId) {
  let pool = QUESTIONS.filter(q => !q.rooms || q.rooms.length === 0 || q.rooms.includes(buildingId));
  if (pool.length === 0) pool = QUESTIONS;
  if (pool.length === 0) return null;
  let fresh = pool.filter(q => !p.asked.has(q.id));
  if (fresh.length === 0) { for (const q of pool) p.asked.delete(q.id); fresh = pool; }
  const q = fresh[rnd(fresh.length)];
  p.asked.add(q.id);
  return q;
}
function toast(p, msg) { send(p, { t: 'toast', msg }); }
function handleEnter(room, p) {
  if (room.state !== 'playing' || !p.alive || p.quiz) return;
  if (p.ammo >= CFG.MAX_AMMO) return toast(p, 'Pelurumu sudah penuh (' + CFG.MAX_AMMO + ')');
  const door = W.nearestDoor(p.x, p.z, room.active);
  if (!door) return toast(p, 'Tidak ada pintu menyala di dekatmu');
  if (door.building === p.lastWrongRoom) return toast(p, 'Jawabanmu salah di ruangan ini. Masuk ke ruangan lain dulu!');
  const q = pickQuestion(p, door.building);
  if (!q) return toast(p, 'Belum ada soal. Hubungi admin.');
  const t = now();
  const order = shuffle([0, 1, 2, 3]);
  p.quiz = { q, order, doorId: door.id, deadline: t + CFG.QUIZ_SECONDS };
  p.sp = 0; p.kx = p.kz = 0; p.inq = [];
  room.active = room.active.filter(id => id !== door.id);
  room.doorCd.set(door.id, t + CFG.DOOR_COOLDOWN);
  fillDoors(room);
  broadcast(room, doorsMsg(room));
  send(p, { t: 'quiz', room: door.building, topic: q.topic, q: q.q, opts: order.map(i => q.options[i]), secs: CFG.QUIZ_SECONDS });
}
function finishQuiz(room, p, correct, timeout) {
  const qz = p.quiz; if (!qz) return;
  p.quiz = null;
  const door = W.DOORS[qz.doorId];
  W.resetState(p, door.ex, door.ez, Math.atan2(door.nx, door.nz)); p.inq = []; p.epoch++; p.credit = 0; p.th = 0; p.sin = 0;
  p.protectedUntil = now() + CFG.PROTECT_SECONDS;
  if (correct) { p.ammo = Math.min(CFG.MAX_AMMO, p.ammo + CFG.AMMO_PER_ANSWER); p.lastWrongRoom = null; p.answersOk++; }
  else { p.lastWrongRoom = door.building; p.answersBad++; }
  send(p, { t: 'quizres', ok: correct, timeout: !!timeout, ammo: p.ammo, right: qz.q.options[qz.q.answer], barred: correct ? null : door.building });
}
function handleAnswer(room, p, i) {
  if (!p.quiz || !Number.isInteger(i) || i < 0 || i > 3) return;
  finishQuiz(room, p, p.quiz.order[i] === p.quiz.q.answer, false);
}

// ---------- tembak: bola meriam menggelinding ----------
// Bola muncul di depan kendaraan, arahnya = arah hadap kendaraan saat itu juga,
// lalu menggelinding LURUS dengan kecepatan tetap. Tidak mengejar musuh.
function handleFire(room, p) {
  if (room.state !== 'playing' || !p.alive || p.quiz || !p.conn) return;
  const t = now();
  if (p.ammo <= 0) return toast(p, 'Peluru habis! Masuk ke pintu yang menyala untuk isi ulang');
  if (t - p.lastFire < CFG.FIRE_INTERVAL) return;
  p.lastFire = t; p.ammo--;
  const dx = Math.sin(p.h), dz = Math.cos(p.h);
  const sx = p.x + dx * CFG.BALL_SPAWN, sz = p.z + dz * CFG.BALL_SPAWN;
  const b = { id: room.nextBid++, owner: p.id, team: p.team, sx, sz, x: sx, z: sz, dx, dz, trav: 0, t0: room.tickN };
  broadcast(room, { t: 'ev', k: 'fire', by: p.id, x: r3(sx), z: r3(sz), T: room.tickN });
  // muncul di dalam tembok/gedung? langsung pecah
  if (W.pathBlocked(p.x, p.z, sx, sz, CFG.BALL_RADIUS * 0.8)) { breakBall(room, b, p.x, p.z); return; }
  room.balls.push(b);
}
function breakBall(room, b, x, z, why) {
  broadcast(room, { t: 'ev', k: 'brk', ball: b.id, x: r3(x), z: r3(z), T: room.tickN, why: why || 'wall' });
}

// ---------- tick utama ----------
function targetable(p, t) { return p.alive && !p.quiz && p.conn && t >= p.protectedUntil; }
function hitVehicle(room, b, e, x, z) {
  const t = now();
  e.hp--;
  e.protectedUntil = Math.max(e.protectedUntil, t + CFG.HIT_PROTECT);
  e.kx += b.dx * CFG.KNOCK_SPEED; e.kz += b.dz * CFG.KNOCK_SPEED; e.sp *= 0.5;      // benturan: terdorong & melambat
  e.spinUntil = t + CFG.SPIN_SECONDS;
  const dead = e.hp <= 0;
  broadcast(room, { t: 'ev', k: 'hit', id: e.id, by: b.owner, hp: e.hp, ball: b.id, T: room.tickN, x: r3(x), z: r3(z), dx: r3(b.dx), dz: r3(b.dz), dead });
  if (dead) {
    e.alive = false; e.quiz = null; e.sp = 0; e.kx = e.kz = 0;
    const owner = room.players.get(b.owner); if (owner) owner.kills++;
  }
}
function countAlive(room, team) { return plist(room).filter(p => p.team === team && p.alive).length; }
function checkEnd(room) {
  if (room.state !== 'playing') return;
  const r = countAlive(room, 'red'), b = countAlive(room, 'blue');
  if (r > 0 && b > 0) return;
  room.state = 'ended'; clearInterval(room.timer); room.timer = null;
  const winner = r === 0 && b === 0 ? null : (r > 0 ? 'red' : 'blue');
  room.result = {
    t: 'end', winner, seconds: Math.round(now() - room.startedAt),
    players: plist(room).map(p => ({ id: p.id, name: p.name, animal: p.animal, team: p.team, kills: p.kills, ok: p.answersOk, bad: p.answersBad, alive: p.alive })),
  };
  broadcast(room, room.result);
  sendLobby(room);
}
// Input dari browser datang bernomor urut & dikerjakan satu per tick, persis seperti
// prediksi di browser, supaya gerakan kendaraanmu terasa mulus (tidak tarik-ulur).
function stepInputs(p) {
  p.credit = Math.min(3, p.credit + 1);                   // batas laju (anti-curang): rata-rata 1 langkah per tick
  let n = p.inq.length > 3 ? 2 : 1;                       // antrean menumpuk -> mengejar sedikit
  let stepped = false;
  while (n-- > 0 && p.credit >= 1) {
    const inp = p.inq.shift(); if (!inp) break;
    p.credit -= 1; p.idle = 0; stepped = true;
    p.th = inp.th; p.sin = inp.st; p.ack = inp.s;
    W.stepPlayer(p, p.th, p.sin, W.DT);
  }
  if (!stepped && ++p.idle > 8) W.stepPlayer(p, 0, 0, W.DT);   // browser berhenti mengirim: kendaraan meluncur berhenti
}
function tick(room) {
  if (room.state !== 'playing') return;
  const t = now(); room.tickN++;
  const dt = W.DT;
  // detik: pintu + koneksi
  const sec = Math.floor(t);
  if (sec !== room.lastSec) {
    room.lastSec = sec;
    if (fillDoors(room)) broadcast(room, doorsMsg(room));
    let anyConn = false;
    for (const p of plist(room)) {
      if (p.conn) anyConn = true;
      else if (p.alive && p.discAt && t - p.discAt > CFG.GRACE_SECONDS) {
        p.alive = false; p.quiz = null;
        broadcast(room, { t: 'ev', k: 'dead', id: p.id, by: null, x: r3(p.x), z: r3(p.z), left: true });
      }
    }
    if (!anyConn && t - room.startedAt > 5) { for (const p of plist(room)) if (p.discAt && t - p.discAt > CFG.GRACE_SECONDS) { destroyRoom(room); return; } }
  }
  // kendaraan
  for (const p of room.players.values()) {
    if (!p.alive) continue;
    if (p.quiz) { if (t > p.quiz.deadline) finishQuiz(room, p, false, true); continue; }
    if (!p.conn) { p.sp = 0; p.kx = p.kz = 0; continue; }
    stepInputs(p);
  }
  // tabrakan antar kendaraan: tidak bisa saling menembus; benturan keras -> event 'bump'
  {
    const cars = plist(room).filter(p => p.alive && !p.quiz);
    for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i], b = cars[j];
      const c = W.collidePair(a, b);
      if (c && c.power > 3) {
        const key = a.id + '|' + b.id, last = room.bumpAt.get(key) || 0;
        if (t - last > 0.35) {
          room.bumpAt.set(key, t);
          broadcast(room, { t: 'ev', k: 'bump', a: a.id, b: b.id, x: r3(c.x), z: r3(c.z), p: r3(c.power), nx: r3(c.nx), nz: r3(c.nz), T: room.tickN });
        }
      }
    }
  }
  // bola meriam: lurus, kecepatan tetap
  for (let i = room.balls.length - 1; i >= 0; i--) {
    const b = room.balls[i];
    const step = Math.min(CFG.BALL_SPEED * dt, CFG.BALL_RANGE - b.trav);
    const nx = b.x + b.dx * step, nz = b.z + b.dz * step;
    let hit = null, hd = 1e9;
    for (const e of room.players.values()) {            // kena kendaraan lawan?
      if (e.team === b.team || !targetable(e, t)) continue;
      const d = W.pointSegDist(e.x, e.z, b.x, b.z, nx, nz);
      if (d <= CFG.BALL_RADIUS + CFG.VEHICLE_HIT_R) {
        const along = (e.x - b.x) * b.dx + (e.z - b.z) * b.dz;
        if (along < hd) { hd = along; hit = e; }
      }
    }
    if (hit) { hitVehicle(room, b, hit, nx, nz); room.balls.splice(i, 1); continue; }
    if (W.pathBlocked(b.x, b.z, nx, nz, CFG.BALL_RADIUS)) { breakBall(room, b, b.x, b.z, 'wall'); room.balls.splice(i, 1); continue; }
    b.x = nx; b.z = nz; b.trav += step;
    if (b.trav >= CFG.BALL_RANGE - 1e-6) { breakBall(room, b, b.x, b.z, 'range'); room.balls.splice(i, 1); }
  }
  checkEnd(room);
  if (room.state === 'playing') sendSnapshots(room, t);      // 30x per detik
}
function sendSnapshots(room, t) {
  const ps = plist(room);
  const parr = ps.map(p => {
    let f = 0;
    if (p.quiz) f |= 1;
    if (t < p.protectedUntil) f |= 2;
    if (!p.conn) f |= 4;
    if (!p.alive) f |= 8;
    if (t < p.spinUntil) f |= 16;
    return [p.id, r3(p.x), r3(p.z), r4(p.h), r3(p.sp), p.hp, p.ammo, f, r3(p.st)];
  });
  const barr = room.balls.map(b => [b.id, r3(b.sx), r3(b.sz), r3(b.dx), r3(b.dz), b.team === 'red' ? 0 : 1, b.t0]);
  const head = '{"t":"snap","k":' + room.tickN + ',"p":' + JSON.stringify(parr) + ',"b":' + JSON.stringify(barr);
  for (const p of ps) {
    if (!p.conn) continue;
    const warn = [];
    if (p.alive && !p.quiz) for (const b of room.balls) {
      if (b.team === p.team) continue;
      const rx = p.x - b.x, rz = p.z - b.z;
      const along = rx * b.dx + rz * b.dz;
      if (along < -1 || along > Math.min(CFG.WARN_AHEAD, CFG.BALL_RANGE - b.trav)) continue;
      if (Math.abs(rx * b.dz - rz * b.dx) <= CFG.WARN_LATERAL) warn.push([b.id, r2(Math.max(0, along) / CFG.BALL_SPEED)]);
    }
    p.conn.send(head + ',"w":' + JSON.stringify(warn) + ',"me":' + JSON.stringify([p.ack, p.epoch, r3(p.x), r3(p.z), r4(p.h), r3(p.sp), r3(p.kx), r3(p.kz), r3(p.st)]) + '}');
  }
}

// ---------- keluar / putus ----------
function destroyRoom(room) {
  if (room.timer) clearInterval(room.timer);
  for (const p of plist(room)) { if (p.conn) { send(p, { t: 'closed' }); p.conn.player = null; p.conn.room = null; } }
  rooms.delete(room.code);
}
function pickNewHost(room) {
  const c = plist(room).find(p => p.conn);
  if (c) { room.hostId = c.id; return true; }
  return false;
}
function leaveRoom(conn, voluntary) {
  const room = conn.room, p = conn.player;
  conn.room = null; conn.player = null;
  if (!room || !p) return;
  if (voluntary) {
    p.conn = null;
    if (room.state === 'playing') {
      if (p.alive) { p.alive = false; p.quiz = null; broadcast(room, { t: 'ev', k: 'dead', id: p.id, by: null, x: r3(p.x), z: r3(p.z), left: true }); }
      checkEnd(room);
    } else {
      room.players.delete(p.id);
    }
    if (room.hostId === p.id && !pickNewHost(room)) { destroyRoom(room); return; }
    if (![...room.players.values()].some(q => q.conn)) { destroyRoom(room); return; }
    sendLobby(room);
  } else {
    p.conn = null; p.discAt = now(); p.inq = [];
    if (room.state !== 'playing') sendLobby(room);
  }
}
// pembersihan berkala: pemain terputus di lobi
setInterval(() => {
  const t = now();
  for (const room of [...rooms.values()]) {
    if (room.state === 'playing') continue;
    let changed = false;
    for (const p of plist(room)) {
      if (!p.conn && p.discAt && t - p.discAt > (p.id === room.hostId ? CFG.GRACE_SECONDS : CFG.LOBBY_GRACE_SECONDS)) {
        room.players.delete(p.id); changed = true;
        if (room.hostId === p.id) pickNewHost(room);
      }
    }
    if (room.players.size === 0 || ![...room.players.values()].some(q => q.conn)) {
      if (!room.emptySince) room.emptySince = t;
      if (t - room.emptySince > CFG.GRACE_SECONDS) { destroyRoom(room); continue; }
    } else room.emptySince = 0;
    if (changed) sendLobby(room);
  }
}, 3000);

// ---------- pesan dari browser ----------
function onMessage(conn, raw) {
  let m; try { m = JSON.parse(raw); } catch { return; }
  if (!m || typeof m.t !== 'string') return;
  const err = (msg) => conn.send(JSON.stringify({ t: 'err', msg }));
  switch (m.t) {
    case 'create': {
      if (conn.room) return;
      if (rooms.size >= 200) return err('Server penuh, coba lagi nanti');
      const code = newCode(); if (!code) return err('Gagal membuat room');
      const p = makePlayer(m.name, m.animal);
      const room = { code, hostId: p.id, players: new Map([[p.id, p]]), state: 'lobby', balls: [], bumpAt: new Map(), active: [], doorCd: new Map(), nextBid: 1, tickN: 0, timer: null, emptySince: 0 };
      rooms.set(code, room); attach(conn, room, p);
      conn.send(JSON.stringify({ t: 'joined', code, you: p.id, token: p.token }));
      sendLobby(room); return;
    }
    case 'join': {
      if (conn.room) return;
      const code = String(m.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      const room = rooms.get(code);
      if (!room) return err('Kode room tidak ditemukan');
      if (room.state !== 'lobby') return err(room.state === 'playing' ? 'Permainan sudah dimulai, tidak bisa masuk' : 'Room sedang menampilkan hasil. Tunggu pembuat room membuka lobi lagi');
      if (room.players.size >= CFG.MAX_PLAYERS) return err('Room penuh (maks ' + CFG.MAX_PLAYERS + ' pemain)');
      const p = makePlayer(m.name, m.animal); p.name = uniqueName(room, p.name);
      room.players.set(p.id, p); attach(conn, room, p);
      conn.send(JSON.stringify({ t: 'joined', code, you: p.id, token: p.token }));
      sendLobby(room); return;
    }
    case 'rejoin': {
      if (conn.room) return;
      const room = rooms.get(String(m.code || '').toUpperCase());
      const p = room && [...room.players.values()].find(q => q.token === m.token);
      if (!room || !p) return conn.send(JSON.stringify({ t: 'rejoinfail' }));
      attach(conn, room, p);
      conn.send(JSON.stringify({ t: 'joined', code: room.code, you: p.id, token: p.token, back: true }));
      if (room.state === 'lobby') sendLobby(room);
      else if (room.state === 'playing') {
        send(p, startMsg(room, p)); send(p, doorsMsg(room));
        if (p.quiz) { const q = p.quiz.q; send(p, { t: 'quiz', room: W.DOORS[p.quiz.doorId].building, topic: q.topic, q: q.q, opts: p.quiz.order.map(i => q.options[i]), secs: Math.max(1, Math.round(p.quiz.deadline - now())) }); }
      } else { send(p, room.result); sendLobby(room); }
      return;
    }
    case 'start': {
      const room = conn.room, p = conn.player; if (!room || !p || room.hostId !== p.id || room.state !== 'lobby') return;
      if (plist(room).filter(q => q.conn).length < CFG.MIN_PLAYERS) return err('Minimal ' + CFG.MIN_PLAYERS + ' pemain untuk mulai');
      startGame(room); return;
    }
    case 'lobby': { // setelah selesai, host membuka lobi lagi
      const room = conn.room, p = conn.player; if (!room || !p || room.hostId !== p.id || room.state !== 'ended') return;
      room.state = 'lobby';
      for (const q of plist(room)) { q.team = null; if (!q.conn) room.players.delete(q.id); }
      sendLobby(room); return;
    }
    case 'leave': leaveRoom(conn, true); return;
    case 'in': {      // masukan kemudi: s = nomor urut, e = epoch, th = gas, st = stir
      const room = conn.room, p = conn.player; if (!room || !p || room.state !== 'playing' || !p.alive || p.quiz) return;
      if (!Number.isInteger(m.s) || m.e !== p.epoch) return;
      const th = Number(m.th), st = Number(m.st); if (!Number.isFinite(th) || !Number.isFinite(st)) return;
      if (p.inq.length >= 8) p.inq.shift();
      p.inq.push({ s: m.s, th: Math.max(-1, Math.min(1, th)), st: Math.max(-1, Math.min(1, st)) });
      return;
    }
    case 'fire': { const room = conn.room, p = conn.player; if (room && p) handleFire(room, p); return; }
    case 'enter': { const room = conn.room, p = conn.player; if (room && p) handleEnter(room, p); return; }
    case 'ans': { const room = conn.room, p = conn.player; if (room && p) handleAnswer(room, p, m.i); return; }
    case 'ping': conn.send('{"t":"pong","c":' + (Number(m.c) || 0) + '}'); return;
  }
}

// =====================================================================
//  HTTP (halaman web + API admin)
// =====================================================================
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8' };
const adminTokens = new Map();   // token -> expiry
const loginFails = new Map();    // ip -> {n, until}
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest();

function jsonRes(res, code, obj) { const b = JSON.stringify(obj); res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(b); }
function readBody(req, limit = 1 << 20) {
  return new Promise((resolve, reject) => {
    const chunks = []; let n = 0;
    req.on('data', c => { n += c.length; if (n > limit) { reject(new Error('Terlalu besar')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}
function adminAuth(req) {
  const h = req.headers.authorization || ''; const tok = h.startsWith('Bearer ') ? h.slice(7) : '';
  const exp = adminTokens.get(tok); if (!exp) return false;
  if (exp < Date.now()) { adminTokens.delete(tok); return false; }
  return true;
}
async function api(req, res, url) {
  try {
    if (url.pathname === '/api/health') return jsonRes(res, 200, { ok: true, rooms: rooms.size });
    if (url.pathname === '/api/admin/login' && req.method === 'POST') {
      const ip = req.socket.remoteAddress || '?'; const f = loginFails.get(ip);
      if (f && f.n >= 5 && f.until > Date.now()) return jsonRes(res, 429, { error: 'Terlalu banyak percobaan. Tunggu 1 menit.' });
      const body = JSON.parse(await readBody(req, 4096) || '{}');
      if (crypto.timingSafeEqual(sha(body.password), sha(ADMIN_PASSWORD))) {
        loginFails.delete(ip);
        const tok = newToken(); adminTokens.set(tok, Date.now() + 12 * 3600 * 1000);
        return jsonRes(res, 200, { token: tok, defaultPassword: ADMIN_PASSWORD === 'admin123' });
      }
      loginFails.set(ip, { n: (f && f.until > Date.now() ? f.n : 0) + 1, until: Date.now() + 60000 });
      return jsonRes(res, 401, { error: 'Password salah' });
    }
    if (url.pathname === '/api/admin/questions') {
      if (!adminAuth(req)) return jsonRes(res, 401, { error: 'Belum login' });
      if (req.method === 'GET') return jsonRes(res, 200, { questions: QUESTIONS, rooms: W.BUILDINGS.map(b => ({ id: b.id, name: b.name, doors: b.doors.length })) });
      if (req.method === 'PUT') {
        const body = JSON.parse(await readBody(req));
        const list = validateQuestions(body.questions);
        saveQuestions(list);
        return jsonRes(res, 200, { ok: true, count: list.length, questions: list });
      }
    }
    return jsonRes(res, 404, { error: 'Tidak ditemukan' });
  } catch (e) {
    return jsonRes(res, 400, { error: e.message || 'Permintaan salah' });
  }
}
function serveStatic(req, res, url) {
  let p = decodeURIComponent(url.pathname);
  if (p === '/') p = '/index.html';
  if (p === '/admin') p = '/admin.html';
  let base, rel;
  if (p.startsWith('/shared/')) { base = path.join(__dirname, 'shared'); rel = p.slice(8); }
  else { base = path.join(__dirname, 'public'); rel = p.slice(1); }
  const file = path.normalize(path.join(base, rel));
  if (!file.startsWith(base + path.sep)) { res.writeHead(403); return res.end('Forbidden'); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Tidak ditemukan'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}
export const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname.startsWith('/api/')) return api(req, res, url);
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
  if (url.pathname === '/favicon.ico') { res.writeHead(204); return res.end(); }
  serveStatic(req, res, url);
});
server.on('upgrade', (req, socket) => {
  const url = new URL(req.url, 'http://x');
  const key = req.headers['sec-websocket-key'];
  if (url.pathname !== '/ws' || !key || String(req.headers.upgrade).toLowerCase() !== 'websocket') { socket.destroy(); return; }
  const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
  const conn = new WSConn(socket);
  conns.add(conn);
  conn.onmessage = (raw) => onMessage(conn, raw);
  conn.onclose = () => { conns.delete(conn); if (conn.room) leaveRoom(conn, false); };
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  server.listen(PORT, '0.0.0.0', () => {
    console.log('==============================================');
    console.log(' Game siap!  Buka:  http://localhost:' + PORT);
    console.log(' Halaman admin:     http://localhost:' + PORT + '/admin');
    if (ADMIN_PASSWORD === 'admin123') console.log(' PERINGATAN: password admin masih "admin123". Ganti dengan ADMIN_PASSWORD.');
    console.log('==============================================');
  });
}

export const _internals = { rooms, adminTokens };
