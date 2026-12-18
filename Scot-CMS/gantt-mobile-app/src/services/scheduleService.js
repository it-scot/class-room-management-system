// src/services/scheduleService.js
// Direct Real-Time Firebase Firestore Streaming Engine for SCOT Live Schedule Mobile App.
// Architecture:
//  - Primary: Persistent WebSocket/gRPC Firestore `onSnapshot` listeners directly on
//    `bookings`, `equipment_bookings`, and `room_readiness` (sub-second live push, delta-only reads).
//  - Bounded Rolling Window: Streams from 7 days ago onward (automatic single-field `date` index)
//    with on-demand historical date loading when staff browse older dates.
//  - Direct Live Writes:
//      • Mark Equipment Issued -> writes `{ issued, issuedAt }` directly to Firestore (<100ms sync)
//        and triggers `/api/gantt/equipment/issue` for automated email to ishan.madhuranga@scot.lk & disitha@scot.lk.
//      • Mark Room Opened & Ready -> writes directly to `room_readiness/{bookingId}` so all staff phones sync live.
//  - Zero-Downtime Fallback: If Firestore rules aren't deployed yet (`permission-denied`),
//    automatically falls back to adaptive Portal API polling without interrupting staff.

import { AppState, Platform } from 'react-native';
import { format, subDays } from 'date-fns';
import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, isFirebaseConfigured, ensureSilentAuth } from './firebase';
import { DEFAULT_BUILDINGS } from '../config/apiConfig';

const FETCH_TIMEOUT_MS = 12000;
const BASE_POLL_MS = 5000;
const MAX_BACKOFF_MS = 30000;
export const LIVE_WINDOW_PAST_DAYS = 7;

export const getLiveWindowStartDate = () =>
  format(subDays(new Date(), LIVE_WINDOW_PAST_DAYS), 'yyyy-MM-dd');

export const normalizeUrl = (url) => String(url || '').trim().replace(/\/+$/, '');

const fetchWithTimeout = async (url, options = {}, timeoutMs = FETCH_TIMEOUT_MS) => {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    return await fetch(url, {
      ...options,
      ...(controller ? { signal: controller.signal } : {}),
    });
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error('Request timed out. Checking connection…');
    }
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
};

// ─── Document Normalizers (matches portal schema 1:1) ───────────────────────

const normalizeRoomDoc = (id, d = {}) => ({
  id,
  building: d.building || '',
  room: d.room || '',
  date: d.date || '',
  startTime: d.startTime || '',
  endTime: d.endTime || '',
  seats: d.seats || '',
  department: d.department || '',
  bookedFor: d.bookedFor || d.inPersonLecturers || d.userEmail || '',
  reason: d.reason || '',
  specialRequirement: d.specialRequirement || '',
  status: d.status || 'Approved',
});

const normalizeEquipmentDoc = (id, d = {}) => {
  const items = Array.isArray(d.items) ? d.items : [];
  const itemsSummary =
    d.itemsSummary || items.map((i) => `${i.name} (x${i.quantity || 1})`).join(', ');
  const totalQuantity =
    d.totalQuantity || items.reduce((sum, i) => sum + Number(i.quantity || 1), 0) || 1;

  return {
    id,
    items,
    itemsSummary,
    totalQuantity,
    location: d.location || '',
    date: d.date || '',
    startTime: d.startTime || '',
    endTime: d.endTime || '',
    department: d.department || '',
    bookedFor:
      d.bookedFor ||
      (Array.isArray(d.bookForEmails) ? d.bookForEmails.join(', ') : '') ||
      d.userEmail ||
      '',
    userName: d.userName || d.userEmail || '',
    supervisorEmail: d.supervisorEmail || '',
    reason: d.reason || '',
    specialRequirement: d.specialRequirement || '',
    duplicateEquipmentNote: d.duplicateEquipmentNote || '',
    status: d.status || 'Approved',
    issued: Boolean(d.issued),
    issuedAt: d.issuedAt || null,
  };
};

