// src/utils/kpiAnalytics.test.js
import { describe, it, expect } from 'vitest';
import { buildStaffKPIReport, formatLeadTime, formatTurnaround } from './kpiAnalytics';
import { downloadComprehensiveKPIReportPDF } from './pdfExport';

describe('Staff KPI Analytics & Executive PDF Export', () => {
  const sampleRooms = [
    {
      id: 'room-1',
      room: 'Classroom 101',
      building: 'Building 1 (Main)',
      date: '2026-12-01',
      startTime: '08:00',
      endTime: '10:00',
      department: 'Computer Science',
      bookedFor: 'Dr. Silva',
      userName: 'Staff User',
      seats: 40,
      reason: 'Database Lecture',
      specialRequirement: 'Projector check',
      status: 'Approved',
    },
    {
      id: 'room-2',
      room: 'Board Room',
      building: 'Building 2 (Admin)',
      date: '2026-12-01',
      startTime: '09:00',
      endTime: '11:00',
      department: 'Management',
      bookedFor: 'Dean Office',
      userName: 'Admin User',
      seats: 18,
      reason: 'Board Meeting',
      status: 'Approved',
    },
  ];

  const sampleEquipment = [
    {
      id: 'eq-1',
      itemsSummary: 'Projector ×1, Wireless Mic ×2',
      items: [
        { name: 'Projector', quantity: 1 },
        { name: 'Wireless Mic', quantity: 2 },
      ],
      location: 'Auditorium',
      date: '2026-12-01',
      startTime: '10:00',
      endTime: '12:00',
      department: 'Engineering',
      bookedFor: 'Eng. Perera',
      reason: 'Guest Seminar',
      status: 'Approved',
      issued: true,
      issuedAt: new Date(2026, 11, 1, 9, 45, 0).toISOString(), // 15m early
    },
  ];

  const sampleAcks = [
    {
      id: 'room_room-1_read',
      bookingId: 'room-1',
      bookingType: 'room',
      ackType: 'read',
      staffName: 'Nimal',
      acknowledgedAt: new Date(2026, 11, 1, 7, 35, 0).toISOString(), // 25m early
      minutesBeforeStart: 25,
    },
    {
      id: 'room_room-1_room_ready',
      bookingId: 'room-1',
      bookingType: 'room',
      ackType: 'room_ready',
      staffName: 'Nimal',
      acknowledgedAt: new Date(2026, 11, 1, 7, 47, 0).toISOString(), // 13m early
      minutesBeforeStart: 13,
    },
    {
      id: 'equipment_eq-1_read',
      bookingId: 'eq-1',
      bookingType: 'equipment',
      ackType: 'read',
      staffName: 'Kamal',
      acknowledgedAt: new Date(2026, 11, 1, 9, 30, 0).toISOString(), // 30m early
      minutesBeforeStart: 30,
    },
    {
      id: 'equipment_eq-1_equipment_issued',
      bookingId: 'eq-1',
      bookingType: 'equipment',
      ackType: 'equipment_issued',
      staffName: 'Kamal',
      acknowledgedAt: new Date(2026, 11, 1, 9, 45, 0).toISOString(), // 15m early
      minutesBeforeStart: 15,
    },
  ];

  const sampleReadiness = {
    'room-1': {
      bookingId: 'room-1',
      ready: true,
      updatedAt: new Date(2026, 11, 1, 7, 47, 0).toISOString(),
      staffName: 'Nimal',
    },
  };

  const sampleWarnings = {
    'room_room-2': {
      bookingId: 'room-2',
      bookingType: 'room',
      warningSent: true,
      warnedAt: new Date(2026, 11, 1, 9, 1, 0).toISOString(),
    },
  };

  it('computes accurate Mark-as-Read lead time, Key Handover done time, turnaround, and overdue warnings', () => {
    const report = buildStaffKPIReport({
      roomBookings: sampleRooms,
      equipmentBookings: sampleEquipment,
      staffAcks: sampleAcks,
      roomReadinessMap: sampleReadiness,
      overdueWarningsMap: sampleWarnings,
      dateFrom: '2026-12-01',
      dateTo: '2026-12-01',
      now: new Date(2026, 11, 1, 10, 30, 0),
    });

    expect(report.summary.total).toBe(3);
    expect(report.roomsSummary.total).toBe(2);
    expect(report.equipmentSummary.total).toBe(1);
    expect(report.summary.readCount).toBe(2);
    expect(report.summary.doneCount).toBe(2);
    expect(report.summary.overdueCount).toBe(1);
    expect(report.summary.warningEmailCount).toBe(1);

    const room1 = report.roomRows.find((r) => r.id === 'room-1');
    expect(room1.isRead).toBe(true);
    expect(room1.isDone).toBe(true);
    expect(room1.readLeadMin).toBe(25);
    expect(room1.doneLeadMin).toBe(13);
    expect(room1.turnaroundMin).toBe(12);
    expect(room1.slaStatus).toBe('ON_TIME');

    const room2 = report.roomRows.find((r) => r.id === 'room-2');
    expect(room2.warningSent).toBe(true);
    expect(room2.slaStatus).toBe('OVERDUE_WARNED');

    const eq1 = report.equipmentRows.find((e) => e.id === 'eq-1');
    expect(eq1.isDone).toBe(true);
    expect(eq1.turnaroundMin).toBe(15);
    expect(eq1.slaStatus).toBe('ON_TIME');

    expect(report.staffLeaderboard.length).toBe(2);
    expect(report.insights.length).toBeGreaterThanOrEqual(3);
    expect(formatLeadTime(25)).toBe('25m early');
    expect(formatLeadTime(-8)).toBe('8m late');
    expect(formatTurnaround(12)).toBe('12m');
  });

  it('generates a valid multi-section Executive KPI PDF without errors', () => {
    const report = buildStaffKPIReport({
      roomBookings: sampleRooms,
      equipmentBookings: sampleEquipment,
      staffAcks: sampleAcks,
      roomReadinessMap: sampleReadiness,
      overdueWarningsMap: sampleWarnings,
      dateFrom: '2026-12-01',
      dateTo: '2026-12-01',
      now: new Date(2026, 11, 1, 10, 30, 0),
    });

    const result = downloadComprehensiveKPIReportPDF(report, {
      generatedBy: 'admin@scot.lk',
      saveFile: false,
    });

    expect(result.fileName).toBe('SCOT_Staff_KPI_Report_2026-12-01.pdf');
    expect(result.totalPages).toBeGreaterThanOrEqual(2);
    expect(result.doc).toBeDefined();
  });
});
