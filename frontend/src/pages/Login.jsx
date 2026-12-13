import { useState } from 'react';
import { Pill } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { errorMessage } from '../api';
import { roleHome } from '../nav';

// Quick-fill buttons, shown only while developing (npm run dev)
const DEMO = [
  { label: 'Caregiver (Priya)', email: 'priya@medcare.test' },
  { label: 'Caregiver (Suresh)', email: 'suresh@medcare.test' },
  { label: 'Doctor', email: 'doctor@medcare.test' },
  { label: 'Manager', email: 'manager@medcare.test' },
];

export default function Login() {
  const { login } = useAuth();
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
    <div className="login-wrap">
      <form className="login-card" onSubmit={handleSubmit}>
        <div className="login-brand">
          <span className="brand-icon" aria-hidden="true"><Pill size={22} /></span>
          <h1>MedCare</h1>
        </div>
        <p className="muted">Medicine management for the home</p>

        <label htmlFor="email">Email</label>
        <input id="email" type="email" autoComplete="username" value={email}
               onChange={(e) => setEmail(e.target.value)} required />

        <label htmlFor="password">Password</label>
        <input id="password" type="password" autoComplete="current-password" value={password}
               onChange={(e) => setPassword(e.target.value)} required />

        {error && <div className="error-box" role="alert">{error}</div>}

        <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
          {busy ? 'Signing in...' : 'Sign in'}
        </button>

        {import.meta.env.DEV && (
          <div className="demo">
            <p className="muted small">Dev shortcuts (password: Password@123)</p>
            {DEMO.map((d) => (
              <button key={d.email} type="button" className="chip"
                      onClick={() => { setEmail(d.email); setPassword('Password@123'); }}>
                {d.label}
              </button>
            ))}
          </div>
        )}
      </form>
    </div>
  );
}
