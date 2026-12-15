// BoUdy Quest: drawing one frame on a canvas (no browser code apart from the 2D context it is given).
import { PHYS, platX, fireState, enemyX, enemyY, enemySize, powerOn, orbAt, POWER } from './engine';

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
function body(ctx, x, y, w, run, air, face, tint) {
  const legs = air ? 0.6 : Math.sin(run / 9);
  const arm = air ? -0.9 : Math.sin(run / 9 + Math.PI) * 0.7;
  const cx = x + w / 2;
  ctx.lineCap = 'round';
  // legs: dark trousers with boots
  ctx.strokeStyle = tint || '#1d2b4a'; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(cx - 4, y + 30); ctx.lineTo(cx - 4 - legs * 5, y + 38);
  ctx.moveTo(cx + 4, y + 30); ctx.lineTo(cx + 4 + legs * 5, y + 38); ctx.stroke();
  ctx.fillStyle = tint || '#0b1222';
  ctx.fillRect(cx - 8 - legs * 5, y + 37, 8, 3); ctx.fillRect(cx + 1 + legs * 5, y + 37, 8, 3);
  // arms behind the body swing with the run; strong forearms
  const sh = y + 19;
  ctx.strokeStyle = tint || '#c98b5a'; ctx.lineWidth = 5.5;
  ctx.beginPath(); ctx.moveTo(cx - 10, sh); ctx.lineTo(cx - 13 - arm * 4, sh + 10);
  ctx.moveTo(cx + 10, sh); ctx.lineTo(cx + 13 + arm * 4, sh + 10); ctx.stroke();
  ctx.fillStyle = tint || '#c98b5a';
  ctx.beginPath(); ctx.arc(cx - 13 - arm * 4, sh + 11, 3.2, 0, Math.PI * 2); ctx.arc(cx + 13 + arm * 4, sh + 11, 3.2, 0, Math.PI * 2); ctx.fill();
  // V-shaped torso: wide shoulders, narrow waist, orange top with a darker belt
  ctx.fillStyle = tint || '#f07a1a';
  ctx.beginPath(); ctx.moveTo(cx - 13, sh - 2); ctx.quadraticCurveTo(cx, sh - 6, cx + 13, sh - 2);
  ctx.lineTo(cx + 7, y + 30); ctx.lineTo(cx - 7, y + 30); ctx.closePath(); ctx.fill();
  if (!tint) {
    // chest muscles and the belt
    ctx.strokeStyle = 'rgba(0,0,0,0.22)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(cx, sh); ctx.lineTo(cx, sh + 7); ctx.moveTo(cx - 8, sh + 6); ctx.quadraticCurveTo(cx - 4, sh + 9, cx, sh + 7); ctx.moveTo(cx + 8, sh + 6); ctx.quadraticCurveTo(cx + 4, sh + 9, cx, sh + 7); ctx.stroke();
    ctx.fillStyle = '#1d2b4a'; ctx.fillRect(cx - 7, y + 28, 14, 3);
    // the BoUdy mark: a small blue pen stroke on the chest
    ctx.strokeStyle = '#2f7bff'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(cx - 5 * face, sh + 9); ctx.lineTo(cx + 5 * face, sh + 2); ctx.stroke();
    ctx.fillStyle = '#2f7bff'; ctx.beginPath(); ctx.arc(cx + 5 * face, sh + 2, 1.4, 0, Math.PI * 2); ctx.fill();
  }
}

function player(ctx, st, img, t) {
  const x = st.x; const y = st.y; const w = PHYS.w;
  const air = st.ground === null;
  const pw = powerOn(st);
  ctx.save();
  // BoUdy mirrors: two copies that follow a moment behind
  if (pw === 'clone' && st.trail.length) {
    [8, 18].forEach((k, i) => {
      const at = st.trail[Math.max(0, st.trail.length - 1 - k)];
      if (!at) return;
      ctx.globalAlpha = 0.45 - i * 0.12;
      body(ctx, at[0], at[1], w, st.run - k * 3, air, st.face, '#3b2a7a');
      ctx.beginPath(); ctx.arc(at[0] + w / 2, at[1] + 8, 11, 0, Math.PI * 2); ctx.fillStyle = '#3b2a7a'; ctx.fill();
    });
    ctx.globalAlpha = 1;
  }
  // the golden aura: a warm glow and rising sparks
  if (pw === 'sage') {
    const gl = ctx.createRadialGradient(x + w / 2, y + 20, 4, x + w / 2, y + 20, 40);
    gl.addColorStop(0, 'rgba(255,214,90,0.75)'); gl.addColorStop(1, 'rgba(255,214,90,0)');
    ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(x + w / 2, y + 20, 40, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd65a';
    for (let i = 0; i < 5; i++) { const k = (t * 1.6 + i / 5) % 1; ctx.globalAlpha = 1 - k; ctx.fillRect(x + 2 + ((i * 7) % w), y + 36 - k * 44, 2, 4); }
    ctx.globalAlpha = 1;
  }
  body(ctx, x, y, w, st.run, air, st.face);
  // head: Boudy's photo in a circle
  const cx = x + w / 2; const cy = y + 8; const r = 11;
  ctx.beginPath(); ctx.arc(cx, cy, r + 2, 0, Math.PI * 2); ctx.fillStyle = pw === 'sage' ? '#ffd65a' : '#ffffff'; ctx.fill();
  ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  if (img && img.complete && img.naturalWidth) ctx.drawImage(img, cx - r, cy - r, r * 2, r * 2);
  else { ctx.fillStyle = '#023344'; ctx.fillRect(cx - r, cy - r, r * 2, r * 2); }
  ctx.restore();
  // the spinning energy orb
  if (pw === 'orb') {
    const o = orbAt(st);
    const og = ctx.createRadialGradient(o.x, o.y, 1, o.x, o.y, 12);
    og.addColorStop(0, '#ffffff'); og.addColorStop(0.4, '#6ee7ff'); og.addColorStop(1, 'rgba(47,123,255,0)');
    ctx.fillStyle = og; ctx.beginPath(); ctx.arc(o.x, o.y, 12, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(110,231,255,0.35)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse(x + w / 2, y + PHYS.h / 2, POWER.orb.reach, POWER.orb.reach * 0.7, 0, 0, Math.PI * 2); ctx.stroke();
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
    monster(ctx, L, e, t, th);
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
