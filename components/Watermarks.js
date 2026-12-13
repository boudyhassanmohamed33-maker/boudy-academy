// Faint BoUdy marks behind every page: a loose grid, each mark nudged, sized and turned differently,
// so they look scattered but stay evenly spread. Fixed seed, so the layout is the same on every visit.
const KINDS = ['full', 'mk', 'pen', 'mk', 'seal', 'full', 'pen', 'mk'];
const RATIO = { full: '377/340', mk: '377/197', pen: '1/1', seal: '1/1' };
function rng(seed) { let s = seed; return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646; }
const COLS = 5, ROWS = 5;
const MARKS = (() => {
  const r = rng(20261213), out = [];
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const i = y * COLS + x;
    const k = KINDS[(i * 3 + y) % KINDS.length];
    const big = r() < 0.18;
    const w = Math.round(big ? 210 + r() * 70 : 70 + r() * 110);
    out.push({
      k, w,
      top: `${((y + 0.15 + r() * 0.7) / ROWS * 100 - 6).toFixed(1)}%`,
      left: `${((x + 0.1 + r() * 0.8) / COLS * 100 - 6).toFixed(1)}%`,
      rot: Math.round(r() * 60 - 30),
      o: +(0.45 + r() * 0.55).toFixed(2),
      wide: (x + y) % 2 === 1,
    });
  }
  return out;
})();
export default function Watermarks() {
  return (
    <div className="wmlayer" aria-hidden="true">
      {MARKS.map((m, i) => m.k === 'seal'
        ? <span key={i} className={`seal wseal${m.wide ? ' wideonly' : ''}`} style={{ width: m.w, height: m.w, top: m.top, left: m.left, transform: `rotate(${m.rot}deg)`, opacity: m.o }}><i /></span>
        : <i key={i} className={`wmk ${m.k}${m.wide ? ' wideonly' : ''}`}
            style={{ width: m.w, aspectRatio: RATIO[m.k], top: m.top, left: m.left, transform: `rotate(${m.rot}deg)`, opacity: m.o }} />)}
    </div>
  );
}
