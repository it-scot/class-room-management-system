// src/components/BottomSheets.js
// Clean, friendly bottom sheets for Room Details, Download Reports, Alerts, and App Status.

import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, formatTimeRange12h } from '../theme/colors';
import {
  exportClassroomSchedulePdf,
  exportCombinedExcelSheet,
  exportEquipmentPdf,
  exportEquipmentExcelSheet,
} from '../utils/exportService';
import { verifyGanttKey } from '../services/scheduleService';
import { FIREBASE_PROJECT_ID, isFirebaseConfigured } from '../services/firebase';
import HandoverKeyTag from './HandoverKeyTag';

/* ── Room Details Modal ──────────────────────────────────────────────────── */
export const BookingDetailModal = ({ booking, isReady = false, onClose }) => {
  if (!booking) return null;
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.grabber} />
          <View style={styles.sheetHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.sheetTitle}>{booking.room}</Text>
              <Text style={styles.sheetSub}>{booking.building}</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color={COLORS.textSecondary} />
            </TouchableOpacity>
          </View>

          <HandoverKeyTag handedOver={isReady} />

          <View style={styles.gridTwo}>
            <View style={styles.infoBox}>
              <Text style={styles.infoLabel}>TIME</Text>
              <Text style={styles.infoVal}>
                {formatTimeRange12h(booking.startTime, booking.endTime)}
              </Text>
            </View>
            <View style={styles.infoBox}>
              <Text style={styles.infoLabel}>SEATS</Text>
              <Text style={styles.infoVal}>
                {booking.seats ? `${booking.seats} Seats` : 'Standard'}
              </Text>
            </View>
          </View>

          <View style={styles.infoBox}>
            <Text style={styles.infoLabel}>BOOKED FOR</Text>
            <Text style={[styles.infoVal, { color: '#6ee7b7' }]}>
              {booking.bookedFor || 'SCOT Staff'}
            </Text>
            {!!booking.department && (
              <Text style={styles.infoMuted}>Department: {booking.department}</Text>
            )}
            <Text style={styles.infoMuted}>Purpose: {booking.reason || '—'}</Text>
          </View>

          {!!booking.specialRequirement && (
            <View
              style={[
                styles.infoBox,
                { backgroundColor: COLORS.amberSoft, borderColor: 'rgba(245,158,11,0.4)' },
              ]}
            >
              <Text style={[styles.infoLabel, { color: '#fcd34d' }]}>SPECIAL REQUEST</Text>
              <Text style={{ color: '#fef3c7', fontSize: 14, marginTop: 2, lineHeight: 20 }}>
                {booking.specialRequirement}
              </Text>
            </View>
          )}

          <TouchableOpacity onPress={onClose} style={styles.doneBtn}>
            <Text style={styles.doneBtnText}>Close</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

/* ── Download Reports Modal ──────────────────────────────────────────────── */
export const DownloadsModal = ({ visible, onClose, selectedDate, bookings, equipmentBookings }) => {
  const [exportErr, setExportErr] = useState('');
  const [exportingTitle, setExportingTitle] = useState('');

  useEffect(() => {
    if (visible) {
      setExportErr('');
      setExportingTitle('');
    }
  }, [visible]);

  const actions = [
    {
      title: 'Room Schedule (PDF)',
      desc: 'Printable classroom schedule grouped by room',
      icon: 'document-text-outline',
      color: '#a5b4fc',
      bg: COLORS.primarySoft,
      run: () => exportClassroomSchedulePdf(bookings, selectedDate),
    },
    {
      title: 'Equipment Checklist (PDF)',
      desc: 'Printable list of equipment requests',
      icon: 'construct-outline',
      color: '#67e8f9',
      bg: COLORS.cyanSoft,
      run: () => exportEquipmentPdf(equipmentBookings, selectedDate),
    },
    {
      title: 'Full Daily Report (Excel)',
      desc: 'Rooms + Equipment spreadsheet (.xlsx)',
      icon: 'grid-outline',
      color: '#6ee7b7',
      bg: COLORS.emeraldSoft,
      run: () => exportCombinedExcelSheet(bookings, equipmentBookings, selectedDate),
    },
    {
      title: 'Equipment Only (Excel)',
      desc: 'Equipment spreadsheet (.xlsx)',
      icon: 'stats-chart-outline',
      color: '#fcd34d',
      bg: COLORS.amberSoft,
      run: () => exportEquipmentExcelSheet(equipmentBookings, selectedDate),
    },
  ];

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.grabber} />
          <View style={styles.sheetHeader}>
            <View>
              <Text style={styles.sheetTitle}>Download Reports</Text>
              <Text style={styles.sheetSub}>Save or share schedules for {selectedDate}</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color={COLORS.textSecondary} />
            </TouchableOpacity>
          </View>

          {!!exportErr && (
            <View style={styles.errBox}>
              <Text style={styles.errText}>{exportErr}</Text>
            </View>
          )}

          <View style={{ gap: 10 }}>
            {actions.map((a) => (
              <TouchableOpacity
                key={a.title}
                disabled={Boolean(exportingTitle)}
                activeOpacity={0.8}
                onPress={async () => {
                  setExportErr('');
                  setExportingTitle(a.title);
                  try {
                    await a.run();
                    onClose();
                  } catch (err) {
                    setExportErr(err?.message || 'Could not create file. Please try again.');
                  } finally {
                    setExportingTitle('');
                  }
                }}
                style={styles.actionRow}
              >
                <View style={[styles.actionIcon, { backgroundColor: a.bg }]}>
                  <Ionicons name={a.icon} size={22} color={a.color} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.actionTitle}>{a.title}</Text>
                  <Text style={styles.actionDesc}>{a.desc}</Text>
                </View>
                {exportingTitle === a.title ? (
                  <ActivityIndicator size="small" color={a.color} />
                ) : (
                  <Ionicons name="download-outline" size={20} color={COLORS.textMuted} />
                )}
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </View>
    </Modal>
  );
};

