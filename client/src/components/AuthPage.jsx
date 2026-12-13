import { useState } from 'react';

export default function AuthPage({ mode, error: sessionError, onLogin, onRegister, onNavigate }) {
  const isRegister = mode === 'register';
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setSubmitting(true);
    setFormError('');
    try {
      if (isRegister) await onRegister({ name, email, password });
      else await onLogin({ email, password });
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  function navigate(event, path) {
    event.preventDefault();
    setFormError('');
    setPassword('');
    onNavigate(path);
  }

  return (
    <div className="auth-shell">
      <header className="auth-brand">
        <h1>Renewly</h1>
        <p>Know what renews next, and what it really costs.</p>
      </header>
      <main className="auth-panel">
        <h2>{isRegister ? 'Create your account' : 'Welcome back'}</h2>
        <p className="auth-intro">
          {isRegister ? 'Start tracking your subscriptions privately.' : 'Sign in to see your subscriptions.'}
        </p>
        {(sessionError || formError) && <p className="banner" role="alert">{formError || sessionError}</p>}
        <form className="form" onSubmit={submit}>
          {isRegister && (
            <label className="field">
              <span>Name</span>
              <input autoComplete="name" maxLength="80" required value={name} onChange={(event) => setName(event.target.value)} />
            </label>
          )}
          <label className="field">
            <span>Email</span>
            <input type="email" autoComplete="email" maxLength="254" required value={email} onChange={(event) => setEmail(event.target.value)} />
          </label>
          <label className="field">
            <span>Password</span>
            <input
              type="password"
              autoComplete={isRegister ? 'new-password' : 'current-password'}
              minLength={isRegister ? 12 : undefined}
              maxLength="128"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            {isRegister && <small>Use at least 12 characters.</small>}
          </label>
          <button className="primary" disabled={submitting}>
            {submitting ? 'Please wait…' : isRegister ? 'Create account' : 'Sign in'}
          </button>
        </form>
        <p className="auth-switch">
          {isRegister ? 'Already have an account? ' : 'New to Renewly? '}
          <a href={isRegister ? '/login' : '/register'} onClick={(event) => navigate(event, isRegister ? '/login' : '/register')}>
            {isRegister ? 'Sign in' : 'Create an account'}
          </a>
        </p>
      </main>
    </div>
  );
}
