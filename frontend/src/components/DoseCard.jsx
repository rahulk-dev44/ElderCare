import { useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorCode, errorMessage } from '../api';
import Avatar from './Avatar';
import { useToast } from './Toast';
import { useLanguage } from '../language';
import { formatTime, medLabel, minutesLate, minutesUntil } from '../utils';

// English keys — translated at render time via t().
const REASONS = ['Resident refused', 'Resident asleep', 'Resident unwell', 'Fasting / NPO', 'Medicine unavailable', 'Other'];

// One pending dose with big Given / Not given buttons, hold-rule vitals, and 1-tap missed reasons.
export default function DoseCard({ dose, onChanged }) {
  const toast = useToast();
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [askReason, setAskReason] = useState(false);
  const [reason, setReason] = useState(REASONS[0]);
  const [extra, setExtra] = useState('');

  const late = minutesLate(dose.scheduled_at);
  const until = minutesUntil(dose.scheduled_at);
  const v = dose.latest_vitals;

  async function give() {
    setBusy(true);
    try {
      const res = await api.put(`/doses/${dose.id}/give`);
      toast(t('Given: {medicine} to {resident}', { medicine: dose.medicine_name, resident: dose.resident_name }));
      const med = res.data.medicine;
      if (med.is_low_stock) toast(t('Low stock: only {stock} of {name} left', { stock: med.stock, name: med.name }), 'warn');
    } catch (err) {
      toast(errorMessage(err), errorCode(err) === 'ALREADY_LOGGED' ? 'warn' : 'error');
    } finally {
      setBusy(false);
      onChanged();
    }
  }

  async function notGiven(explicitReason = null) {
    const picked = explicitReason || reason;
    const note = picked === 'Other' ? extra.trim() : extra.trim() ? `${picked}: ${extra.trim()}` : picked;
    if (!note) {
      toast(t('Please type a reason'), 'error');
      return;
    }
    setBusy(true);
    try {
      await api.put(`/doses/${dose.id}/not-given`, { note });
      toast(t('Recorded as not given: {resident}', { resident: dose.resident_name }), 'warn');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
      setAskReason(false);
      onChanged();
    }
  }

  return (
    <article className={`dose ${late > 0 ? 'dose-late' : ''}`}>
      <div className="dose-head">
        <span className="dose-time">{formatTime(dose.scheduled_at)}</span>
        <span style={{ display: 'flex', gap: '0.35rem', alignItems: 'center', flexWrap: 'wrap' }}>
          {dose.covering_for_name && (
            <span className="tag" style={{ margin: 0 }}>{t('Cover: {name}', { name: dose.covering_for_name })}</span>
          )}
          {late > 0 ? <span className="badge badge-late">{t('{minutes} min late', { minutes: late })}</span>
                    : until <= 0 ? <span className="badge badge-soon">{t('Due now')}</span>
                    : until <= 60 ? <span className="badge badge-soon">{t('Due in {minutes} min', { minutes: until })}</span>
                    : <span className="badge badge-scheduled">{t('Scheduled')}</span>}
        </span>
      </div>

      <Link to={`/caregiver/residents/${dose.resident_id}`} className="resident-id-row resident-link-inline" style={{ margin: '0.35rem 0 0.25rem' }}>
        <Avatar user={{ name: dose.resident_name, avatar_url: dose.resident_avatar_url }} size={38} />
        <h3 className="dose-resident" style={{ margin: 0 }}>{dose.resident_name}</h3>
      </Link>
      <p className="dose-med">
        {medLabel(dose)}
        {dose.quantity_per_dose > 1 && ` (${dose.quantity_per_dose} units)`}
      </p>
      {dose.instructions && <p className="muted">{dose.instructions}</p>}
      {dose.hold_rule && (
        <div className="warn-box" style={{ marginTop: '0.45rem', padding: '0.45rem 0.65rem' }} role="note">
          <strong>{t('Safety check')}:</strong> {dose.hold_rule}
        </div>
      )}
      {v && (dose.hold_rule || v.systolic_bp >= 140 || (v.spo2_pct !== null && v.spo2_pct < 94)) && (
        <div className="vitals-chips" style={{ marginTop: '0.35rem' }}>
          <span className="muted small">{t('Latest vitals')}:</span>
          {v.systolic_bp !== null && <span className="tag">BP {v.systolic_bp}/{v.diastolic_bp}</span>}
          {v.blood_sugar !== null && <span className="tag">Sugar {v.blood_sugar}</span>}
          {v.pulse_bpm !== null && <span className="tag">Pulse {v.pulse_bpm}</span>}
          {v.spo2_pct !== null && <span className="tag">SpO₂ {v.spo2_pct}%</span>}
        </div>
      )}
      {dose.allergies && <p className="allergy">{t('Allergy: {allergies}', { allergies: dose.allergies })}</p>}
      {dose.is_expired && (
        <p className="allergy" role="alert">
          {t('Expired on {date} — do not give', { date: dose.expiry_date })}
        </p>
      )}

      {!askReason ? (
        <div className="dose-actions">
          <button className="btn btn-give" onClick={give} disabled={busy || dose.is_expired}>{t('Given')}</button>
          <button className="btn btn-skip" onClick={() => setAskReason(true)} disabled={busy}>{t('Not given')}</button>
        </div>
      ) : (
        <div className="reason-box">
          <label>{t('Why was it not given?')}</label>
          <div className="filters" style={{ margin: '0.15rem 0' }}>
            {REASONS.map((r) => (
              <button
                key={r}
                type="button"
                className={`chip ${reason === r ? 'chip-on' : ''}`}
                onClick={() => setReason(r)}
                disabled={busy}
              >
                {t(r)}
              </button>
            ))}
          </div>
          <input type="text" maxLength={200} value={extra} onChange={(e) => setExtra(e.target.value)}
                 placeholder={reason === 'Other' ? t('Type the reason') : t('Extra note (optional)')} />
          <div className="dose-actions">
            <button className="btn btn-skip" onClick={() => notGiven()} disabled={busy}>{t('Confirm not given')}</button>
            <button className="btn btn-ghost" onClick={() => setAskReason(false)} disabled={busy}>{t('Cancel')}</button>
          </div>
        </div>
      )}
    </article>
  );
}
