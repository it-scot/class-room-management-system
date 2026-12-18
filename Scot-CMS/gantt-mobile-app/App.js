// App.js
// SCOT Live Schedule — Simple, Ultra-Friendly Mobile Operations App for Supporting Staff
// Features:
//  - Zero login/signup screens; direct real-time Firebase Firestore sync (<150ms)
//  - Automatic 30-minute advance reminders for EVERY room booking
//  - Automatic 3-hour prep + 30-minute urgent handover reminders for EVERY equipment booking
//  - Live "Mark as Read" & "Room Ready" / "Mark Issued" accountability synced to Firestore for Admin monitoring
//  - Daily Shift Readiness progress bar + interactive Unread/All Alerts & Read Tracker

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  SafeAreaView,
  View,
  Text,
  Image,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Platform,
  ActivityIndicator,
  RefreshControl,
  AppState,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as Updates from 'expo-updates';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { format, addDays, subDays, parseISO } from 'date-fns';

import { COLORS, formatTimeRange12h, shortenBuilding } from './src/theme/colors';
import {
  DEFAULT_PORTAL_URL,
  DEFAULT_GANTT_API_KEY,
  DEFAULT_BUILDINGS,
  buildPreviewData,
} from './src/config/apiConfig';
import {
  startLiveDatabaseSync,
  markEquipmentAsIssued,
  markRoomReadyAndNotify,
  recordStaffAcknowledgement,
  triggerOverdueWarning,
  fetchDateArchiveFromFirestore,
  fetchAllGeneratorBookingsFromFirestore,
  getLiveWindowStartDate,
} from './src/services/scheduleService';
import { isFirebaseConfigured } from './src/services/firebase';
import {
  initNotificationChannels,
  getNotificationPermission,
  requestAlertPermission,
  sendLocalNotification,
  syncNativeBackgroundReminders,
  registerForBackgroundPushAsync,
  subscribeNotificationTap,
  scheduleLockScreenTestAlert,
} from './src/services/notificationService';

import GanttScreen from './src/screens/GanttScreen';
import TableScreen from './src/screens/TableScreen';
import EquipmentScreen from './src/screens/EquipmentScreen';
import GeneratorScreen, { isGeneratorBookingItem } from './src/screens/GeneratorScreen';
import HandoverKeyTag from './src/components/HandoverKeyTag';
import AutoReadTracker from './src/components/AutoReadTracker';
import {
  BookingDetailModal,
  DownloadsModal,
  NotificationsModal,
  LiveDatabaseModal,
} from './src/components/BottomSheets';

const STORAGE_API_KEY = 'scot_rn_api_config';
const STORAGE_READY_ROOMS = 'scot_rn_ready_rooms';
const STORAGE_READY_EQ = 'scot_rn_ready_eq';
const STORAGE_ACK_MAP = 'scot_rn_ack_map';
const STORAGE_ALERT_FEED = 'scot_rn_alert_feed';
const STORAGE_STAFF_NAME = 'scot_rn_staff_name';
const STORAGE_NOTIFIED_REMINDERS = 'scot_rn_notified_reminders_v2';

const ROOM_REMINDER_WINDOW_MS = 30 * 60 * 1000;      // 30 minutes before every classroom booking
const EQ_PREP_WINDOW_MS = 3 * 60 * 60 * 1000;        // 3 hours before every equipment booking
const EQ_URGENT_WINDOW_MS = 30 * 60 * 1000;          // 30 minutes urgent equipment handover alert

const getTodayStr = () => format(new Date(), 'yyyy-MM-dd');

const parseBookingDateTime = (dateStr, timeStr) => {
  if (typeof dateStr !== 'string' || typeof timeStr !== 'string') return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  if (!y || !m || !d || isNaN(hh) || isNaN(mm)) return null;
  return new Date(y, m - 1, d, hh, mm, 0, 0);
};

const formatCountdown = (mins) => {
  if (mins <= 0) return 'Starting now';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `In ${m} min`;
  if (m === 0) return `In ${h} hr`;
  return `In ${h}h ${m}m`;
};

const toMinutes = (t) => {
  if (!t || typeof t !== 'string') return 0;
  const [h, m] = t.split(':').map(Number);
  return (isNaN(h) ? 0 : h) * 60 + (isNaN(m) ? 0 : m);
};

class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, message: error?.message || 'Unexpected display error' };
  }

  componentDidCatch(error) {
    console.error('[SCOT Mobile App ErrorBoundary]', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <SafeAreaView
          style={{
            flex: 1,
            backgroundColor: COLORS.bg,
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
          }}
        >
          <View
            style={{
              backgroundColor: COLORS.surface,
              borderRadius: 22,
              borderWidth: 1,
              borderColor: COLORS.border,
              padding: 24,
              maxWidth: 360,
              width: '100%',
              gap: 12,
              alignItems: 'center',
            }}
          >
            <Ionicons name="warning-outline" size={36} color={COLORS.amber} />
            <Text style={{ color: '#fff', fontSize: 18, fontWeight: '800', textAlign: 'center' }}>
              Something went wrong
            </Text>
            <Text style={{ color: COLORS.textSecondary, fontSize: 13.5, textAlign: 'center' }}>
              {this.state.message}
            </Text>
            <TouchableOpacity
              onPress={() => this.setState({ hasError: false, message: '' })}
              style={{
                backgroundColor: COLORS.primaryDark,
                paddingHorizontal: 22,
                paddingVertical: 12,
                borderRadius: 14,
                marginTop: 4,
              }}
            >
              <Text style={{ color: '#fff', fontSize: 14, fontWeight: '800' }}>Reload App</Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      );
    }
    return this.props.children;
  }
}

