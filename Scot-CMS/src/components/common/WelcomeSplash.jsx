// src/components/common/WelcomeSplash.jsx
// Branded full-screen welcome & loading screen featuring the SCOT Campus logo.
// Displayed during initial auth loading and smoothly for ~2s when a user logs into their account.

import React, { useEffect, useState } from 'react';
import { useAuth } from '../../store/AuthContext';

export const WELCOME_FORCE_KEY = 'scot_welcome_force';
export const WELCOME_SEEN_PREFIX = 'scot_welcome_seen_';
const WELCOME_EVENT = 'scot-welcome-trigger';

export const triggerWelcomeSplash = (label = '') => {
  try {
    sessionStorage.setItem(WELCOME_FORCE_KEY, label || '1');
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(WELCOME_EVENT));
    }
  } catch {
    /* ignore */
  }
};

export const clearWelcomeSplashState = () => {
  try {
    sessionStorage.removeItem(WELCOME_FORCE_KEY);
    Object.keys(sessionStorage).forEach((k) => {
      if (k.startsWith(WELCOME_SEEN_PREFIX)) {
        sessionStorage.removeItem(k);
      }
    });
  } catch {
    /* ignore */
  }
};

const getFirstName = (displayName, email) => {
  if (displayName && typeof displayName === 'string') {
    const first = displayName.trim().split(/\s+/)[0];
    if (first) return first;
  }
  if (email && typeof email === 'string') {
    const local = email.split('@')[0] || '';
    const cleaned = local.split(/[._-]/)[0] || '';
    if (cleaned) return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
  }
  return '';
};

const WelcomeSplash = ({
  userName = '',
  subtitle = 'Preparing classrooms, schedules & equipment workspace…',
  fadingOut = false,
  indeterminate = false,
}) => (
  <div
    className={`fixed inset-0 z-[10000] bg-surface-900 flex flex-col items-center justify-center p-6 overflow-hidden transition-opacity duration-500 ${
      fadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
    }`}
    role="status"
    aria-live="polite"
    aria-label="Loading SCOT Facility Management System"
  >
    {/* Subtle branded crimson & indigo ambient glow */}
    <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-[520px] h-[520px] bg-red-700/15 rounded-full blur-3xl pointer-events-none" />
    <div className="absolute -bottom-24 left-1/3 w-[440px] h-[440px] bg-primary-600/15 rounded-full blur-3xl pointer-events-none" />

    <div className="relative z-10 flex flex-col items-center text-center max-w-md w-full animate-slide-up">
      {/* Branded SCOT Campus Logo with glowing crest halo */}
      <div className="relative mb-6">
        <div className="absolute -inset-3 rounded-3xl bg-gradient-to-tr from-red-700/35 via-red-500/15 to-primary-500/30 blur-xl animate-pulse-soft" />
        <div className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-3xl bg-surface-800/80 border border-white/15 p-2.5 flex items-center justify-center shadow-[0_16px_48px_rgba(185,28,28,0.4)] welcome-logo-float">
          <img
            src="/scot-logo.png"
            alt="SCOT Campus Logo"
            className="w-full h-full object-contain rounded-2xl"
          />
        </div>
      </div>

      {/* Campus Pill */}
      <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white/5 border border-white/10 text-[11px] font-semibold tracking-widest uppercase text-slate-300 mb-3">
        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
        SCOT Campus Portal
      </div>

      {/* Welcome Headline */}
      <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight leading-snug">
        Welcome to{' '}
        <span className="bg-gradient-to-r from-red-400 via-rose-300 to-primary-300 bg-clip-text text-transparent">
          SCOT Facility Management System
        </span>
      </h1>

      {/* Personalized Greeting */}
      {userName ? (
        <p className="mt-2 text-sm sm:text-base font-medium text-emerald-300">
          Hello, {userName}
        </p>
      ) : null}

      <p className="mt-1.5 text-xs sm:text-sm text-slate-400 leading-relaxed">
        {subtitle}
      </p>

      {/* Smooth Animated Progress Bar */}
      <div className="w-full max-w-[260px] h-1.5 rounded-full bg-white/10 overflow-hidden mt-7 border border-white/5">
        <div
          className={`h-full rounded-full bg-gradient-to-r from-red-600 via-rose-400 to-primary-400 ${
            indeterminate ? 'welcome-progress-indeterminate' : 'welcome-progress-fill'
          }`}
        />
      </div>

      <p className="mt-4 text-[11px] text-slate-500 tracking-wide">
        Smart Classroom &amp; Equipment Scheduling
      </p>
    </div>
  </div>
);

/**
 * Automatically shows the branded Welcome Splash once per login / new browser session
 * when a user enters their account, then smoothly fades out into the portal.
 */
export const WelcomeOverlay = () => {
  const { user, loading } = useAuth();
  const [visible, setVisible] = useState(false);
  const [fadingOut, setFadingOut] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [triggerSeq, setTriggerSeq] = useState(0);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onTrigger = () => setTriggerSeq((n) => n + 1);
    window.addEventListener(WELCOME_EVENT, onTrigger);
    return () => window.removeEventListener(WELCOME_EVENT, onTrigger);
  }, []);

  useEffect(() => {
    if (loading) return;

    const forcedVal = (() => {
      try {
        return sessionStorage.getItem(WELCOME_FORCE_KEY);
      } catch {
        return null;
      }
    })();

    const isAdminSession = (() => {
      try {
        return sessionStorage.getItem('scot_admin_auth') === 'true';
      } catch {
        return false;
      }
    })();

    if (!user && !forcedVal && !isAdminSession) return;

    const sessionKey = user
      ? `${WELCOME_SEEN_PREFIX}${user.uid}`
      : `${WELCOME_SEEN_PREFIX}admin`;

    const alreadySeen = (() => {
      try {
        return sessionStorage.getItem(sessionKey) === '1';
      } catch {
        return false;
      }
    })();

    if (!forcedVal && alreadySeen) return;

    try {
      sessionStorage.removeItem(WELCOME_FORCE_KEY);
      sessionStorage.setItem(sessionKey, '1');
    } catch {
      /* ignore */
    }

    const name =
      forcedVal && forcedVal !== '1'
        ? forcedVal
        : user
        ? getFirstName(user.displayName, user.email)
        : 'Admin';

    const startTimer = setTimeout(() => {
      setDisplayName(name);
      setFadingOut(false);
      setVisible(true);
    }, 0);

    const fadeTimer = setTimeout(() => setFadingOut(true), 1750);
    const hideTimer = setTimeout(() => setVisible(false), 2250);

    return () => {
      clearTimeout(startTimer);
      clearTimeout(fadeTimer);
      clearTimeout(hideTimer);
    };
  }, [user, loading, triggerSeq]);

  if (!visible) return null;

  return (
    <WelcomeSplash
      userName={displayName}
      subtitle="Preparing your classrooms, schedules & equipment workspace…"
      fadingOut={fadingOut}
    />
  );
};

export default WelcomeSplash;
