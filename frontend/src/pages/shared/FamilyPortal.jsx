import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api, { errorMessage } from '../../api';
import Avatar from '../../components/Avatar';
import Loading from '../../components/Loading';
import VitalsChart from '../../components/VitalsChart';
import { useLanguage } from '../../language';
import '../people.css';

// Public read-only care update page for a resident's emergency contact (/family/:token).
export default function FamilyPortal() {
  const { token } = useParams();
  const { t } = useLanguage();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get(`/family/${token}`)
      .then((res) => setData(res.data))
      .catch((err) => setError(errorMessage(err)));
  }, [token]);

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-brand">
          <div>
            <strong>ElderCare — {t('Family Care Update')}</strong>
            <span className="whoami">{t('Read-only resident summary')}</span>
          </div>
        </div>
        <Link to="/login" className="btn btn-ghost btn-small" style={{ textDecoration: 'none' }}>
          {t('Staff sign in')}
        </Link>
      </header>

      <main className="content">
        {error && <div className="error-box" role="alert">{error}</div>}
        {!data && !error && <Loading />}

        {data && (
          <section>
            <div className="card">
              <div className="resident-id-row">
                <Avatar user={data.resident} size={56} />
                <div>
                  <h2>{data.resident.name}</h2>
                  <p className="muted small">
                    {t('Age')}: {data.resident.age}
                    {data.resident.blood_group ? ` · ${t('Blood group')}: ${data.resident.blood_group}` : ''}
                    {data.resident.caregiver_name ? ` · ${t('Caregiver')}: ${data.resident.caregiver_name}` : ''}
                  </p>
                </div>
              </div>
              {data.resident.allergies && (
                <div className="allergy-box" style={{ marginTop: '0.6rem' }}>
                  {t('Allergy')}: {data.resident.allergies}
                </div>
              )}
            </div>

            <div className="tiles" style={{ marginTop: '0.8rem' }}>
              <div className={`tile ${data.adherence_7d.pct !== null && data.adherence_7d.pct >= 85 ? 'tile-good' : ''}`}>
                <span className="tile-value">
                  {data.adherence_7d.pct !== null ? `${data.adherence_7d.pct}%` : '-'}
                </span>
                <span className="tile-label">{t('7-day medication adherence')}</span>
              </div>
              <div className={`tile ${data.adherence_30d.pct !== null && data.adherence_30d.pct >= 85 ? 'tile-good' : ''}`}>
                <span className="tile-value">
                  {data.adherence_30d.pct !== null ? `${data.adherence_30d.pct}%` : '-'}
                </span>
                <span className="tile-label">{t('30-day medication adherence')}</span>
              </div>
            </div>

            <div className="card" style={{ marginTop: '0.9rem' }}>
              <h3>{t('Current medications')}</h3>
              {data.prescriptions.length === 0 ? (
                <p className="muted">{t('No active medications.')}</p>
              ) : (
                data.prescriptions.map((p, idx) => (
                  <div key={idx} className="rx">
                    <strong>{p.medicine_name}{p.dosage ? ` · ${p.dosage}` : ''}</strong>
                    {p.is_prn ? (
                      <span className="tag" style={{ marginLeft: '0.4rem' }}>{t('As needed')}</span>
                    ) : (
                      <div style={{ marginTop: '0.2rem' }}>
                        {p.times.map((tm) => <span key={tm} className="tag">{tm}</span>)}
                      </div>
                    )}
                    {p.instructions && <p className="muted small">{p.instructions}</p>}
                  </div>
                ))
              )}
            </div>

            <div className="card">
              <h3>{t('Recent vitals')}</h3>
              <VitalsChart vitals={data.vitals} />
              {data.vitals.length === 0 ? (
                <p className="muted">{t('No vitals recorded yet.')}</p>
              ) : (
                data.vitals.map((v, i) => (
                  <div key={i} className="report">
                    <strong>{String(v.recorded_at).slice(0, 16)}</strong>
                    <div className="vitals-chips" style={{ marginTop: '0.25rem' }}>
                      {v.systolic_bp !== null && <span className="tag">BP {v.systolic_bp}/{v.diastolic_bp}</span>}
                      {v.blood_sugar !== null && <span className="tag">Sugar {v.blood_sugar} mg/dL</span>}
                      {v.temperature_c !== null && <span className="tag">Temp {v.temperature_c}°C</span>}
                      {v.pulse_bpm !== null && <span className="tag">Pulse {v.pulse_bpm} bpm</span>}
                      {v.spo2_pct !== null && <span className="tag">SpO₂ {v.spo2_pct}%</span>}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="card">
              <h3>{t('Recent doctor updates')}</h3>
              {data.reports.length === 0 ? (
                <p className="muted">{t('No doctor updates yet.')}</p>
              ) : (
                data.reports.map((rep, i) => (
                  <div key={i} className="report">
                    <strong>{rep.report_date}</strong> <span className="muted small">· {rep.doctor_name}</span>
                    <p>{rep.notes}</p>
                  </div>
                ))
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
