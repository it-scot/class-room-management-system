// src/theme/colors.js
// Clean, high-contrast, easy-to-read visual theme + human-friendly formatting helpers.

export const COLORS = {
  bg: '#0c1222',
  surface: '#141e33',
  surfaceAlt: '#10182b',
  surfaceElevated: '#1b2844',
  border: 'rgba(255,255,255,0.09)',
  borderStrong: 'rgba(255,255,255,0.16)',
  text: '#f8fafc',
  textSecondary: '#cbd5e1',
  textMuted: '#8a9bb5',
  primary: '#6366f1',
  primaryDark: '#4f46e5',
  primarySoft: 'rgba(99,102,241,0.18)',
  cyan: '#22d3ee',
  cyanSoft: 'rgba(34,211,238,0.15)',
  emerald: '#10b981',
  emeraldDark: '#059669',
  emeraldSoft: 'rgba(16,185,129,0.16)',
  amber: '#f59e0b',
  amberSoft: 'rgba(245,158,11,0.17)',
  red: '#ef4444',
  redSoft: 'rgba(239,68,68,0.18)',
  sky: '#38bdf8',
  skySoft: 'rgba(56,189,248,0.16)',
  violet: '#a78bfa',
  violetSoft: 'rgba(167,139,250,0.16)',
};

export const GANTT_BAR_PALETTE = [
  { bg: '#4f46e5', border: '#818cf8' },
  { bg: '#059669', border: '#34d399' },
  { bg: '#0284c7', border: '#38bdf8' },
  { bg: '#7c3aed', border: '#a78bfa' },
  { bg: '#d97706', border: '#fbbf24' },
  { bg: '#e11d48', border: '#fb7185' },
  { bg: '#0d9488', border: '#2dd4bf' },
  { bg: '#2563eb', border: '#60a5fa' },
];

/**
 * Formats "13:30" -> "1:30 PM" so non-technical staff can scan times effortlessly.
 */
export const formatTime12h = (timeStr) => {
  if (!timeStr || typeof timeStr !== 'string') return '';
  const [hRaw, mRaw] = timeStr.split(':').map(Number);
  if (isNaN(hRaw) || isNaN(mRaw)) return timeStr;
  const suffix = hRaw >= 12 ? 'PM' : 'AM';
  const h12 = hRaw % 12 === 0 ? 12 : hRaw % 12;
  return `${h12}:${String(mRaw).padStart(2, '0')} ${suffix}`;
};

export const formatTimeRange12h = (start, end) => {
  if (!start && !end) return '—';
  return `${formatTime12h(start)} – ${formatTime12h(end)}`;
};

export const shortenBuilding = (b) => (b || '').replace(/ \(.+\)/, '').trim();
