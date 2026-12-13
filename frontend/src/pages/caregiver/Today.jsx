import { useCallback, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import api, { errorMessage } from '../../api';
import Avatar from '../../components/Avatar';
import Loading from '../../components/Loading';
import DoseCard from '../../components/DoseCard';
import { useLanguage } from '../../language';
import { formatTime, medLabel, useAutoRefresh } from '../../utils';

const POLL_MS = 30000;
const LABEL = { pending: 'Pending', given: 'Given', missed: 'Missed' };

export default function Today() {
  const { t } = useLanguage();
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

  useAutoRefresh(load, POLL_MS);

  const count = (s) => (doses || []).filter((d) => d.status === s).length;
  const shown = (doses || []).filter((d) => filter === 'all' || d.status === filter);

  return (
    <section>
      <div className="page-head">
        <h2>{t("Today's medicines")}</h2>
        <button className="btn btn-ghost btn-small btn-refresh" onClick={load}><RefreshCw size={16} aria-hidden="true" /> {t('Refresh')}</button>
      </div>

      {error && <div className="error-box" role="alert">{error}</div>}
      {doses === null && !error && <Loading />}

      {doses && (
        <>
          <div className="filters">
            <button className={`chip ${filter === 'all' ? 'chip-on' : ''}`} onClick={() => setFilter('all')}>{t('All')} {doses.length}</button>
            {Object.keys(LABEL).map((s) => (
              <button key={s} className={`chip ${filter === s ? 'chip-on' : ''}`} onClick={() => setFilter(s)}>
                {t(LABEL[s])} {count(s)}
              </button>
            ))}
          </div>

          {shown.length === 0 && <div className="empty"><p className="muted">{t('No doses to show.')}</p></div>}

          <div className="dose-list">
            {shown.map((d) =>
              d.status === 'pending' ? (
                <DoseCard key={d.id} dose={d} onChanged={load} />
              ) : (
                <article key={d.id} className="dose dose-done">
                  <div className="dose-head">
                    <span className="dose-time">{formatTime(d.scheduled_at)}</span>
                    <span className={`badge badge-${d.status}`}>{t(LABEL[d.status])}</span>
                  </div>
                  <div className="resident-id-row" style={{ margin: '0.35rem 0 0.25rem' }}>
                    <Avatar user={{ name: d.resident_name, avatar_url: d.resident_avatar_url }} size={36} />
                    <h3 className="dose-resident" style={{ margin: 0 }}>{d.resident_name}</h3>
                  </div>
                  <p className="dose-med">{medLabel(d)}</p>
                  {d.status === 'given' && <p className="muted small">{t('Given at {time}', { time: formatTime(d.given_at) })}</p>}
                  {d.note && <p className="muted small">{t('Note: {note}', { note: d.note })}</p>}
                </article>
              )
            )}
          </div>
        </>
      )}
    </section>
  );
}
