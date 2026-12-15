import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, QrCode, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import api, { errorMessage } from '../api';
import Avatar from './Avatar';
import { useToast } from './Toast';
import { useLanguage } from '../language';
import { formatTime, medLabel } from '../utils';

const VITAL_LABELS = {
  bp: 'Blood pressure (BP)',
  blood_sugar: 'Blood sugar (mg/dL)',
  pulse: 'Pulse (bpm)',
  spo2: 'Oxygen saturation (SpO₂ %)',
  temperature: 'Temperature (°C)',
};

function evaluateClientHoldRule(holdRule, vital) {
  if (!holdRule || !vital) return null;
  const rule = String(holdRule).trim();
  const checks = [
    { label: 'Systolic BP', val: vital.systolic_bp, unit: 'mmHg', re: /(?:systolic\s*bp|sbp|\bbp)\s*(<=|>=|<|>|below|under|above|over)\s*(\d+(?:\.\d+)?)/i },
    { label: 'Diastolic BP', val: vital.diastolic_bp, unit: 'mmHg', re: /(?:diastolic\s*bp|dbp)\s*(<=|>=|<|>|below|under|above|over)\s*(\d+(?:\.\d+)?)/i },
    { label: 'Blood sugar', val: vital.blood_sugar, unit: 'mg/dL', re: /(?:blood\s*sugar|sugar|glucose)\s*(<=|>=|<|>|below|under|above|over)\s*(\d+(?:\.\d+)?)/i },
    { label: 'Pulse', val: vital.pulse_bpm, unit: 'bpm', re: /(?:pulse|heart\s*rate|\bhr\b)\s*(<=|>=|<|>|below|under|above|over)\s*(\d+(?:\.\d+)?)/i },
    { label: 'SpO₂', val: vital.spo2_pct, unit: '%', re: /(?:spo2|o2\s*sat|oxygen)\s*(<=|>=|<|>|below|under|above|over)\s*(\d+(?:\.\d+)?)/i },
    { label: 'Temperature', val: vital.temperature_c, unit: '°C', re: /(?:temp(?:erature)?)\s*(<=|>=|<|>|below|under|above|over)\s*(\d+(?:\.\d+)?)/i },
  ];
  for (const c of checks) {
    if (c.val === null || c.val === undefined || c.val === '') continue;
    const m = rule.match(c.re);
    if (!m) continue;
    const op = m[1].toLowerCase();
    const num = Number(c.val);
    const threshold = Number(m[2]);
    const hit = (op === '<' || op === 'below' || op === 'under') ? num < threshold
      : op === '<=' ? num <= threshold
      : (op === '>' || op === 'above' || op === 'over') ? num > threshold
      : op === '>=' ? num >= threshold
      : false;
    if (hit) return `${c.label} is ${num} ${c.unit} (${rule})`;
  }
  return null;
}

