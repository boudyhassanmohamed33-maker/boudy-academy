// BoUdy Quest sounds: an original tune and short effects made in the browser (Web Audio), with no music files.
// Nothing plays before the student's first tap (browsers require it). The mute choice is kept on this device.
// On iPhones that support it, the sound follows the silent switch.

const KEY = 'baQuestMute';
// the tune: 4 bars of 8 steps; numbers are steps of the theme's scale, -1 = rest
const MELODY = [
  [0, 2, 4, 2, 3, 4, 5, -1],
  [4, 3, 2, 0, 1, 2, -1, -1],
  [0, 2, 4, 5, 7, 5, 4, -1],
  [3, 2, 1, 2, 0, -1, 0, -1],
];
const BASS = [0, -3, 5, 7];          // semitones from the root, one per bar
const SCALES = { major: [0, 2, 4, 7, 9, 12, 14, 16], minor: [0, 3, 5, 7, 10, 12, 15, 17] };
const MOOD = {
  grass: { root: 60, scale: 'major', bpm: 118, wave: 'square' },
  wood: { root: 57, scale: 'major', bpm: 108, wave: 'triangle' },
  ice: { root: 67, scale: 'major', bpm: 112, wave: 'sine' },
  fire: { root: 57, scale: 'minor', bpm: 132, wave: 'sawtooth' },
  sand: { root: 62, scale: 'minor', bpm: 100, wave: 'triangle' },
  cloud: { root: 65, scale: 'major', bpm: 104, wave: 'sine' },
  menu: { root: 60, scale: 'major', bpm: 96, wave: 'triangle' },
};
const hz = (m) => 440 * 2 ** ((m - 69) / 12);

let ctx = null; let master = null; let musicBus = null; let timer = null; let mood = MOOD.menu; let nextAt = 0; let stepNo = 0;
let muted = typeof window !== 'undefined' && (() => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } })();
let wantMusic = false;

export const isMuted = () => !!muted;

function ensure() {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch { /* not supported */ }
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.6; master.connect(ctx.destination);
    musicBus = ctx.createGain(); musicBus.gain.value = 0.22; musicBus.connect(master);
    document.addEventListener('visibilitychange', () => { if (!ctx) return; if (document.hidden) ctx.suspend(); else if (wantMusic || !muted) ctx.resume(); });
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

// call from a tap or key press: unlocks sound in the browser
export function unlock() { ensure(); }

function note(freq, at, dur, wave, vol, bus) {
  const o = ctx.createOscillator(); const g = ctx.createGain();
  o.type = wave; o.frequency.setValueAtTime(freq, at);
  g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g); g.connect(bus || master); o.start(at); o.stop(at + dur + 0.02);
}
function noise(at, dur, vol, bus) {
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate); const ch = buf.getChannelData(0);
  for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const s = ctx.createBufferSource(); const g = ctx.createGain(); const f = ctx.createBiquadFilter();
  f.type = 'highpass'; f.frequency.value = 5000; g.gain.value = vol;
  s.buffer = buf; s.connect(f); f.connect(g); g.connect(bus || master); s.start(at);
}
function sweep(from, to, dur, wave, vol) {
  if (!ensure() || muted) return;
  const at = ctx.currentTime; const o = ctx.createOscillator(); const g = ctx.createGain();
  o.type = wave; o.frequency.setValueAtTime(from, at); o.frequency.exponentialRampToValueAtTime(to, at + dur);
  g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g); g.connect(master); o.start(at); o.stop(at + dur + 0.02);
}
function tones(list, wave = 'square', vol = 0.12, gap = 0.08) {
  if (!ensure() || muted) return;
  const at = ctx.currentTime + 0.01;
  list.forEach((m, i) => note(hz(m), at + i * gap, gap * 1.6, wave, vol));
}

