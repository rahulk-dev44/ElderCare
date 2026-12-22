// Clinical Safety & "5 Rights" helpers:
//   - High-alert medication detection & pre-dose vital suggestions
//   - Numeric hold-rule evaluation against latest resident vitals
//   - Resident wristband / QR code parsing & verification

const { badRequest } = require('./errors');

const HIGH_ALERT_PATTERNS = [
  { re: /insulin/i, vital: 'blood_sugar', witness: true },
  { re: /warfarin|heparin|apixaban|rivaroxaban|dabigatran/i, vital: 'none', witness: true },
  { re: /digoxin/i, vital: 'pulse', witness: true },
  { re: /glimepiride|gliclazide|glipizide/i, vital: 'blood_sugar', witness: false },
  { re: /metformin/i, vital: 'blood_sugar', witness: false },
  { re: /amlodipine|nifedipine|losartan|telmisartan|enalapril|lisinopril|ramipril/i, vital: 'bp', witness: false },
  { re: /atenolol|metoprolol|propranolol|bisoprolol|carvedilol/i, vital: 'pulse', witness: false },
  { re: /morphine|tramadol|fentanyl|oxycodone|methotrexate|lithium/i, vital: 'none', witness: true },
];

const VITAL_TYPES = new Set(['none', 'bp', 'blood_sugar', 'pulse', 'spo2', 'temperature']);
const VERIFIED_METHODS = new Set(['none', 'qr_scan', 'manual_code', 'five_rights']);

function suggestHighAlertDefaults(medicineName, holdRule = '') {
  const name = String(medicineName || '');
  const rule = String(holdRule || '').toLowerCase();
  let isHighAlert = false;
  let vital = 'none';
  let witness = false;

  for (const p of HIGH_ALERT_PATTERNS) {
    if (p.re.test(name)) {
      if (p.witness || /insulin|warfarin|heparin|digoxin|apixaban|rivaroxaban|morphine|tramadol|methotrexate|lithium/i.test(name)) {
        isHighAlert = true;
      }
      if (p.vital !== 'none' && vital === 'none') vital = p.vital;
      if (p.witness) witness = true;
    }
  }

  if (vital === 'none' && rule) {
    if (/bp|systolic|diastolic/.test(rule)) vital = 'bp';
    else if (/sugar|glucose/.test(rule)) vital = 'blood_sugar';
    else if (/pulse|heart\s*rate|\bhr\b/.test(rule)) vital = 'pulse';
    else if (/spo2|oxygen/.test(rule)) vital = 'spo2';
    else if (/temp/.test(rule)) vital = 'temperature';
  }

  return {
    suggested_high_alert: isHighAlert,
    suggested_pre_dose_vital: vital,
    suggested_requires_witness: witness,
  };
}

function formatVitalReading(metricKey, vitals) {
  if (!vitals) return null;
  if (metricKey === 'systolic_bp' && vitals.systolic_bp != null) {
    return vitals.diastolic_bp != null ? `${vitals.systolic_bp}/${vitals.diastolic_bp} mmHg` : `${vitals.systolic_bp} mmHg`;
  }
  if (metricKey === 'diastolic_bp' && vitals.diastolic_bp != null) return `${vitals.diastolic_bp} mmHg`;
  if (metricKey === 'blood_sugar' && vitals.blood_sugar != null) return `${vitals.blood_sugar} mg/dL`;
  if (metricKey === 'pulse_bpm' && vitals.pulse_bpm != null) return `${vitals.pulse_bpm} bpm`;
  if (metricKey === 'spo2_pct' && vitals.spo2_pct != null) return `${vitals.spo2_pct}%`;
  if (metricKey === 'temperature_c' && vitals.temperature_c != null) return `${vitals.temperature_c}°C`;
  return null;
}

/**
 * Evaluates a free-text prescription hold_rule (e.g. "Hold if systolic BP < 100")
 * against the resident's latest vital measurements.
 */
