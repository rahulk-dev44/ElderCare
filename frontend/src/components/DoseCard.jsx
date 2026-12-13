import { useState } from 'react';
import api, { errorCode, errorMessage } from '../api';
import { useToast } from './Toast';
import { formatTime, medLabel, minutesLate, minutesUntil } from '../utils';

const REASONS = ['Resident refused', 'Resident asleep', 'Resident unwell', 'Medicine unavailable', 'Other'];

// One pending dose with big Given / Not given buttons.
// onChanged() tells the parent page to reload its list after any action.
export default function DoseCard({ dose, onChanged }) {
  const toast = useToast();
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
      toast(`Given: ${dose.medicine_name} to ${dose.resident_name}`);
      const med = res.data.medicine;
      if (med.is_low_stock) toast(`Low stock: only ${med.stock} of ${med.name} left`, 'warn');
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
      toast('Please type a reason', 'error');
      return;
    }
    setBusy(true);
    try {
      await api.put(`/doses/${dose.id}/not-given`, { note });
      toast(`Recorded as not given: ${dose.resident_name}`, 'warn');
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
        {late > 0 ? <span className="badge badge-late">{late} min late</span>
                  : until <= 0 ? <span className="badge badge-soon">Due now</span>
                  : until <= 60 ? <span className="badge badge-soon">Due in {until} min</span>
                  : <span className="badge badge-scheduled">Scheduled</span>}
      </div>

      <h3 className="dose-resident">{dose.resident_name}</h3>
      <p className="dose-med">
        {medLabel(dose)}
        {dose.quantity_per_dose > 1 && ` (${dose.quantity_per_dose} units)`}
      </p>
      {dose.instructions && <p className="muted">{dose.instructions}</p>}
      {dose.allergies && <p className="allergy">Allergy: {dose.allergies}</p>}

      {!askReason ? (
        <div className="dose-actions">
          <button className="btn btn-give" onClick={give} disabled={busy}>Given</button>
          <button className="btn btn-skip" onClick={() => setAskReason(true)} disabled={busy}>Not given</button>
        </div>
      ) : (
        <div className="reason-box">
          <label htmlFor={`reason-${dose.id}`}>Why was it not given?</label>
          <select id={`reason-${dose.id}`} value={reason} onChange={(e) => setReason(e.target.value)}>
            {REASONS.map((r) => <option key={r}>{r}</option>)}
          </select>
          <input type="text" maxLength={200} value={extra} onChange={(e) => setExtra(e.target.value)}
                 placeholder={reason === 'Other' ? 'Type the reason' : 'Extra note (optional)'} />
          <div className="dose-actions">
            <button className="btn btn-skip" onClick={notGiven} disabled={busy}>Confirm not given</button>
            <button className="btn btn-ghost" onClick={() => setAskReason(false)} disabled={busy}>Cancel</button>
          </div>
        </div>
      )}
    </article>
  );
}
