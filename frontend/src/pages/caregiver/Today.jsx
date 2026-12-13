import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import api, { errorMessage } from '../../api';
import Avatar from '../../components/Avatar';
import Loading from '../../components/Loading';
import DoseCard from '../../components/DoseCard';
import { useAuth } from '../../auth/AuthContext';
import { useToast } from '../../components/Toast';
import { useLanguage } from '../../language';
import { formatTime, medLabel, minutesUntil, parseDbDate, useAutoRefresh } from '../../utils';
import '../people.css';

const POLL_MS = 30000;
const LABEL = { pending: 'Pending', given: 'Given', missed: 'Missed' };

function canUndoDose(dose, userId) {
  if (dose.status === 'given' && dose.given_at) {
    const ageMs = Date.now() - parseDbDate(dose.given_at).getTime();
    return ageMs >= 0 && ageMs <= 5 * 60 * 1000;
  }
  if (dose.status === 'missed' && dose.given_by === userId) {
    return true;
  }
  return false;
}

export default function Today() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const toast = useToast();
  const [doses, setDoses] = useState(null);
  const [prns, setPrns] = useState([]);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [groupBy, setGroupBy] = useState('time'); // 'time' | 'resident'
  const [batchBusyId, setBatchBusyId] = useState(null);
  const [undoBusyId, setUndoBusyId] = useState(null);

  const load = useCallback(async () => {
    try {
      const [dosesRes, prnRes] = await Promise.all([
        api.get('/doses/today'),
        api.get('/doses/prn'),
      ]);
      setDoses(dosesRes.data);
      setPrns(prnRes.data);
      setError('');
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);

  useAutoRefresh(load, POLL_MS);

  const q = search.trim().toLowerCase();
  const matchesQuery = (residentName, medicineName) => !q
    || residentName.toLowerCase().includes(q)
    || medicineName.toLowerCase().includes(q);

  const count = (s) => (doses || []).filter((d) => d.status === s).length;
  const shown = (doses || []).filter((d) =>
    (filter === 'all' || d.status === filter) && matchesQuery(d.resident_name, d.medicine_name));
  const shownPrns = prns.filter((p) => matchesQuery(p.resident_name, p.medicine_name));

  const residentGroups = useMemo(() => {
    const map = new Map();
    for (const d of shown) {
      let g = map.get(d.resident_id);
      if (!g) {
        g = {
          resident_id: d.resident_id,
          resident_name: d.resident_name,
          resident_avatar_url: d.resident_avatar_url,
          allergies: d.allergies,
          items: [],
        };
        map.set(d.resident_id, g);
      }
      g.items.push(d);
    }
    return [...map.values()].sort((a, b) => a.resident_name.localeCompare(b.resident_name));
  }, [shown]);

  async function undoDose(dose) {
    setUndoBusyId(dose.id);
    try {
      await api.post(`/doses/${dose.id}/undo`);
      toast(t('Dose reverted to pending'));
      load();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setUndoBusyId(null);
    }
  }

  async function giveAllForResident(group) {
    setBatchBusyId(group.resident_id);
    try {
      const res = await api.post(`/doses/resident/${group.resident_id}/give-all`);
      const { given_count, skipped, low_stock_alerts } = res.data;
      if (given_count > 0) {
        toast(t('Given {count} dose(s) to {resident}', { count: given_count, resident: group.resident_name }));
      }
      if (skipped?.length) {
        toast(t('{count} skipped: {reason}', { count: skipped.length, reason: skipped[0].reason }), 'warn');
      }
      for (const m of low_stock_alerts || []) {
        toast(t('Low stock: only {stock} of {name} left', { stock: m.stock, name: m.name }), 'warn');
      }
      load();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBatchBusyId(null);
    }
  }

  function renderDoseCard(d) {
    if (d.status === 'pending') return <DoseCard key={d.id} dose={d} onChanged={load} />;
    const undoable = canUndoDose(d, user?.id);
    return (
      <article key={d.id} className="dose dose-done">
        <div className="dose-head">
          <span className="dose-time">{formatTime(d.scheduled_at)}</span>
          <span>
            {d.covering_for_name && <span className="tag" style={{ margin: '0 0.35rem 0 0' }}>{t('Cover: {name}', { name: d.covering_for_name })}</span>}
            {d.is_prn ? <span className="tag" style={{ margin: '0 0.35rem 0 0' }}>{t('PRN')}</span> : null}
            <span className={`badge badge-${d.status}`}>{t(LABEL[d.status])}</span>
          </span>
        </div>
        <Link to={`/caregiver/residents/${d.resident_id}`} className="resident-id-row resident-link-inline" style={{ margin: '0.35rem 0 0.25rem' }}>
          <Avatar user={{ name: d.resident_name, avatar_url: d.resident_avatar_url }} size={36} />
          <h3 className="dose-resident" style={{ margin: 0 }}>{d.resident_name}</h3>
        </Link>
        <p className="dose-med">{medLabel(d)}</p>
        {d.status === 'given' && <p className="muted small">{t('Given at {time}', { time: formatTime(d.given_at) })}</p>}
        {d.note && <p className="muted small">{t('Note: {note}', { note: d.note })}</p>}
        {undoable && (
          <div style={{ marginTop: '0.45rem' }}>
            <button
              type="button"
              className="btn btn-ghost btn-small"
              disabled={undoBusyId === d.id}
              onClick={() => undoDose(d)}
            >
              {undoBusyId === d.id ? t('Undoing…') : t('Undo')}
            </button>
          </div>
        )}
      </article>
    );
  }

  return (
    <section>
      <div className="page-head">
        <h2>{t("Today's medicines")}</h2>
        <button className="btn btn-ghost btn-small btn-refresh" onClick={load}><RefreshCw size={16} aria-hidden="true" /> {t('Refresh')}</button>
      </div>

      {error && <div className="error-box" role="alert">{error}</div>}
      {doses === null && !error && <Loading />}

      {doses && (
        <>
          <input
            className="search"
            type="search"
            placeholder={t('Filter by resident or medicine')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label={t('Filter by resident or medicine')}
          />

          <div className="today-controls">
            <div className="filters" style={{ margin: 0 }}>
              <button className={`chip ${filter === 'all' ? 'chip-on' : ''}`} onClick={() => setFilter('all')}>{t('All')} {doses.length}</button>
              {Object.keys(LABEL).map((s) => (
                <button key={s} className={`chip ${filter === s ? 'chip-on' : ''}`} onClick={() => setFilter(s)}>
                  {t(LABEL[s])} {count(s)}
                </button>
              ))}
            </div>
            <div className="filters" style={{ margin: 0 }}>
              <button type="button" className={`chip ${groupBy === 'time' ? 'chip-on' : ''}`} onClick={() => setGroupBy('time')}>
                {t('By time')}
              </button>
              <button type="button" className={`chip ${groupBy === 'resident' ? 'chip-on' : ''}`} onClick={() => setGroupBy('resident')}>
                {t('By resident')}
              </button>
            </div>
          </div>

          {shown.length === 0 && <div className="empty"><p className="muted">{t('No doses to show.')}</p></div>}

          {groupBy === 'time' ? (
            <div className="dose-list">{shown.map(renderDoseCard)}</div>
          ) : (
            residentGroups.map((g) => {
              const dueCount = g.items.filter(
                (d) => d.status === 'pending' && !d.is_expired && minutesUntil(d.scheduled_at) <= 30
              ).length;
              return (
                <div key={g.resident_id} className="resident-group">
                  <div className="resident-group-head" style={{ justifyContent: 'space-between' }}>
                    <Link to={`/caregiver/residents/${g.resident_id}`} style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flex: 1, minWidth: 0, textDecoration: 'none', color: 'inherit' }}>
                      <Avatar user={{ name: g.resident_name, avatar_url: g.resident_avatar_url }} size={42} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <strong>{g.resident_name}</strong>
                        {g.allergies && <span className="tag tag-bad" style={{ marginLeft: '0.5rem' }}>{t('Allergy: {allergies}', { allergies: g.allergies })}</span>}
                      </div>
                    </Link>
                    {dueCount > 1 && (
                      <button
                        type="button"
                        className="btn btn-give btn-small"
                        style={{ flex: 'none', padding: '0.35rem 0.7rem', minHeight: '36px', fontSize: '0.85rem' }}
                        disabled={batchBusyId === g.resident_id}
                        onClick={() => giveAllForResident(g)}
                      >
                        {batchBusyId === g.resident_id ? t('Saving…') : t('Give all due ({count})', { count: dueCount })}
                      </button>
                    )}
                    <span className="tag">{g.items.length}</span>
                  </div>
                  <div className="dose-list">{g.items.map(renderDoseCard)}</div>
                </div>
              );
            })
          )}

          {shownPrns.length > 0 && (
            <div style={{ marginTop: '1.5rem' }}>
              <h3 className="section-title">{t('As-needed (PRN) medicines')}</h3>
              <div className="dose-list">
                {shownPrns.map((p) => (
                  <PrnCard key={p.prescription_id} prn={p} onGiven={load} toast={toast} />
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function PrnCard({ prn, onGiven, toast }) {
  const { t } = useLanguage();
  const [askNote, setAskNote] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const limitReached = prn.max_daily_doses !== null && prn.given_today >= prn.max_daily_doses;

  async function give(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.post(`/doses/prn/${prn.prescription_id}/give`, { note: note.trim() || null });
      toast(t('Given: {medicine} to {resident}', { medicine: prn.medicine_name, resident: prn.resident_name }));
      const med = res.data.medicine;
      if (med.is_low_stock) toast(t('Low stock: only {stock} of {name} left', { stock: med.stock, name: med.name }), 'warn');
      setNote('');
      setAskNote(false);
      onGiven();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="dose prn-card">
      <div className="dose-head">
        <span>
          <span className="tag">{t('As needed (PRN)')}</span>
          {prn.covering_for_name && (
            <span className="tag" style={{ marginLeft: '0.35rem' }}>{t('Cover: {name}', { name: prn.covering_for_name })}</span>
          )}
        </span>
        <span className="muted small">
          {prn.given_today} / {prn.max_daily_doses ?? '—'} {t('today')}
        </span>
      </div>
      <Link to={`/caregiver/residents/${prn.resident_id}`} className="resident-id-row resident-link-inline" style={{ margin: '0.45rem 0 0.25rem' }}>
        <Avatar user={{ name: prn.resident_name, avatar_url: prn.resident_avatar_url }} size={38} />
        <h3 className="dose-resident" style={{ margin: 0 }}>{prn.resident_name}</h3>
      </Link>
      <p className="dose-med">
        {medLabel(prn)}
        {prn.quantity_per_dose > 1 && ` (${prn.quantity_per_dose} units)`}
      </p>
      {prn.instructions && <p className="muted">{prn.instructions}</p>}
      {prn.hold_rule && (
        <div className="warn-box" style={{ marginTop: '0.4rem', padding: '0.45rem 0.65rem' }}>
          <strong>{t('Safety check')}:</strong> {prn.hold_rule}
        </div>
      )}
      {prn.allergies && <p className="allergy">{t('Allergy: {allergies}', { allergies: prn.allergies })}</p>}
      {prn.is_expired && (
        <p className="allergy" role="alert">{t('Expired on {date} — do not give', { date: prn.expiry_date })}</p>
      )}
      {prn.last_given_at && (
        <p className="muted small">{t('Last given at {time}', { time: formatTime(prn.last_given_at) })}</p>
      )}

      {limitReached ? (
        <p className="muted small" style={{ marginTop: '0.6rem' }}>{t('Daily PRN limit reached')}</p>
      ) : prn.is_expired ? null : !askNote ? (
        <div className="dose-actions">
          <button type="button" className="btn btn-give" onClick={() => setAskNote(true)} disabled={busy}>
            {t('Give PRN dose')}
          </button>
        </div>
      ) : (
        <form className="reason-box" onSubmit={give}>
          <input
            type="text"
            maxLength={200}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t('Reason or note (optional, e.g. pain)')}
          />
          <div className="dose-actions">
            <button type="submit" className="btn btn-give" disabled={busy}>{busy ? t('Saving…') : t('Confirm given')}</button>
            <button type="button" className="btn btn-ghost" onClick={() => setAskNote(false)} disabled={busy}>{t('Cancel')}</button>
          </div>
        </form>
      )}
    </article>
  );
}
