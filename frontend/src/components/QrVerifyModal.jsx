import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, ImageUp, QrCode, X } from 'lucide-react';
import jsQR from 'jsqr';
import api, { errorMessage } from '../api';
import { useLanguage } from '../language';

// Caregiver QR / wristband verification modal.
// Supports:
//   1. Live camera scanning via native BarcodeDetector OR cross-browser jsQR canvas decoding
//   2. Native phone camera snap / image upload fallback (<input capture="environment">)
//   3. Manual or hardware-scanner wristband code entry (EC-RES-0001)
export default function QrVerifyModal({ expectedResident = null, onVerified, onClose }) {
  const { t } = useLanguage();
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const fileInputRef = useRef(null);
  const [codeInput, setCodeInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraSupported] = useState(
    () => typeof window !== 'undefined' && !!navigator.mediaDevices?.getUserMedia,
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
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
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

        const detector = 'BarcodeDetector' in window
          ? new window.BarcodeDetector({ formats: ['qr_code', 'code_128'] })
          : null;

        const decodeCanvas = (video) => {
          const w = video.videoWidth;
          const h = video.videoHeight;
          if (!w || !h) return null;
          let canvas = canvasRef.current;
          if (!canvas) {
            canvas = document.createElement('canvas');
            canvasRef.current = canvas;
          }
          // Downscale large mobile camera frames for fast jsQR decoding
          const maxDim = 720;
          const scale = Math.min(1, maxDim / Math.max(w, h));
          canvas.width = Math.round(w * scale);
          canvas.height = Math.round(h * scale);
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const hit = jsQR(img.data, img.width, img.height, { inversionAttempts: 'attemptBoth' });
          return hit?.data || null;
        };

        const tick = async () => {
          if (cancelled || !videoRef.current) return;
          try {
            let detected = null;
            if (detector && videoRef.current.readyState >= 2) {
              const codes = await detector.detect(videoRef.current);
              if (codes.length && codes[0].rawValue) detected = codes[0].rawValue;
            }
            if (!detected && videoRef.current.readyState >= 2) {
              detected = decodeCanvas(videoRef.current);
            }
            if (detected) {
              await verifyCode(detected, 'qr_scan');
              return;
            }
          } catch {
            /* ignore transient frame decode errors */
          }
          if (!cancelled) timer = setTimeout(tick, 250);
        };
        timer = setTimeout(tick, 350);
      } catch (err) {
        setError(t('Camera unavailable: {msg}. Use photo scan or wristband code below.', { msg: err.message }));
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

  async function handlePhotoUpload(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setBusy(true);
    try {
      const bitmap = await createImageBitmap(file);
      const maxDim = 1000;
      const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const hit = jsQR(img.data, img.width, img.height, { inversionAttempts: 'attemptBoth' });
      if (!hit?.data) {
        setError(t('Could not detect a QR code in that photo. Try moving closer with good lighting.'));
        setBusy(false);
        return;
      }
      await verifyCode(hit.data, 'qr_scan');
    } catch (err) {
      setError(t('Could not read photo: {msg}', { msg: err.message }));
      setBusy(false);
    }
  }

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

        <div style={{ margin: '0.7rem 0', display: 'grid', gap: '0.45rem' }}>
          {cameraSupported && !cameraActive && (
            <button
              type="button"
              className="btn btn-outline btn-small"
              onClick={() => { setError(''); setCameraActive(true); }}
              style={{ width: '100%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.45rem' }}
            >
              <Camera size={17} aria-hidden="true" /> {t('Open camera QR scanner')}
            </button>
          )}
          {cameraActive && (
            <div className="qr-scanner-box">
              <video ref={videoRef} playsInline muted autoPlay className="qr-video" />
              <button type="button" className="btn btn-ghost btn-small" onClick={stopCamera} style={{ marginTop: '0.4rem', width: '100%' }}>
                {t('Stop camera')}
              </button>
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handlePhotoUpload}
            style={{ display: 'none' }}
          />
          <button
            type="button"
            className="btn btn-ghost btn-small"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            style={{ width: '100%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.45rem' }}
          >
            <ImageUp size={16} aria-hidden="true" /> {t('Snap / upload QR photo')}
          </button>
        </div>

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
