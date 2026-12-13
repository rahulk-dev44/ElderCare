import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorMessage } from '../api';
import Avatar from './Avatar';
import Loading from './Loading';
import { useToast } from './Toast';
import ResidentForm from './ResidentForm';
import ReassignCaregiversModal from './ReassignCaregiversModal';
import { useLanguage } from '../language';
import '../pages/people.css';

// Searchable list of residents. Used by the manager and by the doctor.
//   <ResidentList basePath="/manager/residents" canAdd />
export default function ResidentList({ basePath, canAdd = false }) {
  const { t } = useLanguage();
  const toast = useToast();
  const [residents, setResidents] = useState(null);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [reassigning, setReassigning] = useState(false);
  const [caregivers, setCaregivers] = useState([]);
  const [reloadKey, setReloadKey] = useState(0);

  // Load (and re-load while typing in the search box, after a short pause)
  useEffect(() => {
    let cancelled = false; // ignore answers that arrive late for an old search
    const timer = setTimeout(async () => {
      try {
        const res = await api.get('/residents', { params: search.trim() ? { search: search.trim() } : {} });
        if (!cancelled) { setResidents(res.data); setError(''); }
      } catch (err) {
        if (!cancelled) setError(errorMessage(err));
      }
    }, 250);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [search, reloadKey]);

  // The caregiver picker in the add form needs the caregiver list
  async function openAddForm() {
    try {
      const res = await api.get('/users', { params: { role: 'caregiver' } });
      setCaregivers(res.data.filter((c) => c.is_active));
      setAdding(true);
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  }

  async function openReassignModal() {
    try {
      const res = await api.get('/users', { params: { role: 'caregiver' } });
      setCaregivers(res.data.filter((c) => c.is_active));
      setReassigning(true);
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  }

  async function createResident(payload) {
    await api.post('/residents', payload); // errors are shown by the form
    toast(`${payload.name} was added`);
    setAdding(false);
    setReloadKey((k) => k + 1);
  }

  return (
    <section>
      <div className="page-head">
        <h2>{t('Residents')}</h2>
        {canAdd && !adding && (
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            {residents && residents.length > 0 && (
              <button type="button" className="btn btn-outline btn-small" onClick={openReassignModal}>
                {t('Reassign')}
              </button>
            )}
            <button className="btn btn-primary btn-small" onClick={openAddForm}>+ {t('Add')}</button>
          </div>
        )}
      </div>

      {adding && (
        <ResidentForm caregivers={caregivers} submitLabel="Add resident"
                      onSubmit={createResident} onCancel={() => setAdding(false)} />
      )}

      {canAdd && reassigning && residents && (
        <ReassignCaregiversModal
          residents={residents}
          caregivers={caregivers}
          onClose={() => setReassigning(false)}
          onSaved={() => { setReassigning(false); setReloadKey((k) => k + 1); }}
        />
      )}

      <input className="search" type="search" placeholder={t('Search by name')} value={search}
             onChange={(e) => setSearch(e.target.value)} aria-label={t('Search residents')} />

      {error && <div className="error-box" role="alert">{error}</div>}
      {residents === null && !error && <Loading />}
      {residents && residents.length === 0 && (
        <div className="empty"><p className="muted">{t(search ? 'No residents match your search.' : 'No residents yet.')}</p></div>
      )}

      {residents && (
        <div className="card-list">
          {residents.map((r) => (
            <Link key={r.id} to={`${basePath}/${r.id}`} className="card card-link">
              <div className="card-top">
                <div className="resident-id-row">
                  <Avatar user={r} size={46} />
                  <div className="resident-id-text">
                    <h3>{r.name}</h3>
                    <span className="muted small">{t('Age {age}', { age: r.age })}</span>
                  </div>
                </div>
                {r.caregiver_name
                  ? <span className="tag">{t('Caregiver:')} {r.caregiver_name}</span>
                  : <span className="tag tag-warn">{t('No caregiver')}</span>}
              </div>
              <div>
                {r.allergies && <span className="tag tag-bad">{t('Allergy: {allergies}', { allergies: r.allergies })}</span>}
                {r.adherence_7d?.pct !== null && r.adherence_7d?.pct !== undefined && (
                  <span className={`tag ${r.adherence_7d.pct >= 80 ? 'tag-good' : r.adherence_7d.pct >= 60 ? 'tag-warn' : 'tag-bad'}`}>
                    {r.adherence_7d.pct}% adherence (7d)
                  </span>
                )}
              </div>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
