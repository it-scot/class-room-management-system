// src/utils/pdfExport.test.js
import { describe, it, expect } from 'vitest';
import { downloadEquipmentBookingsPDF } from './pdfExport';

describe('downloadEquipmentBookingsPDF', () => {
  it('generates an organized Equipment Bookings PDF without internal booking IDs', () => {
    const sampleBookings = [
      {
        id: 'SECRET_INTERNAL_ID_999888',
        date: '2026-12-22',
        startTime: '13:00',
        endTime: '15:00',
        items: [{ id: 'camera', name: 'Camera', quantity: 2 }],
        location: 'Building 1 - Board Room',
        department: 'C&C Department',
        reason: 'Event Recording',
        specialRequirement: 'Extra battery pack',
        bookedFor: 'kasun@scot.lk',
        supervisorEmail: 'duminda@scot.lk',
        userName: 'Kasun Perera',
        userEmail: 'kasun@scot.lk',
        status: 'Approved',
      },
      {
        id: 'ANOTHER_BOOKING_ID_777666',
        date: '2026-12-20',
        startTime: '09:00',
        endTime: '11:00',
        items: [
          { id: 'projector', name: 'Projector', quantity: 1 },
          { id: 'extension_cord', name: 'Extension Cord', quantity: 2 },
        ],
        location: 'Building 2 - Library',
        department: 'Digital Infrastructure Department',
        reason: 'Lecture Conduction',
        skippedAvailableRoomsReason: 'Need library tables',
        bookedFor: 'disitha@scot.lk',
        supervisorEmail: 'ishan.madhuranga@scot.lk',
        userName: 'Disitha Ranasinghe',
        userEmail: 'disitha@scot.lk',
        status: 'Pending',
      },
    ];

    const { doc, fileName, totalPages } = downloadEquipmentBookingsPDF(sampleBookings, {
      dateFrom: '2026-12-20',
      dateTo: '2026-12-22',
      statusFilter: 'All',
      generatedBy: 'disitha@scot.lk',
      saveFile: false,
    });

    expect(fileName).toBe('SCOT_Equipment_Bookings_Report_2026-12-20_to_2026-12-22.pdf');
    expect(totalPages).toBeGreaterThanOrEqual(1);

    // Inspect raw PDF text stream to verify content & confirm ZERO booking IDs are included
    const pdfRaw = doc.output('datauristring');
    const decoded = Buffer.from(pdfRaw.split(',')[1], 'base64').toString('latin1');

    expect(decoded).toContain('Equipment Bookings Report');
    expect(decoded).toContain('Equipment Bookings Schedule');
    expect(decoded).toContain('Projector');
    expect(decoded).toContain('Camera');
    expect(decoded).toContain('Building 2 - Library');
    expect(decoded).toContain('Equipment & Department Usage Summary');

    // Must NOT contain booking ID column or any internal booking IDs
    expect(decoded).not.toContain('Booking ID');
    expect(decoded).not.toContain('SECRET_INTERNAL_ID_999888');
    expect(decoded).not.toContain('ANOTHER_BOOKING_ID_777666');
  });
});