const isActiveBooking = (b) => b.status !== 'Rejected' && b.status !== 'Cancelled';

const sortByDateTime = (a, b) =>
  `${a.date || ''} ${a.startTime || ''}`.localeCompare(`${b.date || ''} ${b.startTime || ''}`);

// ─── Direct Firestore Past-Date On-Demand Loader ────────────────────────────

export const fetchDateArchiveFromFirestore = async (dateStr) => {
  if (!isFirebaseConfigured || !db || !dateStr) return null;
  try {
    await ensureSilentAuth();
    const [roomsSnap, eqSnap, readySnap] = await Promise.all([
      getDocs(query(collection(db, 'bookings'), where('date', '==', dateStr))),
      getDocs(query(collection(db, 'equipment_bookings'), where('date', '==', dateStr))),
      getDocs(query(collection(db, 'room_readiness'), where('date', '==', dateStr))).catch(() => null),
    ]);

    const bookings = roomsSnap.docs
      .map((d) => normalizeRoomDoc(d.id, d.data()))
      .filter(isActiveBooking)
      .sort(sortByDateTime);

    const equipmentBookings = eqSnap.docs
      .map((d) => normalizeEquipmentDoc(d.id, d.data()))
      .filter(isActiveBooking)
      .sort(sortByDateTime);

    const readyIds = [];
    if (readySnap) {
      readySnap.docs.forEach((d) => {
        const data = d.data();
        if (data?.ready) readyIds.push(data.bookingId || d.id);
      });
    }

    return { bookings, equipmentBookings, readyIds };
  } catch {
    return null;
  }
};

export const fetchAllGeneratorBookingsFromFirestore = async () => {
  if (!isFirebaseConfigured || !db) return null;
  try {
    await ensureSilentAuth();
    const snap = await getDocs(collection(db, 'equipment_bookings'));
    return snap.docs
      .map((d) => normalizeEquipmentDoc(d.id, d.data()))
      .filter((b) => {
        if (!isActiveBooking(b)) return false;
        const hasGenItem =
          Array.isArray(b.items) &&
          b.items.some((it) => {
            const id = String(it?.id || '').trim().toLowerCase();
            const name = String(it?.name || '').trim().toLowerCase();
            return id === 'generator' || name.includes('generator');
          });
        return hasGenItem || String(b.itemsSummary || '').toLowerCase().includes('generator');
      })
      .sort(sortByDateTime);
  } catch {
    return null;
  }
};

// ─── Direct Live Firestore Writes ───────────────────────────────────────────

/**
 * One-way locked classroom completion:
 *  1) Writes `{ ready: true }` directly to Firestore `room_readiness/{bookingId}` (cannot be unmarked!)
 *  2) Immediately triggers `/api/gantt/room/ready` so an individual automated email is sent
 *     to ishan.madhuranga@scot.lk & disitha@scot.lk for THIS specific classroom booking.
 */
