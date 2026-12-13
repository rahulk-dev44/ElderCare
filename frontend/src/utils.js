import { useEffect } from 'react';

// The API sends date-times as 'YYYY-MM-DD HH:MM:SS' (server local time).
export function parseDbDate(s) {
  return new Date(s.replace(' ', 'T'));
}

// '2026-12-05 08:00:00' -> '08:00'
export function formatTime(s) {
  return s ? s.slice(11, 16) : '';
}

// How many minutes past its scheduled time a dose is (0 if not late yet)
export function minutesLate(s) {
  return Math.max(0, Math.floor((Date.now() - parseDbDate(s).getTime()) / 60000));
}

// Minutes until a dose is due (negative once it is late)
export function minutesUntil(s) {
  return Math.ceil((parseDbDate(s).getTime() - Date.now()) / 60000);
}

// A short beep to catch the caregiver's attention (browsers only allow it
// after the user has tapped something on the page once).
export function beep() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.value = 880;
    gain.gain.value = 0.15;
    osc.start();
    osc.stop(ctx.currentTime + 0.25);
  } catch {
    /* sound is optional, ignore errors */
  }
}

// 'Aspirin 75 mg' + '75 mg' -> 'Aspirin 75 mg' (do not repeat the strength)
export function medLabel(d) {
  if (!d.dosage) return d.medicine_name;
  return d.medicine_name.includes(d.dosage) ? d.medicine_name : `${d.medicine_name} \u00b7 ${d.dosage}`;
}

/** Runs `load` on mount, on a polling interval, and when the tab/window regains focus. */
export function useAutoRefresh(load, intervalMs) {
  useEffect(() => {
    load();
    const timer = setInterval(load, intervalMs);
    const onVisible = () => {
      if (document.visibilityState === 'visible') load();
    };
    window.addEventListener('focus', load);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', load);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load, intervalMs]);
}
