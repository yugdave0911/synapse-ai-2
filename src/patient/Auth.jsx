// src/patient/Auth.jsx — email/password sign-in + account creation.
import { useState } from 'react';
import { useAuth } from '../lib/auth';
import BrandLogo from '../components/BrandLogo';

export default function Auth() {
  const { signIn, signUp } = useAuth();
  const [mode, setMode] = useState('login'); // login | signup
  const [role, setRole] = useState('patient');
  const [form, setForm] = useState({ name: '', email: '', password: '', physicianEmail: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setError('');
    setInfo('');
    if (!form.email.trim() || !form.password) {
      setError('Email and password are required.');
      return;
    }
    setBusy(true);
    try {
      if (mode === 'login') {
        const { error: err } = await signIn(form.email.trim(), form.password);
        if (err) throw err;
      } else {
        const meta = { role, full_name: form.name.trim() };
        if (role === 'patient') meta.physician_email = form.physicianEmail.trim();
        const { data, error: err } = await signUp(form.email.trim(), form.password, meta);
        if (err) throw err;
        // If email confirmation is on, no session is returned yet.
        if (!data.session) setInfo('Account created — check your email to confirm, then sign in.');
      }
    } catch (err) {
      setError(err.message || 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth">
      <div className="auth-card">
        <div className="auth-brand">
          <span className="brand-mark"><BrandLogo size={34} /></span>
          <div>
            <div className="brand-name">SYNAPSE</div>
            <div className="brand-sub">Your journey. Your health. Your future.</div>
          </div>
        </div>

        <div className="seg" style={{ marginBottom: 16 }}>
          <button className={`seg-btn ${mode === 'login' ? 'active' : ''}`} onClick={() => setMode('login')} type="button">
            <i className="ti ti-login" /><span>Sign in</span>
          </button>
          <button className={`seg-btn ${mode === 'signup' ? 'active' : ''}`} onClick={() => setMode('signup')} type="button">
            <i className="ti ti-user-plus" /><span>Create account</span>
          </button>
        </div>

        <form onSubmit={submit} className="auth-form">
          {mode === 'signup' && (
            <>
              <div className="tr" role="group" aria-label="Account type" style={{ marginBottom: 0 }}>
                <button type="button" className={`tp ${role === 'patient' ? 'active' : ''}`} onClick={() => setRole('patient')}>Patient</button>
                <button type="button" className={`tp ${role === 'physician' ? 'active' : ''}`} onClick={() => setRole('physician')}>Physician</button>
              </div>
              <input type="text" placeholder="Full name" value={form.name} onChange={set('name')} autoComplete="name" />
            </>
          )}
          <input type="email" placeholder="Email" value={form.email} onChange={set('email')} autoComplete="email" />
          <input type="password" placeholder="Password" value={form.password} onChange={set('password')} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
          {mode === 'signup' && role === 'patient' && (
            <input type="email" placeholder="Your physician's email (optional)" value={form.physicianEmail} onChange={set('physicianEmail')} />
          )}

          {error && <div className="auth-msg err"><i className="ti ti-alert-circle" />{error}</div>}
          {info && <div className="auth-msg info"><i className="ti ti-mail" />{info}</div>}

          <button className="bp2" type="submit" disabled={busy}>
            <i className="ti ti-arrow-right" />{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
          </button>
        </form>
      </div>
    </div>
  );
}
