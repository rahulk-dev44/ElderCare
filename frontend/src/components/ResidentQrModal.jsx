import { Printer, QrCode, X } from 'lucide-react';
import Avatar from './Avatar';
import QrCodeSvg from './QrCodeSvg';
import { useToast } from './Toast';
import { useLanguage } from '../language';

// Printable resident wristband / bedside QR card for Right-Resident verification.
export default function ResidentQrModal({ resident, onClose }) {
  const { t } = useLanguage();
  const toast = useToast();
  if (!resident) return null;

  const code = resident.wristband_code || `EC-RES-${String(resident.id).padStart(4, '0')}`;
  const qrPayload = `ELDERCARE:RES:${resident.id}:${code}`;

  function copyCode() {
    navigator.clipboard?.writeText(code)
      .then(() => toast(t('Wristband code copied')))
      .catch(() => toast(code));
  }

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="rqr-title">
      <div className="modal-card qr-print-area">
        <div className="modal-head no-print">
          <QrCode size={20} aria-hidden="true" />
          <h3 id="rqr-title">{t('Resident Wristband QR')}</h3>
          <button type="button" className="icon-btn profile-close" onClick={onClose} aria-label={t('Close')}>
            <X size={18} />
          </button>
        </div>

        <div className="qr-id-card">
          <div className="resident-id-row" style={{ marginBottom: '0.75rem' }}>
            <Avatar user={resident} size={52} />
            <div>
              <strong style={{ fontSize: '1.1rem', display: 'block' }}>{resident.name}</strong>
              <span className="muted small">
                {t('Age')}: {resident.age}
                {resident.blood_group ? ` · ${resident.blood_group}` : ''}
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'center', margin: '0.75rem 0' }}>
            <QrCodeSvg value={qrPayload} size={172} alt={`${resident.name} wristband QR`} />
          </div>

          <div style={{ textAlign: 'center' }}>
            <div className="tag" style={{ fontSize: '0.95rem', letterSpacing: '0.06em' }}>{code}</div>
            {resident.allergies && (
              <div className="allergy-box" style={{ marginTop: '0.6rem', fontSize: '0.88rem' }}>
                {t('Allergy')}: {resident.allergies}
              </div>
            )}
            <p className="muted small" style={{ marginTop: '0.5rem' }}>
              {t('Scan this QR at the bedside to verify Right Resident before giving medications.')}
            </p>
          </div>
        </div>

        <div className="row-actions no-print" style={{ marginTop: '0.9rem' }}>
          <button type="button" className="btn btn-outline btn-small" onClick={copyCode}>
            {t('Copy code')}
          </button>
          <button
            type="button"
            className="btn btn-primary btn-small"
            onClick={() => window.print()}
            style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem' }}
          >
            <Printer size={16} aria-hidden="true" /> {t('Print ID card')}
          </button>
        </div>
      </div>
    </div>
  );
}
