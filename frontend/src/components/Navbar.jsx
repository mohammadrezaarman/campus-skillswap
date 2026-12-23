import React, { useEffect, useRef } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { formatLabel } from '../utils/format';
import NotificationBell from './NotificationBell';

export default function Navbar() {
  const { user, logout, sessionNotice, clearSessionNotice } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const account = useRef(null);
  const affiliation = user?.affiliations?.find((a) => a.affiliation_status === 'verified')
    ?? user?.affiliations?.[0];

  useEffect(() => {
    if (account.current) account.current.open = false;
  }, [location]);

  function closeAccountOnEscape(event) {
    if (event.key === 'Escape' && account.current.open) {
      account.current.open = false;
      account.current.querySelector('summary').focus();
    }
  }

  const initials = user?.full_name.trim().split(/\s+/).slice(0, 2)
    .map((part) => Array.from(part)[0]).join('').toLocaleUpperCase();

  return (
    <>
      <header className="navbar">
        <div className="navbar-inner">
          <Link to="/listings" className="navbar-brand">
            <span className="brand-mark" aria-hidden="true">⇄</span>
            Campus SkillSwap
          </Link>
          <nav className={`navbar-links${user ? ' member-links' : ''}`} aria-label="Main navigation">
            <NavLink to="/listings" className="nav-link">Explore</NavLink>
            {user && (
              <>
                <NavLink to="/my-listings" className="nav-link">My listings</NavLink>
                <NavLink to="/requests" className="nav-link">Requests</NavLink>
                <NavLink to="/sessions" className="nav-link">Sessions</NavLink>
                <NavLink to="/wallet" className="nav-link">Wallet</NavLink>
                {user.system_role === 'admin' && (
                  <NavLink to="/admin" className="nav-link">Admin</NavLink>
                )}
              </>
            )}
          </nav>
          <div className="navbar-right">
            {user ? (
              <>
                <Link to="/wallet" className="credit-pill" title="Current time-credit balance">
                  {user.balance ?? 0} credits
                </Link>
                <NotificationBell />
                <details className="account-menu" ref={account} onKeyDown={closeAccountOnEscape}
                  onBlur={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
                  }}
                >
                  <summary aria-label="Account menu">{initials}</summary>
                  <div className="account-panel">
                    <p><strong>{user.full_name}</strong><br />
                      <span className="subtle">
                        {affiliation
                          ? `${affiliation.name} · ${formatLabel(affiliation.affiliation_status)}`
                          : formatLabel(user.verification_status)}
                      </span>
                    </p>
                    <div className="btn-row">
                      <Link to="/profile" className="btn btn-sm btn-secondary">My profile</Link>
                      <button type="button" className="btn btn-sm btn-secondary" onClick={() => {
                        logout();
                        navigate('/login');
                      }}>
                        Sign out
                      </button>
                    </div>
                  </div>
                </details>
              </>
            ) : (
              <>
                <Link to="/login" className="btn btn-sm btn-secondary">Sign in</Link>
                <Link to="/register" className="btn btn-sm btn-primary">Register</Link>
              </>
            )}
          </div>
        </div>
      </header>

      {sessionNotice && (
        <div className="nav-notice">
          <div className="alert alert-warning btn-row" role="status">
            <span>{sessionNotice}</span>
            <button type="button" className="btn btn-sm btn-secondary" onClick={clearSessionNotice}>
              Dismiss
            </button>
          </div>
        </div>
      )}

      {user && !user.pilot_eligible && (
        <div className="nav-notice">
          <div className="alert alert-warning" role="status">
            <strong>Verification needed.</strong> An administrator must approve your pilot affiliation
            before you can offer skills, request lessons, or transfer credits.
          </div>
        </div>
      )}
    </>
  );
}
