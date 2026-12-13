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
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState('');
  const [isPrn, setIsPrn] = useState(false);
  const [maxDailyDoses, setMaxDailyDoses] = useState(3);
  const [times, setTimes] = useState(['08:00']);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    Promise.all([api.get(`/residents/${residentId}`), api.get('/medicines')])
      .then(([r, m]) => { setResident(r.data); setMedicines(m.data); })
      .catch((err) => setLoadError(errorMessage(err)));
  }, [residentId]);

  const medicine = medicines.find((m) => String(m.id) === medicineId);
  const matches = allergyMatches(resident?.allergies, medicine?.name);
  const alreadyOn = resident?.prescriptions.find((p) => String(p.medicine_id) === medicineId);
  const isExpired = Boolean(medicine?.expiry_date && medicine.expiry_date < today);

  const setTimeAt = (i, value) => setTimes(times.map((t, idx) => (idx === i ? value : t)));

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!isPrn && times.some((t) => !t)) return setError('Please fill in every time, or remove the empty one');
    if (!isPrn && new Set(times).size !== times.length) return setError('The same time is listed twice');
    if (matches.length > 0 && !window.confirm(`Possible allergy conflict (${matches.join(', ')}) for ${resident.name}. Prescribe anyway?`)) {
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
        is_prn: isPrn,
        ...(isPrn ? { max_daily_doses: Number(maxDailyDoses) } : { times }),
        start_date: startDate,
        end_date: endDate || null,
      });
      toast(`Prescription saved for ${resident.name}`);
      navigate(`/doctor/residents/${residentId}`);
    } catch (err) {
      setError(errorMessage(err)); // e.g. DUPLICATE_PRESCRIPTION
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

        {matches.length > 0 && (
          <div className="allergy-box" role="alert">
            Possible allergy match ({matches.join(', ')}). Please check before prescribing.
          </div>
        )}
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
            <label>Times each day</label>
            <div className="presets">
              {PRESETS.map((p) => (
                <button key={p.label} type="button" className="chip" onClick={() => setTimes(p.times)}>{p.label}</button>
              ))}
            </div>
            {times.map((t, i) => (
              <div key={i} className="time-row">
                <input type="time" value={t} onChange={(e) => setTimeAt(i, e.target.value)} aria-label={`Time ${i + 1}`} required />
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
