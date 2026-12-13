import { useEffect, useRef, useState } from 'react';
import { Camera, X } from 'lucide-react';
import api, { errorMessage } from '../api';
import { useLanguage } from '../language';
import Avatar, { fileToAvatarDataUrl } from './Avatar';
import { useToast } from './Toast';

// Manager-only popup to add, replace, or remove a resident's photo.
export default function ResidentPhotoModal({ resident, onClose, onSaved }) {
  const { t } = useLanguage();
  const toast = useToast();
  const [avatarUrl, setAvatarUrl] = useState(resident.avatar_url || null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef(null);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function onUpload(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    try {
      setAvatarUrl(await fileToAvatarDataUrl(file));
    } catch (err) {
      setError(err.message || 'Could not read that image');
    }
  }

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await api.patch(`/residents/${resident.id}`, { avatar_url: avatarUrl });
      toast(avatarUrl ? t('Photo updated') : t('Photo removed'));
      onSaved(res.data);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <div
      className="modal-overlay"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="modal-card" role="dialog" aria-modal="true" aria-label={t('Resident photo')}>
        <form onSubmit={submit}>
          <div className="modal-head">
            <Avatar user={{ name: resident.name, avatar_url: avatarUrl }} size={56} />
            <div>
              <h3>{resident.name}</h3>
              <p className="muted small" style={{ margin: 0 }}>{t('Resident photo')}</p>
            </div>
            <button type="button" className="icon-btn profile-close" onClick={onClose} aria-label={t('Cancel')}>
              <X size={17} aria-hidden="true" />
            </button>
          </div>

          <div className="resident-photo-preview">
            <Avatar user={{ name: resident.name, avatar_url: avatarUrl }} size={88} />
            <div className="resident-photo-controls">
              <button type="button" className="btn btn-outline btn-small" disabled={busy} onClick={() => fileRef.current?.click()}>
                <Camera size={16} aria-hidden="true" /> {t('Upload photo')}
              </button>
              {avatarUrl && (
                <button type="button" className="btn btn-ghost btn-small" disabled={busy} onClick={() => setAvatarUrl(null)}>
                  {t('Remove photo')}
                </button>
              )}
              <p className="hint">{t('Shown alongside the resident name in lists.')}</p>
            </div>
          </div>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={onUpload} />

          {error && <div className="error-box" role="alert">{error}</div>}

          <div className="row-actions">
            <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? t('Saving…') : t('Save photo')}</button>
            <button className="btn btn-ghost" type="button" onClick={onClose} disabled={busy}>{t('Cancel')}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
