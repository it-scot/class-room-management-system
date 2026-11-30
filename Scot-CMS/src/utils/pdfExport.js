// src/utils/pdfExport.js
// Generates daily classroom booking schedule PDF grouped by Room.

import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { format } from 'date-fns';
import { APP_NAME, BOOKING_STATUS } from './constants';
import { formatDate } from './dateHelpers';
import { formatLeadTime, formatTurnaround } from './kpiAnalytics';

const shortenBuilding = (building) => (building || '').replace(/ \(.+\)/, '').trim();

/**
 * Download a formatted PDF report of all active classroom bookings for a selected date.
 * Columns: Room | Time | Department | Booked For | Reason | Seats | Building | Special Request
 * Grouped by Room with bookings ordered by start time.
 */
export const downloadDailyBookingsPDF = (bookings, selectedDate) => {
  const activeDayBookings = (bookings || [])
    .filter(
      b =>
        b.date === selectedDate &&
        b.status !== BOOKING_STATUS.REJECTED &&
        b.status !== BOOKING_STATUS.CANCELLED
    )
    .sort((a, b) => {
      const bComp = shortenBuilding(a.building).localeCompare(shortenBuilding(b.building));
      if (bComp !== 0) return bComp;
      const rComp = (a.room || '').localeCompare(b.room || '');
      if (rComp !== 0) return rComp;
      return (a.startTime || '').localeCompare(b.startTime || '');
    });

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header Banner
  doc.setFillColor(15, 23, 42); // slate-900
  doc.rect(0, 0, pageWidth, 28, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(APP_NAME, 14, 12);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(148, 163, 184);
  doc.text('Daily Classroom Booking Schedule (Security & Supporting Staff Report)', 14, 19);

  // Date & Total badge on right
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(`Date: ${formatDate(selectedDate, 'EEEE, dd MMM yyyy')}`, pageWidth - 14, 12, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `Total Bookings: ${activeDayBookings.length}   |   Generated: ${format(new Date(), 'dd MMM yyyy, hh:mm a')}`,
    pageWidth - 14,
    19,
    { align: 'right' }
  );

  if (activeDayBookings.length === 0) {
    doc.setTextColor(71, 85, 105);
    doc.setFontSize(13);
    doc.text(`No classroom bookings scheduled for ${formatDate(selectedDate)}.`, 14, 45);
    doc.save(`SCOT_Classroom_Schedule_${selectedDate}.pdf`);
    return;
  }

  // Group bookings by Building + Room
  const grouped = new Map();
  activeDayBookings.forEach((b) => {
    const key = `${shortenBuilding(b.building)}||${b.room || 'Unknown Room'}`;
    if (!grouped.has(key)) {
      grouped.set(key, {
        room: b.room || 'Unknown Room',
        building: shortenBuilding(b.building),
        rows: [],
      });
    }
    grouped.get(key).rows.push(b);
  });

  // Build table body rows matching the exact grouped structure:
  // Room group header row followed by indented time rows
  const tableBody = [];
  for (const group of grouped.values()) {
    tableBody.push([
      {
        content: `${group.room} (${group.building})`,
        colSpan: 8,
        styles: {
          fillColor: [224, 231, 255], // indigo-100
          textColor: [30, 27, 75],    // indigo-950
          fontStyle: 'bold',
          fontSize: 9.5,
          cellPadding: { top: 2.5, bottom: 2.5, left: 3, right: 3 },
        },
      },
    ]);

    group.rows.forEach((b) => {
      const bookedFor = b.bookedFor || b.inPersonLecturers || b.userEmail || '—';
      tableBody.push([
        '', // Room shown in group header above
        `${b.startTime} - ${b.endTime}`,
        b.department || '—',
        bookedFor,
        b.reason || '—',
        b.seats ? String(b.seats) : '—',
        shortenBuilding(b.building) || '—',
        b.specialRequirement || '—',
      ]);
    });
  }

  autoTable(doc, {
    startY: 33,
    head: [[
      'Room',
      'Time',
      'Department',
      'Booked For',
      'Reason',
      'Seats',
      'Building',
      'Special Request',
    ]],
    body: tableBody,
    theme: 'grid',
    headStyles: {
      fillColor: [79, 70, 229], // primary-600
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 9,
      halign: 'left',
    },
    styles: {
      fontSize: 8.5,
      cellPadding: 2.5,
      valign: 'middle',
      textColor: [30, 41, 59],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
    },
    columnStyles: {
      0: { cellWidth: 28 },
      1: { cellWidth: 26, fontStyle: 'bold' },
      2: { cellWidth: 36 },
      3: { cellWidth: 48 },
      4: { cellWidth: 34 },
      5: { cellWidth: 15, halign: 'center' },
      6: { cellWidth: 24 },
      7: { cellWidth: 'auto' },
    },
    didDrawPage: (data) => {
      const pageCount = doc.internal.getNumberOfPages();
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `${APP_NAME} · Page ${data.pageNumber} of ${pageCount}`,
        pageWidth / 2,
        doc.internal.pageSize.getHeight() - 6,
        { align: 'center' }
      );
    },
  });

  doc.save(`SCOT_Classroom_Schedule_${selectedDate}.pdf`);
};

