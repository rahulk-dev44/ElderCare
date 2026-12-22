import { useCallback, useEffect, useRef, useState } from 'react';
import { QrCode } from 'lucide-react';
import api, { errorMessage } from '../../api';
import Loading from '../../components/Loading';
import DoseCard from '../../components/DoseCard';
import QrVerifyModal from '../../components/QrVerifyModal';
import { useToast } from '../../components/Toast';
import { useLanguage } from '../../language';
import { beep, useAutoRefresh } from '../../utils';

const POLL_MS = 15000; // check for new due doses every 15 seconds (and on tab focus)
const QR_TTL_MS = 15 * 60 * 1000;

export default function DueNow() {
  const { t } = useLanguage();
  const toast = useToast();
  const [doses, setDoses] = useState(null); // null = still loading
  const [error, setError] = useState('');
  const [updated, setUpdated] = useState(null);
  const [verifiedMap, setVerifiedMap] = useState({});
  const [qrTarget, setQrTarget] = useState(undefined);
  const seenIds = useRef(null); // ids we have already shown, to beep only for NEW ones

  const getVerified = (residentId) => {
    const entry = verifiedMap[residentId];
    if (!entry) return null;
    if (Date.now() - entry.at > QR_TTL_MS) return null;
    return entry;
  };

  const markVerified = (residentId, info) => {
    setVerifiedMap((prev) => ({
      ...prev,
      [residentId]: { ...info, at: Date.now() },
    }));
  };

  const load = useCallback(async () => {
    try {
      const res = await api.get('/doses/due');
      const list = res.data;
      // Beep when a dose we have not seen before appears (not on the very first load)
      if (seenIds.current && list.some((d) => !seenIds.current.has(d.id))) beep();
      seenIds.current = new Set(list.map((d) => d.id));
      setDoses(list);
      setError('');
      setUpdated(new Date());
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);

  useAutoRefresh(load, POLL_MS);

  // Show the count in the browser tab, e.g. "(3) Due now"
  useEffect(() => {
    document.title = doses && doses.length ? `(${doses.length}) Due now | ElderCare` : 'ElderCare';
    return () => { document.title = 'ElderCare'; };
  }, [doses]);

  return (
    <section>
      <div className="page-head" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
        <h2>{t('Due now')}</h2>
        <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center' }}>
          <button type="button" className="btn btn-outline btn-small btn-refresh" onClick={() => setQrTarget(null)}>
            <QrCode size={16} aria-hidden="true" /> {t('Verify QR')}
          </button>
          <button className="btn-link" onClick={load}>{t('Refresh')}</button>
        </div>
      </div>
      {updated && <p className="muted small">Updated {updated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}. Refreshes automatically.</p>}

      {error && <div className="error-box" role="alert">{error}</div>}
      {doses === null && !error && <Loading />}

      {doses && doses.length > 0 && (
        <>
          <div className="banner">{doses.length} {doses.length === 1 ? 'medicine' : 'medicines'} to give</div>
          {doses.map((d) => (
            <DoseCard
              key={d.id}
              dose={d}
              verifiedInfo={getVerified(d.resident_id)}
              onVerifiedResident={markVerified}
              onOpenQr={(resInfo) => setQrTarget(resInfo)}
              onChanged={load}
            />
          ))}
        </>
      )}

      {doses && doses.length === 0 && (
        <div className="empty">
          <strong>All caught up</strong>
          <p className="muted">Nothing is due in the next 15 minutes.</p>
        </div>
      )}

      {qrTarget !== undefined && (
        <QrVerifyModal
          expectedResident={qrTarget}
          onVerified={(info) => {
            markVerified(info.resident.id, info);
            toast(t('Right Resident verified: {name}', { name: info.resident.name }));
            setQrTarget(undefined);
          }}
          onClose={() => setQrTarget(undefined)}
        />
      )}
    </section>
  );
}
