import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import StatusBadge from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { formatDateTime, formatLabel } from '../utils/format';

export default function ProfilePage() {
  const { user, refreshMe } = useAuth();
  const [fullName, setFullName] = useState('');
  const [bio, setBio] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    if (user) {
      setFullName(user.full_name || '');
      setBio(user.bio || '');
    }
  }, [user]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setFeedback('');
    setSaving(true);
    try {
      await api.updateMe({
        full_name: fullName.trim(),
        bio: bio.trim() || null,
      });
      await refreshMe();
      setFeedback('Your profile has been updated.');
    } catch (err) {
      setError(err.message || 'Could not update profile');
    } finally {
      setSaving(false);
    }
  }

  if (!user) return null;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">My Account &amp; Profile</h1>
          <p className="page-subtitle">
            Manage your public name, bio, and inspect your verified institutional affiliations.
          </p>
        </div>
        <Link to={`/users/${user.user_id}`} className="btn btn-secondary">
          View Public Profile →
        </Link>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {feedback && <div className="alert alert-success">{feedback}</div>}

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <div className="card">
          <h2 className="card-title">Edit Profile Details</h2>
          {!user.pilot_eligible ? (
            <div className="alert alert-warning" style={{ marginBottom: 0 }}>
              Profile editing unlocks once your pilot institutional affiliation is verified.
            </div>
          ) : (
            <form onSubmit={handleSubmit}>
              <div className="form-group">
                <label className="form-label" htmlFor="prof-name">
                  Full Name *
                </label>
                <input
                  id="prof-name"
                  type="text"
                  maxLength={100}
                  className="form-control"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="prof-bio">
                  Public Bio
                </label>
                <textarea
                  id="prof-bio"
                  className="form-control"
                  placeholder="Share your academic department, teaching experience, and learning interests..."
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                />
              </div>

              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving...' : 'Save Profile'}
              </button>
            </form>
          )}
        </div>

        <div className="card">
          <h2 className="card-title">Account &amp; Affiliation Summary</h2>
          <div style={{ display: 'grid', gap: '0.5rem', fontSize: '0.9rem', marginBottom: '1rem' }}>
            <div>
              <strong>User ID:</strong> <span className="mono">#{user.user_id}</span>
            </div>
            <div>
              <strong>Email:</strong> {user.email}
            </div>
            <div>
              <strong>System Role:</strong> <StatusBadge value={user.system_role} />
            </div>
            <div>
              <strong>Account Status:</strong> <StatusBadge value={user.account_status} /> ·{' '}
              <StatusBadge value={user.verification_status} />
            </div>
            <div>
              <strong>Time-Credit Balance:</strong>{' '}
              <Link to="/wallet">
                <strong>{user.balance ?? 0} credits</strong>
              </Link>
            </div>
            <div>
              <strong>Member Since:</strong> {formatDateTime(user.created_at)}
            </div>
          </div>

          <h3 style={{ fontSize: '0.95rem', margin: '0 0 0.5rem' }}>Institutional Affiliations</h3>
          {!user.affiliations || user.affiliations.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>
              No affiliations recorded.
            </p>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Institution</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th>Verified At</th>
                  </tr>
                </thead>
                <tbody>
                  {user.affiliations.map((a) => (
                    <tr key={a.affiliation_id}>
                      <td>{a.name}</td>
                      <td>{formatLabel(a.membership_type)}</td>
                      <td>
                        <StatusBadge value={a.affiliation_status} />
                      </td>
                      <td className="subtle">{formatDateTime(a.verified_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
