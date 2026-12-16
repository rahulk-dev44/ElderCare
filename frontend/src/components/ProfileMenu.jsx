import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera, LogOut, Settings, X } from 'lucide-react';
import api, { errorMessage } from '../api';
import { useAuth } from '../auth/AuthContext';
import { useLanguage } from '../language';
import Avatar, { STOCK_AVATARS, fileToAvatarDataUrl } from './Avatar';
import { useToast } from './Toast';
const LOCALES = { en: 'en-IN', hi: 'hi-IN', kn: 'kn-IN' };

// Clickable profile picture with a details popup: who you are signed in as,
// your contact/WhatsApp details, and photo controls (stock preset, upload
// your own, or remove). Used in the sidebar footer (variant="up", with the
// name label) and the mobile top bar (variant="down", avatar only).
export default function ProfileMenu({ variant = 'down', showLabel = false }) {
  const { user, logout, updateUser } = useAuth();
  const navigate = useNavigate();
  const { t, language } = useLanguage();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const wrapRef = useRef(null);
  const fileRef = useRef(null);
  if (!user) return null;

  // Close on outside click / Escape.
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (!wrapRef.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const roleLabel = t(user.role.charAt(0).toUpperCase() + user.role.slice(1));
  const canChangePhoto = user.role === 'manager'; // only managers may change photos

  async function saveAvatar(avatar_url) {
    setBusy(true);
    try {
      await api.patch('/auth/me/avatar', { avatar_url });
      updateUser({ avatar_url });
      toast(avatar_url ? t('Photo updated') : t('Photo removed'));
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function onUpload(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      await saveAvatar(await fileToAvatarDataUrl(file));
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  const memberSince = user.created_at
    ? new Date(String(user.created_at).replace(' ', 'T')).toLocaleDateString(LOCALES[language] || 'en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    : null;

  return (
    <span className="profile-wrap" ref={wrapRef}>
      <button
        type="button"
        className={`profile-btn${showLabel ? ' profile-btn-label' : ''}`}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={t('View profile')}
        title={t('View profile')}
      >
        <Avatar user={user} size={variant === 'up' ? 38 : 41} />
        {showLabel && (
          <span className="who">
            <span className="who-name">{user.name}</span>
            <span className="whoami">{roleLabel}</span>
          </span>
        )}
      </button>

      {open && (
        <div className={`profile-pop profile-pop-${variant}`} role="dialog" aria-label={t('Profile')}>
          <div className="profile-head">
            <Avatar user={user} size={64} />
            <div className="profile-id">
              <h3>{user.name}</h3>
              <span className="tag">{roleLabel}</span>
            </div>
            <button type="button" className="icon-btn profile-close" onClick={() => setOpen(false)} aria-label={t('Cancel')}>
              <X size={17} aria-hidden="true" />
            </button>
          </div>

          <dl className="profile-details">
            <div className="profile-row"><dt>{t('Email')}</dt><dd>{user.email}</dd></div>
            <div className="profile-row"><dt>{t('Role')}</dt><dd>{roleLabel}</dd></div>
            {user.job_title && (
              <div className="profile-row"><dt>{t('Job title')}</dt><dd>{user.job_title}</dd></div>
            )}
            {user.phone_number && (
              <div className="profile-row"><dt>{t('Phone')}</dt><dd>{user.phone_number}</dd></div>
            )}
            {user.address && (
              <div className="profile-row"><dt>{t('Address')}</dt><dd>{user.address}</dd></div>
            )}
            {user.role === 'caregiver' && (
              <div className="profile-row">
                <dt>{t('WhatsApp')}</dt>
                <dd>
                  {user.whatsapp_number || t('Not set')}{' '}
                  <span className={`tag ${user.whatsapp_opt_in ? 'tag-good' : 'tag-muted'}`}>
                    {t(user.whatsapp_opt_in ? 'Alerts on' : 'Alerts off')}
                  </span>
                </dd>
              </div>
            )}
            {memberSince && (
              <div className="profile-row"><dt>{t('Member since')}</dt><dd>{memberSince}</dd></div>
            )}
          </dl>

          {canChangePhoto && (
          <>
          <p className="section-title profile-section">{t('Change photo')}</p>
          <div className="profile-presets">
            {STOCK_AVATARS.map((src) => (
              <button
                key={src}
                type="button"
                className={`preset-btn${user.avatar_url === src ? ' preset-selected' : ''}`}
                onClick={() => saveAvatar(src)}
                disabled={busy}
                aria-label={t('Stock photos')}
                aria-pressed={user.avatar_url === src}
              >
                <img src={src} alt="" width={44} height={44} />
              </button>
            ))}
          </div>
          <div className="profile-actions">
            <button type="button" className="btn btn-outline btn-small" disabled={busy} onClick={() => fileRef.current?.click()}>
              <Camera size={16} aria-hidden="true" /> {busy ? t('Saving…') : t('Upload your photo')}
            </button>
            {user.avatar_url && (
              <button type="button" className="btn btn-ghost btn-small" disabled={busy} onClick={() => saveAvatar(null)}>
                {t('Remove photo')}
              </button>
            )}
          </div>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={onUpload} />
          </>
          )}

          {user.role === 'manager' && (
            <button
              type="button"
              className="btn btn-outline btn-block profile-logout profile-settings"
              onClick={() => { setOpen(false); navigate('/manager/settings'); }}
            >
              <Settings size={17} aria-hidden="true" /> {t('Settings')}
            </button>
          )}
          <button type="button" className="btn btn-outline btn-block profile-logout" onClick={logout}>
            <LogOut size={17} aria-hidden="true" /> {t('Log out')}
          </button>
        </div>
      )}
    </span>
  );
}
