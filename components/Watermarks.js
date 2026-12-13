// Faint BoUdy logo marks behind every page: different sizes, angles and places, never in the way.
const MARKS = [
  { k: 'full', w: 520, top: '58%', left: '62%', r: -14, o: 1 },
  { k: 'mark', w: 190, top: '6%', left: '74%', r: 12, o: 0.8 },
  { k: 'full', w: 260, top: '14%', left: '-4%', r: 9, o: 0.75 },
  { k: 'mark', w: 120, top: '46%', left: '30%', r: -22, o: 0.6 },
  { k: 'mark', w: 230, top: '78%', left: '6%', r: -8, o: 0.85 },
  { k: 'full', w: 170, top: '30%', left: '48%', r: 18, o: 0.5, wide: true },
  { k: 'mark', w: 90, top: '88%', left: '46%', r: 26, o: 0.55, wide: true },
];
export default function Watermarks() {
  return (
    <div className="wmlayer" aria-hidden="true">
      {MARKS.map((m, i) => (
        <i key={i} className={`wmk ${m.k === 'mark' ? 'mk' : 'full'}${m.wide ? ' wideonly' : ''}`}
          style={{ width: m.w, aspectRatio: m.k === 'mark' ? '377/197' : '377/340', top: m.top, left: m.left, transform: `rotate(${m.r}deg)`, opacity: m.o }} />
      ))}
    </div>
  );
}
