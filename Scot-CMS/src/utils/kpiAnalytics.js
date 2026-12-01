// src/utils/kpiAnalytics.js
// Comprehensive KPI & SLA analytics engine combining Classroom Bookings, Equipment Bookings,
// Mobile App Mark-as-Read logs, Room Key Handover / Equipment Issue times, and Overdue SLA Warnings.

import { BOOKING_STATUS } from './constants';

export const shortenBuilding = (building) =>
  String(building || '').replace(/\s*\(.+\)/, '').trim() || 'Campus';

/**
 * Parse a local YYYY-MM-DD + HH:mm pair into a Date instance.
 */
export const parseBookingDateTime = (dateStr, timeStr) => {
  if (typeof dateStr !== 'string' || typeof timeStr !== 'string') return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  if (!y || !m || !d || Number.isNaN(hh) || Number.isNaN(mm)) return null;
  return new Date(y, m - 1, d, hh, mm, 0, 0);
};

/**
 * Convert 24h "08:30" into "8:30 AM".
 */
export const formatTime12h = (hhmm) => {
  if (!hhmm || typeof hhmm !== 'string' || !hhmm.includes(':')) return hhmm || '—';
  const [rawH, rawM] = hhmm.split(':').map(Number);
  if (Number.isNaN(rawH) || Number.isNaN(rawM)) return hhmm;
  const period = rawH >= 12 ? 'PM' : 'AM';
  const h12 = rawH % 12 || 12;
  return `${h12}:${String(rawM).padStart(2, '0')} ${period}`;
};

export const formatTimeRange12h = (startTime, endTime) => {
  if (!startTime && !endTime) return '—';
  return `${formatTime12h(startTime)} – ${formatTime12h(endTime)}`;
};

/**
 * Format an ISO timestamp or Firestore Timestamp into readable local clock time (e.g., "7:42 AM").
 */
export const formatClockTime = (isoOrTs) => {
  if (!isoOrTs) return '—';
  const dt =
    typeof isoOrTs?.toDate === 'function'
      ? isoOrTs.toDate()
      : typeof isoOrTs?.seconds === 'number'
        ? new Date(isoOrTs.seconds * 1000)
        : new Date(isoOrTs);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
};

/**
 * Minutes between an ISO action timestamp and the scheduled booking start time.
 * Positive = action completed BEFORE start (early / on time).
 * Negative = action completed AFTER start (late).
 */
export const computeMinutesBeforeStart = (dateStr, startTime, actionIso) => {
  if (!actionIso) return null;
  const startDt = parseBookingDateTime(dateStr, startTime);
  const actionDt = new Date(actionIso);
  if (!startDt || Number.isNaN(actionDt.getTime())) return null;
  return Math.round((startDt.getTime() - actionDt.getTime()) / 60000);
};

/**
 * Turnaround duration in minutes between Mark as Read and Done / Key Handover / Issued.
 */
export const computeTurnaroundMinutes = (readIso, doneIso) => {
  if (!readIso || !doneIso) return null;
  const r = new Date(readIso).getTime();
  const d = new Date(doneIso).getTime();
  if (Number.isNaN(r) || Number.isNaN(d)) return null;
  const diffMin = Math.round((d - r) / 60000);
  if (diffMin < -2) return null; // done happened significantly before read
  return Math.max(0, diffMin);
};

/**
 * Format a lead-time integer (minutes before start) into concise human label.
 */
export const formatLeadTime = (mins) => {
  if (typeof mins !== 'number' || Number.isNaN(mins)) return '—';
  if (mins === 0) return 'On start';
  const abs = Math.abs(mins);
  const hrs = Math.floor(abs / 60);
  const rem = abs % 60;
  const dur = hrs > 0 ? (rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`) : `${rem}m`;
  return mins > 0 ? `${dur} early` : `${dur} late`;
};

export const formatTurnaround = (mins) => {
  if (typeof mins !== 'number' || Number.isNaN(mins)) return '—';
  if (mins < 1) return '<1m';
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return hrs > 0 ? (rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`) : `${rem}m`;
};

const average = (nums) => {
  const valid = nums.filter((n) => typeof n === 'number' && !Number.isNaN(n));
  if (valid.length === 0) return null;
  return Math.round(valid.reduce((acc, n) => acc + n, 0) / valid.length);
};

const pct = (part, total) => (total > 0 ? Math.round((part / total) * 100) : 100);

