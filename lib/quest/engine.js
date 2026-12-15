// BoUdy Quest: the game's rules, with no browser code, so the server can't be asked anything during play and the
// rules can be tested on their own. A level is built from its id (the same level every time), its theme and its
// difficulty. World units are pixels; y grows downwards. Platforms are landed on from above.

export const THEMES = ['grass', 'wood', 'ice', 'fire', 'sand', 'cloud'];
export const THEME_LABEL = {
  grass: ['🌿', 'Green hills', 'التلال الخضراء'],
  wood: ['🪵', 'Wooden bridges', 'الجسور الخشبية'],
  ice: ['❄️', 'Ice peaks', 'قمم الجليد'],
  fire: ['🔥', 'Fire caves', 'كهوف النار'],
  sand: ['🏜️', 'Sand dunes', 'كثبان الرمال'],
  cloud: ['☁️', 'Cloud land', 'أرض السحاب'],
};

export const PHYS = {
  g: 2000, jump: 720, run: 230, accel: 2600, stop: 3200, air: 1500,
  iceAccel: 520, iceStop: 160, sandRun: 140, sandJump: 620, bounce: 930, bounceHeld: 1060,
  w: 26, h: 40, coyote: 0.1, buffer: 0.12, cut: 280,
};
// the hero's moves besides jumping: a quick dash (once in the air until landing), a low slide that ducks under
// most bats and kicks small monsters, and a short punch in front that knocks out any monster, horned ones too
export const MOVE = {
  dash: { secs: 0.18, speed: 560, wait: 0.6 },
  slide: { secs: 0.45, speed: 360, low: 20 },
  hit: { secs: 0.2, reach: 38, wait: 0.4 },
};
export const isDash = (st) => st.t < (st.dashUntil ?? -9);
export const isSlide = (st) => st.t < (st.slideUntil ?? -9);
export const isHit = (st) => st.t < (st.hitUntil ?? -9);
const FIRE = { period: 2.6, warn: 1.2, on: 1.6 };   // flames: off, warning flicker, then on until the end of the period
const CRUMBLE = { hold: 0.55, gone: 2.2 };
// monsters: a grumpy blob, a shadow bat that hovers, a horned beetle you cannot jump on, and a rock giant that needs two jumps
export const MONSTER = {
  blob: { w: 24, h: 18, hp: 1 },
  bat: { w: 26, h: 16, hp: 1 },
  horn: { w: 26, h: 20, hp: 1 },
  golem: { w: 34, h: 28, hp: 2 },
};
// collectible powers, each with its own name and time (seconds); while one is on, touching a monster knocks it out
export const POWER = {
  clone: { secs: 12, from: 2, hits: 3 },   // BoUdy mirrors: two mirror copies that take up to 3 hits
  orb: { secs: 10, from: 3, reach: 44 },   // the spinning energy orb: knocks out monsters before you reach them
  sage: { secs: 8, from: 4, jump: 1.16 },  // the golden aura: a higher jump, and fire does not burn
};
export const POWER_KINDS = ['clone', 'orb', 'sage'];

