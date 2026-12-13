import { useCallback, useEffect, useState } from 'react';
import api, { errorMessage } from '../../api';
import Avatar from '../../components/Avatar';
import Loading from '../../components/Loading';
import { useToast } from '../../components/Toast';
import { useLanguage } from '../../language';
import '../people.css';

const SHIFTS = [
  { value: 'morning', label: 'Morning' },
  { value: 'afternoon', label: 'Afternoon' },
  { value: 'night', label: 'Night' },
];

function defaultShift() {
  const h = new Date().getHours();
  if (h < 14) return 'morning';
  if (h < 21) return 'afternoon';
  return 'night';
}

// Caregiver, Doctor, Manager: daily shift handoff notes (general or per-resident).
export default function ShiftNotes() {
  const { t } = useLanguage();
  const toast = useToast();
  const [notes, setNotes] = useState(null);
  const [residents, setResidents] = useState([]);
  const [shiftFilter, setShiftFilter] = useState('all');
  const [resFilter, setResFilter] = useState('');
  const [error, setError] = useState('');

  const [adding, setAdding] = useState(false);
  const [shift, setShift] = useState(defaultShift());
  const [residentId, setResidentId] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const params = {};
      if (shiftFilter !== 'all') params.shift = shiftFilter;
      if (resFilter) params.resident_id = resFilter;
      const [nRes, rRes] = await Promise.all([
        api.get('/shift-notes', { params }),
        api.get('/residents'),
      ]);
      setNotes(nRes.data);
      setResidents(rRes.data);
      setError('');
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [shiftFilter, resFilter]);

  useEffect(() => { load(); }, [load]);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post('/shift-notes', {
        shift,
        resident_id: residentId ? Number(residentId) : null,
        note: text.trim(),
      });
      toast(t('Handoff note saved'));
      setText('');
      setResidentId('');
      setAdding(false);
      load();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <div className="page-head">
        <h2>{t('Shift handoff')}</h2>
        {!adding && (
          <button type="button" className="btn btn-primary btn-small" onClick={() => setAdding(true)}>
            + {t('Add note')}
          </button>
        )}
      </div>
      <p className="muted">{t('Daily handoff notes shared across shifts, doctors, and management.')}</p>

      {adding && (
        <form className="form-card" onSubmit={submit}>
          <h3>{t('New shift note')}</h3>
          <div className="two-col">
            <div>
              <label htmlFor="sn-shift">{t('Shift')}</label>
              <select id="sn-shift" value={shift} onChange={(e) => setShift(e.target.value)}>
                {SHIFTS.map((s) => <option key={s.value} value={s.value}>{t(s.label)}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="sn-res">{t('Resident')} ({t('Optional')})</label>
              <select id="sn-res" value={residentId} onChange={(e) => setResidentId(e.target.value)}>
                <option value="">{t('General / whole home')}</option>
                {residents.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </div>
          </div>
          <label htmlFor="sn-note">{t('Note')}</label>
          <textarea id="sn-note" maxLength={2000} value={text} onChange={(e) => setText(e.target.value)}
                    placeholder={t('e.g. Refused afternoon tea; monitor hydration on evening shift.')} required />
          <div className="row-actions">
            <button type="submit" className="btn btn-primary btn-small" disabled={busy}>{busy ? t('Saving…') : t('Save note')}</button>
            <button type="button" className="btn btn-ghost btn-small" onClick={() => setAdding(false)} disabled={busy}>{t('Cancel')}</button>
          </div>
        </form>
      )}

      <div className="filters">
        <button type="button" className={`chip ${shiftFilter === 'all' ? 'chip-on' : ''}`} onClick={() => setShiftFilter('all')}>{t('All')}</button>
        {SHIFTS.map((s) => (
          <button key={s.value} type="button" className={`chip ${shiftFilter === s.value ? 'chip-on' : ''}`} onClick={() => setShiftFilter(s.value)}>
            {t(s.label)}
          </button>
        ))}
      </div>

      <label htmlFor="sn-filter-res">{t('Filter by resident')}</label>
      <select id="sn-filter-res" value={resFilter} onChange={(e) => setResFilter(e.target.value)}>
        <option value="">{t('All notes')}</option>
        {residents.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
      </select>

      {error && <div className="error-box" role="alert">{error}</div>}
      {notes === null && !error && <Loading />}
      {notes && notes.length === 0 && <div className="empty"><p className="muted">{t('No shift handoff notes yet.')}</p></div>}

      {notes && notes.map((n) => (
        <article key={n.id} className="card">
          <div className="card-top">
            <div className="resident-id-row">
              {n.resident_id && <Avatar user={{ name: n.resident_name, avatar_url: n.resident_avatar_url }} size={36} />}
              <div>
                <strong>{n.resident_name || t('General note')}</strong>
                <span className="muted small" style={{ display: 'block' }}>
                  {n.author_name} ({n.author_role}) · {String(n.created_at).slice(0, 16)}
                </span>
              </div>
            </div>
            <span className="tag" style={{ textTransform: 'capitalize' }}>{t(n.shift.charAt(0).toUpperCase() + n.shift.slice(1))}</span>
          </div>
          <p style={{ margin: '0.6rem 0 0', whiteSpace: 'pre-wrap' }}>{n.note}</p>
        </article>
      ))}
    </section>
  );
}
