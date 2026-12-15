import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api, { errorMessage } from '../../api';
import { useLanguage } from '../../language';
import Avatar from '../../components/Avatar';
import Loading from '../../components/Loading';
import { useAuth } from '../../auth/AuthContext';
import { formatTime, medLabel, parseDbDate } from '../../utils';
import '../people.css';
import '../history.css';

const ymd = (d) => d.toLocaleDateString('en-CA'); // YYYY-MM-DD in the browser's time zone
const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return ymd(d); };
const niceDay = (s) => new Date(`${s}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

const RANGES = [
  { key: '7', label: 'Last 7 days', from: () => daysAgo(6) },
  { key: '30', label: 'Last 30 days', from: () => daysAgo(29) },
  { key: '90', label: 'Last 90 days', from: () => daysAgo(89) }, // the API allows up to 92 days
];
const STATUS_LABEL = { given: 'Given', held: 'Held', missed: 'Missed', pending: 'Pending' };
const AUTO_NOTE = 'Not given in time';
const LATE_AFTER_MIN = 15; // a dose given this many minutes after its time is shown as "late"

const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
const minutesLate = (d) => (d.given_at ? Math.round((parseDbDate(d.given_at) - parseDbDate(d.scheduled_at)) / 60000) : 0);

// Every dose of one resident: how many were given or missed, and a day-by-day timeline.
// Used under /manager/residents/:id/history and /doctor/residents/:id/history.
export default function DoseHistory() {
  const { t } = useLanguage();
  const { id } = useParams();
  const { user } = useAuth();
  const base = user.role === 'manager'
    ? '/manager/residents'
    : user.role === 'doctor' ? '/doctor/residents' : '/caregiver/residents';

  const [resident, setResident] = useState(null);
  const [from, setFrom] = useState(daysAgo(6));
  const [to, setTo] = useState(daysAgo(0));
  const [status, setStatus] = useState('all');
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get(`/residents/${id}`).then((res) => setResident(res.data)).catch((err) => setError(errorMessage(err)));
  }, [id]);

  useEffect(() => {
    if (from > to) { setError('"From" must not be after "To"'); return undefined; }
    let cancelled = false;
    setError('');
    api.get('/doses/history', { params: { resident_id: id, from, to } })
      .then((res) => { if (!cancelled) setRows(res.data); })
      .catch((err) => { if (!cancelled) setError(errorMessage(err)); });
    return () => { cancelled = true; };
  }, [id, from, to]);

  const counts = useMemo(() => {
    const c = { given: 0, held: 0, missed: 0, pending: 0 };
    for (const d of rows || []) c[d.status] = (c[d.status] || 0) + 1;
    return c;
  }, [rows]);
  const decided = counts.given + counts.missed;
  const adherence = decided ? Math.round((counts.given * 100) / decided) : null;

  const byMedicine = useMemo(() => {
    const map = new Map();
    for (const d of rows || []) {
      const key = medLabel(d);
      const m = map.get(key) || { name: key, given: 0, held: 0, missed: 0, pending: 0 };
      m[d.status] = (m[d.status] || 0) + 1;
      map.set(key, m);
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [rows]);

  const shown = (rows || []).filter((d) => status === 'all' || d.status === status);
  const groups = useMemo(() => {
    const days = [];
    for (const d of shown) {
      const day = d.scheduled_at.slice(0, 10);
      const last = days[days.length - 1];
      if (last && last.day === day) last.items.push(d); else days.push({ day, items: [d] });
    }
    return days;
  }, [shown]);

  const activeRange = RANGES.find((r) => r.from() === from && to === daysAgo(0))?.key;

  function downloadCsv() {
    const lines = [['Date', 'Time', 'Medicine', 'Status', 'Given at', 'Logged by', 'Verification', 'Witness', 'Note'].map(csvCell).join(',')];
    for (const d of shown) {
      lines.push([d.scheduled_at.slice(0, 10), formatTime(d.scheduled_at), medLabel(d), STATUS_LABEL[d.status] || d.status,
        d.given_at ? formatTime(d.given_at) : '', d.given_by_name || '', d.verified_method || 'none', d.witness_name || '', d.note || ''].map(csvCell).join(','));
    }
    const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `dose-history-${(resident?.name || 'resident').replace(/\s+/g, '-').toLowerCase()}-${from}_to_${to}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  if (error && !resident && !rows) {
    return (
      <section>
        <Link className="back" to={base}>&larr; Residents</Link>
        <div className="error-box" role="alert">{error}</div>
      </section>
    );
  }

  return (
    <section>
      <Link className="back" to={`${base}/${id}`}>&larr; {resident ? resident.name : 'Resident'}</Link>
      <div className="page-head">
        <h2>{t('Dose history')}</h2>
        <button className="btn btn-outline btn-small" onClick={downloadCsv} disabled={shown.length === 0}>Download CSV</button>
      </div>
      {resident && (
        <div className="resident-id-row" style={{ margin: '0.2rem 0 0.4rem' }}>
          <Avatar user={resident} size={40} />
          <p className="muted" style={{ margin: 0 }}>{resident.name}, age {resident.age}</p>
        </div>
      )}
      {resident?.allergies && <div className="allergy-box">Allergy: {resident.allergies}</div>}

      <div className="filters" style={{ marginTop: '0.6rem' }}>
        {RANGES.map((r) => (
          <button key={r.key} className={`chip ${activeRange === r.key ? 'chip-on' : ''}`}
                  onClick={() => { setFrom(r.from()); setTo(daysAgo(0)); }}>{r.label}</button>
        ))}
      </div>
      <div className="hist-dates">
        <div>
          <label htmlFor="dh-from">From</label>
          <input id="dh-from" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div>
          <label htmlFor="dh-to">To</label>
          <input id="dh-to" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
        </div>
      </div>

      {error && <div className="error-box" role="alert">{error}</div>}
      {rows === null && !error && <Loading />}

      {rows && !error && (
        <>
          <div className="tiles" style={{ marginTop: '0.9rem' }}>
            <div className="tile tile-good"><span className="tile-value">{counts.given}</span><span className="tile-label">Given</span></div>
            <div className={`tile ${counts.held ? 'tile-warn' : ''}`}><span className="tile-value">{counts.held}</span><span className="tile-label">Held (clinical)</span></div>
            <div className={`tile ${counts.missed ? 'tile-bad' : ''}`}><span className="tile-value">{counts.missed}</span><span className="tile-label">Missed</span></div>
            <div className={`tile ${adherence !== null && adherence < 80 ? 'tile-warn' : ''}`}>
              <span className="tile-value">{adherence === null ? '-' : `${adherence}%`}</span>
              <span className="tile-label">Given on record</span>
            </div>
          </div>
          <p className="hint">Adherence is given doses out of given plus missed. Clinically held and pending doses are not penalized.</p>

          {byMedicine.length > 0 && (
            <div className="card">
              <h3>{t('By medicine')}</h3>
              <table className="med-table">
                <thead><tr><th>Medicine</th><th>Given</th><th>Held</th><th>Missed</th></tr></thead>
                <tbody>
                  {byMedicine.map((m) => (
                    <tr key={m.name}><td>{m.name}</td><td>{m.given}</td><td>{m.held}</td><td>{m.missed}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="filters" style={{ marginTop: '1rem' }}>
            {['all', 'given', 'held', 'missed', 'pending'].map((s) => (
              <button key={s} className={`chip ${status === s ? 'chip-on' : ''}`} onClick={() => setStatus(s)}>
                {s === 'all' ? `All ${rows.length}` : `${STATUS_LABEL[s]} ${counts[s]}`}
              </button>
            ))}
          </div>

          {shown.length === 0 && (
            <div className="empty"><strong>No doses</strong><p className="muted">Nothing to show for this period.</p></div>
          )}

          {groups.map((g) => (
            <div key={g.day}>
              <div className="hist-day">{niceDay(g.day)}</div>
              {g.items.map((d) => {
                const late = d.status === 'given' ? minutesLate(d) : 0;
                return (
                  <article key={d.id} className={`hist-item hist-${d.status}`}>
                    <div className="hist-top">
                      <span className="hist-time">{formatTime(d.scheduled_at)}</span>
                      <span style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap', alignItems: 'center' }}>
                        {d.is_high_alert ? <span className="tag tag-bad" style={{ margin: 0 }}>{t('High alert')}</span> : null}
                        {d.verified_method && d.verified_method !== 'none' ? (
                          <span className="tag tag-good" style={{ margin: 0 }}>
                            {d.verified_method === 'qr_scan' ? 'QR' : d.verified_method === 'manual_code' ? 'ID' : '5-Rights'}
                          </span>
                        ) : null}
                        {d.is_prn ? <span className="tag" style={{ margin: 0 }}>{t('PRN')}</span> : null}
                        <span className={`badge badge-${d.status}`}>{STATUS_LABEL[d.status] || d.status}</span>
                      </span>
                    </div>
                    <p className="hist-med">{medLabel(d)}{d.quantity_per_dose > 1 ? ` (${d.quantity_per_dose} units)` : ''}</p>
                    {d.status === 'given' && (
                      <p className="muted small">
                        Given at {formatTime(d.given_at)}{d.given_by_name ? ` by ${d.given_by_name}` : ''}
                        {d.witness_name ? ` · Witness: ${d.witness_name}` : ''}
                        {late >= LATE_AFTER_MIN && <span className="late"> &middot; {late} min late</span>}
                      </p>
                    )}
                    {d.status === 'held' && (
                      <p className="muted small">
                        Clinically held{d.given_at ? ` at ${formatTime(d.given_at)}` : ''}{d.given_by_name ? ` by ${d.given_by_name}` : ''}
                        {d.note ? ` · ${d.note}` : ''}
                      </p>
                    )}
                    {d.status === 'missed' && (
                      <p className="muted small">
                        {d.note === AUTO_NOTE ? 'Not given in time (marked automatically)' : d.note ? `Reason: ${d.note}` : 'No reason recorded'}
                      </p>
                    )}
                    {d.status === 'pending' && <p className="muted small">Waiting to be given</p>}
                  </article>
                );
              })}
            </div>
          ))}
        </>
      )}
    </section>
  );
}
