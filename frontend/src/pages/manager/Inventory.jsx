import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api, { errorMessage } from '../../api';
import Loading from '../../components/Loading';
import { useToast } from '../../components/Toast';
import { useLanguage } from '../../language';
import '../people.css';
import '../medicine.css';

const todayStr = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD
const FILTER_ALIASES = { low_stock: 'low', expiring_soon: 'expiring' };
const VALID_FILTERS = new Set(['all', 'low', 'expiring', 'supply', 'inactive']);

function normalizeFilter(raw) {
  const mapped = FILTER_ALIASES[raw] || raw;
  return VALID_FILTERS.has(mapped) ? mapped : 'all';
}

// 'expired' | 'soon' | null
function expiryState(m) {
  if (!m.expiry_date) return null;
  if (m.expiry_date < todayStr()) return 'expired';
  return m.expires_soon ? 'soon' : null;
}

// Manager: medicine inventory. List, search, filter, add, edit, restock, deactivate.
export default function Inventory() {
  const { t } = useLanguage();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const filter = normalizeFilter(searchParams.get('filter'));
  const [meds, setMeds] = useState(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);

  function changeFilter(next) {
    if (next === 'all') setSearchParams({}, { replace: true });
    else setSearchParams({ filter: next }, { replace: true });
  }

  const load = useCallback(async () => {
    try {
      const res = await api.get('/medicines', { params: { include_inactive: true } });
      setMeds(res.data);
      setError('');
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const active = (meds || []).filter((m) => m.is_active);
  const counts = {
    all: active.length,
    low: active.filter((m) => m.is_low_stock).length,
    expiring: active.filter((m) => expiryState(m)).length,
    supply: active.filter((m) => m.daily_usage > 0 && m.days_left <= 7).length,
    inactive: (meds || []).filter((m) => !m.is_active).length,
  };

  const shown = (meds || []).filter((m) => {
    if (search.trim() && !m.name.toLowerCase().includes(search.trim().toLowerCase())) return false;
    if (filter === 'inactive') return !m.is_active;
    if (!m.is_active) return false;
    if (filter === 'low') return m.is_low_stock;
    if (filter === 'expiring') return !!expiryState(m);
    if (filter === 'supply') return m.daily_usage > 0 && m.days_left <= 7;
    return true;
  });

  const reorderItems = active.filter(
    (m) => m.is_low_stock || (m.daily_usage > 0 && m.days_left <= 7)
  );

  function downloadRestockCsv() {
    const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [[
      'Medicine', 'Unit', 'Current Stock', 'Low Stock Limit', 'Daily Usage', 'Days Left', 'Suggested Order Qty',
    ].map(csvCell).join(',')];
    for (const m of reorderItems) {
      const target = Math.max(m.low_stock_limit * 3, m.daily_usage * 30, 30);
      const suggested = Math.max(target - m.stock, 10);
      lines.push([
        m.name, m.unit, m.stock, m.low_stock_limit, m.daily_usage,
        m.days_left !== null ? m.days_left : '', suggested,
      ].map(csvCell).join(','));
    }
    const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `restock-order-${todayStr()}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
    toast(t('Restock order exported'));
  }

  return (
    <section>
      <div className="page-head">
        <h2>{t('Medicines')}</h2>
        <div style={{ display: 'flex', gap: '0.4rem' }}>
          {reorderItems.length > 0 && (
            <button className="btn btn-outline btn-small" onClick={downloadRestockCsv}>
              {t('Restock CSV ({count})', { count: reorderItems.length })}
            </button>
          )}
          {!adding && <button className="btn btn-primary btn-small" onClick={() => setAdding(true)}>+ Add</button>}
        </div>
      </div>

      {adding && <MedicineForm submitLabel="Add medicine" onCancel={() => setAdding(false)}
        onSubmit={async (payload) => {
          await api.post('/medicines', payload);
          toast(`${payload.name} was added`);
          setAdding(false);
          load();
        }} />}

      {meds && (counts.low > 0 || counts.expiring > 0 || counts.supply > 0) && (
        <div className="warn-box">
          {counts.low > 0 && <div>{counts.low} {counts.low === 1 ? 'medicine is' : 'medicines are'} low on stock</div>}
          {counts.supply > 0 && <div>{counts.supply} {counts.supply === 1 ? 'medicine has' : 'medicines have'} ≤7 days of scheduled supply left</div>}
          {counts.expiring > 0 && <div>{counts.expiring} expired or expiring within 30 days</div>}
        </div>
      )}

      <input className="search" type="search" placeholder={t('Search medicines')} value={search}
             onChange={(e) => setSearch(e.target.value)} aria-label={t('Search medicines')} />

      <div className="filters">
        {[['all', 'All'], ['low', 'Low stock'], ['supply', '≤7d supply'], ['expiring', 'Expiring'], ['inactive', 'Inactive']].map(([value, label]) => (
          <button key={value} className={`chip ${filter === value ? 'chip-on' : ''}`} onClick={() => changeFilter(value)}>
            {label} {counts[value]}
          </button>
        ))}
      </div>

      {error && <div className="error-box" role="alert">{error}</div>}
      {meds === null && !error && <Loading />}
      {meds && shown.length === 0 && <div className="empty"><p className="muted">No medicines to show.</p></div>}

      {shown.map((m) => <MedicineCard key={m.id} med={m} onChanged={load} />)}
    </section>
  );
}

function MedicineCard({ med, onChanged }) {
  const { t } = useLanguage();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [restocking, setRestocking] = useState(false);
  const [adjusting, setAdjusting] = useState(false);
  const [showLogs, setShowLogs] = useState(false);
  const [showBatches, setShowBatches] = useState(false);
  const [logs, setLogs] = useState(null);
  const [batches, setBatches] = useState(null);
  const [qty, setQty] = useState('');
  const [batchNo, setBatchNo] = useState('');
  const [batchExp, setBatchExp] = useState('');
  const [adjDelta, setAdjDelta] = useState('');
  const [adjNote, setAdjNote] = useState('');
  const [busy, setBusy] = useState(false);
  const exp = expiryState(med);

  async function toggleLogs() {
    if (showLogs) { setShowLogs(false); return; }
    setShowLogs(true);
    try {
      const res = await api.get(`/medicines/${med.id}/stock-logs`);
      setLogs(res.data);
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  }

  async function toggleBatches() {
    if (showBatches) { setShowBatches(false); return; }
    setShowBatches(true);
    try {
      const res = await api.get(`/medicines/${med.id}/batches`);
      setBatches(res.data);
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  }

  async function discardBatch(b) {
    if (!window.confirm(t('Discard {qty} units from batch {lot}?', { qty: b.quantity, lot: b.batch_number }))) return;
    try {
      await api.post(`/medicines/${med.id}/batches/${b.id}/discard`, { note: b.is_expired ? 'Expired batch discarded' : 'Batch discarded' });
      toast(t('Batch discarded'));
      setBatches((await api.get(`/medicines/${med.id}/batches`)).data);
      if (showLogs) setLogs((await api.get(`/medicines/${med.id}/stock-logs`)).data);
      onChanged();
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  }

  async function restock(amount) {
    setBusy(true);
    try {
      const res = await api.post(`/medicines/${med.id}/restock`, {
        quantity: Number(amount),
        ...(batchNo.trim() ? { batch_number: batchNo.trim() } : {}),
        ...(batchExp ? { expiry_date: batchExp } : {}),
      });
      toast(`${med.name}: stock is now ${res.data.stock}`);
      setRestocking(false);
      setQty(''); setBatchNo(''); setBatchExp('');
      if (showLogs) setLogs((await api.get(`/medicines/${med.id}/stock-logs`)).data);
      if (showBatches) setBatches((await api.get(`/medicines/${med.id}/batches`)).data);
      onChanged();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function adjust(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.post(`/medicines/${med.id}/adjust`, { delta: Number(adjDelta), note: adjNote.trim() });
      toast(`${med.name}: stock adjusted to ${res.data.stock}`);
      setAdjusting(false);
      setAdjDelta('');
      setAdjNote('');
      if (showLogs) setLogs((await api.get(`/medicines/${med.id}/stock-logs`)).data);
      onChanged();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function setActive(active) {
    if (!active && !window.confirm(`Deactivate ${med.name}? It will no longer be offered when prescribing.`)) return;
    try {
      await api.patch(`/medicines/${med.id}`, { is_active: active });
      toast(`${med.name} was ${active ? 'reactivated' : 'deactivated'}`);
      onChanged();
    } catch (err) {
      toast(errorMessage(err), 'error'); // e.g. still used in active prescriptions
    }
  }

  if (editing) {
    return (
      <MedicineForm initial={med} submitLabel="Save changes" onCancel={() => setEditing(false)}
        onSubmit={async (payload) => {
          await api.patch(`/medicines/${med.id}`, payload);
          toast('Medicine updated');
          setEditing(false);
          onChanged();
        }} />
    );
  }

  const out = med.stock === 0;
  return (
    <article className="card" style={med.is_active ? undefined : { opacity: 0.7 }}>
      <div className="card-top">
        <h3>{med.name}</h3>
        <div style={{ textAlign: 'right' }}>
          {!med.is_active && <span className="tag tag-muted">Inactive</span>}
          {med.is_active && out && <span className="tag tag-bad">Out of stock</span>}
          {med.is_active && !out && med.is_low_stock && <span className="tag tag-warn">Low stock</span>}
          {med.is_active && exp === 'expired' && <span className="tag tag-bad">Expired</span>}
          {med.is_active && exp === 'soon' && <span className="tag tag-warn">Expires soon</span>}
        </div>
      </div>

      <p className="stock-line">
        <span className={`stock-num ${out ? 'out' : med.is_low_stock ? 'low' : ''}`}>{med.stock}</span>
        <span className="stock-unit">{med.unit}s in stock</span>
      </p>
      <p className="muted small">
        Alert at {med.low_stock_limit} or less
        {med.expiry_date ? ` \u00b7 Expires ${med.expiry_date}` : ' \u00b7 No expiry date'}
      </p>
      {med.daily_usage > 0 && (
        <p className="muted small" style={{ marginTop: '0.2rem' }}>
          <span className={`tag ${med.days_left <= 3 ? 'tag-bad' : med.days_left <= 7 ? 'tag-warn' : ''}`}>
            ~{med.days_left} {med.days_left === 1 ? 'day' : 'days'} left
          </span>
          {' '}({med.daily_usage} {med.unit}/day scheduled)
        </p>
      )}

      {restocking ? (
        <>
          <div className="two-col" style={{ marginTop: '0.5rem' }}>
            <div>
              <label htmlFor={`lot-${med.id}`} style={{ marginTop: 0 }}>{t('Batch / Lot # (optional)')}</label>
              <input id={`lot-${med.id}`} maxLength={60} placeholder="e.g. LOT-2026-B" value={batchNo} onChange={(e) => setBatchNo(e.target.value)} />
            </div>
            <div>
              <label htmlFor={`lexp-${med.id}`} style={{ marginTop: 0 }}>{t('Batch expiry (optional)')}</label>
              <input id={`lexp-${med.id}`} type="date" value={batchExp} onChange={(e) => setBatchExp(e.target.value)} />
            </div>
          </div>
          <div className="restock-row" style={{ marginTop: '0.5rem' }}>
            <input type="number" inputMode="numeric" min={1} max={100000} value={qty} placeholder="How many?"
                   onChange={(e) => setQty(e.target.value)} aria-label={`Quantity to add to ${med.name}`} />
            <button className="btn btn-primary btn-small" disabled={busy || !qty} onClick={() => restock(qty)}>Add stock</button>
            <button className="btn btn-ghost btn-small" onClick={() => { setRestocking(false); setQty(''); setBatchNo(''); setBatchExp(''); }}>Cancel</button>
          </div>
          <div className="quick">
            {[10, 30, 50, 100].map((n) => (
              <button key={n} className="chip" disabled={busy} onClick={() => restock(n)}>+{n}</button>
            ))}
          </div>
        </>
      ) : adjusting ? (
        <form className="form-card" style={{ marginTop: '0.6rem' }} onSubmit={adjust}>
          <label htmlFor={`adj-d-${med.id}`}>Change (+/- units, e.g. -10)</label>
          <input id={`adj-d-${med.id}`} type="number" value={adjDelta} onChange={(e) => setAdjDelta(e.target.value)} required />
          <label htmlFor={`adj-n-${med.id}`}>Reason (required)</label>
          <input id={`adj-n-${med.id}`} maxLength={255} placeholder="e.g. Expired batch discarded"
                 value={adjNote} onChange={(e) => setAdjNote(e.target.value)} required />
          <div className="row-actions">
            <button type="submit" className="btn btn-primary btn-small" disabled={busy}>Save adjustment</button>
            <button type="button" className="btn btn-ghost btn-small" onClick={() => setAdjusting(false)} disabled={busy}>Cancel</button>
          </div>
        </form>
      ) : (
        <div className="row-actions">
          {med.is_active && <button className="btn btn-primary btn-small" onClick={() => setRestocking(true)}>Restock</button>}
          {med.is_active && <button className="btn btn-outline btn-small" onClick={() => setAdjusting(true)}>Adjust</button>}
          <button className="btn btn-outline btn-small" onClick={toggleBatches}>{showBatches ? t('Hide batches') : t('Batches')}</button>
          <button className="btn btn-outline btn-small" onClick={toggleLogs}>{showLogs ? 'Hide log' : 'Stock log'}</button>
          <button className="btn btn-outline btn-small" onClick={() => setEditing(true)}>Edit</button>
          {med.is_active
            ? <button className="btn btn-danger btn-small" onClick={() => setActive(false)}>Deactivate</button>
            : <button className="btn btn-outline btn-small" onClick={() => setActive(true)}>Reactivate</button>}
        </div>
      )}

      {showBatches && (
        <div className="stock-logs-box">
          <strong>{t('Active batches (FEFO — earliest expiry used first)')}</strong>
          {batches === null && <p className="muted small">{t('Loading batches…')}</p>}
          {batches && batches.length === 0 && <p className="muted small">{t('No active batches in stock.')}</p>}
          {batches && batches.map((b) => (
            <div key={b.id} className="stock-log-row" style={{ alignItems: 'center' }}>
              <span className={`tag ${b.is_expired ? 'tag-bad' : b.expires_soon ? 'tag-warn' : 'tag-good'}`}>
                {b.quantity} {med.unit}
              </span>
              <span style={{ flex: 1 }}>
                <strong>{b.batch_number}</strong>
                <span className="muted small" style={{ display: 'block' }}>
                  {b.expiry_date ? `${t('Expires')} ${b.expiry_date}` : t('No expiry')} · {t('Received')} {b.received_at}
                </span>
              </span>
              <button type="button" className="btn btn-ghost btn-small" onClick={() => discardBatch(b)}>
                {t('Discard')}
              </button>
            </div>
          ))}
        </div>
      )}

      {showLogs && (
        <div className="stock-logs-box">
          {logs === null && <p className="muted small">Loading stock log…</p>}
          {logs && logs.length === 0 && <p className="muted small">No stock changes recorded yet.</p>}
          {logs && logs.map((l) => (
            <div key={l.id} className="stock-log-row">
              <span className={`tag ${l.change_amount > 0 ? 'tag-good' : 'tag-muted'}`}>
                {l.change_amount > 0 ? `+${l.change_amount}` : l.change_amount}
              </span>
              <span style={{ flex: 1 }}>
                <strong>{l.reason.replace('_', ' ')}</strong>
                {l.note ? ` · ${l.note}` : ''}
                <span className="muted small" style={{ display: 'block' }}>
                  {l.user_name} · Bal: {l.balance_after} · {String(l.created_at).slice(0, 16)}
                </span>
              </span>
            </div>
          ))}
        </div>
      )}
    </article>
  );
}

// Add form (no `initial`) and edit form (with `initial`). Stock is only set when adding;
// afterwards it changes through Restock and when caregivers give doses.
function MedicineForm({ initial, onSubmit, onCancel, submitLabel }) {
  const { t } = useLanguage();
  const [name, setName] = useState(initial?.name ?? '');
  const [unit, setUnit] = useState(initial?.unit ?? 'tablet');
  const [stock, setStock] = useState('');
  const [limit, setLimit] = useState(initial?.low_stock_limit ?? 10);
  const [expiry, setExpiry] = useState(initial?.expiry_date ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    const payload = { name: name.trim(), unit: unit.trim(), low_stock_limit: Number(limit), expiry_date: expiry || null };
    if (!initial) payload.stock = Number(stock);
    try {
      await onSubmit(payload);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <form className="form-card" onSubmit={handleSubmit}>
      <h3>{t(initial ? 'Edit medicine' : 'Add medicine')}</h3>

      <label htmlFor="mf-name">Name and strength</label>
      <input id="mf-name" value={name} maxLength={120} placeholder="e.g. Paracetamol 500 mg"
             onChange={(e) => setName(e.target.value)} required />

      <div className="two-col">
        <div>
          <label htmlFor="mf-unit">Unit</label>
          <input id="mf-unit" list="mf-units" value={unit} maxLength={20} onChange={(e) => setUnit(e.target.value)} required />
          <datalist id="mf-units">
            <option value="tablet" /><option value="capsule" /><option value="ml" /><option value="sachet" />
          </datalist>
        </div>
        {!initial && (
          <div>
            <label htmlFor="mf-stock">Stock now</label>
            <input id="mf-stock" type="number" inputMode="numeric" min={0} value={stock}
                   onChange={(e) => setStock(e.target.value)} required />
          </div>
        )}
      </div>

      <label htmlFor="mf-limit">Warn me when stock is this or lower</label>
      <input id="mf-limit" type="number" inputMode="numeric" min={0} value={limit}
             onChange={(e) => setLimit(e.target.value)} required />

      <label htmlFor="mf-exp">Expiry date (optional)</label>
      <input id="mf-exp" type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} />

      {error && <div className="error-box" role="alert">{error}</div>}
      <div className="row-actions">
        <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Saving...' : submitLabel}</button>
        <button className="btn btn-ghost" type="button" onClick={onCancel} disabled={busy}>Cancel</button>
      </div>
    </form>
  );
}
