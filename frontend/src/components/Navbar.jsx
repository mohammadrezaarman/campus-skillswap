import React from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { formatLabel } from '../utils/format';
import NotificationBell from './NotificationBell';

export default function Navbar() {
  const { user, logout, sessionNotice, clearSessionNotice } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const requestsOrSessionsActive =
    location.pathname.startsWith('/requests') || location.pathname.startsWith('/sessions');

  const primaryAffiliation =
    user?.affiliations?.find((a) => a.affiliation_status === 'verified') ||
    user?.affiliations?.[0] ||
    null;

  const affiliationLabel = user
    ? primaryAffiliation
      ? `${primaryAffiliation.name.replace(' University', '')} · ${formatLabel(
          primaryAffiliation.membership_type
        )} · ${formatLabel(primaryAffiliation.affiliation_status)}`
      : formatLabel(user.verification_status)
    : '';

  return (
    <>
      <header className="navbar">
        <div className="navbar-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: '1.1rem', flexWrap: 'wrap' }}>
            <Link to="/listings" className="navbar-brand">
              <span className="brand-mark">CS</span>
              <span>Campus SkillSwap</span>
            </Link>

            <nav className="navbar-links">
              <NavLink
                to="/listings"
                className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
              >
                Explore
              </NavLink>

              {user && (
                <>
                  <NavLink
                    to="/my-listings"
                    className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
                  >
                    My Listings
                  </NavLink>

                  <Link
                    to="/requests"
                    className={`nav-link${requestsOrSessionsActive ? ' active' : ''}`}
                  >
                    Requests &amp; Sessions
                  </Link>

                  <NavLink
                    to="/wallet"
                    className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
                  >
                    Wallet &amp; Disputes
                  </NavLink>

                  {user.system_role === 'admin' && (
                    <NavLink
                      to="/admin"
                      className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
                    >
                      Admin
                    </NavLink>
                  )}
                </>
              )}
            </nav>
          </div>

          <div className="navbar-right">
            {user ? (
              <>
                <Link to="/wallet" className="credit-pill" title="Current time-credit balance">
                  <span>⏱</span>
                  <span>{user.balance ?? 0} Credits</span>
                </Link>

                <span
                  className={`affil-pill ${user.pilot_eligible ? 'verified' : 'pending'}`}
                  title="University affiliation and verification status"
                >
                  {user.pilot_eligible ? '✓ ' : '⏳ '}
                  {affiliationLabel}
                </span>

                <NotificationBell />

                <NavLink
                  to="/profile"
                  className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
                >
                  {user.full_name}
                </NavLink>

                <button
                  type="button"
                  className="btn btn-sm btn-ghost-light"
                  onClick={() => {
                    logout();
                    navigate('/login');
                  }}
                >
                  Sign Out
                </button>
              </>
            ) : (
              <>
                <Link to="/login" className="btn btn-sm btn-ghost-light">
                  Login
                </Link>
                <Link
                  to="/register"
                  className="btn btn-sm"
                  style={{ background: '#38bdf8', color: '#0f2557' }}
                >
                  Register
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {sessionNotice && (
        <div className="app-main" style={{ paddingBottom: 0 }}>
          <div
            className="alert alert-warning"
            style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
          >
            <span>{sessionNotice}</span>
            <button type="button" className="btn btn-sm btn-secondary" onClick={clearSessionNotice}>
              Dismiss
            </button>
          </div>
        </div>
      )}

      {user && !user.pilot_eligible && (
        <div className="app-main" style={{ paddingBottom: 0 }}>
          <div className="alert alert-warning" style={{ marginBottom: 0 }}>
            <strong>Pending Institutional Verification:</strong> Your account is signed in, but
            member actions (publishing listings, requesting lessons, wallet transfers) require a
            verified pilot affiliation approved by an administrator.
          </div>
        </div>
      )}
    </>
  );
}
