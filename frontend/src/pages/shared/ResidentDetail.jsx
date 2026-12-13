import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { FileDown, Phone } from 'lucide-react';
import api, { errorMessage } from '../../api';
import { useLanguage } from '../../language';
import Avatar from '../../components/Avatar';
import Loading from '../../components/Loading';
import { useAuth } from '../../auth/AuthContext';
import { useToast } from '../../components/Toast';
import ResidentForm from '../../components/ResidentForm';
import StopPrescriptionButton from '../../components/StopPrescriptionButton';
import { medLabel } from '../../utils';
import '../people.css';

// '2026-12-05' -> '5 Dec 2026'
function niceDate(d) {
  if (!d) return '';
  return new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

// One resident: details, allergies, current prescriptions and health reports.
// Used under /manager/residents/:id and /doctor/residents/:id.
//   manager can: edit, change caregiver, deactivate
//   doctor  can: add a health report
export default function ResidentDetail() {
  const { t } = useLanguage();
  const { id } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const isManager = user.role === 'manager';
  const isDoctor = user.role === 'doctor';
  const isCaregiver = user.role === 'caregiver';
  const backPath = isManager ? '/manager/residents' : isDoctor ? '/doctor/residents' : '/caregiver/residents';

  const [resident, setResident] = useState(null);
  const [reports, setReports] = useState([]);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [caregivers, setCaregivers] = useState([]);
  const [newCaregiver, setNewCaregiver] = useState('');
  const [downloading, setDownloading] = useState(false);

  const load = useCallback(async () => {
    try {
      const requests = [api.get(`/residents/${id}`)];
      if (!isCaregiver) requests.push(api.get(`/residents/${id}/health-reports`));
      const [r, h] = await Promise.all(requests);
      setResident(r.data);
      setReports(h ? h.data : []);
      setNewCaregiver(r.data.caregiver_id ? String(r.data.caregiver_id) : '');
      setError('');
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [id, isCaregiver]);

  useEffect(() => { load(); }, [load]);

  // The manager needs the caregiver list for the "change caregiver" picker
  useEffect(() => {
    if (!isManager) return;
    api.get('/users', { params: { role: 'caregiver' } })
      .then((res) => setCaregivers(res.data.filter((c) => c.is_active)))
      .catch(() => {});
  }, [isManager]);

  async function saveEdit(payload) {
    await api.patch(`/residents/${id}`, payload);
    toast('Resident updated');
    setEditing(false);
    load();
  }

  async function changeCaregiver() {
    if (!newCaregiver) return;
    try {
      await api.put(`/residents/${id}/caregiver`, { caregiver_id: Number(newCaregiver) });
      toast('Caregiver changed');
      load();
    } catch (err) {
      toast(errorMessage(err), 'error'); // e.g. CAREGIVER_FULL
      load();
    }
  }

  async function setActive(active) {
    if (!active && !window.confirm(`Deactivate ${resident.name}? They will disappear from the lists and no new doses will be created.`)) return;
    try {
      await api.patch(`/residents/${id}`, { is_active: active });
      toast(active ? 'Resident reactivated' : 'Resident deactivated');
      if (active) load(); else navigate(backPath);
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  }

  async function downloadHealthReport() {
    setDownloading(true);
    try {
      const res = await api.get(`/residents/${id}/health-report/pdf`, { responseType: 'blob' });
      const blob = new Blob([res.data], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const slug = (resident?.name || 'resident')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'resident';
      const today = new Date().toLocaleDateString('en-CA');
      link.href = url;
      link.download = `health-report-${slug}-${today}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast(t('Health report downloaded'));
    } catch (err) {
      let msg = errorMessage(err);
      if (err.response?.data instanceof Blob) {
        try {
          const parsed = JSON.parse(await err.response.data.text());
          if (parsed?.error?.message) msg = parsed.error.message;
        } catch {
          /* ignore non-JSON blob error */
        }
      }
      toast(msg, 'error');
    } finally {
      setDownloading(false);
    }
  }

  if (error) {
    return (
      <section>
        <Link className="back" to={backPath}>&larr; Residents</Link>
        <div className="error-box" role="alert">{error}</div>
      </section>
    );
  }
  if (!resident) return <Loading />;

  return (
    <section>
      <Link className="back" to={backPath}>&larr; Residents</Link>

      {editing && (
        <ResidentForm initial={resident} submitLabel="Save changes" onSubmit={saveEdit} onCancel={() => setEditing(false)} />
      )}

      <div className="card">
        <div className="card-top">
          <div className="resident-id-row">
            <Avatar user={resident} size={56} />
            <div className="resident-id-text">
              <h2>{resident.name}</h2>
              {!resident.is_active && <span className="tag tag-muted">Inactive</span>}
            </div>
          </div>
        </div>
        <p className="kv"><span>Age:</span> {resident.age}</p>
        {resident.blood_group && <p className="kv"><span>{t('Blood group')}:</span> {resident.blood_group}</p>}
        <p className="kv"><span>Caregiver:</span> {resident.caregiver_name || 'Not assigned'}</p>
        {resident.details && <p className="kv"><span>Details:</span> {resident.details}</p>}
        {resident.allergies && <div className="allergy-box">Allergy: {resident.allergies}</div>}

        {(resident.emergency_contact_name || resident.emergency_contact_phone) && (
          <div className="emergency-box">
            <div className="emergency-head">
              <strong>{t('Emergency contact')}</strong>
              {resident.emergency_contact_relation && (
                <span className="tag">{resident.emergency_contact_relation}</span>
              )}
            </div>
            <div className="emergency-body">
              {resident.emergency_contact_name && <span>{resident.emergency_contact_name}</span>}
              {resident.emergency_contact_phone && (
                <a className="emergency-phone" href={`tel:${resident.emergency_contact_phone}`}>
                  <Phone size={15} aria-hidden="true" /> {resident.emergency_contact_phone}
                </a>
              )}
            </div>
          </div>
        )}

        {isManager && (
          <div className="row-actions">
            <button className="btn btn-outline btn-small" onClick={() => setEditing(true)}>{t('Edit')}</button>
            {resident.is_active
              ? <button className="btn btn-danger btn-small" onClick={() => setActive(false)}>Deactivate</button>
              : <button className="btn btn-outline btn-small" onClick={() => setActive(true)}>Reactivate</button>}
          </div>
        )}

        {isDoctor && (
          <div className="row-actions">
            <button
              className="btn btn-primary btn-small"
              onClick={downloadHealthReport}
              disabled={downloading}
              style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.45rem' }}
            >
              <FileDown size={18} aria-hidden="true" />
              {downloading ? t('Generating PDF…') : t('Get health report (PDF)')}
            </button>
          </div>
        )}
      </div>

      {!editing && (
        <Link className="btn btn-outline btn-small" to={`${backPath}/${resident.id}/history`}
              style={{ display: 'block', textAlign: 'center', textDecoration: 'none', margin: '0.8rem 0' }}>View dose history</Link>
      )}

      {isManager && !editing && (
        <div className="card">
          <h3>{t('Change caregiver')}</h3>
          <div className="inline-select">
            <select value={newCaregiver} onChange={(e) => setNewCaregiver(e.target.value)} aria-label="Caregiver">
              <option value="" disabled>Choose a caregiver</option>
              {caregivers.map((c) => {
                const isCurrent = c.id === resident.caregiver_id;
                const full = c.resident_count >= 5 && !isCurrent;
                return (
                  <option key={c.id} value={c.id} disabled={full}>
                    {c.name} ({c.resident_count}/5){full ? ' - full' : ''}
                  </option>
                );
              })}
            </select>
            <button className="btn btn-primary btn-small" onClick={changeCaregiver}
                    disabled={!newCaregiver || Number(newCaregiver) === resident.caregiver_id}>Change</button>
          </div>
        </div>
      )}

      <div className="card">
        <h3>{t('Current medicines')}</h3>
        {resident.prescriptions.length === 0 && <p className="muted">No active prescriptions.</p>}
        {resident.prescriptions.map((p) => (
          <div key={p.id} className="rx">
            <div className="card-top">
              <strong>{medLabel(p)}</strong>
              {p.is_prn && <span className="tag">{t('As needed (PRN)')}</span>}
            </div>
            {p.is_prn ? (
              <p className="muted small" style={{ margin: '0.2rem 0' }}>
                {t('Max {max}/day', { max: p.max_daily_doses || '—' })}
                {' · '}
                {t('{count} given today', { count: p.prn_given_today ?? 0 })}
              </p>
            ) : (
              <div>
                {p.times.map((time) => <span key={time} className="tag">{time}</span>)}
              </div>
            )}
            {p.instructions && <p className="muted small">{p.instructions}</p>}
            <p className="muted small">
              From {niceDate(p.start_date)}{p.end_date ? ` to ${niceDate(p.end_date)}` : ', ongoing'}
            </p>
            {isCaregiver && p.is_prn && resident.is_active && (
              <GivePrnAction prescription={p} residentName={resident.name} onGiven={load} />
            )}
            {isDoctor && <StopPrescriptionButton prescription={p} onStopped={load} />}
          </div>
        ))}
        {isDoctor && resident.is_active && (
          <Link className="btn btn-primary btn-small" to={`/doctor/prescribe/${resident.id}`}
                style={{ display: 'inline-block', marginTop: '0.6rem', textDecoration: 'none' }}>+ Prescribe</Link>
        )}
      </div>

      {!isCaregiver && (
        <div className="card">
          <h3>{t('Health reports')}</h3>
          {isDoctor && <AddReport residentId={resident.id} onAdded={load} />}
          {reports.length === 0 && <p className="muted">No health reports yet.</p>}
          {reports.map((h) => (
            <div key={h.id} className="report">
              <strong>{niceDate(h.report_date)}</strong> <span className="muted small">&middot; {h.doctor_name}</span>
              <p>{h.notes}</p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

// Caregiver only: give one dose of an active PRN ("as-needed") prescription.
function GivePrnAction({ prescription, residentName, onGiven }) {
  const { t } = useLanguage();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const max = prescription.max_daily_doses;
  const givenToday = prescription.prn_given_today ?? 0;
  const limitReached = max !== null && max !== undefined && givenToday >= max;

  async function give(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.post(`/doses/prn/${prescription.id}/give`, { note: note.trim() || null });
      toast(t('Given: {medicine} to {resident}', { medicine: prescription.medicine_name, resident: residentName }));
      const med = res.data.medicine;
      if (med.is_low_stock) toast(t('Low stock: only {stock} of {name} left', { stock: med.stock, name: med.name }), 'warn');
      setNote('');
      setOpen(false);
      onGiven();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  if (limitReached) {
    return <p className="muted small" style={{ marginTop: '0.4rem' }}>{t('Daily PRN limit reached')}</p>;
  }
  if (!open) {
    return (
      <div style={{ marginTop: '0.5rem' }}>
        <button type="button" className="btn btn-primary btn-small" onClick={() => setOpen(true)}>
          {t('Give PRN dose')}
        </button>
      </div>
    );
  }
  return (
    <form className="reason-box" onSubmit={give}>
      <input type="text" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)}
             placeholder={t('Reason or note (optional, e.g. pain)')} />
      <div className="dose-actions" style={{ marginTop: '0.2rem' }}>
        <button type="submit" className="btn btn-give btn-small" disabled={busy}>{busy ? t('Saving…') : t('Confirm given')}</button>
        <button type="button" className="btn btn-ghost btn-small" onClick={() => setOpen(false)} disabled={busy}>{t('Cancel')}</button>
      </div>
    </form>
  );
}

// Doctor only: write a new health report
function AddReport({ residentId, onAdded }) {
  const toast = useToast();
  const today = new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD in the browser's time zone
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState('');
  const [date, setDate] = useState(today);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api.post('/health-reports', { resident_id: residentId, notes: notes.trim(), report_date: date });
      toast('Health report saved');
      setNotes('');
      setOpen(false);
      onAdded();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return <button className="btn btn-primary btn-small" onClick={() => setOpen(true)}>+ Add report</button>;
  }

  return (
    <form className="form-card" onSubmit={submit}>
      <label htmlFor="hr-date">Date</label>
      <input id="hr-date" type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} required />

      <label htmlFor="hr-notes">Notes</label>
      <textarea id="hr-notes" value={notes} maxLength={5000} onChange={(e) => setNotes(e.target.value)} required />

      {error && <div className="error-box" role="alert">{error}</div>}
      <div className="row-actions">
        <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Saving...' : 'Save report'}</button>
        <button className="btn btn-ghost" type="button" onClick={() => setOpen(false)} disabled={busy}>Cancel</button>
      </div>
    </form>
  );
}
