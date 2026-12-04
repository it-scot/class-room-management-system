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

// Shared in-memory cache + listener bus so Admin edits sync immediately across all screens
// even when client-side Firestore rules block direct onSnapshot reads (via backend API fallback).
const _roomFacilityDocs = new Map();
const _roomFacilityListeners = new Set();
let _hasLoadedRoomFacilities = false;

const getMergedFromCache = () =>
  mergeRoomFacilities(Array.from(_roomFacilityDocs.values()));

const emitRoomFacilities = () => {
  const merged = getMergedFromCache();
  _roomFacilityListeners.forEach((cb) => {
    try {
      cb(merged);
    } catch {
      // ignore individual subscriber errors
    }
  });
  return merged;
};

export const getCachedRoomFacilities = () => getMergedFromCache();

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

export const fetchRoomFacilitiesFromApi = async () => {
  if (typeof fetch !== 'function') return null;
  const res = await fetch('/api/room-facilities', {
    method: 'GET',
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok || !Array.isArray(data.docs)) {
    throw new Error(data.error || `Failed to load room facilities (${res.status})`);
  }
  _roomFacilityDocs.clear();
  data.docs.forEach((d) => {
    if (d && d.id) _roomFacilityDocs.set(d.id, d);
  });
  _hasLoadedRoomFacilities = true;
  return emitRoomFacilities();
};

export const subscribeToRoomFacilities = (callback, onError) => {
  _roomFacilityListeners.add(callback);
  if (_hasLoadedRoomFacilities) {
    callback(getMergedFromCache());
  }

  const handleFallbackFetch = (err) => {
    console.warn('[subscribeToRoomFacilities] Direct Firestore read unavailable, loading via backend API:', err?.message || err);
    fetchRoomFacilitiesFromApi()
      .then((merged) => {
        if (!merged) callback(getMergedFromCache());
      })
      .catch(() => {
        callback(getMergedFromCache());
        if (onError) onError(err);
      });
  };

  let unsubFirestore = () => {};
  try {
    unsubFirestore = onSnapshot(
      collection(db, ROOM_FACILITIES_COL),
      (snap) => {
        _roomFacilityDocs.clear();
        snap.docs.forEach((d) => {
          _roomFacilityDocs.set(d.id, { id: d.id, ...d.data() });
        });
        _hasLoadedRoomFacilities = true;
        emitRoomFacilities();
      },
      handleFallbackFetch
    );
  } catch (err) {
    handleFallbackFetch(err);
  }

  return () => {
    _roomFacilityListeners.delete(callback);
    try {
      unsubFirestore();
    } catch {
      // ignore cleanup errors
    }
  };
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
    _roomFacilityDocs.set(id, { ...payload, updatedAt: new Date().toISOString() });
    _hasLoadedRoomFacilities = true;
    emitRoomFacilities();
    return payload;
  } catch (fsErr) {
    console.warn('[saveRoomFacilityConfig] Direct Firestore write failed, trying backend API:', fsErr?.message || fsErr);
    const data = await postRoomFacilityApi('/api/room-facilities/save', {
      building,
      room,
      config: { ...payload, updatedAt: undefined },
      adminEmail,
    });
    const saved = data.roomConfig || { ...payload, updatedAt: new Date().toISOString() };
    _roomFacilityDocs.set(id, saved);
    _hasLoadedRoomFacilities = true;
    emitRoomFacilities();
    return saved;
  }
};

/**
 * Reset a room's equipment tags & capacity back to built-in defaults (Admin only).
 */
export const resetRoomFacilityConfig = async (building, room, adminEmail = 'admin@scot.lk') => {
  const id = buildRoomFacilityId(building, room);
  try {
    await deleteDoc(doc(db, ROOM_FACILITIES_COL, id));
    _roomFacilityDocs.delete(id);
    _hasLoadedRoomFacilities = true;
    emitRoomFacilities();
  } catch (fsErr) {
    console.warn('[resetRoomFacilityConfig] Direct Firestore delete failed, trying backend API:', fsErr?.message || fsErr);
    await postRoomFacilityApi('/api/room-facilities/reset', {
      building,
      room,
      adminEmail,
    });
    _roomFacilityDocs.delete(id);
    _hasLoadedRoomFacilities = true;
    emitRoomFacilities();
  }
};
