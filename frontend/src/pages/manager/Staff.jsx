import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Pencil, X } from 'lucide-react';
import api, { errorMessage } from '../../api';
import Loading from '../../components/Loading';
import { useToast } from '../../components/Toast';
import { useLanguage } from '../../language';
import Avatar, { STOCK_AVATARS, fileToAvatarDataUrl } from '../../components/Avatar';
import '../people.css';

// Manager: list of doctors and caregivers, add staff, deactivate / reactivate.
export default function Staff() {
  const { t } = useLanguage();
  const toast = useToast();
  const [staff, setStaff] = useState(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [adding, setAdding] = useState(false);
  const [editingUser, setEditingUser] = useState(null); // staff member open in the edit popup

  const load = useCallback(async () => {
    try {
      const res = await api.get('/users');
      setStaff(res.data);
      setError('');
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function toggleActive(user) {
    const next = !user.is_active;
    if (!next && !window.confirm(`Deactivate ${user.name}? They will no longer be able to log in.`)) return;
    try {
      await api.patch(`/users/${user.id}`, { is_active: next });
      toast(`${user.name} was ${next ? 'reactivated' : 'deactivated'}`);
      load();
    } catch (err) {
      toast(errorMessage(err), 'error'); // e.g. "Reassign their residents first"
    }
  }

  const shown = (staff || []).filter((u) => filter === 'all' || u.role === filter);

  return (
    <section>
      <div className="page-head">
        <h2>{t('Staff')}</h2>
        {!adding && <button className="btn btn-primary btn-small" onClick={() => setAdding(true)}>+ {t('Add')}</button>}
      </div>

      {adding && <AddStaffForm onDone={() => { setAdding(false); load(); }} onCancel={() => setAdding(false)} />}

      <div className="filters">
        {[['all', 'All'], ['doctor', 'Doctors'], ['caregiver', 'Caregivers']].map(([value, label]) => (
          <button key={value} className={`chip ${filter === value ? 'chip-on' : ''}`} onClick={() => setFilter(value)}>{t(label)}</button>
        ))}
      </div>

      {error && <div className="error-box" role="alert">{error}</div>}
      {staff === null && !error && <Loading />}
      {staff && shown.length === 0 && <div className="empty"><p className="muted">{t('No staff to show.')}</p></div>}

      <div className="card-list">
      {shown.map((u) => (
        <article key={u.id} className="card" style={u.is_active ? undefined : { opacity: 0.7 }}>
          <div className="card-top">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0 }}>
              <Avatar user={u} size={42} />
              <div>
                <h3>{u.name}</h3>
                <span className="muted small" style={{ display: 'block' }}>{u.email}</span>
                {u.job_title && <span className="muted small" style={{ display: 'block' }}>{u.job_title}</span>}
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <span className="tag" style={{ textTransform: 'capitalize' }}>{u.role}</span>
              {!u.is_active && <span className="tag tag-muted">Inactive</span>}
            </div>
          </div>
          {u.role === 'caregiver' && (
            <>
              <p className="kv"><span>Residents:</span> {u.resident_count} of 5</p>
              <div className="whatsapp-summary">
                <span><strong>WhatsApp:</strong> {u.whatsapp_number || 'Not configured'}</span>
                <span className={`tag ${u.whatsapp_opt_in ? 'tag-good' : 'tag-muted'}`}>{t(u.whatsapp_opt_in ? 'Alerts on' : 'Alerts off')}</span>
              </div>
            </>
          )}
          <div className="row-actions">
            <button type="button" className="btn btn-small btn-outline btn-refresh" onClick={() => setEditingUser(u)}>
              <Pencil size={16} aria-hidden="true" /> {t('Edit')}
            </button>
            <button className={`btn btn-small ${u.is_active ? 'btn-danger' : 'btn-outline'}`} onClick={() => toggleActive(u)}>
              {u.is_active ? 'Deactivate' : 'Reactivate'}
            </button>
          </div>
        </article>
      ))}
      </div>

      {editingUser && (
        <EditStaffPopup
          target={editingUser}
          onClose={() => setEditingUser(null)}
          onSaved={() => { setEditingUser(null); load(); }}
        />
      )}
    </section>
  );
}

// Edit-staff popup: name, profile photo (stock preset or upload) and,
// for caregivers, WhatsApp alerts — all saved in one PATCH /users/:id.
function EditStaffPopup({ target, onClose, onSaved }) {
  const { t } = useLanguage();
  const toast = useToast();
  const [name, setName] = useState(target.name);
  const [email, setEmail] = useState(target.email);
  const [phone, setPhone] = useState(target.phone_number || '');
  const [address, setAddress] = useState(target.address || '');
  const [jobTitle, setJobTitle] = useState(target.job_title || '');
  const [avatarUrl, setAvatarUrl] = useState(target.avatar_url || null);
  const [waNumber, setWaNumber] = useState(target.whatsapp_number || '');
  const [waOptIn, setWaOptIn] = useState(!!target.whatsapp_opt_in);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef(null);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function onUpload(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setAvatarUrl(await fileToAvatarDataUrl(file));
    } catch {
      toast('Could not read that image', 'error');
    }
  }

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api.patch(`/users/${target.id}`, {
        name: name.trim(),
        email: email.trim(),
        phone_number: phone.trim(),
        address: address.trim(),
        job_title: jobTitle.trim(),
        avatar_url: avatarUrl,
        ...(target.role === 'caregiver' ? { whatsapp_number: waNumber.trim(), whatsapp_opt_in: waOptIn } : {}),
      });
      toast(t('Staff details saved'));
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <div
      className="modal-overlay"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="modal-card" role="dialog" aria-modal="true" aria-label={t('Edit staff member')}>
        <form onSubmit={submit}>
          <div className="modal-head">
            <Avatar user={{ ...target, avatar_url: avatarUrl }} size={52} />
            <div>
              <h3>{t('Edit staff member')}</h3>
              <p className="muted small" style={{ margin: 0 }}>{email} · {target.role}</p>
            </div>
            <button type="button" className="icon-btn profile-close" onClick={onClose} aria-label={t('Cancel')}>
              <X size={17} aria-hidden="true" />
            </button>
          </div>

          <label htmlFor={`edit-name-${target.id}`}>{t('Full name')}</label>
          <input id={`edit-name-${target.id}`} value={name} onChange={(e) => setName(e.target.value)} required autoFocus />

          <label htmlFor={`edit-email-${target.id}`}>{t('Email')}</label>
          <input id={`edit-email-${target.id}`} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />

          <label htmlFor={`edit-phone-${target.id}`}>{t('Phone number')}</label>
          <input id={`edit-phone-${target.id}`} type="tel" inputMode="tel" placeholder="+919876543210" value={phone} onChange={(e) => setPhone(e.target.value)} />

          <label htmlFor={`edit-job-${target.id}`}>{t('Job title')}</label>
          <input id={`edit-job-${target.id}`} value={jobTitle} maxLength={100} placeholder={t('e.g. Senior Caregiver')} onChange={(e) => setJobTitle(e.target.value)} />

          <label htmlFor={`edit-address-${target.id}`}>{t('Address')}</label>
          <textarea id={`edit-address-${target.id}`} value={address} maxLength={255} rows={2} onChange={(e) => setAddress(e.target.value)} />

          <p className="section-title profile-section">{t('Change photo')}</p>
          <div className="edit-photo-row">
            <Avatar user={{ ...target, avatar_url: avatarUrl }} size={64} />
            <div className="profile-presets edit-presets">
              {STOCK_AVATARS.map((src) => (
                <button
                  key={src}
                  type="button"
                  className={`preset-btn${avatarUrl === src ? ' preset-selected' : ''}`}
                  onClick={() => setAvatarUrl(src)}
                  aria-label={t('Stock photos')}
                  aria-pressed={avatarUrl === src}
                >
                  <img src={src} alt="" width={48} height={48} />
                </button>
              ))}
            </div>
          </div>
          <div className="profile-actions">
            <button type="button" className="btn btn-outline btn-small" onClick={() => fileRef.current?.click()}>
              <Camera size={16} aria-hidden="true" /> {t('Upload your photo')}
            </button>
            {avatarUrl && (
              <button type="button" className="btn btn-ghost btn-small" onClick={() => setAvatarUrl(null)}>
                {t('Remove photo')}
              </button>
            )}
          </div>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={onUpload} />

          {target.role === 'caregiver' && (
            <>
              <label htmlFor={`wa-${target.id}`}>{t('WhatsApp number')}</label>
              <input id={`wa-${target.id}`} value={waNumber} onChange={(e) => setWaNumber(e.target.value)} placeholder="+919876543210" />
              <label className="checkbox-label">
                <input type="checkbox" checked={waOptIn} onChange={(e) => setWaOptIn(e.target.checked)} /> {t('Send medication alerts')}
              </label>
              <p className="hint">{t('Use international format. The caregiver must agree to receive alerts.')}</p>
            </>
          )}

          {error && <div className="error-box" role="alert">{error}</div>}

          <div className="row-actions">
            <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? t('Saving…') : t('Save changes')}</button>
            <button className="btn btn-ghost" type="button" onClick={onClose} disabled={busy}>{t('Cancel')}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

function AddStaffForm({ onDone, onCancel }) {
  const toast = useToast();
  const { t } = useLanguage();
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'caregiver', phone_number: '', address: '', job_title: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api.post('/users', {
        ...form,
        name: form.name.trim(),
        email: form.email.trim(),
        phone_number: form.phone_number.trim(),
        address: form.address.trim(),
        job_title: form.job_title.trim(),
      });
      toast(`${form.name.trim()} was added`);
      onDone();
    } catch (err) {
      setError(errorMessage(err)); // e.g. "A user with this email already exists"
      setBusy(false);
    }
  }

  return (
    <form className="form-card" onSubmit={handleSubmit}>
      <h3>{t('Add staff member')}</h3>

      <label htmlFor="sf-name">{t('Full name')}</label>
      <input id="sf-name" value={form.name} maxLength={100} onChange={set('name')} required />

      <label htmlFor="sf-email">{t('Email (used to log in)')}</label>
      <input id="sf-email" type="email" value={form.email} onChange={set('email')} required />

      <label htmlFor="sf-pass">{t('Password')}</label>
      <input id="sf-pass" type="password" autoComplete="new-password" minLength={8} maxLength={72}
             value={form.password} onChange={set('password')} required />
      <p className="hint">{t('At least 8 characters. Tell them to keep it private.')}</p>

      <label htmlFor="sf-role">{t('Role')}</label>
      <select id="sf-role" value={form.role} onChange={set('role')}>
        <option value="caregiver">{t('Caregiver')}</option>
        <option value="doctor">{t('Doctor')}</option>
      </select>

      <label htmlFor="sf-job">{t('Job title')} ({t('Optional')})</label>
      <input id="sf-job" value={form.job_title} maxLength={100} placeholder={t('e.g. Senior Caregiver')} onChange={set('job_title')} />

      <label htmlFor="sf-phone">{t('Phone number')} ({t('Optional')})</label>
      <input id="sf-phone" type="tel" inputMode="tel" placeholder="+919876543210" value={form.phone_number} onChange={set('phone_number')} />

      <label htmlFor="sf-address">{t('Address')} ({t('Optional')})</label>
      <textarea id="sf-address" value={form.address} maxLength={255} rows={2} onChange={set('address')} />

      {error && <div className="error-box" role="alert">{error}</div>}

      <div className="row-actions">
        <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? t('Adding…') : t('Add staff')}</button>
        <button className="btn btn-ghost" type="button" onClick={onCancel} disabled={busy}>{t('Cancel')}</button>
      </div>
    </form>
  );
}
