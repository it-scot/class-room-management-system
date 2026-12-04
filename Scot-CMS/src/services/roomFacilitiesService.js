// src/services/roomFacilitiesService.js
// Real-time Firestore CRUD for admin-managed classroom equipment tags & capacity specs.
// Falls back to server-side Admin SDK endpoints if direct Firestore rules haven't been deployed yet.

import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  serverTimestamp,
  onSnapshot,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import { BUILDINGS, ROOM_DETAILS, getRoomDetails } from '../utils/constants';

const ROOM_FACILITIES_COL = 'room_facilities';

export const buildRoomFacilityId = (building, room) => {
  const bSlug = String(building || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const rSlug = String(room || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${bSlug}__${rSlug}`;
};

export const normalizeCustomTags = (tags) => {
  const list = Array.isArray(tags)
    ? tags
    : typeof tags === 'string'
      ? tags.split(',')
      : [];
  const seen = new Set();
  const out = [];
  list.forEach((t) => {
    const clean = String(t || '').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  });
  return out;
};

/**
 * Merge built-in default ROOM_DETAILS with live Firestore overrides.
 * Returns a nested map: { [buildingName]: { [roomName]: { ...details, customTags, isCustomized } } }
 */
export const mergeRoomFacilities = (firestoreDocs = []) => {
  const docById = new Map();
  const docByPair = new Map();

  firestoreDocs.forEach((d) => {
    if (!d) return;
    if (d.id) docById.set(d.id, d);
    if (d.building && d.room) {
      docByPair.set(`${d.building}::${d.room}`, d);
    }
  });

  const merged = {};
  Object.entries(BUILDINGS).forEach(([buildingName, rooms]) => {
    merged[buildingName] = {};
    rooms.forEach((roomName) => {
      const base = ROOM_DETAILS[buildingName]?.[roomName] || getRoomDetails(buildingName, roomName);
      const id = buildRoomFacilityId(buildingName, roomName);
      const ov = docByPair.get(`${buildingName}::${roomName}`) || docById.get(id);

      if (ov && !ov.reset) {
        const hasMonitor = typeof ov.hasMonitor === 'boolean' ? ov.hasMonitor : Boolean(ov.monitor);
        const hasProjector = typeof ov.hasProjector === 'boolean' ? ov.hasProjector : Boolean(ov.projector);
        const expandable = typeof ov.expandable === 'boolean' ? ov.expandable : Boolean(base.expandable);
        const baseCap = Math.max(1, Number(ov.capacity ?? base.capacity ?? 1));
        const maxCap = Math.max(baseCap, Number(ov.maxCapacity ?? base.maxCapacity ?? baseCap));

        merged[buildingName][roomName] = {
          ...base,
          monitor: hasMonitor ? (String(ov.monitor || '').trim() || base.monitor || 'Monitor with HDMI') : null,
          hasMonitor,
          projector: hasProjector ? (String(ov.projector || '').trim() || base.projector || 'Projector') : null,
          hasProjector,
          chromecast: typeof ov.chromecast === 'boolean' ? ov.chromecast : Boolean(base.chromecast),
          powerExtension: typeof ov.powerExtension === 'boolean' ? ov.powerExtension : Boolean(base.powerExtension),
          capacity: expandable ? baseCap : maxCap,
          maxCapacity: maxCap,
          expandable,
          customTags: normalizeCustomTags(ov.customTags),
          isCustomized: true,
          updatedBy: ov.updatedBy || '',
        };
      } else {
        merged[buildingName][roomName] = {
          ...base,
          customTags: normalizeCustomTags(base.customTags),
          isCustomized: false,
        };
      }
    });
  });

  return merged;
};

export const getLiveRoomDetails = (facilitiesMap, building, room) => {
  if (!room) return null;
  if (facilitiesMap && building && facilitiesMap[building]?.[room]) {
    return facilitiesMap[building][room];
  }
  if (facilitiesMap) {
    const normB = (building || '').replace(/ \(.+\)/, '').trim().toLowerCase();
    for (const [bKey, roomsMap] of Object.entries(facilitiesMap)) {
      if (!normB || bKey.toLowerCase().startsWith(normB)) {
        if (roomsMap?.[room]) return roomsMap[room];
      }
    }
  }
  return { ...getRoomDetails(building, room), customTags: [] };
};

export const subscribeToRoomFacilities = (callback, onError) => {
  try {
    return onSnapshot(
      collection(db, ROOM_FACILITIES_COL),
      (snap) => {
        const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        callback(mergeRoomFacilities(docs));
      },
      (err) => {
        console.warn('[subscribeToRoomFacilities] Falling back to defaults:', err?.message || err);
        callback(mergeRoomFacilities([]));
        if (onError) onError(err);
      }
    );
  } catch (err) {
    console.warn('[subscribeToRoomFacilities] Init fallback to defaults:', err?.message || err);
    callback(mergeRoomFacilities([]));
    if (onError) onError(err);
    return () => {};
  }
};

const postRoomFacilityApi = async (endpoint, body) => {
  const token = await auth?.currentUser?.getIdToken?.().catch(() => null);
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    throw new Error(data.error || `Server responded ${res.status}`);
  }
  return data;
};

/**
 * Create or update a room's equipment tags & capacity config (Admin only).
 */
export const saveRoomFacilityConfig = async (
  building,
  room,
  config = {},
  adminEmail = 'admin@scot.lk'
) => {
  const id = buildRoomFacilityId(building, room);
  const hasMonitor = Boolean(config.hasMonitor);
  const hasProjector = Boolean(config.hasProjector);
  const expandable = Boolean(config.expandable);
  const baseCap = Math.max(1, Number(config.capacity || 1));
  const maxCap = expandable ? Math.max(baseCap, Number(config.maxCapacity || baseCap)) : baseCap;

  const payload = {
    id,
    building,
    room,
    hasMonitor,
    monitor: hasMonitor ? (String(config.monitor || '').trim() || 'Monitor 1 with HDMI') : null,
    hasProjector,
    projector: hasProjector ? (String(config.projector || '').trim() || 'Projector 1') : null,
    chromecast: Boolean(config.chromecast),
    powerExtension: Boolean(config.powerExtension),
    expandable,
    capacity: baseCap,
    maxCapacity: maxCap,
    customTags: normalizeCustomTags(config.customTags),
    reset: false,
    updatedBy: adminEmail,
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, ROOM_FACILITIES_COL, id), payload, { merge: true });
    return payload;
  } catch (fsErr) {
    console.warn('[saveRoomFacilityConfig] Direct Firestore write failed, trying backend API:', fsErr?.message || fsErr);
    const data = await postRoomFacilityApi('/api/room-facilities/save', {
      building,
      room,
      config: { ...payload, updatedAt: undefined },
      adminEmail,
    });
    return data.roomConfig || payload;
  }
};

/**
 * Reset a room's equipment tags & capacity back to built-in defaults (Admin only).
 */
export const resetRoomFacilityConfig = async (building, room, adminEmail = 'admin@scot.lk') => {
  const id = buildRoomFacilityId(building, room);
  try {
    await deleteDoc(doc(db, ROOM_FACILITIES_COL, id));
  } catch (fsErr) {
    console.warn('[resetRoomFacilityConfig] Direct Firestore delete failed, trying backend API:', fsErr?.message || fsErr);
    await postRoomFacilityApi('/api/room-facilities/reset', {
      building,
      room,
      adminEmail,
    });
  }
};
