'use client';
import { useId, useMemo, useState } from 'react';
import { useT } from '@/components/LangCtx';

// Small interactive labs for university lessons. Everything is drawn in the browser (SVG),
// so moving a slider costs the server nothing.
const W = 320, H = 180, PAD = 22;

function Plot({ series, xMin, xMax, yMin, yMax, dots = [], hLines = [] }) {
  const cid = `lc${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const sx = (x) => PAD + ((x - xMin) / (xMax - xMin)) * (W - 2 * PAD);
  const sy = (y) => H - PAD - ((y - yMin) / (yMax - yMin)) * (H - 2 * PAD);
  const clampY = (y) => Math.max(yMin - (yMax - yMin), Math.min(yMax + (yMax - yMin), y));
  const path = (pts) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${sx(x).toFixed(1)},${sy(clampY(y)).toFixed(1)}`).join(' ');
  const x0 = xMin <= 0 && xMax >= 0 ? sx(0) : null;
  const y0 = yMin <= 0 && yMax >= 0 ? sy(0) : null;
  return (
    <svg className="labsvg" viewBox={`0 0 ${W} ${H}`} role="img" aria-hidden="true" dir="ltr">
      <rect x={PAD} y={PAD} width={W - 2 * PAD} height={H - 2 * PAD} className="labbg" />
      {[0.25, 0.5, 0.75].map((f) => <line key={f} className="labgrid" x1={PAD} x2={W - PAD} y1={PAD + f * (H - 2 * PAD)} y2={PAD + f * (H - 2 * PAD)} />)}
      {y0 !== null && <line className="labaxis" x1={PAD} x2={W - PAD} y1={y0} y2={y0} />}
      {x0 !== null && <line className="labaxis" y1={PAD} y2={H - PAD} x1={x0} x2={x0} />}
      {hLines.map((h, i) => <line key={i} className="labref" x1={PAD} x2={W - PAD} y1={sy(h)} y2={sy(h)} />)}
      <clipPath id={cid}><rect x={PAD} y={PAD} width={W - 2 * PAD} height={H - 2 * PAD} /></clipPath>
      <g clipPath={`url(#${cid})`}>
        {series.map((s, i) => <path key={i} d={path(s.pts)} className={`labline ${s.cls || ''}`} />)}
        {dots.map(([x, y], i) => <circle key={i} cx={sx(x)} cy={sy(y)} r={3} className="labdot" />)}
      </g>
      <text x={PAD} y={H - 6} className="labtxt">{xMin}</text>
      <text x={W - PAD} y={H - 6} className="labtxt" textAnchor="end">{xMax}</text>
      <text x={4} y={PAD + 4} className="labtxt">{yMax}</text>
      <text x={4} y={H - PAD} className="labtxt">{yMin}</text>
    </svg>
  );
}

function Slider({ label, value, set, min, max, step }) {
  return (
    <label className="labslider">
      <span>{label} <b dir="ltr">{Number(value).toFixed(step < 1 ? 2 : 0)}</b></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => set(Number(e.target.value))} />
    </label>
  );
}

// second-order system: y'' + 2ζω y' + ω² y = K ω² u (unit step)
function step(K, z, w, t) {
  if (z < 1) { const wd = w * Math.sqrt(1 - z * z); return K * (1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + (z / Math.sqrt(1 - z * z)) * Math.sin(wd * t))); }
  if (z === 1) return K * (1 - Math.exp(-w * t) * (1 + w * t));
  const r = Math.sqrt(z * z - 1), s1 = -w * (z - r), s2 = -w * (z + r);
  return K * (1 + (s2 * Math.exp(s1 * t) - s1 * Math.exp(s2 * t)) / (s1 - s2));
}

export function ControlLab() {
  const t = useT();
  const [K, setK] = useState(1), [z, setZ] = useState(0.3), [w, setW] = useState(2);
  const pts = useMemo(() => Array.from({ length: 201 }, (_, i) => { const x = i * 0.05; return [x, step(K, z, w, x)]; }), [K, z, w]);
  const peak = Math.max(...pts.map((p) => p[1]));
  const over = K > 0 ? Math.max(0, ((peak - K) / K) * 100) : 0;
  const ts = 4 / (z * w);
  return (
    <div className="lab">
      <Plot series={[{ pts }]} xMin={0} xMax={10} yMin={0} yMax={Math.max(2, Math.ceil(peak * 1.1 * 2) / 2)} hLines={[K]} />
      <div className="labctl">
        <Slider label={t('Gain K', 'الكسب K')} value={K} set={setK} min={0.5} max={2} step={0.05} />
        <Slider label={t('Damping ζ', 'التخميد ζ')} value={z} set={setZ} min={0.05} max={2} step={0.05} />
        <Slider label={t('Natural frequency ωn', 'التردد الطبيعي ωn')} value={w} set={setW} min={0.5} max={5} step={0.1} />
      </div>
      <p className="small labout">{t('Overshoot', 'تجاوز القيمة')}: <b dir="ltr">{over.toFixed(1)}%</b> · {t('Settling time ≈', 'زمن الاستقرار ≈')} <b dir="ltr">{ts.toFixed(2)} s</b> · {z < 1 ? t('Under-damped', 'تخميد ناقص') : z === 1 ? t('Critically damped', 'تخميد حرج') : t('Over-damped', 'تخميد زائد')}</p>
    </div>
  );
}

