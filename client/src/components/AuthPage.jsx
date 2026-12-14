import { useEffect, useState } from 'react';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function AuthPage({ mode, error, onLogin, onRegister, onNavigate }) {
  const isRegister = mode === 'register';
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [visible, setVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setErrors({});
    setVisible(false);
  }, [mode]);

  const update = (event) => {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  };

  function validate() {
    const nextErrors = {};
    if (isRegister && !form.name.trim()) nextErrors.name = 'Enter your name';
    if (!EMAIL_PATTERN.test(form.email.trim())) nextErrors.email = 'Enter a valid email address';
    if (!form.password) nextErrors.password = 'Enter your password';
    else if (isRegister && form.password.length < 12) nextErrors.password = 'Use at least 12 characters';
    else if (isRegister && new TextEncoder().encode(form.password).length > 72) {
      nextErrors.password = 'Password must be 72 bytes or fewer';
    }
    return nextErrors;
  }

  async function submit(event) {
    event.preventDefault();
    const nextErrors = validate();
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    setSubmitting(true);
    try {
      const credentials = { email: form.email.trim(), password: form.password };
      if (isRegister) await onRegister({ ...credentials, name: form.name.trim() });
      else await onLogin(credentials);
    } catch {
      // The auth provider exposes request failures for the page to render.
    } finally {
      setSubmitting(false);
    }
  }

  const field = (name, label, input) => (
    <div className={errors[name] ? 'field invalid' : 'field'}>
      <label htmlFor={`auth-${name}`}>{label}</label>
      {input}
      {errors[name] && <em role="alert">{errors[name]}</em>}
    </div>
  );

  return (
    <div className="auth-shell">
      <header className="auth-brand">
        <h1>Renewly</h1>
        <p>Subscriptions, clearly under control.</p>
      </header>
      <section className="auth-panel" aria-labelledby="auth-heading">
        <h2 id="auth-heading">{isRegister ? 'Create your account' : 'Welcome back'}</h2>
        <p className="auth-intro">
          {isRegister ? 'Start tracking your recurring costs.' : 'Sign in to manage your subscriptions.'}
        </p>
        {error && <p className="banner" role="alert">{error}</p>}
        <form className="form" onSubmit={submit} noValidate>
          {isRegister && field('name', 'Name', (
            <input id="auth-name" name="name" autoComplete="name" value={form.name} onChange={update} maxLength={80} required />
          ))}
          {field('email', 'Email', (
            <input
              id="auth-email"
              name="email"
              type="email"
              autoComplete="email"
              value={form.email}
              onChange={update}
              maxLength={254}
              required
            />
          ))}
          {field('password', 'Password', (
            <span className="password-control">
              <input
                id="auth-password"
                name="password"
                type={visible ? 'text' : 'password'}
                autoComplete={isRegister ? 'new-password' : 'current-password'}
                value={form.password}
                onChange={update}
                required
              />
              <button
                type="button"
                className="ghost small"
                aria-label={visible ? 'Hide password' : 'Show password'}
                aria-pressed={visible}
                onClick={() => setVisible((current) => !current)}
              >
                {visible ? 'Hide' : 'Show'}
              </button>
            </span>
          ))}
          <button className="primary auth-submit" disabled={submitting}>
            {submitting ? 'Please wait…' : isRegister ? 'Create account' : 'Sign in'}
          </button>
        </form>
        <p className="auth-switch">
          {isRegister ? 'Already have an account?' : 'New to Renewly?'}{' '}
          <button
            type="button"
            className="auth-link"
            onClick={() => onNavigate(isRegister ? '/login' : '/register')}
          >
            {isRegister ? 'Sign in' : 'Create an account'}
          </button>
        </p>
      </section>
    </div>
  );
}