export const markRoomReadyAndNotify = async (
  baseUrl,
  apiKey,
  booking,
  staffName = 'Campus Staff'
) => {
  if (!booking?.id) throw new Error('Missing room booking ID');
  const readyAt = new Date().toISOString();
  const cleanStaff = String(staffName || 'Campus Staff').trim().slice(0, 60);
  let firestoreUpdated = false;

  // 1. Direct real-time Firestore write (strictly one-way ready: true)
  if (isFirebaseConfigured && db) {
    try {
      await ensureSilentAuth();
      await setDoc(
        doc(db, 'room_readiness', booking.id),
        {
          bookingId: booking.id,
          date: String(booking.date || ''),
          ready: true,
          staffName: cleanStaff,
          updatedAt: readyAt,
        },
        { merge: true }
      );
      firestoreUpdated = true;
    } catch (err) {
      console.warn('[Firestore room_readiness] Falling back to backend:', err?.message || err);
    }
  }

  // 2. Immediately dispatch individual automated email via backend (works with zero manual API key!)
  const base = normalizeUrl(baseUrl);
  const key = String(apiKey || '').trim();
  if (base) {
    try {
      const headers = {
        'Content-Type': 'application/json',
        'x-scot-app': 'scot-live-schedule',
        ...(key ? { 'x-api-key': key } : {}),
      };
      const res = await fetchWithTimeout(
        `${base}/api/gantt/room/ready`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({ ...booking, readyAt, staffName: cleanStaff }),
        },
        15000
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        return { ...data, readyAt, firestoreUpdated };
      }
      return {
        ok: true,
        id: booking.id,
        ready: true,
        readyAt,
        firestoreUpdated,
        emailWarning: data.error || `Email service responded ${res.status}`,
      };
    } catch (err) {
      return {
        ok: true,
        id: booking.id,
        ready: true,
        readyAt,
        firestoreUpdated,
        emailWarning: err?.message || 'Could not reach email server',
      };
    }
  }

  return {
    ok: true,
    id: booking.id,
    ready: true,
    readyAt,
    firestoreUpdated,
    emailSent: false,
    emailWarning: 'Portal email server URL is not configured.',
  };
};

export const setRoomReadyInFirestore = async (
  bookingId,
  dateStr,
  _ready,
  staffName = 'Campus Staff'
) => markRoomReadyAndNotify('', '', { id: bookingId, date: dateStr }, staffName);

const computeMinutesBeforeStart = (dateStr, startTime) => {
  if (typeof dateStr !== 'string' || typeof startTime !== 'string') return 0;
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = startTime.split(':').map(Number);
  if (!y || !m || !d || isNaN(hh) || isNaN(mm)) return 0;
  const startDt = new Date(y, m - 1, d, hh, mm, 0, 0);
  return Math.round((startDt.getTime() - Date.now()) / 60000);
};

/**
 * Records a supporting staff acknowledgement ("Mark as Read", "Room Ready", or "Equipment Issued")
 * directly to Firestore `staff_acknowledgements` so supervisors can monitor staff compliance live.
 * For explicit "Mark as Read" clicks, also triggers an individual automated manager email via
 * POST /api/gantt/acknowledge (idempotent via Firestore `readEmailSent`).
 */
export const recordStaffAcknowledgement = async ({
  bookingId,
  bookingType = 'room',
  ackType = 'read',
  readSource = 'manual',
  title = '',
  date = '',
  startTime = '',
  endTime = '',
  staffName = 'Campus Staff',
  portalUrl = '',
  apiKey = '',
}) => {
  const acknowledgedAt = new Date().toISOString();
  const minutesBeforeStart = computeMinutesBeforeStart(date, startTime);
  const record = {
    bookingId: String(bookingId || ''),
    bookingType: bookingType === 'equipment' ? 'equipment' : 'room',
    ackType: ['read', 'room_ready', 'equipment_issued'].includes(ackType) ? ackType : 'read',
    ...(ackType === 'read' ? { readSource: readSource === 'scroll' ? 'scroll' : 'manual' } : {}),
    title: String(title || '').slice(0, 140),
    date: String(date || ''),
    startTime: String(startTime || ''),
    endTime: String(endTime || ''),
    staffName: String(staffName || 'Campus Staff').trim().slice(0, 60),
    acknowledgedAt,
    minutesBeforeStart,
    onTime: minutesBeforeStart >= 0,
  };

  let savedToDb = false;
  if (isFirebaseConfigured && db && bookingId) {
    try {
      await ensureSilentAuth();
      const docId = `${record.bookingType}_${record.bookingId}_${record.ackType}`;
      await setDoc(doc(db, 'staff_acknowledgements', docId), record, { merge: true });
      savedToDb = true;
    } catch (err) {
      console.warn('[Firestore staff_acknowledgements] Local fallback:', err?.message || err);
    }
  }

  // Only fall back to backend `/api/gantt/acknowledge` for Firestore persistence if direct DB write failed (no Seen email is sent).
  const base = normalizeUrl(portalUrl);
  const key = String(apiKey || '').trim();
  if (!savedToDb && record.ackType === 'read' && base && bookingId) {
    try {
      const headers = {
        'Content-Type': 'application/json',
        'x-scot-app': 'scot-live-schedule',
        ...(key ? { 'x-api-key': key } : {}),
      };
      await fetchWithTimeout(
        `${base}/api/gantt/acknowledge`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify(record),
        },
        15000
      );
    } catch (err) {
      console.warn('[API /gantt/acknowledge] Persistence fallback:', err?.message || err);
    }
  }

  return { savedToDb, emailSent: false, record };
};

