import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, PauseCircle, QrCode, ShieldAlert, ShieldCheck } from 'lucide-react';
import api, { errorCode, errorMessage } from '../api';
import Avatar from './Avatar';
import FiveRightsModal from './FiveRightsModal';
import { useToast } from './Toast';
import { useLanguage } from '../language';
import { formatTime, medLabel, minutesLate, minutesUntil } from '../utils';

// English keys — translated at render time via t().
const REASONS = ['Resident refused', 'Resident asleep', 'Resident unwell', 'Fasting / NPO', 'Medicine unavailable', 'Other'];
const HOLD_REASONS = [
  'BP below hold threshold',
  'Pulse below hold threshold',
  'Blood sugar low',
  'Doctor instructed hold',
  'Other',
];

const VITAL_SHORT = {
  bp: 'BP',
  blood_sugar: 'Blood sugar',
  pulse: 'Pulse',
  spo2: 'SpO₂',
  temperature: 'Temp',
};

// One pending dose with Given / Hold / Not given actions, QR verification state, and 5-Rights safety gate.
export default function DoseCard({ dose, verifiedInfo = null, onVerifiedResident, onOpenQr, onChanged }) {
  const toast = useToast();
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState(null); // null | 'missed' | 'hold'
  const [reason, setReason] = useState(REASONS[0]);
  const [holdReason, setHoldReason] = useState(HOLD_REASONS[0]);
  const [extra, setExtra] = useState('');
  const [showFiveRights, setShowFiveRights] = useState(false);

  const late = minutesLate(dose.scheduled_at);
  const until = minutesUntil(dose.scheduled_at);
  const v = dose.latest_vitals;
  const holdTriggered = Boolean(dose.hold_evaluation?.triggered);
  const needsFiveRights = Boolean(
    dose.is_high_alert
    || dose.requires_witness
    || (dose.pre_dose_vital_type && dose.pre_dose_vital_type !== 'none')
    || holdTriggered,
  );

  async function giveDirect() {
    setBusy(true);
    try {
      const payload = verifiedInfo
        ? { verified_method: verifiedInfo.method, wristband_code: verifiedInfo.code }
        : {};
      const res = await api.put(`/doses/${dose.id}/give`, payload);
      toast(t('Given: {medicine} to {resident}', { medicine: dose.medicine_name, resident: dose.resident_name }));
      const med = res.data.medicine;
      if (med.is_low_stock) toast(t('Low stock: only {stock} of {name} left', { stock: med.stock, name: med.name }), 'warn');
    } catch (err) {
      if (errorCode(err) === 'HOLD_RULE_TRIGGERED' || errorCode(err) === 'VALIDATION_ERROR') {
        setShowFiveRights(true);
        setBusy(false);
        return;
      }
      toast(errorMessage(err), errorCode(err) === 'ALREADY_LOGGED' ? 'warn' : 'error');
    } finally {
      setBusy(false);
      onChanged();
    }
  }

  function handleGiveClick() {
    if (needsFiveRights) {
      setShowFiveRights(true);
      return;
    }
    giveDirect();
  }

  async function submitReason() {
    const isHold = mode === 'hold';
    const picked = isHold ? holdReason : reason;
    const note = picked === 'Other' ? extra.trim() : extra.trim() ? `${picked}: ${extra.trim()}` : picked;
    if (!note) {
      toast(t('Please type a reason'), 'error');
      return;
    }
    setBusy(true);
    try {
      if (isHold) {
        await api.put(`/doses/${dose.id}/hold`, {
          note,
          ...(verifiedInfo ? { verified_method: verifiedInfo.method, wristband_code: verifiedInfo.code } : {}),
        });
        toast(t('Held: {medicine} for {resident}', { medicine: dose.medicine_name, resident: dose.resident_name }), 'warn');
      } else {
        await api.put(`/doses/${dose.id}/not-given`, { note });
        toast(t('Recorded as not given: {resident}', { resident: dose.resident_name }), 'warn');
      }
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
      setMode(null);
      setExtra('');
      onChanged();
    }
  }

  return (
    <article className={`dose ${late > 0 ? 'dose-late' : ''} ${holdTriggered ? 'dose-hold-alert' : ''}`}>
      <div className="dose-head">
        <span className="dose-time">{formatTime(dose.scheduled_at)}</span>
        <span style={{ display: 'flex', gap: '0.35rem', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          {dose.is_high_alert && (
            <span className="tag tag-bad" style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
              <ShieldAlert size={12} aria-hidden="true" /> {t('HIGH ALERT')}
            </span>
          )}
          {verifiedInfo && (
            <span className="tag tag-good" style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
              <ShieldCheck size={12} aria-hidden="true" /> {t('ID Verified')}
            </span>
          )}
          {dose.covering_for_name && (
            <span className="tag" style={{ margin: 0 }}>{t('Cover: {name}', { name: dose.covering_for_name })}</span>
          )}
          {late > 0 ? <span className="badge badge-late">{t('{minutes} min late', { minutes: late })}</span>
                    : until <= 0 ? <span className="badge badge-soon">{t('Due now')}</span>
                    : until <= 60 ? <span className="badge badge-soon">{t('Due in {minutes} min', { minutes: until })}</span>
                    : <span className="badge badge-scheduled">{t('Scheduled')}</span>}
        </span>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', margin: '0.35rem 0 0.25rem' }}>
        <Link to={`/caregiver/residents/${dose.resident_id}`} className="resident-id-row resident-link-inline" style={{ flex: 1 }}>
          <Avatar user={{ name: dose.resident_name, avatar_url: dose.resident_avatar_url }} size={38} />
          <h3 className="dose-resident" style={{ margin: 0 }}>{dose.resident_name}</h3>
        </Link>
        {!verifiedInfo && onOpenQr && (
          <button
            type="button"
            className="btn btn-ghost btn-small"
            style={{ flex: 'none', minHeight: '34px', padding: '0.25rem 0.6rem', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
            onClick={() => onOpenQr({ id: dose.resident_id, name: dose.resident_name })}
          >
            <QrCode size={14} aria-hidden="true" /> {t('Verify QR')}
          </button>
        )}
      </div>

      <p className="dose-med">
        {medLabel(dose)}
        {dose.quantity_per_dose > 1 && ` (${dose.quantity_per_dose} units)`}
      </p>
      {dose.instructions && <p className="muted">{dose.instructions}</p>}

      {(dose.pre_dose_vital_type && dose.pre_dose_vital_type !== 'none') || dose.requires_witness ? (
        <div className="vitals-chips" style={{ marginTop: '0.35rem' }}>
          {dose.pre_dose_vital_type && dose.pre_dose_vital_type !== 'none' && (
            <span className="tag tag-warn" style={{ margin: 0 }}>
              {t('Pre-dose check: {vital}', { vital: t(VITAL_SHORT[dose.pre_dose_vital_type] || dose.pre_dose_vital_type) })}
            </span>
          )}
          {dose.requires_witness && (
            <span className="tag tag-warn" style={{ margin: 0 }}>{t('Witness required')}</span>
          )}
        </div>
      ) : null}

      {holdTriggered && (
        <div className="allergy-box" style={{ marginTop: '0.45rem', padding: '0.5rem 0.7rem' }} role="alert">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <AlertTriangle size={16} aria-hidden="true" />
            <strong>{t('HOLD RECOMMENDED')}</strong>
          </div>
          <div style={{ fontWeight: 500, marginTop: '0.15rem' }}>{dose.hold_evaluation.reason}</div>
        </div>
      )}

      {dose.hold_rule && !holdTriggered && (
        <div className="warn-box" style={{ marginTop: '0.45rem', padding: '0.45rem 0.65rem' }} role="note">
          <strong>{t('Safety check')}:</strong> {dose.hold_rule}
        </div>
      )}

      {v && (dose.hold_rule || (dose.pre_dose_vital_type && dose.pre_dose_vital_type !== 'none') || v.systolic_bp >= 140 || (v.spo2_pct !== null && v.spo2_pct < 94)) && (
        <div className="vitals-chips" style={{ marginTop: '0.35rem' }}>
          <span className="muted small">{t('Latest vitals')}:</span>
          {v.systolic_bp !== null && <span className="tag">BP {v.systolic_bp}/{v.diastolic_bp}</span>}
          {v.blood_sugar !== null && <span className="tag">Sugar {v.blood_sugar}</span>}
          {v.pulse_bpm !== null && <span className="tag">Pulse {v.pulse_bpm}</span>}
          {v.spo2_pct !== null && <span className="tag">SpO₂ {v.spo2_pct}%</span>}
        </div>
      )}

      {dose.allergies && <p className="allergy">{t('Allergy: {allergies}', { allergies: dose.allergies })}</p>}
      {dose.is_expired && (
        <p className="allergy" role="alert">
          {t('Expired on {date} — do not give', { date: dose.expiry_date })}
        </p>
      )}

      {!mode ? (
        <div className="dose-actions">
          <button className="btn btn-give" onClick={handleGiveClick} disabled={busy || dose.is_expired}>
            {needsFiveRights ? t('Verify & Give') : t('Given')}
          </button>
          {(dose.hold_rule || dose.is_high_alert) && (
            <button
              type="button"
              className="btn btn-hold"
              onClick={() => {
                setHoldReason(holdTriggered && dose.hold_evaluation?.reason ? 'Other' : HOLD_REASONS[0]);
                if (holdTriggered && dose.hold_evaluation?.reason) setExtra(dose.hold_evaluation.reason);
                setMode('hold');
              }}
              disabled={busy}
              style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.3rem' }}
            >
              <PauseCircle size={16} aria-hidden="true" /> {t('Hold')}
            </button>
          )}
          <button className="btn btn-skip" onClick={() => setMode('missed')} disabled={busy}>{t('Not given')}</button>
        </div>
      ) : (
        <div className="reason-box">
          <label>{mode === 'hold' ? t('Clinical reason to hold dose') : t('Why was it not given?')}</label>
          <div className="filters" style={{ margin: '0.15rem 0' }}>
            {(mode === 'hold' ? HOLD_REASONS : REASONS).map((r) => (
              <button
                key={r}
                type="button"
                className={`chip ${(mode === 'hold' ? holdReason : reason) === r ? 'chip-on' : ''}`}
                onClick={() => (mode === 'hold' ? setHoldReason(r) : setReason(r))}
                disabled={busy}
              >
                {t(r)}
              </button>
            ))}
          </div>
          <input
            type="text"
            maxLength={200}
            value={extra}
            onChange={(e) => setExtra(e.target.value)}
            placeholder={(mode === 'hold' ? holdReason : reason) === 'Other' ? t('Type the reason') : t('Extra note (optional)')}
          />
          <div className="dose-actions">
            <button
              className={`btn ${mode === 'hold' ? 'btn-hold' : 'btn-skip'}`}
              onClick={submitReason}
              disabled={busy}
            >
              {mode === 'hold' ? t('Confirm hold') : t('Confirm not given')}
            </button>
            <button className="btn btn-ghost" onClick={() => { setMode(null); setExtra(''); }} disabled={busy}>{t('Cancel')}</button>
          </div>
        </div>
      )}

      {showFiveRights && (
        <FiveRightsModal
          dose={dose}
          verifiedInfo={verifiedInfo}
          onVerifiedResident={(info) => onVerifiedResident?.(dose.resident_id, info)}
          onCompleted={() => { setShowFiveRights(false); onChanged(); }}
          onClose={() => setShowFiveRights(false)}
        />
      )}
    </article>
  );
}
