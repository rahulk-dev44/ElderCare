import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api, { errorMessage } from '../../api';
import { useLanguage } from '../../language';
import Avatar from '../../components/Avatar';
import Loading from '../../components/Loading';
import { useToast } from '../../components/Toast';
import { allergyMatches } from '../../utils';
import '../people.css';
import '../medicine.css';

const PRESETS = [
  { label: 'Once a day', times: ['08:00'] },
  { label: 'Twice a day', times: ['08:00', '20:00'] },
  { label: 'Three times a day', times: ['08:00', '14:00', '20:00'] },
];

const HOLD_PRESETS = [
  'Hold if systolic BP < 100',
  'Hold if blood sugar < 70 mg/dL',
  'Hold if pulse < 55 bpm',
];

const WEEKDAYS = [
  { idx: 0, label: 'Sun' },
  { idx: 1, label: 'Mon' },
  { idx: 2, label: 'Tue' },
  { idx: 3, label: 'Wed' },
  { idx: 4, label: 'Thu' },
  { idx: 5, label: 'Fri' },
  { idx: 6, label: 'Sat' },
];

// Step 2: the prescription form for one resident (doctor only).
export default function Prescribe() {
  const { t } = useLanguage();
  const { residentId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const today = new Date().toLocaleDateString('en-CA');

  const [resident, setResident] = useState(null);
  const [medicines, setMedicines] = useState([]);
  const [loadError, setLoadError] = useState('');

  const [medicineId, setMedicineId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [instructions, setInstructions] = useState('');
  const [holdRule, setHoldRule] = useState('');
  const [isHighAlert, setIsHighAlert] = useState(false);
  const [preDoseVitalType, setPreDoseVitalType] = useState('none');
  const [requiresWitness, setRequiresWitness] = useState(false);
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState('');
  const [isPrn, setIsPrn] = useState(false);
  const [maxDailyDoses, setMaxDailyDoses] = useState(3);
  const [frequencyType, setFrequencyType] = useState('daily');
  const [daysOfWeek, setDaysOfWeek] = useState([1, 3, 5]);
  const [intervalDays, setIntervalDays] = useState(2);
  const [times, setTimes] = useState(['08:00']);
  const [safety, setSafety] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    Promise.all([api.get(`/residents/${residentId}`), api.get('/medicines')])
      .then(([r, m]) => { setResident(r.data); setMedicines(m.data); })
      .catch((err) => setLoadError(errorMessage(err)));
  }, [residentId]);

  useEffect(() => {
    if (!medicineId) { setSafety(null); return; }
    let cancelled = false;
    api.get('/prescriptions/safety-check', { params: { resident_id: residentId, medicine_id: medicineId } })
      .then((res) => {
        if (cancelled) return;
        setSafety(res.data);
        setIsHighAlert(Boolean(res.data.suggested_high_alert));
        setPreDoseVitalType(res.data.suggested_pre_dose_vital || 'none');
        setRequiresWitness(Boolean(res.data.suggested_requires_witness));
      })
      .catch(() => { if (!cancelled) setSafety(null); });
    return () => { cancelled = true; };
  }, [residentId, medicineId]);

  const medicine = medicines.find((m) => String(m.id) === medicineId);
  const localMatches = allergyMatches(resident?.allergies, medicine?.name);
  const allergyList = safety?.allergy_conflicts?.length ? safety.allergy_conflicts : localMatches;
  const interactions = safety?.drug_interactions || [];
  const alreadyOn = resident?.prescriptions.find((p) => String(p.medicine_id) === medicineId);
  const isExpired = Boolean(medicine?.expiry_date && medicine.expiry_date < today);

  const setTimeAt = (i, value) => setTimes(times.map((tm, idx) => (idx === i ? value : tm)));
  const toggleDay = (dayIdx) => {
    setDaysOfWeek((prev) =>
      prev.includes(dayIdx) ? prev.filter((d) => d !== dayIdx) : [...prev, dayIdx].sort((a, b) => a - b));
  };

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!isPrn && times.some((tm) => !tm)) return setError('Please fill in every time, or remove the empty one');
    if (!isPrn && new Set(times).size !== times.length) return setError('The same time is listed twice');
    if (!isPrn && frequencyType === 'days_of_week' && daysOfWeek.length === 0) {
      return setError('Select at least one day of the week');
    }

    const hasSafetyWarnings = allergyList.length > 0 || interactions.length > 0;
    if (allergyList.length > 0 && !window.confirm(`Possible allergy conflict (${allergyList.join(', ')}) for ${resident.name}. Prescribe anyway?`)) {
      return;
    }
    if (interactions.length > 0 && !window.confirm(
      `Drug interaction warning with ${interactions.map((i) => i.other_medicine).join(', ')}. Prescribe anyway?`
    )) {
      return;
    }
    if (isExpired && !window.confirm(`${medicine.name} expired on ${medicine.expiry_date}. Prescribe anyway?`)) {
      return;
    }

    setBusy(true);
    try {
      await api.post('/prescriptions', {
        resident_id: Number(residentId),
        medicine_id: Number(medicineId),
        quantity_per_dose: Number(quantity),
        instructions: instructions.trim() || null,
        hold_rule: holdRule.trim() || null,
        is_high_alert: isHighAlert,
        pre_dose_vital_type: preDoseVitalType,
        requires_witness: requiresWitness,
        is_prn: isPrn,
        override_warnings: hasSafetyWarnings,
        ...(isPrn
          ? { max_daily_doses: Number(maxDailyDoses) }
          : {
              times,
              frequency_type: frequencyType,
              ...(frequencyType === 'days_of_week' ? { days_of_week: daysOfWeek } : {}),
              ...(frequencyType === 'interval' ? { interval_days: Number(intervalDays) } : {}),
            }),
        start_date: startDate,
        end_date: endDate || null,
      });
      toast(`Prescription saved for ${resident.name}`);
      navigate(`/doctor/residents/${residentId}`);
    } catch (err) {
      setError(errorMessage(err)); // e.g. DUPLICATE_PRESCRIPTION or SAFETY_WARNING
      setBusy(false);
    }
  }

  if (loadError) {
    return (
      <section>
        <Link className="back" to="/doctor/prescribe">&larr; Choose resident</Link>
        <div className="error-box" role="alert">{loadError}</div>
      </section>
    );
  }
  if (!resident) return <Loading />;

  return (
    <section>
      <Link className="back" to="/doctor/prescribe">&larr; Choose resident</Link>
      <div className="resident-id-row" style={{ marginBottom: '0.4rem' }}>
        <Avatar user={resident} size={46} />
        <div>
          <h2>{t('Prescribe for {name}', { name: resident.name })}</h2>
          <p className="muted small" style={{ margin: 0 }}>
            Age {resident.age} &middot; Caregiver: {resident.caregiver_name || 'Not assigned'}
          </p>
        </div>
      </div>
      {resident.allergies && <div className="allergy-box">Allergy: {resident.allergies}</div>}

      {resident.prescriptions.length > 0 && (
        <p className="muted small" style={{ marginTop: '0.6rem' }}>
          Already taking: {resident.prescriptions.map((p) => p.medicine_name).join(', ')}
        </p>
      )}

      <form className="form-card" onSubmit={handleSubmit}>
        <label htmlFor="pf-med">Medicine</label>
        <select id="pf-med" value={medicineId} onChange={(e) => setMedicineId(e.target.value)} required>
          <option value="" disabled>Choose a medicine</option>
          {medicines.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name} ({m.stock} in stock{m.stock === 0 ? ', out of stock' : m.is_low_stock ? ', low' : ''})
            </option>
          ))}
        </select>

        {allergyList.length > 0 && (
          <div className="allergy-box" role="alert">
            Possible allergy match ({allergyList.join(', ')}). Please check before prescribing.
          </div>
        )}
        {interactions.map((inter, idx) => (
          <div key={idx} className={inter.severity === 'high' ? 'allergy-box' : 'warn-box'} role="alert">
            <strong>Interaction ({inter.severity.toUpperCase()}) with {inter.other_medicine}:</strong> {inter.reason}
          </div>
        ))}
        {alreadyOn && <div className="warn-box">{resident.name} already has an active prescription for this medicine.</div>}
        {isExpired && <div className="allergy-box" role="alert">This medicine expired on {medicine.expiry_date}. Doses cannot be given until replaced.</div>}
        {medicine && medicine.stock === 0 && <div className="warn-box">This medicine is out of stock. Doses cannot be given until it is restocked.</div>}
        {medicine && medicine.stock > 0 && medicine.is_low_stock && <div className="warn-box">Low stock: only {medicine.stock} {medicine.unit}(s) left.</div>}

        <label htmlFor="pf-qty">Units per dose</label>
        <input id="pf-qty" type="number" inputMode="numeric" min={1} max={20} value={quantity}
               onChange={(e) => setQuantity(e.target.value)} required />
        <p className="hint">"Units per dose" is how many {medicine?.unit || 'tablet'}s are taken each time. Stock goes down by this amount.</p>

        <label htmlFor="pf-ins">Instructions (optional)</label>
        <input id="pf-ins" value={instructions} maxLength={255} placeholder="e.g. After food"
               onChange={(e) => setInstructions(e.target.value)} />

        <label htmlFor="pf-hold">{t('Hold / safety rule (optional)')}</label>
        <input id="pf-hold" value={holdRule} maxLength={255}
               placeholder={t('e.g. Hold if systolic BP < 100 or pulse < 55')}
               onChange={(e) => setHoldRule(e.target.value)} />
        <div className="presets">
          {HOLD_PRESETS.map((rule) => (
            <button key={rule} type="button" className="chip" onClick={() => setHoldRule(rule)}>{rule}</button>
          ))}
        </div>

        <div className="five-rights-step" style={{ marginTop: '0.75rem' }}>
          <strong style={{ fontSize: '0.92rem', display: 'block', marginBottom: '0.35rem' }}>
            {t('5-Rights & High-Alert Safeguards')}
          </strong>
          {safety?.suggested_high_alert && (
            <p className="muted small" style={{ marginBottom: '0.4rem', color: 'var(--warn)', fontWeight: 600 }}>
              {t('Auto-suggested for high-alert geriatric medication')}
            </p>
          )}
          <label className="checkbox-label" style={{ margin: '0.25rem 0' }}>
            <input type="checkbox" checked={isHighAlert} onChange={(e) => setIsHighAlert(e.target.checked)} />
            <span>{t('High-alert medication (require 5-Rights safety checklist)')}</span>
          </label>
          <label className="checkbox-label" style={{ margin: '0.25rem 0 0.5rem' }}>
            <input type="checkbox" checked={requiresWitness} onChange={(e) => setRequiresWitness(e.target.checked)} />
            <span>{t('Require second-person witness sign-off')}</span>
          </label>
          <label htmlFor="pf-prevital" style={{ marginTop: '0.3rem' }}>{t('Required pre-dose vital check')}</label>
          <select id="pf-prevital" value={preDoseVitalType} onChange={(e) => setPreDoseVitalType(e.target.value)}>
            <option value="none">{t('None')}</option>
            <option value="bp">{t('Blood pressure (BP)')}</option>
            <option value="blood_sugar">{t('Blood sugar')}</option>
            <option value="pulse">{t('Pulse / heart rate')}</option>
            <option value="spo2">{t('Oxygen saturation (SpO₂)')}</option>
            <option value="temperature">{t('Temperature')}</option>
          </select>
        </div>

        <div className="two-col">
          <div>
            <label htmlFor="pf-start">Start date</label>
            <input id="pf-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
          </div>
          <div>
            <label htmlFor="pf-end">End date (optional)</label>
            <input id="pf-end" type="date" value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} />
          </div>
        </div>
        <p className="hint">Leave the end date empty if the medicine is ongoing.</p>

        <label>{t('Schedule type')}</label>
        <div className="filters">
          <button type="button" className={`chip ${!isPrn ? 'chip-on' : ''}`} onClick={() => setIsPrn(false)}>
            {t('Scheduled times')}
          </button>
          <button type="button" className={`chip ${isPrn ? 'chip-on' : ''}`} onClick={() => setIsPrn(true)}>
            {t('As needed (PRN)')}
          </button>
        </div>

        {isPrn ? (
          <>
            <label htmlFor="pf-max">{t('Max doses per day')}</label>
            <input id="pf-max" type="number" inputMode="numeric" min={1} max={12} value={maxDailyDoses}
                   onChange={(e) => setMaxDailyDoses(e.target.value)} required />
            <p className="hint">{t('Caregivers can give this medicine when needed, up to this daily limit.')}</p>
          </>
        ) : (
          <>
            <label>{t('Frequency')}</label>
            <div className="filters">
              {[
                ['daily', 'Every day'],
                ['days_of_week', 'Specific days'],
                ['interval', 'Every N days'],
              ].map(([val, lbl]) => (
                <button key={val} type="button"
                        className={`chip ${frequencyType === val ? 'chip-on' : ''}`}
                        onClick={() => setFrequencyType(val)}>
                  {t(lbl)}
                </button>
              ))}
            </div>

            {frequencyType === 'days_of_week' && (
              <div className="filters" aria-label="Days of week">
                {WEEKDAYS.map((d) => (
                  <button key={d.idx} type="button"
                          className={`chip ${daysOfWeek.includes(d.idx) ? 'chip-on' : ''}`}
                          onClick={() => toggleDay(d.idx)}>
                    {d.label}
                  </button>
                ))}
              </div>
            )}

            {frequencyType === 'interval' && (
              <div style={{ marginBottom: '0.5rem' }}>
                <label htmlFor="pf-iv">{t('Repeat every (days)')}</label>
                <input id="pf-iv" type="number" min={2} max={30} value={intervalDays}
                       onChange={(e) => setIntervalDays(e.target.value)} required />
              </div>
            )}

            <label>Times each day</label>
            <div className="presets">
              {PRESETS.map((p) => (
                <button key={p.label} type="button" className="chip" onClick={() => setTimes(p.times)}>{p.label}</button>
              ))}
            </div>
            {times.map((tm, i) => (
              <div key={i} className="time-row">
                <input type="time" value={tm} onChange={(e) => setTimeAt(i, e.target.value)} aria-label={`Time ${i + 1}`} required />
                {times.length > 1 && (
                  <button type="button" className="btn btn-ghost btn-small" onClick={() => setTimes(times.filter((_, idx) => idx !== i))}>Remove</button>
                )}
              </div>
            ))}
            {times.length < 12 && (
              <button type="button" className="btn btn-outline btn-small" onClick={() => setTimes([...times, ''])}>+ Add another time</button>
            )}
          </>
        )}

        {error && <div className="error-box" role="alert">{error}</div>}

        <div className="row-actions">
          <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Saving...' : 'Save prescription'}</button>
          <Link className="btn btn-ghost" to={`/doctor/residents/${residentId}`} style={{ textAlign: 'center', textDecoration: 'none', lineHeight: '1.6' }}>Cancel</Link>
        </div>
      </form>
    </section>
  );
}
