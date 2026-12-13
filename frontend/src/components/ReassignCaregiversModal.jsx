import { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import api, { errorMessage } from '../api';
import { useLanguage } from '../language';
import Avatar from './Avatar';
import { useToast } from './Toast';

const MAX_PER_CAREGIVER = 5;

// Manager-only popup: bulk-assign or swap residents between active caregivers atomically.
export default function ReassignCaregiversModal({ residents, caregivers, onClose, onSaved }) {
  const { t } = useLanguage();
  const toast = useToast();
  const [draft, setDraft] = useState(() => {
    const m = {};
    for (const r of residents) m[r.id] = r.caregiver_id ? String(r.caregiver_id) : '';
    return m;
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, busy]);

  const counts = useMemo(() => {
    const map = {};
    for (const c of caregivers) map[c.id] = 0;
    for (const r of residents) {
      const cid = Number(draft[r.id]);
      if (cid) map[cid] = (map[cid] || 0) + 1;
    }
    return map;
  }, [caregivers, residents, draft]);

  const overCap = caregivers.some((c) => (counts[c.id] || 0) > MAX_PER_CAREGIVER);
  const changed = residents.filter((r) => {
    const orig = r.caregiver_id ? String(r.caregiver_id) : '';
    return draft[r.id] && draft[r.id] !== orig;
  });

  async function submit(e) {
    e.preventDefault();
    if (!changed.length || overCap) return;
    setError('');
    setBusy(true);
    try {
      await api.post('/residents/reassign', {
        assignments: changed.map((r) => ({
          resident_id: r.id,
          caregiver_id: Number(draft[r.id]),
        })),
      });
      toast(t('Caregiver assignments updated'));
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <div
      className="modal-overlay"
      onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}
    >
      <div className="modal-card" role="dialog" aria-modal="true" aria-label={t('Reassign caregivers')}>
        <form onSubmit={submit}>
          <div className="modal-head">
            <h3>{t('Reassign / Swap caregivers')}</h3>
            <button type="button" className="icon-btn profile-close" onClick={onClose} disabled={busy} aria-label={t('Cancel')}>
              <X size={17} aria-hidden="true" />
            </button>
          </div>
          <p className="muted small">{t('Move or swap residents between caregivers in one step (max 5 per caregiver).')}</p>

          <div className="vitals-chips" style={{ margin: '0.5rem 0 0.8rem' }}>
            {caregivers.map((c) => {
              const n = counts[c.id] || 0;
              return (
                <span key={c.id} className={`tag ${n > MAX_PER_CAREGIVER ? 'tag-bad' : n === MAX_PER_CAREGIVER ? 'tag-warn' : ''}`}>
                  {c.name}: {n}/{MAX_PER_CAREGIVER}
                </span>
              );
            })}
          </div>

          <div className="reassign-list">
            {residents.map((r) => (
              <div key={r.id} className="reassign-row">
                <div className="resident-id-row" style={{ flex: 1, minWidth: 0 }}>
                  <Avatar user={r} size={34} />
                  <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</span>
                </div>
                <select
                  aria-label={`Caregiver for ${r.name}`}
                  value={draft[r.id]}
                  onChange={(e) => setDraft({ ...draft, [r.id]: e.target.value })}
                >
                  <option value="" disabled>Select caregiver</option>
                  {caregivers.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          {overCap && (
            <div className="error-box" role="alert">One or more caregivers have more than {MAX_PER_CAREGIVER} residents.</div>
          )}
          {error && <div className="error-box" role="alert">{error}</div>}

          <div className="row-actions">
            <button className="btn btn-primary" type="submit" disabled={busy || overCap || changed.length === 0}>
              {busy ? t('Saving…') : `Save (${changed.length} ${changed.length === 1 ? 'change' : 'changes'})`}
            </button>
            <button className="btn btn-ghost" type="button" onClick={onClose} disabled={busy}>{t('Cancel')}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
