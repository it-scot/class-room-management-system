// src/services/staffTrackingService.js
// Real-time Firestore subscriptions for Admin Panel supporting-staff monitoring:
// tracks who marked each room/equipment booking as Read, Opened & Ready, or Issued.

import { collection, onSnapshot } from 'firebase/firestore';
import { db } from './firebase';

/**
 * Subscribe in real time to supporting staff acknowledgements (`staff_acknowledgements`).
 */
export const subscribeToStaffAcknowledgements = (callback, onError) => {
  return onSnapshot(
    collection(db, 'staff_acknowledgements'),
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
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
    (snap) => {
      const map = {};
      snap.docs.forEach((d) => {
        const data = d.data();
        map[data.bookingId || d.id] = data;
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
