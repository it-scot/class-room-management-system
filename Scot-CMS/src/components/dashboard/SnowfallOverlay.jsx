// src/components/dashboard/SnowfallOverlay.jsx
// Lightweight, theme-matched Christmas snowfall overlay rendered ONLY on the Dashboard page.

import React from 'react';

const SNOWFLAKES = [
  { id: 1,  left: 3,  size: 7,  duration: 11, delay: -2,  drift: 18,  opacity: 0.5,  tint: 'ice'   },
  { id: 2,  left: 8,  size: 10, duration: 15, delay: -7,  drift: -22, opacity: 0.4,  tint: 'white' },
  { id: 3,  left: 13, size: 5,  duration: 9,  delay: -4,  drift: 14,  opacity: 0.55, tint: 'white' },
  { id: 4,  left: 19, size: 8,  duration: 13, delay: -10, drift: -16, opacity: 0.45, tint: 'ice'   },
  { id: 5,  left: 24, size: 7,  duration: 10, delay: -1,  drift: 20,  opacity: 0.5,  tint: 'white' },
  { id: 6,  left: 29, size: 11, duration: 17, delay: -6,  drift: -26, opacity: 0.36, tint: 'ice'   },
  { id: 7,  left: 34, size: 6,  duration: 12, delay: -9,  drift: 12,  opacity: 0.52, tint: 'white' },
  { id: 8,  left: 39, size: 9,  duration: 14, delay: -3,  drift: -18, opacity: 0.42, tint: 'ice'   },
  { id: 9,  left: 44, size: 7,  duration: 11, delay: -8,  drift: 24,  opacity: 0.48, tint: 'white' },
  { id: 10, left: 49, size: 10, duration: 16, delay: -5,  drift: -20, opacity: 0.38, tint: 'ice'   },
  { id: 11, left: 54, size: 5,  duration: 10, delay: -11, drift: 16,  opacity: 0.52, tint: 'white' },
  { id: 12, left: 59, size: 8,  duration: 13, delay: -2,  drift: -14, opacity: 0.45, tint: 'white' },
  { id: 13, left: 64, size: 7,  duration: 12, delay: -6,  drift: 22,  opacity: 0.48, tint: 'ice'   },
  { id: 14, left: 69, size: 11, duration: 18, delay: -12, drift: -24, opacity: 0.34, tint: 'white' },
  { id: 15, left: 74, size: 6,  duration: 9,  delay: -3,  drift: 15,  opacity: 0.54, tint: 'ice'   },
  { id: 16, left: 79, size: 9,  duration: 14, delay: -9,  drift: -19, opacity: 0.42, tint: 'white' },
  { id: 17, left: 84, size: 7,  duration: 11, delay: -4,  drift: 18,  opacity: 0.48, tint: 'ice'   },
  { id: 18, left: 89, size: 10, duration: 15, delay: -8,  drift: -21, opacity: 0.38, tint: 'white' },
  { id: 19, left: 94, size: 6,  duration: 10, delay: -1,  drift: 12,  opacity: 0.52, tint: 'white' },
  { id: 20, left: 97, size: 8,  duration: 13, delay: -7,  drift: -15, opacity: 0.42, tint: 'ice'   },
  { id: 21, left: 16, size: 7,  duration: 16, delay: -13, drift: 20,  opacity: 0.38, tint: 'white', desktopOnly: true },
  { id: 22, left: 32, size: 9,  duration: 15, delay: -5,  drift: -18, opacity: 0.4,  tint: 'ice',   desktopOnly: true },
  { id: 23, left: 47, size: 6,  duration: 11, delay: -9,  drift: 14,  opacity: 0.5,  tint: 'white', desktopOnly: true },
  { id: 24, left: 62, size: 10, duration: 17, delay: -3,  drift: -22, opacity: 0.36, tint: 'ice',   desktopOnly: true },
  { id: 25, left: 77, size: 7,  duration: 12, delay: -10, drift: 19,  opacity: 0.46, tint: 'white', desktopOnly: true },
  { id: 26, left: 91, size: 9,  duration: 14, delay: -6,  drift: -16, opacity: 0.42, tint: 'ice',   desktopOnly: true },
];

const SnowfallOverlay = () => (
  <div
    className="pointer-events-none fixed inset-0 z-10 overflow-hidden select-none"
    aria-hidden="true"
  >
    {SNOWFLAKES.map((flake) => (
      <span
        key={flake.id}
        className={`scot-snowflake ${flake.desktopOnly ? 'hidden sm:block' : ''} ${
          flake.tint === 'ice' ? 'scot-snowflake-ice' : 'scot-snowflake-white'
        }`}
        style={{
          left: `${flake.left}%`,
          width: `${flake.size}px`,
          height: `${flake.size}px`,
          opacity: flake.opacity,
          animationDuration: `${flake.duration}s`,
          animationDelay: `${flake.delay}s`,
          '--snow-drift': `${flake.drift}px`,
        }}
      />
    ))}
  </div>
);

export default SnowfallOverlay;
