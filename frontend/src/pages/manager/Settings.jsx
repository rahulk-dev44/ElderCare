import { useEffect, useState } from 'react';
import api, { errorMessage } from '../../api';
import Loading from '../../components/Loading';
import { useToast } from '../../components/Toast';
import { useLanguage } from '../../language';
import '../people.css';

// Manager settings: when WhatsApp reminders fire relative to the dose
// time, and how long after the dose time a dose may be before it is
// marked missed. Stored via /api/settings; the scheduler reads them
// on every run, so changes apply to upcoming doses immediately.
const PRESETS = [0, 15, 30, 60];

function formatClock(totalMinutes) {
  const m = ((totalMinutes % 1440) + 1440) % 1440;
  const hh = String(Math.floor(m / 60)).padStart(2, '0');
  const mm = String(m % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export default function ManagerSettings() {
  const { t } = useLanguage();
  const toast = useToast();
  const [lead, setLead] = useState('');
  const [missedAfter, setMissedAfter] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get('/settings')
      .then((res) => {
        setLead(String(res.data.lead_minutes));
        setMissedAfter(String(res.data.missed_after_minutes));
        setLoaded(true);
      })
      .catch((e) => setError(errorMessage(e)));
  }, []);

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await api.put('/settings', {
        lead_minutes: Number(lead),
        missed_after_minutes: Number(missedAfter),
      });
      setLead(String(res.data.lead_minutes));
      setMissedAfter(String(res.data.missed_after_minutes));
      toast(t('Settings saved'));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const leadNum = Number(lead);
  const missedNum = Number(missedAfter);
  const previewOk = Number.isInteger(leadNum) && Number.isInteger(missedNum);

  return (
    <section>
      <div className="page-head">
        <h2>{t('Settings')}</h2>
      </div>
      <p className="muted">{t('Alert timing')}</p>

      {error && <div className="error-box" role="alert">{error}</div>}
      {!loaded && !error && <Loading />}

      {loaded && (
        <form onSubmit={submit}>
          <div className="form-card">
            <h3>{t('WhatsApp reminder timing')}</h3>
            <label htmlFor="set-lead">{t('Minutes before dose')}</label>
            <div className="filters">
              {PRESETS.map((n) => (
                <button
                  key={n}
                  type="button"
                  className={`chip ${leadNum === n ? 'chip-on' : ''}`}
                  onClick={() => setLead(String(n))}
                >
                  {n === 0 ? t('At dose time') : t('{minutes} min', { minutes: n })}
                </button>
              ))}
            </div>
            <input id="set-lead" type="number" min="0" max="120" step="1" required
                   value={lead} onChange={(e) => setLead(e.target.value)} />
            <p className="hint">{t('Send the WhatsApp reminder this many minutes before the dose time. 0 means exactly at the dose time.')}</p>
          </div>

          <div className="form-card">
            <h3>{t('Mark as missed after')}</h3>
            <label htmlFor="set-missed">{t('Mark as missed after')}</label>
            <input id="set-missed" type="number" min="5" max="240" step="1" required
                   value={missedAfter} onChange={(e) => setMissedAfter(e.target.value)} />
            <p className="hint">{t('Minutes after the dose time if not given.')}</p>
          </div>

          {previewOk && (
            <p className="banner">
              {t('Example: an 8:00 AM dose reminds at {reminder} and is marked missed if not given by {missedBy}.', {
                reminder: formatClock(480 - leadNum),
                missedBy: formatClock(480 + missedNum),
              })}
            </p>
          )}

          <div className="row-actions">
            <button className="btn btn-primary" type="submit" disabled={busy}>
              {busy ? t('Saving…') : t('Save settings')}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
