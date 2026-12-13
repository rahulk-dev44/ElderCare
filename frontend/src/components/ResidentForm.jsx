import { useState } from 'react';
import { errorMessage } from '../api';
import { useLanguage } from '../language';
import '../pages/people.css';

// Form for adding OR editing a resident.
//   <ResidentForm initial={resident} onSubmit={save} onCancel={close} />            (edit)
//   <ResidentForm caregivers={list} onSubmit={create} onCancel={close} />           (add: shows a caregiver picker)
// onSubmit(payload) must return a promise; if it throws, the message is shown here.
export default function ResidentForm({ initial, caregivers, onSubmit, onCancel, submitLabel = 'Save' }) {
  const { t } = useLanguage();
  const [name, setName] = useState(initial?.name ?? '');
  const [age, setAge] = useState(initial?.age ?? '');
  const [details, setDetails] = useState(initial?.details ?? '');
  const [allergies, setAllergies] = useState(initial?.allergies ?? '');
  const [caregiverId, setCaregiverId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    const payload = {
      name: name.trim(),
      age: Number(age),
      details: details.trim() || null,
      allergies: allergies.trim() || null,
    };
    if (caregivers && caregiverId) payload.caregiver_id = Number(caregiverId);
    try {
      await onSubmit(payload);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <form className="form-card" onSubmit={handleSubmit}>
      <h3>{t(initial ? 'Edit resident' : 'Add resident')}</h3>

      <label htmlFor="rf-name">Full name</label>
      <input id="rf-name" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} required />

      <label htmlFor="rf-age">Age</label>
      <input id="rf-age" type="number" inputMode="numeric" min={18} max={120} value={age}
             onChange={(e) => setAge(e.target.value)} required />

      <label htmlFor="rf-details">Details (room, notes)</label>
      <textarea id="rf-details" value={details} maxLength={2000} onChange={(e) => setDetails(e.target.value)} />

      <label htmlFor="rf-allergies">Allergies</label>
      <input id="rf-allergies" value={allergies} maxLength={255} placeholder="Leave empty if none"
             onChange={(e) => setAllergies(e.target.value)} />
      <p className="hint">Doctors and caregivers see this warning next to every medicine.</p>

      {caregivers && (
        <>
          <label htmlFor="rf-cg">Caregiver</label>
          <select id="rf-cg" value={caregiverId} onChange={(e) => setCaregiverId(e.target.value)}>
            <option value="">Assign later</option>
            {caregivers.map((c) => (
              <option key={c.id} value={c.id} disabled={c.resident_count >= 5}>
                {c.name} ({c.resident_count}/5 residents){c.resident_count >= 5 ? ' - full' : ''}
              </option>
            ))}
          </select>
        </>
      )}

      {error && <div className="error-box" role="alert">{error}</div>}

      <div className="row-actions">
        <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Saving...' : submitLabel}</button>
        <button className="btn btn-ghost" type="button" onClick={onCancel} disabled={busy}>Cancel</button>
      </div>
    </form>
  );
}
