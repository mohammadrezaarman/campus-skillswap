import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import StatusBadge from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { formatDateTime, formatLabel } from '../utils/format';

const PAGE_SIZE = 25;

export default function WalletPage() {
  const { user, rules, refreshMe } = useAuth();
  const [activeTab, setActiveTab] = useState('ledger');

  const [wallet, setWallet] = useState(null);
  const [offset, setOffset] = useState(0);
  const [referrals, setReferrals] = useState([]);
  const [disputes, setDisputes] = useState([]);
  const [userNames, setUserNames] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  // Open Dispute form state
  const [disputeTxId, setDisputeTxId] = useState('');
  const [disputeDesc, setDisputeDesc] = useState('');
  const [submittingDispute, setSubmittingDispute] = useState(false);

  const loadWalletSuite = useCallback(
    async (customOffset = offset) => {
      if (!user?.pilot_eligible) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setError('');
      try {
        const [walletData, refRows, disputeRows] = await Promise.all([
          api.getWallet({ limit: PAGE_SIZE, offset: customOffset }),
          api.getReferrals(),
          api.getDisputes(),
        ]);
        setWallet(walletData);
        setReferrals(refRows || []);
        setDisputes(disputeRows || []);

        const ids = new Set();
        for (const r of refRows || []) {
          ids.add(r.inviter_user_id);
          ids.add(r.invitee_user_id);
        }
        const entries = await Promise.all(
          [...ids].map(async (uid) => {
            const p = await api.getUserCached(uid);
            return [uid, p?.full_name || `User #${uid}`];
          })
        );
        setUserNames(Object.fromEntries(entries));
      } catch (err) {
        setError(err.message || 'Could not load wallet data');
      } finally {
        setLoading(false);
      }
    },
    [user, offset]
  );

  useEffect(() => {
    loadWalletSuite(0);
    refreshMe().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.user_id]);

  async function handleOpenDispute(e) {
    e.preventDefault();
    setError('');
    setFeedback('');
    setSubmittingDispute(true);
    try {
      const created = await api.createDispute({
        description: disputeDesc.trim(),
        ...(disputeTxId ? { transaction_id: Number(disputeTxId) } : {}),
      });
      setDisputeDesc('');
      setDisputeTxId('');
      setFeedback(`Dispute #${created.dispute_id} opened and queued for administrator review.`);
      await loadWalletSuite(offset);
    } catch (err) {
      setError(err.message || 'Could not open dispute');
    } finally {
      setSubmittingDispute(false);
    }
  }

  const transactions = wallet?.transactions || [];

  function renderTransactionContext(tx) {
    if (tx.session_id) {
      return (
        <span>
          <Link to={`/sessions/${tx.session_id}`}>Session #{tx.session_id}</Link>
          {tx.title ? ` · ${tx.title}` : ''}
        </span>
      );
    }
    if (tx.cancellation_id) {
      return (
        <span>
          Cancellation #{tx.cancellation_id}
          {tx.context_session_id ? ` (Session #${tx.context_session_id})` : ''}
          {tx.title ? ` · ${tx.title}` : ''}
          {tx.reason ? ` — "${tx.reason}"` : ''}
        </span>
      );
    }
    if (tx.referral_id) {
      return <span>Referral #{tx.referral_id}</span>;
    }
    return <span className="subtle">System credit issuance</span>;
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Time-Credit Wallet, Referrals &amp; Disputes</h1>
          <p className="page-subtitle">
            Reconciled credit ledger where every balance equals incoming minus outgoing transactions.
          </p>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {feedback && <div className="alert alert-success">{feedback}</div>}

      <div className="stat-grid">
        <div className="stat-card">
          <div className="stat-label">Available Time Credits</div>
          <div className="stat-value" style={{ color: 'var(--primary)' }}>
            {wallet?.balance ?? user?.balance ?? 0} cr
          </div>
          <div className="subtle">Wallet Account #{wallet?.credit_account_id ?? '—'}</div>
        </div>

        <div className="stat-card">
          <div className="stat-label">Referral Rewards</div>
          <div className="stat-value">{referrals.length}</div>
          <div className="subtle">
            +{rules?.REFERRAL_INVITER_BONUS ?? 30} inviter / +{rules?.REFERRAL_INVITEE_BONUS ?? 30}{' '}
            invitee ({rules?.REFERRAL_TRIGGER ?? 'on_verification'})
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-label">Dispute Cases</div>
          <div className="stat-value">{disputes.length}</div>
          <div className="subtle">
            {disputes.filter((d) => ['open', 'under_review'].includes(d.dispute_status)).length}{' '}
            open / under review
          </div>
        </div>
      </div>

      <div className="tabs">
        <button
          type="button"
          className={`tab-btn${activeTab === 'ledger' ? ' active' : ''}`}
          onClick={() => setActiveTab('ledger')}
        >
          Transaction Ledger ({transactions.length})
        </button>
        <button
          type="button"
          className={`tab-btn${activeTab === 'referrals' ? ' active' : ''}`}
          onClick={() => setActiveTab('referrals')}
        >
          Referrals ({referrals.length})
        </button>
        <button
          type="button"
          className={`tab-btn${activeTab === 'disputes' ? ' active' : ''}`}
          onClick={() => setActiveTab('disputes')}
        >
          Disputes ({disputes.length})
        </button>
      </div>

      {loading ? (
        <div className="card">
          <p className="muted" style={{ margin: 0 }}>
            Loading wallet records...
          </p>
        </div>
      ) : activeTab === 'ledger' ? (
        <div className="card">
          <h2 className="card-title">Credit Transaction History</h2>
          {transactions.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>
              No credit movements recorded yet.
            </p>
          ) : (
            <>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Tx ID</th>
                      <th>Type</th>
                      <th>Direction</th>
                      <th>Amount</th>
                      <th>Counterparty</th>
                      <th>Context</th>
                      <th>Timestamp</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {transactions.map((tx) => {
                      const incoming = tx.direction === 'incoming';
                      return (
                        <tr key={tx.transaction_id}>
                          <td className="mono">#{tx.transaction_id}</td>
                          <td>
                            <span className="badge badge-slate">
                              {formatLabel(tx.transaction_type)}
                            </span>
                          </td>
                          <td>
                            <StatusBadge value={tx.direction} />
                          </td>
                          <td className={incoming ? 'tx-in' : 'tx-out'}>
                            {incoming ? `+${tx.amount}` : `-${tx.amount}`} cr
                          </td>
                          <td>{tx.counterparty_name || <span className="subtle">System</span>}</td>
                          <td>{renderTransactionContext(tx)}</td>
                          <td className="subtle">{formatDateTime(tx.created_at)}</td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-sm btn-secondary"
                              onClick={() => {
                                setDisputeTxId(String(tx.transaction_id));
                                setActiveTab('disputes');
                              }}
                            >
                              Dispute
                            </button>
                          </td>
                        </tr>
                      );
                    })}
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
                  disabled={offset === 0}
                  onClick={() => {
                    const next = Math.max(0, offset - PAGE_SIZE);
                    setOffset(next);
                    loadWalletSuite(next);
                  }}
                >
                  ← Newer
                </button>
                <span className="subtle">Offset {offset}</span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={transactions.length < PAGE_SIZE}
                  onClick={() => {
                    const next = offset + PAGE_SIZE;
                    setOffset(next);
                    loadWalletSuite(next);
                  }}
                >
                  Older →
                </button>
              </div>
            </>
          )}
        </div>
      ) : activeTab === 'referrals' ? (
        <div>
          <div className="card">
            <h2 className="card-title">Invite Fellow University Members</h2>
            <p className="muted" style={{ margin: 0, fontSize: '0.9rem' }}>
              Share your university email (<code>{user?.email}</code>) or User ID (
              <code>{user?.user_id}</code>) with classmates so they can enter it during registration.
              When the trigger <code>{rules?.REFERRAL_TRIGGER ?? 'on_verification'}</code> completes,
              you earn <strong>+{rules?.REFERRAL_INVITER_BONUS ?? 30} cr</strong> and your invitee
              earns <strong>+{rules?.REFERRAL_INVITEE_BONUS ?? 30} cr</strong>.
            </p>
          </div>

          <div className="card">
            <h2 className="card-title">Your Referral Records</h2>
            {referrals.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>
                No referrals linked to your account yet.
              </p>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Referral ID</th>
                      <th>Role</th>
                      <th>Inviter</th>
                      <th>Invitee</th>
                      <th>Status</th>
                      <th>Created</th>
                      <th>Qualified At</th>
                    </tr>
                  </thead>
                  <tbody>
                    {referrals.map((ref) => {
                      const isInviter = ref.inviter_user_id === user?.user_id;
                      return (
                        <tr key={ref.referral_id}>
                          <td className="mono">#{ref.referral_id}</td>
                          <td>
                            <span className="badge badge-blue">
                              {isInviter ? 'Inviter' : 'Invitee'}
                            </span>
                          </td>
                          <td>
                            <Link to={`/users/${ref.inviter_user_id}`}>
                              {userNames[ref.inviter_user_id] || `User #${ref.inviter_user_id}`}
                            </Link>
                          </td>
                          <td>
                            <Link to={`/users/${ref.invitee_user_id}`}>
                              {userNames[ref.invitee_user_id] || `User #${ref.invitee_user_id}`}
                            </Link>
                          </td>
                          <td>
                            <StatusBadge value={ref.referral_status} />
                          </td>
                          <td className="subtle">{formatDateTime(ref.created_at)}</td>
                          <td className="subtle">{formatDateTime(ref.qualified_at)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="grid-2" style={{ alignItems: 'start' }}>
          <div className="card">
            <h2 className="card-title">Open a Credit or Session Dispute</h2>
            <form onSubmit={handleOpenDispute}>
              <div className="form-group">
                <label className="form-label" htmlFor="disp-tx">
                  Related Wallet Transaction (Optional)
                </label>
                <select
                  id="disp-tx"
                  className="form-control"
                  value={disputeTxId}
                  onChange={(e) => setDisputeTxId(e.target.value)}
                >
                  <option value="">None (General / Session No-Show Issue)</option>
                  {transactions.map((tx) => (
                    <option key={tx.transaction_id} value={tx.transaction_id}>
                      Tx #{tx.transaction_id} · {tx.transaction_type} ({tx.direction}{' '}
                      {tx.amount} cr)
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="disp-desc">
                  Dispute Description *
                </label>
                <textarea
                  id="disp-desc"
                  className="form-control"
                  placeholder="Describe the lesson issue, unexpected penalty, or credit discrepancy..."
                  value={disputeDesc}
                  onChange={(e) => setDisputeDesc(e.target.value)}
                  required
                />
              </div>

              <button
                type="submit"
                className="btn btn-primary"
                disabled={submittingDispute || !disputeDesc.trim()}
              >
                {submittingDispute ? 'Submitting...' : 'Submit Dispute'}
              </button>
            </form>
          </div>

          <div className="card">
            <h2 className="card-title">Dispute History</h2>
            {disputes.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>
                No disputes filed.
              </p>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Tx</th>
                      <th>Description</th>
                      <th>Status</th>
                      <th>Opened / Resolved</th>
                    </tr>
                  </thead>
                  <tbody>
                    {disputes.map((d) => (
                      <tr key={d.dispute_id}>
                        <td className="mono">#{d.dispute_id}</td>
                        <td className="mono">{d.transaction_id ? `#${d.transaction_id}` : '—'}</td>
                        <td>{d.description}</td>
                        <td>
                          <StatusBadge value={d.dispute_status} />
                        </td>
                        <td className="subtle">
                          <div>Open: {formatDateTime(d.opened_at)}</div>
                          {d.resolved_at && <div>Res: {formatDateTime(d.resolved_at)}</div>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