/**
 * Triggers the urgent overdue warning email to managers when a class or equipment session reaches
 * its scheduled start time (e.g., 8:00 AM) and supporting staff have STILL NOT marked it Read / Ready / Issued.
 * Server deduplicates via Firestore `overdue_warnings/{type}_{id}` so each booking warns at most once.
 */
export const triggerOverdueWarning = async (baseUrl, apiKey, booking, bookingType = 'room') => {
  const base = normalizeUrl(baseUrl);
  const key = String(apiKey || '').trim();
  if (!base || !booking?.id) {
    return { ok: false, skipped: true };
  }
  try {
    const headers = {
      'Content-Type': 'application/json',
      'x-scot-app': 'scot-live-schedule',
      ...(key ? { 'x-api-key': key } : {}),
    };
    const res = await fetchWithTimeout(
      `${base}/api/gantt/overdue-warning`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ booking, bookingType }),
      },
      15000
    );
    const data = await res.json().catch(() => ({}));
    return { ok: Boolean(res.ok && data.ok), ...data };
  } catch (err) {
    console.warn('[API /gantt/overdue-warning] Failed:', err?.message || err);
    return { ok: false, error: err?.message || 'Network error' };
  }
};

/**
 * Marks equipment as Issued:
 *  1) Writes `{ issued: true, issuedAt }` directly to Firestore `equipment_bookings/{id}` (<100ms multi-device live push)
 *  2) Calls backend `/api/gantt/equipment/issue` to send the automated email to ishan.madhuranga@scot.lk & disitha@scot.lk.
 */