// the background tune, scheduled a little ahead so it never stutters
function schedule() {
  if (!ctx) return;
  const eighth = 60 / mood.bpm / 2;
  const sc = SCALES[mood.scale];
  while (nextAt < ctx.currentTime + 0.3) {
    const bar = Math.floor(stepNo / 8) % 4; const pos = stepNo % 8;
    const deg = MELODY[bar][pos];
    if (deg >= 0) note(hz(mood.root + sc[deg % sc.length] + (deg >= sc.length ? 12 : 0)), nextAt, eighth * 0.9, mood.wave, 0.16, musicBus);
    if (pos % 2 === 0) note(hz(mood.root - 24 + BASS[bar] + (pos === 4 ? 7 : 0)), nextAt, eighth * 1.7, 'triangle', 0.3, musicBus);
    if (pos % 2 === 1) noise(nextAt, 0.03, 0.08, musicBus);
    nextAt += eighth; stepNo++;
  }
}

// level: the tune gets a little faster every level (up to 40 beats a minute faster)
export function startMusic(theme = 'menu', level = 1) {
  wantMusic = true;
  const base = MOOD[theme] || MOOD.menu;
  mood = { ...base, bpm: base.bpm + Math.min(40, Math.max(0, (Number(level) || 1) - 1) * 3) };
  if (!ensure()) return;
  if (!timer) { nextAt = ctx.currentTime + 0.05; stepNo = 0; timer = setInterval(schedule, 100); schedule(); }
}
export function stopMusic() {
  wantMusic = false;
  if (timer) { clearInterval(timer); timer = null; }
}

export function setMuted(v) {
  muted = !!v;
  try { localStorage.setItem(KEY, muted ? '1' : '0'); } catch { /* private mode */ }
  if (ctx && master) master.gain.setTargetAtTime(muted ? 0 : 0.6, ctx.currentTime, 0.05);
  return muted;
}

export const sfx = {
  jump: () => { sweep(330, 760, 0.12, 'square', 0.07); sweep(660, 1320, 0.1, 'sine', 0.04); },
  bounce: () => sweep(260, 900, 0.22, 'sine', 0.14),
  star: () => tones([88, 95], 'square', 0.08, 0.06),
  land: () => {},
  crack: () => { if (ensure() && !muted) noise(ctx.currentTime, 0.12, 0.25); },
  hurt: () => sweep(440, 70, 0.45, 'sawtooth', 0.12),
  fall: () => sweep(700, 90, 0.6, 'sine', 0.16),
  lose: () => tones([67, 63, 60, 55], 'triangle', 0.16, 0.14),
  win: () => tones([72, 76, 79, 84, 88], 'square', 0.1, 0.09),
  right: () => tones([76, 83], 'triangle', 0.16, 0.1),
  wrong: () => tones([52, 48], 'sawtooth', 0.08, 0.14),
  tap: () => tones([84], 'sine', 0.06, 0.05),
  stomp: () => sweep(500, 140, 0.16, 'square', 0.12),
  door: () => tones([79, 74, 79], 'triangle', 0.09, 0.09),
  power: () => { tones([72, 79, 84, 91], 'triangle', 0.07, 0.1); sweep(300, 1200, 0.35, 'sine', 0.06); },
  zap: () => { sweep(1200, 200, 0.18, 'square', 0.09); if (ensure() && !muted) noise(ctx.currentTime, 0.08, 0.12); },
  powerEnd: () => sweep(700, 260, 0.3, 'triangle', 0.08),
  // the hero's moves: a whoosh for the dash, a scrape for the slide, a quick swing and a solid hit for the punch
  dash: () => { sweep(180, 1400, 0.16, 'sawtooth', 0.05); if (ensure() && !muted) noise(ctx.currentTime, 0.14, 0.18); },
  slide: () => { if (ensure() && !muted) { noise(ctx.currentTime, 0.3, 0.14); sweep(220, 120, 0.25, 'triangle', 0.06); } },
  swing: () => sweep(900, 300, 0.09, 'triangle', 0.07),
  smash: () => { sweep(260, 60, 0.18, 'square', 0.13); if (ensure() && !muted) noise(ctx.currentTime, 0.06, 0.3); },
};
