// src/components/AutoReadTracker.js
// Cross-platform viewport visibility wrapper that automatically triggers "Mark as Read"
// when a booking card scrolls into view and stays visible for `dwellMs` (default 750ms).
//  - Web (Expo Web): Uses native browser IntersectionObserver (threshold 0.45).
//  - Android / iOS APK: Uses View.measureInWindow on layout and ScrollView scroll ticks.
// Zero overhead once a booking is already marked as Seen (`enabled={false}`).

import React, { useEffect, useRef } from 'react';
import { Dimensions, Platform, View } from 'react-native';

const DEFAULT_DWELL_MS = 750;
const MIN_VISIBLE_RATIO = 0.45;
const MIN_VISIBLE_PX = 40;

const AutoReadTracker = ({
  itemId,
  enabled = true,
  scrollTick = 0,
  viewport = null,
  dwellMs = DEFAULT_DWELL_MS,
  onAutoRead,
  style,
  children,
}) => {
  const viewRef = useRef(null);
  const timerRef = useRef(null);
  const triggeredRef = useRef(false);
  const onAutoReadRef = useRef(onAutoRead);
  onAutoReadRef.current = onAutoRead;

  // Reset single-fire guard if recycled for a different booking ID
  useEffect(() => {
    triggeredRef.current = false;
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [itemId]);

  const clearDwell = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const scheduleRead = () => {
    if (triggeredRef.current || timerRef.current) return;
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      if (triggeredRef.current) return;
      triggeredRef.current = true;
      onAutoReadRef.current?.();
    }, dwellMs);
  };

  // Web: Native IntersectionObserver for smooth, zero-jank scroll detection
  useEffect(() => {
    if (!enabled || triggeredRef.current || Platform.OS !== 'web') {
      clearDwell();
      return;
    }
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') {
      return;
    }

    const node = viewRef.current;
    if (!node || typeof node.getBoundingClientRect !== 'function') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (triggeredRef.current) return;
        const entry = entries[0];
        if (!entry) return;
        const visibleEnough =
          entry.isIntersecting &&
          (entry.intersectionRatio >= MIN_VISIBLE_RATIO ||
            (entry.intersectionRect && entry.intersectionRect.height >= MIN_VISIBLE_PX));

        if (visibleEnough) {
          scheduleRead();
        } else {
          clearDwell();
        }
      },
      { threshold: [0, 0.25, MIN_VISIBLE_RATIO, 0.75] }
    );

    observer.observe(node);
    return () => {
      observer.disconnect();
      clearDwell();
    };
  }, [enabled, itemId, dwellMs]);

  // Native (Android / iOS): Measure card window coordinates on mount + scroll ticks
  const checkNativeVisibility = () => {
    if (!enabled || triggeredRef.current || Platform.OS === 'web') return;
    const node = viewRef.current;
    if (!node || typeof node.measureInWindow !== 'function') return;

    node.measureInWindow((x, y, width, height) => {
      if (triggeredRef.current || !width || !height) return;
      const win = Dimensions.get('window');
      const vpTop = typeof viewport?.top === 'number' ? viewport.top : 0;
      const vpBottom =
        typeof viewport?.bottom === 'number' && viewport.bottom > vpTop ? viewport.bottom : win.height;

      const visibleTop = Math.max(y, vpTop);
      const visibleBottom = Math.min(y + height, vpBottom);
      const visibleHeight = Math.max(0, visibleBottom - visibleTop);

      const visibleLeft = Math.max(x, 0);
      const visibleRight = Math.min(x + width, win.width);
      const visibleWidth = Math.max(0, visibleRight - visibleLeft);

      const vRatio = visibleHeight / height;
      const hRatio = visibleWidth / width;

      const verticallyVisible =
        vRatio >= MIN_VISIBLE_RATIO || visibleHeight >= Math.min(height * 0.85, MIN_VISIBLE_PX);
      const horizontallyVisible =
        hRatio >= MIN_VISIBLE_RATIO || visibleWidth >= Math.min(width * 0.85, MIN_VISIBLE_PX);

      if (verticallyVisible && horizontallyVisible) {
        scheduleRead();
      } else {
        clearDwell();
      }
    });
  };

  useEffect(() => {
    if (!enabled || triggeredRef.current || Platform.OS === 'web') {
      clearDwell();
      return;
    }
    const raf = setTimeout(checkNativeVisibility, 60);
    return () => clearTimeout(raf);
  }, [enabled, itemId, scrollTick, viewport?.top, viewport?.bottom]);

  // Once already seen, render transparently with zero timers/observers
  if (!enabled) {
    return style ? <View style={style}>{children}</View> : <>{children}</>;
  }

  return (
    <View
      ref={viewRef}
      collapsable={false}
      onLayout={Platform.OS !== 'web' ? checkNativeVisibility : undefined}
      style={style}
    >
      {children}
    </View>
  );
};

export default AutoReadTracker;
