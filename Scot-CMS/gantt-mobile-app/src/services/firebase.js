// src/services/firebase.js
// Direct Firebase Firestore client for real-time (<150ms) WebSocket streaming in the mobile app.
// Works seamlessly on iOS, Android, and Web with zero login UI and zero unnecessary Auth calls.

import { Platform } from 'react-native';
import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  memoryLocalCache,
} from 'firebase/firestore';

export const FIREBASE_CONFIG = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY || '',
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN || '',
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || '',
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID || '',
};

export const FIREBASE_PROJECT_ID = FIREBASE_CONFIG.projectId;

export const isFirebaseConfigured = Boolean(
  FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.projectId && FIREBASE_CONFIG.appId
);

let app = null;
let db = null;

if (isFirebaseConfigured) {
  const alreadyInit = getApps().length > 0;
  app = alreadyInit ? getApp() : initializeApp(FIREBASE_CONFIG);

  if (alreadyInit) {
    db = getFirestore(app);
  } else {
    try {
      db = initializeFirestore(app, {
        experimentalAutoDetectLongPolling: true,
        localCache:
          Platform.OS === 'web'
            ? persistentLocalCache({ tabManager: persistentMultipleTabManager() })
            : memoryLocalCache(),
      });
    } catch {
      db = getFirestore(app);
    }
  }
}

// No-op kept for API compatibility (rules allow scoped mobile access without anonymous sign-up)
export const ensureSilentAuth = () => Promise.resolve(null);

export { app, db };