function evaluateHoldRule(holdRule, vitals) {
  if (!holdRule || !String(holdRule).trim()) {
    return { has_rule: false, triggered: false, reason: null, metric: null, reading: null, vital_age_hours: null, is_stale: false };
  }

  const ruleText = String(holdRule).trim();
  let vitalAgeHours = null;
  if (vitals?.recorded_at) {
    const ts = new Date(String(vitals.recorded_at).replace(' ', 'T'));
    if (!Number.isNaN(ts.getTime())) {
      vitalAgeHours = Math.max(0, Math.round(((Date.now() - ts.getTime()) / 3600000) * 10) / 10);
    }
  }
  const isStale = vitalAgeHours === null || vitalAgeHours > 12;

  if (!vitals) {
    return { has_rule: true, triggered: false, reason: null, metric: null, reading: null, vital_age_hours: null, is_stale: true };
  }

  const checks = [
    {
      label: 'Systolic BP',
      metric: 'systolic_bp',
      value: vitals.systolic_bp != null ? Number(vitals.systolic_bp) : null,
      re: /(?:systolic\s*bp|sbp|\bbp)\s*(<=|>=|<|>|below|under|above|over)\s*(\d+(?:\.\d+)?)/i,
    },
    {
      label: 'Diastolic BP',
      metric: 'diastolic_bp',
      value: vitals.diastolic_bp != null ? Number(vitals.diastolic_bp) : null,
      re: /(?:diastolic\s*bp|dbp)\s*(<=|>=|<|>|below|under|above|over)\s*(\d+(?:\.\d+)?)/i,
    },
    {
      label: 'Blood sugar',
      metric: 'blood_sugar',
      value: vitals.blood_sugar != null ? Number(vitals.blood_sugar) : null,
      re: /(?:blood\s*sugar|sugar|glucose)\s*(<=|>=|<|>|below|under|above|over)\s*(\d+(?:\.\d+)?)/i,
    },
    {
      label: 'Pulse',
      metric: 'pulse_bpm',
      value: vitals.pulse_bpm != null ? Number(vitals.pulse_bpm) : null,
      re: /(?:pulse|heart\s*rate|\bhr\b)\s*(<=|>=|<|>|below|under|above|over)\s*(\d+(?:\.\d+)?)/i,
    },
    {
      label: 'SpO₂',
      metric: 'spo2_pct',
      value: vitals.spo2_pct != null ? Number(vitals.spo2_pct) : null,
      re: /(?:spo2|o2\s*sat|oxygen)\s*(<=|>=|<|>|below|under|above|over)\s*(\d+(?:\.\d+)?)/i,
    },
    {
      label: 'Temperature',
      metric: 'temperature_c',
      value: vitals.temperature_c != null ? Number(vitals.temperature_c) : null,
      re: /(?:temp(?:erature)?)\s*(<=|>=|<|>|below|under|above|over)\s*(\d+(?:\.\d+)?)/i,
    },
  ];

  for (const c of checks) {
    const m = ruleText.match(c.re);
    if (!m || c.value === null) continue;
    const op = m[1].toLowerCase();
    const threshold = Number(m[2]);
    let hit = false;
    if (op === '<' || op === 'below' || op === 'under') hit = c.value < threshold;
    else if (op === '<=') hit = c.value <= threshold;
    else if (op === '>' || op === 'above' || op === 'over') hit = c.value > threshold;
    else if (op === '>=') hit = c.value >= threshold;

    if (hit) {
      const reading = formatVitalReading(c.metric, vitals);
      return {
        has_rule: true,
        triggered: true,
        reason: `${c.label} is ${reading} (${ruleText})`,
        metric: c.metric,
        reading,
        vital_age_hours: vitalAgeHours,
        is_stale: isStale,
      };
    }
  }

  return {
    has_rule: true,
    triggered: false,
    reason: null,
    metric: null,
    reading: null,
    vital_age_hours: vitalAgeHours,
    is_stale: isStale,
  };
}

