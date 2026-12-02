// src/services/notificationService.js
// Cross-platform real-time alerts & background OS reminder scheduling:
//  - Android/iOS: Native Expo Notifications with high-priority Android channel + vibration
//  - Web: Browser Notification API + mobile vibration + distinct gentle/urgent Web Audio chimes

import { Platform, Vibration } from 'react-native';
import { doc, setDoc } from 'firebase/firestore';
import { db, isFirebaseConfigured } from './firebase';

const ANDROID_CHANNEL_ID = 'scot-alerts';
const EAS_PROJECT_ID = '49df015f-78c9-4d6f-a967-5455c941f307';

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
      description: 'Urgent classroom bookings, equipment requests, and 30-min reminders',
      importance: NotificationsModule.AndroidImportance?.MAX ?? 5,
      lockscreenVisibility: NotificationsModule.AndroidNotificationVisibility?.PUBLIC ?? 1,
      bypassDnd: true,
      showBadge: true,
      enableLights: true,
      vibrationPattern: [0, 300, 120, 300],
      lightColor: '#b91c1c',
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

// Track scheduled native notification ID -> triggerMs so we avoid redundant reschedules
// while still updating if a booking time changes or cancelling if marked Ready/Issued.
const _scheduledNativeMeta = new Map();

const parseLocalDateTime = (dateStr, timeStr) => {
  if (typeof dateStr !== 'string' || typeof timeStr !== 'string') return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  if (!y || !m || !d || isNaN(hh) || isNaN(mm)) return null;
  return new Date(y, m - 1, d, hh, mm, 0, 0);
};

const safeCancelNotification = async (identifier) => {
  _scheduledNativeMeta.delete(identifier);
  if (!NotificationsModule || typeof NotificationsModule.cancelScheduledNotificationAsync !== 'function') {
    return;
  }
  try {
    await NotificationsModule.cancelScheduledNotificationAsync(identifier);
  } catch {
    /* ignore */
  }
};

/**
 * On native Android/iOS, schedules OS-level background AlarmManager notifications for the next 48 hours
 * so alerts appear in the phone notification panel AT THE EXACT TIME even when the app is closed or screen is locked:
 *  - Every Room Booking (not yet Ready):
 *      • 30 minutes before start
 *      • Exact start time (OVERDUE: Key Not Handed Over Yet!)
 *  - Every Equipment Booking (not yet Issued):
 *      • 3 hours before start (Prep)
 *      • 30 minutes before start (Handover)
 *      • Exact start time (OVERDUE: Equipment Not Issued Yet!)
 *  - Automatically CANCELS scheduled alarms the moment a room is marked Ready, equipment is Issued, or booking is cancelled.
 */
