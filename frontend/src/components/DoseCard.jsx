import { useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorCode, errorMessage } from '../api';
import Avatar from './Avatar';
import { useToast } from './Toast';
import { useLanguage } from '../language';
import { formatTime, medLabel, minutesLate, minutesUntil } from '../utils';

// English keys — translated at render time via t().
const REASONS = ['Resident refused', 'Resident asleep', 'Resident unwell', 'Medicine unavailable', 'Other'];

// One pending dose with big Given / Not given buttons.
// onChanged() tells the parent page to reload its list after any action.
export default function DoseCard({ dose, onChanged }) {
  const toast = useToast();
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [askReason, setAskReason] = useState(false);
  const [reason, setReason] = useState(REASONS[0]);
  const [extra, setExtra] = useState('');

  const late = minutesLate(dose.scheduled_at);
  const until = minutesUntil(dose.scheduled_at);

  async function give() {
    setBusy(true);
    try {
      const res = await api.put(`/doses/${dose.id}/give`);
      toast(t('Given: {medicine} to {resident}', { medicine: dose.medicine_name, resident: dose.resident_name }));
      const med = res.data.medicine;
      if (med.is_low_stock) toast(t('Low stock: only {stock} of {name} left', { stock: med.stock, name: med.name }), 'warn');
    } catch (err) {
      // e.g. STOCK_EMPTY or ALREADY_LOGGED: show the server's message
      toast(errorMessage(err), errorCode(err) === 'ALREADY_LOGGED' ? 'warn' : 'error');
    } finally {
      setBusy(false);
      onChanged();
    }
  }

  async function notGiven() {
    const note = reason === 'Other' ? extra.trim() : extra.trim() ? `${reason}: ${extra.trim()}` : reason;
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
        {late > 0 ? <span className="badge badge-late">{t('{minutes} min late', { minutes: late })}</span>
                  : until <= 0 ? <span className="badge badge-soon">{t('Due now')}</span>
                  : until <= 60 ? <span className="badge badge-soon">{t('Due in {minutes} min', { minutes: until })}</span>
                  : <span className="badge badge-scheduled">{t('Scheduled')}</span>}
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
          <label htmlFor={`reason-${dose.id}`}>{t('Why was it not given?')}</label>
          <select id={`reason-${dose.id}`} value={reason} onChange={(e) => setReason(e.target.value)}>
            {REASONS.map((r) => <option key={r} value={r}>{t(r)}</option>)}
          </select>
          <input type="text" maxLength={200} value={extra} onChange={(e) => setExtra(e.target.value)}
                 placeholder={reason === 'Other' ? t('Type the reason') : t('Extra note (optional)')} />
          <div className="dose-actions">
            <button className="btn btn-skip" onClick={notGiven} disabled={busy}>{t('Confirm not given')}</button>
            <button className="btn btn-ghost" onClick={() => setAskReason(false)} disabled={busy}>{t('Cancel')}</button>
          </div>
        </div>
      )}
    </article>
  );
}
