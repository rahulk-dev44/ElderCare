import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useLanguage } from '../language';
import { errorMessage } from '../api';
import { roleHome } from '../nav';

// Quick-fill buttons, shown only while developing (npm run dev)
const DEMO = [
  { label: 'Caregiver (Priya)', email: 'priya@medcare.test' },
  { label: 'Caregiver (Suresh)', email: 'suresh@medcare.test' },
  { label: 'Doctor', email: 'doctor@medcare.test' },
  { label: 'Manager', email: 'manager@medcare.test' },
];

// The sign-in form, used on the landing page (pages/Landing.jsx).
// On success the user is sent to their role's home page.
export default function LoginForm() {
  const { login } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const user = await login(email, password);
      navigate(roleHome[user.role], { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="login-form">
      <h2>{t('Sign in to ElderCare')}</h2>
      <p className="muted">{t('For managers, doctors and caregivers of the home.')}</p>

      <label htmlFor="email">{t('Email')}</label>
      <input id="email" type="email" autoComplete="username" value={email}
             onChange={(e) => setEmail(e.target.value)} required placeholder="you@eldercare.test" />

      <label htmlFor="password">{t('Password')}</label>
      <input id="password" type="password" autoComplete="current-password" value={password}
             onChange={(e) => setPassword(e.target.value)} required placeholder={t('Your password')} />

      {error && <div className="error-box" role="alert">{error}</div>}

      <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
        {t(busy ? 'Signing in…' : 'Sign in')}
      </button>

      {import.meta.env.DEV && (
        <div className="demo">
          <p className="muted small">{t('Dev shortcuts (password: Password@123)')}</p>
          {DEMO.map((d) => (
            <button key={d.email} type="button" className="chip"
                    onClick={() => { setEmail(d.email); setPassword('Password@123'); }}>
              {d.label}
            </button>
          ))}
        </div>
      )}
    </form>
  );
}
