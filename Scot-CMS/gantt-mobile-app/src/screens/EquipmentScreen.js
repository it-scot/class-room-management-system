// src/screens/EquipmentScreen.js
// Super-friendly Equipment Handover Checklist with large tap-to-issue button
// and one-tap PDF / Excel downloads.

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

const formatFriendlyDate = (dateStr, todayStr) => {
  if (!dateStr) return '';
  if (dateStr === todayStr) return 'Today';
  try {
    return format(parseISO(dateStr), 'EEE, dd MMM');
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

const EquipmentScreen = ({
  equipmentBookings,
  selectedDate,
  todayStr,
  readyEqIds,
  acknowledgedMap = {},
  issuingIds = {},
  scrollTick = 0,
  scrollViewport = null,
  onMarkRead,
  onAutoRead,
  onMarkIssued,
}) => {
  const [scope, setScope] = useState('upcoming'); // 'day' | 'upcoming' | 'all'
  const [exportErr, setExportErr] = useState('');

  const handleSafeExport = async (fn) => {
    setExportErr('');
    try {
      await fn();
    } catch (err) {
      setExportErr(err?.message || 'Could not create report right now.');
    }
  };

  const filtered = useMemo(() => {
    const list = equipmentBookings || [];
    if (scope === 'day') return list.filter((e) => e.date === selectedDate);
    if (scope === 'upcoming') return list.filter((e) => e.date >= todayStr);
    return list;
  }, [equipmentBookings, scope, selectedDate, todayStr]);

  const itemTotals = useMemo(() => {
    const counts = {};
    filtered.forEach((b) => {
      if (Array.isArray(b.items) && b.items.length > 0) {
        b.items.forEach((it) => {
          counts[it.name] = (counts[it.name] || 0) + Number(it.quantity || 1);
        });
      } else if (b.itemsSummary) {
        counts[b.itemsSummary] = (counts[b.itemsSummary] || 0) + Number(b.totalQuantity || 1);
      }
    });
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
  }, [filtered]);

  const scopeLabel = scope === 'day' ? selectedDate : scope === 'upcoming' ? 'Upcoming' : 'All';

  return (
    <View style={styles.container}>
      {/* Friendly Filter Tabs + Easy PDF/Excel Buttons */}
      <View style={styles.toolbar}>
        <View style={styles.scopeTabs}>
          {[
            { id: 'day', label: 'Selected Day' },
            { id: 'upcoming', label: 'Upcoming' },
            { id: 'all', label: 'All' },
          ].map((t) => {
            const active = scope === t.id;
            return (
              <TouchableOpacity
                key={t.id}
                activeOpacity={0.8}
                onPress={() => setScope(t.id)}
                style={[styles.scopeBtn, active && styles.scopeBtnActive]}
              >
                <Text style={[styles.scopeText, active && styles.scopeTextActive]}>{t.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Quick Download Strip */}
      <View style={styles.exportRow}>
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => handleSafeExport(() => exportEquipmentPdf(filtered, scopeLabel))}
          style={styles.pdfBtn}
        >
          <Ionicons name="document-text-outline" size={16} color="#67e8f9" />
          <Text style={styles.pdfText}>Download PDF</Text>
        </TouchableOpacity>
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => handleSafeExport(() => exportEquipmentExcelSheet(filtered, scopeLabel))}
          style={styles.xlsBtn}
        >
          <Ionicons name="grid-outline" size={16} color="#6ee7b7" />
          <Text style={styles.xlsText}>Download Excel</Text>
        </TouchableOpacity>
      </View>

      {!!exportErr && (
        <View style={styles.errBox}>
          <Text style={styles.errText}>{exportErr}</Text>
        </View>
      )}

      {/* Simple Equipment Totals Strip */}
      {itemTotals.length > 0 && (
        <View style={styles.summaryCard}>
          <Text style={styles.summaryTitle}>Items Needed</Text>
          <View style={styles.chipsWrap}>
            {itemTotals.map(([name, qty]) => (
              <View key={name} style={styles.itemChip}>
                <Text style={styles.itemChipName}>{name}</Text>
                <View style={styles.qtyPill}>
                  <Text style={styles.qtyText}>×{qty}</Text>
                </View>
              </View>
            ))}
          </View>
        </View>
      )}

      {/* Handover Cards */}
      {filtered.length === 0 ? (
        <View style={styles.emptyCard}>
          <View style={styles.emptyIconWrap}>
            <Ionicons name="construct-outline" size={28} color={COLORS.cyan} />
          </View>
          <Text style={styles.emptyTitle}>No equipment requests</Text>
          <Text style={styles.emptySub}>
            Everything is clear here. Switch to &ldquo;Upcoming&rdquo; or &ldquo;All&rdquo; to see other days.
          </Text>
        </View>
      ) : (
        <View style={styles.list}>
          {filtered.map((b) => {
            const isIssued = Boolean(b.issued) || readyEqIds.includes(b.id);
            const isBusy = Boolean(issuingIds[b.id]);
            const ack = acknowledgedMap[b.id];
            const isSeen = Boolean(ack) || isIssued;
            const seenTime = formatAckTime(ack?.acknowledgedAt);
            return (
              <AutoReadTracker
                key={b.id}
                itemId={b.id}
                enabled={!isSeen}
                scrollTick={scrollTick}
                viewport={scrollViewport}
                onAutoRead={() => onAutoRead?.(b, 'equipment')}
              >
                <View style={[styles.card, isIssued && styles.cardIssued]}>
                  {/* Top Row: Date & Friendly Time + Seen Badge */}
                  <View style={styles.topRow}>
                    <View style={styles.datePill}>
                      <Ionicons name="calendar-outline" size={14} color="#a5b4fc" />
                      <Text style={styles.dateText}>
                        {formatFriendlyDate(b.date, todayStr)} · {formatTimeRange12h(b.startTime, b.endTime)}
                      </Text>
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

                {/* Equipment Items (Large & Clear) */}
                <View style={styles.tagsWrap}>
                  {Array.isArray(b.items) && b.items.length > 0 ? (
                    b.items.map((it, idx) => (
                      <View key={`${b.id}-${idx}`} style={styles.eqBadge}>
                        <Text style={styles.eqBadgeText}>
                          {it.name}  ×{it.quantity || 1}
                        </Text>
                      </View>
                    ))
                  ) : (
                    <Text style={styles.eqFallback}>{b.itemsSummary || 'Equipment'}</Text>
                  )}
                </View>

                {/* Where & For Who */}
                <View style={styles.detailsBox}>
                  <View style={styles.detailLine}>
                    <Ionicons name="location-outline" size={15} color={COLORS.cyan} />
                    <Text style={styles.detailStrong}>{b.location || 'SCOT Campus'}</Text>
                  </View>
                  <View style={styles.detailLine}>
                    <Ionicons name="person-outline" size={15} color="#6ee7b7" />
                    <Text style={styles.detailPerson} numberOfLines={1}>
                      {b.bookedFor || 'SCOT Staff'}
                      {b.department ? ` · ${b.department}` : ''}
                    </Text>
                  </View>
                </View>

                {!!b.duplicateEquipmentNote && (
                  <View style={styles.noteBox}>
                    <Ionicons name="information-circle" size={16} color={COLORS.amber} />
                    <Text style={styles.noteText}>Extra Equipment Reason: {b.duplicateEquipmentNote}</Text>
                  </View>
                )}

                {!!b.specialRequirement && (
                  <View style={styles.noteBox}>
                    <Ionicons name="alert-circle" size={16} color={COLORS.amber} />
                    <Text style={styles.noteText}>{b.specialRequirement}</Text>
                  </View>
                )}

                {/* Action Buttons: Mark as Read + Big Mark as Issued */}
                {(() => {
                  const isSeen = Boolean(acknowledgedMap[b.id]) || isIssued;
                  return (
                    <View style={styles.actionsRow}>
                      {!isIssued && (
                        <TouchableOpacity
                          disabled={isSeen}
                          activeOpacity={0.8}
                          onPress={(e) => {
                            e?.stopPropagation?.();
                            onMarkRead?.(b, 'equipment');
                          }}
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
                        onPress={(e) => {
                          e?.stopPropagation?.();
                          onMarkIssued?.(b);
                        }}
                        style={[styles.issueBtn, { flex: 1 }, isIssued && styles.issueBtnActive]}
                      >
                        {isBusy ? (
                          <ActivityIndicator size="small" color="#fff" />
                        ) : (
                          <Ionicons
                            name={isIssued ? 'checkmark-circle' : 'radio-button-off'}
                            size={20}
                            color={isIssued ? '#fff' : '#fde68a'}
                          />
                        )}
                        <Text style={[styles.issueBtnText, isIssued && styles.issueBtnTextActive]}>
                          {isBusy
                            ? 'Saving & Emailing…'
                            : isIssued
                              ? 'Issued & Email Sent'
                              : 'Mark as Issued'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  );
                })()}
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
  toolbar: { flexDirection: 'row', alignItems: 'center' },
  scopeTabs: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    padding: 4,
    gap: 4,
  },
  scopeBtn: { flex: 1, paddingVertical: 9, borderRadius: 10, alignItems: 'center' },
  scopeBtnActive: { backgroundColor: '#0891b2' },
  scopeText: { color: COLORS.textSecondary, fontSize: 13, fontWeight: '700' },
  scopeTextActive: { color: '#fff' },
  exportRow: { flexDirection: 'row', gap: 10 },
  pdfBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 11,
    borderRadius: 13,
    backgroundColor: COLORS.cyanSoft,
    borderWidth: 1,
    borderColor: 'rgba(34,211,238,0.35)',
  },
  pdfText: { color: '#67e8f9', fontSize: 13, fontWeight: '800' },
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
  summaryCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    gap: 10,
  },
  summaryTitle: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '800' },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  itemChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  itemChipName: { color: COLORS.text, fontSize: 13, fontWeight: '700' },
  qtyPill: { backgroundColor: COLORS.cyanSoft, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 7 },
  qtyText: { color: '#67e8f9', fontSize: 12, fontWeight: '800' },
  list: { gap: 12 },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    gap: 12,
  },
  cardIssued: {
    borderColor: 'rgba(16,185,129,0.5)',
    backgroundColor: 'rgba(16,185,129,0.08)',
  },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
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
  datePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 10,
  },
  dateText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  tagsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  eqBadge: {
    backgroundColor: COLORS.cyanSoft,
    borderWidth: 1,
    borderColor: 'rgba(34,211,238,0.35)',
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
  },
  eqBadgeText: { color: '#cffafe', fontSize: 14, fontWeight: '800' },
  eqFallback: { color: '#fff', fontSize: 16, fontWeight: '800' },
  detailsBox: {
    backgroundColor: COLORS.bg,
    borderRadius: 12,
    padding: 12,
    gap: 7,
  },
  detailLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  detailStrong: { color: '#fff', fontSize: 14, fontWeight: '700', flex: 1 },
  detailPerson: { color: '#6ee7b7', fontSize: 13, fontWeight: '600', flex: 1 },
  noteBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: COLORS.amberSoft,
    borderRadius: 12,
    padding: 11,
  },
  noteText: { color: '#fef3c7', fontSize: 13, flex: 1, lineHeight: 18 },
  issueBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: 14,
    backgroundColor: 'rgba(245,158,11,0.18)',
    borderWidth: 1.5,
    borderColor: 'rgba(251,191,36,0.55)',
  },
  issueBtnActive: {
    backgroundColor: COLORS.emeraldDark,
    borderColor: COLORS.emerald,
  },
  issueBtnText: { color: '#fef3c7', fontSize: 14.5, fontWeight: '800' },
  issueBtnTextActive: { color: '#fff' },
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
    backgroundColor: COLORS.cyanSoft,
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

export default EquipmentScreen;
