import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function LoginPage() {
  const { login, rules } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = location.state?.from || '/listings';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(email.trim(), password);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(err.message || 'Sign-in failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-box">
      <div className="card">
        <h1 className="page-title" style={{ marginBottom: '0.35rem' }}>
          Sign in to Campus SkillSwap
        </h1>
        <p className="page-subtitle" style={{ marginBottom: '1.2rem' }}>
          Exchange university knowledge using minute-based time credits.
        </p>

        {error && <div className="alert alert-error">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label" htmlFor="login-email">
              University Email
            </label>
            <input
              id="login-email"
              type="email"
              className="form-control"
              placeholder="name.surname@ogr.deu.edu.tr"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="login-password">
              Password
            </label>
            <input
              id="login-password"
              type="password"
              className="form-control"
              placeholder="At least 8 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={8}
              required
              autoComplete="current-password"
            />
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%' }}
            disabled={submitting}
          >
            {submitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <div className="alert alert-info" style={{ marginTop: '1.1rem', marginBottom: 0 }}>
          <div>
            <strong>Pilot Registration Tip:</strong>{' '}
            {rules?.AUTO_VERIFY_DEU_EMAIL
              ? `Registering with a DEU domain (${(rules.ALLOWED_AUTO_VERIFY_DOMAINS || []).join(
                  ', '
                )}) auto-verifies in demo mode and awards ${
                  rules.WELCOME_BONUS_CREDITS ?? 120
                } welcome credits.`
              : 'New registrations are verified by a platform administrator.'}
          </div>
          <div style={{ marginTop: '0.4rem' }}>
            Don&apos;t have an account yet? <Link to="/register">Create a member account →</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
