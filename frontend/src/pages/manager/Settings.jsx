import { useEffect, useRef, useState } from 'react';
import api, { errorMessage } from '../../api';
import Loading from '../../components/Loading';
import { useToast } from '../../components/Toast';
import { useLanguage } from '../../language';
import '../people.css';

// Manager settings: when WhatsApp reminders fire relative to the dose
// time, and how long after the dose time a dose may be before it is
// marked missed. Stored via /api/settings; the scheduler reads them
// on every run, so changes apply to upcoming doses immediately.
const PRESETS = [0, 15, 30, 45, 60];
const MISSED_PRESETS = [15, 30, 45, 60];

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
  const [mode, setMode] = useState('before');
  const [reminderTime, setReminderTime] = useState('19:30');
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const leadInputRef = useRef(null);
  const missedInputRef = useRef(null);

  useEffect(() => {
    api.get('/settings')
      .then((res) => {
        setLead(String(res.data.lead_minutes));
        setMissedAfter(String(res.data.missed_after_minutes));
        setMode(res.data.alert_mode === 'at_time' ? 'at_time' : 'before');
        setReminderTime(res.data.reminder_time || '19:30');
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
        alert_mode: mode,
        reminder_time: reminderTime,
      });
      setLead(String(res.data.lead_minutes));
      setMissedAfter(String(res.data.missed_after_minutes));
      setMode(res.data.alert_mode);
      setReminderTime(res.data.reminder_time);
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
  const leadIsCustom = lead !== '' && !PRESETS.includes(leadNum);
  const missedIsCustom = missedAfter !== '' && !MISSED_PRESETS.includes(missedNum);
  const focusCustom = (ref) => { ref.current?.focus(); ref.current?.select(); };
  const reminderMinutes = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(reminderTime || '');
  const reminderMinsOfDay = reminderMinutes ? Number(reminderMinutes[1]) * 60 + Number(reminderMinutes[2]) : null;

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

            <label className="checkbox-label">
              <input type="radio" name="alert-mode" checked={mode === 'before'} onChange={() => setMode('before')} />
              {t('Minutes before dose')}
            </label>
            <label className="checkbox-label">
              <input type="radio" name="alert-mode" checked={mode === 'at_time'} onChange={() => setMode('at_time')} />
              {t('At a specific time')}
            </label>

            <div className={mode === 'before' ? '' : 'timing-disabled'}>
              <label htmlFor="set-lead">{t('Minutes before dose')}</label>
              <div className="filters">
                {PRESETS.map((n) => (
                  <button
                    key={n}
                    type="button"
                    disabled={mode !== 'before'}
                    className={`chip ${leadNum === n ? 'chip-on' : ''}`}
                    onClick={() => setLead(String(n))}
                  >
                    {n === 0 ? t('At dose time') : t('{minutes} min', { minutes: n })}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={mode !== 'before'}
                  className={`chip ${leadIsCustom ? 'chip-on' : ''}`}
                  onClick={() => focusCustom(leadInputRef)}
                >
                  {leadIsCustom ? `${t('Custom')} · ${t('{minutes} min', { minutes: leadNum })}` : t('Custom')}
                </button>
              </div>
              <input id="set-lead" ref={leadInputRef} type="number" min="0" max="120" step="1" required={mode === 'before'}
                     disabled={mode !== 'before'}
                     value={lead} onChange={(e) => setLead(e.target.value)} />
              <p className="hint">{t('Send the WhatsApp reminder this many minutes before the dose time. 0 means exactly at the dose time.')}</p>
            </div>

            <div className={mode === 'at_time' ? '' : 'timing-disabled'}>
              <label htmlFor="set-reminder-time">{t('Reminder time')}</label>
              <input id="set-reminder-time" type="time" required={mode === 'at_time'}
                     disabled={mode !== 'at_time'}
                     value={reminderTime} onChange={(e) => setReminderTime(e.target.value)} />
              <p className="hint">{t('Every day at this time, caregivers are reminded about doses due in the next 12 hours.')}</p>
            </div>
          </div>

          <div className="form-card">
            <h3>{t('Mark as missed after')}</h3>
            <label htmlFor="set-missed">{t('Mark as missed after')}</label>
            <div className="filters">
              {MISSED_PRESETS.map((n) => (
                <button
                  key={n}
                  type="button"
                  className={`chip ${missedNum === n ? 'chip-on' : ''}`}
                  onClick={() => setMissedAfter(String(n))}
                >
                  {t('{minutes} min', { minutes: n })}
                </button>
              ))}
              <button
                type="button"
                className={`chip ${missedIsCustom ? 'chip-on' : ''}`}
                onClick={() => focusCustom(missedInputRef)}
              >
                {missedIsCustom ? `${t('Custom')} · ${t('{minutes} min', { minutes: missedNum })}` : t('Custom')}
              </button>
            </div>
            <input id="set-missed" ref={missedInputRef} type="number" min="5" max="240" step="1" required
                   value={missedAfter} onChange={(e) => setMissedAfter(e.target.value)} />
            <p className="hint">{t('Minutes after the dose time if not given.')}</p>
          </div>

          {mode === 'at_time' && reminderMinsOfDay !== null && (
            <p className="banner">
              {t('Example: every day at {time}, reminders go out for doses due before {until} the next morning.', {
                time: formatClock(reminderMinsOfDay),
                until: formatClock(reminderMinsOfDay + 720),
              })}
            </p>
          )}
          {mode === 'before' && previewOk && (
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