export const markEquipmentAsIssued = async (baseUrl, apiKey, booking) => {
  if (!booking?.id) throw new Error('Missing equipment booking ID');
  const issuedAt = new Date().toISOString();
  let firestoreUpdated = false;

  // 1. Direct real-time Firestore update (sub-second live sync across all phones)
  if (isFirebaseConfigured && db) {
    try {
      await ensureSilentAuth();
      await updateDoc(doc(db, 'equipment_bookings', booking.id), {
        issued: true,
        issuedAt,
      });
      firestoreUpdated = true;
    } catch (fsErr) {
      console.warn('[Firestore Issue] Falling back to backend persistence:', fsErr?.message || fsErr);
    }
  }

  // 2. Trigger automated email via backend (works with zero manual API key!)
  const base = normalizeUrl(baseUrl);
  const key = String(apiKey || '').trim();
  if (base) {
    try {
      const headers = {
        'Content-Type': 'application/json',
        'x-scot-app': 'scot-live-schedule',
        ...(key ? { 'x-api-key': key } : {}),
      };
      const res = await fetchWithTimeout(
        `${base}/api/gantt/equipment/issue`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({ ...booking, issuedAt }),
        },
        15000
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        if (!firestoreUpdated) {
          throw new Error(data.error || `Failed to mark equipment issued (${res.status})`);
        }
        return {
          ok: true,
          id: booking.id,
          issued: true,
          issuedAt,
          firestoreUpdated,
          emailWarning: data.error || `Email service responded ${res.status}`,
        };
      }
      return { ...data, firestoreUpdated };
    } catch (err) {
      if (!firestoreUpdated) {
        throw err;
      }
      return {
        ok: true,
        id: booking.id,
        issued: true,
        issuedAt,
        firestoreUpdated,
        emailWarning: err?.message || 'Could not reach email server',
      };
    }
  }

  if (!firestoreUpdated) {
    throw new Error('Could not mark equipment issued — database & portal server unavailable.');
  }

  return {
    ok: true,
    id: booking.id,
    issued: true,
    issuedAt,
    firestoreUpdated,
    emailSent: false,
    emailWarning: 'Portal email server URL is not configured.',
  };
};

    // ─── Portal API Fallback Helpers (Zero-Downtime Backup) ─────────────────────

    export const verifyGanttKey = async (baseUrl, apiKey) => {
      const base = normalizeUrl(baseUrl);
      const res = await fetchWithTimeout(`${base}/api/gantt/verify?_t=${Date.now()}`, {
        headers: { 'x-api-key': String(apiKey || '').trim() },
        cache: 'no-store',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `Server responded ${res.status}`);
      }
      return data;
    };

    export const fetchGanttSchedule = async (baseUrl, apiKey) => {
      const base = normalizeUrl(baseUrl);
      const res = await fetchWithTimeout(`${base}/api/gantt/schedule?_t=${Date.now()}`, {
        headers: { 'x-api-key': String(apiKey || '').trim() },
        cache: 'no-store',
      });
      if (res.status === 401 || res.status === 503) {
        const data = await res.json().catch(() => ({}));
        const err = new Error(data.error || 'Invalid or disabled API key');
        err.status = res.status;
        throw err;
      }
      if (!res.ok) {
        throw new Error(`Schedule request failed (${res.status})`);
      }
      return res.json();
    };

    const computeSnapshotFingerprint = (bookings, equipmentBookings) => {
      const roomSig = (bookings || [])
        .map((b) => `${b.id}:${b.date}:${b.startTime}-${b.endTime}:${b.status}:${b.room}`)
        .join('|');
      const eqSig = (equipmentBookings || [])
        .map((e) => `${e.id}:${e.date}:${e.startTime}-${e.endTime}:${e.status}:${e.issued ? 1 : 0}`)
        .join('|');
      return `${roomSig}##${eqSig}`;
    };

    const isAppForeground = () => {
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        return document.visibilityState !== 'hidden';
      }
      return AppState.currentState === 'active' || AppState.currentState == null;
    };

    const startApiFallbackSync = (baseUrl, apiKey, callbacks) => {
      const base = normalizeUrl(baseUrl);
      const key = String(apiKey || '').trim();

      let active = true;
      let inFlight = false;
      let pollTimer = null;
      let consecutiveErrors = 0;
      let lastFingerprint = null;
      let authFailed = false;

      const clearScheduled = () => {
        if (pollTimer) {
          clearTimeout(pollTimer);
          pollTimer = null;
        }
      };

      const scheduleNext = () => {
        clearScheduled();
        if (!active || authFailed || !isAppForeground()) return;
        const delay =
          consecutiveErrors === 0
            ? BASE_POLL_MS
            : Math.min(BASE_POLL_MS * Math.pow(2, consecutiveErrors), MAX_BACKOFF_MS);
        pollTimer = setTimeout(() => syncOnce(false), delay);
      };

      const syncOnce = async (forceEmit = false) => {
        if (!active || !base || !key || inFlight) return;
        if (forceEmit) authFailed = false;
        if (authFailed) return;

        clearScheduled();
        inFlight = true;
        try {
          const data = await fetchGanttSchedule(base, key);
          if (!active) return;

          consecutiveErrors = 0;
          const bookings = data.bookings || [];
          const equipmentBookings = data.equipmentBookings || [];
          const fingerprint = computeSnapshotFingerprint(bookings, equipmentBookings);

          callbacks.onStatus?.('api-live');
          if (forceEmit || fingerprint !== lastFingerprint) {
            lastFingerprint = fingerprint;
            callbacks.onSnapshot?.({
              mode: 'api-fallback',
              buildings: data.buildings || DEFAULT_BUILDINGS,
              bookings,
              equipmentBookings,
              updatedAt: data.updatedAt || new Date().toISOString(),
            });
          } else {
            callbacks.onHeartbeat?.(data.updatedAt || new Date().toISOString());
          }
        } catch (err) {
          if (!active) return;
          consecutiveErrors += 1;
          if (err?.status === 401) authFailed = true;
          callbacks.onStatus?.('reconnecting');
          callbacks.onError?.(err.message || 'Unable to connect to portal server', err.status);
        } finally {
          inFlight = false;
          scheduleNext();
        }
      };

      syncOnce(true);

      const appStateSub = AppState.addEventListener('change', (state) => {
        if (!active) return;
        if (state === 'active') syncOnce(false);
        else clearScheduled();
      });

      const handleVisibility = () => {
        if (!active || typeof document === 'undefined') return;
        if (document.visibilityState === 'visible') syncOnce(false);
        else clearScheduled();
      };
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', handleVisibility);
      }

      return {
        refreshNow: () => syncOnce(true),
        stop: () => {
          active = false;
          clearScheduled();
          appStateSub?.remove?.();
          if (Platform.OS === 'web' && typeof document !== 'undefined') {
            document.removeEventListener('visibilitychange', handleVisibility);
          }
        },
      };
    };

    // ─── Primary Direct Real-Time Firestore Sync Engine ─────────────────────────

    /**
     * Connects directly to Firebase Firestore using persistent WebSocket `onSnapshot` listeners
     * for instant (<150ms) push updates on:
     *   1) `bookings` (classrooms)
     *   2) `equipment_bookings` (equipment reservations + issued status)
     *   3) `room_readiness` (live shared "Opened & Ready" checklist across all staff phones)
     *
     * Automatically falls back to the Portal API if Firestore rules aren't deployed yet.
     * Returns { stop, refreshNow, getMode }.
     */
    export const startLiveDatabaseSync = (fallbackPortalUrl, fallbackApiKey, callbacks) => {
      if (!isFirebaseConfigured || !db) {
        if (fallbackPortalUrl && fallbackApiKey) {
          const apiCtrl = startApiFallbackSync(fallbackPortalUrl, fallbackApiKey, callbacks);
          return { ...apiCtrl, getMode: () => 'api-fallback' };
        }
        callbacks.onStatus?.('preview');
        return { stop: () => { }, refreshNow: async () => { }, getMode: () => 'preview' };
      }

      let active = true;
      let currentMode = 'firestore';
      let unsubRooms = null;
      let unsubEq = null;
      let unsubReady = null;
      let unsubAcks = null;
      let fallbackCtrl = null;

      let roomsInit = false;
      let eqInit = false;
      let latestRooms = [];
      let latestEq = [];
      const windowStart = getLiveWindowStartDate();

      const stopFirestoreListeners = () => {
        if (unsubRooms) { unsubRooms(); unsubRooms = null; }
        if (unsubEq) { unsubEq(); unsubEq = null; }
        if (unsubReady) { unsubReady(); unsubReady = null; }
        if (unsubAcks) { unsubAcks(); unsubAcks = null; }
      };

      const activateFallback = (reason) => {
        if (!active || fallbackCtrl) return;
        stopFirestoreListeners();
        if (fallbackPortalUrl && fallbackApiKey) {
          currentMode = 'api-fallback';
          callbacks.onModeChange?.('api-fallback', reason);
          fallbackCtrl = startApiFallbackSync(fallbackPortalUrl, fallbackApiKey, callbacks);
        } else {
          callbacks.onStatus?.('reconnecting');
          callbacks.onError?.(reason || 'Firestore connection failed.');
        }
      };

      let serverConnected = false;

      const emitCombinedSnapshot = (fromCache = false) => {
        if (!fromCache) serverConnected = true;
        const isCachedOnly = fromCache && !serverConnected;
        callbacks.onStatus?.(isCachedOnly ? 'firestore-cached' : 'firestore-live');
        callbacks.onSnapshot?.({
          mode: 'firestore',
          fromCache: isCachedOnly,
          buildings: DEFAULT_BUILDINGS,
          bookings: latestRooms,
          equipmentBookings: latestEq,
          updatedAt: new Date().toISOString(),
        });
      };

      const attachStreams = async () => {
        await ensureSilentAuth();
        if (!active) return;

        // 1. Live Classroom Bookings Stream (includeMetadataChanges: true so fromCache->server flips status to Live immediately!)
        const roomsQuery = query(
          collection(db, 'bookings'),
          where('date', '>=', windowStart)
        );
        unsubRooms = onSnapshot(
          roomsQuery,
          { includeMetadataChanges: true },
          (snap) => {
            if (!active) return;

            const nextRooms = snap.docs
              .map((d) => normalizeRoomDoc(d.id, d.data()))
              .filter(isActiveBooking)
              .sort(sortByDateTime);

            const changes = snap.docChanges();
            if (roomsInit && changes.length > 0 && !snap.metadata.fromCache) {
              changes.forEach((change) => {
                const docObj = normalizeRoomDoc(change.doc.id, change.doc.data());
                if (change.type === 'added' && isActiveBooking(docObj)) {
                  callbacks.onRoomEvent?.({ type: 'added', booking: docObj });
                } else if (change.type === 'removed' || (change.type === 'modified' && !isActiveBooking(docObj))) {
                  callbacks.onRoomEvent?.({ type: 'cancelled', booking: docObj });
                } else if (change.type === 'modified' && isActiveBooking(docObj)) {
                  callbacks.onRoomEvent?.({ type: 'modified', booking: docObj });
                }
              });
            }
            if (!snap.metadata.fromCache) {
              roomsInit = true;
            }
            latestRooms = nextRooms;
            currentMode = 'firestore';
            callbacks.onModeChange?.('firestore', '');
            emitCombinedSnapshot(snap.metadata.fromCache);
          },
          (err) => {
            if (!active) return;
            console.warn('[Firestore bookings stream]', err?.code, err?.message);
            if (err?.code === 'permission-denied') {
              activateFallback('Deploy updated Firestore rules to enable <150ms direct DB push. Using Portal API backup.');
            } else {
              callbacks.onStatus?.('reconnecting');
              callbacks.onError?.(err?.message || 'Live database stream interrupted. Reconnecting…');
            }
          }
        );

        // 2. Live Equipment Bookings Stream (includeMetadataChanges: true for instant live confirmation)
        const eqQuery = query(
          collection(db, 'equipment_bookings'),
          where('date', '>=', windowStart)
        );
        unsubEq = onSnapshot(
          eqQuery,
          { includeMetadataChanges: true },
          (snap) => {
            if (!active) return;

            const nextEq = snap.docs
              .map((d) => normalizeEquipmentDoc(d.id, d.data()))
              .filter(isActiveBooking)
              .sort(sortByDateTime);

            const changes = snap.docChanges();
            if (eqInit && changes.length > 0 && !snap.metadata.fromCache) {
              changes.forEach((change) => {
                const docObj = normalizeEquipmentDoc(change.doc.id, change.doc.data());
                if (change.type === 'added' && isActiveBooking(docObj)) {
                  callbacks.onEquipmentEvent?.({ type: 'added', booking: docObj });
                } else if (change.type === 'modified' && docObj.issued) {
                  callbacks.onEquipmentEvent?.({ type: 'issued', booking: docObj });
                } else if (change.type === 'removed' || (change.type === 'modified' && !isActiveBooking(docObj))) {
                  callbacks.onEquipmentEvent?.({ type: 'cancelled', booking: docObj });
                }
              });
            }
            if (!snap.metadata.fromCache) {
              eqInit = true;
            }
            latestEq = nextEq;
            if (currentMode === 'firestore') {
              emitCombinedSnapshot(snap.metadata.fromCache);
            }
          },
          (err) => {
            if (!active) return;
            console.warn('[Firestore equipment stream]', err?.code, err?.message);
            if (err?.code === 'permission-denied') {
              activateFallback('Deploy updated Firestore rules to enable <150ms direct DB push. Using Portal API backup.');
            }
          }
        );

        // 3. Live Shared Room Readiness Checklist (multi-device "Opened & Ready" sync)
        const readyQuery = query(
          collection(db, 'room_readiness'),
          where('date', '>=', windowStart)
        );
        unsubReady = onSnapshot(
          readyQuery,
          (snap) => {
            if (!active) return;
            const byDate = {};
            snap.docs.forEach((d) => {
              const data = d.data();
              if (data?.ready && data?.date) {
                if (!byDate[data.date]) byDate[data.date] = [];
                byDate[data.date].push(data.bookingId || d.id);
              }
            });
            callbacks.onReadinessSync?.(byDate);
          },
          () => {
            // Non-critical: silently keep local AsyncStorage checklist if collection rules aren't deployed yet
          }
        );

        // 4. Live Staff Acknowledgements Stream ("Mark as Read" synced across all staff devices)
        const acksQuery = query(
          collection(db, 'staff_acknowledgements'),
          where('date', '>=', windowStart)
        );
        unsubAcks = onSnapshot(
          acksQuery,
          (snap) => {
            if (!active) return;
            const readMap = {};
            snap.docs.forEach((d) => {
              const data = d.data();
              if (data?.bookingId && data?.ackType === 'read') {
                readMap[data.bookingId] = {
                  acknowledgedAt: data.acknowledgedAt,
                  staffName: data.staffName || 'Campus Staff',
                  minutesBeforeStart: data.minutesBeforeStart,
                  onTime: data.onTime,
                };
              }
            });
            callbacks.onAcknowledgementsSync?.(readMap);
          },
          () => {
            // Non-critical: falls back gracefully to local AsyncStorage read tracking
          }
        );
      };

      attachStreams();

      const refreshNow = async () => {
        if (!active) return;
        if (fallbackCtrl) {
          await fallbackCtrl.refreshNow();
          return;
        }
        try {
          await ensureSilentAuth();
          const [roomsSnap, eqSnap] = await Promise.all([
            getDocs(query(collection(db, 'bookings'), where('date', '>=', windowStart))),
            getDocs(query(collection(db, 'equipment_bookings'), where('date', '>=', windowStart))),
          ]);
          if (!active) return;
          latestRooms = roomsSnap.docs
            .map((d) => normalizeRoomDoc(d.id, d.data()))
            .filter(isActiveBooking)
            .sort(sortByDateTime);
          latestEq = eqSnap.docs
            .map((d) => normalizeEquipmentDoc(d.id, d.data()))
            .filter(isActiveBooking)
            .sort(sortByDateTime);
          emitCombinedSnapshot(false);
        } catch (err) {
          callbacks.onError?.(err?.message || 'Refresh failed');
        }
      };

      return {
        refreshNow,
        getMode: () => currentMode,
        stop: () => {
          active = false;
          stopFirestoreListeners();
          if (fallbackCtrl) {
            fallbackCtrl.stop();
            fallbackCtrl = null;
          }
        },
      };
    };

    // Backward-compatible export alias
    export const startScheduleSync = startLiveDatabaseSync;
