import React, { useState } from 'react';
import { api } from './api';

interface Props {
  onLogin: (token: string, email: string) => void;
}

type Mode = 'login' | 'register';

export default function Auth({ onLogin }: Props) {
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(''); setInfo('');
    if (password.length < 6) { setError('Password must be at least 6 characters.'); return; }
    setLoading(true);
    try {
      if (mode === 'register') {
        await api.register(email, password);
        setInfo('Account created! Please sign in.');
        setMode('login');
      } else {
        const data = await api.login(email, password);
        if (data.access_token) onLogin(data.access_token, email);
        else setError('Login failed – no token returned.');
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-brand">
          <span className="auth-shield">🛡️</span>
          <h1>Governance<span className="brand-accent">.AI</span></h1>
          <p>Enterprise Agentic Security Suite</p>
        </div>

        {error && <div className="auth-alert error">{error}</div>}
        {info  && <div className="auth-alert info">{info}</div>}

        <form onSubmit={submit}>
          <div className="field">
            <label>Email</label>
            <input type="email" value={email} onChange={e => setEmail(e.target.value)} required placeholder="you@company.com" />
          </div>
          <div className="field">
            <label>Password</label>
            <input type="password" value={password} onChange={e => setPassword(e.target.value)} required placeholder="••••••••" />
          </div>
          <button type="submit" className="btn-primary" disabled={loading}>
            {loading ? 'Please wait…' : mode === 'login' ? 'Sign In' : 'Create Account'}
          </button>
        </form>

        <p className="auth-switch">
          {mode === 'login'
            ? <>No account? <a href="#" onClick={e => { e.preventDefault(); setMode('register'); setError(''); setInfo(''); }}>Register</a></>
            : <>Have an account? <a href="#" onClick={e => { e.preventDefault(); setMode('login'); setError(''); setInfo(''); }}>Sign In</a></>}
        </p>
      </div>
    </div>
  );
}
