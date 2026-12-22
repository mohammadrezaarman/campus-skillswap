import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api/client';
import StatusBadge from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { computeGroupCharge, formatDateTime, formatLabel } from '../utils/format';

export default function ListingDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, rules } = useAuth();

  const [listing, setListing] = useState(null);
  const [instructor, setInstructor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Lesson request state
  const [message, setMessage] = useState('');
  const [submittingRequest, setSubmittingRequest] = useState(false);
  const [requestSuccess, setRequestSuccess] = useState('');
  const [requestError, setRequestError] = useState('');

  // Admin moderation state
  const [removeReason, setRemoveReason] = useState('');
  const [removing, setRemoving] = useState(false);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.getListing(id);
      setListing(data);
      const profile = await api.getUser(data.instructor_user_id).catch(() => null);
      setInstructor(profile);
    } catch (err) {
      setError(err.message || 'Listing could not be loaded');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  async function handleRequestLesson(e) {
    e.preventDefault();
    setRequestError('');
    setRequestSuccess('');
    setSubmittingRequest(true);
    try {
      const created = await api.createRequest(listing.listing_id, {
        ...(message.trim() ? { message: message.trim() } : {}),
      });
      setMessage('');
      setRequestSuccess(
        `Lesson request #${created.request_id} sent! Track instructor response in Requests & Sessions.`
      );
    } catch (err) {
      setRequestError(err.message || 'Could not submit lesson request');
    } finally {
      setSubmittingRequest(false);
    }
  }

  async function handleAdminRemove(e) {
    e.preventDefault();
    if (!removeReason.trim()) return;
    setRemoving(true);
    try {
      await api.adminRemoveListing(listing.listing_id, removeReason.trim());
      navigate('/listings');
    } catch (err) {
      setError(err.message || 'Failed to remove listing');
    } finally {
      setRemoving(false);
    }
  }

  if (loading) {
    return (
      <div className="card">
        <p className="muted" style={{ margin: 0 }}>
          Loading listing details...
        </p>
      </div>
    );
  }

  if (error || !listing) {
    return (
      <div className="card">
        <div className="alert alert-error">{error || 'Listing not found'}</div>
        <Link to="/listings" className="btn btn-secondary">
          ← Back to Explore
        </Link>
      </div>
    );
  }

  const isOwner = user?.user_id === listing.instructor_user_id;
  const hasCapacity =
    listing.remaining_sessions > 0 &&
    listing.remaining_hours * 60 >= listing.session_duration_minutes;
  const groupSampleCost = computeGroupCharge(listing.session_duration_minutes, 3, rules);

  return (
    <div>
      <div style={{ marginBottom: '0.9rem' }}>
        <Link to="/listings" className="subtle">
          ← Back to Explore Listings
        </Link>
      </div>

      <div className="grid-2" style={{ gridTemplateColumns: '2fr 1fr', alignItems: 'start' }}>
        <div>
          <div className="card">
            <div className="btn-row" style={{ marginBottom: '0.65rem' }}>
              <span className="badge badge-blue">{listing.category_name}</span>
              <StatusBadge value={listing.level} />
              <StatusBadge value={listing.teaching_mode} />
              <StatusBadge value={listing.listing_status} />
            </div>

            <h1 className="page-title" style={{ marginBottom: '0.65rem' }}>
              {listing.title}
            </h1>

            <p style={{ whiteSpace: 'pre-wrap', marginTop: 0 }}>{listing.description}</p>

            <div
              className="stat-grid"
              style={{ marginTop: '1.1rem', marginBottom: '1rem' }}
            >
              <div className="stat-card" style={{ background: 'var(--surface-alt)' }}>
                <div className="stat-label">Session Duration</div>
                <div className="stat-value" style={{ fontSize: '1.25rem' }}>
                  {listing.session_duration_minutes} min
                </div>
                <div className="subtle">
                  {listing.session_duration_minutes} cr (1-on-1) · ~{groupSampleCost} cr (3-person
                  group)
                </div>
              </div>

              <div className="stat-card" style={{ background: 'var(--surface-alt)' }}>
                <div className="stat-label">Remaining Sessions</div>
                <div className="stat-value" style={{ fontSize: '1.25rem' }}>
                  {listing.remaining_sessions} / {listing.offered_session_count}
                </div>
                <div className="subtle">Reusable listing capacity</div>
              </div>

              <div className="stat-card" style={{ background: 'var(--surface-alt)' }}>
                <div className="stat-label">Remaining Hours</div>
                <div className="stat-value" style={{ fontSize: '1.25rem' }}>
                  {Number(listing.remaining_hours).toFixed(2)} /{' '}
                  {Number(listing.total_teaching_hours).toFixed(2)} h
                </div>
                <div className="subtle">Scheduled &amp; completed reserved</div>
              </div>
            </div>

            <div className="grid-2" style={{ fontSize: '0.88rem' }}>
              <div>
                <strong>Platform / Venue:</strong> {listing.platform || 'Arranged upon acceptance'}
              </div>
              <div>
                <strong>Communication:</strong>{' '}
                {listing.communication_preference || 'Platform messages'}
              </div>
              <div>
                <strong>Availability:</strong> {listing.availability_notes || 'Flexible'}
              </div>
              <div>
                <strong>Published:</strong> {formatDateTime(listing.created_at)}
              </div>
            </div>

            {isOwner && (
              <div
                style={{
                  marginTop: '1rem',
                  paddingTop: '1rem',
                  borderTop: '1px solid var(--border)',
                }}
              >
                <Link to="/my-listings" className="btn btn-secondary btn-sm">
                  Manage or Edit in My Listings →
                </Link>
              </div>
            )}
          </div>

          {/* Reviews Section */}
          <div className="card">
            <h2 className="card-title">
              Learner Reviews ({listing.reviews?.length || 0})
            </h2>
            {!listing.reviews || listing.reviews.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>
                No completed lesson reviews for this listing yet.
              </p>
            ) : (
              listing.reviews.map((rev) => (
                <div
                  key={rev.review_id}
                  style={{
                    padding: '0.75rem 0',
                    borderBottom: '1px solid var(--border)',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: '0.25rem',
                    }}
                  >
                    <strong>
                      {'★'.repeat(rev.rating)}
                      {'☆'.repeat(Math.max(0, 5 - rev.rating))} ({rev.rating}/5)
                    </strong>
                    <span className="subtle">{formatDateTime(rev.created_at)}</span>
                  </div>
                  {rev.comment ? (
                    <div style={{ fontSize: '0.9rem' }}>{rev.comment}</div>
                  ) : (
                    <div className="subtle" style={{ fontStyle: 'italic' }}>
                      Rating submitted without written comment.
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        {/* Right Sidebar: Instructor Profile + Request Lesson + Admin Moderation */}
        <div>
          <div className="card">
            <h2 className="card-title">Instructor Profile</h2>
            <div style={{ fontWeight: 700, fontSize: '1.05rem', marginBottom: '0.3rem' }}>
              <Link to={`/users/${listing.instructor_user_id}`}>{listing.instructor_name}</Link>
            </div>

            {instructor && (
              <>
                <div className="subtle" style={{ marginBottom: '0.6rem' }}>
                  ⭐{' '}
                  {instructor.average_rating
                    ? `${Number(instructor.average_rating).toFixed(2)} avg (${
                        instructor.review_count
                      } review${instructor.review_count === 1 ? '' : 's'})`
                    : 'No instructor ratings yet'}
                </div>

                {instructor.affiliations?.length > 0 && (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.35rem',
                      marginBottom: '0.7rem',
                    }}
                  >
                    {instructor.affiliations.map((aff) => (
                      <span key={aff.affiliation_id} className="badge badge-green">
                        ✓ {aff.name} · {formatLabel(aff.membership_type)}
                      </span>
                    ))}
                  </div>
                )}

                {instructor.bio && (
                  <p className="muted" style={{ fontSize: '0.86rem', marginBottom: '0.6rem' }}>
                    {instructor.bio}
                  </p>
                )}

                <Link
                  to={`/users/${listing.instructor_user_id}`}
                  className="btn btn-sm btn-secondary"
                >
                  View Full Public Profile →
                </Link>
              </>
            )}
          </div>

          {/* Request Lesson Form */}
          <div className="card">
            <h2 className="card-title">Request a Lesson</h2>

            {!user ? (
              <div>
                <p className="muted" style={{ fontSize: '0.88rem' }}>
                  Sign in with a verified university account to request a lesson slot.
                </p>
                <Link to="/login" className="btn btn-primary" style={{ width: '100%' }}>
                  Sign In to Request
                </Link>
              </div>
            ) : isOwner ? (
              <div className="alert alert-info" style={{ marginBottom: 0 }}>
                You are the instructor for this listing. Manage incoming requests in{' '}
                <Link to="/requests">Requests &amp; Sessions</Link>.
              </div>
            ) : !user.pilot_eligible ? (
              <div className="alert alert-warning" style={{ marginBottom: 0 }}>
                Verified pilot institution membership is required before requesting lessons.
              </div>
            ) : listing.listing_status !== 'active' ? (
              <div className="alert alert-warning" style={{ marginBottom: 0 }}>
                This listing is currently <strong>{listing.listing_status}</strong> and not
                accepting new requests.
              </div>
            ) : !hasCapacity ? (
              <div className="alert alert-warning" style={{ marginBottom: 0 }}>
                All offered sessions or teaching hours on this listing are currently reserved.
              </div>
            ) : (
              <form onSubmit={handleRequestLesson}>
                {requestError && <div className="alert alert-error">{requestError}</div>}
                {requestSuccess && (
                  <div className="alert alert-success">
                    {requestSuccess}{' '}
                    <Link to="/requests?tab=outgoing">Open Outgoing Requests →</Link>
                  </div>
                )}

                <div className="form-group">
                  <label className="form-label" htmlFor="req-msg">
                    Message to Instructor (Optional)
                  </label>
                  <textarea
                    id="req-msg"
                    className="form-control"
                    placeholder="Share your learning goals, background, and preferred times..."
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                  />
                </div>

                <button
                  type="submit"
                  className="btn btn-primary"
                  style={{ width: '100%' }}
                  disabled={submittingRequest}
                >
                  {submittingRequest ? 'Sending Request...' : 'Send Lesson Request'}
                </button>
              </form>
            )}
          </div>

          {/* Admin Listing Removal */}
          {user?.system_role === 'admin' && listing.listing_status !== 'removed' && (
            <div className="card" style={{ borderColor: '#fecaca' }}>
              <h2 className="card-title" style={{ color: 'var(--red)' }}>
                Admin Moderation
              </h2>
              <form onSubmit={handleAdminRemove}>
                <div className="form-group">
                  <label className="form-label">Removal Reason (logged to admin_action) *</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="Policy violation reason..."
                    value={removeReason}
                    onChange={(e) => setRemoveReason(e.target.value)}
                    required
                  />
                </div>
                <button
                  type="submit"
                  className="btn btn-danger btn-sm"
                  style={{ width: '100%' }}
                  disabled={removing}
                >
                  {removing ? 'Removing...' : 'Remove Listing'}
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
