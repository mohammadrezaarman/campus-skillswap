import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api/client';
import StatusBadge from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { computeGroupCharge, formatDateTime } from '../utils/format';

function defaultFutureLocalDateTime() {
  const d = new Date(Date.now() + 24 * 3600 * 1000);
  d.setMinutes(0, 0, 0);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export default function RequestsPage() {
  const { user, rules } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') === 'outgoing' ? 'outgoing' : 'incoming';

  const [incoming, setIncoming] = useState([]);
  const [outgoing, setOutgoing] = useState([]);
  const [usedRequestIds, setUsedRequestIds] = useState(new Set());
  const [userNames, setUserNames] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  // Schedule Session builder state
  const [scheduleListingId, setScheduleListingId] = useState('');
  const [selectedRequestIds, setSelectedRequestIds] = useState([]);
  const [sessionType, setSessionType] = useState('individual');
  const [scheduledLocal, setScheduledLocal] = useState(defaultFutureLocalDateTime);
  const [durationMinutes, setDurationMinutes] = useState('');
  const [meetingDetails, setMeetingDetails] = useState('https://meet.google.com/');
  const [scheduling, setScheduling] = useState(false);

  const loadData = useCallback(async () => {
    if (!user?.pilot_eligible) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [inRows, outRows, sessions] = await Promise.all([
        api.getRequests({ role: 'instructor' }),
        api.getRequests({ role: 'learner' }),
        api.getSessions().catch(() => []),
      ]);
      setIncoming(inRows || []);
      setOutgoing(outRows || []);

      // Fetch participants of instructor's sessions so we know which accepted requests are already enrolled
      const myInstructorSessions = (sessions || []).filter(
        (s) => s.instructor_user_id === user.user_id
      );
      const sessionDetails = await Promise.all(
        myInstructorSessions.map((s) => api.getSession(s.session_id).catch(() => null))
      );
      const used = new Set();
      for (const det of sessionDetails) {
        for (const p of det?.participants || []) {
          used.add(p.request_id);
        }
      }
      setUsedRequestIds(used);

      // Resolve user names for display
      const idsToResolve = new Set([
        ...(inRows || []).map((r) => r.learner_user_id),
        ...(outRows || []).map((r) => r.instructor_user_id),
      ]);
      const entries = await Promise.all(
        [...idsToResolve].map(async (uid) => {
          const profile = await api.getUserCached(uid);
          return [uid, profile?.full_name || `User #${uid}`];
        })
      );
      setUserNames(Object.fromEntries(entries));
    } catch (err) {
      setError(err.message || 'Could not load lesson requests');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleRequestDecision(requestId, nextStatus) {
    setError('');
    setFeedback('');
    try {
      await api.updateRequestStatus(requestId, nextStatus);
      window.dispatchEvent(new CustomEvent('skillswap:notifications-refresh'));
      setFeedback(`Request #${requestId} marked as ${nextStatus}.`);
      await loadData();
    } catch (err) {
      setError(err.message || 'Could not update request');
    }
  }

  // Accepted incoming requests that haven't been enrolled into an active/completed session
  const availableAccepted = incoming.filter(
    (r) => r.request_status === 'accepted' && !usedRequestIds.has(r.request_id)
  );
  const listingsWithAccepted = Array.from(
    new Map(availableAccepted.map((r) => [r.listing_id, { listing_id: r.listing_id, title: r.title }])).values()
  );

  useEffect(() => {
    if (!scheduleListingId && listingsWithAccepted.length > 0) {
      const firstId = String(listingsWithAccepted[0].listing_id);
      setScheduleListingId(firstId);
    }
  }, [listingsWithAccepted, scheduleListingId]);

  const requestsForSelectedListing = availableAccepted.filter(
    (r) => String(r.listing_id) === String(scheduleListingId)
  );

  function toggleRequestSelection(reqId) {
    setSelectedRequestIds((prev) => {
      if (sessionType === 'individual') {
        return prev.includes(reqId) ? [] : [reqId];
      }
      return prev.includes(reqId) ? prev.filter((id) => id !== reqId) : [...prev, reqId];
    });
  }

  async function handleScheduleSession(e) {
    e.preventDefault();
    setError('');
    setFeedback('');

    const parsedDate = new Date(scheduledLocal);
    if (Number.isNaN(parsedDate.getTime()) || parsedDate.getTime() <= Date.now()) {
      setError('Please pick a future scheduled date and time.');
      return;
    }

    const minGroup = rules?.GROUP_MIN_PARTICIPANTS ?? 2;
    const maxGroup = rules?.GROUP_MAX_PARTICIPANTS ?? 10;
    if (sessionType === 'individual' && selectedRequestIds.length !== 1) {
      setError('Select exactly 1 accepted request for an individual session.');
      return;
    }
    if (
      sessionType === 'group' &&
      (selectedRequestIds.length < minGroup || selectedRequestIds.length > maxGroup)
    ) {
      setError(
        `Group sessions require between ${minGroup} and ${maxGroup} distinct accepted requests.`
      );
      return;
    }

    setScheduling(true);
    try {
      const payload = {
        listing_id: Number(scheduleListingId),
        session_type: sessionType,
        request_ids: selectedRequestIds,
        scheduled_at: parsedDate.toISOString(),
        ...(durationMinutes ? { duration_minutes: Number(durationMinutes) } : {}),
        ...(meetingDetails.trim() ? { meeting_details: meetingDetails.trim() } : {}),
      };
      const created = await api.createSession(payload);
      navigate(`/sessions/${created.session_id}`);
    } catch (err) {
      setError(err.message || 'Could not schedule session');
    } finally {
      setScheduling(false);
    }
  }

  const previewDuration = Number(durationMinutes) || 60;
  const previewLearnerCost =
    sessionType === 'group'
      ? computeGroupCharge(previewDuration, Math.max(2, selectedRequestIds.length), rules)
      : previewDuration;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Requests &amp; Sessions</h1>
          <p className="page-subtitle">
            Review lesson requests, schedule 1-on-1 or group sessions, and manage confirmations.
          </p>
        </div>
        <div className="btn-row">
          <Link to="/requests" className="btn btn-primary">
            Lesson Requests
          </Link>
          <Link to="/sessions" className="btn btn-secondary">
            Teaching Sessions →
          </Link>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {feedback && <div className="alert alert-success">{feedback}</div>}

      <div className="tabs">
        <button
          type="button"
          className={`tab-btn${activeTab === 'incoming' ? ' active' : ''}`}
          onClick={() => setSearchParams({ tab: 'incoming' })}
        >
          Incoming as Instructor ({incoming.length})
        </button>
        <button
          type="button"
          className={`tab-btn${activeTab === 'outgoing' ? ' active' : ''}`}
          onClick={() => setSearchParams({ tab: 'outgoing' })}
        >
          Outgoing as Learner ({outgoing.length})
        </button>
      </div>

      {loading ? (
        <div className="card">
          <p className="muted" style={{ margin: 0 }}>
            Loading requests...
          </p>
        </div>
      ) : activeTab === 'incoming' ? (
        <>
          <div className="card">
            <h2 className="card-title">Incoming Requests on Your Listings</h2>
            {incoming.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>
                No incoming requests yet. Publish a listing in{' '}
                <Link to="/my-listings">My Listings</Link> to receive learner requests.
              </p>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Listing</th>
                      <th>Learner</th>
                      <th>Message</th>
                      <th>Requested / Responded</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {incoming.map((req) => (
                      <tr key={req.request_id}>
                        <td className="mono">#{req.request_id}</td>
                        <td>
                          <Link to={`/listings/${req.listing_id}`} style={{ fontWeight: 600 }}>
                            {req.title}
                          </Link>
                        </td>
                        <td>
                          <Link to={`/users/${req.learner_user_id}`}>
                            {userNames[req.learner_user_id] || `User #${req.learner_user_id}`}
                          </Link>
                        </td>
                        <td>{req.message || <span className="subtle">—</span>}</td>
                        <td className="subtle">
                          <div>Req: {formatDateTime(req.requested_at)}</div>
                          {req.responded_at && <div>Resp: {formatDateTime(req.responded_at)}</div>}
                        </td>
                        <td>
                          <StatusBadge value={req.request_status} />
                          {req.request_status === 'accepted' && usedRequestIds.has(req.request_id) && (
                            <div className="subtle" style={{ marginTop: '0.2rem' }}>
                              Scheduled ✓
                            </div>
                          )}
                        </td>
                        <td>
                          {req.request_status === 'pending' ? (
                            <div className="btn-row">
                              <button
                                type="button"
                                className="btn btn-sm btn-success"
                                onClick={() => handleRequestDecision(req.request_id, 'accepted')}
                              >
                                Accept
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm btn-danger"
                                onClick={() => handleRequestDecision(req.request_id, 'rejected')}
                              >
                                Reject
                              </button>
                            </div>
                          ) : (
                            <span className="subtle">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Schedule Session Builder */}
          <div className="card">
            <h2 className="card-title">Schedule a Session from Accepted Requests</h2>
            {listingsWithAccepted.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>
                Accept one or more incoming pending requests above to schedule a 1-on-1 or group
                teaching session.
              </p>
            ) : (
              <form onSubmit={handleScheduleSession}>
                <div className="grid-3">
                  <div className="form-group">
                    <label className="form-label">Listing *</label>
                    <select
                      className="form-control"
                      value={scheduleListingId}
                      onChange={(e) => {
                        setScheduleListingId(e.target.value);
                        setSelectedRequestIds([]);
                      }}
                      required
                    >
                      {listingsWithAccepted.map((l) => (
                        <option key={l.listing_id} value={l.listing_id}>
                          #{l.listing_id} — {l.title}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="form-group">
                    <label className="form-label">Session Type *</label>
                    <select
                      className="form-control"
                      value={sessionType}
                      onChange={(e) => {
                        const next = e.target.value;
                        setSessionType(next);
                        if (next === 'individual' && selectedRequestIds.length > 1) {
                          setSelectedRequestIds([selectedRequestIds[0]]);
                        }
                      }}
                    >
                      <option value="individual">1-on-1 (Individual — 1 learner)</option>
                      <option value="group">
                        Group ({rules?.GROUP_MIN_PARTICIPANTS ?? 2}–
                        {rules?.GROUP_MAX_PARTICIPANTS ?? 10} learners)
                      </option>
                    </select>
                  </div>

                  <div className="form-group">
                    <label className="form-label">Scheduled Date &amp; Time *</label>
                    <input
                      type="datetime-local"
                      className="form-control"
                      value={scheduledLocal}
                      onChange={(e) => setScheduledLocal(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="grid-2">
                  <div className="form-group">
                    <label className="form-label">
                      Custom Duration (min ≥ 30, blank = listing default)
                    </label>
                    <input
                      type="number"
                      min={30}
                      step={5}
                      className="form-control"
                      placeholder="Leave blank to use listing session duration"
                      value={durationMinutes}
                      onChange={(e) => setDurationMinutes(e.target.value)}
                    />
                  </div>

                  <div className="form-group">
                    <label className="form-label">Meeting Link or Campus Venue</label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="https://meet.google.com/... or DEU Library Room 2"
                      value={meetingDetails}
                      onChange={(e) => setMeetingDetails(e.target.value)}
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">
                    Select Accepted Request(s) ({selectedRequestIds.length} selected) *
                  </label>
                  <div
                    style={{
                      display: 'grid',
                      gap: '0.45rem',
                      background: 'var(--surface-alt)',
                      padding: '0.75rem',
                      borderRadius: 'var(--radius-sm)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    {requestsForSelectedListing.map((req) => {
                      const checked = selectedRequestIds.includes(req.request_id);
                      return (
                        <label
                          key={req.request_id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.6rem',
                            cursor: 'pointer',
                            fontSize: '0.88rem',
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleRequestSelection(req.request_id)}
                          />
                          <span>
                            <strong>Request #{req.request_id}</strong> —{' '}
                            {userNames[req.learner_user_id] || `User #${req.learner_user_id}`}
                            {req.message ? ` ("${req.message}")` : ''}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '0.75rem',
                  }}
                >
                  <span className="subtle">
                    Estimated settlement on completion:{' '}
                    <strong>{previewLearnerCost} cr</strong> per learner
                    {sessionType === 'group' && selectedRequestIds.length >= 2
                      ? ` (${previewLearnerCost * selectedRequestIds.length} cr total to instructor)`
                      : ''}
                  </span>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={scheduling || selectedRequestIds.length === 0}
                  >
                    {scheduling ? 'Scheduling...' : 'Create Scheduled Session →'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </>
      ) : (
        <div className="card">
          <h2 className="card-title">Your Outgoing Lesson Requests</h2>
          {outgoing.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>
              You haven&apos;t requested any lessons yet. Browse{' '}
              <Link to="/listings">Explore Listings</Link> to request a skill session.
            </p>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Listing</th>
                    <th>Instructor</th>
                    <th>Your Message</th>
                    <th>Requested / Responded</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {outgoing.map((req) => (
                    <tr key={req.request_id}>
                      <td className="mono">#{req.request_id}</td>
                      <td>
                        <Link to={`/listings/${req.listing_id}`} style={{ fontWeight: 600 }}>
                          {req.title}
                        </Link>
                      </td>
                      <td>
                        <Link to={`/users/${req.instructor_user_id}`}>
                          {userNames[req.instructor_user_id] || `User #${req.instructor_user_id}`}
                        </Link>
                      </td>
                      <td>{req.message || <span className="subtle">—</span>}</td>
                      <td className="subtle">
                        <div>Req: {formatDateTime(req.requested_at)}</div>
                        {req.responded_at && <div>Resp: {formatDateTime(req.responded_at)}</div>}
                      </td>
                      <td>
                        <StatusBadge value={req.request_status} />
                      </td>
                      <td>
                        {req.request_status === 'pending' ? (
                          <button
                            type="button"
                            className="btn btn-sm btn-secondary"
                            onClick={() => handleRequestDecision(req.request_id, 'withdrawn')}
                          >
                            Withdraw
                          </button>
                        ) : req.request_status === 'accepted' ? (
                          <Link to="/sessions" className="btn btn-sm btn-secondary">
                            View Sessions
                          </Link>
                        ) : (
                          <span className="subtle">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