// Sanitize text for jsPDF Helvetica (WinAnsi) so no garbled Unicode glyphs appear
const pdfSafe = (val) =>
  String(val ?? '—')
    .replace(/[–—]/g, '-')
    .replace(/→/g, '->')
    .replace(/×/g, 'x')
    .replace(/·/g, '|')
    .replace(/•/g, '-')
    .replace(/[^\x20-\x7E\n]/g, '')
    .trim() || '-';

const formatPeriodLabel = (dateFrom, dateTo) => {
  if (dateFrom && dateTo && dateFrom === dateTo) {
    return formatDate(dateFrom, 'EEEE, dd MMM yyyy');
  }
  if (dateFrom && dateTo) {
    return `${formatDate(dateFrom, 'dd MMM yyyy')} to ${formatDate(dateTo, 'dd MMM yyyy')}`;
  }
  if (dateFrom) return `From ${formatDate(dateFrom, 'dd MMM yyyy')}`;
  if (dateTo) return `Up to ${formatDate(dateTo, 'dd MMM yyyy')}`;
  return 'All Recorded Dates';
};

const drawSectionTitle = (doc, y, numberLabel, title, subtitle) => {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  let curY = y;
  if (curY > pageHeight - 40) {
    doc.addPage();
    curY = 16;
  }

  // Accent pill
  doc.setFillColor(79, 70, 229); // indigo-600
  doc.roundedRect(12, curY - 4, 7, 5.5, 1.2, 1.2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(255, 255, 255);
  doc.text(String(numberLabel), 15.5, curY - 0.3, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(pdfSafe(title), 21.5, curY);

  if (subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(pdfSafe(subtitle), pageWidth - 12, curY, { align: 'right' });
  }

  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.line(12, curY + 2, pageWidth - 12, curY + 2);
  return curY + 5.5;
};

const styleSlaCell = (data, colIdx) => {
  if (data.section !== 'body' || data.column.index !== colIdx) return;
  const val = String(data.cell.raw || '').toLowerCase();
  data.cell.styles.fontStyle = 'bold';
  data.cell.styles.halign = 'center';
  if (val.includes('on time')) {
    data.cell.styles.fillColor = [220, 252, 231]; // green-100
    data.cell.styles.textColor = [22, 101, 52];   // green-800
  } else if (val.includes('overdue') || val.includes('warned')) {
    data.cell.styles.fillColor = [254, 226, 226]; // red-100
    data.cell.styles.textColor = [153, 27, 27];   // red-800
  } else if (val.includes('late') || val.includes('started')) {
    data.cell.styles.fillColor = [254, 243, 199]; // amber-100
    data.cell.styles.textColor = [146, 64, 14];   // amber-800
  } else if (val.includes('read')) {
    data.cell.styles.fillColor = [219, 234, 254]; // blue-100
    data.cell.styles.textColor = [30, 64, 175];   // blue-800
  } else {
    data.cell.styles.fillColor = [241, 245, 249]; // slate-100
    data.cell.styles.textColor = [71, 85, 105];   // slate-600
  }
};

/**
 * Generates and downloads a comprehensive, multi-section Executive KPI & Operations Analysis PDF
 * combining Classroom Bookings, Equipment Bookings, Mobile App Mark-as-Read times, Key Handover /
 * Issue times, Read-to-Done turnarounds, Overdue SLA warnings, and Staff Accountability metrics.
 */
export const downloadComprehensiveKPIReportPDF = (
  kpiReport,
  { generatedBy = 'Admin', saveFile = true } = {}
) => {
  const {
    period = {},
    summary,
    roomsSummary,
    equipmentSummary,
    roomRows = [],
    equipmentRows = [],
    staffLeaderboard = [],
    byBuilding = [],
    byDepartment = [],
    byDate = [],
    insights = [],
  } = kpiReport;

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth(); // 297mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 210mm
  const marginX = 12;
  const usableWidth = pageWidth - marginX * 2;

  // ── 1. TOP EXECUTIVE HEADER BANNER ────────────────────────────────────────
  doc.setFillColor(15, 23, 42); // slate-900
  doc.rect(0, 0, pageWidth, 30, 'F');
  doc.setFillColor(79, 70, 229); // indigo-600 accent bar
  doc.rect(0, 30, pageWidth, 1.8, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15.5);
  doc.text(pdfSafe(`${APP_NAME} - Operations & Staff KPI Report`), marginX, 11.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(148, 163, 184);
  doc.text(
    'Supporting Staff Mobile Accountability: Mark-as-Read Times, Class Key Handover, Equipment Issue & SLA Analysis',
    marginX,
    18
  );

  doc.setFontSize(8.2);
  doc.setTextColor(203, 213, 225);
  doc.text(
    pdfSafe(
      `Reporting Period: ${formatPeriodLabel(period.dateFrom, period.dateTo)}   |   Generated: ${format(
        new Date(),
        'dd MMM yyyy, hh:mm a'
      )}   |   Prepared By: ${generatedBy}`
    ),
    marginX,
    25
  );

  // Executive SLA Grade Pill (top right)
  const [grR, grG, grB] = summary.gradeInfo.rgb;
  doc.setFillColor(grR, grG, grB);
  doc.roundedRect(pageWidth - marginX - 44, 6.5, 44, 17, 2.5, 2.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.text('OVERALL SLA GRADE', pageWidth - marginX - 22, 11.2, { align: 'center' });
  doc.setFontSize(13.5);
  doc.text(`${summary.gradeInfo.grade}  (${summary.slaScore}%)`, pageWidth - marginX - 22, 18.2, {
    align: 'center',
  });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.text(pdfSafe(summary.gradeInfo.label.toUpperCase()), pageWidth - marginX - 22, 22.1, {
    align: 'center',
  });

  // ── 2. SIX EXECUTIVE KPI SCORECARD CARDS ──────────────────────────────────
  const cards = [
    {
      label: 'TOTAL SCHEDULED',
      value: String(summary.total),
      sub: `${roomsSummary.total} Rooms | ${equipmentSummary.total} Equip`,
      accent: [79, 70, 229],
    },
    {
      label: 'MARK-AS-READ RATE',
      value: `${summary.readRatePct}%`,
      sub: `${summary.readCount}/${summary.total} | Avg ${pdfSafe(formatLeadTime(summary.avgReadLeadMin))}`,
      accent: [16, 185, 129],
    },
    {
      label: 'KEY & ISSUE DONE RATE',
      value: `${summary.doneRatePct}%`,
      sub: `${summary.doneCount}/${summary.total} | Avg ${pdfSafe(formatLeadTime(summary.avgDoneLeadMin))}`,
      accent: [14, 165, 233],
    },
    {
      label: 'ON-TIME COMPLETION',
      value: `${summary.doneOnTimePct}%`,
      sub: `Read->Done Avg: ${pdfSafe(formatTurnaround(summary.avgTurnaroundMin))}`,
      accent: [99, 102, 241],
    },
    {
      label: 'PENDING / UNREAD',
      value: `${summary.unreadCount} / ${summary.pendingDoneCount}`,
      sub: 'Unread / Pending Done',
      accent: summary.unreadCount > 0 ? [245, 158, 11] : [16, 185, 129],
    },
    {
      label: 'OVERDUE & WARNINGS',
      value: String(summary.overdueCount),
      sub: `${summary.warningEmailCount} manager email(s) sent`,
      accent: summary.overdueCount > 0 ? [239, 68, 68] : [16, 185, 129],
    },
  ];

  const cardGap = 3.2;
  const cardW = (usableWidth - cardGap * (cards.length - 1)) / cards.length;
  const cardY = 35.5;
  const cardH = 21;

  cards.forEach((c, idx) => {
    const x = marginX + idx * (cardW + cardGap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.roundedRect(x, cardY, cardW, cardH, 2, 2, 'FD');

    doc.setFillColor(...c.accent);
    doc.rect(x, cardY, cardW, 1.8, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(100, 116, 139);
    doc.text(c.label, x + 2.8, cardY + 6);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.5);
    doc.setTextColor(15, 23, 42);
    doc.text(c.value, x + 2.8, cardY + 13.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(71, 85, 105);
    doc.text(pdfSafe(c.sub), x + 2.8, cardY + 18.5, { maxWidth: cardW - 5.2 });
  });

  // ── 3. EXECUTIVE INSIGHTS CALLOUT BOX ─────────────────────────────────────
  let curY = cardY + cardH + 5;
  const insightLines = [];
  insights.forEach((line) => {
    const wrapped = doc.splitTextToSize(`- ${pdfSafe(line)}`, usableWidth - 10);
    insightLines.push(...wrapped);
  });
  const insightBoxH = Math.max(15, 9 + insightLines.length * 4.2);

  doc.setFillColor(238, 242, 255); // indigo-50
  doc.setDrawColor(199, 210, 254); // indigo-200
  doc.roundedRect(marginX, curY, usableWidth, insightBoxH, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(49, 46, 129);
  doc.text('EXECUTIVE ANALYSIS & KEY TAKEAWAYS', marginX + 4, curY + 5.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(30, 41, 59);
  insightLines.forEach((txt, i) => {
    doc.text(txt, marginX + 4, curY + 10 + i * 4.2);
  });

  curY += insightBoxH + 8;

  // ── SECTION 1: OPERATIONS PERFORMANCE COMPARISON TABLE ────────────────────
  curY = drawSectionTitle(
    doc,
    curY,
    '1',
    'Operations Performance Summary (Classrooms vs. Equipment)',
    'Response timing & SLA compliance split'
  );

  const buildSplitRow = (label, grp) => [
    label,
    String(grp.total),
    `${grp.readCount} (${grp.readRatePct}%)`,
    pdfSafe(formatLeadTime(grp.avgReadLeadMin)),
    `${grp.doneCount} (${grp.doneRatePct}%)`,
    pdfSafe(formatLeadTime(grp.avgDoneLeadMin)),
    pdfSafe(formatTurnaround(grp.avgTurnaroundMin)),
    `${grp.doneOnTimePct}%`,
    `${grp.overdueCount} (${grp.warningEmailCount} alert)`,
    `${grp.gradeInfo.grade} (${grp.slaScore}%)`,
  ];

  autoTable(doc, {
    startY: curY,
    margin: { left: marginX, right: marginX },
    head: [[
      'Service Category',
      'Scheduled',
      'Marked Read',
      'Avg Read Lead',
      'Done / Issued',
      'Avg Done Lead',
      'Read->Done',
      'On-Time %',
      'Overdue (Alerts)',
      'SLA Score',
    ]],
    body: [
      buildSplitRow('Classroom Bookings (Keys & Prep)', roomsSummary),
      buildSplitRow('Equipment Bookings (Handover)', equipmentSummary),
      buildSplitRow('Combined Campus Operations', summary),
    ],
    theme: 'grid',
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.8,
      cellPadding: 2.3,
    },
    styles: {
      fontSize: 7.8,
      cellPadding: 2.2,
      textColor: [30, 41, 59],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.row.index === 2) {
        data.cell.styles.fillColor = [241, 245, 249];
        data.cell.styles.fontStyle = 'bold';
      }
    },
  });

  curY = (doc.lastAutoTable?.finalY || curY) + 9;

  // ── SECTION 2: SUPPORTING STAFF ACCOUNTABILITY LEADERBOARD ────────────────
  curY = drawSectionTitle(
    doc,
    curY,
    '2',
    'Supporting Staff Accountability & Performance Breakdown',
    `${staffLeaderboard.length} active staff member(s)`
  );

  const staffBody =
    staffLeaderboard.length > 0
      ? staffLeaderboard.map((s) => [
          pdfSafe(s.staffName),
          String(s.totalHandled),
          String(s.readCount),
          String(s.roomsReady),
          String(s.equipmentIssued),
          `${s.onTimePct}%`,
          pdfSafe(formatLeadTime(s.avgLeadMin)),
          pdfSafe(formatTurnaround(s.avgTurnaroundMin)),
        ])
      : [['No mobile staff acknowledgements logged during this period.', '-', '-', '-', '-', '-', '-', '-']];

  autoTable(doc, {
    startY: curY,
    margin: { left: marginX, right: marginX },
    head: [[
      'Supporting Staff Name',
      'Tasks Handled',
      'Marked Read',
      'Rooms Ready (Keys)',
      'Equipment Issued',
      'On-Time SLA %',
      'Avg Lead Time',
      'Avg Read->Done',
    ]],
    body: staffBody,
    theme: 'striped',
    headStyles: {
      fillColor: [15, 118, 110], // teal-700
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.8,
      cellPadding: 2.2,
    },
    styles: {
      fontSize: 7.8,
      cellPadding: 2.1,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    columnStyles: {
      0: { fontStyle: 'bold' },
      1: { halign: 'center' },
      2: { halign: 'center' },
      3: { halign: 'center' },
      4: { halign: 'center' },
      5: { halign: 'center', fontStyle: 'bold' },
      6: { halign: 'center' },
      7: { halign: 'center' },
    },
  });

  // ── SECTION 3: CLASSROOM BOOKINGS & KEY HANDOVER DETAILED LOG ─────────────
  doc.addPage();
  curY = drawSectionTitle(
    doc,
    16,
    '3',
    'Classroom Bookings - Mark-as-Read & Key Handover Detailed Log',
    `${roomRows.length} active classroom booking(s)`
  );

  const roomBody =
    roomRows.length > 0
      ? roomRows.map((r) => [
          pdfSafe(r.date),
          pdfSafe(r.timeRange12h),
          pdfSafe(`${r.room}\n${r.buildingShort}${r.seats ? ` (${r.seats} seats)` : ''}`),
          pdfSafe(`${r.department}\nFor: ${r.bookedFor}`),
          pdfSafe(
            r.specialRequirement ? `${r.reason}\nNote: ${r.specialRequirement}` : r.reason
          ),
          r.isRead
            ? pdfSafe(`${r.readTimeLabel}\n(${r.readLeadLabel})`)
            : 'Not Read',
          r.isDone
            ? pdfSafe(`${r.doneTimeLabel}\n(${r.doneLeadLabel})`)
            : 'Pending Key',
          pdfSafe(r.turnaroundLabel),
          pdfSafe(r.staffName),
          pdfSafe(r.slaStatusLabel),
        ])
      : [['No active classroom bookings in this period.', '', '', '', '', '', '', '', '', '']];

  autoTable(doc, {
    startY: curY,
    margin: { left: marginX, right: marginX, bottom: 14 },
    head: [[
      'Date',
      'Class Time',
      'Room & Building',
      'Dept & Booked For',
      'Reason / Request',
      'Mark as Read\n(Lead Time)',
      'Done / Key Time\n(Lead Time)',
      'Read->\nDone',
      'Staff',
      'SLA Status',
    ]],
    body: roomBody,
    theme: 'grid',
    headStyles: {
      fillColor: [79, 70, 229], // indigo-600
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.4,
      cellPadding: 2,
    },
    styles: {
      fontSize: 7.2,
      cellPadding: 1.9,
      valign: 'middle',
      textColor: [30, 41, 59],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      overflow: 'linebreak',
    },
    columnStyles: {
      0: { cellWidth: 19, halign: 'center' },
      1: { cellWidth: 27, fontStyle: 'bold' },
      2: { cellWidth: 31 },
      3: { cellWidth: 37 },
      4: { cellWidth: 39 },
      5: { cellWidth: 26, halign: 'center' },
      6: { cellWidth: 26, halign: 'center' },
      7: { cellWidth: 14, halign: 'center' },
      8: { cellWidth: 25 },
      9: { cellWidth: 29 },
    },
    didParseCell: (data) => styleSlaCell(data, 9),
  });

  // ── SECTION 4: EQUIPMENT BOOKINGS & ISSUE DETAILED LOG ────────────────────
  curY = (doc.lastAutoTable?.finalY || 16) + 10;
  if (curY > pageHeight - 55) {
    doc.addPage();
    curY = 16;
  }
  curY = drawSectionTitle(
    doc,
    curY,
    '4',
    'Equipment Bookings - Mark-as-Read & Handover Issue Log',
    `${equipmentRows.length} active equipment request(s)`
  );

  const eqBody =
    equipmentRows.length > 0
      ? equipmentRows.map((e) => [
          pdfSafe(e.date),
          pdfSafe(e.timeRange12h),
          pdfSafe(e.itemsSummary),
          pdfSafe(`${e.location}\n${e.department}`),
          pdfSafe(
            `For: ${e.bookedFor}\n${e.reason}${e.specialRequirement ? ` | Note: ${e.specialRequirement}` : ''}`
          ),
          e.isRead
            ? pdfSafe(`${e.readTimeLabel}\n(${e.readLeadLabel})`)
            : 'Not Read',
          e.isDone
            ? pdfSafe(`${e.doneTimeLabel}\n(${e.doneLeadLabel})`)
            : 'Pending Issue',
          pdfSafe(e.turnaroundLabel),
          pdfSafe(e.staffName),
          pdfSafe(e.slaStatusLabel),
        ])
      : [['No active equipment bookings in this period.', '', '', '', '', '', '', '', '', '']];

  autoTable(doc, {
    startY: curY,
    margin: { left: marginX, right: marginX, bottom: 14 },
    head: [[
      'Date',
      'Session Time',
      'Equipment Requested',
      'Venue & Dept',
      'Booked For & Reason',
      'Mark as Read\n(Lead Time)',
      'Issued / Done\n(Lead Time)',
      'Read->\nDone',
      'Staff',
      'SLA Status',
    ]],
    body: eqBody,
    theme: 'grid',
    headStyles: {
      fillColor: [8, 145, 178], // cyan-600
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.4,
      cellPadding: 2,
    },
    styles: {
      fontSize: 7.2,
      cellPadding: 1.9,
      valign: 'middle',
      textColor: [30, 41, 59],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      overflow: 'linebreak',
    },
    columnStyles: {
      0: { cellWidth: 19, halign: 'center' },
      1: { cellWidth: 27, fontStyle: 'bold' },
      2: { cellWidth: 38 },
      3: { cellWidth: 30 },
      4: { cellWidth: 39 },
      5: { cellWidth: 26, halign: 'center' },
      6: { cellWidth: 26, halign: 'center' },
      7: { cellWidth: 14, halign: 'center' },
      8: { cellWidth: 25 },
      9: { cellWidth: 29 },
    },
    didParseCell: (data) => styleSlaCell(data, 9),
  });

  // ── SECTION 5: BUILDING / DEPARTMENT & DAILY TREND ANALYTICS ──────────────
  if (byDate.length > 0 || byBuilding.length > 0) {
    curY = (doc.lastAutoTable?.finalY || 16) + 10;
    if (curY > pageHeight - 60) {
      doc.addPage();
      curY = 16;
    }
    curY = drawSectionTitle(
      doc,
      curY,
      '5',
      'Daily Trend, Building & Department Compliance Breakdown',
      `${byDate.length} day(s) | ${byBuilding.length} location(s) | ${byDepartment.length} dept(s)`
    );

    if (byDate.length > 0) {
      autoTable(doc, {
        startY: curY,
        margin: { left: marginX, right: marginX, bottom: 14 },
        head: [[
          'Date',
          'Rooms',
          'Equipment',
          'Total Tasks',
          'Marked Read (%)',
          'Done / Issued (%)',
          'Avg Read Lead',
          'Avg Done Lead',
          'Overdue',
          'Daily SLA',
        ]],
        body: byDate.map((d) => [
          pdfSafe(d.date),
          String(d.roomCount),
          String(d.equipmentCount),
          String(d.total),
          `${d.readCount} (${d.readRatePct}%)`,
          `${d.doneCount} (${d.doneRatePct}%)`,
          pdfSafe(formatLeadTime(d.avgReadLeadMin)),
          pdfSafe(formatLeadTime(d.avgDoneLeadMin)),
          String(d.overdueCount),
          `${d.gradeInfo.grade} (${d.slaScore}%)`,
        ]),
        theme: 'striped',
        headStyles: {
          fillColor: [51, 65, 85],
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          fontSize: 7.5,
          cellPadding: 2,
        },
        styles: {
          fontSize: 7.5,
          cellPadding: 1.9,
          halign: 'center',
          textColor: [30, 41, 59],
          lineColor: [226, 232, 240],
          lineWidth: 0.2,
        },
        columnStyles: {
          0: { halign: 'left', fontStyle: 'bold' },
          9: { fontStyle: 'bold' },
        },
      });
      curY = (doc.lastAutoTable?.finalY || curY) + 7;
    }

    if (byDepartment.length > 0) {
      if (curY > pageHeight - 45) {
        doc.addPage();
        curY = 16;
      }
      autoTable(doc, {
        startY: curY,
        margin: { left: marginX, right: marginX, bottom: 14 },
        head: [[
          'Department',
          'Total Bookings',
          'Marked Read',
          'Read Rate',
          'Done / Issued',
          'Done Rate',
          'Avg Done Lead',
          'Overdue Breaches',
        ]],
        body: byDepartment.map((dept) => [
          pdfSafe(dept.name),
          String(dept.total),
          String(dept.readCount),
          `${dept.readRatePct}%`,
          String(dept.doneCount),
          `${dept.doneRatePct}%`,
          pdfSafe(formatLeadTime(dept.avgDoneLeadMin)),
          String(dept.overdueCount),
        ]),
        theme: 'striped',
        headStyles: {
          fillColor: [71, 85, 105],
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          fontSize: 7.5,
          cellPadding: 2,
        },
        styles: {
          fontSize: 7.5,
          cellPadding: 1.9,
          halign: 'center',
          textColor: [30, 41, 59],
          lineColor: [226, 232, 240],
          lineWidth: 0.2,
        },
        columnStyles: {
          0: { halign: 'left', fontStyle: 'bold' },
        },
      });
    }
  }

  // ── STAMP CONSISTENT FOOTER ON EVERY PAGE ─────────────────────────────────
  const totalPages = doc.internal.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageHeight - 10.5, pageWidth - marginX, pageHeight - 10.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      pdfSafe(`${APP_NAME} - Supporting Staff KPI & Operations Analysis Report`),
      marginX,
      pageHeight - 6
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, pageHeight - 6, {
      align: 'right',
    });
  }

  const rangeSlug =
    period.dateFrom && period.dateTo && period.dateFrom !== period.dateTo
      ? `${period.dateFrom}_to_${period.dateTo}`
      : period.dateFrom || format(new Date(), 'yyyy-MM-dd');
  const fileName = `SCOT_Staff_KPI_Report_${rangeSlug}.pdf`;

  if (saveFile) {
    doc.save(fileName);
  }
  return { doc, fileName, totalPages };
};
