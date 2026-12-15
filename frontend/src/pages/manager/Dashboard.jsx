import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorMessage } from '../../api';
import Loading from '../../components/Loading';
import { useLanguage } from '../../language';
import '../people.css';

// Manager home: today's numbers + 7-day caregiver/resident adherence & clinical alerts.
export default function ManagerDashboard() {
  const { t } = useLanguage();
  const [data, setData] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([api.get('/dashboard/summary'), api.get('/dashboard/analytics')])
      .then(([s, a]) => {
        setData(s.data);
        setAnalytics(a.data);
      })
      .catch((e) => setError(errorMessage(e)));
  }, []);

  if (error) return <div className="error-box" role="alert">{error}</div>;
  if (!data) return <Loading />;

  const d = data.doses_today;
  const win = analytics?.missed_by_window || { morning: 0, afternoon: 0, evening: 0, night: 0 };
  const openIncidents = analytics?.open_incidents || [];
  const abnormalVitals = analytics?.abnormal_vitals || [];

  return (
    <section>
      <h2>{t('Dashboard')}</h2>
      <h3 className="section-title">{t("Today's doses")}</h3>
      <div className="tiles">
        <Tile label={t('Total')} value={d.total} />
        <Tile label={t('Given')} value={d.given} tone="good" />
        <Tile label={t('Pending')} value={d.pending} />
        <Tile label={t('Missed')} value={d.missed} tone={d.missed ? 'bad' : undefined} />
      </div>
      {d.held > 0 && (
        <p className="muted small" style={{ margin: '0.45rem 0 0' }}>
          {t('{count} dose(s) clinically held today (excluded from missed count).', { count: d.held })}
        </p>
      )}
      <p style={{ margin: '0.7rem 0 0' }}><Link to="/manager/missed" style={{ color: 'var(--teal)', fontWeight: 600 }}>{t('View the missed-dose log →')}</Link></p>

      <h3 className="section-title">{t('Home')}</h3>
      <div className="tiles">
        <Tile label={t('Residents')} value={data.residents} />
        <Tile label={t('Caregivers')} value={data.caregivers} />
        <Tile
          label={t('7-day adherence')}
          value={data.adherence_7d?.pct !== null && data.adherence_7d?.pct !== undefined ? `${data.adherence_7d.pct}%` : '-'}
          tone={data.adherence_7d?.pct !== null && data.adherence_7d?.pct < 80 ? 'warn' : 'good'}
        />
        <Link to="/manager/medicines?filter=supply" style={{ textDecoration: 'none', color: 'inherit' }}>
          <Tile label={t('≤7d supply')} value={data.running_out_soon_count || 0} tone={data.running_out_soon_count ? 'warn' : undefined} />
        </Link>
        <Link to="/manager/medicines?filter=low" style={{ textDecoration: 'none', color: 'inherit' }}>
          <Tile label={t('Low stock')} value={data.low_stock_count} tone={data.low_stock_count ? 'warn' : undefined} />
        </Link>
        <Link to="/manager/medicines?filter=expiring" style={{ textDecoration: 'none', color: 'inherit' }}>
          <Tile label={t('Expiring soon')} value={data.expiring_soon_count} tone={data.expiring_soon_count ? 'warn' : undefined} />
        </Link>
      </div>

      {analytics && (
        <>
          {(openIncidents.length > 0 || abnormalVitals.length > 0) && (
            <div className="card" style={{ marginTop: '1rem' }}>
              <h3>{t('Clinical & safety alerts')}</h3>
              {openIncidents.map((inc) => (
                <div key={`inc-${inc.id}`} className="rx">
                  <Link to={`/manager/residents/${inc.resident_id}`}><strong>{inc.resident_name}</strong></Link>
                  <span className={`tag ${inc.severity === 'high' ? 'tag-bad' : 'tag-warn'}`} style={{ marginLeft: '0.4rem' }}>
                    {inc.severity} {inc.incident_type}
                  </span>
                  <p className="muted small">{inc.title}</p>
                </div>
              ))}
              {abnormalVitals.map((v) => (
                <div key={`vit-${v.resident_id}`} className="rx">
                  <Link to={`/manager/residents/${v.resident_id}`}><strong>{v.resident_name}</strong></Link>
                  <span className="tag tag-bad" style={{ marginLeft: '0.4rem' }}>{t('Abnormal vitals')}</span>
                  <p className="muted small">
                    {v.systolic_bp ? `BP ${v.systolic_bp}/${v.diastolic_bp} ` : ''}
                    {v.spo2_pct ? `SpO₂ ${v.spo2_pct}% ` : ''}
                    {v.blood_sugar ? `Sugar ${v.blood_sugar} ` : ''}
                    {v.temperature_c ? `Temp ${v.temperature_c}°C` : ''}
                  </p>
                </div>
              ))}
            </div>
          )}

          <div className="card" style={{ marginTop: '1rem' }}>
            <h3>{t('7-day adherence by caregiver')}</h3>
            {analytics.by_caregiver.length === 0 ? (
              <p className="muted">{t('No caregivers yet.')}</p>
            ) : (
              analytics.by_caregiver.map((c) => (
                <div key={c.id} className="adh-bar-row">
                  <div className="card-top">
                    <strong>{c.name}</strong>
                    <span className={`tag ${c.pct === null ? 'tag-muted' : c.pct >= 85 ? 'tag-good' : 'tag-warn'}`}>
                      {c.pct !== null ? `${c.pct}% (${c.given}/${c.given + c.missed})` : t('No doses')}
                    </span>
                  </div>
                  <div className="adh-track">
                    <div className="adh-fill" style={{ width: `${c.pct ?? 0}%` }} />
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="card" style={{ marginTop: '1rem' }}>
            <h3>{t('7-day missed doses by time of day')}</h3>
            <div className="vitals-chips" style={{ marginTop: '0.5rem' }}>
              <span className="tag">{t('Morning')}: <strong>{win.morning}</strong></span>
              <span className="tag">{t('Afternoon')}: <strong>{win.afternoon}</strong></span>
              <span className="tag">{t('Evening')}: <strong>{win.evening}</strong></span>
              <span className="tag">{t('Night')}: <strong>{win.night}</strong></span>
            </div>
          </div>

          <div className="card" style={{ marginTop: '1rem' }}>
            <h3>{t('Resident adherence (lowest first)')}</h3>
            {analytics.by_resident.slice(0, 5).map((r) => (
              <div key={r.id} className="rx" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Link to={`/manager/residents/${r.id}`}><strong>{r.name}</strong></Link>
                <span className={`tag ${r.pct === null ? 'tag-muted' : r.pct >= 85 ? 'tag-good' : r.pct >= 70 ? 'tag-warn' : 'tag-bad'}`}>
                  {r.pct !== null ? `${r.pct}% (${r.given}/${r.given + r.missed})` : '-'}
                </span>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

function Tile({ label, value, tone }) {
  return (
    <div className={`tile ${tone ? `tile-${tone}` : ''}`}>
      <span className="tile-value">{value}</span>
      <span className="tile-label">{label}</span>
    </div>
  );
}
