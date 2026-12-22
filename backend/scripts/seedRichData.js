/**
 * Rich 60-day realistic dataset seeder for ElderCare.
 * Populates ~2 months of medication rounds, vitals trends, health reports,
 * clinical incidents, shift notes, FEFO medicine batches, stock logs,
 * WhatsApp alert logs, shift cover, and family portal links relative to CURDATE().
 *
 * Usage:
 *   cd backend
 *   node scripts/seedRichData.js
 */
require('dotenv').config();
const bcrypt = require('bcrypt');
const crypto = require('crypto');
const pool = require('../src/config/db');

function fmtDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function fmtDateTime(d) {
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${fmtDate(d)} ${hh}:${mm}:${ss}`;
}

function addDays(base, delta) {
  const d = new Date(base);
  d.setDate(d.getDate() + delta);
  return d;
}

// Deterministic pseudo-random helper so repeated runs produce realistic, varied patterns
function rng(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

async function main() {
  const rand = rng(20261214);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // Disable FK checks briefly to reset operational tables cleanly while preserving schema
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    const tablesToReset = [
      'alert_logs', 'caregiver_covers', 'dose_logs', 'health_reports',
      'medicine_batches', 'prescriptions', 'resident_incidents',
      'resident_vitals', 'residents', 'schedules', 'shift_notes',
      'stock_logs', 'medicines', 'users',
    ];
    for (const tbl of tablesToReset) {
      await conn.query(`TRUNCATE TABLE ${tbl}`);
    }
    await conn.query('SET FOREIGN_KEY_CHECKS = 1');

    const [[nowRow]] = await conn.query('SELECT NOW() AS now_dt, CURDATE() AS today');
    const now = new Date(String(nowRow.now_dt).replace(' ', 'T'));
    const today = new Date(`${nowRow.today}T00:00:00`);

    const passwordHash = await bcrypt.hash('Password@123', 10);

    // 1. Staff Users (6 accounts; all use Password@123)
    const users = [
      [1, 'Anita Rao',         'manager@medcare.test',   'manager',   1, '/avatars/avatar-1.jpg', '+919845012345', '12 MG Road, Bengaluru, Karnataka 560001', 'Home Manager',          null,            0],
      [2, 'Dr. Rahul Mehta',   'doctor@medcare.test',    'doctor',    1, '/avatars/avatar-2.jpg', '+919845012346', '8 Clinic Road, Bengaluru, Karnataka 560002', 'General Physician',    null,            0],
      [3, 'Priya Nair',        'priya@medcare.test',     'caregiver', 1, '/avatars/avatar-3.jpg', '+919342003250', '21 Lake View Layout, Bengaluru 560004',    'Senior Caregiver',     '+919342003250', 1],
      [4, 'Suresh Kumar',      'suresh@medcare.test',    'caregiver', 1, '/avatars/avatar-4.jpg', '+919845012348', '45 Temple Street, Bengaluru 560003',       'Caregiver',            '+919845012348', 1],
      [5, 'Dr. Kavitha Iyer',  'kavitha@medcare.test',   'doctor',    1, '/avatars/avatar-5.jpg', '+919845012355', '19 Indiranagar 2nd Stage, Bengaluru',      'Geriatric Specialist', null,            0],
      [6, 'Meenakshi Sharma',  'meenakshi@medcare.test', 'caregiver', 1, '/avatars/avatar-6.jpg', '+919845012399', '74 Jayanagar 4th Block, Bengaluru',        'Night Shift Caregiver','+919845012399', 1],
    ];
    await conn.query(
      `INSERT INTO users (id, name, email, password_hash, role, is_active, avatar_url, phone_number, address, job_title, whatsapp_number, whatsapp_opt_in, whatsapp_opted_in_at)
       VALUES ?`,
      [users.map((u) => [u[0], u[1], u[2], passwordHash, u[3], u[4], u[5], u[6], u[7], u[8], u[9], u[10], u[10] ? fmtDateTime(addDays(today, -45)) : null])]);

    // 2. Residents (12 active + 1 inactive; Priya=5, Suresh=5, Meenakshi=2 so room remains for reassignment)
    const token1 = crypto.createHash('sha256').update('lakshmi-family-demo').digest('hex').slice(0, 48);
    const token2 = crypto.createHash('sha256').update('ramesh-family-demo').digest('hex').slice(0, 48);

    const residents = [
      [1,  'Lakshmi Devi',    82, 'Room 101. Uses a walking stick; diabetic diet.',           null,           '/avatars/resident-1.jpg',  'O+',  'Anand Devi',    'Son',      '+919845111001', token1, 1, 3, 1],
      [2,  'Ramesh Iyer',     78, 'Room 102. Prefers medicines with warm water.',             null,           '/avatars/resident-2.jpg',  'A+',  'Kavita Iyer',   'Daughter', '+919845111002', token2, 1, 3, 1],
      [3,  'Savitri Bai',     85, 'Room 103. Hard of hearing; speak clearly.',              'Penicillin',   '/avatars/resident-3.jpg',  'B+',  'Rajesh Bai',    'Son',      '+919845111003', null,   0, 3, 1],
      [4,  'Mohan Das',       74, 'Room 104. Early riser; enjoys morning walks.',           null,           '/avatars/resident-4.jpg',  'AB+', 'Sunita Das',    'Wife',     '+919845111004', null,   0, 3, 1],
      [5,  'Kamala Rao',      80, 'Room 105. Recovering from mild knee osteoarthritis.',     null,           '/avatars/resident-5.jpg',  'O-',  'Prakash Rao',   'Son',      '+919845111005', null,   0, 3, 1],
      [6,  'Abdul Rahman',    79, 'Room 201. Needs assistance swallowing large tablets.',    null,           '/avatars/resident-6.jpg',  'B-',  'Farida Rahman', 'Daughter', '+919845111006', null,   0, 4, 1],
      [7,  'Shanta Kumari',   88, 'Room 202. Wheelchair user; check hydration.',             null,           '/avatars/resident-7.jpg',  'A-',  'Deepak Kumari', 'Nephew',   '+919845111007', null,   0, 4, 1],
      [8,  'George Thomas',   76, 'Room 203. Mild hypertension; low-salt meals.',            'Sulfa drugs',  '/avatars/resident-8.jpg',  'O+',  'Mary Thomas',   'Wife',     '+919845111008', null,   0, 4, 1],
      [9,  'Meera Menon',     83, 'Room 204. Takes evening statin at bedtime.',              null,           '/avatars/resident-9.jpg',  'A+',  'Arun Menon',    'Son',      '+919845111009', null,   0, 4, 1],
      [10, 'Venkatesh Gowda', 81, 'Room 205. Enjoys afternoon courtyard time.',             null,           '/avatars/resident-10.jpg', 'B+',  'Shilpa Gowda',  'Daughter', '+919845111010', null,   0, 4, 1],
      [11, 'Narayan Hegde',   84, 'Room 301. Mild COPD; monitor SpO2 daily.',               'NSAIDs',       '/avatars/resident-2.jpg',  'O+',  'Smita Hegde',   'Daughter', '+919845111011', null,   0, 6, 1],
      [12, 'Padma Kulkarni',  77, 'Room 302. Type 2 diabetes; evening walk routine.',        'Cephalosporin','/avatars/resident-5.jpg',  'AB-', 'Vivek Kulkarni','Son',      '+919845111012', null,   0, 6, 1],
      [13, 'Harish Verma',    86, 'Room 303. Discharged home with family care.',             null,           '/avatars/resident-4.jpg',  'A+',  'Neha Verma',    'Daughter', '+919845111013', null,   0, null, 0],
    ];
    await conn.query(
      `INSERT INTO residents
         (id, name, age, details, allergies, avatar_url, blood_group,
          emergency_contact_name, emergency_contact_relation, emergency_contact_phone,
          family_token, family_digest_opt_in, wristband_code, caregiver_id, is_active, created_at)
       VALUES ?`,
      [residents.map((r) => [
        r[0], r[1], r[2], r[3], r[4], r[5], r[6],
        r[7], r[8], r[9], r[10], r[11],
        `EC-RES-${String(r[0]).padStart(4, '0')}`,
        r[12], r[13], fmtDateTime(addDays(today, -60)),
      ])]);

    // 3. Medicines (15 medicines, including low stock, <=7d supply, expiring soon, expired test med, and interaction candidates)
    const expFuture = (days) => fmtDate(addDays(today, days));
    const medicines = [
      [1,  'Paracetamol 500 mg',       'tablet',  130, 20, expFuture(240), 1],
      [2,  'Metformin 500 mg',         'tablet',  210, 30, expFuture(170), 1],
      [3,  'Amlodipine 5 mg',          'tablet',  150, 30, expFuture(110), 1],
      [4,  'Atorvastatin 10 mg',       'tablet',  105, 20, expFuture(190), 1],
      [5,  'Aspirin 75 mg',            'tablet',    7, 10, expFuture(75),  1], // Low stock + <=7d supply
      [6,  'Omeprazole 20 mg',         'capsule',  92, 20, expFuture(140), 1],
      [7,  'Levothyroxine 50 mcg',     'tablet',   64, 15, expFuture(210), 1],
      [8,  'Losartan 50 mg',           'tablet',  135, 30, expFuture(260), 1],
      [9,  'Calcium + Vitamin D3',     'tablet',   68, 15, expFuture(10),  1], // Expiring within 30 days
      [10, 'Vitamin B12 500 mcg',      'tablet',   84, 15, expFuture(300), 1],
      [11, 'Pantoprazole 40 mg',       'tablet',  110, 20, expFuture(180), 1],
      [12, 'Clopidogrel 75 mg',        'tablet',   85, 20, expFuture(150), 1],
      [13, 'Cholecalciferol 60000 IU', 'capsule',  24,  6, expFuture(280), 1],
      [14, 'Insulin Glargine 100 IU',  'ml',       12, 10, expFuture(95),  1],
      [15, 'Cetirizine 10 mg (Old Lot)','tablet',  18,  5, expFuture(-15), 1], // Expired med to demo guardrail & discard
    ];
    await conn.query(
      'INSERT INTO medicines (id, name, unit, stock, low_stock_limit, expiry_date, is_active, created_at) VALUES ?',
      [medicines.map((m) => [...m, fmtDateTime(addDays(today, -60))])]);

    // 4. FEFO Medicine Batches + Stock Audit Logs (over past 60 days)
    const batches = [
      [1,  'LOT-001-A', 50,  expFuture(240), fmtDate(addDays(today, -58))],
      [1,  'LOT-001-B', 80,  expFuture(410), fmtDate(addDays(today, -14))],
      [2,  'LOT-002-A', 90,  expFuture(170), fmtDate(addDays(today, -58))],
      [2,  'LOT-002-B', 120, expFuture(320), fmtDate(addDays(today, -12))],
      [3,  'LOT-003-A', 60,  expFuture(110), fmtDate(addDays(today, -55))],
      [3,  'LOT-003-B', 90,  expFuture(290), fmtDate(addDays(today, -10))],
      [4,  'LOT-004-A', 105, expFuture(190), fmtDate(addDays(today, -50))],
      [5,  'LOT-005-A', 7,   expFuture(75),  fmtDate(addDays(today, -45))],
      [6,  'LOT-006-A', 92,  expFuture(140), fmtDate(addDays(today, -52))],
      [7,  'LOT-007-A', 64,  expFuture(210), fmtDate(addDays(today, -48))],
      [8,  'LOT-008-A', 135, expFuture(260), fmtDate(addDays(today, -55))],
      [9,  'LOT-009-A', 68,  expFuture(10),  fmtDate(addDays(today, -40))],
      [10, 'LOT-010-A', 84,  expFuture(300), fmtDate(addDays(today, -46))],
      [11, 'LOT-011-A', 40,  expFuture(180), fmtDate(addDays(today, -50))],
      [11, 'LOT-011-B', 70,  expFuture(365), fmtDate(addDays(today, -7))],
      [12, 'LOT-012-A', 85,  expFuture(150), fmtDate(addDays(today, -42))],
      [13, 'LOT-013-A', 24,  expFuture(280), fmtDate(addDays(today, -38))],
      [14, 'LOT-014-A', 12,  expFuture(95),  fmtDate(addDays(today, -30))],
      [15, 'LOT-015-OLD',18, expFuture(-15), fmtDate(addDays(today, -59))],
    ];
    await conn.query(
      'INSERT INTO medicine_batches (medicine_id, batch_number, quantity, expiry_date, received_at) VALUES ?',
      [batches]);

    const stockLogs = [
      [1,  1, 100, 100, 'initial',    'Initial opening inventory',       fmtDateTime(addDays(today, -58))],
      [1,  1, 80,  130, 'restock',    'LOT-001-B monthly pharmacy order',fmtDateTime(addDays(today, -14))],
      [2,  1, 150, 150, 'initial',    'Initial opening inventory',       fmtDateTime(addDays(today, -58))],
      [2,  1, 120, 210, 'restock',    'LOT-002-B restocked',             fmtDateTime(addDays(today, -12))],
      [3,  1, 100, 100, 'initial',    'Initial opening inventory',       fmtDateTime(addDays(today, -55))],
      [3,  1, 90,  150, 'restock',    'LOT-003-B restocked',             fmtDateTime(addDays(today, -10))],
      [5,  1, 60,  60,  'initial',    'Initial opening inventory',       fmtDateTime(addDays(today, -45))],
      [5,  1, -3,  7,   'adjustment', 'Damaged blister strip discarded', fmtDateTime(addDays(today, -4))],
      [11, 1, 70,  110, 'restock',    'LOT-011-B added to stock',        fmtDateTime(addDays(today, -7))],
      [14, 1, 20,  20,  'initial',    'Cold storage insulin stock',      fmtDateTime(addDays(today, -30))],
    ];
    await conn.query(
      'INSERT INTO stock_logs (medicine_id, user_id, change_amount, balance_after, reason, note, created_at) VALUES ?',
      [stockLogs]);

    // 5. Prescriptions (active scheduled, active PRN, days_of_week, interval, high-alert/5-rights, and stopped/past for Renew)
    const dAgo = (n) => fmtDate(addDays(today, -n));
    // [id, resId, medId, docId, dosage, qty, instr, isPrn, maxDaily, holdRule, isHighAlert, preDoseVitalType, requiresWitness, freqType, daysOfWeek, intervalDays, start, end, isActive]
    const prescriptions = [
      [1,  1,  2,  2, '500 mg',    1, 'After food',                      0, null, 'Hold if blood sugar < 70 mg/dL', 0, 'blood_sugar', 0, 'daily',        null,    null, dAgo(56), null, 1],
      [2,  1,  3,  2, '5 mg',      1, null,                              0, null, 'Hold if systolic BP < 100',      0, 'bp',          0, 'daily',        null,    null, dAgo(56), null, 1],
      [3,  1,  1,  2, '500 mg',    1, 'As needed for fever or body ache',1, 3,    null,                             0, 'none',        0, 'daily',        null,    null, dAgo(20), null, 1],
      [4,  2,  5,  2, '75 mg',     1, 'After food',                      0, null, null,                             0, 'none',        0, 'daily',        null,    null, dAgo(55), null, 1],
      [5,  2,  4,  2, '10 mg',     1, 'At bedtime',                      0, null, null,                             0, 'none',        0, 'daily',        null,    null, dAgo(55), null, 1],
      [6,  3,  7,  5, '50 mcg',    1, 'Empty stomach',                   0, null, null,                             0, 'none',        0, 'daily',        null,    null, dAgo(54), null, 1],
      [7,  3,  9,  5, '1 tablet',  1, 'After lunch',                     0, null, null,                             0, 'none',        0, 'daily',        null,    null, dAgo(54), null, 1],
      [8,  3,  13, 5, '60000 IU',  1, 'Weekly Sunday supplement',        0, null, null,                             0, 'none',        0, 'days_of_week', '0',     null, dAgo(49), null, 1],
      [9,  4,  8,  2, '50 mg',     1, null,                              0, null, 'Hold if systolic BP < 100',      0, 'bp',          0, 'daily',        null,    null, dAgo(52), null, 1],
      [10, 4,  1,  2, '500 mg',    1, 'For mild knee pain; max 3/day',   1, 3,    null,                             0, 'none',        0, 'daily',        null,    null, dAgo(30), null, 1],
      [11, 5,  11, 2, '40 mg',     1, 'Before breakfast',                0, null, null,                             0, 'none',        0, 'daily',        null,    null, dAgo(45), null, 1],
      [12, 6,  6,  2, '20 mg',     1, 'Before breakfast',                0, null, null,                             0, 'none',        0, 'daily',        null,    null, dAgo(55), null, 1],
      [13, 6,  2,  2, '500 mg',    1, 'After food',                      0, null, 'Hold if blood sugar < 70 mg/dL', 0, 'blood_sugar', 0, 'daily',        null,    null, dAgo(55), null, 1],
      [14, 7,  10, 5, '500 mcg',   1, 'Alternate days',                  0, null, null,                             0, 'none',        0, 'interval',     null,    2,    dAgo(44), null, 1],
      [15, 8,  3,  2, '5 mg',      1, null,                              0, null, 'Hold if systolic BP < 100',      0, 'bp',          0, 'daily',        null,    null, dAgo(50), null, 1],
      [16, 9,  4,  2, '10 mg',     1, 'At bedtime',                      0, null, null,                             0, 'none',        0, 'daily',        null,    null, dAgo(50), null, 1],
      [17, 10, 8,  5, '50 mg',     1, null,                              0, null, null,                             0, 'none',        0, 'daily',        null,    null, dAgo(48), null, 1],
      [18, 11, 11, 5, '40 mg',     1, 'Before breakfast',                0, null, null,                             0, 'none',        0, 'daily',        null,    null, dAgo(42), null, 1],
      [19, 11, 13, 5, '60000 IU',  1, 'Mon / Thu bone support',          0, null, null,                             0, 'none',        0, 'days_of_week', '1,4',   null, dAgo(42), null, 1],
      [20, 12, 2,  2, '500 mg',    1, 'After food',                      0, null, 'Hold if blood sugar < 70 mg/dL', 0, 'blood_sugar', 0, 'daily',        null,    null, dAgo(40), null, 1],
      [21, 12, 14, 2, '10 units',  1, 'Subcutaneous before dinner',      0, null, 'Hold if blood sugar < 90 mg/dL', 1, 'blood_sugar', 1, 'daily',        null,    null, dAgo(35), null, 1],
      // Past / stopped prescriptions for history + Renew button
      [22, 5,  1,  2, '500 mg',    1, 'Short post-sprain pain course',   0, null, null,                             0, 'none',        0, 'daily',        null,    null, dAgo(45), dAgo(32), 0],
      [23, 1,  10, 5, '500 mcg',   1, 'Completed 30-day B12 boost',      0, null, null,                             0, 'none',        0, 'daily',        null,    null, dAgo(58), dAgo(28), 0],
    ];
    await conn.query(
      `INSERT INTO prescriptions
         (id, resident_id, medicine_id, doctor_id, dosage, quantity_per_dose, instructions,
          is_prn, max_daily_doses, hold_rule, is_high_alert, pre_dose_vital_type, requires_witness,
          frequency_type, days_of_week, interval_days, start_date, end_date, is_active, created_at)
       VALUES ?`,
      [prescriptions.map((p) => [...p, fmtDateTime(addDays(today, -58))])]);

    // 6. Schedules
    const schedSpec = [
      [1,  ['08:00:00', '20:00:00']],
      [2,  ['08:00:00']],
      [4,  ['09:00:00']],
      [5,  ['21:00:00']],
      [6,  ['06:30:00']],
      [7,  ['13:00:00']],
      [8,  ['09:00:00']],
      [9,  ['08:00:00']],
      [11, ['07:30:00']],
      [12, ['07:30:00']],
      [13, ['08:00:00', '20:00:00']],
      [14, ['09:00:00']],
      [15, ['08:00:00']],
      [16, ['21:00:00']],
      [17, ['08:00:00']],
      [18, ['07:30:00']],
      [19, ['09:00:00']],
      [20, ['08:00:00', '20:00:00']],
      [21, ['19:30:00']],
      [22, ['08:00:00', '20:00:00']],
      [23, ['09:00:00']],
    ];
    const schedules = [];
    let schedId = 1;
    const prescMap = new Map(prescriptions.map((p) => [p[0], p]));
    const residentCaregiverMap = new Map(residents.map((r) => [r[0], r[12]]));
    for (const [prescId, times] of schedSpec) {
      for (const t of times) {
        schedules.push([schedId++, prescId, t, 1]);
      }
    }
    await conn.query('INSERT INTO schedules (id, prescription_id, time_of_day, is_active) VALUES ?', [schedules]);

    // 7. Generate ~56 days of realistic dose_logs up to TODAY
    const missedReasons = [
      'Resident refused',
      'Resident asleep',
      'Fasting / NPO for blood test',
      'Resident unwell',
      'Not given in time',
    ];
    const doseRows = [];
    const curHour = now.getHours();
    const curMin = now.getMinutes();

    for (let dayOffset = -56; dayOffset <= 0; dayOffset += 1) {
      const dayDate = addDays(today, dayOffset);
      const dayStr = fmtDate(dayDate);
      const weekday = dayDate.getDay(); // 0..6

      for (const [sId, prescId, timeStr] of schedules) {
        const p = prescMap.get(prescId);
        const startStr = p[16];
        const endStr = p[17];
        if (dayStr < startStr) continue;
        if (endStr && dayStr > endStr) continue;

        const freqType = p[13];
        if (freqType === 'days_of_week') {
          const allowed = String(p[14]).split(',').map(Number);
          if (!allowed.includes(weekday)) continue;
        } else if (freqType === 'interval') {
          const startDateObj = new Date(`${startStr}T00:00:00`);
          const diffDays = Math.round((dayDate - startDateObj) / 86400000);
          if (diffDays % p[15] !== 0) continue;
        }

        const [hh, mm] = timeStr.split(':').map(Number);
        const schedDt = new Date(dayDate);
        schedDt.setHours(hh, mm, 0, 0);
        const cgId = residentCaregiverMap.get(p[1]) || 3;
        const requiresWitness = p[12] === 1;
        const hasSafetyCheck = p[10] === 1 || p[11] !== 'none' || requiresWitness;
        const witnessName = requiresWitness ? (cgId === 6 ? 'Suresh Kumar' : 'Priya Nair') : null;
        const pickVerifiedMethod = () => {
          const v = rand();
          if (hasSafetyCheck) return v < 0.55 ? 'qr_scan' : 'five_rights';
          if (v < 0.45) return 'qr_scan';
          if (v < 0.65) return 'manual_code';
          if (v < 0.8) return 'five_rights';
          return 'none';
        };

        if (dayOffset === 0) {
          // Today: leave upcoming / near-now slots pending so caregivers can test Given/Not-Given/Batch-Give!
          const schedMins = hh * 60 + mm;
          const nowMins = curHour * 60 + curMin;
          if (schedMins >= nowMins - 20) {
            doseRows.push([sId, null, fmtDateTime(schedDt), 'pending', null, null, null, 'none', null]);
          } else {
            // Earlier morning slot today
            const r = rand();
            if (r < 0.88) {
              const givenDt = new Date(schedDt.getTime() + Math.floor(rand() * 14 + 2) * 60000);
              doseRows.push([sId, null, fmtDateTime(schedDt), 'given', fmtDateTime(givenDt), cgId, null, pickVerifiedMethod(), witnessName]);
            } else {
              doseRows.push([sId, null, fmtDateTime(schedDt), 'missed', null, cgId, missedReasons[Math.floor(rand() * missedReasons.length)], 'none', null]);
            }
          }
          continue;
        }

        // Past days: slightly higher miss rate for early 06:30 doses so time-window analytics looks authentic
        const missProb = hh < 7 ? 0.14 : hh >= 20 ? 0.08 : 0.06;
        const r = rand();
        if (r < missProb) {
          const note = missedReasons[Math.floor(rand() * missedReasons.length)];
          const by = note === 'Not given in time' ? null : cgId;
          doseRows.push([sId, null, fmtDateTime(schedDt), 'missed', null, by, note, 'none', null]);
        } else if (p[9] && r < missProb + 0.03) {
          const holdNote = p[11] === 'bp'
            ? 'Held: pre-dose systolic BP 94 mmHg (< 100)'
            : 'Held: pre-dose blood sugar 66 mg/dL (< 70)';
          doseRows.push([sId, null, fmtDateTime(schedDt), 'held', null, cgId, holdNote, 'five_rights', witnessName]);
        } else {
          // 12% of given doses logged 16-24 min late (so DoseHistory "Late" badge appears naturally!)
          const delayMin = rand() < 0.12 ? Math.floor(16 + rand() * 9) : Math.floor(1 + rand() * 13);
          const givenDt = new Date(schedDt.getTime() + delayMin * 60000);
          doseRows.push([sId, null, fmtDateTime(schedDt), 'given', fmtDateTime(givenDt), cgId, null, pickVerifiedMethod(), witnessName]);
        }
      }
    }

    // Add a few PRN ad-hoc doses across the past 30 days
    for (const dBack of [27, 21, 14, 9, 3]) {
      const dt = addDays(today, -dBack);
      dt.setHours(15, 20, 0, 0);
      doseRows.push([null, 3, fmtDateTime(dt), 'given', fmtDateTime(dt), 3, 'Mild evening fever', 'qr_scan', null]);
    }
    for (const dBack of [25, 16, 6]) {
      const dt = addDays(today, -dBack);
      dt.setHours(11, 10, 0, 0);
      doseRows.push([null, 10, fmtDateTime(dt), 'given', fmtDateTime(dt), 3, 'Post-walk knee discomfort', 'five_rights', null]);
    }

    // Chunk insert dose_logs
    for (let i = 0; i < doseRows.length; i += 250) {
      await conn.query(
        'INSERT INTO dose_logs (schedule_id, prescription_id, scheduled_at, status, given_at, given_by, note, verified_method, witness_name) VALUES ?',
        [doseRows.slice(i, i + 250)]);
    }

    // 8. Resident Vitals (~10 readings per resident over 54 days for rich VitalsChart trends!)
    const vitalProfiles = {
      1:  { sys: 126, dia: 80, sugar: 122, temp: 36.7, pulse: 74, spo2: 98 },
      2:  { sys: 142, dia: 90, sugar: 134, temp: 36.8, pulse: 78, spo2: 97 }, // Mildly high BP latest
      3:  { sys: 120, dia: 76, sugar: 102, temp: 36.6, pulse: 70, spo2: 98 },
      4:  { sys: 132, dia: 84, sugar: 108, temp: 36.7, pulse: 72, spo2: 98 },
      5:  { sys: 124, dia: 78, sugar: 112, temp: 36.8, pulse: 75, spo2: 97 },
      6:  { sys: 128, dia: 82, sugar: 138, temp: 36.7, pulse: 76, spo2: 98 },
      7:  { sys: 118, dia: 74, sugar: 98,  temp: 36.5, pulse: 68, spo2: 96 },
      8:  { sys: 136, dia: 86, sugar: 114, temp: 36.6, pulse: 74, spo2: 98 },
      9:  { sys: 124, dia: 78, sugar: 106, temp: 36.7, pulse: 71, spo2: 98 },
      10: { sys: 130, dia: 82, sugar: 116, temp: 36.7, pulse: 73, spo2: 97 },
      11: { sys: 134, dia: 84, sugar: 110, temp: 38.1, pulse: 88, spo2: 92 }, // Abnormal latest SpO2 & fever
      12: { sys: 128, dia: 80, sugar: 208, temp: 36.8, pulse: 79, spo2: 97 }, // Elevated latest sugar
    };
    const vitalRows = [];
    for (let resId = 1; resId <= 12; resId += 1) {
      const baseV = vitalProfiles[resId];
      const cgId = residentCaregiverMap.get(resId) || 3;
      const offsets = [-42, -36, -31, -27, -23, -19, -15, -11, -8, -5, -3, -1];
      offsets.forEach((off, idx) => {
        const dt = addDays(today, off);
        dt.setHours(8 + (idx % 3), 15 + (resId % 4) * 10, 0, 0);
        const isLast = idx === offsets.length - 1;
        const sys = Math.round(baseV.sys + (isLast ? 0 : (rand() - 0.5) * 10));
        const dia = Math.round(baseV.dia + (isLast ? 0 : (rand() - 0.5) * 6));
        const sugar = Math.round(baseV.sugar + (isLast ? 0 : (rand() - 0.5) * 18));
        const temp = Math.round((baseV.temp + (isLast ? 0 : (rand() - 0.5) * 0.4)) * 10) / 10;
        const pulse = Math.round(baseV.pulse + (isLast ? 0 : (rand() - 0.5) * 8));
        const spo2 = Math.min(100, Math.round(baseV.spo2 + (isLast ? 0 : (rand() - 0.3) * 2)));
        const recBy = idx % 3 === 0 ? 2 : cgId;
        const note = isLast && resId === 11
          ? 'Mild evening fever and low SpO2; notified doctor.'
          : isLast && resId === 2
            ? 'Slightly elevated morning BP; recheck after rest.'
            : idx % 2 === 0 ? 'Routine morning check; stable.' : null;
        vitalRows.push([resId, recBy, fmtDateTime(dt), sys, dia, sugar, temp, pulse, spo2, note]);
      });
    }
    await conn.query(
      `INSERT INTO resident_vitals
         (resident_id, recorded_by, recorded_at, systolic_bp, diastolic_bp, blood_sugar, temperature_c, pulse_bpm, spo2_pct, notes)
       VALUES ?`,
      [vitalRows]);

    // 9. Health Reports (2-3 clinical updates per resident over past 55 days)
    const reportNotes = [
      [1,  2, 'Initial baseline review: glycemic control steady on Metformin 500 mg BID.', dAgo(50)],
      [1,  5, '4-week follow-up: blood sugar readings stable (115–130 mg/dL); continue current regimen.', dAgo(18)],
      [2,  2, 'Cardiology check: continue Aspirin 75 mg and Atorvastatin 10 mg. Monitor BP twice weekly.', dAgo(46)],
      [2,  5, 'Morning BP mildly elevated (142/90). Advise reduced salt intake and repeat BP check.', dAgo(4)],
      [3,  5, 'Thyroid profile within target on Levothyroxine 50 mcg; added weekly Vitamin D3.', dAgo(42)],
      [3,  2, 'Good energy and appetite; continue calcium & vitamin D supplementation.', dAgo(12)],
      [4,  2, 'BP well controlled on Losartan 50 mg daily; cleared for light morning walks.', dAgo(38)],
      [6,  2, 'Reflux symptoms resolved with Omeprazole before breakfast; maintain Metformin.', dAgo(35)],
      [7,  5, 'Mobility assessment completed; vitamin B12 continued on alternate days.', dAgo(29)],
      [8,  2, 'Mild hypertension steady on Amlodipine 5 mg; remind sulfa allergy on file.', dAgo(33)],
      [11, 5, 'Pulmonary check: baseline SpO2 94–96%, continue morning Pantoprazole & hydration.', dAgo(28)],
      [12, 2, 'Initiated evening Insulin Glargine alongside Metformin; monitor bedtime glucose.', dAgo(34)],
    ];
    await conn.query(
      'INSERT INTO health_reports (resident_id, doctor_id, notes, report_date) VALUES ?',
      [reportNotes]);

    // 10. Clinical Incidents (mix of open & resolved across past 45 days)
    const incidents = [
      [5,  3, 'fall',             'medium', 'Minor slip in hallway after rain', 'Slipped near Room 105 doorway; caught balance with rail, no lacerations.', 'Applied ice pack to left knee; doctor examined and prescribed PRN Paracetamol.', 'resolved', fmtDateTime(addDays(today, -31)), fmtDateTime(addDays(today, -30)), 2],
      [3,  3, 'adverse_reaction', 'low',    'Mild itching after topical cream',  'Reported localized itchiness on forearm after afternoon dressing.',         'Washed area cleanly; switched to plain moisturizer.',                          'resolved', fmtDateTime(addDays(today, -20)), fmtDateTime(addDays(today, -19)), 5],
      [7,  4, 'symptom',          'medium', 'Mild dizziness after morning walk', 'Felt briefly lightheaded returning to Room 202. Seated and hydrated.',        'Vitals checked (BP normal); advised rest and notified Dr. Mehta.',             'open',     fmtDateTime(addDays(today, -2)),  null, null],
      [11, 6, 'symptom',          'high',   'Low SpO2 (92%) and mild fever',     'Evening temperature 38.1°C with mild shortness of breath at rest.',          'Propped up comfortably, hydrated, and flagged for urgent doctor review.',      'open',     fmtDateTime(addDays(today, -1)),  null, null],
      [12, 6, 'hospital_visit',   'medium', 'Outpatient ophthalmology checkup',  'Scheduled quarterly diabetic retinal screening at St. Martha clinic.',       'Escorted by staff; returned safely with normal findings.',                     'resolved', fmtDateTime(addDays(today, -11)), fmtDateTime(addDays(today, -11)), 2],
    ];
    await conn.query(
      `INSERT INTO resident_incidents
         (resident_id, reported_by, incident_type, severity, title, description, action_taken, status, occurred_at, resolved_at, resolved_by)
       VALUES ?`,
      [incidents]);

    // 11. Shift Handoff Notes (past 30 days up to today)
    const shiftNotes = [
      [3,    3, 'morning',   'Savitri Bai preferred Calcium after lunch; reminded afternoon shift.',                 fmtDateTime(addDays(today, -18))],
      [null, 1, 'morning',   'Aspirin 75 mg stock running low; vendor purchase order raised.',                       fmtDateTime(addDays(today, -12))],
      [6,    4, 'afternoon', 'Abdul Rahman prefers crushed tablet mixed with warm water; swallowed comfortably.',    fmtDateTime(addDays(today, -9))],
      [1,    3, 'night',     'Lakshmi Devi slept well; fasting blood sugar check scheduled for 07:00.',              fmtDateTime(addDays(today, -5))],
      [2,    3, 'morning',   'Ramesh Iyer BP was 142/90 this morning; doctor notified for review.',                 fmtDateTime(addDays(today, -4))],
      [11,   6, 'night',     'Narayan Hegde had mild cough and 38.1°C fever; monitor SpO2 every 4 hours.',           fmtDateTime(addDays(today, -1))],
      [null, 1, 'morning',   'Calcium + Vitamin D3 expires within 2 weeks; prioritize current lot LOT-009-A.',       fmtDateTime(today)],
    ];
    await conn.query(
      'INSERT INTO shift_notes (resident_id, author_id, shift, note, created_at) VALUES ?',
      [shiftNotes]);

    // 12. Temporary Shift Cover (Suresh covering Meenakshi for today + tomorrow so cover tags demo cleanly)
    await conn.query(
      `INSERT INTO caregiver_covers (primary_caregiver_id, cover_caregiver_id, start_date, end_date, note, is_active, created_by)
       VALUES (6, 4, CURDATE(), DATE_ADD(CURDATE(), INTERVAL 2 DAY), 'Covering Room 301-302 daytime rounds', 1, 1)`);

    // 13. WhatsApp Alert Logs (sample history across statuses for Alerts page)
    const [sampleDoses] = await conn.query(
      `SELECT d.id, r.caregiver_id, u.whatsapp_number, d.scheduled_at
         FROM dose_logs d
         JOIN schedules s ON s.id = d.schedule_id
         JOIN prescriptions p ON p.id = s.prescription_id
         JOIN residents r ON r.id = p.resident_id
         JOIN users u ON u.id = r.caregiver_id
        WHERE u.whatsapp_opt_in = 1
        ORDER BY d.scheduled_at DESC
        LIMIT 24`);
    const alertStatuses = ['delivered', 'delivered', 'sent', 'delivered', 'failed', 'sent', 'delivered', 'queued', 'delivered', 'sent'];
    if (sampleDoses.length) {
      const alertRows = sampleDoses.map((d, idx) => {
        const st = alertStatuses[idx % alertStatuses.length];
        return [
          d.id,
          d.caregiver_id,
          d.whatsapp_number || '+919342003250',
          st,
          st === 'delivered' || st === 'sent' ? `wamid.demo.${d.id}` : null,
          st === 'failed' ? 3 : st === 'queued' ? 0 : 1,
          st === 'failed' ? '(#131026) Recipient phone not registered on WhatsApp sandbox' : null,
          null,
          st === 'delivered' || st === 'sent' ? d.scheduled_at : null,
          st === 'delivered' ? d.scheduled_at : null,
          d.scheduled_at,
        ];
      });
      await conn.query(
        `INSERT INTO alert_logs
           (dose_id, caregiver_id, recipient_number, status, provider_message_id, attempts, last_error, next_attempt_at, sent_at, delivered_at, created_at)
         VALUES ?`,
        [alertRows]);
    }

    await conn.commit();

    console.log('Seeded rich 60-day dataset successfully:');
    console.log({
      users: users.length,
      residents: residents.length,
      medicines: medicines.length,
      batches: batches.length,
      prescriptions: prescriptions.length,
      schedules: schedules.length,
      dose_logs: doseRows.length,
      vitals: vitalRows.length,
      health_reports: reportNotes.length,
      incidents: incidents.length,
      shift_notes: shiftNotes.length,
      alert_logs: sampleDoses.length,
      family_tokens: [
        { resident: 'Lakshmi Devi', url: `/family/${token1}` },
        { resident: 'Ramesh Iyer',  url: `/family/${token2}` },
      ],
    });
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
