import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import StatusBadge from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { buildCategoryOptions, computeGroupCharge } from '../utils/format';

const PAGE_SIZE = 12;

export default function ExploreListingsPage() {
  const { user, rules } = useAuth();
  const [categories, setCategories] = useState([]);
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filter inputs
  const [q, setQ] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [level, setLevel] = useState('');
  const [teachingMode, setTeachingMode] = useState('');
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    api
      .getCategories()
      .then((rows) => setCategories(rows || []))
      .catch(() => {});
  }, []);

  const fetchListings = useCallback(
    async (customOffset = offset, overrides = {}) => {
      setLoading(true);
      setError('');
      try {
        const rows = await api.getListings({
          q: (overrides.q ?? q).trim(),
          category_id: overrides.categoryId ?? categoryId,
          level: overrides.level ?? level,
          teaching_mode: overrides.teachingMode ?? teachingMode,
          status: 'active',
          limit: PAGE_SIZE,
          offset: customOffset,
        });
        setListings(rows || []);
      } catch (err) {
        setError(err.message || 'Could not load listings');
      } finally {
        setLoading(false);
      }
    },
    [q, categoryId, level, teachingMode, offset]
  );

  useEffect(() => {
    fetchListings(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categoryId, level, teachingMode]);

  function handleSearchSubmit(e) {
    e.preventDefault();
    setOffset(0);
    fetchListings(0);
  }

  function handleReset() {
    setQ('');
    setCategoryId('');
    setLevel('');
    setTeachingMode('');
    setOffset(0);
    fetchListings(0, { q: '', categoryId: '', level: '', teachingMode: '' });
  }

  const categoryOptions = buildCategoryOptions(categories);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Explore Skill Listings</h1>
          <p className="page-subtitle">
            Browse reusable peer-to-peer lessons offered by verified campus members. 1-on-1 lessons
            cost 1 credit per minute; group sessions offer discounted learner rates.
          </p>
        </div>
        {user?.pilot_eligible && (
          <Link to="/my-listings" className="btn btn-primary">
            + Offer a Skill
          </Link>
        )}
      </div>

      <form className="card" onSubmit={handleSearchSubmit} style={{ marginBottom: '1.25rem' }}>
        <div className="filter-bar">
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label" htmlFor="filter-q">
              Keyword
            </label>
            <input
              id="filter-q"
              type="text"
              className="form-control"
              placeholder="Search title or description (e.g., Python, PostgreSQL, English)..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>

          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label" htmlFor="filter-cat">
              Category (includes subcategories)
            </label>
            <select
              id="filter-cat"
              className="form-control"
              value={categoryId}
              onChange={(e) => {
                setOffset(0);
                setCategoryId(e.target.value);
              }}
            >
              <option value="">All Categories</option>
              {categoryOptions.map((cat) => (
                <option key={cat.category_id} value={cat.category_id}>
                  {cat.fullPath}
                </option>
              ))}
            </select>
          </div>

          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label" htmlFor="filter-level">
              Level
            </label>
            <select
              id="filter-level"
              className="form-control"
              value={level}
              onChange={(e) => {
                setOffset(0);
                setLevel(e.target.value);
              }}
            >
              <option value="">All Levels</option>
              <option value="beginner">Beginner</option>
              <option value="intermediate">Intermediate</option>
              <option value="advanced">Advanced</option>
            </select>
          </div>

          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label" htmlFor="filter-mode">
              Mode
            </label>
            <select
              id="filter-mode"
              className="form-control"
              value={teachingMode}
              onChange={(e) => {
                setOffset(0);
                setTeachingMode(e.target.value);
              }}
            >
              <option value="">All Modes</option>
              <option value="online">Online</option>
              <option value="in_person">In Person</option>
              <option value="hybrid">Hybrid</option>
            </select>
          </div>

          <div className="btn-row">
            <button type="submit" className="btn btn-primary">
              Search
            </button>
            <button type="button" className="btn btn-secondary" onClick={handleReset}>
              Reset
            </button>
          </div>
        </div>
      </form>

      {error && <div className="alert alert-error">{error}</div>}

      {loading ? (
        <div className="card">
          <p className="muted" style={{ margin: 0 }}>
            Loading active listings...
          </p>
        </div>
      ) : listings.length === 0 ? (
        <div className="empty-state">
          <p style={{ margin: '0 0 0.5rem', fontWeight: 600 }}>
            No active teaching listings matched your filters.
          </p>
          <p className="subtle" style={{ margin: 0 }}>
            Try clearing one of the filters or search with a broader keyword.
          </p>
        </div>
      ) : (
        <>
          <div className="grid-listings">
            {listings.map((item) => {
              const groupRate = computeGroupCharge(item.session_duration_minutes, 3, rules);
              return (
                <article key={item.listing_id} className="card listing-card">
                  <div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '0.4rem',
                        marginBottom: '0.55rem',
                        flexWrap: 'wrap',
                      }}
                    >
                      <span className="badge badge-blue">{item.category_name}</span>
                      <div className="btn-row" style={{ gap: '0.35rem' }}>
                        <StatusBadge value={item.level} />
                        <StatusBadge value={item.teaching_mode} />
                      </div>
                    </div>

                    <h2 style={{ margin: '0 0 0.45rem', fontSize: '1.1rem' }}>
                      <Link to={`/listings/${item.listing_id}`}>{item.title}</Link>
                    </h2>

                    <p
                      className="muted"
                      style={{
                        margin: '0 0 0.75rem',
                        fontSize: '0.88rem',
                        display: '-webkit-box',
                        WebkitLineClamp: 3,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                      }}
                    >
                      {item.description}
                    </p>
                  </div>

                  <div>
                    <div className="meta-list" style={{ marginBottom: '0.65rem' }}>
                      <span>
                        👤{' '}
                        <Link to={`/users/${item.instructor_user_id}`}>{item.instructor_name}</Link>
                        {item.verified_affiliation && (
                          <span title="Verified institutional affiliation"> ✓</span>
                        )}
                      </span>
                      <span>
                        ⭐{' '}
                        {item.average_rating
                          ? `${Number(item.average_rating).toFixed(2)} / 5`
                          : 'New'}
                      </span>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        paddingTop: '0.65rem',
                        borderTop: '1px solid var(--border)',
                        fontSize: '0.83rem',
                      }}
                    >
                      <div>
                        <strong>{item.session_duration_minutes} min</strong> ·{' '}
                        <span className="muted">
                          {item.session_duration_minutes} cr (1-on-1) / ~{groupRate} cr (group)
                        </span>
                      </div>
                      <Link
                        to={`/listings/${item.listing_id}`}
                        className="btn btn-sm btn-primary"
                      >
                        Details →
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          <div
            className="btn-row"
            style={{ justifyContent: 'space-between', marginTop: '1.25rem' }}
          >
            <button
              type="button"
              className="btn btn-secondary"
              disabled={offset === 0}
              onClick={() => {
                const next = Math.max(0, offset - PAGE_SIZE);
                setOffset(next);
                fetchListings(next);
              }}
            >
              ← Previous
            </button>
            <span className="subtle">
              Showing {listings.length} listing(s) (offset {offset})
            </span>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={listings.length < PAGE_SIZE}
              onClick={() => {
                const next = offset + PAGE_SIZE;
                setOffset(next);
                fetchListings(next);
              }}
            >
              Next →
            </button>
          </div>
        </>
      )}
    </div>
  );
}
