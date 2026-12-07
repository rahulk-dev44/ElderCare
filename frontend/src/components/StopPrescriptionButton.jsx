import { useState } from 'react';
import api, { errorMessage } from '../api';
import { useToast } from './Toast';
import '../pages/people.css';

// Doctor only: stop a prescription. Doses that were not given yet disappear
// from the caregivers' lists; doses already given or missed stay in the history.
//   <StopPrescriptionButton prescription={p} onStopped={load} />
export default function StopPrescriptionButton({ prescription, onStopped }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function stop() {
    const ok = window.confirm(
      `Stop ${prescription.medicine_name}?\nDoses that were not given yet will be removed from the caregiver's list.`);
    if (!ok) return;
    setBusy(true);
    try {
      await api.patch(`/prescriptions/${prescription.id}/stop`);
      toast(`${prescription.medicine_name} was stopped`);
      onStopped();
    } catch (err) {
      toast(errorMessage(err), 'error');
      setBusy(false);
    }
  }

  return (
    <button className="btn btn-danger btn-small" onClick={stop} disabled={busy} style={{ marginTop: '0.4rem' }}>
      {busy ? 'Stopping...' : 'Stop'}
    </button>
  );
}
