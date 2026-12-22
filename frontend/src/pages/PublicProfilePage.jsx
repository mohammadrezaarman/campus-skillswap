import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api/client';
import StatusBadge from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { formatLabel } from '../utils/format';

export default function PublicProfilePage() {
  const { id } = useParams();
  const { user: currentUser } = useAuth();
  const [profile, setProfile] = useState(null);
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    Promise.all([
      api.getUser(id),
      api
        .getListings({ instructor_user_id: Number(id), status: 'active', limit: 50 })
        .catch(() => []),
    ])
      .then(([userData, listingRows]) => {
        if (cancelled) return;
        setProfile(userData);
        setListings(listingRows || []);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Could not load member profile');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (loading) {
    return (
      <div className="card">
        <p className="muted" style={{ margin: 0 }}>
          Loading member profile...
        </p>
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="card">
        <div className="alert alert-error">{error || 'User not found'}</div>
        <Link to="/listings" className="btn btn-secondary">
          ← Back to Explore
        </Link>
      </div>
    );
  }

  return (
    <div>
      <div className="card" style={{ marginBottom: '1.25rem' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: '1rem',
            flexWrap: 'wrap',
          }}
        >
          <div>
            <h1 className="page-title" style={{ marginBottom: '0.35rem' }}>
              {profile.full_name}
            </h1>
            {profile.email && (
              <div className="subtle" style={{ marginBottom: '0.5rem' }}>
                {profile.email}
              </div>
            )}
            <div className="btn-row" style={{ marginBottom: '0.75rem' }}>
              {profile.affiliations?.length > 0 ? (
                profile.affiliations.map((a) => (
                  <span key={a.affiliation_id} className="badge badge-green">
                    ✓ {a.name} · {formatLabel(a.membership_type)}
                  </span>
                ))
              ) : (
                <span className="badge badge-slate">No public verified affiliations</span>
              )}
            </div>
            <p style={{ margin: 0 }}>
              {profile.bio || <span className="muted">No bio provided.</span>}
            </p>
          </div>

          <div style={{ textAlign: 'right' }}>
            <div className="stat-card" style={{ background: 'var(--surface-alt)' }}>
              <div className="stat-label">Instructor Rating</div>
              <div className="stat-value" style={{ fontSize: '1.35rem' }}>
                {profile.average_rating
                  ? `⭐ ${Number(profile.average_rating).toFixed(2)} / 5`
                  : 'No ratings'}
              </div>
              <div className="subtle">
                {profile.review_count || 0} completed lesson review
                {profile.review_count === 1 ? '' : 's'}
              </div>
            </div>
            {currentUser?.user_id === profile.user_id && (
              <Link
                to="/profile"
                className="btn btn-sm btn-secondary"
                style={{ marginTop: '0.6rem' }}
              >
                Edit My Profile
              </Link>
            )}
          </div>
        </div>
      </div>

      <h2 className="card-title">Active Teaching Listings ({listings.length})</h2>
      {listings.length === 0 ? (
        <div className="empty-state">
          <p className="muted" style={{ margin: 0 }}>
            This member has no active teaching listings at the moment.
          </p>
        </div>
      ) : (
        <div className="grid-listings">
          {listings.map((item) => (
            <div key={item.listing_id} className="card listing-card">
              <div>
                <div className="btn-row" style={{ marginBottom: '0.45rem' }}>
                  <span className="badge badge-blue">{item.category_name}</span>
                  <StatusBadge value={item.level} />
                  <StatusBadge value={item.teaching_mode} />
                </div>
                <h3 style={{ margin: '0 0 0.4rem', fontSize: '1.05rem' }}>
                  <Link to={`/listings/${item.listing_id}`}>{item.title}</Link>
                </h3>
                <p className="muted" style={{ fontSize: '0.87rem', margin: 0 }}>
                  {item.description}
                </p>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  paddingTop: '0.6rem',
                  borderTop: '1px solid var(--border)',
                  fontSize: '0.84rem',
                }}
              >
                <strong>{item.session_duration_minutes} min / session</strong>
                <Link to={`/listings/${item.listing_id}`} className="btn btn-sm btn-primary">
                  View Listing →
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
