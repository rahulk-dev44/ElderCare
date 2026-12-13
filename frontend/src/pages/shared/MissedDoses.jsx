import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorMessage } from '../../api';
import { useLanguage } from '../../language';
import Avatar from '../../components/Avatar';
import Loading from '../../components/Loading';
import { useAuth } from '../../auth/AuthContext';
import { formatTime, medLabel } from '../../utils';
import '../people.css';
import '../extras.css';

const ymd = (d) => d.toLocaleDateString('en-CA'); // YYYY-MM-DD in the browser's time zone
const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return ymd(d); };
const niceDay = (s) => new Date(`${s}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

const RANGES = [
  { key: 'today', label: 'Today', from: () => daysAgo(0) },
  { key: '7', label: 'Last 7 days', from: () => daysAgo(6) },
  { key: '30', label: 'Last 30 days', from: () => daysAgo(29) },
];
const AUTO_NOTE = 'Not given in time'; // written by the scheduler when a dose is 30 minutes late

// Quote a value for CSV (Excel opens it fine)
const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

// Missed-dose log for the manager and the doctor (GET /api/doses/missed).
export default function MissedDoses() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const residentsPath = user.role === 'manager' ? '/manager/residents' : '/doctor/residents';

  const [from, setFrom] = useState(daysAgo(6));
  const [to, setTo] = useState(daysAgo(0));
  const [residentId, setResidentId] = useState('');
  const [residents, setResidents] = useState([]);
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/residents').then((res) => setResidents(res.data)).catch(() => {});
  }, []);

  useEffect(() => {
    if (from > to) {
      setError('"From" must not be after "To"');
      return undefined;
    }
    let cancelled = false; // ignore answers that arrive late for an old filter
    setError('');
    const params = { from, to };
    if (residentId) params.resident_id = residentId;
    api.get('/doses/missed', { params })
      .then((res) => { if (!cancelled) setRows(res.data); })
      .catch((err) => { if (!cancelled) setError(errorMessage(err)); });
    return () => { cancelled = true; };
  }, [from, to, residentId]);

  const groups = useMemo(() => {
    const byDay = [];
    for (const d of rows || []) {
      const day = d.scheduled_at.slice(0, 10);
      const last = byDay[byDay.length - 1];
      if (last && last.day === day) last.items.push(d); else byDay.push({ day, items: [d] });
    }
    return byDay;
  }, [rows]);

  const residentCount = new Set((rows || []).map((d) => d.resident_id)).size;
  const activeRange = RANGES.find((r) => r.from() === from && to === daysAgo(0))?.key;

  function downloadCsv() {
    const lines = [['Date', 'Time', 'Resident', 'Medicine', 'Reason'].map(csvCell).join(',')];
    for (const d of rows) {
      lines.push([d.scheduled_at.slice(0, 10), formatTime(d.scheduled_at), d.resident_name, medLabel(d), d.note || '']
        .map(csvCell).join(','));
    }
    const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `missed-doses-${from}_to_${to}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  return (
    <section>
      <div className="page-head">
        <h2>{t('Missed doses')}</h2>
        <button className="btn btn-outline btn-small" onClick={downloadCsv} disabled={!rows || rows.length === 0}>Download CSV</button>
      </div>

      <div className="filters">
        {RANGES.map((r) => (
          <button key={r.key} className={`chip ${activeRange === r.key ? 'chip-on' : ''}`}
                  onClick={() => { setFrom(r.from()); setTo(daysAgo(0)); }}>{r.label}</button>
        ))}
      </div>

      <div className="date-row">
        <div>
          <label htmlFor="md-from">From</label>
          <input id="md-from" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div>
          <label htmlFor="md-to">To</label>
          <input id="md-to" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
        </div>
      </div>

      <label htmlFor="md-res">Resident</label>
      <select id="md-res" value={residentId} onChange={(e) => setResidentId(e.target.value)}>
        <option value="">All residents</option>
        {residents.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
      </select>

      {error && <div className="error-box" role="alert">{error}</div>}
      {rows === null && !error && <Loading />}

      {rows && !error && (
        rows.length === 0 ? (
          <div className="empty">
            <strong>No missed doses</strong>
            <p className="muted">Nothing was missed in this period.</p>
          </div>
        ) : (
          <>
            <p className="summary-line">
              {rows.length} missed {rows.length === 1 ? 'dose' : 'doses'}
              {residentCount > 1 ? ` across ${residentCount} residents` : ''}
            </p>
            {groups.map((g) => (
              <div key={g.day}>
                <div className="day-head">{niceDay(g.day)}</div>
                {g.items.map((d) => (
                  <article key={d.id} className="missed-item">
                    <div className="missed-top">
                      <span className="missed-time">{formatTime(d.scheduled_at)}</span>
                      {d.note === AUTO_NOTE
                        ? <span className="tag tag-warn">Not given in time</span>
                        : <span className="tag tag-muted">Caregiver reported</span>}
                    </div>
                    <div className="resident-id-row" style={{ margin: '0.25rem 0' }}>
                      <Avatar user={{ name: d.resident_name, avatar_url: d.resident_avatar_url }} size={34} />
                      <h3 style={{ margin: 0 }}><Link to={`${residentsPath}/${d.resident_id}`}>{d.resident_name}</Link></h3>
                    </div>
                    <p style={{ margin: '0.1rem 0' }}>{medLabel(d)}</p>
                    {d.note && d.note !== AUTO_NOTE && <p className="muted small">Reason: {d.note}</p>}
                    {!d.note && <p className="muted small">No reason recorded</p>}
                  </article>
                ))}
              </div>
            ))}
          </>
        )
      )}
    </section>
  );
}
