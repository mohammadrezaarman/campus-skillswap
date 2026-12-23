import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import StatusBadge from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { formatDateTime, formatLabel } from '../utils/format';
import Modal from '../components/Modal';

const logTime = new Intl.DateTimeFormat(undefined, {
  year: 'numeric', month: 'short', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecondDigits: 3,
});
const defaultLogFilters = { userId: '', success: '', callsOnly: false, limit: 50 };

export default function AdminPage() {
  const { user, refreshMe } = useAuth();
  const [activeTab, setActiveTab] = useState('affiliations');

  const [affiliations, setAffiliations] = useState([]);
  const [users, setUsers] = useState([]);
  const [disputes, setDisputes] = useState([]);
  const [actions, setActions] = useState([]);
  const [queryLogs, setQueryLogs] = useState([]);

  // Query log filters
  const [filters, setFilters] = useState(defaultLogFilters);
  const logLimit = filters.limit;
  const latestLoad = useRef(0);
  const [logOffset, setLogOffset] = useState(0);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  // Action modal state (collects mandatory reason + optional dispute resolution fields)
  const [actionModal, setActionModal] = useState(null);
  const [reasonInput, setReasonInput] = useState('');
  const [resolveStatus, setResolveStatus] = useState('resolved');
  const [adjustmentAmount, setAdjustmentAmount] = useState('');
  const [submittingAction, setSubmittingAction] = useState(false);

  const loadTabData = useCallback(
    async (tab = activeTab, customLogOffset = logOffset, logFilters = filters) => {
      const requestId = ++latestLoad.current;
      setLoading(true);
      setError('');
      try {
        if (tab === 'affiliations') {
          setAffiliations((await api.adminGetAffiliations({ limit: 100, offset: 0 })) || []);
        } else if (tab === 'users') {
          setUsers((await api.adminGetUsers({ limit: 100, offset: 0 })) || []);
        } else if (tab === 'disputes') {
          setDisputes((await api.getDisputes()) || []);
        } else if (tab === 'actions') {
          setActions((await api.adminGetActions({ limit: 100, offset: 0 })) || []);
        } else if (tab === 'query-logs') {
          const rows = await api.adminGetQueryLogs({
            user_id: logFilters.userId.trim(),
            success: logFilters.success,
            calls_only: logFilters.callsOnly || undefined,
            limit: logFilters.limit,
            offset: customLogOffset,
          });
          if (requestId === latestLoad.current) setQueryLogs(rows || []);
        }
      } catch (err) {
        if (requestId === latestLoad.current) {
          if (tab === 'query-logs') setQueryLogs([]);
          setError(err.message || 'Failed to load admin data');
        }
      } finally {
        if (requestId === latestLoad.current) setLoading(false);
      }
    },
    [activeTab, filters, logOffset]
  );

  useEffect(() => {
    loadTabData(activeTab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  function openModerationModal(config) {
    setError('');
    setFeedback('');
    setReasonInput(config.defaultReason || '');
    setResolveStatus(config.defaultResolveStatus || 'resolved');
    setAdjustmentAmount('');
    setActionModal(config);
  }

  async function handleConfirmModeration(e) {
    e.preventDefault();
    if (!actionModal || !reasonInput.trim()) return;
    setError('');
    setFeedback('');
    setSubmittingAction(true);
    try {
      const reason = reasonInput.trim();
      if (actionModal.kind === 'verify_affiliation') {
        await api.adminVerifyAffiliation(actionModal.targetId, reason);
        setFeedback(`Verified affiliation #${actionModal.targetId} and issued welcome bonus if eligible.`);
      } else if (actionModal.kind === 'suspend_user') {
        await api.adminSuspendUser(actionModal.targetId, reason);
        setFeedback(`Suspended user #${actionModal.targetId}.`);
      } else if (actionModal.kind === 'unsuspend_user') {
        await api.adminUnsuspendUser(actionModal.targetId, reason);
        setFeedback(`Reinstated user #${actionModal.targetId}.`);
      } else if (actionModal.kind === 'review_dispute') {
        await api.adminReviewDispute(actionModal.targetId, reason);
        setFeedback(`Marked dispute #${actionModal.targetId} as under_review.`);
      } else if (actionModal.kind === 'resolve_dispute') {
        await api.adminResolveDispute(actionModal.targetId, {
          dispute_status: resolveStatus,
          reason,
          ...(resolveStatus === 'resolved' && adjustmentAmount
            ? { adjustment_amount: Number(adjustmentAmount) }
            : {}),
        });
        await refreshMe().catch(() => {});
        setFeedback(`Closed dispute #${actionModal.targetId} as ${resolveStatus}.`);
      }
      setActionModal(null);
      await loadTabData(activeTab);
    } catch (err) {
      setError(err.message || 'Moderation action failed');
    } finally {
      setSubmittingAction(false);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Administration</h1>
          <p className="page-subtitle">
            Verify affiliations, manage accounts and disputes, and review the SQL query log.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => loadTabData(activeTab)}
          disabled={loading}
        >
          ↻ Refresh Tab
        </button>
      </div>

      {error && !actionModal && <div className="alert alert-error" role="alert">{error}</div>}
      {feedback && <div className="alert alert-success">{feedback}</div>}

      <div className="tabs">
        {[
          ['affiliations', 'Affiliations'],
          ['users', 'Users'],
          ['disputes', 'Disputes'],
          ['actions', 'Audit History'],
          ['query-logs', 'SQL Query Logs (DBMS Demo)'],
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`tab-btn${activeTab === key ? ' active' : ''}`}
            onClick={() => setActiveTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* 1. Affiliations Tab */}
      {activeTab === 'affiliations' && (
        <div className="card">
          <h2 className="card-title">Institutional Affiliations</h2>
          {loading ? (
            <p className="muted">Loading affiliations...</p>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Affil ID</th>
                    <th>Member</th>
                    <th>Institution</th>
                    <th>Pilot Scope</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {affiliations.map((a) => (
                    <tr key={a.affiliation_id}>
                      <td className="mono">#{a.affiliation_id}</td>
                      <td>
                        <Link to={`/users/${a.user_id}`}>{a.full_name}</Link>{' '}
                        <span className="subtle">(#{a.user_id})</span>
                      </td>
                      <td>{a.institution_name}</td>
                      <td>
                        <StatusBadge
                          value={a.pilot_eligible}
                          label={a.pilot_eligible ? 'Pilot Eligible' : 'Outside Pilot'}
                        />
                      </td>
                      <td>{formatLabel(a.membership_type)}</td>
                      <td>
                        <StatusBadge value={a.affiliation_status} />
                      </td>
                      <td>
                        {a.affiliation_status === 'pending' && a.pilot_eligible ? (
                          <button
                            type="button"
                            className="btn btn-sm btn-success"
                            onClick={() =>
                              openModerationModal({
                                kind: 'verify_affiliation',
                                targetId: a.affiliation_id,
                                title: `Verify Affiliation #${a.affiliation_id} (${a.full_name})`,
                                defaultReason: `Verified ${a.institution_name} ${a.membership_type} credentials.`,
                              })
                            }
                          >
                            Verify
                          </button>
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

      {/* 2. Users Tab */}
      {activeTab === 'users' && (
        <div className="card">
          <h2 className="card-title">User Accounts Directory</h2>
          {loading ? (
            <p className="muted">Loading users...</p>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>User ID</th>
                    <th>Full Name</th>
                    <th>System Role</th>
                    <th>Verification</th>
                    <th>Account Status</th>
                    <th>Moderation</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.user_id}>
                      <td className="mono">#{u.user_id}</td>
                      <td>
                        <Link to={`/users/${u.user_id}`} style={{ fontWeight: 600 }}>
                          {u.full_name}
                        </Link>
                      </td>
                      <td>
                        <StatusBadge value={u.system_role} />
                      </td>
                      <td>
                        <StatusBadge value={u.verification_status} />
                      </td>
                      <td>
                        <StatusBadge value={u.account_status} />
                      </td>
                      <td>
                        {u.user_id === user?.user_id ? (
                          <span className="subtle">Current Admin</span>
                        ) : u.account_status === 'active' ? (
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            onClick={() =>
                              openModerationModal({
                                kind: 'suspend_user',
                                targetId: u.user_id,
                                title: `Suspend User #${u.user_id} (${u.full_name})`,
                                defaultReason: 'Account suspended for campus exchange policy violation.',
                              })
                            }
                          >
                            Suspend
                          </button>
                        ) : u.account_status === 'suspended' ? (
                          <button
                            type="button"
                            className="btn btn-sm btn-success"
                            onClick={() =>
                              openModerationModal({
                                kind: 'unsuspend_user',
                                targetId: u.user_id,
                                title: `Unsuspend User #${u.user_id} (${u.full_name})`,
                                defaultReason: 'Account reinstated following moderation review.',
                              })
                            }
                          >
                            Unsuspend
                          </button>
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

      {/* 3. Disputes Tab */}
      {activeTab === 'disputes' && (
        <div className="card">
          <h2 className="card-title">Credit &amp; Session Disputes</h2>
          {loading ? (
            <p className="muted">Loading disputes...</p>
          ) : disputes.length === 0 ? (
            <p className="muted">No disputes recorded.</p>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Opener</th>
                    <th>Tx ID</th>
                    <th>Description</th>
                    <th>Status</th>
                    <th>Opened / Resolved</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {disputes.map((d) => {
                    const isOpen = d.dispute_status === 'open';
                    const canClose = ['open', 'under_review'].includes(d.dispute_status);
                    return (
                      <tr key={d.dispute_id}>
                        <td className="mono">#{d.dispute_id}</td>
                        <td>
                          <Link to={`/users/${d.opened_by_user_id}`}>
                            User #{d.opened_by_user_id}
                          </Link>
                        </td>
                        <td className="mono">{d.transaction_id ? `#${d.transaction_id}` : '—'}</td>
                        <td>{d.description}</td>
                        <td>
                          <StatusBadge value={d.dispute_status} />
                        </td>
                        <td className="subtle">
                          <div>Open: {formatDateTime(d.opened_at)}</div>
                          {d.resolved_at && <div>Res: {formatDateTime(d.resolved_at)}</div>}
                        </td>
                        <td>
                          {canClose ? (
                            <div className="btn-row">
                              {isOpen && (
                                <button
                                  type="button"
                                  className="btn btn-sm btn-secondary"
                                  onClick={() =>
                                    openModerationModal({
                                      kind: 'review_dispute',
                                      targetId: d.dispute_id,
                                      title: `Mark Dispute #${d.dispute_id} Under Review`,
                                      defaultReason: 'Assigned for transaction and session log investigation.',
                                    })
                                  }
                                >
                                  Under Review
                                </button>
                              )}
                              <button
                                type="button"
                                className="btn btn-sm btn-primary"
                                onClick={() =>
                                  openModerationModal({
                                    kind: 'resolve_dispute',
                                    targetId: d.dispute_id,
                                    openerId: d.opened_by_user_id,
                                    title: `Resolve or Dismiss Dispute #${d.dispute_id}`,
                                    defaultResolveStatus: 'resolved',
                                    defaultReason: 'Reviewed credit ledger and session attendance timestamps.',
                                  })
                                }
                              >
                                Resolve / Dismiss
                              </button>
                            </div>
                          ) : (
                            <span className="subtle">Closed</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 4. Audit History Tab */}
      {activeTab === 'actions' && (
        <div className="card">
          <h2 className="card-title">Administrator Moderation Audit Log (admin_action)</h2>
          {loading ? (
            <p className="muted">Loading audit trail...</p>
          ) : actions.length === 0 ? (
            <p className="muted">No admin actions recorded.</p>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Action ID</th>
                    <th>Admin</th>
                    <th>Action Type</th>
                    <th>Target Entity</th>
                    <th>Reason</th>
                    <th>Timestamp</th>
                  </tr>
                </thead>
                <tbody>
                  {actions.map((act) => {
                    let targetLabel = '—';
                    if (act.target_user_id) targetLabel = `User #${act.target_user_id}`;
                    else if (act.target_listing_id)
                      targetLabel = `Listing #${act.target_listing_id}`;
                    else if (act.target_dispute_id)
                      targetLabel = `Dispute #${act.target_dispute_id}`;
                    return (
                      <tr key={act.action_id}>
                        <td className="mono">#{act.action_id}</td>
                        <td className="mono">Admin #{act.admin_user_id}</td>
                        <td>
                          <span className="badge badge-purple">
                            {formatLabel(act.action_type)}
                          </span>
                        </td>
                        <td className="mono">{targetLabel}</td>
                        <td>{act.reason}</td>
                        <td className="subtle">{formatDateTime(act.action_at)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 5. SQL Query Logs Tab */}
      {activeTab === 'query-logs' && (
        <div className="card">
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.75rem',
              marginBottom: '1rem',
            }}
          >
            <div>
              <h2 className="card-title" style={{ margin: 0 }}>
                Live SQL Query Audit Log (<code>query_log</code>)
              </h2>
              <div className="subtle">
                Review SQL statements, execution times, and outcomes. Sensitive parameters are redacted.
              </div>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              setLogOffset(0);
              loadTabData('query-logs', 0);
            }}
            className="admin-log-filters"
          >
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label" htmlFor="logs-userId">User ID</label>
              <input
                type="number"
                min={1}
                className="form-control"
                placeholder="All users (e.g., 1, 2)"
                id="logs-userId"
                value={filters.userId}
                onChange={(e) => setFilters({ ...filters, userId: e.target.value })}
              />
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label" htmlFor="logs-success">Execution Outcome</label>
              <select
                className="form-control"
                id="logs-success"
                value={filters.success}
                onChange={(e) => setFilters({ ...filters, success: e.target.value })}
              >
                <option value="">All (Success &amp; Failed)</option>
                <option value="true">Succeeded (true)</option>
                <option value="false">Failed (false)</option>
              </select>
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label" htmlFor="logs-limit">Rows per Page</label>
              <select
                className="form-control"
                id="logs-limit"
                value={filters.limit}
                onChange={(e) => setFilters({ ...filters, limit: Number(e.target.value) })}
              >
                <option value={25}>25 rows</option>
                <option value={50}>50 rows</option>
                <option value={100}>100 rows</option>
              </select>
            </div>

            <div className="btn-row">
              <button type="submit" className="btn btn-primary">
                Apply / Refresh
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setFilters(defaultLogFilters);
                  setLogOffset(0);
                  loadTabData('query-logs', 0, defaultLogFilters);
                }}
              >
                Clear
              </button>
            </div>
            <label className="log-calls-only">
              <input
                type="checkbox"
                checked={filters.callsOnly}
                onChange={(e) => setFilters({ ...filters, callsOnly: e.target.checked })}
              />
              Procedure calls only
            </label>
          </form>

          {loading ? (
            <p className="muted">Loading SQL query logs...</p>
          ) : queryLogs.length === 0 ? (
            <p className="muted">No SQL logs matched the selected filters.</p>
          ) : (
            <>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Log ID</th>
                      <th>User</th>
                      <th>SQL Statement</th>
                      <th>Redacted Params</th>
                      <th>Duration</th>
                      <th>Rows</th>
                      <th>Status</th>
                      <th>Executed At (Local)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {queryLogs.map((log) => (
                      <tr key={log.log_id}>
                        <td className="mono">#{log.log_id}</td>
                        <td className="mono">
                          {log.user_id ? `User #${log.user_id}` : 'Public / Anon'}
                        </td>
                        <td>
                          <div className="sql-cell mono">{log.sql_text}</div>
                        </td>
                        <td>
                          {log.params ? (
                            <div className="sql-cell mono" style={{ maxWidth: '220px' }}>
                              {log.params}
                            </div>
                          ) : (
                            <span className="subtle">—</span>
                          )}
                        </td>
                        <td className="mono">{log.duration_ms} ms</td>
                        <td className="mono">{log.row_count ?? '—'}</td>
                        <td>
                          <StatusBadge
                            value={log.success}
                            label={log.success ? 'OK' : log.error_message || 'ERR'}
                          />
                        </td>
                        <td className="subtle"><time dateTime={log.executed_at} title={log.executed_at}>{logTime.format(new Date(log.executed_at))}</time></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div
                className="btn-row"
                style={{ justifyContent: 'space-between', marginTop: '1rem' }}
              >
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={logOffset === 0}
                  onClick={() => {
                    const next = Math.max(0, logOffset - logLimit);
                    setLogOffset(next);
                    loadTabData('query-logs', next);
                  }}
                >
                  ← Newer Logs
                </button>
                <span className="subtle">
                  Showing {queryLogs.length} log row(s) (offset {logOffset})
                </span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={queryLogs.length < logLimit}
                  onClick={() => {
                    const next = logOffset + logLimit;
                    setLogOffset(next);
                    loadTabData('query-logs', next);
                  }}
                >
                  Older Logs →
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* Moderation Confirmation Modal */}
      {actionModal && (
        <Modal title={actionModal.title} onClose={() => setActionModal(null)}>

          {error && <div className="alert alert-error" role="alert">{error}</div>}

          <form onSubmit={handleConfirmModeration}>
            {actionModal.kind === 'resolve_dispute' && (
              <>
                <div className="form-group">
                  <label className="form-label">Resolution Outcome *</label>
                  <select
                    className="form-control"
                    value={resolveStatus}
                    onChange={(e) => setResolveStatus(e.target.value)}
                  >
                    <option value="resolved">Resolved (Upheld)</option>
                    <option value="dismissed">Dismissed (No Adjustment)</option>
                  </select>
                </div>

                {resolveStatus === 'resolved' && (
                  <div className="form-group">
                    <label className="form-label">
                      Optional Credit Adjustment to Opener (User #{actionModal.openerId})
                    </label>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      className="form-control"
                      placeholder="Leave blank for 0 adjustment, or enter positive credits (e.g., 15)"
                      value={adjustmentAmount}
                      onChange={(e) => setAdjustmentAmount(e.target.value)}
                    />
                    <div className="help-text">
                      Creates an atomic <code>ADMIN_ADJUSTMENT</code> credit transaction to the
                      dispute opener&apos;s wallet.
                    </div>
                  </div>
                )}
              </>
            )}

            <div className="form-group">
              <label className="form-label">Audit Reason (recorded in admin_action) *</label>
              <textarea
                className="form-control"
                value={reasonInput}
                onChange={(e) => setReasonInput(e.target.value)}
                required
              />
            </div>

            <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setActionModal(null)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={submittingAction || !reasonInput.trim()}
              >
                {submittingAction ? 'Applying...' : 'Confirm Action'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