const FUNCS = {
  sin: { f: (x, a, b, c) => a * Math.sin(b * x + c), en: 'y = a·sin(b·x + c)', ar: 'y = a·sin(b·x + c)' },
  quad: { f: (x, a, b, c) => a * x * x + b * x + c, en: 'y = a·x² + b·x + c', ar: 'y = a·x² + b·x + c' },
  exp: { f: (x, a, b, c) => a * Math.exp(b * x) + c, en: 'y = a·e^(b·x) + c', ar: 'y = a·e^(b·x) + c' },
};

export function PlotLab() {
  const t = useT();
  const [k, setK] = useState('sin');
  const [a, setA] = useState(1), [b, setB] = useState(1), [c, setC] = useState(0);
  const pts = useMemo(() => Array.from({ length: 241 }, (_, i) => { const x = -6 + i * 0.05; return [x, FUNCS[k].f(x, a, b, c)]; }), [k, a, b, c]);
  return (
    <div className="lab">
      <div className="seg" style={{ marginBottom: 6 }}>
        {Object.keys(FUNCS).map((key) => <label key={key} className={k === key ? 'on' : ''}><input type="radio" checked={k === key} onChange={() => setK(key)} /><span dir="ltr">{FUNCS[key].en}</span></label>)}
      </div>
      <Plot series={[{ pts }]} xMin={-6} xMax={6} yMin={-5} yMax={5} />
      <div className="labctl">
        <Slider label="a" value={a} set={setA} min={-3} max={3} step={0.1} />
        <Slider label="b" value={b} set={setB} min={-3} max={3} step={0.1} />
        <Slider label="c" value={c} set={setC} min={-3} max={3} step={0.1} />
      </div>
      <p className="small labout">{t('Move a, b and c and watch how the graph changes.', 'حرّك a و b و c ولاحظ تغير الرسم.')}</p>
    </div>
  );
}

export function ConvLab() {
  const t = useT();
  const [f, setF] = useState(2), [fs, setFs] = useState(10);
  const T = 2;
  const pts = useMemo(() => Array.from({ length: 401 }, (_, i) => { const x = (i / 400) * T; return [x, Math.sin(2 * Math.PI * f * x)]; }), [f]);
  const n = Math.floor(T * fs);
  const dots = useMemo(() => Array.from({ length: n + 1 }, (_, i) => { const x = i / fs; return [x, Math.sin(2 * Math.PI * f * x)]; }), [f, fs, n]);
  // the frequency the samples look like (folded into 0 .. fs/2)
  const fa = f - fs * Math.round(f / fs); // same samples, lowest frequency
  const alias = Math.abs(fa);
  const aliased = fs < 2 * f;
  const ghost = useMemo(() => (aliased ? Array.from({ length: 401 }, (_, i) => { const x = (i / 400) * T; return [x, Math.sin(2 * Math.PI * fa * x)]; }) : []), [aliased, fa]);
  return (
    <div className="lab">
      <Plot series={[{ pts }, ...(aliased ? [{ pts: ghost, cls: 'ghost' }] : [])]} dots={dots} xMin={0} xMax={T} yMin={-1.5} yMax={1.5} />
      <div className="labctl">
        <Slider label={t('Signal frequency f (Hz)', 'تردد الإشارة f (هرتز)')} value={f} set={setF} min={0.5} max={10} step={0.5} />
        <Slider label={t('Sampling rate fs (Hz)', 'معدل أخذ العينات fs (هرتز)')} value={fs} set={setFs} min={1} max={40} step={1} />
      </div>
      <p className={`small labout ${aliased ? 'warn' : ''}`}>
        {aliased
          ? t(`fs is less than 2f, so the samples look like a ${alias.toFixed(1)} Hz wave (aliasing).`, `fs أقل من 2f، لذلك تبدو العينات كموجة ${alias.toFixed(1)} هرتز (تداخل الترددات).`)
          : t('fs is at least 2f (Nyquist), so the samples keep the wave.', 'fs لا يقل عن 2f (نايكويست)، لذلك تحافظ العينات على الموجة.')}
      </p>
    </div>
  );
}

export default function Lab({ lab }) {
  if (lab === 'plot') return <PlotLab />;
  if (lab === 'conv') return <ConvLab />;
  return <ControlLab />;
}
