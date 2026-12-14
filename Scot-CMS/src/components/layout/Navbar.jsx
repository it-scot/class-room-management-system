// src/components/layout/Navbar.jsx

import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  HomeIcon,
  CalendarDaysIcon,
  PlusCircleIcon,
  WrenchScrewdriverIcon,
  ShieldCheckIcon,
  ArrowRightOnRectangleIcon,
  Bars3Icon,
  XMarkIcon,
  ClockIcon,
  BookOpenIcon,
} from '@heroicons/react/24/outline';
import { signOutUser } from '../../services/authService';
import { useAuth } from '../../store/AuthContext';
import toast from 'react-hot-toast';

const navLinks = [
  { to: '/',               label: 'Dashboard',      icon: HomeIcon              },
  { to: '/calendar',       label: 'Calendar',       icon: CalendarDaysIcon      },
  { to: '/gantt',          label: 'Gantt Chart',    icon: ClockIcon             },
  { to: '/book',           label: 'Book Room',      icon: PlusCircleIcon        },
  { to: '/book-equipment', label: 'Book Equipment', icon: WrenchScrewdriverIcon },
  { to: '/my-bookings',    label: 'My Bookings',    icon: CalendarDaysIcon      },
];

const adminLinks = [
  { to: '/admin',          label: 'Admin Panel',    icon: ShieldCheckIcon       },
];

const NavLink = ({ to, label, icon: Icon, onClick }) => {
  const { pathname } = useLocation();
  const active = pathname === to;
  return (
    <Link
      to={to}
      onClick={onClick}
      className={`group relative flex items-center gap-1.5 px-3 py-2 rounded-full text-[13px] font-semibold transition-all duration-300 ease-out whitespace-nowrap
        ${active
          ? 'text-primary-300'
          : 'text-slate-400 hover:text-white'
        }`}
    >
      {/* Active state background with glow */}
      {active && (
        <span className="absolute inset-0 rounded-full bg-primary-500/10 border border-primary-500/20 shadow-[0_0_15px_rgba(79,70,229,0.15)] animate-fade-in" />
      )}
      {/* Hover state background */}
      <div className="absolute inset-0 rounded-full bg-white/0 group-hover:bg-white/5 transition-colors duration-300" />

      <Icon className={`w-4 h-4 relative z-10 transition-transform duration-300 shrink-0 ${active ? 'scale-110' : 'group-hover:scale-110'}`} />
      <span className="relative z-10">{label}</span>
    </Link>
  );
};