export const syncNativeBackgroundReminders = async (
  bookings = [],
  equipmentBookings = [],
  enabled = true,
  readyRoomsByDate = {},
  readyEqIds = []
) => {
  if (Platform.OS === 'web' || !NotificationsModule) return;

  if (!enabled) {
    try {
      await NotificationsModule.cancelAllScheduledNotificationsAsync?.();
      _scheduledNativeMeta.clear();
    } catch {
      /* ignore */
    }
    return;
  }

  await initNotificationChannels();

  const nowMs = Date.now();
  const horizonMs = nowMs + 48 * 60 * 60 * 1000;
  const dateTriggerType =
    NotificationsModule.SchedulableTriggerInputTypes?.DATE || 'date';

  const activeDesiredIds = new Set();

  const scheduleOrKeep = async (identifier, triggerMs, title, body, data = {}) => {
    if (triggerMs <= nowMs + 5000 || triggerMs > horizonMs) return;
    activeDesiredIds.add(identifier);
    if (_scheduledNativeMeta.get(identifier) === triggerMs) return;
    _scheduledNativeMeta.set(identifier, triggerMs);
    try {
      await NotificationsModule.scheduleNotificationAsync({
        identifier,
        content: {
          title,
          body,
          data,
          sound: true,
          priority: 'max',
          ...(Platform.OS === 'android' ? { channelId: ANDROID_CHANNEL_ID } : {}),
        },
        trigger: {
          type: dateTriggerType,
          date: new Date(triggerMs),
          ...(Platform.OS === 'android' ? { channelId: ANDROID_CHANNEL_ID } : {}),
        },
      });
    } catch {
      _scheduledNativeMeta.delete(identifier);
    }
  };

  for (const b of bookings) {
    if (!b?.id) continue;
    const rem30Id = `room-30m-${b.id}`;
    const overdueId = `room-overdue-${b.id}`;
    const dayReady = readyRoomsByDate?.[b.date] || [];
    const isReady = Array.isArray(dayReady) && dayReady.includes(b.id);

    if (isReady) {
      await safeCancelNotification(rem30Id);
      await safeCancelNotification(overdueId);
      continue;
    }

    const startDt = parseLocalDateTime(b.date, b.startTime);
    if (!startDt) continue;

    const trigger30m = startDt.getTime() - 30 * 60 * 1000;
    const triggerOverdue = startDt.getTime();

    await scheduleOrKeep(
      rem30Id,
      trigger30m,
      `🔔 Room Needed in 30 Min: ${b.room}`,
      `${b.building || 'Campus'} · ${b.startTime}–${b.endTime}. Open room & tap Room Ready.`,
      { type: 'room', bookingId: b.id, date: b.date, tab: 'rooms' }
    );

    await scheduleOrKeep(
      overdueId,
      triggerOverdue,
      `⚠️ OVERDUE: ${b.room} Key Not Handed Over`,
      `Class started at ${b.startTime} (${b.building || 'Campus'}). Open room & tap Room Ready now!`,
      { type: 'room', bookingId: b.id, date: b.date, tab: 'rooms', overdue: '1' }
    );
  }

  for (const eq of equipmentBookings) {
    if (!eq?.id) continue;
    const rem3hId = `eq-3h-${eq.id}`;
    const rem30Id = `eq-30m-${eq.id}`;
    const overdueId = `eq-overdue-${eq.id}`;
    const isIssued = Boolean(eq.issued) || (Array.isArray(readyEqIds) && readyEqIds.includes(eq.id));

    if (isIssued) {
      await safeCancelNotification(rem3hId);
      await safeCancelNotification(rem30Id);
      await safeCancelNotification(overdueId);
      continue;
    }

    const startDt = parseLocalDateTime(eq.date, eq.startTime);
    if (!startDt) continue;

    const trigger3h = startDt.getTime() - 3 * 60 * 60 * 1000;
    const trigger30m = startDt.getTime() - 30 * 60 * 1000;
    const triggerOverdue = startDt.getTime();

    await scheduleOrKeep(
      rem3hId,
      trigger3h,
      `🔧 Equipment Prep (3 Hours): ${eq.itemsSummary || 'Equipment'}`,
      `${eq.location || 'Campus'} at ${eq.startTime}. Prepare equipment for handover.`,
      { type: 'equipment', bookingId: eq.id, date: eq.date, tab: 'equipment' }
    );

    await scheduleOrKeep(
      rem30Id,
      trigger30m,
      `🔔 Equipment Handover in 30 Min: ${eq.itemsSummary || 'Equipment'}`,
      `${eq.location || 'Campus'} (${eq.startTime}–${eq.endTime}). Tap to Mark Issued.`,
      { type: 'equipment', bookingId: eq.id, date: eq.date, tab: 'equipment' }
    );

    await scheduleOrKeep(
      overdueId,
      triggerOverdue,
      `⚠️ OVERDUE Equipment: ${eq.itemsSummary || 'Equipment'}`,
      `Session started at ${eq.startTime} (${eq.location || 'Campus'}). Deliver & tap Mark Issued now!`,
      { type: 'equipment', bookingId: eq.id, date: eq.date, tab: 'equipment', overdue: '1' }
    );
  }

  // Cancel any orphaned alarms from bookings that were cancelled or deleted
  try {
    const existing = (await NotificationsModule.getAllScheduledNotificationsAsync?.()) || [];
    for (const item of existing) {
      const id = item?.identifier;
      if (
        id &&
        (id.startsWith('room-30m-') ||
          id.startsWith('room-overdue-') ||
          id.startsWith('eq-3h-') ||
          id.startsWith('eq-30m-') ||
          id.startsWith('eq-overdue-')) &&
        !activeDesiredIds.has(id)
      ) {
        await safeCancelNotification(id);
      }
    }
  } catch {
    /* ignore */
  }
};

const simpleTokenDocId = (token) => {
  const str = String(token || '');
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  return `dev_${(h1 >>> 0).toString(16)}_${(h2 >>> 0).toString(16)}`;
};

/**
 * Registers this Android/iOS device for TRUE background / closed-app / lock-screen push notifications.
 * Obtains BOTH the native FCM device token and the Expo push token, then registers them via:
 *   1) POST /api/gantt/push/register
 *   2) Direct Firestore `staff_push_tokens` fallback (so registration succeeds even if backend Admin SDK is unavailable)
 */
