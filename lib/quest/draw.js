// BoUdy Quest: drawing one frame on a canvas (no browser code apart from the 2D context it is given).
import { PHYS, platX, fireState, enemyX, enemyY, enemySize, powerOn, orbAt, POWER, MOVE, isDash, isSlide, isHit } from './engine';

const SKY = {
  grass: ['#7cc8f2', '#e4f6ff'], wood: ['#f7c784', '#fff1dc'], ice: ['#a9dcfa', '#f2fbff'],
  fire: ['#2a0d10', '#6e1d12'], sand: ['#f6cf72', '#fff4d2'], cloud: ['#9fb0ff', '#eef0ff'],
};
const PLAT = {
  normal: { grass: ['#8a5a2b', '#4caf50'], wood: ['#a0632a', '#c58a4a'], ice: ['#8aa3b5', '#e7f6ff'], fire: ['#4a4a55', '#6c6c78'], sand: ['#c9a25a', '#e3c47e'], cloud: ['#ffffff', '#ffffff'] },
  ice: ['#bfe9ff', '#ffffff'], sand: ['#e0b866', '#f3d68f'], crumble: ['#8b5a2b', '#b07a3f'], fire: ['#3b3b44', '#5c5c66'], bounce: ['#ffd6f0', '#ff8fcf'],
};

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h); ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r); ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
}
function star(ctx, x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5; const rad = i % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad); }
  ctx.closePath();
}

