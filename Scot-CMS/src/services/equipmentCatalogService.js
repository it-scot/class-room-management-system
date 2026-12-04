// src/services/equipmentCatalogService.js
// Firestore CRUD operations for admin-managed equipment catalog & stock quantities.

import {
  collection,
  doc,
  setDoc,
  serverTimestamp,
  onSnapshot,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import { EQUIPMENT_ITEMS } from '../utils/constants';

const CATALOG_COL = 'equipment_catalog';

// Shared in-memory cache + listener bus so Admin catalog edits sync immediately across all screens
// even if direct Firestore client reads fall back to the backend API.
const _catalogDocs = new Map();
const _catalogListeners = new Set();
let _hasLoadedCatalog = false;

const getMergedCatalogFromCache = () =>
  mergeEquipmentCatalog(Array.from(_catalogDocs.values()));

const emitEquipmentCatalog = () => {
  const merged = getMergedCatalogFromCache();
  _catalogListeners.forEach((cb) => {
    try {
      cb(merged);
    } catch {
      // ignore individual subscriber errors
    }
  });
  return merged;
};

export const getCachedEquipmentCatalog = () => getMergedCatalogFromCache();

const postCatalogApi = async (endpoint, body) => {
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

export const slugifyEquipmentId = (name) =>
  String(name || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || `item-${Date.now()}`;

/**
 * Merge built-in default EQUIPMENT_ITEMS with Firestore overrides & newly added items.
 * Items marked `deleted: true` in Firestore are hidden from the active catalog.
 */
export const mergeEquipmentCatalog = (firestoreDocs = []) => {
  const overrideMap = new Map(firestoreDocs.map((d) => [d.id, d]));
  const merged = [];

  for (const base of EQUIPMENT_ITEMS) {
    const ov = overrideMap.get(base.id);
    if (ov) {
      if (!ov.deleted) {
        merged.push({
          ...base,
          ...ov,
          maxQuantity: Math.max(1, Number(ov.maxQuantity || base.maxQuantity || 1)),
          tags: Array.isArray(ov.tags) && ov.tags.length > 0 ? ov.tags : base.tags,
        });
      }
      overrideMap.delete(base.id);
    } else {
      merged.push(base);
    }
  }

  // Append custom equipment added by admins
  for (const custom of overrideMap.values()) {
    if (!custom.deleted && custom.name) {
      merged.push({
        id: custom.id,
        name: custom.name,
        category: custom.category || 'General',
        description: custom.description || 'Campus facility equipment',
        maxQuantity: Math.max(1, Number(custom.maxQuantity || 1)),
        tags: Array.isArray(custom.tags) && custom.tags.length > 0 ? custom.tags : [custom.category || 'Equipment'],
        isCustom: true,
      });
    }
  }

  return merged;
};

export const fetchEquipmentCatalogFromApi = async () => {
  if (typeof fetch !== 'function') return null;
  const res = await fetch('/api/equipment-catalog', {
    method: 'GET',
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok || !Array.isArray(data.docs)) {
    throw new Error(data.error || `Failed to load equipment catalog (${res.status})`);
  }
  _catalogDocs.clear();
  data.docs.forEach((d) => {
    if (d && d.id) _catalogDocs.set(d.id, d);
  });
  _hasLoadedCatalog = true;
  return emitEquipmentCatalog();
};

/**
 * Subscribe in real time to the merged equipment catalog (with automatic backend API fallback).
 */
export const subscribeToEquipmentCatalog = (callback, onError) => {
  _catalogListeners.add(callback);
  if (_hasLoadedCatalog) {
    callback(getMergedCatalogFromCache());
  }

  const handleFallbackFetch = (err) => {
    console.warn('[subscribeToEquipmentCatalog] Direct Firestore read unavailable, loading via backend API:', err?.message || err);
    fetchEquipmentCatalogFromApi()
      .then((merged) => {
        if (!merged) callback(getMergedCatalogFromCache());
      })
      .catch(() => {
        callback(getMergedCatalogFromCache());
        if (onError) onError(err);
      });
  };

  let unsubFirestore = () => {};
  try {
    unsubFirestore = onSnapshot(
      collection(db, CATALOG_COL),
      (snap) => {
        _catalogDocs.clear();
        snap.docs.forEach((d) => {
          _catalogDocs.set(d.id, { id: d.id, ...d.data() });
        });
        _hasLoadedCatalog = true;
        emitEquipmentCatalog();
      },
      handleFallbackFetch
    );
  } catch (err) {
    handleFallbackFetch(err);
  }

  return () => {
    _catalogListeners.delete(callback);
    try {
      unsubFirestore();
    } catch {
      // ignore cleanup errors
    }
  };
};

/**
 * Create or update an equipment item in Firestore (Admin only).
 */
export const saveEquipmentCatalogItem = async (item, adminEmail = 'admin@scot.lk') => {
  const id = item.id || slugifyEquipmentId(item.name);
  const cleanTags = Array.isArray(item.tags)
    ? item.tags.map((t) => String(t).trim()).filter(Boolean)
    : String(item.tags || '')
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

  const payload = {
    id,
    name: String(item.name || '').trim(),
    category: String(item.category || 'General').trim(),
    description: String(item.description || '').trim() || 'Campus facility equipment',
    maxQuantity: Math.max(1, Number(item.maxQuantity || 1)),
    tags: cleanTags.length > 0 ? cleanTags : [String(item.category || 'Equipment').trim()],
    deleted: false,
    updatedBy: adminEmail,
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, CATALOG_COL, id), payload, { merge: true });
    _catalogDocs.set(id, { ...payload, updatedAt: new Date().toISOString() });
    _hasLoadedCatalog = true;
    emitEquipmentCatalog();
    return payload;
  } catch (fsErr) {
    console.warn('[saveEquipmentCatalogItem] Direct Firestore write failed, trying backend API:', fsErr?.message || fsErr);
    const data = await postCatalogApi('/api/equipment-catalog/save', {
      item: { ...item, id, tags: payload.tags, maxQuantity: payload.maxQuantity },
      adminEmail,
    });
    const saved = data.item || { ...payload, updatedAt: new Date().toISOString() };
    _catalogDocs.set(saved.id || id, saved);
    _hasLoadedCatalog = true;
    emitEquipmentCatalog();
    return saved;
  }
};

/**
 * Soft-delete an equipment item (works cleanly for both built-in defaults and custom items).
 */
export const removeEquipmentCatalogItem = async (itemId, adminEmail = 'admin@scot.lk') => {
  try {
    await setDoc(
      doc(db, CATALOG_COL, itemId),
      {
        id: itemId,
        deleted: true,
        updatedBy: adminEmail,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    _catalogDocs.set(itemId, { ...(_catalogDocs.get(itemId) || {}), id: itemId, deleted: true });
    _hasLoadedCatalog = true;
    emitEquipmentCatalog();
  } catch (fsErr) {
    console.warn('[removeEquipmentCatalogItem] Direct Firestore delete failed, trying backend API:', fsErr?.message || fsErr);
    await postCatalogApi('/api/equipment-catalog/delete', {
      itemId,
      adminEmail,
    });
    _catalogDocs.set(itemId, { ...(_catalogDocs.get(itemId) || {}), id: itemId, deleted: true });
    _hasLoadedCatalog = true;
    emitEquipmentCatalog();
  }
};
