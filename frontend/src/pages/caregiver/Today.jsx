import { useCallback, useEffect, useState } from 'react';
import api, { errorMessage } from '../../api';
import DoseCard from '../../components/DoseCard';
import { formatTime, medLabel } from '../../utils';

const POLL_MS = 60000;
const LABEL = { pending: 'Pending', given: 'Given', missed: 'Missed' };

export default function Today() {
  const [doses, setDoses] = useState(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');

  const load = useCallback(async () => {
    try {
      const res = await api.get('/doses/today');
      setDoses(res.data);
      setError('');
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [load]);

  const count = (s) => (doses || []).filter((d) => d.status === s).length;
  const shown = (doses || []).filter((d) => filter === 'all' || d.status === filter);

  return (
    <section>
      <div className="page-head">
        <h2>Today's medicines</h2>
        <button className="btn-link" onClick={load}>Refresh</button>
      </div>

      {error && <div className="error-box" role="alert">{error}</div>}
      {doses === null && !error && <p className="muted">Loading...</p>}

      {doses && (
        <>
          <div className="filters">
            <button className={`chip ${filter === 'all' ? 'chip-on' : ''}`} onClick={() => setFilter('all')}>All {doses.length}</button>
            {Object.keys(LABEL).map((s) => (
              <button key={s} className={`chip ${filter === s ? 'chip-on' : ''}`} onClick={() => setFilter(s)}>
                {LABEL[s]} {count(s)}
              </button>
            ))}
          </div>

          {shown.length === 0 && <div className="empty"><p className="muted">No doses to show.</p></div>}

          {shown.map((d) =>
            d.status === 'pending' ? (
              <DoseCard key={d.id} dose={d} onChanged={load} />
            ) : (
              <article key={d.id} className="dose dose-done">
                <div className="dose-head">
                  <span className="dose-time">{formatTime(d.scheduled_at)}</span>
                  <span className={`badge badge-${d.status}`}>{LABEL[d.status]}</span>
                </div>
                <h3 className="dose-resident">{d.resident_name}</h3>
                <p className="dose-med">{medLabel(d)}</p>
                {d.status === 'given' && <p className="muted small">Given at {formatTime(d.given_at)}</p>}
                {d.note && <p className="muted small">Note: {d.note}</p>}
              </article>
            )
          )}
        </>
      )}
    </section>
  );
}
