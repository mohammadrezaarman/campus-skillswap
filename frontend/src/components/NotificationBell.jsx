import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatDateTime } from '../utils/format';

export default function NotificationBell() {
  const { user } = useAuth();
  const location = useLocation();
  const [count, setCount] = useState(0);
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef(null);

  const fetchNotifications = useCallback(async () => {
    if (!user || !user.pilot_eligible) {
      setCount(0);
      setItems([]);
      return;
    }
    try {
      const data = await api.getNotifications({ limit: 10, offset: 0 });
      setCount(data?.pending_incoming_requests_count ?? 0);
      setItems(Array.isArray(data?.requests) ? data.requests : []);
    } catch {
      // Silent fail during background poll so transient hiccups do not disrupt forms
    }
  }, [user]);

  // Poll on login and on every route navigation
  useEffect(() => {
    fetchNotifications();
    setOpen(false);
  }, [fetchNotifications, location.pathname]);

  // Poll every 30 seconds and listen for immediate refresh events after request actions
  useEffect(() => {
    if (!user || !user.pilot_eligible) return undefined;
    const timer = setInterval(fetchNotifications, 30000);
    const onManualRefresh = () => fetchNotifications();
    window.addEventListener('skillswap:notifications-refresh', onManualRefresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener('skillswap:notifications-refresh', onManualRefresh);
    };
  }, [user, fetchNotifications]);

  // Close dropdown on outside click
  useEffect(() => {
    if (!open) return undefined;
    function handleOutside(e) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  if (!user || !user.pilot_eligible) return null;

  return (
    <div className="notif-wrapper" ref={wrapperRef}>
      <button
        type="button"
        className="notif-btn"
        aria-label="Pending incoming requests"
        aria-expanded={open}
        title="Pending incoming lesson requests"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) fetchNotifications();
        }}
        onKeyDown={(event) => { if (event.key === 'Escape') setOpen(false); }}
      >
        <span className="bell-icon" aria-hidden="true" />
        {count > 0 && <span className="notif-count">{count > 99 ? '99+' : count}</span>}
      </button>

      {open && (
        <div className="notif-dropdown">
          <div className="notif-header">
            <span>Incoming Lesson Requests</span>
            <span className="badge badge-blue">{count} pending</span>
          </div>
          <div className="notif-list">
            {items.length === 0 ? (
              <div style={{ padding: '1rem', fontSize: '0.84rem' }} className="muted">
                No pending incoming requests right now.
              </div>
            ) : (
              items.map((req) => (
                <Link
                  key={req.request_id}
                  to="/requests?tab=incoming"
                  className="notif-item"
                  onClick={() => setOpen(false)}
                >
                  <div style={{ fontWeight: 600 }}>{req.title}</div>
                  <div className="subtle">
                    Request #{req.request_id} · {formatDateTime(req.requested_at)}
                  </div>
                </Link>
              ))
            )}
          </div>
          <div className="notif-footer">
            <Link to="/requests?tab=incoming" onClick={() => setOpen(false)}>
              Manage all incoming requests →
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
