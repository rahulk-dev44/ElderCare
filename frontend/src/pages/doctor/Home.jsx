import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorMessage } from '../../api';
import { useLanguage } from '../../language';
import Avatar from '../../components/Avatar';
import Loading from '../../components/Loading';
import { useAuth } from '../../auth/AuthContext';
import { formatTime, medLabel } from '../../utils';
import '../people.css';
import '../extras.css';

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

// Doctor's landing page: numbers that matter, quick actions, latest missed doses.
export default function DoctorHome() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([
      api.get('/residents'),
      api.get('/doses/missed'),
      api.get('/medicines'),
      api.get('/dashboard/analytics'),
    ])
      .then(([r, m, med, an]) => setData({
        residents: r.data,
        missed: m.data,
        medicines: med.data,
        analytics: an.data,
      }))
      .catch((err) => setError(errorMessage(err)));
  }, []);

  if (error) return <div className="error-box" role="alert">{error}</div>;
  if (!data) return <Loading />;

  const low = data.medicines.filter((m) => m.is_low_stock);
  const expiring = data.medicines.filter((m) => m.expires_soon);
  const noCaregiver = data.residents.filter((r) => !r.caregiver_id).length;
  const abnormalVitals = data.analytics?.abnormal_vitals || [];
  const openIncidents = data.analytics?.open_incidents || [];

  return (
    <section>
      <h2>{greeting()}, {user.name}</h2>

      <div className="tiles" style={{ marginTop: '0.8rem' }}>
        <div className="tile"><span className="tile-value">{data.residents.length}</span><span className="tile-label">Residents</span></div>
        <div className={`tile ${data.missed.length ? 'tile-bad' : ''}`}>
          <span className="tile-value">{data.missed.length}</span><span className="tile-label">Missed (last 7 days)</span>
        </div>
        <div className={`tile ${low.length ? 'tile-warn' : ''}`}><span className="tile-value">{low.length}</span><span className="tile-label">Low-stock medicines</span></div>
        <div className={`tile ${expiring.length ? 'tile-warn' : ''}`}><span className="tile-value">{expiring.length}</span><span className="tile-label">Expiring soon</span></div>
      </div>

      <div className="actions-grid">
        <Link className="btn btn-primary" to="/doctor/residents">Residents</Link>
        <Link className="btn btn-primary" to="/doctor/prescribe">Prescribe</Link>
        <Link className="btn btn-primary" to="/doctor/missed">Missed log</Link>
      </div>

      {(low.length > 0 || expiring.length > 0 || noCaregiver > 0 || abnormalVitals.length > 0 || openIncidents.length > 0) && (
        <div className="card">
          <h3>{t('Needs attention')}</h3>
          <ul className="attention-list">
            {openIncidents.map((inc) => (
              <li key={`inc${inc.id}`}>
                <Link to={`/doctor/residents/${inc.resident_id}`}><strong>{inc.resident_name}</strong></Link>: {inc.title} ({inc.severity} {inc.incident_type})
              </li>
            ))}
            {abnormalVitals.map((v) => (
              <li key={`vit${v.resident_id}`}>
                <Link to={`/doctor/residents/${v.resident_id}`}><strong>{v.resident_name}</strong></Link>: abnormal vitals
                {v.systolic_bp ? ` (BP ${v.systolic_bp}/${v.diastolic_bp})` : ''}
                {v.spo2_pct ? ` (SpO₂ ${v.spo2_pct}%)` : ''}
                {v.blood_sugar ? ` (Sugar ${v.blood_sugar})` : ''}
                {v.temperature_c ? ` (Temp ${v.temperature_c}°C)` : ''}
              </li>
            ))}
            {low.map((m) => <li key={`l${m.id}`}><strong>{m.name}</strong> is low on stock ({m.stock} left). Tell the manager.</li>)}
            {expiring.map((m) => <li key={`e${m.id}`}><strong>{m.name}</strong> expires on {m.expiry_date}.</li>)}
            {noCaregiver > 0 && <li>{noCaregiver} {noCaregiver === 1 ? 'resident has' : 'residents have'} no caregiver assigned.</li>}
          </ul>
        </div>
      )}

      <div className="card">
        <div className="card-top">
          <h3>{t('Latest missed doses')}</h3>
          <Link to="/doctor/missed" className="small">See all</Link>
        </div>
        {data.missed.length === 0 && <p className="muted">No missed doses in the last 7 days.</p>}
        {data.missed.slice(0, 5).map((d) => (
          <div key={d.id} className="rx">
            <div className="resident-id-row">
              <Avatar user={{ name: d.resident_name, avatar_url: d.resident_avatar_url }} size={32} />
              <div>
                <strong>{d.resident_name}</strong> <span className="muted small">&middot; {d.scheduled_at.slice(0, 10)} {formatTime(d.scheduled_at)}</span>
                <div className="small">{medLabel(d)}</div>
              </div>
            </div>
            {d.note && <div className="muted small">{d.note}</div>}
          </div>
        ))}
      </div>
    </section>
  );
}