const Navbar = () => {
  const { user, isAdmin } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const adminAuth = sessionStorage.getItem('scot_admin_auth') === 'true';

  const handleSignOut = async () => {
    try {
      sessionStorage.removeItem('scot_admin_auth');
      await signOutUser();
      toast.success('Signed out successfully');
      navigate('/login');
    } catch {
      toast.error('Sign-out failed. Please try again.');
    }
  };

  const links = [...navLinks];
  if (isAdmin || adminAuth) {
    links.push(...adminLinks);
  }

  const showSignOut = !!user || adminAuth;

  return (
    <nav className="sticky top-0 z-50 bg-[#0B0F19]/80 backdrop-blur-2xl border-b border-white/5 shadow-2xl transition-all duration-300">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex h-20 items-center justify-between gap-2">

          {/* Logo */}
          <Link to="/" className="flex items-center gap-3 group shrink-0" title="SCOT Facility Management System">
            <img
              src="/scot-logo.png"
              alt="SCOT Campus Logo"
              className="w-10 h-10 rounded-xl object-contain drop-shadow-[0_4px_12px_rgba(185,28,28,0.45)] group-hover:scale-105 transition-transform duration-300"
            />
            <div className="hidden sm:flex flex-col">
              <span className="font-extrabold text-white text-sm leading-tight tracking-wide group-hover:text-primary-300 transition-colors duration-300">
                SCOT Facility
              </span>
              <span className="text-[10px] text-slate-400 font-bold tracking-widest uppercase mt-0.5">
                Management System
              </span>
            </div>
          </Link>

          {/* Desktop links */}
          <div className="hidden xl:flex items-center gap-0.5 bg-white/[0.02] p-1 rounded-full border border-white/5 shadow-inner shrink-0">
            {links.map(l => <NavLink key={l.to} {...l} />)}
          </div>

          {/* User area */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <Link
              to="/doc"
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-primary-500/10 hover:bg-primary-500/20 border border-primary-500/25 text-xs font-bold text-primary-300 hover:text-primary-200 transition-all duration-300 shrink-0 whitespace-nowrap"
              title="Open Interactive User Guide (/doc)"
            >
              <BookOpenIcon className="w-4 h-4 shrink-0" />
              <span>Guide</span>
            </Link>

            {showSignOut && (
              <div className="flex items-center gap-2 sm:gap-2.5 pl-2 sm:pl-3 border-l border-white/10 shrink-0">
                {user ? (
                  <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
                    <div className="text-right hidden 2xl:block max-w-[130px]">
                      <p className="text-xs font-bold text-white leading-tight truncate">
                        {user.displayName || user.email.split('@')[0]}
                      </p>
                      <p className="text-[10px] text-primary-400 font-bold uppercase tracking-wider truncate">
                        {isAdmin ? 'Administrator' : 'Staff Member'}
                      </p>
                    </div>
                    <img
                      src={user.photoURL || `https://ui-avatars.com/api/?name=${encodeURIComponent(user.displayName || user.email)}&background=4f46e5&color=fff&bold=true`}
                      alt={user.displayName || 'User'}
                      className="w-8 h-8 sm:w-9 sm:h-9 rounded-full ring-2 ring-primary-500/30 hover:ring-primary-500 transition-all duration-300 shadow-lg object-cover shrink-0"
                    />
                  </div>
                ) : (
                  <div className="px-2.5 py-1 sm:px-3.5 sm:py-1.5 rounded-full bg-accent-500/10 text-accent-400 border border-accent-500/20 text-[10px] sm:text-xs font-bold uppercase tracking-wide shadow-[0_0_15px_rgba(236,72,153,0.15)] shrink-0">
                    Admin
                  </div>
                )}

                <button
                  onClick={handleSignOut}
                  className="hidden xl:flex items-center justify-center w-9 h-9 rounded-xl bg-white/5 text-slate-400 hover:text-red-400 hover:bg-red-500/10 hover:border-red-500/20 border border-transparent transition-all duration-300 shrink-0"
                  title="Sign out"
                >
                  <ArrowRightOnRectangleIcon className="w-5 h-5" />
                </button>
              </div>
            )}

            {/* Mobile/tablet hamburger */}
            <button
              className="xl:hidden p-2 sm:p-2.5 rounded-xl bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white transition-all duration-300 border border-white/5"
              onClick={() => setMobileOpen(o => !o)}
              aria-label="Toggle menu"
            >
              {mobileOpen ? <XMarkIcon className="w-5 h-5" /> : <Bars3Icon className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Smooth Mobile drawer */}
      <div
        className={`xl:hidden overflow-hidden transition-all duration-400 ease-in-out ${
          mobileOpen ? 'max-h-[500px] opacity-100 border-t border-white/5' : 'max-h-0 opacity-0'
        }`}
      >
        <div className="bg-[#0B0F19]/95 backdrop-blur-2xl px-4 py-6 space-y-2 shadow-2xl">
          {links.map(l => (
            <NavLink key={l.to} {...l} onClick={() => setMobileOpen(false)} />
          ))}
          <NavLink to="/doc" label="User Guide" icon={BookOpenIcon} onClick={() => setMobileOpen(false)} />
          {showSignOut && (
            <div className="pt-4 mt-2 border-t border-white/10">
              <button
                onClick={() => { setMobileOpen(false); handleSignOut(); }}
                className="flex items-center justify-center gap-3 w-full px-4 py-3.5 rounded-xl text-sm font-bold text-red-400 bg-red-500/10 border border-red-500/20 hover:bg-red-500/20 transition-all duration-300 shadow-[0_0_15px_rgba(239,68,68,0.1)]"
              >
                <ArrowRightOnRectangleIcon className="w-5 h-5" />
                Sign Out Securely
              </button>
            </div>
          )}
        </div>
      </div>
    </nav>
  );
};

export default Navbar;