export const registerForBackgroundPushAsync = async ({
  portalUrl = '',
  apiKey = '',
  staffName = 'Campus Staff',
} = {}) => {
  if (Platform.OS === 'web' || !NotificationsModule) {
    return { ok: false, reason: 'web_or_unsupported' };
  }

  try {
    await initNotificationChannels();
    const { status: existing } = await NotificationsModule.getPermissionsAsync();
    let finalPerm = existing;
    if (existing !== 'granted') {
      const req = await NotificationsModule.requestPermissionsAsync();
      finalPerm = req?.status || 'denied';
    }
    if (finalPerm !== 'granted') {
      return { ok: false, reason: 'permission_denied' };
    }

    let fcmToken = '';
    let expoPushToken = '';

    // 1. Native Android FCM / iOS APNs device push token
    try {
      const deviceTokenObj = await NotificationsModule.getDevicePushTokenAsync();
      if (deviceTokenObj?.data && typeof deviceTokenObj.data === 'string') {
        fcmToken = deviceTokenObj.data.trim();
      }
    } catch (devErr) {
      console.warn('[Push] Native device token unavailable:', devErr?.message || devErr);
    }

    // 2. Expo Push token (works via Expo Push Service -> FCM V1)
    try {
      const expoTokenObj = await NotificationsModule.getExpoPushTokenAsync({
        projectId: EAS_PROJECT_ID,
      });
      if (expoTokenObj?.data && typeof expoTokenObj.data === 'string') {
        expoPushToken = expoTokenObj.data.trim();
      }
    } catch (expoErr) {
      console.warn('[Push] Expo push token unavailable:', expoErr?.message || expoErr);
    }

    if (!fcmToken && !expoPushToken) {
      return { ok: false, reason: 'token_unavailable' };
    }

    const cleanStaff = String(staffName || 'Campus Staff').trim().slice(0, 60);
    const updatedAt = new Date().toISOString();
    let apiRegistered = false;
    let firestoreSaved = false;

    // A) Register with backend API
    const base = String(portalUrl || '').trim().replace(/\/+$/, '');
    if (base) {
      try {
        const headers = {
          'Content-Type': 'application/json',
          'x-scot-app': 'scot-live-schedule',
          ...(apiKey ? { 'x-api-key': String(apiKey).trim() } : {}),
        };
        const res = await fetch(`${base}/api/gantt/push/register`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            fcmToken,
            expoPushToken,
            platform: Platform.OS,
            staffName: cleanStaff,
          }),
        });
        const data = await res.json().catch(() => ({}));
        apiRegistered = Boolean(res.ok && data.ok && data.persisted !== false);
      } catch (err) {
        console.warn('[Push] API registration fallback:', err?.message || err);
      }
    }

    // B) Direct Firestore write backup so token is guaranteed stored in `staff_push_tokens`
    if (isFirebaseConfigured && db) {
      try {
        const docId = simpleTokenDocId(fcmToken || expoPushToken);
        await setDoc(
          doc(db, 'staff_push_tokens', docId),
          {
            ...(fcmToken ? { fcmToken } : {}),
            ...(expoPushToken ? { expoPushToken } : {}),
            platform: Platform.OS,
            staffName: cleanStaff,
            active: true,
            updatedAt,
          },
          { merge: true }
        );
        firestoreSaved = true;
      } catch (fsErr) {
        console.warn('[Push] Direct Firestore token save skipped:', fsErr?.message || fsErr);
      }
    }

    return {
      ok: apiRegistered || firestoreSaved,
      fcmToken,
      expoPushToken,
      hasFcmToken: Boolean(fcmToken),
      hasExpoToken: Boolean(expoPushToken),
      reason: apiRegistered || firestoreSaved ? 'registered' : 'save_failed',
    };
  } catch (err) {
    console.warn('[Push] Registration failed:', err?.message || err);
    return { ok: false, reason: err?.message || 'registration_error' };
  }
};

/**
 * Triggers a delayed local OS alarm (5s) + optional remote push test so staff can lock their phone
 * and verify closed-app / lock-screen notification delivery immediately.
 */
export const scheduleLockScreenTestAlert = async (delaySeconds = 5) => {
  if (Platform.OS === 'web' || !NotificationsModule) return false;
  try {
    await initNotificationChannels();
    const dateTriggerType =
      NotificationsModule.SchedulableTriggerInputTypes?.DATE || 'date';
    await NotificationsModule.scheduleNotificationAsync({
      identifier: 'scot-lockscreen-test',
      content: {
        title: '🔔 SCOT Lock-Screen Alert Test',
        body: 'Background & overdue notifications are active on your phone!',
        sound: true,
        priority: 'max',
        ...(Platform.OS === 'android' ? { channelId: ANDROID_CHANNEL_ID } : {}),
      },
      trigger: {
        type: dateTriggerType,
        date: new Date(Date.now() + delaySeconds * 1000),
        ...(Platform.OS === 'android' ? { channelId: ANDROID_CHANNEL_ID } : {}),
      },
    });
    return true;
  } catch {
    return false;
  }
};

/**
 * Listens for taps on background / closed-app notifications and navigates straight to the target booking date & tab.
 */
export const subscribeNotificationTap = (onTap) => {
  if (Platform.OS === 'web' || !NotificationsModule || typeof onTap !== 'function') {
    return () => {};
  }

  let active = true;
  // Handle cold-start tap when the app was completely closed
  if (typeof NotificationsModule.getLastNotificationResponseAsync === 'function') {
    NotificationsModule.getLastNotificationResponseAsync()
      .then((resp) => {
        if (!active || !resp) return;
        const data = resp?.notification?.request?.content?.data;
        if (data && (data.date || data.tab)) {
          onTap(data);
        }
      })
      .catch(() => {});
  }

  const sub = NotificationsModule.addNotificationResponseReceivedListener?.((resp) => {
    const data = resp?.notification?.request?.content?.data;
    if (data && (data.date || data.tab)) {
      onTap(data);
    }
  });

  return () => {
    active = false;
    sub?.remove?.();
  };
};
