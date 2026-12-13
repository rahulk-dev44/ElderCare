import { useCallback, useEffect, useState } from 'react';
import { Camera } from 'lucide-react';
import api, { errorMessage } from '../../api';
import Loading from '../../components/Loading';
import { useToast } from '../../components/Toast';
import { useLanguage } from '../../language';
import Avatar, { STOCK_AVATARS } from '../../components/Avatar';
import '../people.css';

// Manager: list of doctors and caregivers, add staff, deactivate / reactivate.
export default function Staff() {
  const { t } = useLanguage();
  const toast = useToast();
  const [staff, setStaff] = useState(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [adding, setAdding] = useState(false);
  const [editingWhatsApp, setEditingWhatsApp] = useState(null);
  const [editingPhoto, setEditingPhoto] = useState(null);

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

  async function savePhoto(user, avatar_url) {
    try {
      await api.patch(`/users/${user.id}`, { avatar_url });
      toast(t('Photo updated'));
      setEditingPhoto(null);
      load();
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  }

  async function saveWhatsApp(user, number, optIn) {
    try {
      await api.patch(`/users/${user.id}`, { whatsapp_number: number, whatsapp_opt_in: optIn });
      toast(`WhatsApp settings updated for ${user.name}`);
      setEditingWhatsApp(null);
      load();
    } catch (err) {
      toast(errorMessage(err), 'error');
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
                <span className="muted small">{u.email}</span>
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <span className="tag" style={{ textTransform: 'capitalize' }}>{u.role}</span>
              {!u.is_active && <span className="tag tag-muted">Inactive</span>}
            </div>
          </div>
          <div className="whatsapp-summary">
            <span><strong>{t('Photo:')}</strong></span>
            {editingPhoto === u.id ? (
              <span className="staff-presets">
                {STOCK_AVATARS.map((src) => (
                  <button key={src} type="button" className={`preset-btn${u.avatar_url === src ? ' preset-selected' : ''}`} onClick={() => savePhoto(u, src)} aria-label={t('Stock photos')} aria-pressed={u.avatar_url === src}>
                    <img src={src} alt="" width={36} height={36} />
                  </button>
                ))}
                <button type="button" className="btn btn-ghost btn-small" onClick={() => setEditingPhoto(null)}>{t('Cancel')}</button>
              </span>
            ) : (
              <button type="button" className="btn btn-outline btn-small btn-refresh" onClick={() => setEditingPhoto(u.id)}><Camera size={16} aria-hidden="true" /> {t('Change photo')}</button>
            )}
          </div>
          {u.role === 'caregiver' && (
            <>
              <p className="kv"><span>Residents:</span> {u.resident_count} of 5</p>
              {editingWhatsApp?.id === u.id ? (
                <WhatsAppEditor user={u} onCancel={() => setEditingWhatsApp(null)} onSave={saveWhatsApp} />
              ) : (
                <div className="whatsapp-summary">
                  <span><strong>WhatsApp:</strong> {u.whatsapp_number || 'Not configured'}</span>
                  <span className={`tag ${u.whatsapp_opt_in ? 'tag-good' : 'tag-muted'}`}>{u.whatsapp_opt_in ? 'Alerts on' : 'Alerts off'}</span>
                  <button className="btn btn-outline btn-small" onClick={() => setEditingWhatsApp(u)}>Configure</button>
                </div>
              )}
            </>
          )}
          <div className="row-actions">
            <button className={`btn btn-small ${u.is_active ? 'btn-danger' : 'btn-outline'}`} onClick={() => toggleActive(u)}>
              {u.is_active ? 'Deactivate' : 'Reactivate'}
            </button>
          </div>
        </article>
      ))}
      </div>
    </section>
  );
}

function WhatsAppEditor({ user, onCancel, onSave }) {
  const [number, setNumber] = useState(user.whatsapp_number || '');
  const [optIn, setOptIn] = useState(!!user.whatsapp_opt_in);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    await onSave(user, number.trim(), optIn);
    setBusy(false);
  }

  return (
    <form className="whatsapp-editor" onSubmit={submit}>
      <label htmlFor={`wa-${user.id}`}>WhatsApp number</label>
      <input id={`wa-${user.id}`} value={number} onChange={(e) => setNumber(e.target.value)} placeholder="+919876543210" />
      <label className="checkbox-label"><input type="checkbox" checked={optIn} onChange={(e) => setOptIn(e.target.checked)} /> Send medication alerts</label>
      <p className="hint">Use international format. The caregiver must agree to receive alerts.</p>
      <div className="row-actions">
        <button className="btn btn-primary btn-small" disabled={busy}>{busy ? 'Saving...' : 'Save WhatsApp'}</button>
        <button className="btn btn-ghost btn-small" type="button" onClick={onCancel} disabled={busy}>Cancel</button>
      </div>
    </form>
  );
}

function AddStaffForm({ onDone, onCancel }) {
  const toast = useToast();
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'caregiver' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api.post('/users', { ...form, name: form.name.trim(), email: form.email.trim() });
      toast(`${form.name.trim()} was added`);
      onDone();
    } catch (err) {
      setError(errorMessage(err)); // e.g. "A user with this email already exists"
      setBusy(false);
    }
  }

  return (
    <form className="form-card" onSubmit={handleSubmit}>
      <h3>Add staff member</h3>

      <label htmlFor="sf-name">Full name</label>
      <input id="sf-name" value={form.name} maxLength={100} onChange={set('name')} required />

      <label htmlFor="sf-email">Email (used to log in)</label>
      <input id="sf-email" type="email" value={form.email} onChange={set('email')} required />

      <label htmlFor="sf-pass">Password</label>
      <input id="sf-pass" type="password" autoComplete="new-password" minLength={8} maxLength={72}
             value={form.password} onChange={set('password')} required />
      <p className="hint">At least 8 characters. Tell them to keep it private.</p>

      <label htmlFor="sf-role">Role</label>
      <select id="sf-role" value={form.role} onChange={set('role')}>
        <option value="caregiver">Caregiver</option>
        <option value="doctor">Doctor</option>
      </select>

      {error && <div className="error-box" role="alert">{error}</div>}

      <div className="row-actions">
        <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Adding...' : 'Add staff'}</button>
        <button className="btn btn-ghost" type="button" onClick={onCancel} disabled={busy}>Cancel</button>
      </div>
    </form>
  );
}
