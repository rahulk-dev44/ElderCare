import { useLanguage } from './language';
import React, { useState } from 'react';

export const initialStaff = [
  { id: 3, name: 'Priya Nair', email: 'priya@medcare.test', role: 'caregiver', is_active: true },
  { id: 4, name: 'Suresh Kumar', email: 'suresh@medcare.test', role: 'caregiver', is_active: true },
  { id: 2, name: 'Dr. Rahul Mehta', email: 'doctor@medcare.test', role: 'doctor', is_active: true },
];
export const initialMedicines = [
  { id: 1, name: 'Metformin 500 mg', unit: 'tablet', stock: 120, low_stock_limit: 20, expiry_date: '2027-10-31' },
  { id: 2, name: 'Amlodipine 5 mg', unit: 'tablet', stock: 8, low_stock_limit: 10, expiry_date: '2027-06-30' },
  { id: 3, name: 'Levothyroxine 50 mcg', unit: 'tablet', stock: 35, low_stock_limit: 10, expiry_date: '2026-12-20' },
];

function Field({ label, ...props }) {
  return <label>{label}<input {...props} /></label>;
}

export default function Manager({ residents, setResidents, staff, setStaff, medicines, setMedicines, doses, onReports }) {
  const { t } = useLanguage();
  const [page, setPage] = useState('Overview');
  const [medicineId, setMedicineId] = useState(null);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const activeResidents = residents.filter(r => r.is_active);
  const countResidents = id => activeResidents.filter(r => r.caregiver_id === id).length;
  const lowStock = medicines.filter(m => m.stock <= m.low_stock_limit);
  const expiryStatus = medicine => {
    const days = Math.ceil((new Date(`${medicine.expiry_date}T23:59:59`) - new Date()) / 86400000);
    if (days < 0) return 'Expired';
    return days <= 30 ? 'Expires soon' : '';
  };
  function navigate(next) { setMedicineId(null); setPage(next); setSearch(''); setMessage(''); window.scrollTo(0, 0); }
  function viewMedicine(medicine) {
    navigate('Inventory');
    setMedicineId(medicine.id);
  }
  const selectedMedicine = medicines.find(medicine => medicine.id === medicineId);
  function open(kind, item = {}) { setEditing({ kind, item }); setError(''); }
  function save(event) {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    const { kind, item } = editing;
    const id = item.id || Date.now();
    if (form.name !== undefined && !form.name.trim()) return setError('Enter a name.');
    if (kind === 'resident') {
      const caregiver_id = Number(form.caregiver_id) || null;
      if (caregiver_id && caregiver_id !== item.caregiver_id && countResidents(caregiver_id) >= 5) return setError('This caregiver already has five residents. Choose another caregiver.');
      const updated = { ...item, id, name: form.name.trim(), age: Number(form.age), details: form.details.trim(), allergies: form.allergies.trim() || null, caregiver_id, is_active: true };
      setResidents(current => item.id ? current.map(r => r.id === id ? updated : r) : [...current, updated]);
    }
    if (kind === 'staff') {
      const email = form.email.trim().toLowerCase();
      if (staff.some(s => s.email.toLowerCase() === email && s.id !== id)) return setError('This email is already in use.');
      const updated = { id, name: form.name.trim(), email, role: form.role, is_active: true };
      setStaff(current => [...current, updated]);
    }
    if (kind === 'medicine') {
      const updated = { id, name: form.name.trim(), unit: form.unit.trim(), stock: Number(form.stock), low_stock_limit: Number(form.low_stock_limit), expiry_date: form.expiry_date };
      setMedicines(current => [...current, updated]);
    }
    if (kind === 'restock') setMedicines(current => current.map(m => m.id === id ? { ...m, stock: m.stock + Number(form.quantity) } : m));
    setMessage(kind === 'restock' ? 'Stock updated.' : 'Record saved.');
    setEditing(null);
  }
  function toggleStaff(person) {
    if (person.is_active && countResidents(person.id)) { setMessage('Reassign this caregiver’s residents before deactivating them.'); return; }
    setStaff(current => current.map(s => s.id === person.id ? { ...s, is_active: !s.is_active } : s));
    setMessage(`${person.name} ${person.is_active ? 'deactivated' : 'activated'}.`);
  }
  const matches = record => record.name.toLowerCase().includes(search.toLowerCase());
  return <>
    <main className="manager">
      <div className="page-heading"><div><p className="eyebrow">CARE HOME MANAGEMENT</p><h1>{t(page)}</h1><p>{page === 'Overview' ? 'A snapshot of your home today' : 'Manage your home’s ' + page.toLowerCase()}</p></div>{page !== 'Overview' && !selectedMedicine && <button className="primary add-button" onClick={() => open({ Residents: 'resident', Staff: 'staff', Inventory: 'medicine' }[page])}>+ Add</button>}</div>
      <p role="status" className="feedback">{message}</p>
      {page === 'Overview' ? <>
        <div className="summary-grid">
          <button onClick={() => navigate('Residents')}><strong>{activeResidents.length}</strong><span>{t('Residents')}</span></button>
          <button onClick={() => navigate('Staff')}><strong>{staff.filter(s => s.role === 'caregiver' && s.is_active).length}</strong><span>Active caregivers</span></button>
          <button onClick={() => navigate('Inventory')}><strong>{lowStock.length}</strong><span>Low-stock medicines</span></button>
          <button onClick={() => navigate('Inventory')}><strong>{medicines.filter(m => expiryStatus(m)).length}</strong><span>Expiry alerts</span></button>
        </div>
        <h2>{t('Today’s doses')}</h2><section className="panel dose-summary">{['given', 'pending', 'missed'].map(status => <div key={status}><strong>{doses.filter(d => d.status === status).length}</strong><span className={`status ${status}`}>{status}</span></div>)}</section>
        <h2 className="section-title">{t('Needs attention')}</h2><section className="panel">{lowStock.map(m => <div className="manager-row" key={m.id}><div><button className="resident-link" onClick={() => viewMedicine(m)}>{m.name}</button><p>{m.stock} {m.unit}s remaining</p></div><button className="secondary" onClick={() => open('restock', m)}>{t('Restock')}</button></div>)}{medicines.filter(m => expiryStatus(m)).map(m => <div className="manager-row" key={`expiry-${m.id}`}><div><button className="resident-link" onClick={() => viewMedicine(m)}>{m.name}</button><p>{expiryStatus(m)} · {m.expiry_date}</p></div><span className="status missed">Expiry</span></div>)}{!lowStock.length && !medicines.some(m => expiryStatus(m)) && <p className="empty">No stock or expiry alerts.</p>}</section>
        <div className="section-heading"><h2>{t('Resident reports')}</h2><button className="secondary add-button" onClick={onReports}>View reports</button></div><h2 className="section-title">{t('Missed doses')}</h2><section className="panel">{doses.filter(d => d.status === 'missed').map(d => <div className="manager-row" key={d.id}><div><strong>{residents.find(r => r.id === d.resident_id)?.name}</strong><p>{d.medicine_name} · {d.time}</p><p>{d.note || 'No reason recorded'}</p></div></div>)}{!doses.some(d => d.status === 'missed') && <p className="empty">No missed doses recorded today.</p>}</section>
      </> : selectedMedicine ? <>
        <button className="back" onClick={() => navigate('Overview')}>← Back to overview</button>
        <section className="panel details">
          <h2>{selectedMedicine.name}</h2>
          <p>{selectedMedicine.stock} in stock · Unit: {selectedMedicine.unit}</p>
          <p>Low-stock limit: {selectedMedicine.low_stock_limit}</p>
          <p>Expiry: {selectedMedicine.expiry_date}</p>
          <div className="stock-labels">
            {selectedMedicine.stock <= selectedMedicine.low_stock_limit && <span className="status pending">Low stock</span>}
            {expiryStatus(selectedMedicine) && <span className="status missed">{expiryStatus(selectedMedicine)}</span>}
          </div>
          <div className="actions"><button className="primary" onClick={() => open('restock', selectedMedicine)}>{t('Restock')}</button></div>
        </section>
      </> : <>
        <label className="search">Search {page.toLowerCase()}<input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by name" /></label>
        <section className="panel">
          {page === 'Residents' && activeResidents.filter(matches).map(r => <div className="manager-row" key={r.id}><div><strong>{r.name}</strong><p>{r.age} years · {r.details || 'No details recorded'}</p><p>Caregiver · {staff.find(s => s.id === r.caregiver_id)?.name || 'Unassigned'}</p>{r.allergies && <p className="allergy-text">Allergies · {r.allergies}</p>}</div><button className="secondary" onClick={() => open('resident', r)}>Edit</button></div>)}
          {page === 'Staff' && staff.filter(matches).map(s => <div className="manager-row" key={s.id}><div><strong>{s.name}</strong><p>{s.email}</p><p>{s.role === 'caregiver' ? `Caregiver · ${countResidents(s.id)}/5 residents` : 'Doctor'} · {s.is_active ? 'Active' : 'Inactive'}</p></div><button className="secondary" onClick={() => toggleStaff(s)}>{s.is_active ? 'Deactivate' : 'Activate'}</button></div>)}
          {page === 'Inventory' && medicines.filter(matches).map(m => <div className="manager-row" key={m.id}><div><strong>{m.name}</strong><p>{m.stock} {m.unit}s · Low-stock limit {m.low_stock_limit}</p><p>Expiry · {m.expiry_date}</p><div className="stock-labels">{m.stock <= m.low_stock_limit && <span className="status pending">Low stock</span>}{expiryStatus(m) && <span className="status missed">{expiryStatus(m)}</span>}</div></div><button className="secondary" onClick={() => open('restock', m)}>{t('Restock')}</button></div>)}
          {!(page === 'Residents' ? activeResidents : page === 'Staff' ? staff : medicines).some(matches) && <p className="empty">No matching records.</p>}
        </section>
      </>}
    </main>
    <nav className="navigation" aria-label="Manager navigation">{['Overview', 'Residents', 'Staff', 'Inventory'].map(name => <button key={name} aria-current={page === name ? 'page' : undefined} onClick={() => navigate(name)}>{t(name)}</button>)}</nav>
    {editing && <div className="overlay"><section role="dialog" aria-modal="true" aria-labelledby="manager-form-title" className="manager-dialog"><form onSubmit={save}><h2 id="manager-form-title">{editing.kind === 'restock' ? 'Restock medicine' : `${editing.item.id ? 'Edit' : 'Add'} ${editing.kind}`}</h2>
      {editing.kind === 'restock' ? <><p>{editing.item.name} · {editing.item.stock} in stock</p><Field label="Units to add" name="quantity" type="number" min="1" step="1" required autoFocus /></> : <Field label="Name" name="name" defaultValue={editing.item.name} required autoFocus maxLength={120} />}
      {editing.kind === 'resident' && <><Field label="Age" name="age" type="number" min="18" max="120" required defaultValue={editing.item.age} /><Field label="Room and care details" name="details" defaultValue={editing.item.details} /><Field label="Allergies" name="allergies" defaultValue={editing.item.allergies || ''} /><label>{t('Caregiver')}<select name="caregiver_id" defaultValue={editing.item.caregiver_id || ''}><option value="">Unassigned</option>{staff.filter(s => s.role === 'caregiver' && s.is_active).map(s => <option key={s.id} value={s.id}>{s.name} ({countResidents(s.id)}/5)</option>)}</select></label></>}
      {editing.kind === 'staff' && <><Field label="Email" name="email" type="email" required /><label>Role<select name="role"><option value="caregiver">{t('Caregiver')}</option><option value="doctor">{t('Doctor')}</option></select></label><p className="form-hint">Demo staff records do not create sign-in accounts.</p></>}
      {editing.kind === 'medicine' && <><Field label="Unit" name="unit" defaultValue="tablet" required /><Field label="Starting stock" name="stock" type="number" min="0" step="1" required /><Field label="Low-stock limit" name="low_stock_limit" type="number" min="0" step="1" defaultValue="10" required /><Field label="Expiry date" name="expiry_date" type="date" required /></>}
      {error && <p className="form-error" role="alert">{error}</p>}<div className="actions"><button type="button" className="secondary" onClick={() => setEditing(null)}>{t('Cancel')}</button><button className="primary">{t('Save')}</button></div></form></section></div>}
  </>;
}
