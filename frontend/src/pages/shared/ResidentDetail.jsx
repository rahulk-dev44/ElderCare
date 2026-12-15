import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { FileDown, Phone, QrCode, Share2, ShieldAlert } from 'lucide-react';
import api, { errorMessage } from '../../api';
import { useLanguage } from '../../language';
import Avatar from '../../components/Avatar';
import Loading from '../../components/Loading';
import { useAuth } from '../../auth/AuthContext';
import { useToast } from '../../components/Toast';
import ResidentForm from '../../components/ResidentForm';
import ResidentQrModal from '../../components/ResidentQrModal';
import StopPrescriptionButton from '../../components/StopPrescriptionButton';
import VitalsChart from '../../components/VitalsChart';
import { medLabel } from '../../utils';
import '../people.css';

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const INCIDENT_TYPE_LABELS = {
  fall: 'Fall',
  symptom: 'Symptom',
  adverse_reaction: 'Adverse reaction',
  hospital_visit: 'Hospital visit',
  other: 'Other',
};

function frequencySummary(p) {
  if (p.is_prn) return '';
  if (p.frequency_type === 'days_of_week' && p.days_of_week?.length) {
    return ` · ${p.days_of_week.map((d) => WEEKDAY_NAMES[d] || d).join(', ')}`;
  }
  if (p.frequency_type === 'interval' && p.interval_days) {
    return ` · Every ${p.interval_days} days`;
  }
  return '';
}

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
  const [vitals, setVitals] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [pastPrescriptions, setPastPrescriptions] = useState([]);
  const [editingRxId, setEditingRxId] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [caregivers, setCaregivers] = useState([]);
  const [newCaregiver, setNewCaregiver] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [downloadingMar, setDownloadingMar] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [marMonth, setMarMonth] = useState(() => new Date().toISOString().slice(0, 7));

  const load = useCallback(async () => {
    try {
      const requests = [
        api.get(`/residents/${id}`),
        api.get('/vitals', { params: { resident_id: id, limit: 15 } }),
        api.get('/incidents', { params: { resident_id: id, limit: 20 } }),
      ];
      if (!isCaregiver) requests.push(api.get(`/residents/${id}/health-reports`));
      if (isDoctor) requests.push(api.get('/prescriptions', { params: { resident_id: id, include_inactive: true } }));

      const resList = await Promise.all(requests);
      const r = resList[0];
      const v = resList[1];
      const inc = resList[2];
      let idx = 3;
      const h = !isCaregiver ? resList[idx++] : null;
      const allRx = isDoctor ? resList[idx++] : null;

      setResident(r.data);
      setVitals(v.data);
      setIncidents(inc.data);
      setReports(h ? h.data : []);
      setPastPrescriptions(allRx ? allRx.data.filter((p) => !p.is_active) : []);
      setNewCaregiver(r.data.caregiver_id ? String(r.data.caregiver_id) : '');
      setError('');
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [id, isCaregiver, isDoctor]);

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

  async function downloadMarPdf() {
    setDownloadingMar(true);
    try {
      const res = await api.get(`/residents/${id}/mar/pdf`, {
        params: { month: marMonth },
        responseType: 'blob',
      });
      const blob = new Blob([res.data], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const slug = (resident?.name || 'resident').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'resident';
      link.href = url;
      link.download = `mar-${slug}-${marMonth}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast(t('Monthly MAR PDF downloaded'));
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setDownloadingMar(false);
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
              {resident.wristband_code && (
                <span className="tag" style={{ marginTop: '0.2rem' }}>{resident.wristband_code}</span>
              )}
            </div>
          </div>
          <button
            type="button"
            className="btn btn-outline btn-small"
            onClick={() => setShowQrModal(true)}
            style={{ flex: 'none', display: 'inline-flex', alignItems: 'center', gap: '0.35rem', minHeight: '38px' }}
          >
            <QrCode size={16} aria-hidden="true" /> {t('Wristband QR')}
          </button>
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
        <div className="row-actions" style={{ margin: '0.8rem 0', flexWrap: 'wrap' }}>
          <Link className="btn btn-outline btn-small" to={`${backPath}/${resident.id}/history`}
                style={{ flex: 1, textAlign: 'center', textDecoration: 'none' }}>View dose history</Link>
          {(isManager || isDoctor) && (
            <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', flex: 1 }}>
              <input type="month" value={marMonth} onChange={(e) => setMarMonth(e.target.value)}
                     aria-label={t('MAR month')} style={{ minHeight: '38px', padding: '0.3rem 0.5rem', width: 'auto' }} />
              <button type="button" className="btn btn-outline btn-small" onClick={downloadMarPdf} disabled={downloadingMar}
                      style={{ whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                <FileDown size={15} aria-hidden="true" />
                {downloadingMar ? t('Generating…') : t('MAR PDF')}
              </button>
            </div>
          )}
        </div>
      )}

      {isManager && !editing && (
        <FamilyAccessCard resident={resident} onChanged={load} />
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
              <span>
                {p.is_high_alert && <span className="tag tag-bad" style={{ marginRight: '0.3rem' }}>{t('HIGH ALERT')}</span>}
                {p.pre_dose_vital_type && p.pre_dose_vital_type !== 'none' && (
                  <span className="tag tag-warn" style={{ marginRight: '0.3rem' }}>
                    {t('Pre-dose: {vital}', { vital: p.pre_dose_vital_type.replace('_', ' ') })}
                  </span>
                )}
                {p.requires_witness && <span className="tag tag-warn" style={{ marginRight: '0.3rem' }}>{t('Witness')}</span>}
                {p.is_expired && <span className="tag tag-bad" style={{ marginRight: '0.3rem' }}>{t('Expired')}</span>}
                {p.is_prn && <span className="tag">{t('As needed (PRN)')}</span>}
              </span>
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
            {p.hold_rule && (
              <p className="warn-box" style={{ margin: '0.35rem 0', padding: '0.35rem 0.6rem', fontSize: '0.85rem' }}>
                <strong>{t('Hold rule')}:</strong> {p.hold_rule}
              </p>
            )}
            <p className="muted small">
              From {niceDate(p.start_date)}{p.end_date ? ` to ${niceDate(p.end_date)}` : ', ongoing'}
              {frequencySummary(p)}
              {p.quantity_per_dose > 1 ? ` · ${p.quantity_per_dose} units/dose` : ''}
            </p>
            {isCaregiver && p.is_prn && resident.is_active && !p.is_expired && (
              <GivePrnAction prescription={p} residentName={resident.name} onGiven={load} />
            )}
            {isDoctor && editingRxId === p.id && (
              <EditPrescriptionForm
                prescription={p}
                onSaved={() => { setEditingRxId(null); load(); }}
                onCancel={() => setEditingRxId(null)}
              />
            )}
            {isDoctor && editingRxId !== p.id && (
              <div className="rx-actions">
                <button type="button" className="btn btn-outline btn-small" onClick={() => setEditingRxId(p.id)}>
                  {t('Edit')}
                </button>
                <StopPrescriptionButton prescription={p} onStopped={load} />
              </div>
            )}
          </div>
        ))}
        {isDoctor && resident.is_active && (
          <Link className="btn btn-primary btn-small" to={`/doctor/prescribe/${resident.id}`}
                style={{ display: 'inline-block', marginTop: '0.6rem', textDecoration: 'none' }}>+ Prescribe</Link>
        )}
        {isDoctor && pastPrescriptions.length > 0 && (
          <PastPrescriptions items={pastPrescriptions} residentActive={resident.is_active} onRenewed={load} />
        )}
      </div>

      <div className="card">
        <h3>{t('Daily vitals')}</h3>
        {(isDoctor || isCaregiver) && resident.is_active && (
          <AddVitalsForm residentId={resident.id} onAdded={load} />
        )}
        <VitalsChart vitals={vitals} />
        {vitals.length === 0 && <p className="muted">No vitals recorded yet.</p>}
        {vitals.map((v) => <VitalRow key={v.id} vital={v} />)}
      </div>

      <IncidentsCard
        resident={resident}
        incidents={incidents}
        canResolve={isDoctor || isManager}
        onChanged={load}
      />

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
      {showQrModal && (
        <ResidentQrModal resident={resident} onClose={() => setShowQrModal(false)} />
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

// Doctor only: edit an active prescription's quantity, instructions, end date, or times/max daily doses.
function EditPrescriptionForm({ prescription, onSaved, onCancel }) {
  const { t } = useLanguage();
  const toast = useToast();
  const [qty, setQty] = useState(prescription.quantity_per_dose ?? 1);
  const [instructions, setInstructions] = useState(prescription.instructions ?? '');
  const [holdRule, setHoldRule] = useState(prescription.hold_rule ?? '');
  const [isHighAlert, setIsHighAlert] = useState(Boolean(prescription.is_high_alert));
  const [preDoseVitalType, setPreDoseVitalType] = useState(prescription.pre_dose_vital_type || 'none');
  const [requiresWitness, setRequiresWitness] = useState(Boolean(prescription.requires_witness));
  const [endDate, setEndDate] = useState(prescription.end_date ?? '');
  const [times, setTimes] = useState(prescription.times?.length ? prescription.times : ['08:00']);
  const [maxDaily, setMaxDaily] = useState(prescription.max_daily_doses ?? 3);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (!prescription.is_prn) {
      if (times.some((tm) => !tm)) return setError('Please fill in every time, or remove empty ones');
      if (new Set(times).size !== times.length) return setError('The same time is listed twice');
    }
    setBusy(true);
    try {
      await api.patch(`/prescriptions/${prescription.id}`, {
        quantity_per_dose: Number(qty),
        instructions: instructions.trim() || null,
        hold_rule: holdRule.trim() || null,
        is_high_alert: isHighAlert,
        pre_dose_vital_type: preDoseVitalType,
        requires_witness: requiresWitness,
        end_date: endDate || null,
        ...(prescription.is_prn ? { max_daily_doses: Number(maxDaily) } : { times }),
      });
      toast('Prescription updated');
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <form className="form-card" onSubmit={submit}>
      <h4>{t('Edit prescription')}</h4>
      <div className="two-col">
        <div>
          <label htmlFor={`ep-qty-${prescription.id}`}>Units per dose</label>
          <input id={`ep-qty-${prescription.id}`} type="number" min={1} max={20} value={qty}
                 onChange={(e) => setQty(e.target.value)} required />
        </div>
        <div>
          <label htmlFor={`ep-end-${prescription.id}`}>End date (optional)</label>
          <input id={`ep-end-${prescription.id}`} type="date" min={prescription.start_date} value={endDate}
                 onChange={(e) => setEndDate(e.target.value)} />
        </div>
      </div>

      <label htmlFor={`ep-ins-${prescription.id}`}>Instructions</label>
      <input id={`ep-ins-${prescription.id}`} value={instructions} maxLength={255}
             onChange={(e) => setInstructions(e.target.value)} />

      <label htmlFor={`ep-hold-${prescription.id}`}>{t('Hold / safety rule (optional)')}</label>
      <input id={`ep-hold-${prescription.id}`} value={holdRule} maxLength={255}
             placeholder={t('e.g. Hold if systolic BP < 100')}
             onChange={(e) => setHoldRule(e.target.value)} />

      <div className="five-rights-step" style={{ marginTop: '0.6rem' }}>
        <label className="checkbox-label" style={{ margin: '0.2rem 0' }}>
          <input type="checkbox" checked={isHighAlert} onChange={(e) => setIsHighAlert(e.target.checked)} />
          <span>{t('High-alert medication (5-Rights check)')}</span>
        </label>
        <label className="checkbox-label" style={{ margin: '0.2rem 0 0.45rem' }}>
          <input type="checkbox" checked={requiresWitness} onChange={(e) => setRequiresWitness(e.target.checked)} />
          <span>{t('Require witness sign-off')}</span>
        </label>
        <label htmlFor={`ep-pv-${prescription.id}`} style={{ marginTop: '0.2rem' }}>{t('Pre-dose vital check')}</label>
        <select id={`ep-pv-${prescription.id}`} value={preDoseVitalType} onChange={(e) => setPreDoseVitalType(e.target.value)}>
          <option value="none">{t('None')}</option>
          <option value="bp">{t('Blood pressure (BP)')}</option>
          <option value="blood_sugar">{t('Blood sugar')}</option>
          <option value="pulse">{t('Pulse / heart rate')}</option>
          <option value="spo2">{t('Oxygen saturation (SpO₂)')}</option>
          <option value="temperature">{t('Temperature')}</option>
        </select>
      </div>

      {prescription.is_prn ? (
        <>
          <label htmlFor={`ep-max-${prescription.id}`}>Max doses per day</label>
          <input id={`ep-max-${prescription.id}`} type="number" min={1} max={12} value={maxDaily}
                 onChange={(e) => setMaxDaily(e.target.value)} required />
        </>
      ) : (
        <>
          <label>Times each day</label>
          {times.map((tm, i) => (
            <div key={i} className="time-row">
              <input type="time" value={tm} onChange={(e) => setTimes(times.map((x, idx) => (idx === i ? e.target.value : x)))} required />
              {times.length > 1 && (
                <button type="button" className="btn btn-ghost btn-small"
                        onClick={() => setTimes(times.filter((_, idx) => idx !== i))}>Remove</button>
              )}
            </div>
          ))}
          {times.length < 12 && (
            <button type="button" className="btn btn-outline btn-small" onClick={() => setTimes([...times, ''])}>+ Add time</button>
          )}
        </>
      )}

      {error && <div className="error-box" role="alert">{error}</div>}
      <div className="row-actions">
        <button className="btn btn-primary btn-small" type="submit" disabled={busy}>{busy ? 'Saving...' : 'Save changes'}</button>
        <button className="btn btn-ghost btn-small" type="button" onClick={onCancel} disabled={busy}>Cancel</button>
      </div>
    </form>
  );
}

// Doctor only: stopped/past prescriptions with quick Renew button.
function PastPrescriptions({ items, residentActive, onRenewed }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busyId, setBusyId] = useState(null);

  async function renew(p) {
    setBusyId(p.id);
    try {
      await api.post(`/prescriptions/${p.id}/renew`, {});
      toast(`Renewed ${p.medicine_name}`);
      onRenewed();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div style={{ marginTop: '0.9rem', borderTop: '1px solid var(--line)', paddingTop: '0.6rem' }}>
      <button type="button" className="btn btn-ghost btn-small" onClick={() => setOpen((v) => !v)}>
        {open ? 'Hide past prescriptions' : `Show past prescriptions (${items.length})`}
      </button>
      {open && items.map((p) => (
        <div key={p.id} className="rx" style={{ opacity: 0.85 }}>
          <div className="card-top">
            <strong>{medLabel(p)}</strong>
            <span className="tag tag-muted">Stopped</span>
          </div>
          <p className="muted small">
            {niceDate(p.start_date)} to {niceDate(p.end_date)}
            {p.is_prn ? ` · As needed (max ${p.max_daily_doses || '-'}/day)` : p.times?.length ? ` · ${p.times.join(', ')}` : ''}
          </p>
          {residentActive && (
            <button type="button" className="btn btn-outline btn-small" disabled={busyId === p.id} onClick={() => renew(p)}>
              {busyId === p.id ? 'Renewing...' : 'Renew'}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

function VitalRow({ vital }) {
  const highBp = vital.systolic_bp >= 140 || vital.diastolic_bp >= 90;
  const lowSpo2 = vital.spo2_pct !== null && vital.spo2_pct < 94;
  const fever = vital.temperature_c !== null && vital.temperature_c >= 38;
  const when = new Date(String(vital.recorded_at).replace(' ', 'T')).toLocaleString(undefined, {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  });
  return (
    <div className="report">
      <div className="card-top">
        <strong>{when}</strong>
        <span className="muted small">{vital.recorded_by_name}</span>
      </div>
      <div className="vitals-chips">
        {vital.systolic_bp !== null && (
          <span className={`tag ${highBp ? 'tag-bad' : ''}`}>BP {vital.systolic_bp}/{vital.diastolic_bp}</span>
        )}
        {vital.blood_sugar !== null && <span className="tag">Sugar {vital.blood_sugar} mg/dL</span>}
        {vital.temperature_c !== null && (
          <span className={`tag ${fever ? 'tag-warn' : ''}`}>Temp {vital.temperature_c}°C</span>
        )}
        {vital.pulse_bpm !== null && <span className="tag">Pulse {vital.pulse_bpm} bpm</span>}
        {vital.spo2_pct !== null && (
          <span className={`tag ${lowSpo2 ? 'tag-bad' : ''}`}>SpO₂ {vital.spo2_pct}%</span>
        )}
      </div>
      {vital.notes && <p className="muted small" style={{ marginTop: '0.25rem' }}>{vital.notes}</p>}
    </div>
  );
}

function AddVitalsForm({ residentId, onAdded }) {
  const { t } = useLanguage();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [sys, setSys] = useState('');
  const [dia, setDia] = useState('');
  const [sugar, setSugar] = useState('');
  const [temp, setTemp] = useState('');
  const [pulse, setPulse] = useState('');
  const [spo2, setSpo2] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api.post('/vitals', {
        resident_id: residentId,
        systolic_bp: sys === '' ? null : Number(sys),
        diastolic_bp: dia === '' ? null : Number(dia),
        blood_sugar: sugar === '' ? null : Number(sugar),
        temperature_c: temp === '' ? null : Number(temp),
        pulse_bpm: pulse === '' ? null : Number(pulse),
        spo2_pct: spo2 === '' ? null : Number(spo2),
        notes: notes.trim() || null,
      });
      toast('Vitals recorded');
      setSys(''); setDia(''); setSugar(''); setTemp(''); setPulse(''); setSpo2(''); setNotes('');
      setOpen(false);
      onAdded();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button type="button" className="btn btn-primary btn-small" style={{ margin: '0.4rem 0' }} onClick={() => setOpen(true)}>
        + {t('Record vitals')}
      </button>
    );
  }

  return (
    <form className="form-card" onSubmit={submit}>
      <div className="two-col">
        <div>
          <label htmlFor="v-sys">Systolic BP</label>
          <input id="v-sys" type="number" min={50} max={260} placeholder="120" value={sys} onChange={(e) => setSys(e.target.value)} />
        </div>
        <div>
          <label htmlFor="v-dia">Diastolic BP</label>
          <input id="v-dia" type="number" min={30} max={160} placeholder="80" value={dia} onChange={(e) => setDia(e.target.value)} />
        </div>
      </div>
      <div className="two-col">
        <div>
          <label htmlFor="v-sugar">Blood sugar (mg/dL)</label>
          <input id="v-sugar" type="number" min={20} max={800} placeholder="110" value={sugar} onChange={(e) => setSugar(e.target.value)} />
        </div>
        <div>
          <label htmlFor="v-temp">Temp (°C)</label>
          <input id="v-temp" type="number" step="0.1" min={30} max={45} placeholder="36.7" value={temp} onChange={(e) => setTemp(e.target.value)} />
        </div>
      </div>
      <div className="two-col">
        <div>
          <label htmlFor="v-pulse">Pulse (bpm)</label>
          <input id="v-pulse" type="number" min={25} max={240} placeholder="72" value={pulse} onChange={(e) => setPulse(e.target.value)} />
        </div>
        <div>
          <label htmlFor="v-spo2">SpO₂ (%)</label>
          <input id="v-spo2" type="number" min={50} max={100} placeholder="98" value={spo2} onChange={(e) => setSpo2(e.target.value)} />
        </div>
      </div>
      <label htmlFor="v-notes">Notes (optional)</label>
      <input id="v-notes" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
      {error && <div className="error-box" role="alert">{error}</div>}
      <div className="row-actions">
        <button className="btn btn-primary btn-small" type="submit" disabled={busy}>{busy ? 'Saving...' : 'Save vitals'}</button>
        <button className="btn btn-ghost btn-small" type="button" onClick={() => setOpen(false)} disabled={busy}>Cancel</button>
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

function IncidentsCard({ resident, incidents, canResolve, onChanged }) {
  const { t } = useLanguage();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [type, setType] = useState('symptom');
  const [severity, setSeverity] = useState('medium');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [actionTaken, setActionTaken] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post('/incidents', {
        resident_id: resident.id,
        incident_type: type,
        severity,
        title: title.trim(),
        description: description.trim(),
        action_taken: actionTaken.trim() || null,
      });
      toast(t('Incident logged'));
      setTitle(''); setDescription(''); setActionTaken('');
      setOpen(false);
      onChanged();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function resolveIncident(id) {
    try {
      await api.patch(`/incidents/${id}`, { status: 'resolved' });
      toast(t('Incident marked resolved'));
      onChanged();
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  }

  return (
    <div className="card">
      <div className="card-top">
        <h3 style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
          <ShieldAlert size={18} aria-hidden="true" /> {t('Clinical incidents & falls')}
        </h3>
        {resident.is_active && !open && (
          <button type="button" className="btn btn-primary btn-small" onClick={() => setOpen(true)}>
            + {t('Log incident')}
          </button>
        )}
      </div>

      {open && (
        <form className="form-card" onSubmit={submit}>
          <div className="two-col">
            <div>
              <label htmlFor="inc-type">{t('Type')}</label>
              <select id="inc-type" value={type} onChange={(e) => setType(e.target.value)}>
                {Object.entries(INCIDENT_TYPE_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>{t(lbl)}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="inc-sev">{t('Severity')}</label>
              <select id="inc-sev" value={severity} onChange={(e) => setSeverity(e.target.value)}>
                <option value="low">{t('Low')}</option>
                <option value="medium">{t('Medium')}</option>
                <option value="high">{t('High')}</option>
              </select>
            </div>
          </div>
          <label htmlFor="inc-title">{t('Summary')}</label>
          <input id="inc-title" maxLength={150} value={title} onChange={(e) => setTitle(e.target.value)}
                 placeholder={t('e.g. Slip near bathroom, no visible injury')} required />
          <label htmlFor="inc-desc">{t('Details')}</label>
          <textarea id="inc-desc" rows={2} maxLength={3000} value={description} onChange={(e) => setDescription(e.target.value)} required />
          <label htmlFor="inc-act">{t('Immediate action taken')} ({t('Optional')})</label>
          <input id="inc-act" maxLength={500} value={actionTaken} onChange={(e) => setActionTaken(e.target.value)} />
          <div className="row-actions">
            <button type="submit" className="btn btn-primary btn-small" disabled={busy}>{busy ? t('Saving…') : t('Save incident')}</button>
            <button type="button" className="btn btn-ghost btn-small" onClick={() => setOpen(false)} disabled={busy}>{t('Cancel')}</button>
          </div>
        </form>
      )}

      {incidents.length === 0 ? (
        <p className="muted">{t('No incidents recorded.')}</p>
      ) : (
        incidents.map((inc) => (
          <div key={inc.id} className="report">
            <div className="card-top">
              <div>
                <strong>{inc.title}</strong>
                <span className="tag" style={{ marginLeft: '0.4rem' }}>{t(INCIDENT_TYPE_LABELS[inc.incident_type] || inc.incident_type)}</span>
                <span className={`tag ${inc.severity === 'high' ? 'tag-bad' : inc.severity === 'medium' ? 'tag-warn' : ''}`} style={{ marginLeft: '0.3rem', textTransform: 'capitalize' }}>
                  {inc.severity}
                </span>
              </div>
              <span className={`tag ${inc.status === 'resolved' ? 'tag-good' : 'tag-warn'}`}>
                {inc.status === 'resolved' ? t('Resolved') : t('Open')}
              </span>
            </div>
            <p className="muted small" style={{ margin: '0.2rem 0' }}>
              {String(inc.occurred_at).slice(0, 16)} · {inc.reported_by_name}
            </p>
            <p style={{ margin: '0.25rem 0' }}>{inc.description}</p>
            {inc.action_taken && <p className="muted small"><strong>{t('Action')}:</strong> {inc.action_taken}</p>}
            {canResolve && inc.status === 'open' && (
              <button type="button" className="btn btn-outline btn-small" style={{ marginTop: '0.35rem' }} onClick={() => resolveIncident(inc.id)}>
                {t('Mark resolved')}
              </button>
            )}
          </div>
        ))
      )}
    </div>
  );
}

function FamilyAccessCard({ resident, onChanged }) {
  const { t } = useLanguage();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [digest, setDigest] = useState(null);

  const portalUrl = resident.family_token
    ? `${window.location.origin}/family/${resident.family_token}`
    : null;

  async function enablePortal() {
    setBusy(true);
    try {
      await api.post(`/family/residents/${resident.id}/token`);
      toast(t('Family portal link generated'));
      onChanged();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function revokePortal() {
    if (!window.confirm(t('Revoke the current family link? Existing links will stop working immediately.'))) return;
    setBusy(true);
    try {
      await api.delete(`/family/residents/${resident.id}/token`);
      toast(t('Family portal link revoked'));
      setDigest(null);
      onChanged();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function copyLink() {
    if (!portalUrl) return;
    try {
      await navigator.clipboard.writeText(portalUrl);
      toast(t('Family portal link copied'));
    } catch {
      toast(portalUrl);
    }
  }

  async function loadDigest() {
    setBusy(true);
    try {
      const res = await api.get(`/family/residents/${resident.id}/digest`);
      setDigest(res.data);
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card">
      <div className="card-top">
        <h3 style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
          <Share2 size={18} aria-hidden="true" /> {t('Family portal & digest')}
        </h3>
        <span className={`tag ${portalUrl ? 'tag-good' : 'tag-muted'}`}>
          {portalUrl ? t('Enabled') : t('Off')}
        </span>
      </div>
      <p className="muted small">
        {t('Share a read-only care update link with the emergency contact (adherence, vitals, and doctor summaries; no internal staff notes).')}
      </p>

      {!portalUrl ? (
        <div className="row-actions">
          <button type="button" className="btn btn-primary btn-small" disabled={busy} onClick={enablePortal}>
            {t('Generate family link')}
          </button>
        </div>
      ) : (
        <>
          <div className="whatsapp-editor" style={{ marginTop: '0.5rem' }}>
            <div className="small" style={{ wordBreak: 'break-all', fontWeight: 600 }}>
              <Link to={`/family/${resident.family_token}`} target="_blank" rel="noreferrer">{portalUrl}</Link>
            </div>
          </div>
          <div className="row-actions" style={{ flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-outline btn-small" onClick={copyLink}>{t('Copy link')}</button>
            <button type="button" className="btn btn-outline btn-small" disabled={busy} onClick={loadDigest}>{t('Weekly digest')}</button>
            <button type="button" className="btn btn-danger btn-small" disabled={busy} onClick={revokePortal}>{t('Revoke')}</button>
          </div>
          {digest && (
            <div className="form-card" style={{ marginTop: '0.6rem' }}>
              <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', fontSize: '0.85rem', margin: 0 }}>{digest.message}</pre>
              <div className="row-actions">
                {digest.wa_url && (
                  <a className="btn btn-primary btn-small" href={digest.wa_url} target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}>
                    {t('Open in WhatsApp')}
                  </a>
                )}
                <button type="button" className="btn btn-ghost btn-small" onClick={() => setDigest(null)}>{t('Close')}</button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
