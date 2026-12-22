import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function RegisterPage() {
  const { register, rules } = useAuth();
  const navigate = useNavigate();

  const [institutions, setInstitutions] = useState([]);
  const [loadingInstitutions, setLoadingInstitutions] = useState(true);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [institutionId, setInstitutionId] = useState('');
  const [membershipType, setMembershipType] = useState('student');
  const [inviterInput, setInviterInput] = useState('');
  const [bio, setBio] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    api
      .getInstitutions()
      .then((rows) => {
        if (cancelled) return;
        setInstitutions(rows || []);
        const eligible = (rows || []).find((inst) => inst.pilot_eligible);
        if (eligible) setInstitutionId(String(eligible.institution_id));
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Could not load institutions');
      })
      .finally(() => {
        if (!cancelled) setLoadingInstitutions(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    const payload = {
      full_name: fullName.trim(),
      email: email.trim(),
      password,
      institution_id: Number(institutionId),
      membership_type: membershipType,
    };

    if (bio.trim()) {
      payload.bio = bio.trim();
    }

    const inviterTrimmed = inviterInput.trim();
    if (inviterTrimmed) {
      if (inviterTrimmed.includes('@')) {
        payload.inviter_email = inviterTrimmed;
      } else if (/^\d+$/.test(inviterTrimmed)) {
        payload.inviter_user_id = Number(inviterTrimmed);
      } else {
        setError('Inviter referral must be a valid email address or numeric user ID.');
        return;
      }
    }

    setSubmitting(true);
    try {
      await register(payload);
      navigate('/listings', { replace: true });
    } catch (err) {
      setError(err.message || 'Registration failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-box" style={{ maxWidth: '580px' }}>
      <div className="card">
        <h1 className="page-title" style={{ marginBottom: '0.35rem' }}>
          Create a Campus SkillSwap Account
        </h1>
        <p className="page-subtitle" style={{ marginBottom: '1.15rem' }}>
          Verified pilot university members receive{' '}
          <strong>{rules?.WELCOME_BONUS_CREDITS ?? 120} time credits</strong> upon verification.
        </p>

        {error && <div className="alert alert-error">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label" htmlFor="reg-name">
              Full Name *
            </label>
            <input
              id="reg-name"
              type="text"
              className="form-control"
              maxLength={100}
              placeholder="e.g., Elif Yılmaz"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
          </div>

          <div className="grid-2">
            <div className="form-group">
              <label className="form-label" htmlFor="reg-email">
                Institutional Email *
              </label>
              <input
                id="reg-email"
                type="email"
                className="form-control"
                placeholder="name@ogr.deu.edu.tr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="reg-password">
                Password (8+ chars) *
              </label>
              <input
                id="reg-password"
                type="password"
                className="form-control"
                minLength={8}
                maxLength={72}
                placeholder="Minimum 8 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="grid-2">
            <div className="form-group">
              <label className="form-label" htmlFor="reg-inst">
                Institution *
              </label>
              <select
                id="reg-inst"
                className="form-control"
                value={institutionId}
                onChange={(e) => setInstitutionId(e.target.value)}
                disabled={loadingInstitutions}
                required
              >
                {institutions.length === 0 && <option value="">Loading institutions...</option>}
                {institutions.map((inst) => (
                  <option
                    key={inst.institution_id}
                    value={inst.institution_id}
                    disabled={!inst.pilot_eligible}
                  >
                    {inst.name}{' '}
                    {inst.pilot_eligible ? '(Pilot Eligible ✓)' : '(Outside Current Pilot — Disabled)'}
                  </option>
                ))}
              </select>
              <div className="help-text">
                Phase I/II pilot access is active for Dokuz Eylül University; other institutions are
                shown for future multi-university expansion.
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="reg-membership">
                Membership Type *
              </label>
              <select
                id="reg-membership"
                className="form-control"
                value={membershipType}
                onChange={(e) => setMembershipType(e.target.value)}
                required
              >
                <option value="student">Student</option>
                <option value="academic_staff">Academic Staff</option>
                <option value="administrative_staff">Administrative Staff</option>
              </select>
            </div>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="reg-inviter">
              Referral Inviter Email or User ID (Optional)
            </label>
            <input
              id="reg-inviter"
              type="text"
              className="form-control"
              placeholder="e.g., ayse.yilmaz@ogr.deu.edu.tr or 2"
              value={inviterInput}
              onChange={(e) => setInviterInput(e.target.value)}
            />
            <div className="help-text">
              Both inviter (+{rules?.REFERRAL_INVITER_BONUS ?? 30} cr) and invitee (+
              {rules?.REFERRAL_INVITEE_BONUS ?? 30} cr) earn referral credits when trigger{' '}
              <code>{rules?.REFERRAL_TRIGGER ?? 'on_verification'}</code> is met.
            </div>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="reg-bio">
              Short Bio (Optional)
            </label>
            <textarea
              id="reg-bio"
              className="form-control"
              placeholder="Skills you enjoy teaching or topics you want to learn..."
              value={bio}
              onChange={(e) => setBio(e.target.value)}
            />
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%' }}
            disabled={submitting || !institutionId}
          >
            {submitting ? 'Creating Account...' : 'Register & Sign In'}
          </button>
        </form>

        <p className="subtle" style={{ marginTop: '1rem', marginBottom: 0, textAlign: 'center' }}>
          Already registered? <Link to="/login">Sign in here</Link>
        </p>
      </div>
    </div>
  );
}