// the scenery behind the level: a few soft shapes that move slower than the level
function scenery(ctx, L, cam, vw, vh, t) {
  const th = L.theme;
  ctx.save();
  L.deco.forEach((d, i) => {
    const x = ((d.x * vw * 2 - cam.x * d.z) % (vw * 2) + vw * 2) % (vw * 2) - vw * 0.5;
    if (th === 'grass' || th === 'sand') {
      ctx.fillStyle = th === 'grass' ? `rgba(60,140,70,${0.12 + d.z * 0.2})` : `rgba(210,160,70,${0.15 + d.z * 0.2})`;
      ctx.beginPath(); ctx.ellipse(x, vh * (0.8 + d.y * 0.25) - cam.y * d.z * 0.2, 90 * d.s, 40 * d.s, 0, Math.PI, 0); ctx.fill();
    } else if (th === 'wood') {
      ctx.fillStyle = `rgba(90,60,30,${0.12 + d.z * 0.2})`;
      const y = vh * (0.55 + d.y * 0.4) - cam.y * d.z * 0.2;
      ctx.fillRect(x - 4, y, 8, vh); ctx.beginPath(); ctx.arc(x, y, 26 * d.s, 0, Math.PI * 2); ctx.fill();
    } else if (th === 'ice') {
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      const y = ((d.y * vh + t * 30 * d.s) % vh);
      ctx.beginPath(); ctx.arc(x, y, 1.5 + d.s * 1.5, 0, Math.PI * 2); ctx.fill();
    } else if (th === 'fire') {
      ctx.fillStyle = `rgba(255,${120 + Math.floor(d.z * 200)},40,${0.35 + d.z})`;
      const y = vh - ((d.y * vh + t * 50 * d.s) % vh);
      ctx.beginPath(); ctx.arc(x, y, 1.2 + d.s * 1.3, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = `rgba(255,255,255,${0.35 + d.z})`;
      const y = vh * d.y * 0.8 - cam.y * d.z * 0.1;
      ctx.beginPath(); ctx.ellipse(x, y, 40 * d.s, 14 * d.s, 0, 0, Math.PI * 2); ctx.fill();
    }
    void i;
  });
  ctx.restore();
}

// the hero: an original, strong BoUdy character (broad shoulders, arms, a blue pen mark on the chest), with Boudy's photo as the head
// the hero: an original athlete in a dark suit with orange stripes, orange gloves and a scarf that flies with
// the speed. Drawn facing right around its own centre, then flipped for the other way. o: run, air, face, tint,
// pose ('run', 'air', 'dash', 'slide', 'hit'), t (time), speed
function limb(ctx, x0, y0, a, bend, l1, l2) {
  const kx = x0 + Math.sin(a) * l1; const ky = y0 + Math.cos(a) * l1;
  const fx = kx + Math.sin(a - bend) * l2; const fy = ky + Math.cos(a - bend) * l2;
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(kx, ky); ctx.lineTo(fx, fy); ctx.stroke();
  return [fx, fy, a - bend];
}
function body(ctx, x, y, w, o) {
  const { run = 0, air = false, face = 1, tint = null, pose = 'run', t = 0, speed = 0 } = o;
  const cx = x + w / 2;
  const moving = speed > 12;
  const ph = run / 8;
  const SUIT = tint || '#17213d'; const SUIT2 = tint || '#22305a'; const ORANGE = tint || '#ff7a1a'; const SKIN = tint || '#c98b5a';
  ctx.save(); ctx.translate(cx, y); ctx.scale(face, 1);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  // the scarf flies behind, longer and flatter the faster he goes
  if (!tint) {
    const len = 4 + Math.min(1, speed / 300) * 5 + (pose === 'dash' ? 4 : 0);
    let px = -2; let py = 18;
    for (let i = 1; i <= 5; i++) {
      const wave = Math.sin(t * 14 - i * 0.9) * (0.4 + i * 0.5);
      // on a slide the body lies back, so the scarf goes "up" here to trail flat behind in the game
      const nx = pose === 'slide' ? -2 - i * len * 0.4 + wave : -2 - i * len * (moving || air ? 0.9 : 0.55);
      const ny = pose === 'slide' ? 18 - i * len * 0.85 : 18 + i * (moving || air ? 0.6 : 2.2) + wave;
      ctx.strokeStyle = i % 2 ? '#ff7a1a' : '#ff9a3c'; ctx.lineWidth = 6 - i * 0.8;
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(nx, ny); ctx.stroke(); px = nx; py = ny;
    }
  }
  // legs: two joints each, a real running stride
  let aF; let aB; let bF; let bB;
  if (pose === 'slide') { aF = 0.1; bF = -0.05; aB = 0.75; bB = 1.5; }
  else if (pose === 'dash') { aF = 0.9; bF = 1.1; aB = -0.8; bB = 0.4; }
  else if (air) { aF = 0.7; bF = 1.3; aB = -0.35; bB = 0.5; }
  else if (moving) { const s1 = Math.sin(ph); aF = s1 * 0.75; aB = -s1 * 0.75; bF = 0.25 + Math.max(0, -s1) * 1.1; bB = 0.25 + Math.max(0, s1) * 1.1; }
  else { aF = 0.12; aB = -0.08; bF = 0.05; bB = 0.05; }
  const shoe = (f) => {
    ctx.save(); ctx.translate(f[0], f[1]); ctx.rotate(-f[2] * 0.4);
    ctx.fillStyle = tint || '#f4f6fb'; rr(ctx, -3, -2, 9, 4.2, 2); ctx.fill();
    if (!tint) { ctx.fillStyle = '#ff7a1a'; ctx.fillRect(-3, 1.4, 9, 1.4); }
    ctx.restore();
  };
  ctx.strokeStyle = tint || '#0f1830'; ctx.lineWidth = 5.6;
  shoe(limb(ctx, -1, 29, aB, bB, 6, 5.6));
  // the back arm (behind the body)
  const sw = moving && pose === 'run' && !air ? Math.sin(ph) * 0.9 : 0;
  ctx.strokeStyle = tint || '#121a32'; ctx.lineWidth = 4.8;
  let hb;
  if (pose === 'slide') hb = limb(ctx, 0, 20, -0.9, 0.5, 6, 5.5);
  else if (pose === 'dash') hb = limb(ctx, 0, 20, -1.9, 0.2, 6, 5.5);
  else if (air) hb = limb(ctx, 0, 20, -2.3, 0.4, 6, 5.5);
  else hb = limb(ctx, 0, 20, sw * 0.9, -0.9 - Math.max(0, sw) * 0.5, 6, 5.5);
  ctx.fillStyle = tint || '#e0621a'; ctx.beginPath(); ctx.arc(hb[0], hb[1], 2.9, 0, Math.PI * 2); ctx.fill();
  // the torso: wide shoulders, narrow waist, leaning into the run
  const lean = pose === 'dash' ? 0 : moving && !air ? 2.2 : 0.6;
  ctx.fillStyle = SUIT;
  ctx.beginPath(); ctx.moveTo(-6 + lean, 16.5); ctx.quadraticCurveTo(1 + lean, 14.5, 8 + lean, 17.5);
  ctx.lineTo(5, 30); ctx.lineTo(-5, 30); ctx.closePath(); ctx.fill();
  if (!tint) {
    // the chest panel, the orange stripes and the belt
    ctx.fillStyle = SUIT2; ctx.beginPath(); ctx.moveTo(-1 + lean, 17); ctx.lineTo(7 + lean, 18); ctx.lineTo(4.6, 27); ctx.lineTo(-0.5, 27); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = ORANGE; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(-5 + lean, 18.5); ctx.lineTo(-2.5, 29); ctx.moveTo(7.5 + lean, 19); ctx.lineTo(4.6, 29); ctx.stroke();
    ctx.fillStyle = '#0b1222'; ctx.fillRect(-5.5, 28, 11, 3);
    ctx.fillStyle = ORANGE; ctx.fillRect(-1.2, 28.3, 3, 2.4);
    // the BoUdy mark: a small blue pen stroke on the chest
    ctx.strokeStyle = '#4b8dff'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(1 + lean, 25); ctx.lineTo(5.5 + lean, 20); ctx.stroke();
  }
  // the front leg over the body
  ctx.strokeStyle = tint || '#1b2747'; ctx.lineWidth = 5.6;
  shoe(limb(ctx, 1, 29, aF, bF, 6, 5.6));
  if (!tint && pose !== 'slide') { ctx.fillStyle = ORANGE; ctx.beginPath(); ctx.arc(1 + Math.sin(aF) * 6, 29 + Math.cos(aF) * 6, 1.5, 0, Math.PI * 2); ctx.fill(); }
  // the front arm: a straight punch, or swinging with the run
  ctx.strokeStyle = SUIT; ctx.lineWidth = 5;
  let hf;
  if (pose === 'hit') { ctx.beginPath(); ctx.moveTo(2 + lean, 19.5); ctx.lineTo(16, 19.5); ctx.stroke(); hf = [17.5, 19.5]; }
  else if (pose === 'slide') hf = limb(ctx, 1, 20, 2.3, 0.2, 6, 5.5);
  else if (pose === 'dash') hf = limb(ctx, 2, 20, 1.75, -0.2, 6, 5.5);
  else if (air) hf = limb(ctx, 2, 20, 2.5, -0.5, 6, 5.5);
  else hf = limb(ctx, 2, 20, -sw * 0.9, -0.9 - Math.max(0, -sw) * 0.5, 6, 5.5);
  ctx.fillStyle = ORANGE; ctx.beginPath(); ctx.arc(hf[0], hf[1], pose === 'hit' ? 4.2 : 3.1, 0, Math.PI * 2); ctx.fill();
  if (!tint) {
    ctx.fillStyle = SKIN; ctx.fillRect(-2, 14.5, 4, 3.5);   // neck
  }
  ctx.restore();
}

function player(ctx, st, img, t) {
  const x = st.x; const y = st.y; const w = PHYS.w;
  const air = st.ground === null;
  const pw = powerOn(st);
  const speed = Math.abs(st.vx);
  const pose = isHit(st) ? 'hit' : isSlide(st) && !air ? 'slide' : isDash(st) ? 'dash' : air ? 'air' : 'run';
  const o = { run: st.run, air, face: st.face, pose, t, speed };
  const cx = x + w / 2;
  ctx.save();
  // BoUdy mirrors: two copies that follow a moment behind
  if (pw === 'clone' && st.trail.length) {
    [8, 18].forEach((k, i) => {
      const at = st.trail[Math.max(0, st.trail.length - 1 - k)];
      if (!at) return;
      ctx.globalAlpha = 0.45 - i * 0.12;
      body(ctx, at[0], at[1], w, { ...o, run: st.run - k * 3, tint: '#3b2a7a' });
      ctx.beginPath(); ctx.arc(at[0] + w / 2, at[1] + 8, 11, 0, Math.PI * 2); ctx.fillStyle = '#3b2a7a'; ctx.fill();
    });
    ctx.globalAlpha = 1;
  }
  // the golden aura: a warm glow and rising sparks
  if (pw === 'sage') {
    const gl = ctx.createRadialGradient(cx, y + 20, 4, cx, y + 20, 40);
    gl.addColorStop(0, 'rgba(255,214,90,0.75)'); gl.addColorStop(1, 'rgba(255,214,90,0)');
    ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(cx, y + 20, 40, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd65a';
    for (let i = 0; i < 5; i++) { const k = (t * 1.6 + i / 5) % 1; ctx.globalAlpha = 1 - k; ctx.fillRect(x + 2 + ((i * 7) % w), y + 36 - k * 44, 2, 4); }
    ctx.globalAlpha = 1;
  }
  // the dash: blue after-images and speed lines behind
  if (pose === 'dash') {
    [3, 2, 1].forEach((k) => {
      ctx.globalAlpha = 0.12 * (4 - k);
      body(ctx, x - st.face * k * 11, y, w, { ...o, tint: '#6ee7ff' });
    });
    ctx.globalAlpha = 0.8; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      const ly = y + 8 + i * 8; const lx = st.face > 0 ? x - 6 - (i % 2) * 8 : x + w + 6 + (i % 2) * 8;
      ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx - st.face * (16 + (i % 2) * 10), ly); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  // the slide: dust kicked up at the feet
  if (pose === 'slide') {
    ctx.fillStyle = 'rgba(170,150,120,0.55)';
    for (let i = 0; i < 4; i++) { const k = (t * 5 + i / 4) % 1; ctx.globalAlpha = 0.7 * (1 - k); ctx.beginPath(); ctx.arc(cx - st.face * (6 + k * 22), y + 38 - k * 8, 2 + k * 4, 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = 1;
  }
  // the whole hero leans with the move: forward on a dash, low and back on a slide
  ctx.save();
  if (pose === 'dash') { ctx.translate(cx, y + 40); ctx.rotate(st.face * 0.32); ctx.translate(-cx, -(y + 40)); }
  if (pose === 'slide') { ctx.translate(cx, y + 37); ctx.rotate(-st.face * 1.15); ctx.translate(-cx, -(y + 30)); }
  body(ctx, x, y, w, o);
  // head: Boudy's photo in a circle, with an orange headband ring
  const cy = y + 8.5; const r = 10;
  ctx.beginPath(); ctx.arc(cx, cy, r + 2.2, 0, Math.PI * 2); ctx.fillStyle = pw === 'sage' ? '#ffd65a' : '#ff7a1a'; ctx.fill();
  ctx.beginPath(); ctx.arc(cx, cy, r + 0.8, 0, Math.PI * 2); ctx.fillStyle = '#ffffff'; ctx.fill();
  ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  if (img && img.complete && img.naturalWidth) ctx.drawImage(img, cx - r, cy - r, r * 2, r * 2);
  else { ctx.fillStyle = '#023344'; ctx.fillRect(cx - r, cy - r, r * 2, r * 2); }
  ctx.restore();
  ctx.restore();
  // the punch lands with a bright burst
  if (pose === 'hit') {
    const k = (t - st.hitAt) / MOVE.hit.secs;
    const bx = st.face > 0 ? x + w + 18 : x - 18; const by = y + 19.5; const R = 6 + k * 10;
    ctx.globalAlpha = Math.max(0, 1 - k); ctx.fillStyle = '#ffd65a'; ctx.beginPath();
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; const rr2 = i % 2 ? R * 0.45 : R; ctx.lineTo(bx + Math.cos(a) * rr2, by + Math.sin(a) * rr2); }
    ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;
  }
  // the spinning energy orb
  if (pw === 'orb') {
    const or = orbAt(st);
    const og = ctx.createRadialGradient(or.x, or.y, 1, or.x, or.y, 12);
    og.addColorStop(0, '#ffffff'); og.addColorStop(0.4, '#6ee7ff'); og.addColorStop(1, 'rgba(47,123,255,0)');
    ctx.fillStyle = og; ctx.beginPath(); ctx.arc(or.x, or.y, 12, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(110,231,255,0.35)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse(cx, y + PHYS.h / 2, POWER.orb.reach, POWER.orb.reach * 0.7, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}

// power gems: a glowing gem with its own sign
const GEM = { clone: ['#7b4bd8', '👥'], orb: ['#2f7bff', '🌀'], sage: ['#f5a623', '✨'] };
function gem(ctx, g, t) {
  const [c, ic] = GEM[g.kind] || GEM.orb;
  const y = g.y + Math.sin(t * 3 + g.x) * 4;
  const halo = ctx.createRadialGradient(g.x, y, 2, g.x, y, 22);
  halo.addColorStop(0, `${c}cc`); halo.addColorStop(1, `${c}00`);
  ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(g.x, y, 22, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = c; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(g.x, y - 13); ctx.lineTo(g.x + 11, y); ctx.lineTo(g.x, y + 13); ctx.lineTo(g.x - 11, y); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(ic, g.x, y + 1);
}

// monsters: each kind has its own shape and colours
function monster(ctx, L, e, t, th) {
  const { w, h } = enemySize(e);
  const ex = enemyX(L, e, t); const ey = enemyY(L, e, t);
  const p = L.plats[e.p];
  const eyes = (lx, rx, yy, mad) => {
    ctx.fillStyle = mad ? '#ffef5a' : '#ffffff'; ctx.beginPath(); ctx.arc(lx, yy, 3.5, 0, Math.PI * 2); ctx.arc(rx, yy, 3.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#000000'; ctx.beginPath(); ctx.arc(lx + 1, yy + 1, 1.6, 0, Math.PI * 2); ctx.arc(rx + 1, yy + 1, 1.6, 0, Math.PI * 2); ctx.fill();
  };
  if (e.type === 'bat') {
    // a shadow bat: a dark body with beating wings
    const flap = Math.sin(t * 18 + e.ph) * 6;
    ctx.fillStyle = '#2a1840';
    ctx.beginPath(); ctx.moveTo(ex + w / 2 - 5, ey + 6); ctx.lineTo(ex - 6, ey + 2 - flap); ctx.lineTo(ex + 2, ey + 12); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(ex + w / 2 + 5, ey + 6); ctx.lineTo(ex + w + 6, ey + 2 - flap); ctx.lineTo(ex + w - 2, ey + 12); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#4a2a6e'; rr(ctx, ex + 5, ey, w - 10, h, 7); ctx.fill();
    eyes(ex + w / 2 - 4, ex + w / 2 + 4, ey + 6, true);
    ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.beginPath(); ctx.ellipse(ex + w / 2, p.y - 1, 9, 2, 0, 0, Math.PI * 2); ctx.fill();
    return;
  }
  if (e.type === 'horn') {
    // a horned beetle: spikes on its back, so you cannot jump on it
    ctx.fillStyle = '#2e7d32'; rr(ctx, ex, ey + 4, w, h - 4, 8); ctx.fill();
    ctx.fillStyle = '#e0e0e0';
    for (let k = 3; k < w - 3; k += 6) { ctx.beginPath(); ctx.moveTo(ex + k, ey + 6); ctx.lineTo(ex + k + 3, ey - 2); ctx.lineTo(ex + k + 6, ey + 6); ctx.fill(); }
    ctx.fillStyle = '#1d2b4a'; ctx.fillRect(ex + 3, p.y - 3, 6, 3); ctx.fillRect(ex + w - 9, p.y - 3, 6, 3);
    eyes(ex + 8, ex + w - 8, ey + 12, true);
    return;
  }
  if (e.type === 'golem') {
    // a rock giant: big, cracked when hit once
    ctx.fillStyle = '#6d5f55'; rr(ctx, ex, ey, w, h, 7); ctx.fill();
    ctx.fillStyle = '#8a7a6e'; rr(ctx, ex + 3, ey + 3, w - 6, 8, 4); ctx.fill();
    ctx.fillStyle = '#4e433c'; ctx.fillRect(ex - 4, ey + 10, 5, 12); ctx.fillRect(ex + w - 1, ey + 10, 5, 12);
    if (e.hp < 2) { ctx.strokeStyle = '#2b2420'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(ex + 8, ey + 4); ctx.lineTo(ex + 14, ey + 14); ctx.lineTo(ex + 10, ey + 22); ctx.stroke(); }
    eyes(ex + 11, ex + w - 11, ey + 13, true);
    ctx.strokeStyle = '#1d2b4a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(ex + 10, ey + 21); ctx.lineTo(ex + w - 10, ey + 21); ctx.stroke();
    return;
  }
  // the grumpy blob
  const hop = Math.abs(Math.sin(t * e.sp * 3)) * 2;
  ctx.fillStyle = th === 'fire' ? '#ffb020' : th === 'ice' ? '#3a6fd8' : '#c2185b';
  rr(ctx, ex, ey - hop, w, h, 9); ctx.fill();
  ctx.fillStyle = '#1d2b4a'; ctx.fillRect(ex + 3, p.y - 3, 6, 3); ctx.fillRect(ex + w - 9, p.y - 3, 6, 3);
  eyes(ex + 8, ex + 16, ey + 7 - hop, false);
  ctx.strokeStyle = '#1d2b4a'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(ex + 5, ey + 3 - hop); ctx.lineTo(ex + 10, ey + 5 - hop); ctx.moveTo(ex + 19, ey + 3 - hop); ctx.lineTo(ex + 14, ey + 5 - hop); ctx.stroke();
}

// draw one frame. view: { w, h } in world pixels; cam: { x, y } top-left of the view
export function drawFrame(ctx, st, cam, view, img) {
  const L = st.level; const th = L.theme; const t = st.t;
  const [a, b] = SKY[th] || SKY.grass;
  const g = ctx.createLinearGradient(0, 0, 0, view.h); g.addColorStop(0, a); g.addColorStop(1, b);
  ctx.fillStyle = g; ctx.fillRect(0, 0, view.w, view.h);
  scenery(ctx, L, cam, view.w, view.h, t);
  ctx.save(); ctx.translate(-cam.x, -cam.y);
  // lava or a soft ground far below
  const floor = L.lowest + 300;
  if (floor < cam.y + view.h + 40) {
    ctx.fillStyle = th === 'fire' ? '#ff5a1f' : th === 'ice' ? '#7fb6d6' : th === 'cloud' ? 'rgba(255,255,255,0.6)' : 'rgba(0,0,0,0.12)';
    ctx.fillRect(cam.x, floor, view.w, view.h + 400);
  }
  for (const p of L.plats) {
    const px = platX(p, t);
    if (px > cam.x + view.w + 20 || px + p.w < cam.x - 20 || p.y > cam.y + view.h + 40 || p.y < cam.y - 60) continue;
    const c = st.crumble[p.i];
    if (p.kind === 'crumble' && c && c.fall !== undefined) continue;
    const shake = p.kind === 'crumble' && c && c.fall === undefined ? Math.sin(t * 60) * 1.5 : 0;
    const colors = p.kind === 'normal' ? PLAT.normal[th] || PLAT.normal.grass : PLAT[p.kind] || PLAT.normal.grass;
    const h = th === 'cloud' && p.kind === 'normal' ? 16 : 20;
    ctx.fillStyle = colors[0]; rr(ctx, px + shake, p.y, p.w, h, th === 'cloud' ? 8 : 4); ctx.fill();
    ctx.fillStyle = colors[1]; rr(ctx, px + shake, p.y, p.w, 6, 3); ctx.fill();
    if (p.kind === 'crumble' || (th === 'wood' && p.kind === 'normal')) {
      ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 1;
      for (let k = 18; k < p.w; k += 18) { ctx.beginPath(); ctx.moveTo(px + shake + k, p.y + 6); ctx.lineTo(px + shake + k, p.y + h); ctx.stroke(); }
    }
    if (p.kind === 'ice') { ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fillRect(px + 8, p.y + 9, Math.min(30, p.w / 3), 3); }
    if (p.kind === 'bounce') { ctx.fillStyle = '#ff5cb8'; for (let k = 10; k < p.w - 6; k += 16) { ctx.beginPath(); ctx.arc(px + k, p.y + 2, 4, Math.PI, 0); ctx.fill(); } }
    if (p.kind === 'fire') {
      const fs = fireState(L, p, t);
      if (fs !== 'off') {
        const flick = fs === 'warn' ? (Math.floor(t * 12) % 2 ? 0.25 : 0.6) : 1;
        for (let k = 6; k < p.w - 4; k += 12) {
          const fh = (fs === 'on' ? 22 : 8) + Math.sin(t * 20 + k) * 4;
          ctx.fillStyle = `rgba(255,${100 + (k * 7) % 100},20,${flick})`;
          ctx.beginPath(); ctx.moveTo(px + k - 6, p.y); ctx.quadraticCurveTo(px + k, p.y - fh * 1.4, px + k + 6, p.y); ctx.fill();
        }
      } else { ctx.fillStyle = 'rgba(255,120,40,0.5)'; ctx.fillRect(px + 4, p.y + 2, p.w - 8, 2); }
    }
    if (p.goal) {
      ctx.fillStyle = '#1d2b4a'; ctx.fillRect(px + p.w - 34, p.y - 70, 4, 70);
      ctx.fillStyle = '#f07a1a'; ctx.beginPath(); ctx.moveTo(px + p.w - 30, p.y - 70); ctx.lineTo(px + p.w - 30 + 30 + Math.sin(t * 6) * 3, p.y - 60); ctx.lineTo(px + p.w - 30, p.y - 50); ctx.fill();
    }
  }
  for (const s of L.stars) {
    if (s.got || s.x < cam.x - 20 || s.x > cam.x + view.w + 20) continue;
    ctx.fillStyle = '#ffcf26'; ctx.strokeStyle = '#c98a00'; ctx.lineWidth = 1.5;
    star(ctx, s.x, s.y + Math.sin(t * 4 + s.x) * 3, 9); ctx.fill(); ctx.stroke();
  }
  // question doors: a small gate with a question mark; it opens (and fades) once answered
  for (const d of L.doors) {
    if (d.x < cam.x - 40 || d.x > cam.x + view.w + 40) continue;
    const x = d.x - 15; const y = d.y - 46;
    ctx.globalAlpha = d.done ? 0.35 : 1;
    ctx.fillStyle = '#1d2b4a'; rr(ctx, x - 3, y - 3, 36, 49, 10); ctx.fill();
    ctx.fillStyle = d.done ? '#4caf50' : '#7b4bd8'; rr(ctx, x, y, 30, 46, 8); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 22px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(d.done ? '✓' : '?', d.x, y + 22 + (d.done ? 0 : Math.sin(t * 5) * 2));
    ctx.globalAlpha = 1;
  }
  // power gems and monsters (knocked-out ones are gone)
  for (const g of L.powers || []) { if (!g.got && g.x > cam.x - 30 && g.x < cam.x + view.w + 30) gem(ctx, g, t); }
  for (const e of L.enemies) {
    if (!e.alive) continue;
    const ex = enemyX(L, e, t);
    if (ex > cam.x + view.w + 40 || ex + enemySize(e).w < cam.x - 40) continue;
    const dz = e.dazed && t < e.dazed;
    if (dz) ctx.globalAlpha = Math.floor(t * 16) % 2 ? 0.45 : 0.9;   // a punched monster blinks while dazed
    monster(ctx, L, e, t, th);
    if (dz) {
      ctx.globalAlpha = 1; ctx.fillStyle = '#ffd65a';
      const { w: dw } = enemySize(e); const dy = enemyY(L, e, t);
      for (let i = 0; i < 3; i++) { const a = t * 8 + (i * Math.PI * 2) / 3; ctx.beginPath(); ctx.arc(ex + dw / 2 + Math.cos(a) * 10, dy - 6 + Math.sin(a) * 3, 2, 0, Math.PI * 2); ctx.fill(); }
    }
  }
  player(ctx, st, img, t);
  ctx.restore();
  // night levels: a dark blue tint with a few twinkling stars, and a soft light around the player
  if (L.night) {
    ctx.save();
    const px = st.x + PHYS.w / 2 - cam.x; const py = st.y + 20 - cam.y;
    const ng = ctx.createRadialGradient(px, py, 40, px, py, Math.max(view.w, view.h) * 0.8);
    ng.addColorStop(0, 'rgba(8,12,40,0.05)'); ng.addColorStop(1, 'rgba(8,12,40,0.62)');
    ctx.fillStyle = ng; ctx.fillRect(0, 0, view.w, view.h);
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 24; i++) {
      const sx = (i * 97 + 13) % view.w; const sy = (i * 53 + 7) % (view.h * 0.45);
      ctx.globalAlpha = 0.4 + 0.4 * Math.sin(t * 2 + i);
      ctx.fillRect(sx, sy, 2, 2);
    }
    ctx.restore();
  }
}

// the camera follows the player smoothly, looking a little ahead
export function follow(cam, st, view, dt) {
  const tx = st.x - view.w * 0.38 + st.vx * 0.25;
  const ty = st.y - view.h * 0.55;
  const k = Math.min(1, dt * 6);
  cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k;
  return cam;
}