export const getExecutiveGrade = (score) => {
  if (score >= 95) return { grade: 'A+', label: 'Outstanding', rgb: [16, 185, 129] };
  if (score >= 85) return { grade: 'A', label: 'Excellent', rgb: [34, 197, 94] };
  if (score >= 75) return { grade: 'B', label: 'Good', rgb: [59, 130, 246] };
  if (score >= 60) return { grade: 'C', label: 'Needs Improvement', rgb: [245, 158, 11] };
  return { grade: 'D', label: 'Critical Attention', rgb: [239, 68, 68] };
};

const summarizeGroup = (rows) => {
  const total = rows.length;
  const readRows = rows.filter((r) => r.isRead);
  const doneRows = rows.filter((r) => r.isDone);
  const readOnTimeRows = readRows.filter((r) => r.readOnTime === true);
  const doneOnTimeRows = doneRows.filter((r) => r.doneOnTime === true);
  const overdueRows = rows.filter((r) => r.isOverdue || r.warningSent);
  const warningRows = rows.filter((r) => r.warningSent);
  const lateDoneRows = doneRows.filter((r) => r.doneOnTime === false);

  const readRatePct = pct(readRows.length, total);
  const doneRatePct = pct(doneRows.length, total);
  const readOnTimePct = readRows.length > 0 ? pct(readOnTimeRows.length, readRows.length) : total === 0 ? 100 : 0;
  const doneOnTimePct = doneRows.length > 0 ? pct(doneOnTimeRows.length, doneRows.length) : total === 0 ? 100 : 0;

  const avgReadLeadMin = average(readRows.map((r) => r.readLeadMin));
  const avgDoneLeadMin = average(doneRows.map((r) => r.doneLeadMin));
  const avgTurnaroundMin = average(rows.map((r) => r.turnaroundMin));

  // Weighted SLA Score (0 - 100):
  // 35% Mark-as-Read Rate + 40% Completion (Key Handover / Issue) Rate + 25% On-Time SLA Ratio
  // minus small penalty per overdue breach.
  let slaScore = 100;
  if (total > 0) {
    const onTimeCombined = doneRows.length > 0 ? doneOnTimePct : readOnTimePct;
    const rawScore = readRatePct * 0.35 + doneRatePct * 0.4 + onTimeCombined * 0.25;
    const overduePenalty = Math.min(20, overdueRows.length * 4);
    slaScore = Math.max(0, Math.min(100, Math.round(rawScore - overduePenalty)));
  }

  return {
    total,
    readCount: readRows.length,
    unreadCount: total - readRows.length,
    readRatePct,
    readOnTimeCount: readOnTimeRows.length,
    readOnTimePct,
    doneCount: doneRows.length,
    pendingDoneCount: total - doneRows.length,
    doneRatePct,
    doneOnTimeCount: doneOnTimeRows.length,
    doneOnTimePct,
    lateDoneCount: lateDoneRows.length,
    overdueCount: overdueRows.length,
    warningEmailCount: warningRows.length,
    avgReadLeadMin,
    avgDoneLeadMin,
    avgTurnaroundMin,
    slaScore,
    gradeInfo: getExecutiveGrade(slaScore),
  };
};

/**
 * Build the complete KPI & Operations Report dataset for a selected date range.
 */
