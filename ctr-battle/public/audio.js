// =====================================================================
//  audio.js — suara & musik dibuat langsung oleh browser (WebAudio),
//  jadi tidak perlu file mp3.
// =====================================================================
let ctx = null, master = null, sfxGain = null, musicGain = null;
let muted = false, musicOn = true;
try { muted = localStorage.getItem('ctr_muted') === '1'; musicOn = localStorage.getItem('ctr_music') !== '0'; } catch (e) { /* abaikan */ }

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.9; master.connect(ctx.destination);
    sfxGain = ctx.createGain(); sfxGain.gain.value = 0.9; sfxGain.connect(master);
    musicGain = ctx.createGain(); musicGain.gain.value = musicOn ? 0.5 : 0; musicGain.connect(master);
    startMusic();
  } catch (e) { ctx = null; }
}
export const isMuted = () => muted;
export const isMusicOn = () => musicOn;
export function setMuted(v) {
  muted = !!v; try { localStorage.setItem('ctr_muted', muted ? '1' : '0'); } catch (e) { /* abaikan */ }
  if (master) master.gain.value = muted ? 0 : 0.9;
}
export function setMusic(v) {
  musicOn = !!v; try { localStorage.setItem('ctr_music', musicOn ? '1' : '0'); } catch (e) { /* abaikan */ }
  if (musicGain) musicGain.gain.value = musicOn ? 0.5 : 0;
}

function tone(freq, dur, type = 'square', vol = 0.15, slideTo = null, delay = 0, dest = null) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(dest || sfxGain);
  o.start(t); o.stop(t + dur + 0.05);
}
let noiseBuf = null;
function noise(dur, vol, f0, f1, delay = 0) {
  if (!ctx || muted) return;
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t = ctx.currentTime + delay;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass';
  f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(sfxGain);
  s.start(t); s.stop(t + dur + 0.05);
}
const clamp01 = (v) => Math.max(0, Math.min(1, v));
export const volByDist = (d) => clamp01(1.15 - d / 75);

export const sfx = {
  click() { tone(660, 0.06, 'square', 0.08); },
  shoot(v = 1) { noise(0.28, 0.35 * v, 3000, 300); tone(420, 0.3, 'sawtooth', 0.12 * v, 90); },
  cannon(v = 1) { noise(0.4, 0.55 * v, 1600, 110); tone(160, 0.32, 'sine', 0.38 * v, 48); },
  thud(v = 1) { noise(0.28, 0.45 * v, 900, 90); tone(95, 0.22, 'sine', 0.28 * v, 40); },
  crash(v = 1) { noise(0.22, 0.6 * v, 1400, 140); tone(150, 0.16, 'square', 0.22 * v, 55); tone(70, 0.2, 'sine', 0.3 * v, 40); },
  boom(v = 1) { noise(0.7, 0.7 * v, 1800, 60); tone(120, 0.5, 'sine', 0.35 * v, 35); },
  warn() { tone(980, 0.09, 'square', 0.13); tone(740, 0.09, 'square', 0.13, null, 0.11); },
  hit() { tone(300, 0.25, 'square', 0.22, 70); noise(0.2, 0.3, 1200, 200); },
  door() { tone(520, 0.08, 'triangle', 0.18); tone(780, 0.12, 'triangle', 0.18, null, 0.08); },
  correct() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.16, 'triangle', 0.2, null, i * 0.09)); },
  wrong() { tone(220, 0.3, 'sawtooth', 0.18, 110); tone(160, 0.35, 'sawtooth', 0.18, 70, 0.18); },
  empty() { tone(180, 0.08, 'square', 0.1); },
  go() { [392, 392, 523].forEach((f, i) => tone(f, 0.18, 'square', 0.14, null, i * 0.16)); },
  win() { [523, 659, 784, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, 'triangle', 0.22, null, i * 0.13)); },
  lose() { [392, 349, 311, 262].forEach((f, i) => tone(f, 0.3, 'triangle', 0.2, null, i * 0.2)); },
};

// ---------- musik latar sederhana ----------
const BPM = 132, STEP = 60 / BPM / 2;
const BASS = [110, 0, 110, 0, 131, 0, 131, 0, 98, 0, 98, 0, 147, 0, 131, 0];
const ARP = [440, 523, 659, 523, 440, 523, 659, 784, 392, 494, 587, 494, 440, 587, 698, 587];
let nextTime = 0, stepIdx = 0, musicTimer = null;
function startMusic() {
  if (musicTimer) return;
  nextTime = ctx.currentTime + 0.1; stepIdx = 0;
  musicTimer = setInterval(() => {
    if (!ctx) return;
    while (nextTime < ctx.currentTime + 0.3) {
      if (musicOn && !muted) {
        const i = stepIdx % 16, dly = Math.max(0, nextTime - ctx.currentTime);
        if (BASS[i]) tone(BASS[i], STEP * 1.6, 'square', 0.05, null, dly, musicGain);
        tone(ARP[i], STEP * 0.9, 'triangle', 0.05, null, dly, musicGain);
        if (i % 2 === 0) noise(0.04, 0.05, 9000, 5000, dly);
      }
      nextTime += STEP; stepIdx++;
    }
  }, 100);
}