// Guided "5 Rights" verification modal for high-alert meds, pre-dose vitals, witness sign-off, or hold rules.
export default function FiveRightsModal({
  dose,
  isPrn = false,
  verifiedInfo = null,
  onVerifiedResident,
  onCompleted,
  onClose,
}) {
  const { t } = useLanguage();
  const toast = useToast();

  const reqVital = dose.pre_dose_vital_type || 'none';
  const [wristbandInput, setWristbandInput] = useState(verifiedInfo?.code || '');
  const [localVerified, setLocalVerified] = useState(verifiedInfo);
  const [witnesses, setWitnesses] = useState([]);
  const [witnessName, setWitnessName] = useState('');
  const [prnNote, setPrnNote] = useState('');
  const [overrideHold, setOverrideHold] = useState(false);

  // Pre-dose vital inputs
  const [systolic, setSystolic] = useState('');
  const [diastolic, setDiastolic] = useState('');
  const [sugar, setSugar] = useState('');
  const [pulse, setPulse] = useState('');
  const [spo2, setSpo2] = useState('');
  const [temp, setTemp] = useState('');

  const [rightResidentOk, setRightResidentOk] = useState(Boolean(verifiedInfo));
  const [rightDrugDoseOk, setRightDrugDoseOk] = useState(false);
  const [rightTimeOk, setRightTimeOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!dose.requires_witness) return;
    api.get('/doses/witnesses').then((res) => setWitnesses(res.data)).catch(() => {});
  }, [dose.requires_witness]);

  const inlineVital = useMemo(() => {
    const v = {};
    if (systolic !== '' && diastolic !== '') {
      v.systolic_bp = Number(systolic);
      v.diastolic_bp = Number(diastolic);
    }
    if (sugar !== '') v.blood_sugar = Number(sugar);
    if (pulse !== '') v.pulse_bpm = Number(pulse);
    if (spo2 !== '') v.spo2_pct = Number(spo2);
    if (temp !== '') v.temperature_c = Number(temp);
    return Object.keys(v).length ? v : null;
  }, [systolic, diastolic, sugar, pulse, spo2, temp]);

  const liveHoldTrigger = useMemo(() => {
    if (inlineVital) return evaluateClientHoldRule(dose.hold_rule, inlineVital);
    if (dose.hold_evaluation?.triggered) return dose.hold_evaluation.reason;
    return null;
  }, [dose.hold_evaluation, dose.hold_rule, inlineVital]);

  async function verifyWristband() {
    setError('');
    try {
      const res = await api.get('/residents/verify-code', { params: { code: wristbandInput.trim() } });
      if (res.data.resident.id !== dose.resident_id) {
        setError(t('Wrong resident! Scanned {scanned}, expected {expected}.', {
          scanned: res.data.resident.name,
          expected: dose.resident_name,
        }));
        return;
      }
      const info = { resident: res.data.resident, code: res.data.resident.wristband_code, method: 'manual_code' };
      setLocalVerified(info);
      setRightResidentOk(true);
      onVerifiedResident?.(info);
      toast(t('Right Resident verified'));
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  function hasRequiredVitalInput() {
    if (reqVital === 'none') return true;
    if (reqVital === 'bp') return systolic !== '' && diastolic !== '';
    if (reqVital === 'blood_sugar') return sugar !== '';
    if (reqVital === 'pulse') return pulse !== '';
    if (reqVital === 'spo2') return spo2 !== '';
    if (reqVital === 'temperature') return temp !== '';
    return true;
  }

  async function submitGive(e) {
    e.preventDefault();
    setError('');
    if (!rightResidentOk || !rightDrugDoseOk || !rightTimeOk) {
      return setError(t('Please confirm all 5 Rights checkboxes before administering.'));
    }
    if (!hasRequiredVitalInput()) {
      return setError(t('Please record the required pre-dose vital reading first.'));
    }
    if (dose.requires_witness && !witnessName.trim()) {
      return setError(t('Please select or enter a witness staff name.'));
    }
    if (liveHoldTrigger && !overrideHold) {
      return setError(t('Hold rule is triggered. Hold the dose or check clinical override to proceed.'));
    }

    setBusy(true);
    try {
      const payload = {
        verified_method: localVerified?.method || 'five_rights',
        ...(localVerified?.code ? { wristband_code: localVerified.code } : {}),
        ...(witnessName.trim() ? { witness_name: witnessName.trim() } : {}),
        ...(inlineVital ? { vital: inlineVital } : {}),
        ...(overrideHold ? { override_hold_rule: true } : {}),
        ...(isPrn && prnNote.trim() ? { note: prnNote.trim() } : {}),
      };
      const url = isPrn
        ? `/doses/prn/${dose.prescription_id}/give`
        : `/doses/${dose.id}/give`;
      const method = isPrn ? 'post' : 'put';
      const res = await api[method](url, payload);
      toast(t('Given (5 Rights verified): {medicine} to {resident}', {
        medicine: dose.medicine_name,
        resident: dose.resident_name,
      }));
      const med = res.data?.medicine;
      if (med?.is_low_stock) {
        toast(t('Low stock: only {stock} of {name} left', { stock: med.stock, name: med.name }), 'warn');
      }
      onCompleted();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  async function submitHold() {
    if (isPrn) return onClose();
    setError('');
    setBusy(true);
    try {
      const reason = liveHoldTrigger || dose.hold_rule || t('Held after clinical safety check');
      await api.put(`/doses/${dose.id}/hold`, {
        note: String(reason).slice(0, 255),
        verified_method: localVerified?.method || 'five_rights',
        ...(localVerified?.code ? { wristband_code: localVerified.code } : {}),
        ...(inlineVital ? { vital: inlineVital } : {}),
      });
      toast(t('Dose held safely: {medicine} for {resident}', {
        medicine: dose.medicine_name,
        resident: dose.resident_name,
      }), 'warn');
      onCompleted();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="fr-title">
      <div className="modal-card">
        <div className="modal-head">
          <ShieldAlert size={20} color="var(--bad)" aria-hidden="true" />
          <h3 id="fr-title">{t('5 Rights Clinical Safety Check')}</h3>
          <button type="button" className="icon-btn profile-close" onClick={onClose} aria-label={t('Close')}>
            <X size={18} />
          </button>
        </div>

        <div className="five-rights-summary">
          <div className="resident-id-row">
            <Avatar user={{ name: dose.resident_name, avatar_url: dose.resident_avatar_url }} size={42} />
            <div>
              <strong>{dose.resident_name}</strong>
              <p className="muted small" style={{ margin: 0 }}>
                {medLabel(dose)} {dose.quantity_per_dose > 1 ? `(${dose.quantity_per_dose} units)` : ''}
                {!isPrn && dose.scheduled_at ? ` · ${formatTime(dose.scheduled_at)}` : ` · ${t('PRN')}`}
              </p>
            </div>
          </div>
          {dose.is_high_alert && (
            <span className="tag tag-bad" style={{ marginTop: '0.45rem' }}>{t('HIGH ALERT MEDICATION')}</span>
          )}
          {dose.allergies && (
            <div className="allergy-box" style={{ marginTop: '0.45rem', fontSize: '0.88rem' }}>
              {t('Allergy')}: {dose.allergies}
            </div>
          )}
          {dose.hold_rule && (
            <div className="warn-box" style={{ marginTop: '0.45rem', padding: '0.45rem 0.65rem', fontSize: '0.88rem' }}>
              <strong>{t('Hold rule')}:</strong> {dose.hold_rule}
            </div>
          )}
        </div>

        <form onSubmit={submitGive}>
          {/* 1. Right Resident + QR verify */}
          <div className="five-rights-step">
            <label className="checkbox-label" style={{ margin: 0 }}>
              <input type="checkbox" checked={rightResidentOk} onChange={(e) => setRightResidentOk(e.target.checked)} />
              <span><strong>1. {t('Right Resident')}</strong> — {dose.resident_name}</span>
              {localVerified && <span className="tag tag-good" style={{ margin: 0 }}><ShieldCheck size={13} /> {t('QR Verified')}</span>}
            </label>
            {!localVerified && (
              <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.4rem' }}>
                <input
                  type="text"
                  value={wristbandInput}
                  onChange={(e) => setWristbandInput(e.target.value)}
                  placeholder={dose.wristband_code || 'EC-RES-0001'}
                  aria-label={t('Wristband code')}
                  style={{ minHeight: '38px', padding: '0.35rem 0.6rem' }}
                />
                <button type="button" className="btn btn-outline btn-small" onClick={verifyWristband} style={{ whiteSpace: 'nowrap' }}>
                  <QrCode size={15} aria-hidden="true" /> {t('Verify ID')}
                </button>
              </div>
            )}
          </div>

          {/* 2. Right Medication & Right Dose */}
          <div className="five-rights-step">
            <label className="checkbox-label" style={{ margin: 0 }}>
              <input type="checkbox" checked={rightDrugDoseOk} onChange={(e) => setRightDrugDoseOk(e.target.checked)} />
              <span>
                <strong>2. {t('Right Medicine & Dose')}</strong> — {medLabel(dose)} ({dose.quantity_per_dose || 1} {t('unit(s)')})
              </span>
            </label>
          </div>

          {/* 3. Right Time & Instructions */}
          <div className="five-rights-step">
            <label className="checkbox-label" style={{ margin: 0 }}>
              <input type="checkbox" checked={rightTimeOk} onChange={(e) => setRightTimeOk(e.target.checked)} />
              <span>
                <strong>3. {t('Right Time & Instructions')}</strong> — {isPrn ? t('As needed (PRN)') : formatTime(dose.scheduled_at)}
                {dose.instructions ? ` · ${dose.instructions}` : ''}
              </span>
            </label>
          </div>

          {/* 4. Pre-Dose Vital Check */}
          {(reqVital !== 'none' || dose.hold_rule) && (
            <div className="five-rights-step">
              <strong style={{ fontSize: '0.9rem', display: 'block', marginBottom: '0.35rem' }}>
                4. {t('Pre-Dose Vital Check')} {reqVital !== 'none' ? `(${t(VITAL_LABELS[reqVital] || reqVital)} — ${t('Required')})` : `(${t('Optional update')})`}
              </strong>

              {reqVital === 'bp' && (
                <div className="two-col">
                  <div>
                    <label htmlFor="fr-sbp" style={{ marginTop: 0 }}>{t('Systolic BP')}</label>
                    <input id="fr-sbp" type="number" min={50} max={260} value={systolic} onChange={(e) => setSystolic(e.target.value)} placeholder="120" required />
                  </div>
                  <div>
                    <label htmlFor="fr-dbp" style={{ marginTop: 0 }}>{t('Diastolic BP')}</label>
                    <input id="fr-dbp" type="number" min={30} max={160} value={diastolic} onChange={(e) => setDiastolic(e.target.value)} placeholder="80" required />
                  </div>
                </div>
              )}
              {reqVital === 'blood_sugar' && (
                <input type="number" min={20} max={800} value={sugar} onChange={(e) => setSugar(e.target.value)} placeholder="mg/dL (e.g. 118)" required />
              )}
              {reqVital === 'pulse' && (
                <input type="number" min={25} max={240} value={pulse} onChange={(e) => setPulse(e.target.value)} placeholder="bpm (e.g. 72)" required />
              )}
              {reqVital === 'spo2' && (
                <input type="number" min={50} max={100} value={spo2} onChange={(e) => setSpo2(e.target.value)} placeholder="% (e.g. 98)" required />
              )}
              {reqVital === 'temperature' && (
                <input type="number" step="0.1" min={30} max={45} value={temp} onChange={(e) => setTemp(e.target.value)} placeholder="°C (e.g. 36.8)" required />
              )}
              {reqVital === 'none' && dose.hold_rule && (
                <div className="two-col">
                  <input type="number" min={50} max={260} value={systolic} onChange={(e) => setSystolic(e.target.value)} placeholder={t('Systolic BP')} />
                  <input type="number" min={30} max={160} value={diastolic} onChange={(e) => setDiastolic(e.target.value)} placeholder={t('Diastolic BP')} />
                  <input type="number" min={20} max={800} value={sugar} onChange={(e) => setSugar(e.target.value)} placeholder={t('Blood sugar')} />
                  <input type="number" min={25} max={240} value={pulse} onChange={(e) => setPulse(e.target.value)} placeholder={t('Pulse bpm')} />
                </div>
              )}
            </div>
          )}

          {liveHoldTrigger && (
            <div className="allergy-box" role="alert" style={{ marginTop: '0.6rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <AlertTriangle size={18} /> <strong>{t('HOLD RECOMMENDED')}</strong>
              </div>
              <p style={{ margin: '0.25rem 0 0', fontWeight: 500 }}>{liveHoldTrigger}</p>
              <label className="checkbox-label" style={{ marginTop: '0.45rem', fontWeight: 600 }}>
                <input type="checkbox" checked={overrideHold} onChange={(e) => setOverrideHold(e.target.checked)} />
                <span>{t('Doctor authorized override — give anyway')}</span>
              </label>
            </div>
          )}

          {/* 5. Witness sign-off */}
          {dose.requires_witness && (
            <div className="five-rights-step">
              <strong style={{ fontSize: '0.9rem', display: 'block', marginBottom: '0.35rem' }}>
                5. {t('Second-Person Witness Sign-off')} ({t('Required')})
              </strong>
              {witnesses.length > 0 && (
                <div className="filters" style={{ margin: '0 0 0.4rem' }}>
                  {witnesses.slice(0, 6).map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      className={`chip ${witnessName === w.name ? 'chip-on' : ''}`}
                      onClick={() => setWitnessName(w.name)}
                    >
                      {w.name} ({w.role})
                    </button>
                  ))}
                </div>
              )}
              <input
                type="text"
                maxLength={100}
                value={witnessName}
                onChange={(e) => setWitnessName(e.target.value)}
                placeholder={t('Witness staff full name')}
                required
              />
            </div>
          )}

          {isPrn && (
            <div style={{ marginTop: '0.5rem' }}>
              <label htmlFor="fr-prn-note">{t('PRN reason / note (optional)')}</label>
              <input id="fr-prn-note" type="text" maxLength={200} value={prnNote} onChange={(e) => setPrnNote(e.target.value)}
                     placeholder={t('e.g. Elevated blood sugar')} />
            </div>
          )}

          {error && <div className="error-box" role="alert">{error}</div>}

          <div className="row-actions" style={{ marginTop: '0.9rem' }}>
            {!isPrn && (liveHoldTrigger || dose.hold_rule) && (
              <button type="button" className="btn btn-hold btn-small" onClick={submitHold} disabled={busy}>
                {t('Hold dose')}
              </button>
            )}
            <button
              type="submit"
              className="btn btn-give btn-small"
              disabled={busy || (Boolean(liveHoldTrigger) && !overrideHold)}
              style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem' }}
            >
              <CheckCircle2 size={16} aria-hidden="true" />
              {busy ? t('Saving…') : t('Confirm & Give')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