export const buildStaffKPIReport = ({
  roomBookings = [],
  equipmentBookings = [],
  staffAcks = [],
  roomReadinessMap = {},
  overdueWarningsMap = {},
  dateFrom = '',
  dateTo = '',
  now = new Date(),
}) => {
  const nowMs = now.getTime();
  const inRange = (dateStr) => {
    if (!dateStr) return false;
    if (dateFrom && dateStr < dateFrom) return false;
    if (dateTo && dateStr > dateTo) return false;
    return true;
  };

  // Index acknowledgements by bookingId + ackType (and also support doc ID fallback)
  const ackByKey = new Map();
  (staffAcks || []).forEach((a) => {
    if (!a) return;
    let bId = a.bookingId;
    let aType = a.ackType;
    if ((!bId || !aType) && typeof a.id === 'string') {
      const m = a.id.match(/^(?:room|equipment)_(.+?)_(read|room_ready|equipment_issued)$/);
      if (m) {
        bId = bId || m[1];
        aType = aType || m[2];
      }
    }
    if (bId && aType) {
      const key = `${bId}:${aType}`;
      const existing = ackByKey.get(key);
      // Keep the earliest recorded read timestamp if multiple entries ever exist
      if (
        !existing ||
        (a.acknowledgedAt &&
          existing.acknowledgedAt &&
          String(a.acknowledgedAt) < String(existing.acknowledgedAt))
      ) {
        ackByKey.set(key, a);
      }
    }
  });

  // 1. Classroom Bookings Detailed KPI Records
  const roomRows = (roomBookings || [])
    .filter(
      (b) =>
        b &&
        inRange(b.date) &&
        b.status !== BOOKING_STATUS.REJECTED &&
        b.status !== BOOKING_STATUS.CANCELLED
    )
    .map((b) => {
      const readAck = ackByKey.get(`${b.id}:read`) || null;
      const readyAck = ackByKey.get(`${b.id}:room_ready`) || null;
      const liveReady = roomReadinessMap?.[b.id] || null;
      const warnDoc = overdueWarningsMap?.[`room_${b.id}`] || overdueWarningsMap?.[b.id] || null;

      const isDone = Boolean(liveReady?.ready || readyAck);
      const doneAt = liveReady?.updatedAt || readyAck?.acknowledgedAt || null;
      const isRead = Boolean(readAck) || isDone;
      const readAt = readAck?.acknowledgedAt || (isDone ? doneAt : null);

      const readLeadMin =
        typeof readAck?.minutesBeforeStart === 'number'
          ? readAck.minutesBeforeStart
          : computeMinutesBeforeStart(b.date, b.startTime, readAt);
      const doneLeadMin =
        typeof readyAck?.minutesBeforeStart === 'number' && !liveReady?.updatedAt
          ? readyAck.minutesBeforeStart
          : computeMinutesBeforeStart(b.date, b.startTime, doneAt);

      const turnaroundMin = computeTurnaroundMinutes(readAck?.acknowledgedAt || null, doneAt);

      const readOnTime = isRead && readLeadMin !== null ? readLeadMin >= 0 : null;
      const doneOnTime = isDone && doneLeadMin !== null ? doneLeadMin >= 0 : null;

      const startDt = parseBookingDateTime(b.date, b.startTime);
      const hasStarted = Boolean(startDt && nowMs >= startDt.getTime());
      const warningSent = Boolean(warnDoc?.warningSent);
      const isOverdue = warningSent || (hasStarted && !isDone && !isRead) || (hasStarted && !isDone);

      let slaStatus = 'PENDING';
      let slaStatusLabel = 'Upcoming';
      if (isDone) {
        if (doneOnTime === false) {
          slaStatus = 'LATE_DONE';
          slaStatusLabel = 'Done Late';
        } else {
          slaStatus = 'ON_TIME';
          slaStatusLabel = 'On Time';
        }
      } else if (warningSent) {
        slaStatus = 'OVERDUE_WARNED';
        slaStatusLabel = 'Overdue · Warned';
      } else if (hasStarted) {
        slaStatus = 'OVERDUE_PENDING';
        slaStatusLabel = isRead ? 'Started · Key Pending' : 'Overdue · Unread';
      } else if (isRead) {
        slaStatus = 'READ_PENDING';
        slaStatusLabel = 'Read · Key Pending';
      }

      const readBy = readAck?.staffName || '';
      const doneBy = liveReady?.staffName || readyAck?.staffName || '';
      const staffName = doneBy || readBy || '—';

      return {
        id: b.id,
        type: 'room',
        typeLabel: 'Classroom',
        date: b.date,
        startTime: b.startTime || '',
        endTime: b.endTime || '',
        timeRange12h: formatTimeRange12h(b.startTime, b.endTime),
        title: b.room || 'Classroom',
        room: b.room || 'Classroom',
        building: b.building || 'Campus',
        buildingShort: shortenBuilding(b.building),
        subtitle: `${shortenBuilding(b.building)}${b.department ? ` · ${b.department}` : ''}`,
        department: b.department || 'General',
        bookedFor: b.bookedFor || b.inPersonLecturers || b.userName || b.userEmail || '—',
        bookedBy: b.userName || b.userEmail || '—',
        supervisorEmail: b.supervisorEmail || '',
        seats: b.seats || '',
        reason: b.reason || '—',
        specialRequirement: b.specialRequirement || '',
        status: b.status || 'Approved',
        isRead,
        readAt,
        readTimeLabel: formatClockTime(readAt),
        readSource: readAck?.readSource || (readAck ? 'manual' : isDone ? 'completed' : null),
        readSourceLabel:
          readAck?.readSource === 'scroll'
            ? 'Seen on scroll'
            : readAck
              ? 'Marked manually'
              : isDone
                ? 'On completion'
                : '',
        readLeadMin,
        readLeadLabel: formatLeadTime(readLeadMin),
        readOnTime,
        isDone,
        doneLabel: isDone ? 'Key Handed Over' : 'Pending Key',
        doneAt,
        doneTimeLabel: formatClockTime(doneAt),
        doneLeadMin,
        doneLeadLabel: formatLeadTime(doneLeadMin),
        doneOnTime,
        turnaroundMin,
        turnaroundLabel: formatTurnaround(turnaroundMin),
        readBy,
        doneBy,
        staffName,
        warningSent,
        warnedAt: warnDoc?.warnedAt || null,
        isOverdue,
        slaStatus,
        slaStatusLabel,
      };
    })
    .sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`));

  // 2. Equipment Bookings Detailed KPI Records
  const equipmentRows = (equipmentBookings || [])
    .filter(
      (b) =>
        b &&
        inRange(b.date) &&
        b.status !== BOOKING_STATUS.REJECTED &&
        b.status !== BOOKING_STATUS.CANCELLED
    )
    .map((b) => {
      const readAck = ackByKey.get(`${b.id}:read`) || null;
      const issuedAck = ackByKey.get(`${b.id}:equipment_issued`) || null;
      const warnDoc = overdueWarningsMap?.[`equipment_${b.id}`] || null;

      const isDone = Boolean(b.issued || issuedAck);
      const doneAt = b.issuedAt || issuedAck?.acknowledgedAt || null;
      const isRead = Boolean(readAck) || isDone;
      const readAt = readAck?.acknowledgedAt || (isDone ? doneAt : null);

      const readLeadMin =
        typeof readAck?.minutesBeforeStart === 'number'
          ? readAck.minutesBeforeStart
          : computeMinutesBeforeStart(b.date, b.startTime, readAt);
      const doneLeadMin =
        typeof issuedAck?.minutesBeforeStart === 'number' && !b.issuedAt
          ? issuedAck.minutesBeforeStart
          : computeMinutesBeforeStart(b.date, b.startTime, doneAt);

      const turnaroundMin = computeTurnaroundMinutes(readAck?.acknowledgedAt || null, doneAt);

      const readOnTime = isRead && readLeadMin !== null ? readLeadMin >= 0 : null;
      const doneOnTime = isDone && doneLeadMin !== null ? doneLeadMin >= 0 : null;

      const startDt = parseBookingDateTime(b.date, b.startTime);
      const hasStarted = Boolean(startDt && nowMs >= startDt.getTime());
      const warningSent = Boolean(warnDoc?.warningSent);
      const isOverdue = warningSent || (hasStarted && !isDone);

      let slaStatus = 'PENDING';
      let slaStatusLabel = 'Upcoming';
      if (isDone) {
        if (doneOnTime === false) {
          slaStatus = 'LATE_DONE';
          slaStatusLabel = 'Issued Late';
        } else {
          slaStatus = 'ON_TIME';
          slaStatusLabel = 'On Time';
        }
      } else if (warningSent) {
        slaStatus = 'OVERDUE_WARNED';
        slaStatusLabel = 'Overdue · Warned';
      } else if (hasStarted) {
        slaStatus = 'OVERDUE_PENDING';
        slaStatusLabel = isRead ? 'Started · Not Issued' : 'Overdue · Unread';
      } else if (isRead) {
        slaStatus = 'READ_PENDING';
        slaStatusLabel = 'Read · Pending Issue';
      }

      const itemsSummary =
        b.itemsSummary ||
        (Array.isArray(b.items) ? b.items.map((i) => `${i.name} ×${i.quantity || 1}`).join(', ') : 'Equipment');

      const readBy = readAck?.staffName || '';
      const doneBy = issuedAck?.staffName || (isDone ? 'Campus Staff' : '');
      const staffName = doneBy || readBy || '—';

      return {
        id: b.id,
        type: 'equipment',
        typeLabel: 'Equipment',
        date: b.date,
        startTime: b.startTime || '',
        endTime: b.endTime || '',
        timeRange12h: formatTimeRange12h(b.startTime, b.endTime),
        title: itemsSummary,
        itemsSummary,
        items: b.items || [],
        location: b.location || 'Campus',
        building: b.location || 'Campus',
        buildingShort: shortenBuilding(b.location || 'Campus'),
        subtitle: `${b.location || 'Campus'}${b.department ? ` · ${b.department}` : ''}`,
        department: b.department || 'General',
        bookedFor: b.bookedFor || b.userName || b.userEmail || '—',
        bookedBy: b.userName || b.userEmail || '—',
        supervisorEmail: b.supervisorEmail || '',
        reason: b.reason || '—',
        specialRequirement: b.specialRequirement || '',
        status: b.status || 'Approved',
        isRead,
        readAt,
        readTimeLabel: formatClockTime(readAt),
        readSource: readAck?.readSource || (readAck ? 'manual' : isDone ? 'completed' : null),
        readSourceLabel:
          readAck?.readSource === 'scroll'
            ? 'Seen on scroll'
            : readAck
              ? 'Marked manually'
              : isDone
                ? 'On issue'
                : '',
        readLeadMin,
        readLeadLabel: formatLeadTime(readLeadMin),
        readOnTime,
        isDone,
        doneLabel: isDone ? 'Issued' : 'Pending Handover',
        doneAt,
        doneTimeLabel: formatClockTime(doneAt),
        doneLeadMin,
        doneLeadLabel: formatLeadTime(doneLeadMin),
        doneOnTime,
        turnaroundMin,
        turnaroundLabel: formatTurnaround(turnaroundMin),
        readBy,
        doneBy,
        staffName,
        warningSent,
        warnedAt: warnDoc?.warnedAt || null,
        isOverdue,
        slaStatus,
        slaStatusLabel,
      };
    })
    .sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`));

  const allRows = [...roomRows, ...equipmentRows].sort((a, b) =>
    `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`)
  );

  // 3. Executive Summaries
  const combinedSummary = summarizeGroup(allRows);
  const roomsSummary = summarizeGroup(roomRows);
  const equipmentSummary = summarizeGroup(equipmentRows);

  // 4. Staff Accountability Leaderboard
  const staffMap = new Map();
  allRows.forEach((r) => {
    const names = new Set();
    if (r.readBy) names.add(r.readBy);
    if (r.doneBy) names.add(r.doneBy);
    if (names.size === 0 && r.staffName && r.staffName !== '—') names.add(r.staffName);

    names.forEach((name) => {
      if (!staffMap.has(name)) {
        staffMap.set(name, {
          staffName: name,
          readCount: 0,
          roomsReady: 0,
          equipmentIssued: 0,
          totalHandled: 0,
          onTimeCount: 0,
          timedActions: 0,
          leadMins: [],
          turnaroundMins: [],
        });
      }
      const entry = staffMap.get(name);
      const didRead = r.readBy === name || (!r.readBy && r.isRead && r.staffName === name);
      const didDone = r.doneBy === name || (!r.doneBy && r.isDone && r.staffName === name);

      if (didRead) entry.readCount += 1;
      if (didDone) {
        if (r.type === 'room') entry.roomsReady += 1;
        else entry.equipmentIssued += 1;
      }
      entry.totalHandled += 1;

      const lead = didDone ? r.doneLeadMin : r.readLeadMin;
      if (typeof lead === 'number') {
        entry.timedActions += 1;
        entry.leadMins.push(lead);
        if (lead >= 0) entry.onTimeCount += 1;
      }
      if (didDone && typeof r.turnaroundMin === 'number') {
        entry.turnaroundMins.push(r.turnaroundMin);
      }
    });
  });

  const staffLeaderboard = Array.from(staffMap.values())
    .map((s) => ({
      staffName: s.staffName,
      readCount: s.readCount,
      roomsReady: s.roomsReady,
      equipmentIssued: s.equipmentIssued,
      totalHandled: s.totalHandled,
      onTimePct: s.timedActions > 0 ? pct(s.onTimeCount, s.timedActions) : 100,
      avgLeadMin: average(s.leadMins),
      avgTurnaroundMin: average(s.turnaroundMins),
    }))
    .sort((a, b) => b.totalHandled - a.totalHandled || b.onTimePct - a.onTimePct);

  // 5. Building / Venue Breakdown
  const buildingMap = new Map();
  allRows.forEach((r) => {
    const key = r.type === 'room' ? r.buildingShort : `Venue: ${r.location}`;
    if (!buildingMap.has(key)) buildingMap.set(key, []);
    buildingMap.get(key).push(r);
  });
  const byBuilding = Array.from(buildingMap.entries())
    .map(([name, rows]) => ({ name, ...summarizeGroup(rows) }))
    .sort((a, b) => b.total - a.total);

  // 6. Department Breakdown
  const deptMap = new Map();
  allRows.forEach((r) => {
    const key = r.department || 'General';
    if (!deptMap.has(key)) deptMap.set(key, []);
    deptMap.get(key).push(r);
  });
  const byDepartment = Array.from(deptMap.entries())
    .map(([name, rows]) => ({ name, ...summarizeGroup(rows) }))
    .sort((a, b) => b.total - a.total);

  // 7. Daily Trend Breakdown
  const dateMap = new Map();
  allRows.forEach((r) => {
    if (!dateMap.has(r.date)) dateMap.set(r.date, []);
    dateMap.get(r.date).push(r);
  });
  const byDate = Array.from(dateMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, rows]) => ({
      date,
      roomCount: rows.filter((r) => r.type === 'room').length,
      equipmentCount: rows.filter((r) => r.type === 'equipment').length,
      ...summarizeGroup(rows),
    }));

  // 8. Automated Executive Insights & Recommendations
  const insights = [];
  if (combinedSummary.total === 0) {
    insights.push('No active classroom or equipment bookings were scheduled during the selected reporting window.');
  } else {
    insights.push(
      `Overall Operations SLA Grade is ${combinedSummary.gradeInfo.grade} (${combinedSummary.slaScore}/100) across ${combinedSummary.total} scheduled tasks (${roomsSummary.total} classrooms, ${equipmentSummary.total} equipment handovers).`
    );
    if (combinedSummary.avgReadLeadMin !== null) {
      insights.push(
        `Supporting staff acknowledged ${combinedSummary.readCount}/${combinedSummary.total} tasks (${combinedSummary.readRatePct}% Mark-as-Read rate), averaging ${formatLeadTime(combinedSummary.avgReadLeadMin)} relative to session start.`
      );
    }
    if (combinedSummary.avgDoneLeadMin !== null) {
      insights.push(
        `Class Key Handover & Equipment Issue completion reached ${combinedSummary.doneRatePct}% (${combinedSummary.doneCount}/${combinedSummary.total}), averaging ${formatLeadTime(combinedSummary.avgDoneLeadMin)}${
          combinedSummary.avgTurnaroundMin !== null
            ? ` with an average Read-to-Done turnaround of ${formatTurnaround(combinedSummary.avgTurnaroundMin)}`
            : ''
        }.`
      );
    }
    if (combinedSummary.overdueCount > 0) {
      const topOverdue = allRows
        .filter((r) => r.isOverdue || r.warningSent)
        .slice(0, 3)
        .map((r) => `${r.title} (${r.date} ${formatTime12h(r.startTime)})`)
        .join(', ');
      insights.push(
        `SLA Alert: ${combinedSummary.overdueCount} booking(s) missed start-time readiness${
          combinedSummary.warningEmailCount > 0
            ? ` (${combinedSummary.warningEmailCount} urgent manager warning email(s) sent)`
            : ''
        } — e.g., ${topOverdue}.`
      );
    } else {
      insights.push('Zero overdue SLA breaches recorded during this period — all active sessions met start-time readiness targets.');
    }
    if (staffLeaderboard.length > 0) {
      const top = staffLeaderboard[0];
      insights.push(
        `Top contributor: ${top.staffName} handled ${top.totalHandled} task(s) (${top.roomsReady} room keys, ${top.equipmentIssued} equipment issues) with ${top.onTimePct}% on-time SLA compliance.`
      );
    }
  }

  return {
    period: {
      dateFrom: dateFrom || (byDate[0]?.date ?? ''),
      dateTo: dateTo || (byDate[byDate.length - 1]?.date ?? ''),
    },
    summary: combinedSummary,
    roomsSummary,
    equipmentSummary,
    roomRows,
    equipmentRows,
    allRows,
    staffLeaderboard,
    byBuilding,
    byDepartment,
    byDate,
    insights,
  };
};
