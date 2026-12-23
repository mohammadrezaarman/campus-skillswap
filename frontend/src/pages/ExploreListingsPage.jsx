import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import campusPhoto from '../assets/campus.jpg';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { buildCategoryOptions, formatLabel } from '../utils/format';
import '../styles/explore.css';

const PAGE_SIZE = 12;
const initialQuery = { q: '', category_id: '', level: '', teaching_mode: '', offset: 0 };

export default function ExploreListingsPage() {
  const { user, rules } = useAuth();
  const [categories, setCategories] = useState([]);
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [keyword, setKeyword] = useState('');
  const [query, setQuery] = useState(initialQuery);

  useEffect(() => {
    let current = true;
    api.getCategories().then((rows) => {
      if (current) setCategories(rows ?? []);
    }).catch(() => {});
    return () => { current = false; };
  }, []);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError('');
    api.getListings({ ...query, status: 'active', limit: PAGE_SIZE + 1 })
      .then((rows) => { if (current) setResults(rows ?? []); })
      .catch((err) => { if (current) setError(err.message || 'Could not load listings.'); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [query]);

  function search(changes = {}) {
    setQuery((previous) => ({ ...previous, q: keyword.trim(), ...changes, offset: 0 }));
  }

  function clearFilters() {
    setKeyword('');
    setQuery({ ...initialQuery });
  }

  const categoryOptions = buildCategoryOptions(categories);
  const listings = results.slice(0, PAGE_SIZE);
  const hasNext = results.length > PAGE_SIZE;

  return (
    <>
      <section className="explore-hero" aria-labelledby="explore-title">
        <img src={campusPhoto} width="1040" height="693" fetchPriority="high" alt="" />
        <div className="explore-hero-copy">
          <p className="explore-campus">Dokuz Eylül University pilot</p>
          <h1 id="explore-title">Learn from<br />your campus.</h1>
          <p className="explore-intro">
            Find a lesson with a campus peer. Spend time credits to learn and earn them by teaching.
          </p>
          {user?.pilot_eligible && (
            <Link to="/my-listings?create=1" className="btn explore-offer">Offer a skill <span aria-hidden="true">+</span></Link>
          )}
        </div>
      </section>

      <form className="filter-bar explore-filters" onSubmit={(e) => { e.preventDefault(); search(); }} aria-label="Find a lesson">
        <div className="form-group explore-search">
          <label className="form-label" htmlFor="filter-q">Search</label>
          <input
            id="filter-q"
            type="search"
            className="form-control"
            placeholder="Search by topic or keyword"
            maxLength={200}
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
          />
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="filter-cat">Category</label>
          <select id="filter-cat" className="form-control" value={query.category_id}
            onChange={(e) => search({ category_id: e.target.value })}
          >
            <option value="">All categories</option>
            {categoryOptions.map((cat) => (
              <option key={cat.category_id} value={cat.category_id}>{cat.fullPath}</option>
            ))}
          </select>
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="filter-level">Level</label>
          <select id="filter-level" className="form-control" value={query.level}
            onChange={(e) => search({ level: e.target.value })}
          >
            <option value="">Any level</option>
            <option value="beginner">Beginner</option>
            <option value="intermediate">Intermediate</option>
            <option value="advanced">Advanced</option>
          </select>
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="filter-mode">Format</label>
          <select id="filter-mode" className="form-control" value={query.teaching_mode}
            onChange={(e) => search({ teaching_mode: e.target.value })}
          >
            <option value="">Any format</option>
            <option value="online">Online</option>
            <option value="in_person">In person</option>
            <option value="hybrid">Hybrid</option>
          </select>
        </div>
        <div className="btn-row explore-filter-actions">
          <button type="submit" className="btn btn-primary">Search</button>
          <button type="button" className="btn btn-secondary" onClick={clearFilters}>Clear filters</button>
        </div>
      </form>

      <section aria-labelledby="explore-results-title" aria-busy={loading}>
        <div className="explore-results-heading">
          <h2 id="explore-results-title">Available lessons</h2>
          {!loading && !error && (
            <span className="subtle" role="status">
              {(hasNext || query.offset > 0) && listings.length > 0
                ? `Showing ${query.offset + 1}–${query.offset + listings.length}`
                : `${listings.length} ${listings.length === 1 ? 'lesson' : 'lessons'}`}
            </span>
          )}
        </div>
        {error ? (
          <div className="alert alert-error btn-row" role="alert">
            <span>{error}</span>
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => setQuery({ ...query })}>
              Try again
            </button>
          </div>
        ) : loading ? (
          <p className="card muted" role="status">Loading lessons…</p>
        ) : listings.length === 0 ? (
          <div className="empty-state">
            <strong>No lessons found</strong>
            <p>Try a broader search or clear your filters.</p>
            <button type="button" className="btn btn-secondary" onClick={clearFilters}>Clear filters</button>
          </div>
        ) : (
          <div className="explore-listings">
            {listings.map((item) => (
              <article key={item.listing_id} className="explore-listing">
                <span className="explore-category-icon" aria-hidden="true">
                  {item.category_name.slice(0, 2)}
                </span>
                <div className="explore-listing-main">
                  <p className="explore-category">{item.category_name}</p>
                  <h3>
                    <Link className="explore-listing-link" to={`/listings/${item.listing_id}`}>
                      {item.title}
                    </Link>
                  </h3>
                  <div className="explore-listing-meta">
                    <Link to={`/users/${item.instructor_user_id}`}>{item.instructor_name}</Link>
                    <span>· {item.session_duration_minutes} min</span>
                    <span>· {formatLabel(item.level)}</span>
                    <span>· {formatLabel(item.teaching_mode)}</span>
                    {item.average_rating != null && (
                      <span>· {Number(item.average_rating).toFixed(1)} / {rules?.RATING_MAX ?? 5}</span>
                    )}
                  </div>
                </div>
                <div className="explore-listing-end">
                  <span title="Time credits for a one-to-one lesson">{item.session_duration_minutes} cr</span>
                  <span className="explore-arrow" aria-hidden="true" />
                </div>
              </article>
            ))}
          </div>
        )}

        {!error && !loading && (hasNext || query.offset > 0) && (
          <nav className="btn-row explore-pagination" aria-label="Lesson pages">
            <button type="button" className="btn btn-secondary" disabled={query.offset === 0}
              onClick={() => setQuery({ ...query, offset: Math.max(0, query.offset - PAGE_SIZE) })}
            >
              Previous
            </button>
            <button type="button" className="btn btn-secondary" disabled={!hasNext}
              onClick={() => setQuery({ ...query, offset: query.offset + PAGE_SIZE })}
            >
              Next
            </button>
          </nav>
        )}
      </section>
    </>
  );
}
