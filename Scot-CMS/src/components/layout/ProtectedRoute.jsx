// src/components/layout/ProtectedRoute.jsx
// Guards routes: redirects unauthenticated users and enforces admin-only routes.

import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../store/AuthContext';
import WelcomeSplash from '../common/WelcomeSplash';

const ProtectedRoute = ({ children, adminOnly = false }) => {
  const { user, isAdmin, loading } = useAuth();

  if (loading) {
    return (
      <WelcomeSplash
        subtitle="Loading your SCOT campus workspace…"
        indeterminate
      />
    );
  }

  if (!user) return <Navigate to="/login" replace />;
  if (adminOnly && !isAdmin) return <Navigate to="/" replace />;

  return children;
};

export default ProtectedRoute;