/* ── Innovative Staff Alerts & Read Tracker Modal ────────────────────────── */
export const NotificationsModal = ({
  visible,
  onClose,
  alertsEnabled,
  onToggleAlerts,
  onTestAlert,
  alertFeed,
            staffName = 'Campus Staff',
            onUpdateStaffName,
            onMarkAlertRead,
            onMarkAllRead,
            onOpenAlert,
}) => {
  const [tab, setTab] = useState('unread'); // 'unread' | 'all'
            const [editingName, setEditingName] = useState(false);
            const [nameDraft, setNameDraft] = useState(staffName);

  useEffect(() => {
    if (visible) {
              setNameDraft(staffName);
            setEditingName(false);
    }
  }, [visible, staffName]);

  const unreadList = (alertFeed || []).filter((a) => !a.read);
            const visibleFeed = tab === 'unread' ? unreadList : (alertFeed || []);

  const saveName = () => {
    const cleaned = String(nameDraft || '').trim() || 'Campus Staff';
            onUpdateStaffName?.(cleaned);
            setEditingName(false);
  };

            return (
            <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
              <View style={styles.backdrop}>
                <View style={[styles.sheet, { maxHeight: '86%' }]}>
                  <View style={styles.grabber} />
                  <View style={styles.sheetHeader}>
                    <View>
                      <Text style={styles.sheetTitle}>Alerts & Read Tracker</Text>
                      <Text style={styles.sheetSub}>
                        30-min room & equipment reminders · Tracked live
                      </Text>
                    </View>
                    <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
                      <Ionicons name="close" size={20} color={COLORS.textSecondary} />
                    </TouchableOpacity>
                  </View>

          {/* Optional 1-Tap Staff Identity Badge (Zero Login — helps supervisors see who marked read!) */}
          <View style={styles.staffIdCard}>
            {editingName ? (
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                <TextInput
                  value={nameDraft}
                  onChangeText={setNameDraft}
                  placeholder="Your name (e.g. Kamal - Support)"
                  placeholderTextColor={COLORS.textMuted}
                  style={[styles.input, { flex: 1, paddingVertical: 9 }]}
                  autoFocus
                  onSubmitEditing={saveName}
                />
                <TouchableOpacity onPress={saveName} style={styles.staffSaveBtn}>
                  <Text style={styles.staffSaveText}>Save</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setEditingName(true)}
                style={styles.staffIdRow}
              >
                <View style={styles.staffAvatar}>
                  <Ionicons name="person" size={15} color="#a5b4fc" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.staffIdLabel}>ON DUTY (FOR READ TRACKING)</Text>
                  <Text style={styles.staffIdValue}>{staffName}</Text>
                </View>
                <Text style={styles.staffEditLink}>Change</Text>
              </TouchableOpacity>
            )}
          </View>

          {/* Alert Sound/Push Controls */}
          <View style={styles.notifControl}>
            <Text style={styles.notifLabel}>
              {alertsEnabled ? 'Alerts are ON' : 'Alerts are Muted'}
            </Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {alertsEnabled && (
                <TouchableOpacity onPress={onTestAlert} style={styles.testBtn}>
                  <Text style={styles.testBtnText}>Test Sound</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                onPress={onToggleAlerts}
                style={[styles.togglePill, alertsEnabled && styles.togglePillOn]}
              >
                <Text style={styles.togglePillText}>{alertsEnabled ? 'Mute' : 'Turn On'}</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Filter Tabs (Unread vs All) + Mark All Read */}
          <View style={styles.inboxBar}>
            <View style={styles.inboxTabs}>
              <TouchableOpacity
                onPress={() => setTab('unread')}
                style={[styles.inboxTab, tab === 'unread' && styles.inboxTabActive]}
              >
                <Text style={[styles.inboxTabText, tab === 'unread' && styles.inboxTabTextActive]}>
                  Unread ({unreadList.length})
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setTab('all')}
                style={[styles.inboxTab, tab === 'all' && styles.inboxTabActive]}
              >
                <Text style={[styles.inboxTabText, tab === 'all' && styles.inboxTabTextActive]}>
                  All ({(alertFeed || []).length})
                </Text>
              </TouchableOpacity>
            </View>

            {unreadList.length > 0 && (
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={onMarkAllRead}
                style={styles.markAllBtn}
              >
                <Ionicons name="checkmark-done" size={15} color="#6ee7b7" />
                <Text style={styles.markAllText}>Mark All Read</Text>
              </TouchableOpacity>
            )}
          </View>

          {/* Alert List */}
          <ScrollView style={{ maxHeight: 290 }} contentContainerStyle={{ gap: 9 }}>
            {visibleFeed.length === 0 ? (
              <View style={{ alignItems: 'center', paddingVertical: 26, gap: 6 }}>
                <Ionicons name="checkmark-done-circle-outline" size={32} color={COLORS.emerald} />
                <Text style={styles.emptyFeedTitle}>
                  {tab === 'unread' ? 'All caught up!' : 'No alerts yet'}
                </Text>
                <Text style={styles.emptyFeed}>
                  {tab === 'unread'
                    ? 'Every booking reminder has been marked as read.'
                    : '30-min room alerts and equipment reminders will appear here automatically.'}
                </Text>
              </View>
            ) : (
              visibleFeed.map((a) => {
                const isEq = a.category === 'equipment' || a.targetTab === 'equipment';
                const isUrgent = Boolean(a.urgent);
                return (
                  <View
                    key={a.id}
                    style={[
                      styles.feedItem,
                      !a.read && styles.feedItemUnread,
                      !a.read && isUrgent && styles.feedItemUrgent,
                    ]}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
                      <View
                        style={[
                          styles.feedIcon,
                          {
                            backgroundColor: isUrgent
                              ? COLORS.amberSoft
                              : isEq
                              ? COLORS.cyanSoft
                              : COLORS.primarySoft,
                          },
                        ]}
                      >
                        <Ionicons
                          name={isEq ? 'construct' : isUrgent ? 'alarm' : 'calendar'}
                          size={16}
                          color={isUrgent ? '#fcd34d' : isEq ? '#67e8f9' : '#a5b4fc'}
                        />
                      </View>
                      <View style={{ flex: 1, gap: 2 }}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 6 }}>
                          <Text style={styles.feedTitle}>{a.title}</Text>
                          <Text style={styles.feedTime}>{a.time}</Text>
                        </View>
                        <Text style={styles.feedBody}>{a.body}</Text>
                      </View>
                    </View>

                    <View style={styles.feedActions}>
                      {a.read ? (
                        <View style={styles.readDonePill}>
                          <Ionicons name="checkmark-done" size={14} color="#6ee7b7" />
                          <Text style={styles.readDoneText}>
                            Read{a.readAt ? ` at ${a.readAt}` : ''}
                            {a.readBy ? ` · ${a.readBy}` : ''}
                          </Text>
                        </View>
                      ) : (
                        <TouchableOpacity
                          activeOpacity={0.8}
                          onPress={() => onMarkAlertRead?.(a)}
                          style={styles.markReadItemBtn}
                        >
                          <Ionicons name="checkmark-done" size={15} color="#fff" />
                          <Text style={styles.markReadItemText}>Mark as Read</Text>
                        </TouchableOpacity>
                      )}

                      {!!a.targetDate && (
                        <TouchableOpacity
                          activeOpacity={0.8}
                          onPress={() => {
                            onOpenAlert?.(a);
                            onClose();
                          }}
                          style={styles.openItemBtn}
                        >
                          <Text style={styles.openItemText}>View</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                );
              })
            )}
          </ScrollView>
        </View>
      </View>
            </Modal>
            );
};

            /* ── App Status & Connection Modal (Plain English, Admin Settings Tucked Away) ── */
            export const LiveDatabaseModal = ({
              visible,
              onClose,
              connectionMode,
              syncStatus,
              lastSyncedAt,
              roomsCount = 0,
              equipmentCount = 0,
              onReconnect,
              portalUrl,
              apiKey,
              onSave,
}) => {
  const [showAdvanced, setShowAdvanced] = useState(false);
            const [urlInput, setUrlInput] = useState(portalUrl);
            const [keyInput, setKeyInput] = useState(apiKey);
            const [busy, setBusy] = useState(false);
            const [err, setErr] = useState('');

  useEffect(() => {
    if (visible) {
      setUrlInput(portalUrl);
      setKeyInput(apiKey);
      setErr('');
      setShowAdvanced(syncStatus === 'preview' || syncStatus === 'reconnecting');
    }
  }, [visible, portalUrl, apiKey, syncStatus]);

  const handleSave = async () => {
              setErr('');
            if (!keyInput.trim()) {
              onSave({ portalUrl: urlInput.trim(), apiKey: '' });
            onClose();
            return;
    }
            setBusy(true);
            try {
      const res = await verifyGanttKey(urlInput, keyInput);
            onSave({
              portalUrl: urlInput.trim().replace(/\/+$/, ''),
            apiKey: keyInput.trim(),
            buildings: res.buildings,
      });
            onClose();
    } catch (e) {
              setErr(e.message || 'Could not verify server connection.');
    } finally {
              setBusy(false);
    }
  };

            const isDirectDb = connectionMode === 'firestore' && syncStatus === 'firestore-live';
            const isPreview = syncStatus === 'preview';

            return (
            <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
              <View style={styles.backdrop}>
                <View style={[styles.sheet, { maxHeight: '85%' }]}>
                  <View style={styles.grabber} />
                  <View style={styles.sheetHeader}>
                    <View>
                      <Text style={styles.sheetTitle}>Live Connection</Text>
                      <Text style={styles.sheetSub}>Automatic real-time schedule updates</Text>
                    </View>
                    <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
                      <Ionicons name="close" size={20} color={COLORS.textSecondary} />
                    </TouchableOpacity>
                  </View>

                  <ScrollView contentContainerStyle={{ gap: 12 }}>
                    <View
                      style={[
                        styles.dbStatusCard,
                        isDirectDb || syncStatus === 'api-live' ? styles.dbStatusCardLive : styles.dbStatusCardFallback,
                      ]}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <Ionicons
                          name={isDirectDb || syncStatus === 'api-live' ? 'checkmark-circle' : isPreview ? 'alert-circle' : 'sync-circle'}
                          size={22}
                          color={isDirectDb || syncStatus === 'api-live' ? COLORS.emerald : COLORS.amber}
                        />
                        <Text style={styles.dbStatusTitle}>
                          {isDirectDb
                            ? 'Connected Live to Database'
                            : syncStatus === 'api-live'
                              ? 'Connected Live (Portal API)'
                              : isPreview
                                ? 'Preview Mode (Not Connected)'
                                : syncStatus === 'reconnecting'
                                  ? 'Connection Failed — Retrying…'
                                  : 'Connecting…'}
                        </Text>
                      </View>
                      <Text style={styles.dbStatusDesc}>
                        {isDirectDb
                          ? 'Everything updates automatically as soon as someone books or cancels a room or equipment.'
                          : syncStatus === 'api-live'
                            ? 'Connected via Portal API. Deploy Firestore rules & set Firebase env vars for <150ms direct push.'
                            : isPreview
                              ? 'No Firebase config or Gantt API Key is configured yet. Enter your Portal URL & Gantt API Key below (from Admin Panel → Gantt API Key), or add EXPO_PUBLIC_FIREBASE_* to gantt-mobile-app/.env.'
                              : 'Trying to reach the live database / portal server. Check that your server is running and API key is valid.'}
                      </Text>
                    </View>

                    {/* Email Server Key Warning when Firestore is live but API Key is missing */}
                    {isDirectDb && !String(apiKey || '').trim() && (
                      <View style={styles.errBox}>
                        <Text style={styles.errText}>
                          ⚠️ Automated Manager Emails are OFF because Server Key (Gantt API Key) is empty. Open IT & Admin Settings below and paste your Gantt API Key from the Web Admin Panel so Mark Done / Issued / Read sends emails.
                        </Text>
                      </View>
                    )}

                    <View style={styles.gridTwo}>
                      <View style={styles.infoBox}>
                        <Text style={styles.infoLabel}>LOADED SCHEDULE</Text>
                        <Text style={styles.infoVal}>
                          {roomsCount} Rooms · {equipmentCount} Gear
                        </Text>
                      </View>
                      <View style={styles.infoBox}>
                        <Text style={styles.infoLabel}>LAST UPDATED</Text>
                        <Text style={[styles.infoVal, { color: '#6ee7b7' }]}>
                          {lastSyncedAt ? lastSyncedAt.toLocaleTimeString() : 'Just now'}
                        </Text>
                      </View>
                    </View>

                    <TouchableOpacity
                      onPress={() => {
                        onReconnect?.();
                        onClose();
                      }}
                      style={styles.saveBtn}
                    >
                      <Text style={styles.saveBtnText}>Refresh Now</Text>
                    </TouchableOpacity>

                    {/* Tucked away for IT / Admin only */}
                    <TouchableOpacity
                      onPress={() => setShowAdvanced((v) => !v)}
                      style={styles.advancedToggle}
                    >
                      <Text style={styles.advancedToggleText}>
                        IT & Admin Settings ({isFirebaseConfigured ? FIREBASE_PROJECT_ID : 'Offline'})
                      </Text>
                      <Ionicons
                        name={showAdvanced ? 'chevron-up' : 'chevron-down'}
                        size={16}
                        color={COLORS.textMuted}
                      />
                    </TouchableOpacity>

                    {showAdvanced && (
                      <View style={{ gap: 10 }}>
                        {!!err && (
                          <View style={styles.errBox}>
                            <Text style={styles.errText}>{err}</Text>
                          </View>
                        )}
                        <View>
                          <Text style={styles.inputLabel}>EMAIL SERVER URL</Text>
                          <TextInput
                            value={urlInput}
                            onChangeText={setUrlInput}
                            placeholder="https://class-room-management-system.vercel.app"
                            placeholderTextColor={COLORS.textMuted}
                            autoCapitalize="none"
                            style={styles.input}
                          />
                        </View>
                        <View>
                          <Text style={styles.inputLabel}>SERVER KEY</Text>
                          <TextInput
                            value={keyInput}
                            onChangeText={setKeyInput}
                            placeholder="scot_gantt_..."
                            placeholderTextColor={COLORS.textMuted}
                            autoCapitalize="none"
                            secureTextEntry
                            style={styles.input}
                          />
                        </View>
                        <TouchableOpacity
                          disabled={busy}
                          onPress={handleSave}
                          style={[styles.saveBtn, { backgroundColor: COLORS.surfaceElevated }]}
                        >
                          {busy ? (
                            <ActivityIndicator color="#fff" size="small" />
                          ) : (
                            <Text style={styles.saveBtnText}>Save IT Settings</Text>
                          )}
                        </TouchableOpacity>
                      </View>
                    )}
                  </ScrollView>
                </View>
              </View>
            </Modal>
            );
};

            export const ApiKeySettingsModal = LiveDatabaseModal;

            const styles = StyleSheet.create({
              backdrop: {
              flex: 1,
            backgroundColor: 'rgba(0,0,0,0.72)',
            justifyContent: 'flex-end',
  },
            sheet: {
              backgroundColor: COLORS.surface,
            borderTopLeftRadius: 28,
            borderTopRightRadius: 28,
            borderTopWidth: 1,
            borderColor: COLORS.borderStrong,
            paddingHorizontal: 20,
            paddingBottom: 24,
            paddingTop: 12,
            gap: 14,
  },
            grabber: {
              width: 40,
            height: 4,
            borderRadius: 2,
            backgroundColor: 'rgba(255,255,255,0.2)',
            alignSelf: 'center',
            marginBottom: 4,
  },
            sheetHeader: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 },
            sheetTitle: {color: '#fff', fontSize: 19, fontWeight: '800' },
            sheetSub: {color: COLORS.textSecondary, fontSize: 13, marginTop: 2 },
            closeBtn: {
              width: 38,
            height: 38,
            borderRadius: 12,
            backgroundColor: 'rgba(255,255,255,0.08)',
            alignItems: 'center',
            justifyContent: 'center',
  },
            gridTwo: {flexDirection: 'row', gap: 10 },
            infoBox: {
              flex: 1,
            backgroundColor: COLORS.bg,
            borderRadius: 14,
            borderWidth: 1,
            borderColor: COLORS.border,
            padding: 13,
            gap: 4,
  },
            infoLabel: {color: COLORS.textMuted, fontSize: 10.5, fontWeight: '800', letterSpacing: 0.7 },
            infoVal: {color: '#fff', fontSize: 15, fontWeight: '800' },
            infoMuted: {color: COLORS.textSecondary, fontSize: 13, marginTop: 2 },
            doneBtn: {
              backgroundColor: COLORS.surfaceElevated,
            borderRadius: 14,
            paddingVertical: 13,
            alignItems: 'center',
            borderWidth: 1,
            borderColor: COLORS.borderStrong,
  },
            doneBtnText: {color: '#fff', fontSize: 14, fontWeight: '800' },
            actionRow: {
              flexDirection: 'row',
            alignItems: 'center',
            gap: 13,
            backgroundColor: COLORS.bg,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: COLORS.border,
            padding: 14,
  },
            actionIcon: {
              width: 44,
            height: 44,
            borderRadius: 13,
            alignItems: 'center',
            justifyContent: 'center',
  },
            actionTitle: {color: '#fff', fontSize: 14.5, fontWeight: '800' },
            actionDesc: {color: COLORS.textSecondary, fontSize: 12.5, marginTop: 2 },
            notifControl: {
              flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: COLORS.bg,
            borderRadius: 14,
            borderWidth: 1,
            borderColor: COLORS.border,
            padding: 14,
  },
            notifLabel: {color: '#fff', fontSize: 14.5, fontWeight: '800' },
            testBtn: {
              paddingHorizontal: 12,
            paddingVertical: 8,
            borderRadius: 10,
            backgroundColor: 'rgba(255,255,255,0.08)',
  },
            testBtnText: {color: '#fcd34d', fontSize: 12.5, fontWeight: '800' },
            togglePill: {
              paddingHorizontal: 14,
            paddingVertical: 8,
            borderRadius: 10,
            backgroundColor: 'rgba(255,255,255,0.12)',
  },
            togglePillOn: {backgroundColor: COLORS.emeraldDark },
            togglePillText: {color: '#fff', fontSize: 12.5, fontWeight: '800' },
              emptyFeedTitle: {color: '#fff', fontSize: 15, fontWeight: '800' },
            emptyFeed: {color: COLORS.textSecondary, fontSize: 13, textAlign: 'center', lineHeight: 19 },
            staffIdCard: {
              backgroundColor: COLORS.bg,
            borderRadius: 14,
            borderWidth: 1,
            borderColor: COLORS.border,
            padding: 11,
  },
            staffIdRow: {flexDirection: 'row', alignItems: 'center', gap: 10 },
            staffAvatar: {
              width: 34,
            height: 34,
            borderRadius: 11,
            backgroundColor: COLORS.primarySoft,
            alignItems: 'center',
            justifyContent: 'center',
  },
            staffIdLabel: {color: COLORS.textMuted, fontSize: 9.5, fontWeight: '800', letterSpacing: 0.6 },
            staffIdValue: {color: '#fff', fontSize: 14, fontWeight: '800' },
            staffEditLink: {color: '#a5b4fc', fontSize: 12.5, fontWeight: '800' },
            staffSaveBtn: {
              backgroundColor: COLORS.primaryDark,
            paddingHorizontal: 14,
            paddingVertical: 10,
            borderRadius: 11,
  },
            staffSaveText: {color: '#fff', fontSize: 13, fontWeight: '800' },
            inboxBar: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
            inboxTabs: {
              flexDirection: 'row',
            backgroundColor: COLORS.bg,
            borderRadius: 11,
            padding: 3,
            gap: 3,
            borderWidth: 1,
            borderColor: COLORS.border,
  },
            inboxTab: {paddingHorizontal: 11, paddingVertical: 6, borderRadius: 8 },
            inboxTabActive: {backgroundColor: COLORS.primaryDark },
            inboxTabText: {color: COLORS.textMuted, fontSize: 12, fontWeight: '700' },
            inboxTabTextActive: {color: '#fff' },
            markAllBtn: {
              flexDirection: 'row',
            alignItems: 'center',
            gap: 5,
            paddingHorizontal: 10,
            paddingVertical: 7,
            borderRadius: 10,
            backgroundColor: COLORS.emeraldSoft,
            borderWidth: 1,
            borderColor: 'rgba(16,185,129,0.35)',
  },
            markAllText: {color: '#6ee7b7', fontSize: 12, fontWeight: '800' },
            feedItem: {
              backgroundColor: COLORS.bg,
            borderRadius: 15,
            borderWidth: 1,
            borderColor: COLORS.border,
            padding: 13,
            gap: 10,
  },
            feedItemUnread: {
              borderColor: 'rgba(99,102,241,0.45)',
            backgroundColor: 'rgba(99,102,241,0.08)',
  },
            feedItemUrgent: {
              borderColor: 'rgba(245,158,11,0.5)',
            backgroundColor: 'rgba(245,158,11,0.09)',
  },
            feedIcon: {
              width: 32,
            height: 32,
            borderRadius: 10,
            alignItems: 'center',
            justifyContent: 'center',
  },
            feedActions: {
              flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            paddingTop: 2,
  },
            markReadItemBtn: {
              flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            backgroundColor: COLORS.primaryDark,
            paddingHorizontal: 12,
            paddingVertical: 8,
            borderRadius: 10,
  },
            markReadItemText: {color: '#fff', fontSize: 12.5, fontWeight: '800' },
            readDonePill: {
              flexDirection: 'row',
            alignItems: 'center',
            gap: 5,
            backgroundColor: COLORS.emeraldSoft,
            paddingHorizontal: 10,
            paddingVertical: 6,
            borderRadius: 9,
  },
            readDoneText: {color: '#6ee7b7', fontSize: 11.5, fontWeight: '700' },
            openItemBtn: {
              paddingHorizontal: 11,
            paddingVertical: 7,
            borderRadius: 9,
            backgroundColor: 'rgba(255,255,255,0.07)',
  },
            openItemText: {color: COLORS.textSecondary, fontSize: 12, fontWeight: '700' },
            feedTitle: {color: '#fff', fontSize: 13.5, fontWeight: '800', flex: 1 },
            feedTime: {color: COLORS.textMuted, fontSize: 11 },
            feedBody: {color: COLORS.textSecondary, fontSize: 13, lineHeight: 18 },
            inputLabel: {color: COLORS.textSecondary, fontSize: 11, fontWeight: '700', marginBottom: 6 },
            input: {
              backgroundColor: COLORS.bg,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: COLORS.border,
            paddingHorizontal: 13,
            paddingVertical: 12,
            color: '#fff',
            fontSize: 13.5,
  },
            saveBtn: {
              backgroundColor: COLORS.primaryDark,
            borderRadius: 14,
            paddingVertical: 14,
            alignItems: 'center',
  },
            saveBtnText: {color: '#fff', fontSize: 14.5, fontWeight: '800' },
            errBox: {
              backgroundColor: COLORS.redSoft,
            borderRadius: 12,
            padding: 11,
  },
            errText: {color: '#fecaca', fontSize: 13 },
            dbStatusCard: {
              borderRadius: 16,
            borderWidth: 1,
            padding: 14,
            gap: 6,
  },
            dbStatusCardLive: {
              backgroundColor: 'rgba(16,185,129,0.12)',
            borderColor: 'rgba(52,211,153,0.45)',
  },
            dbStatusCardFallback: {
              backgroundColor: COLORS.amberSoft,
            borderColor: 'rgba(245,158,11,0.4)',
  },
            dbStatusTitle: {color: '#fff', fontSize: 15, fontWeight: '800', flex: 1 },
            dbStatusDesc: {color: COLORS.textSecondary, fontSize: 13, lineHeight: 19 },
            advancedToggle: {
              flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingVertical: 12,
            paddingHorizontal: 4,
            borderTopWidth: 1,
            borderColor: COLORS.border,
  },
            advancedToggleText: {color: COLORS.textMuted, fontSize: 12.5, fontWeight: '700' },
});
