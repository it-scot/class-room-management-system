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
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Platform,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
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
  setRoomReadyInFirestore,
  recordStaffAcknowledgement,
  fetchDateArchiveFromFirestore,
  getLiveWindowStartDate,
} from './src/services/scheduleService';
import { isFirebaseConfigured } from './src/services/firebase';
import {
  requestAlertPermission,
  sendLocalNotification,
  syncNativeBackgroundReminders,
} from './src/services/notificationService';

import GanttScreen from './src/screens/GanttScreen';
import TableScreen from './src/screens/TableScreen';
import EquipmentScreen from './src/screens/EquipmentScreen';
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

  const [activeTab, setActiveTab] = useState('rooms'); // 'rooms' | 'timeline' | 'equipment'
  const [selectedDate, setSelectedDate] = useState(getTodayStr);
  const [now, setNow] = useState(() => new Date());

  const [selectedBooking, setSelectedBooking] = useState(null);
  const [downloadsOpen, setDownloadsOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);

  const [staffName, setStaffName] = useState('Campus Staff');
  const [alertsEnabled, setAlertsEnabled] = useState(true);
  const [alertFeed, setAlertFeed] = useState([]);
  const [liveToast, setLiveToast] = useState(null);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [syncError, setSyncError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const [readyRoomsByDate, setReadyRoomsByDate] = useState({});
  const [readyEqIds, setReadyEqIds] = useState([]);
  const [acknowledgedMap, setAcknowledgedMap] = useState({});
  const [issuingIds, setIssuingIds] = useState({});

  const knownRoomsMapRef = useRef(null);
  const knownEqMapRef = useRef(null);
  const loadedArchiveDatesRef = useRef(new Set());
  const notifiedRemindersRef = useRef(new Set());
  const alertsEnabledRef = useRef(alertsEnabled);
  const staffNameRef = useRef(staffName);
  const syncControllerRef = useRef(null);
  const toastTimerRef = useRef(null);

  useEffect(() => {
    alertsEnabledRef.current = alertsEnabled;
  }, [alertsEnabled]);

  useEffect(() => {
    staffNameRef.current = staffName;
  }, [staffName]);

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

  // Clock refresh every 15s + cleanup toast timer on unmount
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 15000);
    return () => {
      clearInterval(id);
      clearTimeout(toastTimerRef.current);
    };
  }, []);

    const persistAlertFeed = (nextFeed) => {
      AsyncStorage.setItem(STORAGE_ALERT_FEED, JSON.stringify(nextFeed.slice(0, 40))).catch(() => { });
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
      setAlertFeed((prev) => [entry, ...prev].slice(0, 30));
      setUnreadCount((c) => c + 1);
      setLiveToast(entry);
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = setTimeout(() => setLiveToast(null), 8000);
      setAlertFeed((prev) => {
        const next = [entry, ...prev].slice(0, 40);
        persistAlertFeed(next);
        return next;
      });
      showToast(entry);

      if (alertsEnabledRef.current) {
        sendLocalNotification(title, body);
        sendLocalNotification(title, body, { urgent });
      }
    };

    const handleUpdateStaffName = (name) => {
      const cleaned = String(name || '').trim() || 'Campus Staff';
      setStaffName(cleaned);
      AsyncStorage.setItem(STORAGE_STAFF_NAME, cleaned).catch(() => { });
    };

    // Mark any Room or Equipment booking as Read (records timestamp + staff name in Firestore for management monitoring!)
    const handleMarkBookingRead = async (booking, bookingType = 'room', silent = false) => {
      if (!booking?.id) return;
      const nowIso = new Date().toISOString();
      const who = staffNameRef.current || 'Campus Staff';
      const title =
        bookingType === 'equipment'
          ? booking.itemsSummary || 'Equipment'
          : `${booking.room || 'Room'} (${shortenBuilding(booking.building)})`;

      // Optimistic local state update
      setAcknowledgedMap((prev) => {
        const next = {
          ...prev,
          [booking.id]: {
            acknowledgedAt: nowIso,
            staffName: who,
          },
        };
        AsyncStorage.setItem(STORAGE_ACK_MAP, JSON.stringify(next)).catch(() => { });
        return next;
      });

      // Mark matching inbox alerts as read too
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

      // Write auditable acknowledgement to Firestore
      recordStaffAcknowledgement({
        bookingId: booking.id,
        bookingType,
        ackType: 'read',
        title,
        date: booking.date || selectedDate,
        startTime: booking.startTime || '',
        endTime: booking.endTime || '',
        staffName: who,
      });

      if (!silent) {
        showToast({
          id: `ack-${booking.id}-${Date.now()}`,
          title: `Marked as Read: ${bookingType === 'equipment' ? 'Equipment' : booking.room}`,
          body: `Recorded at ${readTimeStr} by ${who}`,
        });
      }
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
          AsyncStorage.setItem(STORAGE_ACK_MAP, JSON.stringify(next)).catch(() => { });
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
          AsyncStorage.setItem(STORAGE_ACK_MAP, JSON.stringify(next)).catch(() => { });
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
                b.date,
                'rooms'
              { targetDate: b.date, targetTab: 'rooms', booking: b, bookingType: 'room', category: 'room' }
              );
            });

          for (const [oldId, oldB] of prevMap.entries()) {
            if (!nextMap.has(oldId)) {
              recordAlert(
                `Cancelled: ${oldB.room}`,
                `${formatTimeRange12h(oldB.startTime, oldB.endTime)} was cancelled.`,
                oldB.date,
                'rooms'
              { targetDate: oldB.date, targetTab: 'rooms', booking: oldB, bookingType: 'room', category: 'room' }
              );
            }
          }
        }
        knownRoomsMapRef.current = nextMap;
      };

      const handleEqFallbackDiff = (nextEq) => {
        const prevMap = knownEqMapRef.current;
        const nextMap = new Map(nextEq.map((e) => [e.id, e]));
        if (prevMap !== null) {
          nextEq
            .filter((e) => !prevMap.has(e.id))
            .forEach((e) => {
              recordAlert(
                'New Equipment Request',
                `${e.itemsSummary || 'Equipment'} · ${e.location || 'Campus'}`,
                e.date,
                'equipment'
              {
                  targetDate: e.date,
                  targetTab: 'equipment',
                  booking: e,
                  bookingType: 'equipment',
                  category: 'equipment',
                }
              );
            });
        }
        knownEqMapRef.current = nextMap;
      };

      const controller = startLiveDatabaseSync(portalUrl, apiKey, {
        onStatus: (st) => setSyncStatus(st),
        onModeChange: (mode, reason) => {
          onModeChange: (mode) => {
            setConnectionMode(mode);
            if (reason) setSyncError('');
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
                      b.date,
                      'rooms'
            { targetDate: b.date, targetTab: 'rooms', booking: b, bookingType: 'room', category: 'room' }
                    );
                  } else if (type === 'cancelled') {
                    recordAlert(
                      `Cancelled: ${b.room}`,
                      `${formatTimeRange12h(b.startTime, b.endTime)} was cancelled.`,
                      b.date,
                      'rooms'
            { targetDate: b.date, targetTab: 'rooms', booking: b, bookingType: 'room', category: 'room' }
                    );
                  } else if (type === 'modified') {
                    recordAlert(
                      `Updated: ${b.room}`,
                      `${bShort} · ${formatTimeRange12h(b.startTime, b.endTime)}`,
                      b.date,
                      'rooms'
            { targetDate: b.date, targetTab: 'rooms', booking: b, bookingType: 'room', category: 'room' }
                    );
                  }
                },
                  onEquipmentEvent: ({ type, booking: e }) => {
                    if (type === 'added') {
                      recordAlert(
                        'New Equipment Request',
                        `${e.itemsSummary || 'Equipment'} · ${e.location || 'Campus'}`,
                        e.date,
                        'equipment'
            {
                          targetDate: e.date,
                          targetTab: 'equipment',
                          booking: e,
                          bookingType: 'equipment',
                          category: 'equipment',
                        }
                      );
                    } else if (type === 'issued') {
                      setReadyEqIds((prev) => (prev.includes(e.id) ? prev : [...prev, e.id]));
                    } else if (type === 'cancelled') {
                      recordAlert(
                        'Equipment Request Cancelled',
                        `${e.itemsSummary || 'Equipment'} (${e.date})`,
                        e.date,
                        'equipment'
            {
                          targetDate: e.date,
                          targetTab: 'equipment',
                          booking: e,
                          bookingType: 'equipment',
                          category: 'equipment',
                        }
                      );
                    }
                  },
                    onReadinessSync: (liveByDate) => {
                      setReadyRoomsByDate((prev) => {
                        const merged = { ...prev, ...liveByDate };
                        AsyncStorage.setItem(STORAGE_READY_ROOMS, JSON.stringify(merged)).catch(() => { });
                        return merged;
                      });
                    },
                      onAcknowledgementsSync: (liveAckMap) => {
                        setAcknowledgedMap((prev) => {
                          const merged = { ...prev, ...liveAckMap };
                          AsyncStorage.setItem(STORAGE_ACK_MAP, JSON.stringify(merged)).catch(() => { });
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

    // Schedule native Android/iOS background OS notifications whenever schedule updates
    useEffect(() => {
      if (!configLoaded) return;
      syncNativeBackgroundReminders(bookings, equipmentBookings, alertsEnabled);
    }, [configLoaded, bookings, equipmentBookings, alertsEnabled]);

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

    const toggleReadyRoom = async (id) => {
      const toggleReadyRoom = async (bookingOrId) => {
        const booking = typeof bookingOrId === 'object' ? bookingOrId : bookings.find((b) => b.id === bookingOrId);
        const id = booking?.id || bookingOrId;
        if (!id) return;

        let nextIsReady = false;
        setReadyRoomsByDate((prev) => {
          const dayList = prev[selectedDate] || [];
          nextIsReady = !dayList.includes(id);
          const nextDay = nextIsReady ? [...dayList, id] : dayList.filter((x) => x !== id);
          const nextAll = { ...prev, [selectedDate]: nextDay };
          AsyncStorage.setItem(STORAGE_READY_ROOMS, JSON.stringify(nextAll)).catch(() => { });
          return nextAll;
        });
        setRoomReadyInFirestore(id, selectedDate, nextIsReady);

        const who = staffNameRef.current || 'Campus Staff';
        setRoomReadyInFirestore(id, booking?.date || selectedDate, nextIsReady, who);

        // Marking a room Ready also automatically records it as Read & Ready for management tracking!
        if (nextIsReady && booking) {
          handleMarkBookingRead(booking, 'room', true);
          recordStaffAcknowledgement({
            bookingId: booking.id,
            bookingType: 'room',
            ackType: 'room_ready',
            title: `${booking.room || 'Room'} (${shortenBuilding(booking.building)})`,
            date: booking.date || selectedDate,
            startTime: booking.startTime || '',
            endTime: booking.endTime || '',
            staffName: who,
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
            AsyncStorage.setItem(STORAGE_READY_EQ, JSON.stringify(next)).catch(() => { });
            return next;
          });

          const itemsLabel = booking.itemsSummary || 'Equipment';
          const toastEntry = {
            // Also mark as Read & Issued in Firestore staff_acknowledgements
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
            title: `Issued: ${itemsLabel}`,
            body: 'Done! Confirmation email sent automatically.',
            time: format(new Date(), 'h:mm a'),
          };
          setLiveToast(toastEntry);
          setAlertFeed((prev) => [toastEntry, ...prev].slice(0, 30));
          clearTimeout(toastTimerRef.current);
          toastTimerRef.current = setTimeout(() => setLiveToast(null), 6000);
          title: `Issued: ${booking.itemsSummary || 'Equipment'}`,
            body: 'Synced live & emailed ishan.madhuranga@scot.lk & disitha@scot.lk',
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
      await requestAlertPermission();
      setAlertsEnabled(true);
      recordAlert('Alerts Turned On', 'You will get instant alerts for new bookings & equipment.');
      recordAlert('Alerts Turned On', '30-min room & equipment reminders are active.', {
        urgent: false,
        category: 'room',
      });
    };

    const handleTestAlert = () => {
      recordAlert('Test Alert', 'Live notifications are working properly!');
      recordAlert('30-Min Reminder Preview', 'Board Room (Building 1) starts in 30 min — tap Mark as Read!', {
        targetDate: selectedDate,
        targetTab: 'rooms',
        urgent: true,
        category: 'room',
      });
    };

    const todayStr = getTodayStr();
    const yesterdayStr = format(subDays(new Date(), 1), 'yyyy-MM-dd');
    const tomorrowStr = format(addDays(new Date(), 1), 'yyyy-MM-dd');
    const isToday = selectedDate === todayStr;

    // Stacked 3-Hour Pre-Session Equipment Reminder Cards (disappear once ticked as Issued)
    // ─── 1. 30-Minute Classroom Booking Reminders (shows until staff taps Mark as Read OR Room Ready) ──
    const dueRoomReminders = useMemo(() => {
      const nowMs = now.getTime();
      const todayReady = readyRoomsByDate[todayStr] || [];
      return (bookings || [])
        .filter((b) => {
          if (!b || b.date !== todayStr) return false;
          if (todayReady.includes(b.id) || Boolean(acknowledgedMap[b.id])) return false;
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
    }, [bookings, todayStr, now, readyRoomsByDate, acknowledgedMap]);

    // ─── 2. 3-Hour Prep + 30-Min Urgent Equipment Reminders (shows until Marked Issued) ──
    const dueEquipmentReminders = useMemo(() => {
      const nowMs = now.getTime();
      return (equipmentBookings || [])
        .filter((b) => {
          if (!b || b.date !== todayStr) return false;
          if (b.issued || readyEqIds.includes(b.id)) return false;
          const startDt = parseBookingDateTime(b.date, b.startTime);
          const endDt = parseBookingDateTime(b.date, b.endTime);
          if (!startDt || !endDt) return false;
          return nowMs >= startDt.getTime() - REMINDER_WINDOW_MS && nowMs <= endDt.getTime();
          return nowMs >= startDt.getTime() - EQ_PREP_WINDOW_MS && nowMs <= endDt.getTime();
        })
        .map((b) => {
          const startDt = parseBookingDateTime(b.date, b.startTime);
          const minsUntilStart = Math.round((startDt.getTime() - nowMs) / 60000);
          return { ...b, minsUntilStart };
          const isFinal30Min = nowMs >= startDt.getTime() - EQ_URGENT_WINDOW_MS;
          return { ...b, reminderKind: 'equipment', minsUntilStart, isFinal30Min };
        })
        .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
      .sort((a, b) => a.minsUntilStart - b.minsUntilStart);
  }, [equipmentBookings, todayStr, now, readyEqIds]);

  // Fire device notification once per equipment booking when entering the 3-hour window
  // Combined Action Deck sorted by urgency
  const activeReminders = useMemo(
    () => [...dueRoomReminders, ...dueEquipmentReminders].sort((a, b) => a.minsUntilStart - b.minsUntilStart),
    [dueRoomReminders, dueEquipmentReminders]
  );

  // Fire live notifications once when each 30-min Room or 3-hr / 30-min Equipment reminder threshold is crossed
  useEffect(() => {
    if (!configLoaded || dueEquipmentReminders.length === 0) return;
    if (!configLoaded) return;
    let addedNew = false;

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
    });

    dueEquipmentReminders.forEach((rem) => {
      if (!notifiedRemindersRef.current.has(rem.id)) {
        notifiedRemindersRef.current.add(rem.id);
        const prepKey = `eq-3h-${rem.id}`;
        if (!notifiedRemindersRef.current.has(prepKey)) {
          notifiedRemindersRef.current.add(prepKey);
          addedNew = true;
          const countdown = formatCountdown(rem.minsUntilStart);
          recordAlert(
            `Equipment Needed ${countdown}`,
            `Equipment Needed ${formatCountdown(rem.minsUntilStart)}`,
            `${rem.itemsSummary || 'Equipment'} at ${rem.location || 'Campus'} (${formatTimeRange12h(rem.startTime, rem.endTime)})`,
            rem.date,
            'equipment'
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
      });

    if (addedNew) {
      AsyncStorage.setItem(
        STORAGE_NOTIFIED_REMINDERS,
        JSON.stringify({ date: todayStr, ids: Array.from(notifiedRemindersRef.current) })
      ).catch(() => { });
    }
  }, [configLoaded, dueEquipmentReminders, todayStr]);
}, [configLoaded, dueRoomReminders, dueEquipmentReminders, todayStr]);

// Plain-English Summary for the "Now & Up Next" Hero Card
// Plain-English Summary + Shift Readiness Progress Bar
const daySummary = useMemo(() => {
  const dayRooms = bookings
    .filter((b) => b.date === selectedDate)
    .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
  const dayEq = equipmentBookings.filter((e) => e.date === selectedDate);
  const pendingEq = dayEq.filter((e) => !e.issued && !readyEqIds.includes(e.id)).length;
  const dayReadyIds = readyRoomsByDate[selectedDate] || [];

  const roomsDone = dayRooms.filter((b) => dayReadyIds.includes(b.id) || Boolean(acknowledgedMap[b.id])).length;
  const eqDone = dayEq.filter((e) => e.issued || readyEqIds.includes(e.id)).length;
  const totalTasks = dayRooms.length + dayEq.length;
  const completedTasks = roomsDone + eqDone;
  const progressPct = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 100;

  const pendingEq = dayEq.length - eqDone;
  const nowMin = now.getHours() * 60 + now.getMinutes();

  let liveRooms = [];
  let liveCount = 0;
  let nextRoom = null;
  if (isToday) {
    dayRooms.forEach((b) => {
      const s = toMinutes(b.startTime);
      const e = toMinutes(b.endTime);
      if (nowMin >= s && nowMin < e) liveRooms.push(b);
      if (nowMin >= s && nowMin < e) liveCount++;
      else if (nowMin < s && !nextRoom) nextRoom = b;
    });
  } else if (dayRooms.length > 0) {
    nextRoom = dayRooms[0];
  }

  return {
    totalSessions: dayRooms.length,
    liveCount: liveRooms.length,
    liveCount,
    nextRoom,
    equipmentCount: dayEq.length,
    pendingEq,
    totalTasks,
    completedTasks,
    progressPct,
  };
}, [bookings, equipmentBookings, selectedDate, isToday, now, readyEqIds]);
  }, [bookings, equipmentBookings, selectedDate, isToday, now, readyRoomsByDate, readyEqIds, acknowledgedMap]);

const unreadAlertsCount = useMemo(
  () => alertFeed.filter((a) => !a.read).length,
  [alertFeed]
);

const shiftDate = (delta) => {
  setSelectedDate(format(addDays(parseISO(selectedDate), delta), 'yyyy-MM-dd'));
};

const isLiveConnected = syncStatus === 'firestore-live' || syncStatus === 'api-live';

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

    {/* Clean, Minimal Header — Zero Technical Clutter */}
    {/* Clean Header */}
    <View style={styles.header}>
      <TouchableOpacity
        activeOpacity={0.75}
        onPress={() => setStatusOpen(true)}
        style={styles.brandRow}
      >
        <View style={styles.logo}>
          <Ionicons name="calendar" size={19} color="#fff" />
        </View>
        <View>
          <Text style={styles.appTitle}>SCOT Schedule</Text>
          <View style={styles.livePillRow}>
            <View
              style={[
                styles.liveDot,
                { backgroundColor: isLiveConnected ? COLORS.emerald : COLORS.amber },
              ]}
            />
            <Text
              style={[
                styles.liveLabel,
                { color: isLiveConnected ? '#6ee7b7' : '#fcd34d' },
              ]}
            >
              {isLiveConnected ? 'Live' : 'Connecting…'}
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
          onPress={() => {
            setAlertsOpen(true);
            setUnreadCount(0);
          }}
          style={styles.bellBtn}
          accessibilityLabel="Alerts"
          onPress={() => setAlertsOpen(true)}
          style={[styles.bellBtn, unreadAlertsCount > 0 && styles.bellBtnActive]}
          accessibilityLabel="Alerts and Read Tracker"
        >
          <Ionicons
            name={alertsEnabled ? 'notifications-outline' : 'notifications-off-outline'}
            name={alertsEnabled ? 'notifications' : 'notifications-off-outline'}
            size={20}
            color={alertsEnabled ? '#fff' : COLORS.textMuted}
            color={unreadAlertsCount > 0 ? '#fde68a' : alertsEnabled ? '#fff' : COLORS.textMuted}
          />
          {unreadCount > 0 && (
            { unreadAlertsCount > 0 && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
                <Text style={styles.badgeText}>
                  {unreadAlertsCount > 9 ? '9+' : unreadAlertsCount}
                </Text>
              </View>
            )}
        </TouchableOpacity>
      </View>
    </View>

    {/* Main Smooth Scrollable Content with Pull-to-Refresh */}
    {/* Main Scrollable Content */}
    <ScrollView
      style={styles.body}
      contentContainerStyle={styles.bodyContent}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={handleManualRefresh}
          tintColor={COLORS.primary}
        />
      }
    >
      {/* Friendly Live Toast */}
      {/* Live Toast with Quick Mark-as-Read */}
      {liveToast && (
        <View style={styles.liveToast}>
          <Ionicons name="checkmark-circle" size={20} color={COLORS.emerald} />
          <Ionicons name="notifications-circle" size={22} color={COLORS.emerald} />
          <View style={{ flex: 1 }}>
            <Text style={styles.liveToastTitle}>{liveToast.title}</Text>
            <Text style={styles.liveToastBody}>{liveToast.body}</Text>
          </View>
          {!!liveToast.targetDate && (
            {
              liveToast.bookingId && !liveToast.read && (
                <TouchableOpacity
                  onPress={() => {
                    setSelectedDate(liveToast.targetDate);
                    if (liveToast.targetTab) setActiveTab(liveToast.targetTab);
                    handleMarkAlertRead(liveToast);
                    setLiveToast(null);
                  }}
                  style={styles.toastViewBtn}
                >
                  <Text style={styles.toastViewText}>Open</Text>
                  <Text style={styles.toastViewText}>Read ✓</Text>
                </TouchableOpacity>
              )
            }
            < TouchableOpacity onPress={() => setLiveToast(null)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <TouchableOpacity
            onPress={() => setLiveToast(null)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="close" size={18} color="#a7f3d0" />
          </TouchableOpacity>
        </View>
      )}

      {/* Stacked 3-Hour Pre-Session Equipment Reminder Banners (Each with Big Tick Button) */}
      {dueEquipmentReminders.length > 0 && (
        {/* Unified Action Deck: 30-Min Room Reminders + 3-Hr / 30-Min Equipment Reminders */ }
        {activeReminders.length > 0 && (
        <View style={styles.remindersStack}>
          <View style={styles.remindersHeader}>
            <Ionicons name="alarm" size={16} color="#fcd34d" />
            <Ionicons name="alarm" size={17} color="#fde68a" />
            <Text style={styles.remindersHeaderText}>
              Equipment Needed Soon ({dueEquipmentReminders.length})
              Action Needed Soon ({activeReminders.length})
            </Text>
          </View>
          {dueEquipmentReminders.map((rem) => {

            {
              activeReminders.map((rem) => {
                if (rem.reminderKind === 'room') {
                  const isUrgent = rem.minsUntilStart <= 10;
                  return (
                    <View
                      key={`rem-room-${rem.id}`}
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
                            ROOM · {formatCountdown(rem.minsUntilStart)}
                          </Text>
                        </View>
                        <Text style={styles.reminderTime}>
                          {formatTimeRange12h(rem.startTime, rem.endTime)}
                        </Text>
                      </View>

                      <Text style={styles.reminderItems}>
                        {rem.room} · {shortenBuilding(rem.building)}
                      </Text>
                      <Text style={styles.reminderMeta}>
                        {rem.department || rem.reason || 'Scheduled Class'}
                        {rem.seats ? ` · ${rem.seats} seats` : ''}
                      </Text>
                      {!!rem.specialRequirement && (
                        <Text style={styles.reminderNote}>Note: {rem.specialRequirement}</Text>
                      )}

                      <View style={styles.reminderActionRow}>
                        <TouchableOpacity
                          activeOpacity={0.82}
                          onPress={() => handleMarkBookingRead(rem, 'room')}
                          style={styles.reminderReadBtn}
                        >
                          <Ionicons name="checkmark-done" size={17} color="#c7d2fe" />
                          <Text style={styles.reminderReadText}>Mark as Read</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          activeOpacity={0.82}
                          onPress={() => toggleReadyRoom(rem)}
                          style={styles.reminderPrimaryBtn}
                        >
                          <Ionicons name="checkmark-circle" size={17} color="#fff" />
                          <Text style={styles.reminderPrimaryText}>Room Ready</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                }

                // Equipment Reminder Card (3-hour prep -> 30-min urgent handover)
                const isBusy = Boolean(issuingIds[rem.id]);
                const isUrgent = rem.minsUntilStart <= 30;
                const isSeen = Boolean(acknowledgedMap[rem.id]);
                const isUrgent = rem.isFinal30Min;
                return (
                  <View
                    key={rem.id}
                    key={`rem-eq-${rem.id}`}
                    style={[styles.reminderBanner, isUrgent && styles.reminderBannerUrgent]}
                  >
                    <View style={styles.reminderTopRow}>
                      <View style={[styles.reminderBadge, isUrgent && styles.reminderBadgeUrgent]}>
                        <Text style={[styles.reminderBadgeText, isUrgent && { color: '#fecaca' }]}>
                          {formatCountdown(rem.minsUntilStart)}
                          EQUIPMENT · {formatCountdown(rem.minsUntilStart)}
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

                    <TouchableOpacity
                      disabled={isBusy}
                      activeOpacity={0.82}
                      onPress={() => handleMarkEquipmentIssued(rem)}
                      style={styles.reminderTickBtn}
                    >
                      {isBusy ? (
                        <ActivityIndicator size="small" color="#fff" />
                      ) : (
                        <Ionicons name="radio-button-off" size={19} color="#fde68a" />
                      )}
                      <Text style={styles.reminderTickText}>
                        {isBusy ? 'Saving & Emailing…' : 'Tap to Mark Issued'}
                      </Text>
                    </TouchableOpacity>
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
                );
              })
            }
          </View>
      )}

      {/* Simple Error Banner (only if truly disconnected) */}
      {/* Connection Error Banner */}
      {!!syncError && (
        <View style={styles.errBanner}>
          <Text style={styles.errBannerText}>{syncError}</Text>
          <TouchableOpacity onPress={handleManualRefresh} style={styles.retryChip}>
            <Text style={styles.retryChipText}>Retry</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Friendly Quick Day Picker: Yesterday · Today · Tomorrow + Arrows */}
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

      {/* Plain-English "At a Glance" Summary Banner */}
      {/* Plain-English "At a Glance" Card + Visual Shift Readiness Progress Bar */}
      <View style={styles.glanceCard}>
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

          {daySummary.pendingEq > 0 && activeTab !== 'equipment' && (
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => setActiveTab('equipment')}
              style={styles.eqQuickPill}
            >
              <Ionicons name="construct" size={14} color="#67e8f9" />
              <Text style={styles.eqQuickText}>{daySummary.pendingEq} Gear</Text>
            </TouchableOpacity>
          {daySummary.totalTasks > 0 && (
            <View style={styles.progressWrap}>
              <View style={styles.progressHeader}>
                <Text style={styles.progressLabel}>
                  Staff Readiness ({daySummary.completedTasks} of {daySummary.totalTasks} checked)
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

        {/* Active Tab Screen */}
        {/* Active Screen */}
        {activeTab === 'rooms' && (
          <TableScreen
            bookings={bookings}
            selectedDate={selectedDate}
            isToday={isToday}
            now={now}
            readyIds={readyRoomsByDate[selectedDate] || []}
            acknowledgedMap={acknowledgedMap}
            onToggleReady={toggleReadyRoom}
            onMarkRead={handleMarkBookingRead}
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
            onMarkRead={handleMarkBookingRead}
            onMarkIssued={handleMarkEquipmentIssued}
          />
        )}
    </ScrollView>

    {/* Clean, Plain-English 3-Tab Bottom Bar */}
    {/* Plain-English 3-Tab Bottom Navigation */}
    <View style={styles.tabBar}>
      {[
        { id: 'rooms', label: 'Rooms', icon: 'business-outline', activeIcon: 'business' },
        { id: 'timeline', label: 'Timeline', icon: 'bar-chart-outline', activeIcon: 'bar-chart' },
        {
          id: 'rooms',
          label: 'Rooms',
          icon: 'business-outline',
          activeIcon: 'business',
          count: dueRoomReminders.length,
        },
        { id: 'timeline', label: 'Timeline', icon: 'bar-chart-outline', activeIcon: 'bar-chart', count: 0 },
        {
          id: 'equipment',
          label: 'Equipment',
          icon: 'construct-outline',
          activeIcon: 'construct',
          count: dueEquipmentReminders.length,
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
                size={22}
                color={active ? '#a5b4fc' : COLORS.textMuted}
              />
              {tab.count > 0 && (
                <View style={styles.tabDot}>
                  <Text style={styles.tabDotText}>{tab.count}</Text>
                </View>
              )}
            </View>
            <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{tab.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>

    {/* Friendly Modals */}
    {/* Modals */}
    <BookingDetailModal
      booking={selectedBooking}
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
