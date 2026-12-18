// src/screens/GeneratorScreen.js
// Dedicated live Generator Bookings screen showing every generator booking one by one
// in chronological order, synced in real time with Firebase Firestore (<150ms).

import React, { useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { format, parseISO } from 'date-fns';
import { COLORS, formatTimeRange12h } from '../theme/colors';
import AutoReadTracker from '../components/AutoReadTracker';
import {
  exportEquipmentPdf,
  exportEquipmentExcelSheet,
} from '../utils/exportService';

export const isGeneratorBookingItem = (booking) => {
  if (!booking) return false;
  if (
    Array.isArray(booking.items) &&
    booking.items.some((it) => {
      const id = String(it?.id || '').trim().toLowerCase();
      const name = String(it?.name || '').trim().toLowerCase();
      return id === 'generator' || name.includes('generator');
    })
  ) {
    return true;
  }
  return String(booking.itemsSummary || '').toLowerCase().includes('generator');
};

const formatFriendlyDate = (dateStr, todayStr) => {
  if (!dateStr) return 'Unspecified Date';
  if (dateStr === todayStr) return 'Today';
  try {
    return format(parseISO(dateStr), 'EEE, dd MMM yyyy');
  } catch {
    return dateStr;
  }
};

const formatAckTime = (isoStr) => {
  if (!isoStr) return '';
  try {
    return format(parseISO(isoStr), 'h:mm a');
  } catch {
    return '';
  }
};

const parseBookingStart = (dateStr, timeStr) => {
  if (typeof dateStr !== 'string' || typeof timeStr !== 'string') return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  if (!y || !m || !d || isNaN(hh) || isNaN(mm)) return null;
  return new Date(y, m - 1, d, hh, mm, 0, 0);
};

const getScheduleStatusBadge = (b, now, todayStr, isIssued) => {
  if (isIssued) {
    return { label: 'READY / ISSUED', bg: COLORS.emeraldSoft, border: 'rgba(16,185,129,0.45)', color: '#6ee7b7' };
  }
  const startDt = parseBookingStart(b.date, b.startTime);
  const endDt = parseBookingStart(b.date, b.endTime);
  if (startDt && endDt && now >= startDt && now < endDt) {
    return { label: 'RUNNING NOW', bg: 'rgba(245,158,11,0.22)', border: 'rgba(251,191,36,0.65)', color: '#fde68a' };
  }
  if (b.date === todayStr && startDt && now < startDt) {
    const mins = Math.ceil((startDt.getTime() - now.getTime()) / 60000);
    const hrs = Math.floor(mins / 60);
    const rem = mins % 60;
    const countdown = hrs > 0 ? (rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`) : `${mins}m`;
    return { label: `TODAY · IN ${countdown}`, bg: 'rgba(245,158,11,0.18)', border: 'rgba(251,191,36,0.55)', color: '#fcd34d' };
  }
  if (endDt && now >= endDt) {
    return { label: 'COMPLETED', bg: 'rgba(148,163,184,0.14)', border: 'rgba(148,163,184,0.3)', color: '#cbd5e1' };
  }
  return { label: 'UPCOMING', bg: 'rgba(99,102,241,0.18)', border: 'rgba(129,140,248,0.45)', color: '#c7d2fe' };
};

const GeneratorScreen = ({
  equipmentBookings = [],
  todayStr,
  now,
  isLiveConnected = false,
  readyEqIds = [],
  acknowledgedMap = {},
  issuingIds = {},
  recentLiveIds = [],
  scrollTick = 0,
  scrollViewport = null,
  onMarkRead,
  onAutoRead,
  onMarkIssued,
  onLoadAllHistory,
  loadingHistory = false,
}) => {
  const [scope, setScope] = useState('upcoming'); // 'upcoming' | 'today' | 'all'
  const [exportErr, setExportErr] = useState('');

  const allGeneratorBookings = useMemo(() => {
    return (equipmentBookings || [])
      .filter(isGeneratorBookingItem)
      .sort((a, b) =>
        `${a.date || ''} ${a.startTime || ''}`.localeCompare(`${b.date || ''} ${b.startTime || ''}`)
      );
  }, [equipmentBookings]);

  const stats = useMemo(() => {
    const upcoming = allGeneratorBookings.filter((b) => b.date >= todayStr);
    const today = allGeneratorBookings.filter((b) => b.date === todayStr);
    const done = upcoming.filter((b) => Boolean(b.issued) || readyEqIds.includes(b.id));
    return {
      upcomingCount: upcoming.length,
      todayCount: today.length,
      doneCount: done.length,
      totalCount: allGeneratorBookings.length,
    };
  }, [allGeneratorBookings, todayStr, readyEqIds]);

  const filtered = useMemo(() => {
    if (scope === 'today') return allGeneratorBookings.filter((b) => b.date === todayStr);
    if (scope === 'upcoming') return allGeneratorBookings.filter((b) => b.date >= todayStr);
    return [...allGeneratorBookings].reverse(); // 'all': newest/latest first for easy history scan
  }, [allGeneratorBookings, scope, todayStr]);

  const handleSelectScope = (nextScope) => {
    setScope(nextScope);
    if (nextScope === 'all') {
      onLoadAllHistory?.();
    }
  };

  const handleSafeExport = async (fn) => {
    setExportErr('');
    try {
      await fn();
    } catch (err) {
      setExportErr(err?.message || 'Could not create Generator report right now.');
    }
  };

  const scopeLabel =
    scope === 'today' ? `Generator_${todayStr}` : scope === 'upcoming' ? 'Generator_Upcoming' : 'Generator_All';

  return (
    <View style={styles.container}>
      {/* Live Generator Hero Banner */}
      <View style={styles.heroCard}>
        <View style={styles.heroTopRow}>
          <View style={styles.heroTitleRow}>
            <View style={styles.heroIconBadge}>
              <Ionicons name="flash" size={20} color="#fbbf24" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.heroTitle}>Generator Bookings</Text>
              <Text style={styles.heroSubtitle}>
                Live power schedule · auto-updates when booked
              </Text>
            </View>
          </View>

          <View style={[styles.liveChip, isLiveConnected && styles.liveChipActive]}>
            <View
              style={[
                styles.liveChipDot,
                { backgroundColor: isLiveConnected ? COLORS.emerald : COLORS.amber },
              ]}
            />
            <Text style={[styles.liveChipText, isLiveConnected && styles.liveChipTextActive]}>
              {isLiveConnected ? 'LIVE DB' : 'SYNCING'}
            </Text>
          </View>
        </View>

        {/* 3 Compact Metric Pills */}
        <View style={styles.statsRow}>
          <View style={styles.statBox}>
            <Text style={styles.statVal}>{stats.upcomingCount}</Text>
            <Text style={styles.statLabel}>Upcoming</Text>
          </View>
          <View style={[styles.statBox, stats.todayCount > 0 && styles.statBoxAmber]}>
            <Text style={[styles.statVal, stats.todayCount > 0 && { color: '#fde68a' }]}>
              {stats.todayCount}
            </Text>
            <Text style={styles.statLabel}>Today</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={[styles.statVal, { color: '#6ee7b7' }]}>{stats.doneCount}</Text>
            <Text style={styles.statLabel}>Issued / Done</Text>
          </View>
        </View>
      </View>

      {/* Scope Filter Tabs */}
      <View style={styles.scopeTabs}>
        {[
          { id: 'upcoming', label: `Upcoming (${stats.upcomingCount})` },
          { id: 'today', label: `Today (${stats.todayCount})` },
          { id: 'all', label: `All (${stats.totalCount})` },
        ].map((t) => {
          const active = scope === t.id;
          return (
            <TouchableOpacity
              key={t.id}
              activeOpacity={0.8}
              onPress={() => handleSelectScope(t.id)}
              style={[styles.scopeBtn, active && styles.scopeBtnActive]}
            >
              <Text style={[styles.scopeText, active && styles.scopeTextActive]}>{t.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* 1-Tap Generator PDF & Excel Export */}
      <View style={styles.exportRow}>
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => handleSafeExport(() => exportEquipmentPdf(filtered, scopeLabel))}
          style={styles.pdfBtn}
        >
          <Ionicons name="document-text-outline" size={16} color="#fde68a" />
          <Text style={styles.pdfText}>Generator PDF</Text>
        </TouchableOpacity>
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => handleSafeExport(() => exportEquipmentExcelSheet(filtered, scopeLabel))}
          style={styles.xlsBtn}
        >
          <Ionicons name="grid-outline" size={16} color="#6ee7b7" />
          <Text style={styles.xlsText}>Generator Excel</Text>
        </TouchableOpacity>
      </View>

      {!!exportErr && (
        <View style={styles.errBox}>
          <Text style={styles.errText}>{exportErr}</Text>
        </View>
      )}

      {loadingHistory && scope === 'all' && (
        <View style={styles.loadingRow}>
          <ActivityIndicator size="small" color="#fbbf24" />
          <Text style={styles.loadingText}>Loading full generator history…</Text>
        </View>
      )}

      {/* One-by-One Generator Booking Cards */}
      {filtered.length === 0 ? (
        <View style={styles.emptyCard}>
          <View style={styles.emptyIconWrap}>
            <Ionicons name="flash-outline" size={30} color="#fbbf24" />
          </View>
          <Text style={styles.emptyTitle}>No generator bookings</Text>
          <Text style={styles.emptySub}>
            {scope === 'today'
              ? 'No generator sessions scheduled for today. Switch to "Upcoming" or "All" to view other dates.'
              : 'New generator bookings from the portal will appear here live automatically.'}
          </Text>
        </View>
      ) : (
        <View style={styles.list}>
          {filtered.map((b, index) => {
            const isIssued = Boolean(b.issued) || readyEqIds.includes(b.id);
            const isBusy = Boolean(issuingIds[b.id]);
            const ack = acknowledgedMap[b.id];
            const isSeen = Boolean(ack) || isIssued;
            const seenTime = formatAckTime(ack?.acknowledgedAt);
            const isFreshLive = recentLiveIds.includes(b.id);
            const statusBadge = getScheduleStatusBadge(b, now, todayStr, isIssued);

            return (
              <AutoReadTracker
                key={b.id}
                itemId={`gen-${b.id}`}
                enabled={!isSeen}
                scrollTick={scrollTick}
                viewport={scrollViewport}
                onAutoRead={() => onAutoRead?.(b, 'equipment')}
              >
                <View
                  style={[
                    styles.card,
                    isFreshLive && styles.cardFreshLive,
                    isIssued && styles.cardIssued,
                  ]}
                >
                  {/* Row 1: Sequence # + Status Pill + Live/Seen Badges */}
                  <View style={styles.topRow}>
                    <View style={styles.leftBadges}>
                      <View style={styles.indexBadge}>
                        <Ionicons name="flash" size={12} color="#fbbf24" />
                        <Text style={styles.indexText}>#{index + 1}</Text>
                      </View>
                      <View
                        style={[
                          styles.statusPill,
                          { backgroundColor: statusBadge.bg, borderColor: statusBadge.border },
                        ]}
                      >
                        <Text style={[styles.statusPillText, { color: statusBadge.color }]}>
                          {statusBadge.label}
                        </Text>
                      </View>
                      {isFreshLive && (
                        <View style={styles.newLivePill}>
                          <Text style={styles.newLiveText}>NEW LIVE</Text>
                        </View>
                      )}
                    </View>

                    {isSeen && (
                      <View style={styles.seenPill}>
                        <Ionicons name="checkmark-done" size={13} color="#6ee7b7" />
                        <Text style={styles.seenPillText}>
                          {seenTime ? `Seen ${seenTime}` : 'Seen'}
                        </Text>
                      </View>
                    )}
                  </View>

                  {/* Row 2: Prominent Date & Time Banner */}
                  <View style={styles.scheduleBanner}>
                    <View style={styles.scheduleDateRow}>
                      <Ionicons name="calendar-outline" size={16} color="#fbbf24" />
                      <Text style={styles.scheduleDateText}>
                        {formatFriendlyDate(b.date, todayStr)}
                      </Text>
                    </View>
                    <View style={styles.scheduleTimeRow}>
                      <Ionicons name="time-outline" size={15} color="#a5b4fc" />
                      <Text style={styles.scheduleTimeText}>
                        {formatTimeRange12h(b.startTime, b.endTime)}
                      </Text>
                    </View>
                  </View>

                  {/* Row 3: Organized Details Grid */}
                  <View style={styles.detailsBox}>
                    <View style={styles.detailLine}>
                      <Ionicons name="location-outline" size={15} color="#fbbf24" />
                      <Text style={styles.detailLabel}>Location:</Text>
                      <Text style={styles.detailStrong}>{b.location || 'Building 1'}</Text>
                    </View>

                    <View style={styles.detailLine}>
                      <Ionicons name="person-outline" size={15} color="#6ee7b7" />
                      <Text style={styles.detailLabel}>Book For:</Text>
                      <Text style={styles.detailPerson} numberOfLines={2}>
                        {b.bookedFor || b.userName || 'SCOT Staff'}
                      </Text>
                    </View>

                    {!!b.supervisorEmail && (
                      <View style={styles.detailLine}>
                        <Ionicons name="shield-checkmark-outline" size={15} color="#a5b4fc" />
                        <Text style={styles.detailLabel}>Supervisor:</Text>
                        <Text style={styles.detailMeta} numberOfLines={1}>
                          {b.supervisorEmail}
                        </Text>
                      </View>
                    )}

                    {!!b.reason && (
                      <View style={styles.detailLine}>
                        <Ionicons name="document-text-outline" size={15} color={COLORS.cyan} />
                        <Text style={styles.detailLabel}>Reason:</Text>
                        <Text style={styles.detailMeta}>{b.reason}</Text>
                      </View>
                    )}
                  </View>

                  {!!b.specialRequirement && (
                    <View style={styles.noteBox}>
                      <Ionicons name="alert-circle" size={16} color={COLORS.amber} />
                      <Text style={styles.noteText}>Note: {b.specialRequirement}</Text>
                    </View>
                  )}

                  {/* Row 4: Action Buttons (Mark Read + Mark Generator Ready/Issued) */}
                  <View style={styles.actionsRow}>
                    {!isIssued && (
                      <TouchableOpacity
                        disabled={isSeen}
                        activeOpacity={0.8}
                        onPress={() => onMarkRead?.(b, 'equipment')}
                        style={[styles.readBtn, isSeen && styles.readBtnDone]}
                      >
                        <Ionicons
                          name={isSeen ? 'checkmark-done' : 'eye-outline'}
                          size={17}
                          color={isSeen ? '#6ee7b7' : '#c7d2fe'}
                        />
                        <Text style={[styles.readBtnText, isSeen && styles.readBtnTextDone]}>
                          {isSeen ? 'Seen' : 'Mark Read'}
                        </Text>
                      </TouchableOpacity>
                    )}

                    <TouchableOpacity
                      disabled={isIssued || isBusy}
                      activeOpacity={0.82}
                      onPress={() => onMarkIssued?.(b)}
                      style={[styles.issueBtn, { flex: 1 }, isIssued && styles.issueBtnActive]}
                    >
                      {isBusy ? (
                        <ActivityIndicator size="small" color="#fff" />
                      ) : (
                        <Ionicons
                          name={isIssued ? 'checkmark-circle' : 'flash'}
                          size={19}
                          color={isIssued ? '#fff' : '#fde68a'}
                        />
                      )}
                      <Text style={[styles.issueBtnText, isIssued && styles.issueBtnTextActive]}>
                        {isBusy
                          ? 'Saving & Emailing…'
                          : isIssued
                            ? 'Generator Ready & Email Sent'
                            : 'Mark Generator Ready / Done'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </AutoReadTracker>
            );
          })}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { gap: 12 },
  heroCard: {
    backgroundColor: 'rgba(245, 158, 11, 0.1)',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.35)',
    padding: 15,
    gap: 12,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  heroTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  heroIconBadge: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: 'rgba(245, 158, 11, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: { color: '#fff', fontSize: 17, fontWeight: '800' },
  heroSubtitle: { color: '#fde68a', fontSize: 12, marginTop: 1 },
  liveChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(245,158,11,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(251,191,36,0.35)',
  },
  liveChipActive: {
    backgroundColor: 'rgba(16,185,129,0.16)',
    borderColor: 'rgba(52,211,153,0.45)',
  },
  liveChipDot: { width: 7, height: 7, borderRadius: 4 },
  liveChipText: { color: '#fcd34d', fontSize: 10.5, fontWeight: '800', letterSpacing: 0.4 },
  liveChipTextActive: { color: '#6ee7b7' },
  statsRow: { flexDirection: 'row', gap: 8 },
  statBox: {
    flex: 1,
    backgroundColor: COLORS.bg,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: 9,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  statBoxAmber: {
    borderColor: 'rgba(251, 191, 36, 0.45)',
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
  },
  statVal: { color: '#fff', fontSize: 18, fontWeight: '900' },
  statLabel: { color: COLORS.textSecondary, fontSize: 11, fontWeight: '700', marginTop: 1 },
  scopeTabs: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    padding: 4,
    gap: 4,
  },
  scopeBtn: { flex: 1, paddingVertical: 9, borderRadius: 10, alignItems: 'center' },
  scopeBtnActive: { backgroundColor: '#d97706' },
  scopeText: { color: COLORS.textSecondary, fontSize: 12.5, fontWeight: '700' },
  scopeTextActive: { color: '#fff', fontWeight: '800' },
  exportRow: { flexDirection: 'row', gap: 10 },
  pdfBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 11,
    borderRadius: 13,
    backgroundColor: 'rgba(245,158,11,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(251,191,36,0.38)',
  },
  pdfText: { color: '#fde68a', fontSize: 13, fontWeight: '800' },
  xlsBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 11,
    borderRadius: 13,
    backgroundColor: COLORS.emeraldSoft,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.35)',
  },
  xlsText: { color: '#6ee7b7', fontSize: 13, fontWeight: '800' },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 8,
  },
  loadingText: { color: '#fde68a', fontSize: 12.5, fontWeight: '600' },
  list: { gap: 12 },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.28)',
    padding: 15,
    gap: 11,
  },
  cardFreshLive: {
    borderColor: '#fbbf24',
    borderWidth: 1.8,
    backgroundColor: 'rgba(245, 158, 11, 0.11)',
  },
  cardIssued: {
    borderColor: 'rgba(16,185,129,0.5)',
    backgroundColor: 'rgba(16,185,129,0.08)',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  leftBadges: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  indexBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(245,158,11,0.2)',
    borderWidth: 1,
    borderColor: 'rgba(251,191,36,0.45)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  indexText: { color: '#fde68a', fontSize: 12, fontWeight: '900' },
  statusPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  statusPillText: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.4 },
  newLivePill: {
    backgroundColor: '#ef4444',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 7,
  },
  newLiveText: { color: '#fff', fontSize: 10, fontWeight: '900', letterSpacing: 0.4 },
  seenPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.emeraldSoft,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  seenPillText: { color: '#6ee7b7', fontSize: 11, fontWeight: '800' },
  scheduleBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  scheduleDateRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  scheduleDateText: { color: '#fff', fontSize: 14, fontWeight: '800' },
  scheduleTimeRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  scheduleTimeText: { color: '#c7d2fe', fontSize: 13.5, fontWeight: '800' },
  detailsBox: {
    backgroundColor: COLORS.bg,
    borderRadius: 12,
    padding: 12,
    gap: 7,
  },
  detailLine: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  detailLabel: { color: COLORS.textSecondary, fontSize: 12.5, fontWeight: '700' },
  detailStrong: { color: '#fff', fontSize: 13.5, fontWeight: '800', flex: 1 },
  detailPerson: { color: '#6ee7b7', fontSize: 13, fontWeight: '700', flex: 1 },
  detailMeta: { color: '#e2e8f0', fontSize: 13, fontWeight: '600', flex: 1 },
  noteBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: COLORS.amberSoft,
    borderRadius: 12,
    padding: 11,
  },
  noteText: { color: '#fef3c7', fontSize: 13, flex: 1, lineHeight: 18 },
  actionsRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  readBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 13,
    borderRadius: 14,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: 'rgba(99,102,241,0.4)',
  },
  readBtnDone: {
    backgroundColor: COLORS.emeraldSoft,
    borderColor: 'rgba(16,185,129,0.4)',
  },
  readBtnText: { color: '#c7d2fe', fontSize: 13, fontWeight: '800' },
  readBtnTextDone: { color: '#6ee7b7' },
  issueBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: 14,
    backgroundColor: 'rgba(245,158,11,0.2)',
    borderWidth: 1.5,
    borderColor: 'rgba(251,191,36,0.6)',
  },
  issueBtnActive: {
    backgroundColor: COLORS.emeraldDark,
    borderColor: COLORS.emerald,
  },
  issueBtnText: { color: '#fef3c7', fontSize: 14, fontWeight: '800' },
  issueBtnTextActive: { color: '#fff' },
  emptyCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 30,
    alignItems: 'center',
    gap: 8,
  },
  emptyIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(245,158,11,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: { color: '#fff', fontSize: 17, fontWeight: '800' },
  emptySub: { color: COLORS.textSecondary, fontSize: 13.5, textAlign: 'center', lineHeight: 20 },
  errBox: {
    backgroundColor: COLORS.redSoft,
    borderRadius: 12,
    padding: 12,
  },
  errText: { color: '#fecaca', fontSize: 13 },
});

export default GeneratorScreen;
