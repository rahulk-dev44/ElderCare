import { useEffect, useRef, useState } from 'react';
import { Camera, X } from 'lucide-react';
import { errorMessage } from '../api';
import { useLanguage } from '../language';
import Avatar, { fileToAvatarDataUrl } from './Avatar';
import '../pages/people.css';

// Popup modal form for adding OR editing a resident (Manager only).
//   <ResidentForm initial={resident} onSubmit={save} onCancel={close} />            (edit)
//   <ResidentForm caregivers={list} onSubmit={create} onCancel={close} />           (add: shows a caregiver picker)
// onSubmit(payload) must return a promise; if it throws, the message is shown here.
const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

export default function ResidentForm({ initial, caregivers, onSubmit, onCancel, submitLabel = 'Save' }) {
  const { t } = useLanguage();
  const [name, setName] = useState(initial?.name ?? '');
  const [age, setAge] = useState(initial?.age ?? '');
  const [details, setDetails] = useState(initial?.details ?? '');
  const [allergies, setAllergies] = useState(initial?.allergies ?? '');
  const [avatarUrl, setAvatarUrl] = useState(initial?.avatar_url ?? null);
  const [bloodGroup, setBloodGroup] = useState(initial?.blood_group ?? '');
  const [ecName, setEcName] = useState(initial?.emergency_contact_name ?? '');
  const [ecRelation, setEcRelation] = useState(initial?.emergency_contact_relation ?? '');
  const [ecPhone, setEcPhone] = useState(initial?.emergency_contact_phone ?? '');
  const [caregiverId, setCaregiverId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onCancel(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onCancel, busy]);

  async function onUpload(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    try {
      setAvatarUrl(await fileToAvatarDataUrl(file));
    } catch (err) {
      setError(err.message || 'Could not read that image');
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    const payload = {
      name: name.trim(),
      age: Number(age),
      details: details.trim() || null,
      allergies: allergies.trim() || null,
      avatar_url: avatarUrl,
      blood_group: bloodGroup || null,
      emergency_contact_name: ecName.trim() || null,
      emergency_contact_relation: ecRelation.trim() || null,
      emergency_contact_phone: ecPhone.trim() || null,
    };
    if (caregivers && caregiverId) payload.caregiver_id = Number(caregiverId);
    try {
      await onSubmit(payload);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  const title = t(initial ? 'Edit resident' : 'Add resident');

  return (
    <div
      className="modal-overlay"
      onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onCancel(); }}
    >
      <div className="modal-card" role="dialog" aria-modal="true" aria-label={title}>
        <form onSubmit={handleSubmit}>
          <div className="modal-head">
            <Avatar user={{ name: name || '?', avatar_url: avatarUrl }} size={52} />
            <h3>{title}</h3>
            <button type="button" className="icon-btn profile-close" onClick={onCancel} disabled={busy} aria-label={t('Cancel')}>
              <X size={17} aria-hidden="true" />
            </button>
          </div>

          <p className="section-title profile-section">{t('Resident photo')}</p>
          <div className="resident-photo-preview">
            <Avatar user={{ name: name || '?', avatar_url: avatarUrl }} size={64} />
            <div className="resident-photo-controls">
              <div className="profile-actions" style={{ marginTop: 0 }}>
                <button type="button" className="btn btn-outline btn-small" disabled={busy} onClick={() => fileRef.current?.click()}>
                  <Camera size={16} aria-hidden="true" /> {avatarUrl ? t('Change photo') : t('Upload photo')}
                </button>
                {avatarUrl && (
                  <button type="button" className="btn btn-ghost btn-small" disabled={busy} onClick={() => setAvatarUrl(null)}>
                    {t('Remove photo')}
                  </button>
                )}
              </div>
              <p className="hint">{t('Shown alongside the resident name in lists.')}</p>
            </div>
          </div>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={onUpload} />

          <label htmlFor="rf-name">{t('Full name')}</label>
          <input id="rf-name" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} required autoFocus />

          <label htmlFor="rf-age">{t('Age')}</label>
          <input id="rf-age" type="number" inputMode="numeric" min={18} max={120} value={age}
                 onChange={(e) => setAge(e.target.value)} required />

          <label htmlFor="rf-details">{t('Details (room, notes)')}</label>
          <textarea id="rf-details" value={details} maxLength={2000} onChange={(e) => setDetails(e.target.value)} />

          <label htmlFor="rf-allergies">{t('Allergies')}</label>
          <input id="rf-allergies" value={allergies} maxLength={255} placeholder="Leave empty if none"
                 onChange={(e) => setAllergies(e.target.value)} />
          <p className="hint">Doctors and caregivers see this warning next to every medicine.</p>

          <label htmlFor="rf-blood">{t('Blood group')} ({t('Optional')})</label>
          <select id="rf-blood" value={bloodGroup} onChange={(e) => setBloodGroup(e.target.value)}>
            <option value="">{t('Not set')}</option>
            {BLOOD_GROUPS.map((bg) => <option key={bg} value={bg}>{bg}</option>)}
          </select>

          <p className="section-title profile-section">{t('Emergency contact')} ({t('Optional')})</p>
          <label htmlFor="rf-ec-name">{t('Contact name')}</label>
          <input id="rf-ec-name" value={ecName} maxLength={100} placeholder={t('e.g. Anand Devi')}
                 onChange={(e) => setEcName(e.target.value)} />

          <div className="two-col">
            <div>
              <label htmlFor="rf-ec-rel">{t('Relation')}</label>
              <input id="rf-ec-rel" value={ecRelation} maxLength={50} placeholder={t('e.g. Son, Daughter')}
                     onChange={(e) => setEcRelation(e.target.value)} />
            </div>
            <div>
              <label htmlFor="rf-ec-phone">{t('Phone number')}</label>
              <input id="rf-ec-phone" type="tel" inputMode="tel" value={ecPhone} maxLength={20}
                     placeholder="+919845111001" onChange={(e) => setEcPhone(e.target.value)} />
            </div>
          </div>

          {caregivers && (
            <>
              <label htmlFor="rf-cg">{t('Caregiver')}</label>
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
            <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? t('Saving…') : submitLabel}</button>
            <button className="btn btn-ghost" type="button" onClick={onCancel} disabled={busy}>{t('Cancel')}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
