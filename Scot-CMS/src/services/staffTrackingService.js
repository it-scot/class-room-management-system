// src/services/staffTrackingService.js
// Real-time Firestore subscriptions for Admin Panel supporting-staff monitoring:
// tracks who marked each room/equipment booking as Read, Opened & Ready (Key Handed Over),
// Issued, and any automated Overdue SLA Warnings sent to management.

import { collection, onSnapshot } from 'firebase/firestore';
import { db } from './firebase';

const toIsoIfTimestamp = (val) => {
  if (!val) return null;
  if (typeof val === 'string') return val;
  if (typeof val?.toDate === 'function') return val.toDate().toISOString();
  if (typeof val?.seconds === 'number') return new Date(val.seconds * 1000).toISOString();
  return val;
};

/**
 * Subscribe in real time to supporting staff acknowledgements (`staff_acknowledgements`).
 * Uses `includeMetadataChanges: true` so live server updates immediately supersede local cache.
 */
export const subscribeToStaffAcknowledgements = (callback, onError) => {
  return onSnapshot(
    collection(db, 'staff_acknowledgements'),
    { includeMetadataChanges: true },
    (snap) => {
      const list = snap.docs.map((d) => {
        const data = d.data() || {};
        return {
          id: d.id,
          ...data,
          acknowledgedAt: toIsoIfTimestamp(data.acknowledgedAt),
        };
      });
      callback(list);
    },
    (err) => {
      console.warn('[subscribeToStaffAcknowledgements]', err?.message || err);
      callback([]);
      if (onError) onError(err);
    }
  );
};

/**
 * Subscribe in real time to live classroom readiness (`room_readiness`).
 */
export const subscribeToRoomReadiness = (callback, onError) => {
  return onSnapshot(
    collection(db, 'room_readiness'),
    { includeMetadataChanges: true },
    (snap) => {
      const map = {};
      snap.docs.forEach((d) => {
        const data = d.data() || {};
        map[data.bookingId || d.id] = {
          ...data,
          updatedAt: toIsoIfTimestamp(data.updatedAt),
        };
      });
      callback(map);
    },
    (err) => {
      console.warn('[subscribeToRoomReadiness]', err?.message || err);
      callback({});
      if (onError) onError(err);
    }
  );
};

/**
 * Subscribe in real time to backend-logged overdue SLA warnings (`overdue_warnings`).
 * Keyed by `${bookingType}_${bookingId}` as well as the raw document ID.
 */
export const subscribeToOverdueWarnings = (callback, onError) => {
  return onSnapshot(
    collection(db, 'overdue_warnings'),
    { includeMetadataChanges: true },
    (snap) => {
      const map = {};
      snap.docs.forEach((d) => {
        const data = d.data() || {};
        const normalized = {
          ...data,
          warnedAt: toIsoIfTimestamp(data.warnedAt),
        };
        map[d.id] = normalized;
        if (data.bookingId) {
          const typeKey = `${data.bookingType || 'room'}_${data.bookingId}`;
          map[typeKey] = normalized;
        }
      });
      callback(map);
    },
    (err) => {
      console.warn('[subscribeToOverdueWarnings]', err?.message || err);
      callback({});
      if (onError) onError(err);
    }
  );
};