function vitalMatchesRequirement(preDoseVitalType, vitalRow) {
  if (!preDoseVitalType || preDoseVitalType === 'none') return true;
  if (!vitalRow) return false;
  if (preDoseVitalType === 'bp') return vitalRow.systolic_bp != null && vitalRow.diastolic_bp != null;
  if (preDoseVitalType === 'blood_sugar') return vitalRow.blood_sugar != null;
  if (preDoseVitalType === 'pulse') return vitalRow.pulse_bpm != null;
  if (preDoseVitalType === 'spo2') return vitalRow.spo2_pct != null;
  if (preDoseVitalType === 'temperature') return vitalRow.temperature_c != null;
  return false;
}

function parseOptionalMetric(val, { label, min, max, decimals = 0 }) {
  if (val === undefined || val === null || val === '') return null;
  if (typeof val === 'boolean' || Array.isArray(val)) throw badRequest(`${label} must be a number`);
  const n = Number(val);
  if (Number.isNaN(n) || n < min || n > max) {
    throw badRequest(`${label} must be between ${min} and ${max}`);
  }
  if (decimals === 0 && !Number.isInteger(n)) {
    throw badRequest(`${label} must be a whole number`);
  }
  return decimals > 0 ? Math.round(n * 10 ** decimals) / 10 ** decimals : n;
}

function parseInlineVital(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw badRequest('vital must be an object');
  }
  const systolic = parseOptionalMetric(raw.systolic_bp, { label: 'systolic_bp', min: 50, max: 260 });
  const diastolic = parseOptionalMetric(raw.diastolic_bp, { label: 'diastolic_bp', min: 30, max: 160 });
  if ((systolic === null) !== (diastolic === null)) {
    throw badRequest('Both systolic_bp and diastolic_bp are required together');
  }
  if (systolic !== null && systolic <= diastolic) {
    throw badRequest('systolic_bp must be greater than diastolic_bp');
  }
  const bloodSugar = parseOptionalMetric(raw.blood_sugar, { label: 'blood_sugar', min: 20, max: 800 });
  const temperatureC = parseOptionalMetric(raw.temperature_c, { label: 'temperature_c', min: 30, max: 45, decimals: 1 });
  const pulseBpm = parseOptionalMetric(raw.pulse_bpm, { label: 'pulse_bpm', min: 25, max: 240 });
  const spo2Pct = parseOptionalMetric(raw.spo2_pct, { label: 'spo2_pct', min: 50, max: 100 });
  const notes = typeof raw.notes === 'string' ? raw.notes.trim().slice(0, 500) || null : null;

  if (systolic === null && bloodSugar === null && temperatureC === null && pulseBpm === null && spo2Pct === null) {
    throw badRequest('Enter at least one pre-dose vital reading');
  }
  return {
    systolic_bp: systolic,
    diastolic_bp: diastolic,
    blood_sugar: bloodSugar,
    temperature_c: temperatureC,
    pulse_bpm: pulseBpm,
    spo2_pct: spo2Pct,
    notes,
  };
}

/**
 * Parses either a raw wristband code ("EC-RES-0001") or QR URI ("ELDERCARE:RES:1:EC-RES-0001").
 */
function parseWristbandPayload(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parts = trimmed.split(':');
  const prefix = parts[0]?.toUpperCase();
  if (parts.length === 4 && (prefix === 'ELDERCARE' || prefix === 'MEDCARE') && parts[1].toUpperCase() === 'RES') {
    const resId = Number(parts[2]);
    return {
      residentId: Number.isInteger(resId) && resId > 0 ? resId : null,
      code: parts[3].trim().toUpperCase(),
    };
  }
  return { residentId: null, code: trimmed.toUpperCase() };
}

module.exports = {
  VITAL_TYPES,
  VERIFIED_METHODS,
  suggestHighAlertDefaults,
  evaluateHoldRule,
  vitalMatchesRequirement,
  parseInlineVital,
  parseWristbandPayload,
};
