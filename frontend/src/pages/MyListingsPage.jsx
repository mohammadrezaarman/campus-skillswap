import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api/client';
import ListingFormModal from '../components/ListingFormModal';
import StatusBadge from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { formatDateTime } from '../utils/format';

const STATUSES = ['active', 'draft', 'paused', 'completed'];

export default function MyListingsPage() {
  const { user } = useAuth();
  const [categories, setCategories] = useState([]);
  const [listings, setListings] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingListing, setEditingListing] = useState(null);
  const [params, setParams] = useSearchParams();

  useEffect(() => {
    if (!user?.pilot_eligible || params.get('create') !== '1') return;
    setEditingListing(null);
    setModalOpen(true);
    const next = new URLSearchParams(params);
    next.delete('create');
    setParams(next, { replace: true });
  }, [params, setParams, user?.pilot_eligible]);

  const loadMyListings = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError('');
    try {
      const [cats, ...groups] = await Promise.all([
        api.getCategories().catch(() => []),
        ...STATUSES.map((s) =>
          api.getListings({
            instructor_user_id: user.user_id,
            status: s,
            limit: 100,
            offset: 0,
          })
        ),
      ]);
      setCategories(cats || []);
      const merged = groups
        .flat()
        .filter(Boolean)
        .sort((a, b) => b.listing_id - a.listing_id);
      setListings(merged);
    } catch (err) {
      setError(err.message || 'Could not load your listings');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadMyListings();
  }, [loadMyListings]);

  async function handleSaveListing(payload) {
    setFeedback('');
    if (editingListing) {
      await api.updateListing(editingListing.listing_id, payload);
      setFeedback(`Updated listing "${payload.title}".`);
    } else {
      const created = await api.createListing(payload);
      setFeedback(`Created listing #${created.listing_id} ("${created.title}").`);
    }
    await loadMyListings();
  }

  async function handleStatusChange(listingId, nextStatus) {
    setError('');
    setFeedback('');
    try {
      await api.updateListingStatus(listingId, nextStatus);
      setFeedback(`Listing #${listingId} status changed to ${nextStatus}.`);
      await loadMyListings();
    } catch (err) {
      setError(err.message || 'Could not change listing status');
    }
  }

  const filtered =
    statusFilter === 'all'
      ? listings
      : listings.filter((item) => item.listing_status === statusFilter);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">My Teaching Listings</h1>
          <p className="page-subtitle">
            Publish a skill, edit the lesson details, or pause a listing.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          disabled={!user?.pilot_eligible}
          onClick={() => {
            setEditingListing(null);
            setModalOpen(true);
          }}
        >
          + Create New Listing
        </button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {feedback && <div className="alert alert-success">{feedback}</div>}

      <div className="tabs">
        {['all', ...STATUSES].map((tab) => {
          const count =
            tab === 'all'
              ? listings.length
              : listings.filter((l) => l.listing_status === tab).length;
          return (
            <button
              key={tab}
              type="button"
              className={`tab-btn${statusFilter === tab ? ' active' : ''}`}
              onClick={() => setStatusFilter(tab)}
            >
              {tab.charAt(0).toUpperCase() + tab.slice(1)} ({count})
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="card">
          <p className="muted" style={{ margin: 0 }}>
            Loading your teaching listings...
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="empty-state">
          <p style={{ margin: '0 0 0.5rem', fontWeight: 600 }}>
            No listings found in this view.
          </p>
          {user?.pilot_eligible && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                setEditingListing(null);
                setModalOpen(true);
              }}
            >
              Create Your First Listing
            </button>
          )}
        </div>
      ) : (
        <div className="card">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Title &amp; Category</th>
                  <th>Level / Mode</th>
                  <th>Duration &amp; Quota</th>
                  <th>Status</th>
                  <th>Created</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((item) => (
                  <tr key={item.listing_id}>
                    <td className="mono">#{item.listing_id}</td>
                    <td>
                      <div style={{ fontWeight: 700 }}>
                        <Link to={`/listings/${item.listing_id}`}>{item.title}</Link>
                      </div>
                      <div className="subtle">{item.category_name}</div>
                    </td>
                    <td>
                      <div className="btn-row">
                        <StatusBadge value={item.level} />
                        <StatusBadge value={item.teaching_mode} />
                      </div>
                    </td>
                    <td>
                      <div>
                        <strong>{item.session_duration_minutes} min</strong> / session
                      </div>
                      <div className="subtle">
                        {item.offered_session_count} sessions · {item.total_teaching_hours} hrs
                      </div>
                    </td>
                    <td>
                      <StatusBadge value={item.listing_status} />
                    </td>
                    <td className="subtle">{formatDateTime(item.created_at)}</td>
                    <td>
                      <div className="btn-row">
                        <button
                          type="button"
                          className="btn btn-sm btn-secondary"
                          onClick={() => {
                            setEditingListing(item);
                            setModalOpen(true);
                          }}
                        >
                          Edit
                        </button>

                        <select
                          aria-label={`Change status for listing ${item.listing_id}`}
                          className="form-control"
                          style={{ width: 'auto', padding: '0.26rem 0.5rem', fontSize: '0.8rem' }}
                          value={item.listing_status}
                          onChange={(e) => handleStatusChange(item.listing_id, e.target.value)}
                        >
                          {STATUSES.map((st) => (
                            <option key={st} value={st}>
                              Set: {st}
                            </option>
                          ))}
                        </select>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ListingFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSubmit={handleSaveListing}
        categories={categories}
        initialListing={editingListing}
      />
    </div>
  );
}
