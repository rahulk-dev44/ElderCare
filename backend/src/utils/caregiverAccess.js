// Caregiver access helper: supports both primary caregiver assignment and active shift cover.

async function canCaregiverAccessResident(conn, residentCaregiverId, userId) {
  if (!residentCaregiverId) return false;
  if (Number(residentCaregiverId) === Number(userId)) return true;
  const [rows] = await conn.query(
    `SELECT id FROM caregiver_covers
      WHERE primary_caregiver_id = ? AND cover_caregiver_id = ?
        AND is_active = 1 AND CURDATE() BETWEEN start_date AND end_date
      LIMIT 1`,
    [residentCaregiverId, userId]);
  return rows.length > 0;
}

// SQL predicate matching residents assigned to :caregiverId OR covered by :caregiverId today.
// Expects two placeholder bindings: [caregiverId, caregiverId].
const CAREGIVER_ACCESS_SQL = `
  (r.caregiver_id = ? OR EXISTS (
    SELECT 1 FROM caregiver_covers cc
     WHERE cc.primary_caregiver_id = r.caregiver_id
       AND cc.cover_caregiver_id = ?
       AND cc.is_active = 1
       AND CURDATE() BETWEEN cc.start_date AND cc.end_date
  ))`;

module.exports = { canCaregiverAccessResident, CAREGIVER_ACCESS_SQL };
