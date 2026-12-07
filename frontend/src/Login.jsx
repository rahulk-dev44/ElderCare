import { LanguageSelect, useLanguage } from './language';
import React, { useState } from 'react';
export default function Login({ onLogin, themeToggle }) {
  const { t } = useLanguage();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function signIn(event) {
    event.preventDefault(); setBusy(true); setError('');
    const data = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const response = await fetch(`${import.meta.env.VITE_API_URL || 'http://localhost:5000/api'}/auth/login`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data), signal:AbortSignal.timeout(10000) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message || 'Sign-in failed.');
      if (!['manager','doctor','caregiver'].includes(result.user?.role)) throw new Error('Unsupported account role.');
      onLogin({ ...result, demo:false });
    } catch (error) { setError(error.message === 'Failed to fetch' ? 'Cannot reach the backend. Start the backend or use the demo below.' : error.message); }
    finally { setBusy(false); }
  }
  return <main className="login"><div className="login-brand"><span className="brand-lockup">
        <img className="brand-logo" src={import.meta.env.BASE_URL + 'medicare-logo.png'} alt="Medicare" />
        <img className="night-wordmark" src={import.meta.env.BASE_URL + 'medicare-logo.png'} alt="" aria-hidden="true" />
      </span><div className="header-controls">{themeToggle}<LanguageSelect /></div></div><h1>{t('Welcome back')}</h1><p>{t('Sign in to your care home workspace.')}</p><form className="panel login-form" onSubmit={signIn}><label>{t('Email')}<input type="email" name="email" autoComplete="username" required /></label><label>{t('Password')}<input type="password" name="password" autoComplete="current-password" required /></label>{error && <p className="form-error" role="alert">{error}</p>}<button className="primary" disabled={busy}>{t(busy ? 'Signing in…' : 'Sign in')}</button></form><h2>{t('Explore the demo')}</h2><p>{t('Sample records shared across all three roles.')}</p><div className="demo-roles">{['manager','doctor','caregiver'].map(role => <button className="secondary" key={role} onClick={() => onLogin({demo:true,user:{role,id:role === 'caregiver' ? 3 : role === 'doctor' ? 2 : 1}})}>{t(role.charAt(0).toUpperCase() + role.slice(1))}</button>)}</div></main>;
}
