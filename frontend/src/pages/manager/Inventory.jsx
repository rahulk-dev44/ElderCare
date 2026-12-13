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
const VALID_FILTERS = new Set(['all', 'low', 'expiring', 'inactive']);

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
    inactive: (meds || []).filter((m) => !m.is_active).length,
  };

  const shown = (meds || []).filter((m) => {
    if (search.trim() && !m.name.toLowerCase().includes(search.trim().toLowerCase())) return false;
    if (filter === 'inactive') return !m.is_active;
    if (!m.is_active) return false;
    if (filter === 'low') return m.is_low_stock;
    if (filter === 'expiring') return !!expiryState(m);
    return true;
  });

  return (
    <section>
      <div className="page-head">
        <h2>{t('Medicines')}</h2>
        {!adding && <button className="btn btn-primary btn-small" onClick={() => setAdding(true)}>+ Add</button>}
      </div>

      {adding && <MedicineForm submitLabel="Add medicine" onCancel={() => setAdding(false)}
        onSubmit={async (payload) => {
          await api.post('/medicines', payload);
          toast(`${payload.name} was added`);
          setAdding(false);
          load();
        }} />}

      {meds && (counts.low > 0 || counts.expiring > 0) && (
        <div className="warn-box">
          {counts.low > 0 && <div>{counts.low} {counts.low === 1 ? 'medicine is' : 'medicines are'} low on stock</div>}
          {counts.expiring > 0 && <div>{counts.expiring} expired or expiring within 30 days</div>}
        </div>
      )}

      <input className="search" type="search" placeholder={t('Search medicines')} value={search}
             onChange={(e) => setSearch(e.target.value)} aria-label={t('Search medicines')} />

      <div className="filters">
        {[['all', 'All'], ['low', 'Low stock'], ['expiring', 'Expiring'], ['inactive', 'Inactive']].map(([value, label]) => (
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
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [restocking, setRestocking] = useState(false);
  const [qty, setQty] = useState('');
  const [busy, setBusy] = useState(false);
  const exp = expiryState(med);

  async function restock(amount) {
    setBusy(true);
    try {
      const res = await api.post(`/medicines/${med.id}/restock`, { quantity: Number(amount) });
      toast(`${med.name}: stock is now ${res.data.stock}`);
      setRestocking(false);
      setQty('');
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

      {restocking ? (
        <>
          <div className="restock-row">
            <input type="number" inputMode="numeric" min={1} max={100000} value={qty} placeholder="How many?"
                   onChange={(e) => setQty(e.target.value)} aria-label={`Quantity to add to ${med.name}`} />
            <button className="btn btn-primary btn-small" disabled={busy || !qty} onClick={() => restock(qty)}>Add stock</button>
            <button className="btn btn-ghost btn-small" onClick={() => { setRestocking(false); setQty(''); }}>Cancel</button>
          </div>
          <div className="quick">
            {[10, 30, 50, 100].map((n) => (
              <button key={n} className="chip" disabled={busy} onClick={() => restock(n)}>+{n}</button>
            ))}
          </div>
        </>
      ) : (
        <div className="row-actions">
          {med.is_active && <button className="btn btn-primary btn-small" onClick={() => setRestocking(true)}>Restock</button>}
          <button className="btn btn-outline btn-small" onClick={() => setEditing(true)}>Edit</button>
          {med.is_active
            ? <button className="btn btn-danger btn-small" onClick={() => setActive(false)}>Deactivate</button>
            : <button className="btn btn-outline btn-small" onClick={() => setActive(true)}>Reactivate</button>}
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
