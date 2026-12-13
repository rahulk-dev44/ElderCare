import { useMemo, useState } from 'react';
import { useLanguage } from '../language';

const METRICS = [
  { key: 'bp', label: 'BP (mmHg)' },
  { key: 'sugar', label: 'Blood sugar' },
  { key: 'spo2', label: 'SpO₂ (%)' },
  { key: 'pulse', label: 'Pulse (bpm)' },
  { key: 'temp', label: 'Temp (°C)' },
];

function shortDate(recordedAt) {
  const s = String(recordedAt || '');
  return s.length >= 10 ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : s;
}

// Lightweight zero-dependency SVG trend chart for resident vitals (oldest -> newest left to right).
export default function VitalsChart({ vitals }) {
  const { t } = useLanguage();
  const [metric, setMetric] = useState('bp');

  const ordered = useMemo(() => [...(vitals || [])].reverse(), [vitals]);

  const series = useMemo(() => {
    if (metric === 'bp') {
      const pts = ordered.filter((v) => v.systolic_bp !== null && v.diastolic_bp !== null);
      return {
        points: pts,
        lines: [
          { name: 'Systolic', color: 'var(--bad)', values: pts.map((v) => v.systolic_bp) },
          { name: 'Diastolic', color: 'var(--teal)', values: pts.map((v) => v.diastolic_bp) },
        ],
      };
    }
    const fieldMap = {
      sugar: { field: 'blood_sugar', name: 'mg/dL', color: 'var(--warn)' },
      spo2: { field: 'spo2_pct', name: 'SpO₂ %', color: 'var(--teal)' },
      pulse: { field: 'pulse_bpm', name: 'bpm', color: 'var(--teal)' },
      temp: { field: 'temperature_c', name: '°C', color: 'var(--warn)' },
    };
    const cfg = fieldMap[metric];
    const pts = ordered.filter((v) => v[cfg.field] !== null && v[cfg.field] !== undefined);
    return {
      points: pts,
      lines: [{ name: cfg.name, color: cfg.color, values: pts.map((v) => Number(v[cfg.field])) }],
    };
  }, [ordered, metric]);

  if (!vitals || vitals.length < 2) return null;

  const allVals = series.lines.flatMap((l) => l.values);
  const w = 360;
  const h = 130;
  const padX = 28;
  const padY = 16;

  let minV = allVals.length ? Math.min(...allVals) : 0;
  let maxV = allVals.length ? Math.max(...allVals) : 100;
  if (minV === maxV) { minV -= 5; maxV += 5; }
  const span = maxV - minV;
  const count = series.points.length;

  const xAt = (i) => (count <= 1 ? w / 2 : padX + (i * (w - padX * 2)) / (count - 1));
  const yAt = (val) => h - padY - ((val - minV) * (h - padY * 2)) / span;

  return (
    <div className="vitals-chart-wrap" style={{ margin: '0.6rem 0 0.8rem' }}>
      <div className="filters" style={{ marginBottom: '0.4rem' }}>
        {METRICS.map((m) => (
          <button
            key={m.key}
            type="button"
            className={`chip ${metric === m.key ? 'chip-on' : ''}`}
            onClick={() => setMetric(m.key)}
            style={{ padding: '0.25rem 0.65rem', fontSize: '0.8rem' }}
          >
            {t(m.label)}
          </button>
        ))}
      </div>

      {count < 2 ? (
        <p className="muted small">{t('Need at least 2 readings for this chart.')}</p>
      ) : (
        <div className="vitals-chart-box">
          <svg viewBox={`0 0 ${w} ${h}`} width="100%" role="img" aria-label={t('Vitals trend chart')}>
            <line x1={padX} y1={padY} x2={w - padX} y2={padY} stroke="var(--line)" strokeDasharray="3 3" />
            <line x1={padX} y1={h - padY} x2={w - padX} y2={h - padY} stroke="var(--line)" />
            <text x={2} y={padY + 4} fill="var(--muted)" fontSize="9">{Math.round(maxV * 10) / 10}</text>
            <text x={2} y={h - padY + 3} fill="var(--muted)" fontSize="9">{Math.round(minV * 10) / 10}</text>

            {series.lines.map((line) => {
              const ptsAttr = line.values.map((v, i) => `${xAt(i)},${yAt(v)}`).join(' ');
              return (
                <g key={line.name}>
                  <polyline fill="none" stroke={line.color} strokeWidth="2.2" points={ptsAttr} />
                  {line.values.map((v, i) => (
                    <circle key={i} cx={xAt(i)} cy={yAt(v)} r="3.2" fill={line.color}>
                      <title>{`${shortDate(series.points[i].recorded_at)}: ${v}`}</title>
                    </circle>
                  ))}
                </g>
              );
            })}

            <text x={padX} y={h - 2} fill="var(--muted)" fontSize="9">
              {shortDate(series.points[0].recorded_at)}
            </text>
            <text x={w - padX} y={h - 2} fill="var(--muted)" fontSize="9" textAnchor="end">
              {shortDate(series.points[count - 1].recorded_at)}
            </text>
          </svg>
          <div className="vitals-legend">
            {series.lines.map((l) => (
              <span key={l.name} className="muted small" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                <span style={{ width: 9, height: 9, borderRadius: 99, background: l.color, display: 'inline-block' }} />
                {l.name}: <strong>{l.values[l.values.length - 1]}</strong>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
