import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, QrCode, X } from 'lucide-react';
import api, { errorMessage } from '../api';
import { useLanguage } from '../language';

// Caregiver QR / wristband verification modal.
// Uses native BarcodeDetector + camera when supported, with manual/scanner-wedge fallback.
export default function QrVerifyModal({ expectedResident = null, onVerified, onClose }) {
  const { t } = useLanguage();
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [codeInput, setCodeInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraSupported] = useState(
    () => typeof window !== 'undefined' && 'BarcodeDetector' in window && !!navigator.mediaDevices?.getUserMedia,
  );

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const verifyCode = useCallback(async (rawCode, method = 'manual_code') => {
    const clean = String(rawCode || '').trim();
    if (!clean) {
      setError(t('Enter or scan a wristband code'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await api.get('/residents/verify-code', { params: { code: clean } });
      const resident = res.data.resident;
      if (expectedResident && resident.id !== expectedResident.id) {
        setError(t('Wrong resident! Scanned {scanned}, expected {expected}.', {
          scanned: resident.name,
          expected: expectedResident.name,
        }));
        setBusy(false);
        return;
      }
      stopCamera();
      onVerified({
        resident,
        code: resident.wristband_code,
        method,
      });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }, [expectedResident, onVerified, stopCamera, t]);

  useEffect(() => {
    if (!cameraActive || !cameraSupported) return undefined;
    let cancelled = false;
    let timer = null;

    async function start() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        if (cancelled) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        const detector = new window.BarcodeDetector({ formats: ['qr_code', 'code_128'] });
        const tick = async () => {
          if (cancelled || !videoRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            if (codes.length && codes[0].rawValue) {
              await verifyCode(codes[0].rawValue, 'qr_scan');
              return;
            }
          } catch {
            /* ignore transient frame decode errors */
          }
          if (!cancelled) timer = setTimeout(tick, 350);
        };
        timer = setTimeout(tick, 400);
      } catch (err) {
        setError(t('Camera unavailable: {msg}. Use wristband code below.', { msg: err.message }));
        setCameraActive(false);
      }
    }

    start();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      stopCamera();
    };
  }, [cameraActive, cameraSupported, stopCamera, t, verifyCode]);

  function handleSubmit(e) {
    e.preventDefault();
    verifyCode(codeInput, 'manual_code');
  }

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="qrv-title">
      <div className="modal-card">
        <div className="modal-head">
          <QrCode size={20} aria-hidden="true" />
          <h3 id="qrv-title">
            {expectedResident
              ? t('Verify resident: {name}', { name: expectedResident.name })
              : t('Verify resident (QR / Wristband)')}
          </h3>
          <button type="button" className="icon-btn profile-close" onClick={() => { stopCamera(); onClose(); }} aria-label={t('Close')}>
            <X size={18} />
          </button>
        </div>

        <p className="muted small">
          {t('Scan the resident bedside/wristband QR code or enter the wristband ID (e.g. EC-RES-0001).')}
        </p>

        {cameraSupported && (
          <div style={{ margin: '0.7rem 0' }}>
            {!cameraActive ? (
              <button
                type="button"
                className="btn btn-outline btn-small"
                onClick={() => { setError(''); setCameraActive(true); }}
                style={{ width: '100%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.45rem' }}
              >
                <Camera size={17} aria-hidden="true" /> {t('Open camera QR scanner')}
              </button>
            ) : (
              <div className="qr-scanner-box">
                <video ref={videoRef} playsInline muted className="qr-video" />
                <button type="button" className="btn btn-ghost btn-small" onClick={stopCamera} style={{ marginTop: '0.4rem', width: '100%' }}>
                  {t('Stop camera')}
                </button>
              </div>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <label htmlFor="qrv-input">{t('Wristband code or QR payload')}</label>
          <input
            id="qrv-input"
            type="text"
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value)}
            placeholder="EC-RES-0001"
            autoFocus={!cameraActive}
          />
          {error && <div className="error-box" role="alert">{error}</div>}
          <div className="row-actions" style={{ marginTop: '0.8rem' }}>
            <button
              type="submit"
              className="btn btn-primary btn-small"
              disabled={busy}
              style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem' }}
            >
              <CheckCircle2 size={16} aria-hidden="true" /> {busy ? t('Verifying…') : t('Verify resident')}
            </button>
            <button type="button" className="btn btn-ghost btn-small" onClick={() => { stopCamera(); onClose(); }}>
              {t('Cancel')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
