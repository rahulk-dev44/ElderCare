// FEFO (First-Expired, First-Out) batch inventory helper.
// Keeps medicines.stock and medicines.expiry_date synchronized with medicine_batches.

async function syncMedicineFromBatches(conn, medicineId) {
  const [[sumRow]] = await conn.query(
    `SELECT COALESCE(SUM(quantity), 0) AS total_stock,
            MIN(CASE WHEN quantity > 0 THEN expiry_date ELSE NULL END) AS earliest_expiry
       FROM medicine_batches
      WHERE medicine_id = ? AND is_active = 1`,
    [medicineId]);

  const totalStock = Number(sumRow.total_stock || 0);
  if (sumRow.earliest_expiry) {
    await conn.query(
      'UPDATE medicines SET stock = ?, expiry_date = ? WHERE id = ?',
      [totalStock, sumRow.earliest_expiry, medicineId]);
  } else {
    await conn.query('UPDATE medicines SET stock = ? WHERE id = ?', [totalStock, medicineId]);
  }
  return totalStock;
}

// Deducts `qty` units from active batches in FEFO order (earliest expiry first).
// Only uses non-expired batches (expiry_date IS NULL OR expiry_date >= CURDATE()).
async function deductFefoBatches(conn, medicineId, qty) {
  const [batches] = await conn.query(
    `SELECT id, batch_number, quantity, expiry_date
       FROM medicine_batches
      WHERE medicine_id = ? AND is_active = 1 AND quantity > 0
        AND (expiry_date IS NULL OR expiry_date >= CURDATE())
      ORDER BY (expiry_date IS NULL) ASC, expiry_date ASC, id ASC
      FOR UPDATE`,
    [medicineId]);

  if (batches.length === 0) {
    // Fallback if a medicine has no batch rows yet (legacy row): deduct directly from medicines.stock
    const [[med]] = await conn.query('SELECT stock FROM medicines WHERE id = ? FOR UPDATE', [medicineId]);
    const next = Math.max(0, Number(med.stock) - qty);
    await conn.query('UPDATE medicines SET stock = ? WHERE id = ?', [next, medicineId]);
    return { newStock: next, usedBatches: [] };
  }

  let remaining = qty;
  const usedBatches = [];
  for (const b of batches) {
    if (remaining <= 0) break;
    const take = Math.min(remaining, b.quantity);
    await conn.query('UPDATE medicine_batches SET quantity = quantity - ? WHERE id = ?', [take, b.id]);
    usedBatches.push({ batch_number: b.batch_number, taken: take });
    remaining -= take;
  }

  if (remaining > 0) {
    return { insufficientNonExpired: true };
  }

  const newStock = await syncMedicineFromBatches(conn, medicineId);
  return { newStock, usedBatches };
}

// Restores `qty` units (e.g., on dose undo) back into the earliest active non-expired batch.
async function restoreBatchStock(conn, medicineId, qty) {
  const [batches] = await conn.query(
    `SELECT id FROM medicine_batches
      WHERE medicine_id = ? AND is_active = 1
        AND (expiry_date IS NULL OR expiry_date >= CURDATE())
      ORDER BY (expiry_date IS NULL) ASC, expiry_date ASC, id ASC
      LIMIT 1 FOR UPDATE`,
    [medicineId]);

  if (batches.length) {
    await conn.query('UPDATE medicine_batches SET quantity = quantity + ? WHERE id = ?', [qty, batches[0].id]);
    return syncMedicineFromBatches(conn, medicineId);
  }

  const [[med]] = await conn.query('SELECT stock, expiry_date FROM medicines WHERE id = ? FOR UPDATE', [medicineId]);
  await conn.query(
    'INSERT INTO medicine_batches (medicine_id, batch_number, quantity, expiry_date, received_at) VALUES (?, ?, ?, ?, CURDATE())',
    [medicineId, `UNDO-${Date.now().toString().slice(-4)}`, qty, med.expiry_date]);
  return syncMedicineFromBatches(conn, medicineId);
}

module.exports = { syncMedicineFromBatches, deductFefoBatches, restoreBatchStock };
