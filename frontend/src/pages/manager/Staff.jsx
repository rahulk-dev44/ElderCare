import { useCallback, useEffect, useState } from 'react';
import api, { errorMessage } from '../../api';
import { useToast } from '../../components/Toast';
import '../people.css';

// Manager: list of doctors and caregivers, add staff, deactivate / reactivate.
export default function Staff() {
  const toast = useToast();
  const [staff, setStaff] = useState(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [adding, setAdding] = useState(false);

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
        <h2>Staff</h2>
        {!adding && <button className="btn btn-primary btn-small" onClick={() => setAdding(true)}>+ Add</button>}
      </div>

      {adding && <AddStaffForm onDone={() => { setAdding(false); load(); }} onCancel={() => setAdding(false)} />}

      <div className="filters">
        {[['all', 'All'], ['doctor', 'Doctors'], ['caregiver', 'Caregivers']].map(([value, label]) => (
          <button key={value} className={`chip ${filter === value ? 'chip-on' : ''}`} onClick={() => setFilter(value)}>{label}</button>
        ))}
      </div>

      {error && <div className="error-box" role="alert">{error}</div>}
      {staff === null && !error && <p className="muted">Loading...</p>}
      {staff && shown.length === 0 && <div className="empty"><p className="muted">No staff to show.</p></div>}

      {shown.map((u) => (
        <article key={u.id} className="card" style={u.is_active ? undefined : { opacity: 0.7 }}>
          <div className="card-top">
            <div>
              <h3>{u.name}</h3>
              <span className="muted small">{u.email}</span>
            </div>
            <div style={{ textAlign: 'right' }}>
              <span className="tag" style={{ textTransform: 'capitalize' }}>{u.role}</span>
              {!u.is_active && <span className="tag tag-muted">Inactive</span>}
            </div>
          </div>
          {u.role === 'caregiver' && (
            <p className="kv"><span>Residents:</span> {u.resident_count} of 5</p>
          )}
          <div className="row-actions">
            <button className={`btn btn-small ${u.is_active ? 'btn-danger' : 'btn-outline'}`} onClick={() => toggleActive(u)}>
              {u.is_active ? 'Deactivate' : 'Reactivate'}
            </button>
          </div>
        </article>
      ))}
    </section>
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
