// src/services/notificationService.js
// Cross-platform real-time alerts & background OS reminder scheduling:
//  - Android/iOS: Native Expo Notifications with high-priority Android channel + vibration
//  - Web: Browser Notification API + mobile vibration + distinct gentle/urgent Web Audio chimes

import { Platform, Vibration } from 'react-native';

const ANDROID_CHANNEL_ID = 'scot-alerts';

let NotificationsModule = null;
if (Platform.OS !== 'web') {
  try {
    NotificationsModule = require('expo-notifications');
    NotificationsModule.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: true,
      }),
    });
  } catch {
    NotificationsModule = null;
  }
}

export const initNotificationChannels = async () => {
  if (Platform.OS !== 'android' || !NotificationsModule) return;
  try {
    await NotificationsModule.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
      name: 'SCOT Live Alerts',
      importance: NotificationsModule.AndroidImportance?.MAX ?? 5,
      vibrationPattern: [0, 260, 120, 260],
      lightColor: '#6366f1',
      sound: 'default',
      enableVibrate: true,
    });
  } catch {
    /* ignore */
  }
};

export const getNotificationPermission = () => {
  if (Platform.OS === 'web') {
    if (typeof Notification === 'undefined') return 'unsupported';
    return Notification.permission; // 'default' | 'granted' | 'denied'
  }
  return 'native';
};

const playWebChime = (urgent = false) => {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const tone = (freq, offset, dur, peak = 0.16) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = urgent ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime + offset);
      gain.gain.setValueAtTime(0.001, ctx.currentTime + offset);
      gain.gain.exponentialRampToValueAtTime(peak, ctx.currentTime + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + offset + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + offset);
      osc.stop(ctx.currentTime + offset + dur);
    };

    if (urgent) {
      tone(880, 0, 0.16, 0.18);
      tone(1175, 0.14, 0.16, 0.18);
      tone(1397, 0.28, 0.28, 0.2);
    } else {
      tone(784, 0, 0.18, 0.14);
      tone(1046, 0.14, 0.25, 0.15);
    }
  } catch {
    /* ignore */
  }
};

export const requestAlertPermission = async () => {
  if (Platform.OS === 'web') {
    if (typeof Notification === 'undefined') return 'unsupported';
    if (Notification.permission === 'granted') return 'granted';
    try {
      return await Notification.requestPermission();
    } catch {
      return 'denied';
    }
  }

  await initNotificationChannels();
  if (NotificationsModule) {
    try {
      const { status: existing } = await NotificationsModule.getPermissionsAsync();
      if (existing === 'granted') return 'granted';
      const { status } = await NotificationsModule.requestPermissionsAsync();
      return status;
    } catch {
      return 'denied';
    }
  }
  return 'unsupported';
};

export const sendLocalNotification = async (title, body, options = {}) => {
  const { urgent = false } = options;

  if (Platform.OS === 'web') {
    playWebChime(urgent);
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(urgent ? [250, 100, 250] : [180, 80, 180]);
      } catch {
        /* ignore */
      }
    }
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      try {
        new Notification(title, {
          body,
          tag: `scot-fms-${Date.now()}`,
          requireInteraction: urgent,
        });
      } catch {
        /* ignore */
      }
    }
    return;
  }

  try {
    Vibration.vibrate(urgent ? [0, 260, 100, 260, 100, 260] : [0, 200, 90, 200]);
  } catch {
    /* ignore */
  }

  if (NotificationsModule) {
    try {
      await NotificationsModule.scheduleNotificationAsync({
        content: {
          title,
          body,
          sound: true,
          priority: urgent ? 'high' : 'default',
          ...(Platform.OS === 'android' ? { channelId: ANDROID_CHANNEL_ID } : {}),
        },
        trigger: null,
      });
    } catch {
      /* ignore */
    }
  }
};

// Track already-scheduled native OS notification keys so we never duplicate alerts
const _scheduledNativeKeys = new Set();

const parseLocalDateTime = (dateStr, timeStr) => {
  if (typeof dateStr !== 'string' || typeof timeStr !== 'string') return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  if (!y || !m || !d || isNaN(hh) || isNaN(mm)) return null;
  return new Date(y, m - 1, d, hh, mm, 0, 0);
};

/**
 * On native Android/iOS, schedules OS-level background reminders for upcoming bookings
 * within the next 24 hours:
 *  - Every Room Booking: 30 minutes before start time
 *  - Every Equipment Booking: 3 hours before start time AND 30 minutes before start time
 */
export const syncNativeBackgroundReminders = async (
  bookings = [],
  equipmentBookings = [],
  enabled = true
) => {
  if (Platform.OS === 'web' || !NotificationsModule || !enabled) return;

  await initNotificationChannels();

  const nowMs = Date.now();
  const horizonMs = nowMs + 24 * 60 * 60 * 1000;
  const dateTriggerType =
    NotificationsModule.SchedulableTriggerInputTypes?.DATE || 'date';

  const scheduleOnce = async (key, triggerMs, title, body) => {
    if (_scheduledNativeKeys.has(key)) return;
    if (triggerMs <= nowMs + 15000 || triggerMs > horizonMs) return;
    _scheduledNativeKeys.add(key);
    try {
      await NotificationsModule.scheduleNotificationAsync({
        content: {
          title,
          body,
          sound: true,
          ...(Platform.OS === 'android' ? { channelId: ANDROID_CHANNEL_ID } : {}),
        },
        trigger: {
          type: dateTriggerType,
          date: new Date(triggerMs),
          ...(Platform.OS === 'android' ? { channelId: ANDROID_CHANNEL_ID } : {}),
        },
      });
    } catch {
      _scheduledNativeKeys.delete(key);
    }
  };

  for (const b of bookings) {
    const startDt = parseLocalDateTime(b.date, b.startTime);
    if (!startDt) continue;
    const trigger30m = startDt.getTime() - 30 * 60 * 1000;
    await scheduleOnce(
      `room-30m-${b.id}-${b.date}-${b.startTime}`,
      trigger30m,
      `Room Needed in 30 Min: ${b.room}`,
      `${b.building || ''} · ${b.startTime}–${b.endTime}. Tap to open & Mark as Read.`
    );
  }

  for (const eq of equipmentBookings) {
    if (eq.issued) continue;
    const startDt = parseLocalDateTime(eq.date, eq.startTime);
    if (!startDt) continue;
    const trigger3h = startDt.getTime() - 3 * 60 * 60 * 1000;
    const trigger30m = startDt.getTime() - 30 * 60 * 1000;
    await scheduleOnce(
      `eq-3h-${eq.id}-${eq.date}-${eq.startTime}`,
      trigger3h,
      `Equipment Prep (3 Hours): ${eq.itemsSummary || 'Equipment'}`,
      `${eq.location || 'Campus'} at ${eq.startTime}. Prepare & Mark as Read.`
    );
    await scheduleOnce(
      `eq-30m-${eq.id}-${eq.date}-${eq.startTime}`,
      trigger30m,
      `Equipment Handover in 30 Min: ${eq.itemsSummary || 'Equipment'}`,
      `${eq.location || 'Campus'} (${eq.startTime}–${eq.endTime}). Tap to Mark Issued.`
    );
  }
};
