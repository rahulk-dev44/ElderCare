import { useCallback, useEffect, useRef, useState } from 'react';
import api, { errorMessage } from '../../api';
import Loading from '../../components/Loading';
import DoseCard from '../../components/DoseCard';
import { beep, useAutoRefresh } from '../../utils';

const POLL_MS = 15000; // check for new due doses every 15 seconds (and on tab focus)

export default function DueNow() {
  const [doses, setDoses] = useState(null); // null = still loading
  const [error, setError] = useState('');
  const [updated, setUpdated] = useState(null);
  const seenIds = useRef(null); // ids we have already shown, to beep only for NEW ones

  const load = useCallback(async () => {
    try {
      const res = await api.get('/doses/due');
      const list = res.data;
      // Beep when a dose we have not seen before appears (not on the very first load)
      if (seenIds.current && list.some((d) => !seenIds.current.has(d.id))) beep();
      seenIds.current = new Set(list.map((d) => d.id));
      setDoses(list);
      setError('');
      setUpdated(new Date());
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);

  useAutoRefresh(load, POLL_MS);

  // Show the count in the browser tab, e.g. "(3) Due now"
  useEffect(() => {
    document.title = doses && doses.length ? `(${doses.length}) Due now | MedCare` : 'MedCare';
    return () => { document.title = 'MedCare'; };
  }, [doses]);

  return (
    <section>
      <div className="page-head">
        <h2>Due now</h2>
        <button className="btn-link" onClick={load}>Refresh</button>
      </div>
      {updated && <p className="muted small">Updated {updated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}. Refreshes automatically.</p>}

      {error && <div className="error-box" role="alert">{error}</div>}
      {doses === null && !error && <Loading />}

      {doses && doses.length > 0 && (
        <>
          <div className="banner">{doses.length} {doses.length === 1 ? 'medicine' : 'medicines'} to give</div>
          {doses.map((d) => <DoseCard key={d.id} dose={d} onChanged={load} />)}
        </>
      )}

      {doses && doses.length === 0 && (
        <div className="empty">
          <strong>All caught up</strong>
          <p className="muted">Nothing is due in the next 15 minutes.</p>
        </div>
      )}
    </section>
  );
}
