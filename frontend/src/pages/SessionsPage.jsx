import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api/client';
import StatusBadge from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { computeGroupCharge, formatDateTime } from '../utils/format';

export default function SessionsPage() {
  const { id: routeSessionId } = useParams();
  const navigate = useNavigate();
  const { user, rules, refreshMe } = useAuth();

  const [sessions, setSessions] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedSession, setSelectedSession] = useState(null);
  const [acceptedInstructorRequests, setAcceptedInstructorRequests] = useState([]);
  const [userNames, setUserNames] = useState({});
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  // Add group participant state
  const [addRequestId, setAddRequestId] = useState('');
  const [addingParticipant, setAddingParticipant] = useState(false);

  // Cancel modal state
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);

  // Confirm state
  const [confirming, setConfirming] = useState(false);

  // Review form state
  const minRating = rules?.RATING_MIN ?? 1;
  const maxRating = rules?.RATING_MAX ?? 5;
  const [rating, setRating] = useState(null);
  const selectedRating = rating ?? maxRating;
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const resolveNames = useCallback(async (ids) => {
    const unique = [...new Set(ids.filter(Boolean))];
    if (!unique.length) return;
    const pairs = await Promise.all(
      unique.map(async (uid) => {
        const p = await api.getUserCached(uid);
        return [uid, p?.full_name || `User #${uid}`];
      })
    );
    setUserNames((prev) => ({ ...prev, ...Object.fromEntries(pairs) }));
  }, []);

  const loadSessionDetail = useCallback(
    async (sessionId) => {
      if (!sessionId) {
        setSelectedSession(null);
        return;
      }
      setDetailLoading(true);
      try {
        const detail = await api.getSession(sessionId);
        setSelectedSession(detail);
        await resolveNames([
          detail.instructor_user_id,
          ...(detail.participants || []).map((p) => p.learner_user_id),
        ]);
      } catch (err) {
        setError(err.message || 'Could not load session detail');
      } finally {
        setDetailLoading(false);
      }
    },
    [resolveNames]
  );

  const loadSessions = useCallback(async () => {
    if (!user?.pilot_eligible) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [rows, acceptedReqs] = await Promise.all([
        api.getSessions(),
        api.getRequests({ role: 'instructor', status: 'accepted' }).catch(() => []),
      ]);
      setSessions(rows || []);
      setAcceptedInstructorRequests(acceptedReqs || []);
      await resolveNames([
        ...(rows || []).map((s) => s.instructor_user_id),
        ...(acceptedReqs || []).map((r) => r.learner_user_id),
      ]);

      const targetId = routeSessionId || rows?.[0]?.session_id;
      if (targetId) {
        await loadSessionDetail(targetId);
      } else {
        setSelectedSession(null);
      }
    } catch (err) {
      setError(err.message || 'Could not load sessions');
    } finally {
      setLoading(false);
    }
  }, [user, routeSessionId, loadSessionDetail, resolveNames]);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  async function handleConfirm() {
    if (!selectedSession) return;
    setError('');
    setFeedback('');
    setConfirming(true);
    try {
      await api.confirmSession(selectedSession.session_id);
      await refreshMe();
      setFeedback(
        `Confirmation recorded for Session #${selectedSession.session_id}. Once instructor and all active learners confirm, credits settle automatically.`
      );
      await loadSessions();
    } catch (err) {
      setError(err.message || 'Confirmation failed');
    } finally {
      setConfirming(false);
    }
  }

  async function handleCancelSubmit(e) {
    e.preventDefault();
    if (!selectedSession) return;
    setError('');
    setFeedback('');
    setCancelling(true);
    try {
      const c = await api.cancelSession(selectedSession.session_id, cancelReason.trim());
      await refreshMe();
      setCancelModalOpen(false);
      setCancelReason('');
      const policy = c.cancellation_type.replace('_', ' ');
      setFeedback(isInstructor
        ? `Session #${selectedSession.session_id} cancelled (${policy}).`
        : `Your participation in Session #${selectedSession.session_id} was cancelled (${policy}).`);
      if (!isInstructor && routeSessionId) navigate('/sessions', { replace: true });
      else await loadSessions();
    } catch (err) {
      setError(err.message || 'Cancellation failed');
    } finally {
      setCancelling(false);
    }
  }

  async function handleAddParticipant(e) {
    e.preventDefault();
    if (!selectedSession || !addRequestId) return;
    setError('');
    setFeedback('');
    setAddingParticipant(true);
    try {
      await api.addSessionParticipant(selectedSession.session_id, Number(addRequestId));
      setAddRequestId('');
      setFeedback(`Added participant to Group Session #${selectedSession.session_id}.`);
      await loadSessions();
    } catch (err) {
      setError(err.message || 'Could not add group participant');
    } finally {
      setAddingParticipant(false);
    }
  }

  async function handleReviewSubmit(e) {
    e.preventDefault();
    if (!selectedSession) return;
    setError('');
    setFeedback('');
    setSubmittingReview(true);
    try {
      const created = await api.createReview(selectedSession.session_id, {
        rating: Number(selectedRating),
        ...(reviewComment.trim() ? { comment: reviewComment.trim() } : {}),
      });
      setReviewComment('');
      setRating(null);
      setSelectedSession((current) => current?.session_id === selectedSession.session_id
        ? { ...current, my_review: created }
        : current);
      setFeedback('Review submitted.');
    } catch (err) {
      await loadSessionDetail(selectedSession.session_id);
      setError(err.message || 'Could not submit review');
    } finally {
      setSubmittingReview(false);
    }
  }

  const filteredSessions = sessions.filter((s) => {
    if (statusFilter === 'all') return true;
    if (statusFilter === 'other') {
      return s.session_status === 'cancelled' || s.session_status === 'disputed';
    }
    return s.session_status === statusFilter;
  });

  const isInstructor =
    selectedSession && user && selectedSession.instructor_user_id === user.user_id;
  const myParticipant =
    selectedSession?.participants?.find((p) => p.learner_user_id === user?.user_id) || null;

  const alreadyConfirmed = isInstructor
    ? Boolean(selectedSession?.instructor_confirmed_at)
    : Boolean(myParticipant?.learner_confirmed_at);

  const cutoffHours = rules?.FREE_CANCELLATION_CUTOFF_HOURS ?? 2;
  const latePenalty = rules?.LATE_CANCELLATION_PENALTY_CREDITS ?? 15;
  const isCurrentlyLate =
    selectedSession &&
    new Date(selectedSession.scheduled_at).getTime() < Date.now() + cutoffHours * 3600 * 1000;

  const canAddGroupParticipants =
    isInstructor &&
    selectedSession?.session_type === 'group' &&
    selectedSession?.session_status === 'scheduled' &&
    new Date(selectedSession.scheduled_at).getTime() > Date.now() &&
    !selectedSession.instructor_confirmed_at &&
    !(selectedSession.participants || []).some((p) => p.learner_confirmed_at) &&
    (selectedSession.participants || []).length < (rules?.GROUP_MAX_PARTICIPANTS ?? 10);

  const enrolledLearnerIds = new Set(
    [
      ...(selectedSession?.participants || []).map((p) => p.learner_user_id),
      ...(selectedSession?.cancelled_learner_ids || []),
    ]
  );
  const candidateAddRequests = acceptedInstructorRequests.filter(
    (r) =>
      r.listing_id === selectedSession?.listing_id &&
      !r.request_used &&
      !enrolledLearnerIds.has(r.learner_user_id)
  );

  const participantCount = Math.max(1, selectedSession?.participants?.length || 1);
  const perLearnerCredits = selectedSession
    ? selectedSession.session_type === 'group'
      ? computeGroupCharge(selectedSession.duration_minutes, Math.max(2, participantCount), rules)
      : selectedSession.duration_minutes
    : 0;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Teaching Sessions</h1>
          <p className="page-subtitle">
            Inspect meeting links, confirm completion to trigger atomic credit transfers, cancel with
            cutoff transparency, and review completed lessons.
          </p>
        </div>
        <div className="btn-row">
          <Link to="/requests" className="btn btn-secondary">
            ← Lesson Requests
          </Link>
          <Link to="/sessions" className="btn btn-primary">
            Teaching Sessions
          </Link>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {feedback && <div className="alert alert-success">{feedback}</div>}

      <div className="tabs">
        {[
          ['all', `All (${sessions.length})`],
          [
            'scheduled',
            `Scheduled (${sessions.filter((s) => s.session_status === 'scheduled').length})`,
          ],
          [
            'completed',
            `Completed (${sessions.filter((s) => s.session_status === 'completed').length})`,
          ],
          [
            'other',
            `Cancelled / Disputed (${
              sessions.filter((s) => ['cancelled', 'disputed'].includes(s.session_status)).length
            })`,
          ],
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`tab-btn${statusFilter === key ? ' active' : ''}`}
            onClick={() => setStatusFilter(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="card">
          <p className="muted" style={{ margin: 0 }}>
            Loading teaching sessions...
          </p>
        </div>
      ) : sessions.length === 0 ? (
        <div className="empty-state">
          <p style={{ margin: '0 0 0.5rem', fontWeight: 600 }}>No teaching sessions yet.</p>
          <p className="subtle" style={{ margin: '0 0 0.9rem' }}>
            Schedule a session from accepted requests in the Lesson Requests tab.
          </p>
          <Link to="/requests" className="btn btn-primary btn-sm">
            Go to Lesson Requests
          </Link>
        </div>
      ) : (
        <div className="grid-2 sessions-layout">
          {/* Sessions List */}
          <div className="card">
            <h2 className="card-title">Your Sessions</h2>
            <div style={{ display: 'grid', gap: '0.6rem' }}>
              {filteredSessions.map((s) => {
                const active = selectedSession?.session_id === s.session_id;
                const roleLabel =
                  s.instructor_user_id === user?.user_id ? 'Instructor' : 'Learner';
                return (
                  <div
                    key={s.session_id}
                    onClick={() => navigate(`/sessions/${s.session_id}`)}
                    style={{
                      padding: '0.8rem',
                      borderRadius: 'var(--radius-sm)',
                      border: active
                        ? '2px solid var(--primary)'
                        : '1px solid var(--border)',
                      background: active ? 'var(--primary-soft)' : 'var(--surface)',
                      cursor: 'pointer',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '0.4rem',
                        marginBottom: '0.35rem',
                      }}
                    >
                      <span className="mono" style={{ fontWeight: 700, fontSize: '0.84rem' }}>
                        Session #{s.session_id} · {roleLabel}
                      </span>
                      <div className="btn-row" style={{ gap: '0.3rem' }}>
                        <StatusBadge value={s.session_type} />
                        <StatusBadge value={s.session_status} />
                      </div>
                    </div>
                    <div style={{ fontWeight: 600, marginBottom: '0.2rem' }}>{s.title}</div>
                    <div className="subtle">
                      📅 {formatDateTime(s.scheduled_at)} · {s.duration_minutes} min
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Selected Session Detail */}
          <div className="card">
            {detailLoading ? (
              <p className="muted" style={{ margin: 0 }}>
                Loading session details...
              </p>
            ) : !selectedSession ? (
              <p className="muted" style={{ margin: 0 }}>
                Select a session from the left to view roster and actions.
              </p>
            ) : (
              <>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: '0.75rem',
                    marginBottom: '0.75rem',
                    flexWrap: 'wrap',
                  }}
                >
                  <div>
                    <div className="subtle">Session #{selectedSession.session_id}</div>
                    <h2 className="card-title" style={{ margin: '0.15rem 0' }}>
                      <Link to={`/listings/${selectedSession.listing_id}`}>
                        {selectedSession.title}
                      </Link>
                    </h2>
                  </div>
                  <div className="btn-row">
                    <StatusBadge value={selectedSession.session_type} />
                    <StatusBadge value={selectedSession.session_status} />
                  </div>
                </div>

                <div
                  style={{
                    background: 'var(--surface-alt)',
                    border: '1px solid var(--border)',
                    borderRadius: 'var(--radius-sm)',
                    padding: '0.85rem',
                    marginBottom: '1rem',
                    fontSize: '0.88rem',
                  }}
                >
                  <div>
                    <strong>Instructor:</strong>{' '}
                    <Link to={`/users/${selectedSession.instructor_user_id}`}>
                      {userNames[selectedSession.instructor_user_id] ||
                        `User #${selectedSession.instructor_user_id}`}
                    </Link>{' '}
                    {isInstructor && <span className="badge badge-blue">You</span>}
                  </div>
                  <div>
                    <strong>Scheduled Start:</strong> {formatDateTime(selectedSession.scheduled_at)}
                  </div>
                  <div>
                    <strong>Duration &amp; Rate:</strong> {selectedSession.duration_minutes} min ·{' '}
                    <strong>{perLearnerCredits} credits</strong> per learner
                  </div>
                  <div>
                    <strong>Meeting Details:</strong>{' '}
                    {selectedSession.meeting_details ? (
                      /^https?:\/\//i.test(selectedSession.meeting_details) ? (
                        <a
                          href={selectedSession.meeting_details}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {selectedSession.meeting_details}
                        </a>
                      ) : (
                        selectedSession.meeting_details
                      )
                    ) : (
                      <span className="subtle">Not specified</span>
                    )}
                  </div>
                </div>

                {/* Confirmation Roster */}
                <h3 style={{ fontSize: '0.95rem', margin: '0 0 0.5rem' }}>
                  Completion Confirmation Roster
                </h3>
                <div className="table-wrap" style={{ marginBottom: '1rem' }}>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Role / Member</th>
                        <th>Status</th>
                        <th>Confirmed At</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td>
                          <strong>Instructor:</strong>{' '}
                          {userNames[selectedSession.instructor_user_id] ||
                            `User #${selectedSession.instructor_user_id}`}
                        </td>
                        <td>
                          <StatusBadge
                            value={
                              selectedSession.instructor_confirmed_at ? 'completed' : 'pending'
                            }
                            label={
                              selectedSession.instructor_confirmed_at ? 'Confirmed' : 'Awaiting'
                            }
                          />
                        </td>
                        <td className="subtle">
                          {formatDateTime(selectedSession.instructor_confirmed_at)}
                        </td>
                      </tr>
                      {(selectedSession.participants || []).map((p) => (
                        <tr key={p.participant_id}>
                          <td>
                            <strong>Learner:</strong>{' '}
                            <Link to={`/users/${p.learner_user_id}`}>
                              {userNames[p.learner_user_id] || `User #${p.learner_user_id}`}
                            </Link>{' '}
                            <span className="subtle">(Req #{p.request_id})</span>
                          </td>
                          <td>
                            <StatusBadge value={p.participation_status} />
                          </td>
                          <td className="subtle">{formatDateTime(p.learner_confirmed_at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Scheduled Session Actions: Confirm & Cancel */}
                {selectedSession.session_status === 'scheduled' &&
                  (isInstructor || myParticipant) && (
                    <div className="btn-row" style={{ marginBottom: '1rem' }}>
                      <button
                        type="button"
                        className="btn btn-success"
                        disabled={confirming || alreadyConfirmed}
                        onClick={handleConfirm}
                      >
                        {alreadyConfirmed
                          ? '✓ You Confirmed Completion'
                          : confirming
                          ? 'Confirming...'
                          : '✓ Confirm Lesson Completion'}
                      </button>

                      <button
                        type="button"
                        className="btn btn-danger"
                        onClick={() => setCancelModalOpen(true)}
                      >
                        Cancel Session
                      </button>
                    </div>
                  )}

                {/* Add Group Participant */}
                {canAddGroupParticipants && (
                  <form
                    onSubmit={handleAddParticipant}
                    style={{
                      padding: '0.85rem',
                      background: 'var(--surface-alt)',
                      border: '1px solid var(--border)',
                      borderRadius: 'var(--radius-sm)',
                      marginBottom: '1rem',
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: '0.45rem' }}>
                      Add Accepted Learner to Group Roster
                    </div>
                    {candidateAddRequests.length === 0 ? (
                      <div className="subtle">
                        No additional unused accepted requests for this listing right now.
                      </div>
                    ) : (
                      <div className="btn-row">
                        <select
                          className="form-control"
                          style={{ flex: 1 }}
                          value={addRequestId}
                          onChange={(e) => setAddRequestId(e.target.value)}
                          required
                        >
                          <option value="">Select accepted request...</option>
                          {candidateAddRequests.map((r) => (
                            <option key={r.request_id} value={r.request_id}>
                              Request #{r.request_id} —{' '}
                              {userNames[r.learner_user_id] || `User #${r.learner_user_id}`}
                            </option>
                          ))}
                        </select>
                        <button
                          type="submit"
                          className="btn btn-primary btn-sm"
                          disabled={addingParticipant || !addRequestId}
                        >
                          {addingParticipant ? 'Adding...' : '+ Add Participant'}
                        </button>
                      </div>
                    )}
                  </form>
                )}

                {selectedSession.my_review && (
                  <p className="subtle">Your review was submitted. Rating: {selectedSession.my_review.rating}.</p>
                )}
                {/* Write Review Form for Completed Attended Learners */}
                {selectedSession.session_status === 'completed' &&
                  myParticipant?.participation_status === 'attended' && !selectedSession.my_review && (
                    <form
                      onSubmit={handleReviewSubmit}
                      style={{
                        paddingTop: '1rem',
                        borderTop: '1px solid var(--border)',
                      }}
                    >
                      <h3 style={{ fontSize: '0.98rem', margin: '0 0 0.6rem' }}>
                        Write a Lesson Review
                      </h3>
                      <div className="grid-2">
                        <div className="form-group">
                          <label className="form-label" htmlFor="session-review-rating">
                            Rating ({minRating}–{maxRating}) *
                          </label>
                          <input
                            id="session-review-rating"
                            type="number"
                            className="form-control"
                            min={minRating}
                            max={maxRating}
                            value={selectedRating}
                            onChange={(e) => setRating(e.target.value)}
                            required
                          />
                        </div>
                      </div>
                      <div className="form-group">
                        <label className="form-label">Comment (Optional)</label>
                        <textarea
                          className="form-control"
                          placeholder="How was the explanation clarity, pacing, and practice material?"
                          value={reviewComment}
                          onChange={(e) => setReviewComment(e.target.value)}
                        />
                      </div>
                      <button
                        type="submit"
                        className="btn btn-primary btn-sm"
                        disabled={submittingReview}
                      >
                        {submittingReview ? 'Submitting Review...' : 'Submit Review'}
                      </button>
                    </form>
                  )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Cancel Session Modal */}
      {cancelModalOpen && selectedSession && (
        <div className="modal-backdrop" onClick={() => setCancelModalOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="card-title" style={{ margin: 0 }}>
                Cancel Session #{selectedSession.session_id}
              </h2>
              <button
                type="button"
                className="btn btn-sm btn-secondary"
                onClick={() => setCancelModalOpen(false)}
              >
                ✕
              </button>
            </div>

            <div className={`alert ${isCurrentlyLate ? 'alert-warning' : 'alert-info'}`}>
              <div>
                <strong>Platform Cancellation Policy (from /api/rules):</strong>
              </div>
              <ul style={{ margin: '0.4rem 0 0', paddingLeft: '1.2rem' }}>
                <li>
                  Free cancellation cutoff: <strong>{cutoffHours} hours</strong> before scheduled
                  start.
                </li>
                <li>
                  Late cancellation penalty: <strong>{latePenalty} credits</strong>{' '}
                  {isInstructor
                    ? 'paid to each active enrolled learner (in participant ID order).'
                    : 'transferred to the instructor.'}
                </li>
                <li>
                  Current status for this session:{' '}
                  <strong>
                    {isCurrentlyLate
                      ? `LATE CANCELLATION (${latePenalty} cr penalty applies)`
                      : 'FREE CANCELLATION (0 cr penalty)'}
                  </strong>
                </li>
              </ul>
            </div>

            <form onSubmit={handleCancelSubmit}>
              <div className="form-group">
                <label className="form-label">Cancellation Reason (Optional)</label>
                <textarea
                  className="form-control"
                  placeholder="Explain why you need to cancel..."
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                />
              </div>
              <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setCancelModalOpen(false)}
                >
                  Keep Session
                </button>
                <button type="submit" className="btn btn-danger" disabled={cancelling}>
                  {cancelling ? 'Cancelling...' : 'Confirm Cancellation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
