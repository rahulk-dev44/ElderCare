import { useLanguage } from './language';
import React, { useState } from 'react';

export default function Doctor({ residents, prescriptions, setPrescriptions, medicines, reports, setReports, doses, readOnly = false }) {
  const { t } = useLanguage();
  const [selected, setSelected] = useState(null);
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState('Residents');
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const person = residents.find(r => r.id === selected);
  const today = new Date().toLocaleDateString('en-CA');
  function save(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    if (form === 'report') {
      if (!values.notes.trim()) return setError('Enter report notes.');
      setReports(current => [{ id: Date.now(), resident_id: selected, doctor_name: 'Dr. Rahul Mehta', notes: values.notes.trim(), report_date: values.report_date }, ...current]);
    } else {
      const medicine = medicines.find(m => m.id === Number(values.medicine_id));
      const times = [...new Set(values.times.split(',').map(t => t.trim()))];
      if (!values.dosage.trim() || times.some(t => !/^([01]\d|2[0-3]):[0-5]\d$/.test(t))) return setError('Enter a dosage and times in HH:MM format, separated by commas.');
      if (values.end_date && values.end_date < values.start_date) return setError('End date must follow the start date.');
      if (prescriptions.some(p => p.resident_id === selected && p.medicine_name === medicine.name && p.is_active !== false && (!p.end_date || p.end_date >= values.start_date) && (!values.end_date || (p.start_date || '2000-01-01') <= values.end_date))) return setError('An active prescription for this medicine overlaps these dates.');
      setPrescriptions(current => [...current, { id: Date.now(), resident_id: selected, medicine_id: medicine.id, medicine_name: medicine.name, dosage: values.dosage.trim(), quantity_per_dose: Number(values.quantity), instructions: values.instructions.trim(), times: times.sort(), start_date: values.start_date, end_date: values.end_date || null, is_active: true }]);
    }
    setForm(null); setError('');
  }
  return <main>
    {person ? <>
      <button className="back" onClick={() => setSelected(null)}>← Back to residents</button><h1>{person.name}</h1><p>{person.age} years · {person.details}</p><p className="allergy-text">Allergies · {person.allergies || 'No allergies recorded'}</p>
      <div className="section-heading"><h2>{t('Prescriptions')}</h2>{!readOnly && <button className="primary add-button" onClick={() => {setForm('prescription');setError('');}}>+ Add</button>}</div>
      <section className="panel">{prescriptions.filter(p => p.resident_id === selected).map(p => <article className="prescription" key={p.id}><h3>{p.medicine_name}</h3><p>{p.dosage} · {p.quantity_per_dose} unit per dose · {p.times.join(', ')}</p><p>{p.instructions}</p><p>{p.start_date || 'Existing prescription'} {p.end_date && `to ${p.end_date}`}</p>{p.is_active === false ? <span className="status missed">Stopped</span> : !readOnly && <button className="secondary add-button" onClick={() => { if (window.confirm(`Stop ${p.medicine_name} for ${person.name}?`)) setPrescriptions(current => current.map(item => item.id === p.id ? {...item, is_active:false, end_date:today} : item)); }}>Stop prescription</button>}</article>)}{!prescriptions.some(p => p.resident_id === selected) && <p className="empty">No prescriptions yet.</p>}</section>
      <div className="section-heading"><h2>{t('Health reports')}</h2>{!readOnly && <button className="primary add-button" onClick={() => {setForm('report');setError('');}}>+ Add</button>}</div><section className="panel">{reports.filter(r => r.resident_id === selected).sort((a,b) => b.report_date.localeCompare(a.report_date)).map(r => <article className="prescription" key={r.id}><strong>{r.report_date}</strong><p className="report-notes">{r.notes}</p><small>{r.doctor_name}</small></article>)}{!reports.some(r => r.resident_id === selected) && <p className="empty">No health reports yet.</p>}</section>
    </> : <><h1>{t(readOnly ? 'Resident reports' : 'Doctor workspace')}</h1><div className="filters">{['Residents','Missed doses'].map(name => <button key={name} className={name === tab ? 'selected' : ''} onClick={() => setTab(name)}>{t(name)}</button>)}</div><label className="search">{t('Search residents')}<input type="search" value={search} onChange={e => setSearch(e.target.value)} /></label><section className="panel">{tab === 'Residents' ? residents.filter(r => r.is_active !== false && r.name.toLowerCase().includes(search.toLowerCase())).map(r => <button className="resident-row" key={r.id} onClick={() => setSelected(r.id)}><span><strong>{r.name}</strong><small>{r.age} years · {r.details}</small></span><span className="chevron">›</span></button>) : doses.filter(d => d.status === 'missed' && residents.find(r => r.id === d.resident_id)?.name.toLowerCase().includes(search.toLowerCase())).map(d => <article className="prescription" key={d.id}><strong>{residents.find(r => r.id === d.resident_id)?.name}</strong><p>{d.medicine_name} · {d.time}</p><p>{d.note}</p></article>)}{tab === 'Missed doses' && !doses.some(d => d.status === 'missed') && <p className="empty">No missed doses today.</p>}</section></>}
    {form && <div className="overlay"><section role="dialog" aria-modal="true" aria-labelledby="doctor-title" className="manager-dialog"><form onSubmit={save}><h2 id="doctor-title">Add {form === 'report' ? 'health report' : 'prescription'}</h2>{form === 'report' ? <><label>Report date<input type="date" name="report_date" defaultValue={today} required /></label><label>Notes<textarea name="notes" required autoFocus /></label></> : <><label>Medicine<select name="medicine_id" required>{medicines.map(m => <option value={m.id} key={m.id}>{m.name}</option>)}</select></label><label>Dosage<input name="dosage" required placeholder="500 mg" /></label><label>Units per dose<input name="quantity" type="number" min="1" step="1" defaultValue="1" required /></label><label>Times, separated by commas<input name="times" placeholder="08:00, 20:00" required /></label><label>Start date<input type="date" name="start_date" defaultValue={today} required /></label><label>End date (optional)<input type="date" name="end_date" /></label><label>Instructions<textarea name="instructions" /></label></>}{error && <p role="alert" className="form-error">{error}</p>}<div className="actions"><button type="button" className="secondary" onClick={() => setForm(null)}>{t('Cancel')}</button><button className="primary">{t('Save')}</button></div></form></section></div>}
  </main>;
}
