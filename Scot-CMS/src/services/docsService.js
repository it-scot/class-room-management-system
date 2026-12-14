// src/services/docsService.js
// Live load, save & reset for the SCOT FMS interactive HTML documentation (/doc & /doc/edit).
// Uses backend Admin SDK endpoints (/api/docs, /api/docs/save, /api/docs/reset) with direct Firestore fallback.

import { doc, getDoc, setDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db } from './firebase';

const SITE_DOCS_COL = 'site_docs';
const USER_MANUAL_ID = 'user_manual';

let _cachedDoc = null;
const _listeners = new Set();

const notifyListeners = (docObj) => {
  _cachedDoc = docObj;
  _listeners.forEach((cb) => {
    try {
      cb(docObj);
    } catch {
      // ignore subscriber errors
    }
  });
};

export const subscribeToDocUpdates = (cb) => {
  _listeners.add(cb);
  if (_cachedDoc) cb(_cachedDoc);
  return () => _listeners.delete(cb);
};

/**
 * Fetch the live published documentation HTML (returns null if using built-in default).
 */
export const fetchLiveDocumentation = async () => {
  // 1. Primary: backend Admin SDK endpoint (always works regardless of client Firestore rules)
  if (typeof fetch === 'function') {
    try {
      const res = await fetch('/api/docs', { method: 'GET', cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        const result = data.customized && data.doc ? data.doc : null;
        notifyListeners(result);
        return result;
      }
    } catch (apiErr) {
      console.warn('[fetchLiveDocumentation] API read fallback to Firestore:', apiErr?.message || apiErr);
    }
  }

  // 2. Fallback: direct Firestore read
  try {
    const snap = await getDoc(doc(db, SITE_DOCS_COL, USER_MANUAL_ID));
    if (snap.exists()) {
      const data = snap.data() || {};
      if (!data.reset && data.html) {
        const result = { id: USER_MANUAL_ID, ...data };
        notifyListeners(result);
        return result;
      }
    }
  } catch (fsErr) {
    console.warn('[fetchLiveDocumentation] Firestore read skipped:', fsErr?.message || fsErr);
  }

  notifyListeners(null);
  return null;
};

/**
 * Save customized HTML documentation (Admin only).
 */
export const saveLiveDocumentation = async ({ title, html, adminEmail = 'admin@scot.lk' }) => {
  const token = await auth?.currentUser?.getIdToken?.().catch(() => null);

  if (typeof fetch === 'function') {
    const res = await fetch('/api/docs/save', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ title, html, adminEmail }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok && data.doc) {
      notifyListeners(data.doc);
      return data.doc;
    }
    // If backend explicitly rejected (403/400), surface error directly
    if (res.status === 403 || res.status === 400) {
      throw new Error(data.error || `Failed to save documentation (${res.status})`);
    }
  }

  // Fallback direct Firestore write
  const payload = {
    id: USER_MANUAL_ID,
    title: String(title || 'SCOT Facility Management System — User Guide').trim(),
    html: String(html || '').trim(),
    reset: false,
    updatedBy: String(adminEmail || 'admin@scot.lk').trim().toLowerCase(),
    updatedAt: new Date().toISOString(),
  };
  await setDoc(
    doc(db, SITE_DOCS_COL, USER_MANUAL_ID),
    { ...payload, serverUpdatedAt: serverTimestamp() },
    { merge: true }
  );
  notifyListeners(payload);
  return payload;
};

/**
 * Reset customized documentation back to the built-in default manual (Admin only).
 */
export const resetLiveDocumentation = async (adminEmail = 'admin@scot.lk') => {
  const token = await auth?.currentUser?.getIdToken?.().catch(() => null);

  if (typeof fetch === 'function') {
    const res = await fetch('/api/docs/reset', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ adminEmail }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) {
      notifyListeners(null);
      return true;
    }
    if (res.status === 403) {
      throw new Error(data.error || 'Unauthorized to reset documentation.');
    }
  }

  await deleteDoc(doc(db, SITE_DOCS_COL, USER_MANUAL_ID));
  notifyListeners(null);
  return true;
};
