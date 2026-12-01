// src/screens/TableScreen.js
// Super-friendly "Rooms" Schedule Screen (Default Home Tab).
// Shows big, crystal-clear Room Cards sorted by time (with a simple 1-tap Compact List option),
// building filters, live status badges, and one-tap live "Room Ready" sync across staff phones.

import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { format, parseISO } from 'date-fns';
import { COLORS, formatTimeRange12h, shortenBuilding } from '../theme/colors';
import HandoverKeyTag from '../components/HandoverKeyTag';
import AutoReadTracker from '../components/AutoReadTracker';

const formatAckTime = (isoStr) => {
  if (!isoStr) return '';
  try {
    return format(parseISO(isoStr), 'h:mm a');
  } catch {
    return '';
  }
};

const toMinutes = (t) => {
  if (!t || typeof t !== 'string') return 0;
  const [h, m] = t.split(':').map(Number);
  return (isNaN(h) ? 0 : h) * 60 + (isNaN(m) ? 0 : m);
};

const TableScreen = ({
  bookings,
  selectedDate,
  isToday,
  now,
  readyIds,
  readyingIds = {},
  acknowledgedMap = {},
  scrollTick = 0,
  scrollViewport = null,
  onMarkReady,
  onMarkRead,
  onAutoRead,
  onSelectBooking,
}) => {
  const [search, setSearch] = useState('');
  const [buildingFilter, setBuildingFilter] = useState('All');
  const [layoutMode, setLayoutMode] = useState('cards'); // 'cards' (default!) | 'list'

  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const getStatus = (b) => {
    if (!isToday) {
      return {
        key: 'scheduled',
        label: 'Scheduled',
        bg: COLORS.skySoft,
        color: '#7dd3fc',
        accent: COLORS.sky,
      };
    }
    const s = toMinutes(b.startTime);
    const e = toMinutes(b.endTime);
    if (nowMinutes >= s && nowMinutes < e) {
      return {
        key: 'live',
        label: 'Happening Now',
        bg: COLORS.redSoft,
        color: '#fca5a5',
        accent: COLORS.red,
      };
    }
    if (nowMinutes < s) {
      const diff = s - nowMinutes;
      if (diff <= 60) {
        return {
          key: 'soon',
          label: `Starts in ${diff} min`,
          bg: COLORS.amberSoft,
          color: '#fde68a',
          accent: COLORS.amber,
        };
      }
      return {
        key: 'upcoming',
        label: 'Coming Up',
        bg: COLORS.emeraldSoft,
        color: '#6ee7b7',
        accent: COLORS.emerald,
      };
    }
    return {
      key: 'done',
      label: 'Finished',
      bg: 'rgba(148,163,184,0.16)',
      color: COLORS.textMuted,
      accent: COLORS.textMuted,
    };
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (bookings || [])
      .filter((b) => b.date === selectedDate)
      .filter((b) => {
        if (buildingFilter !== 'All' && shortenBuilding(b.building) !== buildingFilter) {
          return false;
        }
        if (!q) return true;
        return (
          (b.room || '').toLowerCase().includes(q) ||
          (b.building || '').toLowerCase().includes(q) ||
          (b.department || '').toLowerCase().includes(q) ||
          (b.bookedFor || '').toLowerCase().includes(q) ||
          (b.reason || '').toLowerCase().includes(q) ||
          (b.specialRequirement || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
  }, [bookings, selectedDate, buildingFilter, search]);

  return (
    <View style={styles.container}>
      {/* Friendly Building Filter Chips + Simple Cards/List Toggle */}
      <View style={styles.filterRow}>
        <View style={styles.buildingPills}>
          {['All', 'Building 1', 'Building 2'].map((b) => {
            const active = buildingFilter === b;
            return (
              <TouchableOpacity
                key={b}
                activeOpacity={0.8}
                onPress={() => setBuildingFilter(b)}
                style={[styles.pill, active && styles.pillActive]}
              >
                <Text style={[styles.pillText, active && styles.pillTextActive]}>
                  {b === 'All' ? 'All' : b}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={styles.layoutToggle}>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => setLayoutMode('cards')}
            style={[styles.layoutBtn, layoutMode === 'cards' && styles.layoutBtnActive]}
          >
            <Ionicons
              name="albums-outline"
              size={15}
              color={layoutMode === 'cards' ? '#fff' : COLORS.textMuted}
            />
            <Text style={[styles.layoutBtnText, layoutMode === 'cards' && styles.layoutBtnTextActive]}>
              Cards
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => setLayoutMode('list')}
            style={[styles.layoutBtn, layoutMode === 'list' && styles.layoutBtnActive]}
          >
            <Ionicons
              name="list-outline"
              size={16}
              color={layoutMode === 'list' ? '#fff' : COLORS.textMuted}
            />
            <Text style={[styles.layoutBtnText, layoutMode === 'list' && styles.layoutBtnTextActive]}>
              List
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Clean Search Bar */}
      <View style={styles.searchBox}>
        <Ionicons name="search" size={18} color={COLORS.textMuted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Find a room, lecturer, or department…"
          placeholderTextColor={COLORS.textMuted}
          style={styles.searchInput}
        />
        {search.length > 0 && (
          <TouchableOpacity onPress={() => setSearch('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Ionicons name="close-circle" size={19} color={COLORS.textMuted} />
          </TouchableOpacity>
        )}
      </View>

      {filtered.length === 0 ? (
        <View style={styles.emptyCard}>
          <View style={styles.emptyIconWrap}>
            <Ionicons name="checkmark-done-outline" size={30} color={COLORS.emerald} />
          </View>
          <Text style={styles.emptyTitle}>No rooms booked</Text>
          <Text style={styles.emptySub}>
            {search
              ? 'No bookings match your search. Tap X to clear.'
              : 'All rooms are free for this day. Try tapping Tomorrow above.'}
          </Text>
        </View>
      ) : layoutMode === 'list' ? (
        /* Ultra-Clean Compact List (sibling touch targets prevent event bubbling!) */
        <View style={styles.listCard}>
          {filtered.map((b, idx) => {
            const st = getStatus(b);
            const isReady = readyIds.includes(b.id);
            const isSeen = Boolean(acknowledgedMap[b.id]) || isReady;
            const bShort = shortenBuilding(b.building);

            return (
              <AutoReadTracker
                key={b.id}
                itemId={b.id}
                enabled={!isSeen}
                scrollTick={scrollTick}
                viewport={scrollViewport}
                onAutoRead={() => onAutoRead?.(b, 'room')}
              >
                <View
                  style={[styles.listRow, idx > 0 && styles.listRowBorder]}
                >
                <View style={[styles.statusStrip, { backgroundColor: st.accent }]} />
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => onSelectBooking(b)}
                  style={{ flex: 1, gap: 4 }}
                >
                  <View style={styles.listTopLine}>
                    <Text style={styles.listRoom} numberOfLines={1}>
                      {b.room}
                    </Text>
                    <Text style={styles.listBldg}>{bShort}</Text>
                  </View>
                  <Text style={styles.listTime}>
                    {formatTimeRange12h(b.startTime, b.endTime)}
                  </Text>
                  <HandoverKeyTag handedOver={isReady} compact />
                  <Text style={styles.listSub} numberOfLines={1}>
                    {b.department || b.reason || 'Booking'}
                    {b.seats ? ` · ${b.seats} seats` : ''}
                  </Text>
                  {!!b.specialRequirement && (
                    <Text style={styles.listNote} numberOfLines={1}>
                      Note: {b.specialRequirement}
                    </Text>
                  )}
                </TouchableOpacity>

                <View style={{ gap: 6, alignItems: 'center' }}>
                  <TouchableOpacity
                    disabled={isSeen}
                    activeOpacity={0.8}
                    onPress={(e) => {
                      e?.stopPropagation?.();
                      onMarkRead?.(b, 'room');
                    }}
                    style={[styles.compactReadBtn, isSeen && styles.compactReadBtnDone]}
                    accessibilityLabel={isSeen ? 'Seen' : 'Mark as read'}
                  >
                    <Ionicons
                      name={isSeen ? 'checkmark-done' : 'eye-outline'}
                      size={16}
                      color={isSeen ? '#6ee7b7' : '#c7d2fe'}
                    />
                  </TouchableOpacity>

                  <TouchableOpacity
                    disabled={isReady || Boolean(readyingIds[b.id])}
                    activeOpacity={0.8}
                    onPress={(e) => {
                      e?.stopPropagation?.();
                      onMarkReady?.(b);
                    }}
                    style={[styles.compactCheck, isReady && styles.compactCheckActive]}
                    accessibilityLabel={isReady ? 'Room ready (completed)' : 'Mark room ready'}
                  >
                    {readyingIds[b.id] ? (
                      <ActivityIndicator size="small" color="#fff" />
                    ) : (
                      <Ionicons
                        name={isReady ? 'lock-closed' : 'ellipse-outline'}
                        size={17}
                        color={isReady ? '#fff' : COLORS.textMuted}
                      />
                    )}
                  </TouchableOpacity>
                </View>
                </View>
              </AutoReadTracker>
            );
          })}
        </View>
      ) : (
        /* Spacious, Easy-to-Read Room Cards (non-nested action buttons so tapping multiple cards works 100%!) */
        <View style={styles.cardsWrap}>
          {filtered.map((b) => {
            const st = getStatus(b);
            const isReady = readyIds.includes(b.id);
            const bShort = shortenBuilding(b.building);
            const isDone = st.key === 'done';
            const ack = acknowledgedMap[b.id];
            const isSeen = Boolean(ack) || isReady;
            const seenTime = formatAckTime(ack?.acknowledgedAt);

            return (
              <AutoReadTracker
                key={b.id}
                itemId={b.id}
                enabled={!isSeen}
                scrollTick={scrollTick}
                viewport={scrollViewport}
                onAutoRead={() => onAutoRead?.(b, 'room')}
              >
                <View
                  style={[
                    styles.card,
                    st.key === 'live' && styles.cardLive,
                    st.key === 'soon' && styles.cardSoon,
                    isReady && styles.cardReady,
                    isDone && !isReady && styles.cardDone,
                  ]}
                >
                {/* Tappable Card Body -> Opens Room Details */}
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={() => onSelectBooking(b)}
                  style={{ gap: 11 }}
                >
                  {/* Row 1: Clear Time + Plain-English Status */}
                  <View style={styles.cardTop}>
                    <View style={styles.timePill}>
                      <Ionicons name="time-outline" size={15} color="#a5b4fc" />
                      <Text style={styles.timeText}>
                        {formatTimeRange12h(b.startTime, b.endTime)}
                      </Text>
                    </View>
                    <View style={[styles.statusBadge, { backgroundColor: st.bg }]}>
                      <Text style={[styles.statusText, { color: st.color }]}>{st.label}</Text>
                    </View>
                  </View>

                  {/* Row 2: Big Room Name + Building Pill */}
                  <View style={styles.roomRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardRoom}>{b.room}</Text>
                      <Text style={styles.cardDept}>
                        {b.department || b.reason || 'Classroom Booking'}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.bldgPill,
                        { backgroundColor: bShort === 'Building 1' ? COLORS.skySoft : COLORS.violetSoft },
                      ]}
                    >
                      <Text
                        style={[
                          styles.bldgPillText,
                          { color: bShort === 'Building 1' ? '#7dd3fc' : '#c4b5fd' },
                        ]}
                      >
                        {bShort}
                      </Text>
                    </View>
                  </View>

                  {/* Animated "Handover Class Key" Tagline */}
                  <HandoverKeyTag handedOver={isReady} />

                  {/* Row 3: Who & Seats */}
                  <View style={styles.infoStrip}>
                    <View style={styles.infoItem}>
                      <Ionicons name="person-outline" size={14} color="#6ee7b7" />
                      <Text numberOfLines={1} style={styles.infoPerson}>
                        {b.bookedFor || 'SCOT Staff'}
                      </Text>
                    </View>
                    <View style={styles.seatsChip}>
                      <Ionicons name="people-outline" size={14} color="#a5b4fc" />
                      <Text style={styles.seatsText}>
                        {b.seats ? `${b.seats} seats` : 'Standard'}
                      </Text>
                    </View>
                  </View>

                  {/* Special Request Alert Box (only when present) */}
                  {!!b.specialRequirement && (
                    <View style={styles.reqBox}>
                      <Ionicons name="alert-circle" size={16} color={COLORS.amber} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.reqLabel}>Special Request</Text>
                        <Text style={styles.reqText}>{b.specialRequirement}</Text>
                      </View>
                    </View>
                  )}
                </TouchableOpacity>

                {/* Row 4: Isolated Action Footer (Zero event bubbling!) */}
                <View style={styles.cardFooter}>
                  <TouchableOpacity
                    disabled={isSeen}
                    activeOpacity={0.8}
                    onPress={(e) => {
                      e?.stopPropagation?.();
                      onMarkRead?.(b, 'room');
                    }}
                    style={[styles.readBtn, isSeen && styles.readBtnDone]}
                  >
                    <Ionicons
                      name={isSeen ? 'checkmark-done' : 'eye-outline'}
                      size={16}
                      color={isSeen ? '#6ee7b7' : '#c7d2fe'}
                    />
                    <Text style={[styles.readBtnText, isSeen && styles.readBtnTextDone]}>
                      {isSeen ? (seenTime ? `Seen · ${seenTime}` : 'Seen') : 'Mark as Read'}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    disabled={isReady || Boolean(readyingIds[b.id])}
                    activeOpacity={0.8}
                    onPress={(e) => {
                      e?.stopPropagation?.();
                      onMarkReady?.(b);
                    }}
                    style={[styles.readyBtn, isReady && styles.readyBtnActive]}
                  >
                    {readyingIds[b.id] ? (
                      <ActivityIndicator size="small" color="#fff" />
                    ) : (
                      <Ionicons
                        name={isReady ? 'checkmark-circle' : 'ellipse-outline'}
                        size={18}
                        color={isReady ? '#fff' : COLORS.textSecondary}
                      />
                    )}
                    <Text style={[styles.readyBtnText, isReady && styles.readyBtnTextActive]}>
                      {readyingIds[b.id] ? 'Sending Email…' : isReady ? 'Done · Locked' : 'Mark Ready'}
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
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  buildingPills: { flexDirection: 'row', gap: 6, flex: 1 },
  pill: {
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  pillActive: {
    backgroundColor: COLORS.primaryDark,
    borderColor: COLORS.primary,
  },
  pillText: { color: COLORS.textSecondary, fontSize: 13, fontWeight: '700' },
  pillTextActive: { color: '#fff' },
  layoutToggle: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    padding: 3,
    gap: 2,
  },
  layoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 9,
  },
  layoutBtnActive: { backgroundColor: COLORS.surfaceElevated },
  layoutBtnText: { color: COLORS.textMuted, fontSize: 12, fontWeight: '700' },
  layoutBtnTextActive: { color: '#fff' },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 46,
  },
  searchInput: { flex: 1, color: COLORS.text, fontSize: 14, outlineStyle: 'none' },
  cardsWrap: { gap: 12 },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    gap: 12,
  },
  cardLive: {
    borderColor: 'rgba(239,68,68,0.55)',
    backgroundColor: 'rgba(239,68,68,0.08)',
  },
  cardSoon: {
    borderColor: 'rgba(245,158,11,0.5)',
    backgroundColor: 'rgba(245,158,11,0.07)',
  },
  cardReady: {
    borderColor: 'rgba(16,185,129,0.5)',
    backgroundColor: 'rgba(16,185,129,0.08)',
  },
  cardDone: { opacity: 0.72 },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  timePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 10,
  },
  timeText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 99 },
  statusText: { fontSize: 11.5, fontWeight: '800' },
  roomRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  cardRoom: { color: '#fff', fontSize: 19, fontWeight: '800', letterSpacing: -0.2 },
  cardDept: { color: COLORS.textSecondary, fontSize: 13.5, marginTop: 2 },
  bldgPill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10 },
  bldgPillText: { fontSize: 12, fontWeight: '800' },
  infoStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: COLORS.bg,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  infoItem: { flexDirection: 'row', alignItems: 'center', gap: 7, flex: 1 },
  infoPerson: { color: '#6ee7b7', fontSize: 13, fontWeight: '600', flex: 1 },
  seatsChip: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  seatsText: { color: COLORS.text, fontSize: 13, fontWeight: '700' },
  reqBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: COLORS.amberSoft,
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.35)',
    borderRadius: 12,
    padding: 11,
  },
  reqLabel: { color: '#fcd34d', fontSize: 11, fontWeight: '800', marginBottom: 2 },
  reqText: { color: '#fef3c7', fontSize: 13, lineHeight: 18 },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 4,
  },
  readBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: 'rgba(99,102,241,0.35)',
  },
  readBtnDone: {
    backgroundColor: COLORS.emeraldSoft,
    borderColor: 'rgba(16,185,129,0.35)',
  },
  readBtnText: { color: '#c7d2fe', fontSize: 12.5, fontWeight: '800' },
  readBtnTextDone: { color: '#6ee7b7' },
  readyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  readyBtnActive: {
    backgroundColor: COLORS.emeraldDark,
    borderColor: COLORS.emerald,
  },
  readyBtnText: { color: COLORS.text, fontSize: 13, fontWeight: '800' },
  readyBtnTextActive: { color: '#fff' },
  listCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 14,
  },
  listRowBorder: {
    borderTopWidth: 1,
    borderColor: COLORS.border,
  },
  statusStrip: { width: 4, alignSelf: 'stretch', borderRadius: 4 },
  listTopLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  listRoom: { color: '#fff', fontSize: 15, fontWeight: '800', flex: 1 },
  listBldg: { color: COLORS.textMuted, fontSize: 11.5, fontWeight: '700' },
  listTime: { color: '#a5b4fc', fontSize: 13, fontWeight: '700' },
  listSub: { color: COLORS.textSecondary, fontSize: 12.5 },
  listNote: { color: '#fcd34d', fontSize: 12, fontWeight: '600' },
  compactReadBtn: {
    width: 38,
    height: 34,
    borderRadius: 10,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: 'rgba(99,102,241,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactReadBtnDone: {
    backgroundColor: COLORS.emeraldSoft,
    borderColor: 'rgba(16,185,129,0.4)',
  },
  batchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: 'rgba(99,102,241,0.35)',
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  batchText: { color: '#e0e7ff', fontSize: 12.5, fontWeight: '700', flex: 1 },
  batchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.primaryDark,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  batchBtnText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  compactCheck: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactCheckActive: {
    backgroundColor: COLORS.emeraldDark,
    borderColor: COLORS.emerald,
  },
  emptyCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 32,
    alignItems: 'center',
    gap: 8,
  },
  emptyIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: COLORS.emeraldSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: { color: '#fff', fontSize: 17, fontWeight: '800' },
  emptySub: { color: COLORS.textSecondary, fontSize: 13.5, textAlign: 'center', lineHeight: 20 },
});

export default TableScreen;
