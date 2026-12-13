import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import api, { errorMessage } from '../../api';
import Avatar from '../../components/Avatar';
import Loading from '../../components/Loading';
import { useLanguage } from '../../language';
import '../people.css';

const LABELS = { queued: 'Queued', sent: 'Sent', delivered: 'Delivered', failed: 'Failed' };

export default function Alerts() {
  const { t } = useLanguage();
  const [alerts, setAlerts] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await api.get('/alerts');
      setAlerts(res.data);
      setError('');
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <section>
      <div className="page-head">
        <h2>{t('WhatsApp alerts')}</h2>
        <button className="btn btn-ghost btn-small btn-refresh" onClick={load}><RefreshCw size={16} aria-hidden="true" /> {t('Refresh')}</button>
      </div>
      <p className="muted">{t('Medication reminders sent to opted-in caregivers.')}</p>
      {error && <div className="error-box" role="alert">{error}</div>}
      {alerts === null && !error && <Loading />}
      {alerts && alerts.length === 0 && <div className="empty"><p className="muted">{t('No WhatsApp alerts yet.')}</p></div>}
      <div className="card-list">
      {alerts?.map((alert) => (
        <article className="card alert-card" key={alert.id}>
          <div className="card-top">
            <div className="resident-id-row">
              <Avatar user={{ name: alert.resident_name, avatar_url: alert.resident_avatar_url }} size={38} />
              <div>
                <h3>{alert.resident_name}</h3>
                <p className="muted">{alert.medicine_name} · {alert.scheduled_at}</p>
              </div>
            </div>
            <span className={`tag alert-${alert.status}`}>{t(LABELS[alert.status] || alert.status)}</span>
          </div>
          <p className="kv"><span>{t('Caregiver:')}</span> {alert.caregiver_name}</p>
          <p className="kv"><span>{t('Number:')}</span> {alert.recipient_number}</p>
          {alert.attempts > 0 && <p className="muted small">{t('Attempts: {attempts}', { attempts: alert.attempts })}</p>}
          {alert.last_error && <p className="error-text">{alert.last_error}</p>}
        </article>
      ))}
      </div>
    </section>
  );
}
