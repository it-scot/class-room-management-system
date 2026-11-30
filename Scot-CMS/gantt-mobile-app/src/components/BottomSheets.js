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

/* ── Room Details Modal ──────────────────────────────────────────────────── */
export const BookingDetailModal = ({ booking, onClose }) => {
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

/* ── Notifications Modal ─────────────────────────────────────────────────── */
export const NotificationsModal = ({
  visible,
  onClose,
  alertsEnabled,
  onToggleAlerts,
  onTestAlert,
  alertFeed,
}) => (
  <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
    <View style={styles.backdrop}>
      <View style={[styles.sheet, { maxHeight: '80%' }]}>
        <View style={styles.grabber} />
        <View style={styles.sheetHeader}>
          <View>
            <Text style={styles.sheetTitle}>Alerts & Reminders</Text>
            <Text style={styles.sheetSub}>Instant alerts when bookings change</Text>
          </View>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
            <Ionicons name="close" size={20} color={COLORS.textSecondary} />
          </TouchableOpacity>
        </View>

        <View style={styles.notifControl}>
          <Text style={styles.notifLabel}>
            {alertsEnabled ? 'Alerts are ON' : 'Alerts are Muted'}
          </Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {alertsEnabled && (
              <TouchableOpacity onPress={onTestAlert} style={styles.testBtn}>
                <Text style={styles.testBtnText}>Test</Text>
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

        <ScrollView style={{ maxHeight: 300 }} contentContainerStyle={{ gap: 9 }}>
          {alertFeed.length === 0 ? (
            <Text style={styles.emptyFeed}>
              No alerts yet. New bookings and 3-hour equipment reminders will show up here automatically.
            </Text>
          ) : (
            alertFeed.map((a) => (
              <View key={a.id} style={styles.feedItem}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <Text style={styles.feedTitle}>{a.title}</Text>
                  <Text style={styles.feedTime}>{a.time}</Text>
                </View>
                <Text style={styles.feedBody}>{a.body}</Text>
              </View>
            ))
          )}
        </ScrollView>
      </View>
    </View>
  </Modal>
);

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
      setShowAdvanced(false);
    }
  }, [visible, portalUrl, apiKey]);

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

  const isDirectDb = connectionMode === 'firestore';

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
                isDirectDb ? styles.dbStatusCardLive : styles.dbStatusCardFallback,
              ]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons
                  name={isDirectDb ? 'checkmark-circle' : 'sync-circle'}
                  size={22}
                  color={isDirectDb ? COLORS.emerald : COLORS.amber}
                />
                <Text style={styles.dbStatusTitle}>
                  {isDirectDb
                    ? 'Connected Live to Database'
                    : syncStatus === 'api-live'
                    ? 'Connected Live (Backup Mode)'
                    : 'Connecting…'}
                </Text>
              </View>
              <Text style={styles.dbStatusDesc}>
                {isDirectDb
                  ? 'Everything updates automatically as soon as someone books or cancels a room or equipment.'
                  : 'Schedules are updating automatically. Ask IT to deploy Firestore rules for instant push mode.'}
              </Text>
            </View>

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
  sheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 },
  sheetTitle: { color: '#fff', fontSize: 19, fontWeight: '800' },
  sheetSub: { color: COLORS.textSecondary, fontSize: 13, marginTop: 2 },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridTwo: { flexDirection: 'row', gap: 10 },
  infoBox: {
    flex: 1,
    backgroundColor: COLORS.bg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 13,
    gap: 4,
  },
  infoLabel: { color: COLORS.textMuted, fontSize: 10.5, fontWeight: '800', letterSpacing: 0.7 },
  infoVal: { color: '#fff', fontSize: 15, fontWeight: '800' },
  infoMuted: { color: COLORS.textSecondary, fontSize: 13, marginTop: 2 },
  doneBtn: {
    backgroundColor: COLORS.surfaceElevated,
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  doneBtnText: { color: '#fff', fontSize: 14, fontWeight: '800' },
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
  actionTitle: { color: '#fff', fontSize: 14.5, fontWeight: '800' },
  actionDesc: { color: COLORS.textSecondary, fontSize: 12.5, marginTop: 2 },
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
  notifLabel: { color: '#fff', fontSize: 14.5, fontWeight: '800' },
  testBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  testBtnText: { color: '#fcd34d', fontSize: 12.5, fontWeight: '800' },
  togglePill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  togglePillOn: { backgroundColor: COLORS.emeraldDark },
  togglePillText: { color: '#fff', fontSize: 12.5, fontWeight: '800' },
  emptyFeed: { color: COLORS.textSecondary, fontSize: 13.5, textAlign: 'center', paddingVertical: 24, lineHeight: 20 },
  feedItem: {
    backgroundColor: COLORS.bg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 13,
    gap: 4,
  },
  feedTitle: { color: '#fff', fontSize: 13.5, fontWeight: '800', flex: 1 },
  feedTime: { color: COLORS.textMuted, fontSize: 11 },
  feedBody: { color: COLORS.textSecondary, fontSize: 13, lineHeight: 18 },
  inputLabel: { color: COLORS.textSecondary, fontSize: 11, fontWeight: '700', marginBottom: 6 },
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
  saveBtnText: { color: '#fff', fontSize: 14.5, fontWeight: '800' },
  errBox: {
    backgroundColor: COLORS.redSoft,
    borderRadius: 12,
    padding: 11,
  },
  errText: { color: '#fecaca', fontSize: 13 },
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
  dbStatusTitle: { color: '#fff', fontSize: 15, fontWeight: '800', flex: 1 },
  dbStatusDesc: { color: COLORS.textSecondary, fontSize: 13, lineHeight: 19 },
  advancedToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 4,
    borderTopWidth: 1,
    borderColor: COLORS.border,
  },
  advancedToggleText: { color: COLORS.textMuted, fontSize: 12.5, fontWeight: '700' },
});
