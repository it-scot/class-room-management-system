// src/screens/GanttScreen.js
// Clean, easy-to-read Visual Timeline (8 AM – 6 PM) with friendly 12-hour labels,
// taller touch-friendly rows, and automatic smooth scroll to the current hour.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  COLORS,
  GANTT_BAR_PALETTE,
  formatTime12h,
  shortenBuilding,
} from '../theme/colors';
import AutoReadTracker from '../components/AutoReadTracker';

const START_HOUR = 8;
const END_HOUR = 18;
const TOTAL_HOURS = END_HOUR - START_HOUR;
const HOUR_WIDTH = 78;
const TIMELINE_WIDTH = TOTAL_HOURS * HOUR_WIDTH;
const ROOM_COL_WIDTH = 118;

const toMinutes = (t) => {
  if (!t || typeof t !== 'string') return START_HOUR * 60;
  const [h, m] = t.split(':').map(Number);
  return (isNaN(h) ? START_HOUR : h) * 60 + (isNaN(m) ? 0 : m);
};

const roomMatches = (bookingRoom, colRoom) => {
  if (bookingRoom === colRoom) return true;
  if (colRoom === 'ME Lab' && bookingRoom === 'Mechatronics Lab') return true;
  return false;
};

const formatHourHeader = (h) => {
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12} ${suffix}`;
};

const GanttScreen = ({
  buildings,
  bookings,
  selectedDate,
  isToday,
  now,
  acknowledgedMap = {},
  readyIds = [],
  scrollTick = 0,
  scrollViewport = null,
  onAutoRead,
  onSelectBooking,
}) => {
  const [buildingFilter, setBuildingFilter] = useState('All');
  const [bookedOnly, setBookedOnly] = useState(true);
  const [hScrollTick, setHScrollTick] = useState(0);
  const timelineScrollRef = useRef(null);

  const dayBookings = useMemo(
    () => (bookings || []).filter((b) => b.date === selectedDate),
    [bookings, selectedDate]
  );

  const rows = useMemo(() => {
    const out = [];
    let colorIdx = 0;
    Object.entries(buildings || {}).forEach(([bName, roomList]) => {
      const bShort = shortenBuilding(bName);
      if (buildingFilter !== 'All' && bShort !== buildingFilter) return;

      roomList.forEach((room) => {
        const items = dayBookings.filter(
          (b) => shortenBuilding(b.building) === bShort && roomMatches(b.room, room)
        );
        if (bookedOnly && items.length === 0) {
          colorIdx++;
          return;
        }
        out.push({
          key: `${bShort}-${room}`,
          building: bShort,
          room,
          items,
          palette: GANTT_BAR_PALETTE[colorIdx % GANTT_BAR_PALETTE.length],
        });
        colorIdx++;
      });
    });
    return out;
  }, [buildings, dayBookings, buildingFilter, bookedOnly]);

  const hours = useMemo(() => {
    const arr = [];
    for (let h = START_HOUR; h < END_HOUR; h++) arr.push(h);
    return arr;
  }, []);

  const nowOffsetPx = useMemo(() => {
    if (!isToday) return null;
    const hr = now.getHours() + now.getMinutes() / 60;
    if (hr < START_HOUR || hr > END_HOUR) return null;
    return (hr - START_HOUR) * HOUR_WIDTH;
  }, [isToday, now]);

  // Smoothly scroll timeline near current time when opening Today
  useEffect(() => {
    if (!isToday || nowOffsetPx === null || !timelineScrollRef.current) return;
    const targetX = Math.max(0, nowOffsetPx - HOUR_WIDTH);
    const timer = setTimeout(() => {
      timelineScrollRef.current?.scrollTo({ x: targetX, animated: true });
    }, 150);
    return () => clearTimeout(timer);
  }, [isToday, selectedDate, rows.length]);

  return (
    <View style={styles.container}>
      {/* Simple Filter Row */}
      <View style={styles.filterRow}>
        <View style={styles.filterPills}>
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

        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => setBookedOnly((v) => !v)}
          style={[styles.toggleBtn, bookedOnly && styles.toggleBtnActive]}
        >
          <Ionicons
            name={bookedOnly ? 'checkmark-circle' : 'layers-outline'}
            size={15}
            color={bookedOnly ? COLORS.emerald : COLORS.textSecondary}
          />
          <Text style={[styles.toggleText, bookedOnly && styles.toggleTextActive]}>
            {bookedOnly ? 'Booked Only' : 'All Rooms'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Clean Legend */}
      <View style={styles.legendRow}>
        <Text style={styles.hintText}>Tap any colored block for full details · Swipe →</Text>
      </View>

      {rows.length === 0 ? (
        <View style={styles.emptyCard}>
          <Ionicons name="calendar-clear-outline" size={32} color={COLORS.textMuted} />
          <Text style={styles.emptyTitle}>No rooms booked for this day</Text>
          <Text style={styles.emptySub}>
            Tap &ldquo;Booked Only&rdquo; to show empty rooms, or pick another day above.
          </Text>
        </View>
      ) : (
        <View style={styles.ganttCard}>
          <View style={styles.ganttSplit}>
            {/* Fixed Left Room Column */}
            <View style={{ width: ROOM_COL_WIDTH }}>
              <View style={styles.roomHeaderCell}>
                <Text style={styles.headerLabel}>ROOM</Text>
              </View>
              {rows.map((row) => {
                const isB1 = row.building === 'Building 1';
                return (
                  <View key={row.key} style={styles.roomLabelCell}>
                    <Text numberOfLines={2} style={styles.roomName}>
                      {row.room}
                    </Text>
                    <Text
                      style={[
                        styles.buildingTag,
                        { color: isB1 ? COLORS.sky : COLORS.violet },
                      ]}
                    >
                      {row.building}
                    </Text>
                  </View>
                );
              })}
            </View>

            {/* Horizontally Scrollable Timeline */}
            <ScrollView
              ref={timelineScrollRef}
              horizontal
              showsHorizontalScrollIndicator={false}
              scrollEventThrottle={180}
              onScrollEndDrag={() => setHScrollTick((t) => t + 1)}
              onMomentumScrollEnd={() => setHScrollTick((t) => t + 1)}
            >
              <View style={{ width: TIMELINE_WIDTH }}>
                {/* Hour Header Row */}
                <View style={styles.hourHeaderRow}>
                  {hours.map((h) => (
                    <View key={h} style={[styles.hourHeaderCell, { width: HOUR_WIDTH }]}>
                      <Text style={styles.hourHeaderText}>{formatHourHeader(h)}</Text>
                    </View>
                  ))}
                </View>

                {/* Timeline Tracks */}
                {rows.map((row) => (
                  <View key={row.key} style={styles.trackRow}>
                    <View style={styles.gridOverlay} pointerEvents="none">
                      {hours.map((h) => (
                        <View key={h} style={[styles.gridCol, { width: HOUR_WIDTH }]} />
                      ))}
                    </View>

                    {/* Live NOW Vertical Line */}
                    {nowOffsetPx !== null && (
                      <View
                        pointerEvents="none"
                        style={[styles.nowLine, { left: nowOffsetPx }]}
                      />
                    )}

                    {/* Booking Bars */}
                    {row.items.map((b) => {
                      const startHr = Math.max(START_HOUR, toMinutes(b.startTime) / 60);
                      const endHr = Math.min(END_HOUR, toMinutes(b.endTime) / 60);
                      if (endHr <= START_HOUR || startHr >= END_HOUR) return null;

                      const left = (startHr - START_HOUR) * HOUR_WIDTH + 3;
                      const width = Math.max((endHr - startHr) * HOUR_WIDTH - 6, 62);
                      const isReady = readyIds.includes(b.id);
                      const isSeen = Boolean(acknowledgedMap[b.id]) || isReady;

                      return (
                        <AutoReadTracker
                          key={b.id}
                          itemId={`gantt-${b.id}`}
                          enabled={!isSeen}
                          scrollTick={scrollTick + hScrollTick}
                          viewport={scrollViewport}
                          onAutoRead={() => onAutoRead?.(b, 'room')}
                          style={[
                            styles.bar,
                            {
                              left,
                              width,
                              backgroundColor: row.palette.bg,
                              borderColor: row.palette.border,
                            },
                          ]}
                        >
                          <TouchableOpacity
                            activeOpacity={0.85}
                            onPress={() => onSelectBooking(b)}
                            style={{ flex: 1, justifyContent: 'center' }}
                          >
                            <View style={styles.barTop}>
                              <Text numberOfLines={1} style={styles.barTime}>
                                {formatTime12h(b.startTime)}
                              </Text>
                              {isReady ? (
                                <Ionicons name="checkmark-circle" size={13} color="#6ee7b7" />
                              ) : isSeen ? (
                                <Ionicons name="checkmark-done" size={13} color="#a7f3d0" />
                              ) : !!b.specialRequirement ? (
                                <Ionicons name="alert-circle" size={13} color="#fde68a" />
                              ) : null}
                            </View>
                            <Text numberOfLines={1} style={styles.barSub}>
                              {b.department || b.reason || 'Booked'}
                            </Text>
                          </TouchableOpacity>
                        </AutoReadTracker>
                      );
                    })}
                  </View>
                ))}
              </View>
            </ScrollView>
          </View>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { gap: 12 },
  filterRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  filterPills: { flexDirection: 'row', gap: 6 },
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
  toggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  toggleBtnActive: {
    backgroundColor: COLORS.emeraldSoft,
    borderColor: 'rgba(16,185,129,0.4)',
  },
  toggleText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '700' },
  toggleTextActive: { color: '#6ee7b7' },
  legendRow: { paddingHorizontal: 2 },
  hintText: { color: COLORS.textMuted, fontSize: 12, fontWeight: '600' },
  ganttCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
  },
  ganttSplit: { flexDirection: 'row' },
  roomHeaderCell: {
    height: 40,
    justifyContent: 'center',
    paddingHorizontal: 12,
    backgroundColor: COLORS.surfaceAlt,
    borderBottomWidth: 1,
    borderRightWidth: 1,
    borderColor: COLORS.border,
  },
  headerLabel: { color: COLORS.textMuted, fontSize: 11, fontWeight: '800', letterSpacing: 0.7 },
  roomLabelCell: {
    height: 68,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderRightWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  roomName: { color: COLORS.text, fontSize: 13, fontWeight: '800' },
  buildingTag: { fontSize: 11, fontWeight: '700', marginTop: 2 },
  hourHeaderRow: {
    flexDirection: 'row',
    height: 40,
    backgroundColor: COLORS.surfaceAlt,
    borderBottomWidth: 1,
    borderColor: COLORS.border,
  },
  hourHeaderCell: {
    justifyContent: 'center',
    paddingHorizontal: 8,
    borderRightWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  hourHeaderText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '700' },
  trackRow: {
    height: 68,
    position: 'relative',
    borderBottomWidth: 1,
    borderColor: COLORS.border,
  },
  gridOverlay: { ...StyleSheet.absoluteFillObject, flexDirection: 'row' },
  gridCol: {
    height: '100%',
    borderRightWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
  },
  nowLine: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 2.5,
    backgroundColor: COLORS.red,
    zIndex: 20,
  },
  bar: {
    position: 'absolute',
    top: 8,
    bottom: 8,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 10,
    justifyContent: 'center',
    zIndex: 10,
  },
  barTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4 },
  barTime: { color: '#fff', fontSize: 11.5, fontWeight: '800' },
  barSub: { color: 'rgba(255,255,255,0.92)', fontSize: 11, fontWeight: '600', marginTop: 2 },
  emptyCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 32,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: { color: '#fff', fontSize: 16, fontWeight: '800', marginTop: 4 },
  emptySub: { color: COLORS.textSecondary, fontSize: 13.5, textAlign: 'center', lineHeight: 20 },
});

export default GanttScreen;
