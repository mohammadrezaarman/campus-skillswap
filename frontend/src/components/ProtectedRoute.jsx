import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function ProtectedRoute({ children, adminOnly = false }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="card">
        <p className="muted">Loading account session...</p>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (adminOnly && user.system_role !== 'admin') {
    return (
      <div className="card">
        <div className="alert alert-error" style={{ marginBottom: 0 }}>
          Administrator privileges are required to view this page.
        </div>
      </div>
    );
  }

  return children;
}