function ScotMobileApp() {
  const [portalUrl, setPortalUrl] = useState(DEFAULT_PORTAL_URL);
  const [apiKey, setApiKey] = useState(DEFAULT_GANTT_API_KEY);
  const [configLoaded, setConfigLoaded] = useState(false);

  const hasLiveSource = isFirebaseConfigured || Boolean(DEFAULT_GANTT_API_KEY);
  const [buildings, setBuildings] = useState(DEFAULT_BUILDINGS);
  const [bookings, setBookings] = useState(() =>
    hasLiveSource ? [] : buildPreviewData(getTodayStr()).bookings
  );
  const [equipmentBookings, setEquipmentBookings] = useState(() =>
    hasLiveSource ? [] : buildPreviewData(getTodayStr()).equipmentBookings
  );
  const [syncStatus, setSyncStatus] = useState(hasLiveSource ? 'connecting' : 'preview');
  const [connectionMode, setConnectionMode] = useState(
    isFirebaseConfigured ? 'firestore' : 'api-fallback'
  );
  const [reconnectSeq, setReconnectSeq] = useState(0);

  const [activeTab, setActiveTab] = useState('rooms'); // 'rooms' | 'timeline' | 'equipment' | 'generator'
  const [recentLiveGenIds, setRecentLiveGenIds] = useState([]);
  const [loadingGenHistory, setLoadingGenHistory] = useState(false);
  const loadedGenHistoryRef = useRef(false);
  const [selectedDate, setSelectedDate] = useState(getTodayStr);
  const [now, setNow] = useState(() => new Date());

  const [selectedBooking, setSelectedBooking] = useState(null);
  const [downloadsOpen, setDownloadsOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);

  const [staffName, setStaffName] = useState('Campus Staff');
  const [alertsEnabled, setAlertsEnabled] = useState(true);
  const [notifPerm, setNotifPerm] = useState(() => getNotificationPermission());
  const [alertFeed, setAlertFeed] = useState([]);
  const [liveToast, setLiveToast] = useState(null);
  const [otaUpdateReady, setOtaUpdateReady] = useState(false);
  const [otaReloading, setOtaReloading] = useState(false);
  const lastOtaCheckRef = useRef(0);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [syncError, setSyncError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const [readyRoomsByDate, setReadyRoomsByDate] = useState({});
  const [readyEqIds, setReadyEqIds] = useState([]);
  const [acknowledgedMap, setAcknowledgedMap] = useState({});
  const [issuingIds, setIssuingIds] = useState({});
  const [readyingIds, setReadyingIds] = useState({});

  const knownRoomsMapRef = useRef(null);
  const knownEqMapRef = useRef(null);
  const loadedArchiveDatesRef = useRef(new Set());
  const notifiedRemindersRef = useRef(new Set());
  const alertsEnabledRef = useRef(alertsEnabled);
  const staffNameRef = useRef(staffName);
  const readyRoomsRef = useRef(readyRoomsByDate);
  const acknowledgedMapRef = useRef(acknowledgedMap);
  const autoReadSentRef = useRef(new Set());
  const mainScrollRef = useRef(null);
  const lastScrollTickAtRef = useRef(0);
  const pendingReadyOpsRef = useRef(new Map()); // id -> { date, ready, ts }
  const syncControllerRef = useRef(null);
  const toastTimerRef = useRef(null);

  const [scrollTick, setScrollTick] = useState(0);
  const [scrollViewport, setScrollViewport] = useState(null);

  useEffect(() => {
    acknowledgedMapRef.current = acknowledgedMap;
  }, [acknowledgedMap]);

  const measureScrollViewport = () => {
    if (Platform.OS === 'web') return;
    const node = mainScrollRef.current;
    if (node && typeof node.measureInWindow === 'function') {
      node.measureInWindow((_x, y, _w, height) => {
        if (height > 0) {
          setScrollViewport({ top: y, bottom: y + height });
        }
      });
    }
  };

  const bumpScrollTick = (force = false) => {
    if (Platform.OS === 'web') return;
    const nowTs = Date.now();
    if (!force && nowTs - lastScrollTickAtRef.current < 180) return;
    lastScrollTickAtRef.current = nowTs;
    setScrollTick((t) => t + 1);
  };

  useEffect(() => {
    bumpScrollTick(true);
  }, [activeTab, selectedDate]);

  useEffect(() => {
    readyRoomsRef.current = readyRoomsByDate;
  }, [readyRoomsByDate]);

  useEffect(() => {
    alertsEnabledRef.current = alertsEnabled;
  }, [alertsEnabled]);

  useEffect(() => {
    staffNameRef.current = staffName;
  }, [staffName]);

  // Automatic Over-The-Air (EAS Update) check on launch & foreground resume (native production APKs only)
  useEffect(() => {
    if (Platform.OS === 'web' || __DEV__ || !Updates.isEnabled) return undefined;

    let cancelled = false;
    const checkOtaUpdate = async (force = false) => {
      const nowTs = Date.now();
      if (!force && nowTs - lastOtaCheckRef.current < 5 * 60 * 1000) return;
      lastOtaCheckRef.current = nowTs;
      try {
        const res = await Updates.checkForUpdateAsync();
        if (res.isAvailable && !cancelled) {
          await Updates.fetchUpdateAsync();
          if (!cancelled) {
            setOtaUpdateReady(true);
          }
        }
      } catch {
        // Silently ignore offline / transient OTA check failures
      }
    };

    checkOtaUpdate(true);
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        checkOtaUpdate(false);
      }
    });
    return () => {
      cancelled = true;
      sub?.remove?.();
    };
  }, []);

  const handleApplyOtaUpdate = async () => {
    if (otaReloading) return;
    setOtaReloading(true);
    try {
      await Updates.reloadAsync();
    } catch {
      setOtaReloading(false);
    }
  };

  // Load local caches on launch (zero login required)
  useEffect(() => {
    (async () => {
      try {
        const [
          savedApi,
          savedRooms,
          savedEq,
          savedAcks,
          savedFeed,
          savedName,
          savedNotified,
        ] = await Promise.all([
          AsyncStorage.getItem(STORAGE_API_KEY),
          AsyncStorage.getItem(STORAGE_READY_ROOMS),
          AsyncStorage.getItem(STORAGE_READY_EQ),
          AsyncStorage.getItem(STORAGE_ACK_MAP),
          AsyncStorage.getItem(STORAGE_ALERT_FEED),
          AsyncStorage.getItem(STORAGE_STAFF_NAME),
          AsyncStorage.getItem(STORAGE_NOTIFIED_REMINDERS),
        ]);
        if (savedApi) {
          const parsed = JSON.parse(savedApi);
          const isStaleLocalhost =
            parsed.portalUrl?.includes('localhost') && !DEFAULT_PORTAL_URL.includes('localhost');
          if (parsed.apiKey && parsed.portalUrl && !isStaleLocalhost) {
            setPortalUrl(parsed.portalUrl);
            setApiKey(parsed.apiKey);
          }
        }
        if (savedRooms) setReadyRoomsByDate(JSON.parse(savedRooms));
        if (savedEq) setReadyEqIds(JSON.parse(savedEq));
        if (savedAcks) setAcknowledgedMap(JSON.parse(savedAcks));
        if (savedFeed) {
          const parsedFeed = JSON.parse(savedFeed);
          if (Array.isArray(parsedFeed)) setAlertFeed(parsedFeed.slice(0, 40));
        }
        if (savedName) setStaffName(savedName);
        if (savedNotified) {
          const parsedN = JSON.parse(savedNotified);
          if (parsedN?.date === getTodayStr() && Array.isArray(parsedN.ids)) {
            notifiedRemindersRef.current = new Set(parsedN.ids);
          }
        }
      } catch {
        /* ignore */
      } finally {
        setConfigLoaded(true);
      }
    })();
  }, []);

  // Automatically initialize notification channels, request OS permission cleanly (no double-popup race!),
  // and listen for notification taps (including cold starts when app was closed).
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let mounted = true;
    (async () => {
      await initNotificationChannels();
      const st = await requestAlertPermission().catch(() => 'denied');
      if (mounted) setNotifPerm(st);
    })();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    return subscribeNotificationTap((data) => {
      if (data?.date && /^\d{4}-\d{2}-\d{2}$/.test(String(data.date))) {
        setSelectedDate(String(data.date));
      }
      if (
        data?.tab === 'rooms' ||
        data?.tab === 'equipment' ||
        data?.tab === 'timeline' ||
        data?.tab === 'generator'
      ) {
        setActiveTab(data.tab);
      }
    });
  }, []);

  // Register device FCM + Expo push token once permission is granted, and refresh on foreground resume
  useEffect(() => {
    if (Platform.OS === 'web' || !configLoaded || !alertsEnabled || !portalUrl) return;
    if (notifPerm !== 'granted' && notifPerm !== 'native') return;

    const doRegister = () => {
      registerForBackgroundPushAsync({ portalUrl, apiKey, staffName }).catch(() => {});
    };
    doRegister();

    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        doRegister();
      }
    });
    return () => sub?.remove?.();
  }, [configLoaded, alertsEnabled, notifPerm, portalUrl, apiKey, staffName]);

  const handleEnableBrowserAlerts = async () => {
    const perm = await requestAlertPermission();
    setNotifPerm(perm);
    setAlertsEnabled(true);
    if (perm === 'granted') {
      sendLocalNotification(
        'SCOT Live Alerts Active',
        'You will receive live sound & push notifications for all classroom and equipment bookings.'
      );
      showToast({
        id: `notif-on-${Date.now()}`,
        title: 'Live Notifications Enabled',
        body: 'Sound & push alerts are now active for new bookings.',
      });
    } else if (perm === 'denied') {
      showToast({
        id: `notif-denied-${Date.now()}`,
        title: 'Notifications Blocked by Browser',
        body: 'Please allow notifications in your browser site settings.',
      });
    }
  };

  // Clock refresh every 15s + cleanup toast timer on unmount
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 15000);
    return () => {
      clearInterval(id);
      clearTimeout(toastTimerRef.current);
    };
  }, []);

  const persistAlertFeed = (nextFeed) => {
    AsyncStorage.setItem(STORAGE_ALERT_FEED, JSON.stringify(nextFeed.slice(0, 40))).catch(() => {});
  };

  const showToast = (entry) => {
    setLiveToast(entry);
    clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setLiveToast(null), 8000);
  };

  const recordAlert = (
    title,
    body,
    {
      targetDate = null,
      targetTab = null,
      booking = null,
      bookingType = 'room',
      urgent = false,
      category = 'room',
    } = {}
  ) => {
    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title,
      body,
      targetDate,
      targetTab,
      bookingId: booking?.id || null,
      bookingType,
      bookingTitle:
        bookingType === 'equipment'
          ? booking?.itemsSummary || title
          : booking?.room
          ? `${booking.room} (${shortenBuilding(booking.building)})`
          : title,
      bookingDate: booking?.date || targetDate || '',
      startTime: booking?.startTime || '',
      endTime: booking?.endTime || '',
      urgent,
      category,
      read: false,
      readAt: null,
      readBy: null,
      time: format(new Date(), 'h:mm a'),
    };
    setAlertFeed((prev) => {
      const next = [entry, ...prev].slice(0, 40);
      persistAlertFeed(next);
      return next;
    });
    showToast(entry);

    if (alertsEnabledRef.current) {
      sendLocalNotification(title, body, { urgent });
    }
  };

  const handleUpdateStaffName = (name) => {
    const cleaned = String(name || '').trim() || 'Campus Staff';
    setStaffName(cleaned);
    AsyncStorage.setItem(STORAGE_STAFF_NAME, cleaned).catch(() => {});
  };

  // Mark any Room or Equipment booking as Read (strictly one-way: preserves original read timestamp for KPI turnaround accuracy!)
  // Supports either boolean `silent` (legacy: suppresses both toast & email, e.g. when completing Room Ready / Issued)
  // or an options object `{ silentToast, sendEmail, readSource }` (used by automatic scroll-to-read).
  const handleMarkBookingRead = async (booking, bookingType = 'room', optionsOrSilent = false) => {
    if (!booking?.id) return;
    if (acknowledgedMapRef.current[booking.id] || autoReadSentRef.current.has(booking.id)) return;

    const opts =
      typeof optionsOrSilent === 'object' && optionsOrSilent !== null
        ? optionsOrSilent
        : {
            silentToast: Boolean(optionsOrSilent),
            sendEmail: !optionsOrSilent,
            readSource: optionsOrSilent ? 'manual' : 'manual',
          };
    const silentToast = Boolean(opts.silentToast);
    const sendEmail = opts.sendEmail !== false;
    const readSource = opts.readSource === 'scroll' ? 'scroll' : 'manual';

    autoReadSentRef.current.add(booking.id);
    const nowIso = new Date().toISOString();
    const who = staffNameRef.current || 'Campus Staff';
    const title =
      bookingType === 'equipment'
        ? booking.itemsSummary || 'Equipment'
        : `${booking.room || 'Room'} (${shortenBuilding(booking.building)})`;

    setAcknowledgedMap((prev) => {
      if (prev[booking.id]) return prev;
      const next = {
        ...prev,
        [booking.id]: {
          acknowledgedAt: nowIso,
          staffName: who,
          readSource,
        },
      };
      acknowledgedMapRef.current = next;
      AsyncStorage.setItem(STORAGE_ACK_MAP, JSON.stringify(next)).catch(() => {});
      return next;
    });

    const readTimeStr = format(new Date(), 'h:mm a');
    setAlertFeed((prev) => {
      const next = prev.map((a) =>
        a.bookingId === booking.id && !a.read
          ? { ...a, read: true, readAt: readTimeStr, readBy: who }
          : a
      );
      persistAlertFeed(next);
      return next;
    });

    const isPreviewSample = String(booking.id).startsWith('prev-');
    recordStaffAcknowledgement({
      bookingId: booking.id,
      bookingType,
      ackType: 'read',
      readSource,
      title,
      date: booking.date || selectedDate,
      startTime: booking.startTime || '',
      endTime: booking.endTime || '',
      staffName: who,
      portalUrl: sendEmail && !isPreviewSample ? portalUrl : '',
      apiKey: sendEmail && !isPreviewSample ? apiKey : '',
    });

    if (!silentToast) {
      showToast({
        id: `ack-${booking.id}-${Date.now()}`,
        title: `Marked as Read: ${bookingType === 'equipment' ? 'Equipment' : booking.room}`,
        body: `Recorded live at ${readTimeStr}`,
      });
    }
  };

  // Automatic Mark-as-Read triggered when supporting staff scroll a booking into view:
  // Saves Read timestamp live to Firestore & emails manager (deduplicated once per booking) without toast spam,
  // while keeping "Mark Ready" / "Mark Issued" pending so management can distinguish Read vs Work Done!
  const handleAutoMarkBookingRead = (booking, bookingType = 'room') => {
    if (!configLoaded || syncStatus === 'preview') return;
    handleMarkBookingRead(booking, bookingType, {
      silentToast: true,
      sendEmail: true,
      readSource: 'scroll',
    });
  };

  // Batch Mark Multiple Bookings as Read in a single atomic state update (no race conditions!)
  const handleMarkMultipleBookingsRead = (bookingList = [], bookingType = 'room') => {
    const unreadItems = (bookingList || []).filter((b) => b?.id && !acknowledgedMap[b.id]);
    if (unreadItems.length === 0) return;

    const nowIso = new Date().toISOString();
    const readTimeStr = format(new Date(), 'h:mm a');
    const who = staffNameRef.current || 'Campus Staff';
    const idSet = new Set(unreadItems.map((b) => b.id));

    setAcknowledgedMap((prev) => {
      const next = { ...prev };
      unreadItems.forEach((b) => {
        next[b.id] = { acknowledgedAt: nowIso, staffName: who };
      });
      AsyncStorage.setItem(STORAGE_ACK_MAP, JSON.stringify(next)).catch(() => {});
      return next;
    });

    setAlertFeed((prev) => {
      const next = prev.map((a) =>
        a.bookingId && idSet.has(a.bookingId) && !a.read
          ? { ...a, read: true, readAt: readTimeStr, readBy: who }
          : a
      );
      persistAlertFeed(next);
      return next;
    });

    unreadItems.forEach((b) => {
      const title =
        bookingType === 'equipment'
          ? b.itemsSummary || 'Equipment'
          : `${b.room || 'Room'} (${shortenBuilding(b.building)})`;
      recordStaffAcknowledgement({
        bookingId: b.id,
        bookingType,
        ackType: 'read',
        title,
        date: b.date || selectedDate,
        startTime: b.startTime || '',
        endTime: b.endTime || '',
        staffName: who,
        portalUrl,
        apiKey,
      });
    });

    showToast({
      id: `ack-batch-${Date.now()}`,
      title: `Marked ${unreadItems.length} ${bookingType === 'equipment' ? 'equipment items' : 'rooms'} as Read`,
      body: `Recorded live at ${readTimeStr}`,
    });
  };

  const handleMarkAlertRead = (alert) => {
    if (!alert) return;
    const readTimeStr = format(new Date(), 'h:mm a');
    const who = staffNameRef.current || 'Campus Staff';

    setAlertFeed((prev) => {
      const next = prev.map((a) =>
        a.id === alert.id || (alert.bookingId && a.bookingId === alert.bookingId)
          ? { ...a, read: true, readAt: readTimeStr, readBy: who }
          : a
      );
      persistAlertFeed(next);
      return next;
    });

    if (alert.bookingId) {
      setAcknowledgedMap((prev) => {
        const next = {
          ...prev,
          [alert.bookingId]: { acknowledgedAt: new Date().toISOString(), staffName: who },
        };
        AsyncStorage.setItem(STORAGE_ACK_MAP, JSON.stringify(next)).catch(() => {});
        return next;
      });

      recordStaffAcknowledgement({
        bookingId: alert.bookingId,
        bookingType: alert.bookingType || 'room',
        ackType: 'read',
        title: alert.bookingTitle || alert.title,
        date: alert.bookingDate || selectedDate,
        startTime: alert.startTime || '',
        endTime: alert.endTime || '',
        staffName: who,
        portalUrl,
        apiKey,
      });
    }
  };

  const handleMarkAllAlertsRead = () => {
    const readTimeStr = format(new Date(), 'h:mm a');
    const who = staffNameRef.current || 'Campus Staff';
    const unreadWithBooking = alertFeed.filter((a) => !a.read && a.bookingId);

    setAlertFeed((prev) => {
      const next = prev.map((a) =>
        a.read ? a : { ...a, read: true, readAt: readTimeStr, readBy: who }
      );
      persistAlertFeed(next);
      return next;
    });

    if (unreadWithBooking.length > 0) {
      const nowIso = new Date().toISOString();
      setAcknowledgedMap((prev) => {
        const next = { ...prev };
        unreadWithBooking.forEach((a) => {
          next[a.bookingId] = { acknowledgedAt: nowIso, staffName: who };
        });
        AsyncStorage.setItem(STORAGE_ACK_MAP, JSON.stringify(next)).catch(() => {});
        return next;
      });

      unreadWithBooking.forEach((a) => {
        recordStaffAcknowledgement({
          bookingId: a.bookingId,
          bookingType: a.bookingType || 'room',
          ackType: 'read',
          title: a.bookingTitle || a.title,
          date: a.bookingDate || selectedDate,
          startTime: a.startTime || '',
          endTime: a.endTime || '',
          staffName: who,
          portalUrl,
          apiKey,
        });
      });
    }
  };

  // Direct Real-Time Firebase Firestore Sync (with automatic Portal API fallback)
  useEffect(() => {
    if (!configLoaded) return;

    if (!isFirebaseConfigured && !apiKey) {
      const sample = buildPreviewData(getTodayStr());
      setBookings(sample.bookings);
      setEquipmentBookings(sample.equipmentBookings);
      setSyncStatus('preview');
      return;
    }

    knownRoomsMapRef.current = null;
    knownEqMapRef.current = null;
    loadedArchiveDatesRef.current.clear();
    setSyncStatus('connecting');
    setSyncError('');

    const handleRoomsFallbackDiff = (nextRooms) => {
      const prevMap = knownRoomsMapRef.current;
      const nextMap = new Map(nextRooms.map((b) => [b.id, b]));
      if (prevMap !== null) {
        nextRooms
          .filter((b) => !prevMap.has(b.id))
          .forEach((b) => {
            recordAlert(
              `New Booking: ${b.room}`,
              `${shortenBuilding(b.building)} · ${formatTimeRange12h(b.startTime, b.endTime)}`,
              { targetDate: b.date, targetTab: 'rooms', booking: b, bookingType: 'room', category: 'room' }
            );
          });

        for (const [oldId, oldB] of prevMap.entries()) {
          if (!nextMap.has(oldId)) {
            recordAlert(
              `Cancelled: ${oldB.room}`,
              `${formatTimeRange12h(oldB.startTime, oldB.endTime)} was cancelled.`,
              { targetDate: oldB.date, targetTab: 'rooms', booking: oldB, bookingType: 'room', category: 'room' }
            );
          }
        }
      }
      knownRoomsMapRef.current = nextMap;
    };

    const markFreshGenerator = (id) => {
      if (!id) return;
      setRecentLiveGenIds((prev) => (prev.includes(id) ? prev : [id, ...prev]));
      setTimeout(() => {
        setRecentLiveGenIds((prev) => prev.filter((x) => x !== id));
      }, 90000);
    };

    const handleEqFallbackDiff = (nextEq) => {
      const prevMap = knownEqMapRef.current;
      const nextMap = new Map(nextEq.map((e) => [e.id, e]));
      if (prevMap !== null) {
        nextEq
          .filter((e) => !prevMap.has(e.id))
          .forEach((e) => {
            const isGen = isGeneratorBookingItem(e);
            if (isGen) markFreshGenerator(e.id);
            recordAlert(
              isGen ? '⚡ New Generator Booking' : 'New Equipment Request',
              isGen
                ? `${e.location || 'Building 1'} · ${e.date} (${formatTimeRange12h(e.startTime, e.endTime)})`
                : `${e.itemsSummary || 'Equipment'} · ${e.location || 'Campus'}`,
              {
                targetDate: e.date,
                targetTab: isGen ? 'generator' : 'equipment',
                booking: e,
                bookingType: 'equipment',
                category: 'equipment',
                urgent: isGen,
              }
            );
          });
      }
      knownEqMapRef.current = nextMap;
    };

    const controller = startLiveDatabaseSync(portalUrl, apiKey, {
      onStatus: (st) => setSyncStatus(st),
      onModeChange: (mode) => {
        setConnectionMode(mode);
        setSyncError('');
      },
      onHeartbeat: () => {
        setSyncError('');
        setLastSyncedAt(new Date());
        setRefreshing(false);
      },
      onSnapshot: ({ mode, buildings: blds, bookings: rms, equipmentBookings: eqs }) => {
        if (blds) setBuildings(blds);
        setLastSyncedAt(new Date());
        setRefreshing(false);
        setSyncError('');
        if (mode === 'firestore') {
          const winStart = getLiveWindowStartDate();
          setBookings((prev) => {
            const archived = prev.filter((b) => b.date && b.date < winStart);
            return archived.length > 0 ? [...archived, ...rms] : rms;
          });
          setEquipmentBookings((prev) => {
            const archived = prev.filter((e) => e.date && e.date < winStart);
            return archived.length > 0 ? [...archived, ...eqs] : eqs;
          });
        } else {
          setBookings(rms);
          setEquipmentBookings(eqs);
          handleRoomsFallbackDiff(rms);
          handleEqFallbackDiff(eqs);
        }
      },
      onRoomEvent: ({ type, booking: b }) => {
        const bShort = shortenBuilding(b.building);
        if (type === 'added') {
          recordAlert(
            `New Booking: ${b.room}`,
            `${bShort} · ${formatTimeRange12h(b.startTime, b.endTime)}`,
            { targetDate: b.date, targetTab: 'rooms', booking: b, bookingType: 'room', category: 'room' }
          );
        } else if (type === 'cancelled') {
          recordAlert(
            `Cancelled: ${b.room}`,
            `${formatTimeRange12h(b.startTime, b.endTime)} was cancelled.`,
            { targetDate: b.date, targetTab: 'rooms', booking: b, bookingType: 'room', category: 'room' }
          );
        } else if (type === 'modified') {
          recordAlert(
            `Updated: ${b.room}`,
            `${bShort} · ${formatTimeRange12h(b.startTime, b.endTime)}`,
            { targetDate: b.date, targetTab: 'rooms', booking: b, bookingType: 'room', category: 'room' }
          );
        }
      },
      onEquipmentEvent: ({ type, booking: e }) => {
        const isGen = isGeneratorBookingItem(e);
        if (type === 'added') {
          if (isGen) markFreshGenerator(e.id);
          recordAlert(
            isGen ? '⚡ New Generator Booking' : 'New Equipment Request',
            isGen
              ? `${e.location || 'Building 1'} · ${e.date} (${formatTimeRange12h(e.startTime, e.endTime)})`
              : `${e.itemsSummary || 'Equipment'} · ${e.location || 'Campus'}`,
            {
              targetDate: e.date,
              targetTab: isGen ? 'generator' : 'equipment',
              booking: e,
              bookingType: 'equipment',
              category: 'equipment',
              urgent: isGen,
            }
          );
        } else if (type === 'issued') {
          setReadyEqIds((prev) => (prev.includes(e.id) ? prev : [...prev, e.id]));
        } else if (type === 'cancelled') {
          recordAlert(
            isGen ? '⚡ Generator Booking Cancelled' : 'Equipment Request Cancelled',
            `${e.itemsSummary || 'Equipment'} (${e.date})`,
            {
              targetDate: e.date,
              targetTab: isGen ? 'generator' : 'equipment',
              booking: e,
              bookingType: 'equipment',
              category: 'equipment',
            }
          );
        }
      },
      onReadinessSync: (liveByDate) => {
        setReadyRoomsByDate((prev) => {
          const merged = { ...prev };
          // Start from Firestore truth per date, then preserve any optimistic writes made in the last 6 seconds
          const nowTs = Date.now();
          Object.entries(liveByDate || {}).forEach(([d, ids]) => {
            merged[d] = [...ids];
          });
          for (const [opId, op] of pendingReadyOpsRef.current.entries()) {
            if (nowTs - op.ts > 6000) {
              pendingReadyOpsRef.current.delete(opId);
              continue;
            }
            const list = new Set(merged[op.date] || []);
            if (op.ready) list.add(opId);
            else list.delete(opId);
            merged[op.date] = Array.from(list);
          }
          readyRoomsRef.current = merged;
          AsyncStorage.setItem(STORAGE_READY_ROOMS, JSON.stringify(merged)).catch(() => {});
          return merged;
        });
      },
      onAcknowledgementsSync: (liveAckMap) => {
        setAcknowledgedMap((prev) => {
          const merged = { ...prev, ...liveAckMap };
          AsyncStorage.setItem(STORAGE_ACK_MAP, JSON.stringify(merged)).catch(() => {});
          return merged;
        });
      },
      onError: (msg) => {
        setRefreshing(false);
        setSyncError(msg || 'Connection paused. Pull down to retry.');
      },
    });
    syncControllerRef.current = controller;

    return () => {
      controller.stop();
      syncControllerRef.current = null;
    };
  }, [configLoaded, portalUrl, apiKey, reconnectSeq]);

  // Schedule native Android/iOS OS AlarmManager alerts (30-min, 3-hr, AND exact start-time Overdue alerts)
  // and automatically cancel them as soon as a room is marked Ready or equipment is marked Issued!
  useEffect(() => {
    if (!configLoaded) return;
    syncNativeBackgroundReminders(
      bookings,
      equipmentBookings,
      alertsEnabled,
      readyRoomsByDate,
      readyEqIds
    );
  }, [configLoaded, bookings, equipmentBookings, alertsEnabled, readyRoomsByDate, readyEqIds]);

  // On-demand past-date archive loader when browsing older dates
  useEffect(() => {
    if (!configLoaded || connectionMode !== 'firestore') return;
    const winStart = getLiveWindowStartDate();
    if (selectedDate >= winStart || loadedArchiveDatesRef.current.has(selectedDate)) return;

    loadedArchiveDatesRef.current.add(selectedDate);
    let cancelled = false;
    fetchDateArchiveFromFirestore(selectedDate).then((arch) => {
      if (cancelled || !arch) return;
      if (arch.bookings.length > 0) {
        setBookings((prev) => [...prev.filter((b) => b.date !== selectedDate), ...arch.bookings]);
      }
      if (arch.equipmentBookings.length > 0) {
        setEquipmentBookings((prev) => [
          ...prev.filter((e) => e.date !== selectedDate),
          ...arch.equipmentBookings,
        ]);
      }
      if (arch.readyIds.length > 0) {
        setReadyRoomsByDate((prev) => ({ ...prev, [selectedDate]: arch.readyIds }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [configLoaded, connectionMode, selectedDate]);

  const handleManualRefresh = async () => {
    if (!syncControllerRef.current) return;
    setRefreshing(true);
    await syncControllerRef.current.refreshNow();
    setRefreshing(false);
  };

  const handleSaveApiConfig = async ({ portalUrl: nextUrl, apiKey: nextKey, buildings: nextBlds }) => {
    setPortalUrl(nextUrl);
    setApiKey(nextKey);
    if (nextBlds) setBuildings(nextBlds);
    try {
      await AsyncStorage.setItem(
        STORAGE_API_KEY,
        JSON.stringify({ portalUrl: nextUrl, apiKey: nextKey })
      );
    } catch {
      /* ignore */
    }
  };

  // Strictly ONE-WAY locked completion for each individual room booking (NO undo / NO unclick!)
  // Immediately sends an automated email for THIS classroom booking once marked done.
  const handleMarkRoomReady = async (bookingOrId) => {
    const booking =
      typeof bookingOrId === 'object' ? bookingOrId : bookings.find((b) => b.id === bookingOrId);
    const id = booking?.id || bookingOrId;
    if (!id) return;

    const targetDate = booking?.date || selectedDate;
    const currentDayList = readyRoomsRef.current[targetDate] || [];

    // Already marked done or currently submitting -> permanently locked (cannot be undone!)
    if (currentDayList.includes(id) || readyingIds[id]) return;

    setReadyingIds((prev) => ({ ...prev, [id]: true }));
    pendingReadyOpsRef.current.set(id, { date: targetDate, ready: true, ts: Date.now() });

    const nextDay = Array.from(new Set([...currentDayList, id]));
    const nextAll = { ...readyRoomsRef.current, [targetDate]: nextDay };
    readyRoomsRef.current = nextAll;
    setReadyRoomsByDate(nextAll);
    AsyncStorage.setItem(STORAGE_READY_ROOMS, JSON.stringify(nextAll)).catch(() => {});

    const who = staffNameRef.current || 'Campus Staff';

    try {
      const targetBooking = booking || { id, date: targetDate, room: 'Classroom' };
      const result = await markRoomReadyAndNotify(portalUrl, apiKey, targetBooking, who);

      handleMarkBookingRead(targetBooking, 'room', true);
      recordStaffAcknowledgement({
        bookingId: id,
        bookingType: 'room',
        ackType: 'room_ready',
        title: `${targetBooking.room || 'Room'} (${shortenBuilding(targetBooking.building)})`,
        date: targetDate,
        startTime: targetBooking.startTime || '',
        endTime: targetBooking.endTime || '',
        staffName: who,
      });

      showToast({
        id: `room-ready-${id}-${Date.now()}`,
        title: `Done: ${targetBooking.room || 'Room'} Ready & Key Handed Over`,
        body: result?.emailWarning
          ? `Saved live, but email not sent: ${result.emailWarning}`
          : 'Locked live & emailed ishan, disitha, menura & krishan',
      });
    } catch (err) {
      setSyncError(err?.message || 'Could not confirm room ready. Please retry.');
    } finally {
      setReadyingIds((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    }
  };

  const handleMarkEquipmentIssued = async (booking) => {
    if (!booking?.id) return;
    if (booking.issued || readyEqIds.includes(booking.id) || issuingIds[booking.id]) return;

    setIssuingIds((prev) => ({ ...prev, [booking.id]: true }));
    try {
      const result = await markEquipmentAsIssued(portalUrl, apiKey, booking);
      const who = staffNameRef.current || 'Campus Staff';

      setEquipmentBookings((prev) =>
        prev.map((item) =>
          item.id === booking.id
            ? { ...item, issued: true, issuedAt: result?.issuedAt || new Date().toISOString() }
            : item
        )
      );
      setReadyEqIds((prev) => {
        const next = prev.includes(booking.id) ? prev : [...prev, booking.id];
        AsyncStorage.setItem(STORAGE_READY_EQ, JSON.stringify(next)).catch(() => {});
        return next;
      });

      handleMarkBookingRead(booking, 'equipment', true);
      recordStaffAcknowledgement({
        bookingId: booking.id,
        bookingType: 'equipment',
        ackType: 'equipment_issued',
        title: booking.itemsSummary || 'Equipment',
        date: booking.date || selectedDate,
        startTime: booking.startTime || '',
        endTime: booking.endTime || '',
        staffName: who,
      });

      showToast({
        id: `issued-${booking.id}-${Date.now()}`,
        title: `Issued: ${booking.itemsSummary || 'Equipment'}`,
        body: result?.emailWarning
          ? `Saved live, but email not sent: ${result.emailWarning}`
          : 'Synced live & emailed ishan.madhuranga@scot.lk & disitha@scot.lk',
      });
    } catch (err) {
      setSyncError(err.message || 'Could not save right now. Please tap again.');
    } finally {
      setIssuingIds((prev) => {
        const next = { ...prev };
        delete next[booking.id];
        return next;
      });
    }
  };

  const handleToggleAlerts = async () => {
    if (alertsEnabled) {
      setAlertsEnabled(false);
      return;
    }
    const perm = await requestAlertPermission();
    setNotifPerm(perm);
    setAlertsEnabled(true);
    recordAlert('Alerts Turned On', '30-min, overdue & closed-app alerts are active.', {
      urgent: false,
      category: 'room',
    });
  };

  const handleTestAlert = () => {
    recordAlert(
      '30-Min & Lock-Screen Test',
      Platform.OS !== 'web'
        ? 'Lock your phone now — a background alert will pop up in 5 seconds!'
        : 'Board Room (Building 1) starts in 30 min — alerts are active!',
      {
        targetDate: selectedDate,
        targetTab: 'rooms',
        urgent: true,
        category: 'room',
      }
    );
    if (Platform.OS !== 'web') {
      scheduleLockScreenTestAlert(5);
    }
  };

  const todayStr = getTodayStr();
  const yesterdayStr = format(subDays(new Date(), 1), 'yyyy-MM-dd');
  const tomorrowStr = format(addDays(new Date(), 1), 'yyyy-MM-dd');
  const isToday = selectedDate === todayStr;

  // 1. 30-Minute Classroom Booking Reminders (stays active until Room Ready work is actually done!)
  const dueRoomReminders = useMemo(() => {
    const nowMs = now.getTime();
    const todayReady = readyRoomsByDate[todayStr] || [];
    return (bookings || [])
      .filter((b) => {
        if (!b || b.date !== todayStr) return false;
        if (todayReady.includes(b.id)) return false;
        const startDt = parseBookingDateTime(b.date, b.startTime);
        const endDt = parseBookingDateTime(b.date, b.endTime);
        if (!startDt || !endDt) return false;
        return nowMs >= startDt.getTime() - ROOM_REMINDER_WINDOW_MS && nowMs <= endDt.getTime();
      })
      .map((b) => {
        const startDt = parseBookingDateTime(b.date, b.startTime);
        const minsUntilStart = Math.round((startDt.getTime() - nowMs) / 60000);
        return { ...b, reminderKind: 'room', minsUntilStart };
      })
      .sort((a, b) => a.minsUntilStart - b.minsUntilStart);
  }, [bookings, todayStr, now, readyRoomsByDate]);

  // 2. 3-Hour Prep + 30-Min Urgent Equipment Reminders
  const dueEquipmentReminders = useMemo(() => {
    const nowMs = now.getTime();
    return (equipmentBookings || [])
      .filter((b) => {
        if (!b || b.date !== todayStr) return false;
        if (b.issued || readyEqIds.includes(b.id)) return false;
        const startDt = parseBookingDateTime(b.date, b.startTime);
        const endDt = parseBookingDateTime(b.date, b.endTime);
        if (!startDt || !endDt) return false;
        return nowMs >= startDt.getTime() - EQ_PREP_WINDOW_MS && nowMs <= endDt.getTime();
      })
      .map((b) => {
        const startDt = parseBookingDateTime(b.date, b.startTime);
        const minsUntilStart = Math.round((startDt.getTime() - nowMs) / 60000);
        const isFinal30Min = nowMs >= startDt.getTime() - EQ_URGENT_WINDOW_MS;
        return { ...b, reminderKind: 'equipment', minsUntilStart, isFinal30Min };
      })
      .sort((a, b) => a.minsUntilStart - b.minsUntilStart);
  }, [equipmentBookings, todayStr, now, readyEqIds]);

  const activeReminders = useMemo(
    () => [...dueRoomReminders, ...dueEquipmentReminders].sort((a, b) => a.minsUntilStart - b.minsUntilStart),
    [dueRoomReminders, dueEquipmentReminders]
  );

  // Fire live notifications once when each threshold is crossed
  useEffect(() => {
    if (!configLoaded) return;
    let addedNew = false;

    dueRoomReminders.forEach((rem) => {
      const key = `room-30m-${rem.id}`;
      if (!notifiedRemindersRef.current.has(key)) {
        notifiedRemindersRef.current.add(key);
        addedNew = true;
        recordAlert(
          `Room ${formatCountdown(rem.minsUntilStart)}: ${rem.room}`,
          `${shortenBuilding(rem.building)} (${formatTimeRange12h(rem.startTime, rem.endTime)}). Open room & tap Mark as Read.`,
          {
            targetDate: rem.date,
            targetTab: 'rooms',
            booking: rem,
            bookingType: 'room',
            urgent: true,
            category: 'room',
          }
        );
      }

      // Overdue SLA Escalation: class start time reached (e.g., 8:00 AM) and STILL not Marked as Read or Room Ready!
      if (rem.minsUntilStart <= 0) {
        const overdueKey = `room-overdue-${rem.id}`;
        if (!notifiedRemindersRef.current.has(overdueKey)) {
          notifiedRemindersRef.current.add(overdueKey);
          addedNew = true;
          triggerOverdueWarning(portalUrl, apiKey, rem, 'room');
          recordAlert(
            `⚠️ Overdue: ${rem.room} Key Not Taken Yet`,
            `Class started at ${formatTimeRange12h(rem.startTime, rem.endTime).split(' – ')[0]} — warning email sent to manager.`,
            {
              targetDate: rem.date,
              targetTab: 'rooms',
              booking: rem,
              bookingType: 'room',
              urgent: true,
              category: 'room',
            }
          );
        }
      }
    });

    dueEquipmentReminders.forEach((rem) => {
      const prepKey = `eq-3h-${rem.id}`;
      if (!notifiedRemindersRef.current.has(prepKey)) {
        notifiedRemindersRef.current.add(prepKey);
        addedNew = true;
        recordAlert(
          `Equipment Needed ${formatCountdown(rem.minsUntilStart)}`,
          `${rem.itemsSummary || 'Equipment'} at ${rem.location || 'Campus'} (${formatTimeRange12h(rem.startTime, rem.endTime)})`,
          {
            targetDate: rem.date,
            targetTab: 'equipment',
            booking: rem,
            bookingType: 'equipment',
            urgent: rem.isFinal30Min,
            category: 'equipment',
          }
        );
      }

      if (rem.isFinal30Min) {
        const urgentKey = `eq-30m-${rem.id}`;
        if (!notifiedRemindersRef.current.has(urgentKey)) {
          notifiedRemindersRef.current.add(urgentKey);
          addedNew = true;
          recordAlert(
            `30-Min Handover Alert: ${rem.itemsSummary || 'Equipment'}`,
            `Needed ${formatCountdown(rem.minsUntilStart)} at ${rem.location || 'Campus'}. Tap Mark Issued once delivered.`,
            {
              targetDate: rem.date,
              targetTab: 'equipment',
              booking: rem,
              bookingType: 'equipment',
              urgent: true,
              category: 'equipment',
            }
          );
        }
      }

      // Overdue Equipment SLA Escalation: session started and equipment STILL not Issued!
      if (rem.minsUntilStart <= 0) {
        const eqOverdueKey = `eq-overdue-${rem.id}`;
        if (!notifiedRemindersRef.current.has(eqOverdueKey)) {
          notifiedRemindersRef.current.add(eqOverdueKey);
          addedNew = true;
          triggerOverdueWarning(portalUrl, apiKey, rem, 'equipment');
          recordAlert(
            `⚠️ Overdue Equipment: ${rem.itemsSummary || 'Equipment'}`,
            `Session started at ${formatTimeRange12h(rem.startTime, rem.endTime).split(' – ')[0]} — warning email sent to manager.`,
            {
              targetDate: rem.date,
              targetTab: 'equipment',
              booking: rem,
              bookingType: 'equipment',
              urgent: true,
              category: 'equipment',
            }
          );
        }
      }
    });

    if (addedNew) {
      AsyncStorage.setItem(
        STORAGE_NOTIFIED_REMINDERS,
        JSON.stringify({ date: todayStr, ids: Array.from(notifiedRemindersRef.current) })
      ).catch(() => {});
    }
  }, [configLoaded, dueRoomReminders, dueEquipmentReminders, todayStr]);

  // Plain-English Summary + Shift Readiness Progress Bar (strictly separates Seen/Read vs Work Done!)
  const daySummary = useMemo(() => {
    const dayRooms = bookings
      .filter((b) => b.date === selectedDate)
      .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
    const dayEq = equipmentBookings.filter((e) => e.date === selectedDate);
    const dayReadyIds = readyRoomsByDate[selectedDate] || [];

    const roomsDone = dayRooms.filter((b) => dayReadyIds.includes(b.id)).length;
    const roomsSeen = dayRooms.filter((b) => dayReadyIds.includes(b.id) || Boolean(acknowledgedMap[b.id])).length;
    const eqDone = dayEq.filter((e) => e.issued || readyEqIds.includes(e.id)).length;
    const eqSeen = dayEq.filter((e) => e.issued || readyEqIds.includes(e.id) || Boolean(acknowledgedMap[e.id])).length;
    const totalTasks = dayRooms.length + dayEq.length;
    const completedTasks = roomsDone + eqDone;
    const seenTasks = roomsSeen + eqSeen;
    const progressPct = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 100;

    const pendingEq = dayEq.length - eqDone;
    const nowMin = now.getHours() * 60 + now.getMinutes();

    let liveCount = 0;
    let nextRoom = null;
    if (isToday) {
      dayRooms.forEach((b) => {
        const s = toMinutes(b.startTime);
        const e = toMinutes(b.endTime);
        if (nowMin >= s && nowMin < e) liveCount++;
        else if (nowMin < s && !nextRoom) nextRoom = b;
      });
    } else if (dayRooms.length > 0) {
      nextRoom = dayRooms[0];
    }

    return {
      totalSessions: dayRooms.length,
      liveCount,
      nextRoom,
      equipmentCount: dayEq.length,
      pendingEq,
      totalTasks,
      completedTasks,
      seenTasks,
      progressPct,
    };
  }, [bookings, equipmentBookings, selectedDate, isToday, now, readyRoomsByDate, readyEqIds, acknowledgedMap]);

  const unreadAlertsCount = useMemo(
    () => alertFeed.filter((a) => !a.read).length,
    [alertFeed]
  );

  const pendingUpcomingGenCount = useMemo(
    () =>
      equipmentBookings.filter(
        (b) =>
          isGeneratorBookingItem(b) &&
          b.date >= todayStr &&
          !b.issued &&
          !readyEqIds.includes(b.id)
      ).length,
    [equipmentBookings, todayStr, readyEqIds]
  );

  const handleLoadAllGeneratorHistory = async () => {
    if (loadedGenHistoryRef.current || loadingGenHistory || connectionMode !== 'firestore') return;
    loadedGenHistoryRef.current = true;
    setLoadingGenHistory(true);
    try {
      const allGens = await fetchAllGeneratorBookingsFromFirestore();
      if (Array.isArray(allGens) && allGens.length > 0) {
        setEquipmentBookings((prev) => {
          const byId = new Map(prev.map((item) => [item.id, item]));
          allGens.forEach((g) => {
            if (!byId.has(g.id)) byId.set(g.id, g);
          });
          return Array.from(byId.values()).sort((a, b) =>
            `${a.date || ''} ${a.startTime || ''}`.localeCompare(`${b.date || ''} ${b.startTime || ''}`)
          );
        });
      }
    } finally {
      setLoadingGenHistory(false);
    }
  };

  const shiftDate = (delta) => {
    setSelectedDate(format(addDays(parseISO(selectedDate), delta), 'yyyy-MM-dd'));
  };

  const isLiveConnected = syncStatus === 'firestore-live' || syncStatus === 'api-live';
  const statusDisplay = (() => {
    if (syncStatus === 'firestore-live' || syncStatus === 'api-live') {
      return { label: 'Live', dot: COLORS.emerald, text: '#6ee7b7' };
    }
    if (syncStatus === 'firestore-cached') {
      return { label: 'Syncing Cache…', dot: COLORS.cyan, text: '#67e8f9' };
    }
    if (syncStatus === 'preview') {
      return { label: 'Preview · Tap to Connect', dot: COLORS.amber, text: '#fcd34d' };
    }
    if (syncStatus === 'reconnecting') {
      return { label: 'Offline · Tap to Retry', dot: '#f87171', text: '#fca5a5' };
    }
    return { label: 'Connecting…', dot: COLORS.amber, text: '#fcd34d' };
  })();

  const readableDate = (() => {
    try {
      return format(parseISO(selectedDate), 'EEEE, dd MMM');
    } catch {
      return selectedDate;
    }
  })();

  const phoneShell = (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="light" />

      {/* Clean Header */}
      <View style={styles.header}>
        <TouchableOpacity
          activeOpacity={0.75}
          onPress={() => setStatusOpen(true)}
          style={styles.brandRow}
        >
          <Image
            source={require('./assets/scot-logo.png')}
            style={{ width: 40, height: 40, borderRadius: 10 }}
            resizeMode="contain"
          />
          <View>
            <Text style={styles.appTitle}>SCOT Schedule</Text>
            <View style={styles.livePillRow}>
              <View
                style={[
                  styles.liveDot,
                  { backgroundColor: statusDisplay.dot },
                ]}
              />
              <Text
                style={[
                  styles.liveLabel,
                  { color: statusDisplay.text },
                ]}
              >
                {statusDisplay.label}
              </Text>
            </View>
          </View>
        </TouchableOpacity>

        <View style={styles.headerActions}>
          <TouchableOpacity
            onPress={() => setDownloadsOpen(true)}
            style={styles.headerBtn}
            accessibilityLabel="Download PDF or Excel"
          >
            <Ionicons name="download-outline" size={18} color="#a5b4fc" />
            <Text style={styles.headerBtnText}>PDF</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setAlertsOpen(true)}
            style={[styles.bellBtn, unreadAlertsCount > 0 && styles.bellBtnActive]}
            accessibilityLabel="Alerts and Read Tracker"
          >
            <Ionicons
              name={alertsEnabled ? 'notifications' : 'notifications-off-outline'}
              size={20}
              color={unreadAlertsCount > 0 ? '#fde68a' : alertsEnabled ? '#fff' : COLORS.textMuted}
            />
            {unreadAlertsCount > 0 && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>
                  {unreadAlertsCount > 9 ? '9+' : unreadAlertsCount}
                </Text>
              </View>
            )}
          </TouchableOpacity>
        </View>
      </View>

      {/* Main Scrollable Content */}
      <ScrollView
        ref={mainScrollRef}
        style={styles.body}
        contentContainerStyle={styles.bodyContent}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={150}
        onLayout={measureScrollViewport}
        onScroll={() => bumpScrollTick(false)}
        onScrollEndDrag={() => bumpScrollTick(true)}
        onMomentumScrollEnd={() => bumpScrollTick(true)}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleManualRefresh}
            tintColor={COLORS.primary}
          />
        }
      >
        {/* Over-The-Air Update Ready Banner (1-tap reload to apply latest GitHub push) */}
        {otaUpdateReady && (
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={handleApplyOtaUpdate}
            disabled={otaReloading}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              backgroundColor: 'rgba(16, 185, 129, 0.16)',
              borderColor: 'rgba(52, 211, 153, 0.5)',
              borderWidth: 1,
              borderRadius: 16,
              paddingHorizontal: 14,
              paddingVertical: 11,
              marginBottom: 12,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
              <Ionicons name="cloud-download-outline" size={20} color="#6ee7b7" />
              <View style={{ flex: 1 }}>
                <Text style={{ color: '#fff', fontSize: 13, fontWeight: '800' }}>
                  New App Update Ready
                </Text>
                <Text style={{ color: '#a7f3d0', fontSize: 11.5 }}>
                  Tap Restart to load the latest SCOT Live Schedule update.
                </Text>
              </View>
            </View>
            <View
              style={{
                backgroundColor: '#059669',
                paddingHorizontal: 12,
                paddingVertical: 7,
                borderRadius: 10,
              }}
            >
              {otaReloading ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Text style={{ color: '#fff', fontSize: 12, fontWeight: '800' }}>Restart</Text>
              )}
            </View>
          </TouchableOpacity>
        )}

        {/* One-Tap Live Notification Permission Banner on Web (browsers require a tap to grant push & audio) */}
        {Platform.OS === 'web' && alertsEnabled && notifPerm === 'default' && (
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={handleEnableBrowserAlerts}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              backgroundColor: 'rgba(99, 102, 241, 0.16)',
              borderColor: 'rgba(129, 140, 248, 0.45)',
              borderWidth: 1,
              borderRadius: 16,
              paddingHorizontal: 14,
              paddingVertical: 11,
              marginBottom: 12,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
              <Ionicons name="notifications-outline" size={20} color="#a5b4fc" />
              <View style={{ flex: 1 }}>
                <Text style={{ color: '#fff', fontSize: 13, fontWeight: '800' }}>
                  Tap to Enable Live Push & Sound Alerts
                </Text>
                <Text style={{ color: '#c7d2fe', fontSize: 11.5 }}>
                  Get instant alerts whenever a room or equipment is booked.
                </Text>
              </View>
            </View>
            <View
              style={{
                backgroundColor: COLORS.primaryDark,
                paddingHorizontal: 12,
                paddingVertical: 7,
                borderRadius: 10,
              }}
            >
              <Text style={{ color: '#fff', fontSize: 12, fontWeight: '800' }}>Enable</Text>
            </View>
          </TouchableOpacity>
        )}

        {/* Live Toast with Quick Mark-as-Read */}
        {liveToast && (
          <View style={styles.liveToast}>
            <Ionicons name="notifications-circle" size={22} color={COLORS.emerald} />
            <View style={{ flex: 1 }}>
              <Text style={styles.liveToastTitle}>{liveToast.title}</Text>
              <Text style={styles.liveToastBody}>{liveToast.body}</Text>
            </View>
            {liveToast.bookingId && !liveToast.read && (
              <TouchableOpacity
                onPress={() => {
                  handleMarkAlertRead(liveToast);
                  setLiveToast(null);
                }}
                style={styles.toastViewBtn}
              >
                <Text style={styles.toastViewText}>Read ✓</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              onPress={() => setLiveToast(null)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="close" size={18} color="#a7f3d0" />
            </TouchableOpacity>
          </View>
        )}

        {/* Unified Action Deck: 30-Min Room Reminders + 3-Hr / 30-Min Equipment Reminders */}
        {activeReminders.length > 0 && (
          <View style={styles.remindersStack}>
            <View style={styles.remindersHeader}>
              <Ionicons name="alarm" size={17} color="#fde68a" />
              <Text style={styles.remindersHeaderText}>
                Action Needed Soon ({activeReminders.length})
              </Text>
            </View>

            {activeReminders.map((rem) => {
              if (rem.reminderKind === 'room') {
                const isUrgent = rem.minsUntilStart <= 10;
                const isSeen = Boolean(acknowledgedMap[rem.id]);
                return (
                  <AutoReadTracker
                    key={`rem-room-${rem.id}`}
                    itemId={`rem-room-${rem.id}`}
                    enabled={!isSeen}
                    scrollTick={scrollTick}
                    viewport={scrollViewport}
                    onAutoRead={() => handleAutoMarkBookingRead(rem, 'room')}
                  >
                    <View
                      style={[
                        styles.reminderBanner,
                        styles.roomReminderBanner,
                        isUrgent && styles.reminderBannerUrgent,
                      ]}
                    >
                      <View style={styles.reminderTopRow}>
                        <View
                          style={[
                            styles.reminderBadge,
                            styles.roomReminderBadge,
                            isUrgent && styles.reminderBadgeUrgent,
                          ]}
                        >
                          <Text
                            style={[
                              styles.reminderBadgeText,
                              { color: isUrgent ? '#fecaca' : '#c7d2fe' },
                            ]}
                          >
                            {rem.minsUntilStart <= 0
                              ? 'OVERDUE · KEY NOT TAKEN — MANAGER WARNED'
                              : `ROOM · ${formatCountdown(rem.minsUntilStart)}`}
                          </Text>
                        </View>
                        <Text style={styles.reminderTime}>
                          {formatTimeRange12h(rem.startTime, rem.endTime)}
                        </Text>
                      </View>

                      <Text style={styles.reminderItems}>
                        {rem.room} · {shortenBuilding(rem.building)}
                      </Text>
                      <HandoverKeyTag handedOver={false} compact />
                      <Text style={styles.reminderMeta}>
                        {rem.department || rem.reason || 'Scheduled Class'}
                        {rem.seats ? ` · ${rem.seats} seats` : ''}
                      </Text>
                      {!!rem.specialRequirement && (
                        <Text style={styles.reminderNote}>Note: {rem.specialRequirement}</Text>
                      )}

                      <View style={styles.reminderActionRow}>
                        <TouchableOpacity
                          disabled={isSeen}
                          activeOpacity={0.82}
                          onPress={() => handleMarkBookingRead(rem, 'room')}
                          style={[styles.reminderReadBtn, isSeen && styles.reminderSeenBtn]}
                        >
                          <Ionicons
                            name={isSeen ? 'checkmark-done' : 'eye-outline'}
                            size={17}
                            color={isSeen ? '#6ee7b7' : '#c7d2fe'}
                          />
                          <Text
                            style={[
                              styles.reminderReadText,
                              isSeen && { color: '#6ee7b7' },
                            ]}
                          >
                            {isSeen ? 'Seen ✓' : 'Mark Read'}
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          disabled={Boolean(readyingIds[rem.id])}
                          activeOpacity={0.82}
                          onPress={() => handleMarkRoomReady(rem)}
                          style={styles.reminderPrimaryBtn}
                        >
                          {readyingIds[rem.id] ? (
                            <ActivityIndicator size="small" color="#fff" />
                          ) : (
                            <Ionicons name="checkmark-circle" size={17} color="#fff" />
                          )}
                          <Text style={styles.reminderPrimaryText}>
                            {readyingIds[rem.id] ? 'Sending…' : 'Room Ready'}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  </AutoReadTracker>
                );
              }

              const isBusy = Boolean(issuingIds[rem.id]);
              const isSeen = Boolean(acknowledgedMap[rem.id]);
              const isUrgent = rem.isFinal30Min;
              return (
                <AutoReadTracker
                  key={`rem-eq-${rem.id}`}
                  itemId={`rem-eq-${rem.id}`}
                  enabled={!isSeen}
                  scrollTick={scrollTick}
                  viewport={scrollViewport}
                  onAutoRead={() => handleAutoMarkBookingRead(rem, 'equipment')}
                >
                  <View
                    style={[styles.reminderBanner, isUrgent && styles.reminderBannerUrgent]}
                  >
                    <View style={styles.reminderTopRow}>
                      <View style={[styles.reminderBadge, isUrgent && styles.reminderBadgeUrgent]}>
                        <Text style={[styles.reminderBadgeText, isUrgent && { color: '#fecaca' }]}>
                          {rem.minsUntilStart <= 0
                            ? 'OVERDUE · NOT ISSUED — MANAGER WARNED'
                            : `EQUIPMENT · ${formatCountdown(rem.minsUntilStart)}`}
                        </Text>
                      </View>
                      <Text style={styles.reminderTime}>
                        {formatTimeRange12h(rem.startTime, rem.endTime)}
                      </Text>
                    </View>

                    <Text style={styles.reminderItems}>{rem.itemsSummary || 'Equipment'}</Text>
                    <Text style={styles.reminderMeta}>
                      {rem.location || 'SCOT Campus'}
                      {rem.department ? ` · ${rem.department}` : ''}
                    </Text>

                    <View style={styles.reminderActionRow}>
                      <TouchableOpacity
                        disabled={isSeen}
                        activeOpacity={0.82}
                        onPress={() => handleMarkBookingRead(rem, 'equipment')}
                        style={[styles.reminderReadBtn, isSeen && styles.reminderSeenBtn]}
                      >
                        <Ionicons
                          name={isSeen ? 'checkmark-done' : 'eye-outline'}
                          size={17}
                          color={isSeen ? '#6ee7b7' : '#c7d2fe'}
                        />
                        <Text
                          style={[
                            styles.reminderReadText,
                            isSeen && { color: '#6ee7b7' },
                          ]}
                        >
                          {isSeen ? 'Seen ✓' : 'Mark Read'}
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        disabled={isBusy}
                        activeOpacity={0.82}
                        onPress={() => handleMarkEquipmentIssued(rem)}
                        style={styles.reminderTickBtn}
                      >
                        {isBusy ? (
                          <ActivityIndicator size="small" color="#fff" />
                        ) : (
                          <Ionicons name="radio-button-off" size={18} color="#fde68a" />
                        )}
                        <Text style={styles.reminderTickText}>
                          {isBusy ? 'Sending…' : 'Mark Issued'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </AutoReadTracker>
              );
            })}
          </View>
        )}

        {/* Connection Error Banner */}
        {!!syncError && (
          <View style={styles.errBanner}>
            <Text style={styles.errBannerText}>{syncError}</Text>
            <TouchableOpacity onPress={handleManualRefresh} style={styles.retryChip}>
              <Text style={styles.retryChipText}>Retry</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Quick Day Picker & Room At-a-Glance (hidden on dedicated Generator tab for focused view) */}
        {activeTab !== 'generator' && (
          <>
        {/* Quick Day Picker */}
        <View style={styles.dayCard}>
          <View style={styles.quickDaysRow}>
            {[
              { label: 'Yesterday', value: yesterdayStr },
              { label: 'Today', value: todayStr },
              { label: 'Tomorrow', value: tomorrowStr },
            ].map((d) => {
              const active = selectedDate === d.value;
              return (
                <TouchableOpacity
                  key={d.label}
                  activeOpacity={0.8}
                  onPress={() => setSelectedDate(d.value)}
                  style={[styles.quickDayBtn, active && styles.quickDayBtnActive]}
                >
                  <Text style={[styles.quickDayText, active && styles.quickDayTextActive]}>
                    {d.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.dateStepper}>
            <TouchableOpacity onPress={() => shiftDate(-1)} style={styles.dateArrow}>
              <Ionicons name="chevron-back" size={20} color="#fff" />
            </TouchableOpacity>
            <Text style={styles.dateLabel}>{readableDate}</Text>
            <TouchableOpacity onPress={() => shiftDate(1)} style={styles.dateArrow}>
              <Ionicons name="chevron-forward" size={20} color="#fff" />
            </TouchableOpacity>
          </View>
        </View>

        {/* Plain-English "At a Glance" Card + Visual Shift Readiness Progress Bar */}
        <View style={styles.glanceCard}>
          <View style={styles.glanceTop}>
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={styles.glanceHeadline}>
                {daySummary.liveCount > 0
                  ? `${daySummary.liveCount} room${daySummary.liveCount > 1 ? 's' : ''} in use right now`
                  : daySummary.totalSessions > 0
                  ? `${daySummary.totalSessions} room booking${daySummary.totalSessions > 1 ? 's' : ''} scheduled`
                  : 'No classroom bookings'}
              </Text>
              <Text style={styles.glanceSub}>
                {daySummary.nextRoom
                  ? `Next: ${daySummary.nextRoom.room} at ${formatTimeRange12h(daySummary.nextRoom.startTime, daySummary.nextRoom.endTime).split(' – ')[0]}`
                  : daySummary.equipmentCount > 0
                  ? `${daySummary.equipmentCount} equipment request${daySummary.equipmentCount > 1 ? 's' : ''} for this day`
                  : 'Campus rooms are free'}
              </Text>
            </View>

            {daySummary.pendingEq > 0 && activeTab !== 'equipment' && (
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setActiveTab('equipment')}
                style={styles.eqQuickPill}
              >
                <Ionicons name="construct" size={14} color="#67e8f9" />
                <Text style={styles.eqQuickText}>{daySummary.pendingEq} Gear</Text>
              </TouchableOpacity>
            )}
          </View>

          {daySummary.totalTasks > 0 && (
            <View style={styles.progressWrap}>
              <View style={styles.progressHeader}>
                <Text style={styles.progressLabel}>
                  Work Done ({daySummary.completedTasks}/{daySummary.totalTasks}) · Seen ({daySummary.seenTasks}/{daySummary.totalTasks})
                </Text>
                <Text
                  style={[
                    styles.progressPct,
                    { color: daySummary.progressPct === 100 ? '#6ee7b7' : '#a5b4fc' },
                  ]}
                >
                  {daySummary.progressPct}%
                </Text>
              </View>
              <View style={styles.progressTrack}>
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${daySummary.progressPct}%`,
                      backgroundColor:
                        daySummary.progressPct === 100 ? COLORS.emerald : COLORS.primary,
                    },
                  ]}
                />
              </View>
            </View>
          )}
        </View>
          </>
        )}

        {/* Active Screen */}
        {activeTab === 'rooms' && (
          <TableScreen
            bookings={bookings}
            selectedDate={selectedDate}
            isToday={isToday}
            now={now}
            readyIds={readyRoomsByDate[selectedDate] || []}
            readyingIds={readyingIds}
            acknowledgedMap={acknowledgedMap}
            scrollTick={scrollTick}
            scrollViewport={scrollViewport}
            onMarkReady={handleMarkRoomReady}
            onMarkRead={handleMarkBookingRead}
            onAutoRead={handleAutoMarkBookingRead}
            onSelectBooking={setSelectedBooking}
          />
        )}

        {activeTab === 'timeline' && (
          <GanttScreen
            buildings={buildings}
            bookings={bookings}
            selectedDate={selectedDate}
            isToday={isToday}
            now={now}
            acknowledgedMap={acknowledgedMap}
            readyIds={readyRoomsByDate[selectedDate] || []}
            scrollTick={scrollTick}
            scrollViewport={scrollViewport}
            onAutoRead={handleAutoMarkBookingRead}
            onSelectBooking={setSelectedBooking}
          />
        )}

        {activeTab === 'equipment' && (
          <EquipmentScreen
            equipmentBookings={equipmentBookings}
            selectedDate={selectedDate}
            todayStr={todayStr}
            readyEqIds={readyEqIds}
            acknowledgedMap={acknowledgedMap}
            issuingIds={issuingIds}
            scrollTick={scrollTick}
            scrollViewport={scrollViewport}
            onMarkRead={handleMarkBookingRead}
            onAutoRead={handleAutoMarkBookingRead}
            onMarkIssued={handleMarkEquipmentIssued}
          />
        )}

        {activeTab === 'generator' && (
          <GeneratorScreen
            equipmentBookings={equipmentBookings}
            todayStr={todayStr}
            now={now}
            isLiveConnected={isLiveConnected}
            readyEqIds={readyEqIds}
            acknowledgedMap={acknowledgedMap}
            issuingIds={issuingIds}
            recentLiveIds={recentLiveGenIds}
            scrollTick={scrollTick}
            scrollViewport={scrollViewport}
            onMarkRead={handleMarkBookingRead}
            onAutoRead={handleAutoMarkBookingRead}
            onMarkIssued={handleMarkEquipmentIssued}
            onLoadAllHistory={handleLoadAllGeneratorHistory}
            loadingHistory={loadingGenHistory}
          />
        )}
      </ScrollView>

      {/* Plain-English 4-Tab Bottom Navigation */}
      <View style={styles.tabBar}>
        {[
          {
            id: 'rooms',
            label: 'Rooms',
            icon: 'business-outline',
            activeIcon: 'business',
            count: dueRoomReminders.length,
            activeColor: '#a5b4fc',
          },
          {
            id: 'timeline',
            label: 'Timeline',
            icon: 'bar-chart-outline',
            activeIcon: 'bar-chart',
            count: 0,
            activeColor: '#a5b4fc',
          },
          {
            id: 'equipment',
            label: 'Equipment',
            icon: 'construct-outline',
            activeIcon: 'construct',
            count: dueEquipmentReminders.length,
            activeColor: '#67e8f9',
          },
          {
            id: 'generator',
            label: 'Generator',
            icon: 'flash-outline',
            activeIcon: 'flash',
            count: pendingUpcomingGenCount,
            activeColor: '#fbbf24',
          },
        ].map((tab) => {
          const active = activeTab === tab.id;
          return (
            <TouchableOpacity
              key={tab.id}
              activeOpacity={0.8}
              onPress={() => setActiveTab(tab.id)}
              style={[styles.tabItem, active && styles.tabItemActive]}
            >
              <View style={{ position: 'relative' }}>
                <Ionicons
                  name={active ? tab.activeIcon : tab.icon}
                  size={21}
                  color={active ? tab.activeColor : COLORS.textMuted}
                />
                {tab.count > 0 && (
                  <View
                    style={[
                      styles.tabDot,
                      tab.id === 'generator' && { backgroundColor: '#d97706' },
                    ]}
                  >
                    <Text style={styles.tabDotText}>{tab.count > 9 ? '9+' : tab.count}</Text>
                  </View>
                )}
              </View>
              <Text
                style={[
                  styles.tabLabel,
                  active && styles.tabLabelActive,
                  active && tab.id === 'generator' && { color: '#fde68a' },
                ]}
              >
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Modals */}
      <BookingDetailModal
        booking={selectedBooking}
        isReady={Boolean(
          selectedBooking && (readyRoomsByDate[selectedBooking.date] || []).includes(selectedBooking.id)
        )}
        onClose={() => setSelectedBooking(null)}
      />
      <DownloadsModal
        visible={downloadsOpen}
        onClose={() => setDownloadsOpen(false)}
        selectedDate={selectedDate}
        bookings={bookings}
        equipmentBookings={equipmentBookings}
      />
      <NotificationsModal
        visible={alertsOpen}
        onClose={() => setAlertsOpen(false)}
        alertsEnabled={alertsEnabled}
        onToggleAlerts={handleToggleAlerts}
        onTestAlert={handleTestAlert}
        alertFeed={alertFeed}
        staffName={staffName}
        onUpdateStaffName={handleUpdateStaffName}
        onMarkAlertRead={handleMarkAlertRead}
        onMarkAllRead={handleMarkAllAlertsRead}
        onOpenAlert={(a) => {
          if (a.targetDate) setSelectedDate(a.targetDate);
          if (a.targetTab) setActiveTab(a.targetTab);
        }}
      />
      <LiveDatabaseModal
        visible={statusOpen}
        onClose={() => setStatusOpen(false)}
        connectionMode={connectionMode}
        syncStatus={syncStatus}
        lastSyncedAt={lastSyncedAt}
        roomsCount={bookings.length}
        equipmentCount={equipmentBookings.length}
        onReconnect={() => setReconnectSeq((n) => n + 1)}
        portalUrl={portalUrl}
        apiKey={apiKey}
        onSave={handleSaveApiConfig}
      />
    </SafeAreaView>
  );

  if (Platform.OS === 'web') {
    return (
      <View style={styles.webBackdrop}>
        <View style={styles.webPhoneFrame}>{phoneShell}</View>
      </View>
    );
  }

  return phoneShell;
}

export default function App() {
  return (
    <AppErrorBoundary>
      <ScotMobileApp />
    </AppErrorBoundary>
  );
}

const styles = StyleSheet.create({
  webBackdrop: {
    flex: 1,
    minHeight: '100vh',
    backgroundColor: '#060a16',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
  },
  webPhoneFrame: {
    width: '100%',
    maxWidth: 430,
    height: '96vh',
    maxHeight: 880,
    backgroundColor: COLORS.bg,
    borderRadius: 34,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.65,
    shadowRadius: 36,
  },
  safeArea: { flex: 1, backgroundColor: COLORS.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 13,
    backgroundColor: COLORS.surfaceAlt,
    borderBottomWidth: 1,
    borderColor: COLORS.border,
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  logo: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: COLORS.primaryDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  appTitle: { color: '#fff', fontSize: 17, fontWeight: '800', letterSpacing: -0.2 },
  livePillRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  liveDot: { width: 8, height: 8, borderRadius: 4 },
  liveLabel: { fontSize: 12, fontWeight: '700' },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 40,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: 'rgba(99,102,241,0.38)',
  },
  headerBtnText: { color: '#c7d2fe', fontSize: 13, fontWeight: '800' },
  bellBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  bellBtnActive: {
    backgroundColor: 'rgba(245,158,11,0.16)',
    borderColor: 'rgba(251,191,36,0.45)',
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: COLORS.red,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: { color: '#fff', fontSize: 10, fontWeight: '800' },
  body: { flex: 1 },
  bodyContent: { padding: 15, gap: 14, paddingBottom: 28 },
  liveToast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(16,185,129,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(52,211,153,0.45)',
    borderRadius: 16,
    padding: 13,
  },
  liveToastTitle: { color: '#ecfdf5', fontSize: 13.5, fontWeight: '800' },
  liveToastBody: { color: '#a7f3d0', fontSize: 12, marginTop: 2 },
  toastViewBtn: {
    backgroundColor: COLORS.emeraldDark,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
  },
  toastViewText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  remindersStack: { gap: 10 },
  remindersHeader: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 2 },
  remindersHeaderText: { color: '#fde68a', fontSize: 13.5, fontWeight: '800' },
  reminderBanner: {
    backgroundColor: 'rgba(245,158,11,0.14)',
    borderWidth: 1.5,
    borderColor: 'rgba(251,191,36,0.45)',
    borderRadius: 18,
    padding: 14,
    gap: 8,
  },
  roomReminderBanner: {
    backgroundColor: 'rgba(99,102,241,0.15)',
    borderColor: 'rgba(129,140,248,0.5)',
  },
  reminderBannerUrgent: {
    backgroundColor: 'rgba(239,68,68,0.16)',
    borderColor: 'rgba(248,113,113,0.58)',
  },
  reminderTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  reminderBadge: {
    backgroundColor: 'rgba(245,158,11,0.28)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  roomReminderBadge: { backgroundColor: 'rgba(99,102,241,0.32)' },
  reminderBadgeUrgent: { backgroundColor: 'rgba(239,68,68,0.36)' },
  reminderBadgeText: { color: '#fef3c7', fontSize: 11, fontWeight: '800', letterSpacing: 0.3 },
  reminderTime: { color: '#fff', fontSize: 13, fontWeight: '700' },
  reminderItems: { color: '#fff', fontSize: 16.5, fontWeight: '800' },
  reminderMeta: { color: COLORS.textSecondary, fontSize: 13 },
  reminderNote: { color: '#fde68a', fontSize: 12.5, fontWeight: '600' },
  reminderActionRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  reminderReadBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: 'rgba(129,140,248,0.45)',
    borderRadius: 12,
    paddingVertical: 11,
  },
  reminderSeenBtn: {
    borderColor: 'rgba(16,185,129,0.45)',
    backgroundColor: 'rgba(16,185,129,0.12)',
  },
  reminderReadText: { color: '#c7d2fe', fontSize: 13, fontWeight: '800' },
  reminderPrimaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.emeraldDark,
    borderRadius: 12,
    paddingVertical: 11,
  },
  reminderPrimaryText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  reminderTickBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.bg,
    borderWidth: 1.5,
    borderColor: 'rgba(251,191,36,0.55)',
    borderRadius: 12,
    paddingVertical: 11,
  },
  reminderTickText: { color: '#fef3c7', fontSize: 13, fontWeight: '800' },
  errBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: COLORS.redSoft,
    borderRadius: 14,
    padding: 12,
  },
  errBannerText: { color: '#fecaca', fontSize: 13, flex: 1 },
  retryChip: {
    backgroundColor: COLORS.red,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  retryChipText: { color: '#fff', fontSize: 12.5, fontWeight: '800' },
  dayCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 10,
    gap: 10,
  },
  quickDaysRow: { flexDirection: 'row', gap: 6 },
  quickDayBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
  },
  quickDayBtnActive: { backgroundColor: COLORS.primaryDark },
  quickDayText: { color: COLORS.textSecondary, fontSize: 13, fontWeight: '700' },
  quickDayTextActive: { color: '#fff' },
  dateStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  dateArrow: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateLabel: { color: '#fff', fontSize: 16, fontWeight: '800' },
  glanceCard: {
    backgroundColor: COLORS.surfaceElevated,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(99,102,241,0.28)',
    padding: 15,
    gap: 12,
  },
  glanceTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  glanceHeadline: { color: '#fff', fontSize: 15.5, fontWeight: '800' },
  glanceSub: { color: COLORS.textSecondary, fontSize: 13 },
  eqQuickPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.cyanSoft,
    borderWidth: 1,
    borderColor: 'rgba(34,211,238,0.4)',
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 11,
  },
  eqQuickText: { color: '#cffafe', fontSize: 12.5, fontWeight: '800' },
  progressWrap: { gap: 6, paddingTop: 10, borderTopWidth: 1, borderColor: COLORS.border },
  progressHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  progressLabel: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '700' },
  progressPct: { fontSize: 12.5, fontWeight: '800' },
  progressTrack: {
    height: 8,
    borderRadius: 99,
    backgroundColor: COLORS.bg,
    overflow: 'hidden',
  },
  progressFill: { height: '100%', borderRadius: 99 },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: COLORS.surfaceAlt,
    borderTopWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: 8,
    paddingHorizontal: 12,
    gap: 8,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 14,
    gap: 3,
  },
  tabItemActive: { backgroundColor: COLORS.primarySoft },
  tabLabel: { color: COLORS.textMuted, fontSize: 12.5, fontWeight: '700' },
  tabLabelActive: { color: '#c7d2fe' },
  tabDot: {
    position: 'absolute',
    top: -4,
    right: -10,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: COLORS.amber,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  tabDotText: { color: '#0c1222', fontSize: 10, fontWeight: '900' },
});