// a small seeded random generator (same level for the same id)
export function seedOf(str) {
  let h = 1779033703 ^ String(str).length;
  for (let i = 0; i < String(str).length; i++) { h = Math.imul(h ^ String(str).charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  return (h >>> 0) || 1;
}
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// how far a jump from this kind of platform can carry the player sideways when landing dy lower (dy < 0 = higher)
export function reach(kind, dy) {
  const v = kind === 'sand' ? PHYS.sandJump : PHYS.jump;
  const run = kind === 'sand' ? PHYS.sandRun : PHYS.run;
  const disc = v * v + 2 * PHYS.g * dy;
  if (disc < 0) return 0;
  return run * ((v + Math.sqrt(disc)) / PHYS.g);
}
export const maxRise = (kind) => { const v = kind === 'sand' ? PHYS.sandJump : PHYS.jump; return (v * v) / (2 * PHYS.g); };

function pickKind(theme, d, r) {
  const x = r();
  const hz = Math.min(0.7, 0.2 + 0.08 * d);
  if (theme === 'wood') return x < hz ? 'crumble' : 'normal';
  if (theme === 'ice') return x < Math.min(0.85, 0.45 + 0.08 * d) ? 'ice' : 'normal';
  if (theme === 'fire') return x < hz ? 'fire' : 'normal';
  if (theme === 'sand') return x < 0.45 ? 'sand' : x < 0.45 + 0.05 * d ? 'crumble' : 'normal';
  if (theme === 'cloud') return x < 0.28 ? 'bounce' : 'normal';
  return 'normal';
}

// what level n of a world looks like. The first levels can be hand-made (title, theme, difficulty); after them the
// game keeps going on its own, longer and harder each time, without end.
export function levelSpec(world, n, made = []) {
  const k = Math.max(1, Math.floor(Number(n)) || 1);
  const m = made[k - 1];
  const auto = Math.min(10, 1 + Math.floor((k - 1) / 2));
  const theme = m?.theme || (k === 1 ? 'grass' : THEMES[(k - 1 + (seedOf(String(world)) % THEMES.length)) % THEMES.length]);
  const difficulty = Math.max(m ? Number(m.difficulty) || 1 : 1, k > made.length ? auto : 1);
  const length = Math.min(140, 10 + difficulty * 4 + Math.floor(k * 1.5));
  return { n: k, title: m?.title || null, theme, difficulty, length, seed: `${world}|${k}` };
}

// build a level: platforms from the start (left) to the flag, climbing up and down like stairs, with question doors
// every short while, enemies walking on wide platforms, and more of everything as the difficulty grows.
export function makeLevel(id, theme = 'grass', difficulty = 1, length = 0) {
  const d = Math.max(1, Math.min(10, Math.round(Number(difficulty)) || 1));
  const th = THEMES.includes(theme) ? theme : 'grass';
  const r = rng(seedOf(`${id}|${th}|${d}`));
  const n = Math.max(6, Math.min(140, Math.round(Number(length)) || 10 + d * 4));
  // where the question doors stand: the first one early, then every few platforms (at least one per level)
  const doorAt = new Set();
  for (let i = 2 + Math.floor(r() * 3); i < n - 1; i += 5 + Math.floor(r() * 6)) doorAt.add(i);
  if (!doorAt.size) doorAt.add(Math.max(1, n - 2));
  const plats = [{ i: 0, x: 0, y: 0, w: 200, kind: 'normal', mx: 0, ph: 0, sp: 0 }];
  const moveChance = Math.min(0.55, th === 'cloud' ? 0.12 + 0.06 * d : th === 'grass' ? 0.06 * d : d >= 3 ? 0.04 * d : 0);
  const MIX = ['ice', 'crumble', 'fire', 'bounce', 'sand'];
  for (let i = 1; i < n; i++) {
    const prev = plats[i - 1];
    const last = i === n - 1;
    const door = doorAt.has(i);
    let kind = last || door ? 'normal' : pickKind(th, d, r);
    // harder levels borrow dangers from the other worlds, so no two levels feel the same
    if (!last && !door && d >= 4 && r() < Math.min(0.3, 0.04 * d)) kind = MIX[Math.floor(r() * MIX.length)];
    if (prev.kind === 'crumble' && kind === 'crumble') kind = 'normal';
    let w = Math.round(140 - Math.min(d, 8) * 10 - r() * 50);
    w = Math.max(kind === 'ice' ? 100 : kind === 'crumble' ? 72 : kind === 'fire' ? 90 : door ? 110 : 60, w);
    if (last) w = 150;
    const mx = !last && !door && kind !== 'crumble' && kind !== 'fire' && r() < moveChance ? Math.round(24 + 6 * Math.min(d, 6)) : 0;
    // height change: mostly up, sometimes down
    const up = maxRise(prev.kind) - 34;
    const dy = r() < 0.72 ? -Math.round(20 + r() * (up - 20) * Math.min(1, 0.55 + 0.09 * d)) : Math.round(10 + r() * 50);
    const room = reach(prev.kind, dy) * 0.8 - PHYS.w - prev.mx - mx;
    const lo = Math.min(room, 34 + d * 10);
    const gap = Math.round(Math.max(18, lo + r() * Math.max(0, room - lo) * Math.min(1, 0.5 + 0.08 * d)));
    plats.push({ i, x: prev.x + prev.w + Math.min(gap, Math.max(18, room)), y: prev.y + dy, w, kind, mx, ph: r() * Math.PI * 2, sp: 1.4 + 0.12 * d, goal: last, door });
  }
  const doors = plats.filter((p) => p.door).map((p) => ({ p: p.i, x: p.x + p.w / 2, y: p.y, done: false }));
  // enemies walk to and fro on wide, still platforms; jump over them or land on top of them
  const enemies = [];
  if (d >= 2) {
    plats.forEach((p) => {
      if (p.i < 2 || p.goal || p.door || p.mx || p.kind === 'crumble' || p.kind === 'bounce' || p.w < 90) return;
      if (r() < Math.min(0.45, 0.07 * d)) enemies.push({ p: p.i, ph: r() * Math.PI * 2, sp: 0.9 + 0.1 * d + r() * 0.5, alive: true });
    });
  }
  const stars = [];
  plats.forEach((p, i) => { if (i > 0 && !p.goal && !p.door && r() < 0.45) stars.push({ x: p.x + p.w / 2, y: p.y - 46, got: false }); });
  // a second random stream (so the platforms stay as they were): stranger, stronger monsters as levels get harder,
  // and power gems to pick up
  const r2 = rng(seedOf(`${id}|${th}|${d}|powers`));
  enemies.forEach((e) => {
    const k = r2();
    const type = d >= 7 && k < 0.22 ? 'golem' : d >= 5 && k < 0.45 ? 'horn' : d >= 4 && k < 0.7 ? 'bat' : 'blob';
    Object.assign(e, { type, ...MONSTER[type], hp: MONSTER[type].hp });
  });
  const powers = [];
  if (d >= 2) {
    let lastAt = -99;
    plats.forEach((p) => {
      if (p.i < 3 || p.goal || p.door || p.mx || p.kind === 'crumble' || p.kind === 'fire' || p.i - lastAt < 7) return;
      if (r2() < Math.min(0.32, 0.08 + 0.03 * d)) {
        const pick = POWER_KINDS.filter((k) => POWER[k].from <= d);
        powers.push({ x: Math.round(p.x + p.w * 0.35), y: p.y - 58, kind: pick[Math.floor(r2() * pick.length)], got: false });
        lastAt = p.i;
      }
    });
  }
  const deco = Array.from({ length: 28 }, () => ({ x: r(), y: r(), s: 0.5 + r(), z: 0.15 + r() * 0.45 }));
  const lowest = Math.max(...plats.map((p) => p.y));
  const night = d >= 3 && r() < 0.35;
  return { id, theme: th, difficulty: d, plats, stars, doors, enemies, powers, deco, lowest, night, firePhase: plats.map(() => r() * FIRE.period) };
}

// where a platform is now (moving platforms swing left and right, faster in harder levels)
export const platX = (p, t) => (p.mx ? p.x + Math.sin(t * (p.sp || 1.9) + p.ph) * p.mx : p.x);
export const ENEMY = { w: 24, h: 18 };
export const enemySize = (e) => ({ w: e.w || ENEMY.w, h: e.h || ENEMY.h });
export function enemyX(L, e, t) {
  const p = L.plats[e.p];
  return p.x + 6 + (p.w - 12 - enemySize(e).w) * (0.5 + 0.5 * Math.sin(t * e.sp + e.ph));
}
// the top of the monster now (bats hover above their platform)
export function enemyY(L, e, t) {
  const p = L.plats[e.p]; const { h } = enemySize(e);
  return e.type === 'bat' ? p.y - h - 34 - Math.sin(t * e.sp * 1.7 + e.ph) * 22 : p.y - h;
}
export const powerOn = (st) => (st.power && st.t < st.power.until ? st.power.kind : null);
export const powerLeft = (st) => (st.power && st.t < st.power.until ? Math.ceil(st.power.until - st.t) : 0);
export function orbAt(st) {
  const a = st.t * 6;
  return { x: st.x + PHYS.w / 2 + Math.cos(a) * POWER.orb.reach, y: st.y + PHYS.h / 2 + Math.sin(a) * POWER.orb.reach * 0.7 };
}
export function fireState(level, p, t) {
  if (p.kind !== 'fire') return 'off';
  const k = (t + level.firePhase[p.i]) % FIRE.period;
  return k >= FIRE.on ? 'on' : k >= FIRE.warn ? 'warn' : 'off';
}

export function newState(level) {
  const s = level.plats[0];
  return {
    level, t: 0, x: s.x + 40, y: s.y - PHYS.h, vx: 0, vy: 0, face: 1, ground: s.i, lastGround: 0, jumpAt: -1, held: false,
    won: false, lost: null, door: null, stars: 0, crumble: {}, run: 0, events: [], power: null, trail: [],
    dashAt: -9, dashUntil: -9, airDash: false, slideUntil: -9, hitAt: -9, hitUntil: -9, keys: {},
  };
}

// falling or burning ends the run: the student goes back to level 1
function lose(st, why) { st.lost = why; st.events.push('lose'); }

const solid = (st, p) => {
  const c = st.crumble[p.i];
  return !(p.kind === 'crumble' && c && c.fall !== undefined && st.t < c.fall + CRUMBLE.gone);
};

// one step of the game. input: { left, right, jump, dash, slide, hit } (each = that button is down now)
export function step(st, input, dt) {
  const L = st.level; const ev = st.events = [];
  if (st.won || st.lost || st.door !== null) return st;
  st.t += dt;
  // crumbling planks come back after a while
  Object.keys(st.crumble).forEach((k) => { const c = st.crumble[k]; if (c.fall !== undefined && st.t >= c.fall + CRUMBLE.gone) delete st.crumble[k]; });
  const onP = st.ground !== null ? L.plats[st.ground] : null;
  const kind = onP ? onP.kind : 'air';
  // carried by a moving platform
  if (onP && onP.mx) st.x += platX(onP, st.t) - platX(onP, st.t - dt);
  const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  if (dir) st.face = dir;
  const top = kind === 'sand' ? PHYS.sandRun : PHYS.run;
  const acc = !onP ? PHYS.air : kind === 'ice' ? (dir ? PHYS.iceAccel : PHYS.iceStop) : dir ? PHYS.accel : PHYS.stop;
  const want = dir * top;
  if (st.vx < want) st.vx = Math.min(want, st.vx + acc * dt); else if (st.vx > want) st.vx = Math.max(want, st.vx - acc * dt);
  // the extra moves start on a fresh press only (holding a button does not repeat it)
  const keys = st.keys || (st.keys = {});
  const press = (k) => { const on = !!input[k] && !keys[k]; keys[k] = !!input[k]; return on; };
  const pDash = press('dash'); const pSlide = press('slide'); const pHit = press('hit');
  if (onP) st.airDash = false;
  if (pDash && st.t - st.dashAt >= MOVE.dash.wait && !(onP === null && st.airDash)) {
    st.dashAt = st.t; st.dashUntil = st.t + MOVE.dash.secs; st.slideUntil = -9;
    if (!onP) st.airDash = true;
    ev.push('dash');
  }
  if (pSlide && onP && !isSlide(st)) { st.slideUntil = st.t + MOVE.slide.secs; ev.push('slide'); }
  if (pHit && st.t - st.hitAt >= MOVE.hit.wait) { st.hitAt = st.t; st.hitUntil = st.t + MOVE.hit.secs; ev.push('swing'); }
  if (isDash(st)) { st.vx = st.face * MOVE.dash.speed; if (st.vy > 0) st.vy = 0; }
  else if (isSlide(st)) { if (Math.abs(st.vx) < MOVE.slide.speed) st.vx = st.face * MOVE.slide.speed; }
  // jumping: a short grace time after leaving a platform, and a press just before landing still counts
  if (input.jump && !st.held) st.jumpAt = st.t;
  if (onP) st.lastGround = st.t;
  if (st.jumpAt >= 0 && st.t - st.jumpAt <= PHYS.buffer && st.t - st.lastGround <= PHYS.coyote) {
    const from = onP || L.plats[st.lastPlat ?? 0];
    st.vy = -(from && from.kind === 'sand' ? PHYS.sandJump : PHYS.jump) * (powerOn(st) === 'sage' ? POWER.sage.jump : 1);
    st.ground = null; st.jumpAt = -1; st.lastGround = -9; st.slideUntil = -9; ev.push('jump');
  }
  if (!input.jump && st.held && st.vy < -PHYS.cut) st.vy = -PHYS.cut;   // a short tap makes a small jump
  st.held = !!input.jump;
  // fall
  const prevBottom = st.y + PHYS.h;
  st.vy = Math.min(st.vy + PHYS.g * dt, 1400);
  st.x += st.vx * dt; st.y += st.vy * dt;
  if (st.x < -20) { st.x = -20; st.vx = 0; }
  if (st.ground !== null) { st.lastPlat = st.ground; }
  st.ground = null;
  if (st.vy >= 0) {
    for (const p of L.plats) {
      if (!solid(st, p)) continue;
      const px = platX(p, st.t);
      if (st.x + PHYS.w > px + 2 && st.x < px + p.w - 2 && prevBottom <= p.y + 0.5 && st.y + PHYS.h >= p.y) {
        st.y = p.y - PHYS.h;
        st.ground = p.i; st.lastPlat = p.i;
        if (p.kind === 'bounce') {
          st.vy = -(input.jump ? PHYS.bounceHeld : PHYS.bounce); st.ground = null; st.lastGround = -9; ev.push('bounce');
        } else {
          if (st.vy > 300) ev.push('land');
          st.vy = 0;
        }
        if (p.kind === 'crumble' && !st.crumble[p.i]) { st.crumble[p.i] = { at: st.t }; ev.push('crack'); }
        if (p.goal) { st.won = true; ev.push('win'); }
        break;
      }
    }
  }
  // planks give way a moment after you step on them
  Object.keys(st.crumble).forEach((k) => { const c = st.crumble[k]; if (c.fall === undefined && st.t >= c.at + CRUMBLE.hold) { c.fall = st.t; if (st.ground === Number(k)) st.ground = null; } });
  // flames burn
  if (st.ground !== null) {
    const p = L.plats[st.ground];
    if (p.kind === 'fire' && fireState(L, p, st.t) === 'on' && powerOn(st) !== 'sage') { ev.push('hurt'); lose(st, 'fire'); return st; }
  }
  // enemies: landing on top knocks them out, touching them any other way ends the run
  const pw = powerOn(st);
  if (st.power && !pw) { st.power = null; ev.push('powerEnd'); }
  const orb = pw === 'orb' ? orbAt(st) : null;
  const sliding = isSlide(st) && st.ground !== null;
  const bodyTop = sliding ? st.y + PHYS.h - MOVE.slide.low : st.y;   // sliding: only the lower part of the body can be touched
  const hitting = isHit(st);
  const hx0 = st.face > 0 ? st.x + PHYS.w - 4 : st.x - MOVE.hit.reach; const hx1 = hx0 + MOVE.hit.reach + 4;
  for (const e of L.enemies) {
    if (!e.alive) continue;
    const { w: ew, h: eh } = enemySize(e);
    const ex = enemyX(L, e, st.t); const ey = enemyY(L, e, st.t);
    // the spinning orb knocks monsters out before you reach them
    if (orb && Math.abs(orb.x - (ex + ew / 2)) < ew / 2 + 9 && Math.abs(orb.y - (ey + eh / 2)) < eh / 2 + 9) { e.alive = false; ev.push('zap'); continue; }
    // the punch: one hit per swing, works on every monster; a monster that still stands is dazed for a moment
    if (hitting && e.hitAt !== st.hitAt && ex + ew > hx0 && ex < hx1 && ey + eh > st.y - 4 && ey < st.y + PHYS.h) {
      e.hitAt = st.hitAt; e.hp = (e.hp || 1) - 1;
      if (e.hp <= 0) { e.alive = false; ev.push('smash'); continue; }
      e.dazed = st.t + 0.6; ev.push('smash');
    }
    if (st.x + PHYS.w > ex + 3 && st.x < ex + ew - 3 && st.y + PHYS.h > ey + 3 && bodyTop < ey + eh) {
      if (e.dazed && st.t < e.dazed) continue;   // a dazed monster cannot hurt
      // a slide kicks small monsters on the ground (not horned ones or rock giants)
      if (sliding && e.type !== 'horn' && e.type !== 'golem' && e.type !== 'bat') { e.alive = false; ev.push('stomp'); continue; }
      if (pw) {
        e.alive = false; ev.push('zap');
        if (pw === 'clone' && ++st.power.used >= POWER.clone.hits) { st.power = null; ev.push('powerEnd'); }
        continue;
      }
      if (prevBottom <= ey + 6 && st.vy >= 0 && e.type !== 'horn') {
        e.hp = (e.hp || 1) - 1;
        if (e.hp <= 0) e.alive = false;
        st.vy = -520; st.ground = null; st.lastGround = -9; ev.push('stomp');
      } else { ev.push('hurt'); lose(st, 'enemy'); return st; }
    }
  }
  // question doors: the game stops until the question is answered
  for (let k = 0; k < L.doors.length; k++) {
    const dr = L.doors[k];
    if (!dr.done && st.ground === dr.p && Math.abs(st.x + PHYS.w / 2 - dr.x) < 16) { st.door = k; st.vx = 0; ev.push('door'); return st; }
  }
  // power gems
  for (const g of L.powers || []) {
    if (!g.got && Math.abs(st.x + PHYS.w / 2 - g.x) < 22 && Math.abs(st.y + PHYS.h / 2 - g.y) < 30) {
      g.got = true; st.power = { kind: g.kind, until: st.t + POWER[g.kind].secs, used: 0 }; ev.push('power');
    }
  }
  // the mirror copies follow where the hero has just been
  if (powerOn(st) === 'clone') { st.trail.push([st.x, st.y]); if (st.trail.length > 24) st.trail.shift(); } else if (st.trail.length) st.trail = [];
  // stars
  for (const s of L.stars) {
    if (!s.got && Math.abs(st.x + PHYS.w / 2 - s.x) < 22 && Math.abs(st.y + PHYS.h / 2 - s.y) < 30) { s.got = true; st.stars++; ev.push('star'); }
  }
  if (st.ground !== null) st.run += Math.abs(st.vx) * dt;
  if (st.y > L.lowest + 420) { ev.push('fall'); lose(st, 'fall'); }
  return st;
}

export const starCount = (level) => level.stars.length;
// the door's question was answered right: go on
export function passDoor(st) { if (st.door !== null) { st.level.doors[st.door].done = true; st.door = null; } return st; }
export const fmtTime = (ms) => { const s = Math.max(0, Math.round((Number(ms) || 0) / 100) / 10); const m = Math.floor(s / 60); const r = (s - m * 60).toFixed(1); return m ? `${m}:${r.padStart(4, '0')}` : `${r}s`; };
