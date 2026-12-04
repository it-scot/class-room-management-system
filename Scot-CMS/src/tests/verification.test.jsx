import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';

import Step2Room from '../components/booking/Step2Room';
import Step3Details from '../components/booking/Step3Details';
import Step4Confirm from '../components/booking/Step4Confirm';
import GanttChartPage from '../pages/GanttChartPage';
import BookEquipmentPage from '../pages/BookEquipmentPage';
import {
  BUILDINGS,
  DEPARTMENTS,
  BOOKING_REASONS,
  SUPERVISOR_EMAILS,
  EQUIPMENT_ITEMS,
  getRoomDetails,
  findEquipmentTimeOverlaps,
  findAvailableEquippedRooms,
  findRoomBookingTimeConflicts,
  findRoomsWithEquipmentItem,
  isRoomOverlapCheckedEquipment,
} from '../utils/constants';
import { format, addDays } from 'date-fns';
import { downloadDailyBookingsPDF } from '../utils/pdfExport';
import { downloadEquipmentExcelReport, downloadRoomExcelReport } from '../utils/excelExport';

// Mock Firebase client
vi.mock('../services/firebase', () => ({
  auth: {},
  db: {},
  googleProvider: {},
}));

const mockAuthState = {
  user: { uid: 'u1', email: 'disitha@scot.lk', displayName: 'Disitha' },
  role: 'admin',
  isAdmin: true,
  loading: false,
};

// Mock AuthContext
vi.mock('../store/AuthContext', () => ({
  useAuth: () => mockAuthState,
}));

vi.mock('../hooks/useEquipmentCatalog', () => ({
  useEquipmentCatalog: () => ({
    items: EQUIPMENT_ITEMS,
    loading: false,
  }),
}));

vi.mock('../hooks/useRoomFacilities', () => ({
  useRoomFacilities: () => ({
    facilities: {},
    loading: false,
    getDetails: (building, room) => ({ ...getRoomDetails(building, room), customTags: [] }),
  }),
}));

// Mock Firestore booking services
vi.mock('../services/bookingService', () => ({
  subscribeToAllBookings: vi.fn((cb) => {
    const eqTestDate = format(addDays(new Date(), 3), 'yyyy-MM-dd');
    cb([
      {
        id: 'b1',
        building: 'Building 1 (Main)',
        room: 'Board Room',
        date: '2026-11-25',
        startTime: '09:00',
        endTime: '12:00',
        department: 'C&C Department',
        bookedFor: 'jayanai@scot.lk',
        reason: 'Class Conduction',
        seats: 10,
        specialRequirement: 'Extra chairs',
        status: 'Approved',
      },
      {
        id: 'b2',
        building: 'Building 1 (Main)',
        room: 'Classroom 101',
        date: '2026-11-25',
        startTime: '13:00',
        endTime: '14:00',
        department: 'HR Department',
        bookedFor: 'nimantha@scot.lk',
        reason: 'Lecture Conduction',
        seats: 24,
        specialRequirement: '',
        status: 'Approved',
      },
      {
        id: 'b3',
        building: 'Building 1 (Main)',
        room: 'Board Room',
        date: eqTestDate,
        startTime: '09:00',
        endTime: '12:00',
        department: 'C&C Department',
        bookedFor: 'jayanai@scot.lk',
        userEmail: 'jayanai@scot.lk',
        reason: 'Executive Briefing',
        seats: 10,
        status: 'Approved',
      },
      {
        id: 'b4',
        userId: 'u1',
        building: 'Building 1 (Main)',
        room: 'Classroom 102',
        date: eqTestDate,
        startTime: '10:00',
        endTime: '12:00',
        department: 'Digital Infrastructure Department',
        bookedFor: 'disitha@scot.lk',
        userEmail: 'disitha@scot.lk',
        supervisorEmail: 'duminda@scot.lk',
        reason: 'Lecture Conduction',
        seats: 24,
        status: 'Approved',
      },
    ]);
    return () => { };
  }),
}));

const minEqDateTestStr = format(addDays(new Date(), 3), 'yyyy-MM-dd');

vi.mock('../hooks/useEquipmentBookings', () => ({
  useAllEquipmentBookings: () => ({
    bookings: [
      {
        id: 'eq1',
        userId: 'other-user',
        userEmail: 'other@scot.lk',
        items: [{ id: 'generator', name: 'Generator', quantity: 1 }],
        itemsSummary: 'Generator (x1)',
        date: minEqDateTestStr,
        startTime: '09:00',
        endTime: '12:00',
        location: 'Building 1 - Board Room',
        department: 'Admin Department',
        reason: 'Exam Conduction',
        bookedFor: 'kasun@scot.lk',
        supervisorEmail: 'duminda@scot.lk',
        status: 'Approved',
      },
      {
        id: 'eq2',
        userId: 'u1',
        userEmail: 'disitha@scot.lk',
        items: [{ id: 'camera', name: 'Camera', quantity: 1 }],
        itemsSummary: 'Camera (x1)',
        date: '2026-12-10',
        startTime: '10:00',
        endTime: '11:00',
        location: 'Building 2 - Library',
        department: 'Marketing Department',
        reason: 'Lecture Conduction',
        bookedFor: 'disitha@scot.lk',
        supervisorEmail: 'duminda@scot.lk',
        status: 'Approved',
      },
    ],
    loading: false,
  }),
}));

// Mock jsPDF save & XLSX writeFile so exports can be verified in jsdom
const pdfSaveMock = vi.fn();
vi.mock('jspdf', () => ({
  jsPDF: class {
    constructor() {
      this.internal = {
        pageSize: { getWidth: () => 297, getHeight: () => 210 },
        getNumberOfPages: () => 1,
      };
    }
    setFillColor() { }
    rect() { }
    setTextColor() { }
    setFont() { }
    setFontSize() { }
    text() { }
    save(filename) { pdfSaveMock(filename); }
  },
}));
vi.mock('jspdf-autotable', () => ({
  default: vi.fn(),
}));

const xlsxWriteFileMock = vi.fn();
vi.mock('xlsx', () => ({
  utils: {
    book_new: () => ({ SheetNames: [], Sheets: {} }),
    json_to_sheet: (rows) => ({ rows }),
    book_append_sheet: (wb, ws, name) => { wb.SheetNames.push(name); wb.Sheets[name] = ws; },
  },
  writeFile: (...args) => xlsxWriteFileMock(...args),
}));

describe('End-to-End Requirement Verification', () => {
  beforeEach(() => {
    pdfSaveMock.mockClear();
    xlsxWriteFileMock.mockClear();
  });

  it('verifies all Building 1 and Building 2 rooms & facility metadata match specs', () => {
    expect(BUILDINGS['Building 1 (Main)']).toEqual([
      'Board Room', 'E&E Lab', 'Admission Office', 'Classroom 101',
      'Classroom 102', 'Classroom 103', 'Computer Lab', 'Admin Room', 'ME Lab',
    ]);
    expect(BUILDINGS['Building 2 (New)']).toEqual([
      'Library', 'Classroom 101', 'Classroom 102', 'Classroom 201', 'Classroom 202', 'Classroom 301',
    ]);

    const boardRoom = getRoomDetails('Building 1 (Main)', 'Board Room');
    expect(boardRoom.expandable).toBe(true);
    expect(boardRoom.capacity).toBe(10);
    expect(boardRoom.maxCapacity).toBe(12);
    expect(boardRoom.chromecast).toBe(true);

    const eeLab = getRoomDetails('Building 1 (Main)', 'E&E Lab');
    expect(eeLab.expandable).toBe(false);
    expect(eeLab.maxCapacity).toBe(40);
    expect(eeLab.projector).toBe('Projector 2');

    const adminRoom = getRoomDetails('Building 1 (Main)', 'Admin Room');
    expect(adminRoom.hasMonitor).toBe(false);
    expect(adminRoom.hasProjector).toBe(false);
    expect(adminRoom.powerExtension).toBe(true);
    expect(adminRoom.maxCapacity).toBe(1);

    const library = getRoomDetails('Building 2 (New)', 'Library');
    expect(library.expandable).toBe(true);
    expect(library.capacity).toBe(24);
    expect(library.maxCapacity).toBe(32);
    expect(library.hasMonitor).toBe(false);
    expect(library.hasProjector).toBe(false);
  });

  it('Step2Room renders facility tags cleanly for Building 1', () => {
    render(
      <Step2Room
        formData={{ building: 'Building 1 (Main)', rooms: [] }}
        update={vi.fn()}
        onNext={vi.fn()}
        onBack={vi.fn()}
      />
    );
    expect(screen.getByText('Board Room')).toBeInTheDocument();
    expect(screen.getByText(/Expandable · 10 \(Max 12\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Projector 2/i)).toBeInTheDocument();
    expect(screen.getByText('ME Lab')).toBeInTheDocument();
    expect(screen.getByText(/Non-Expandable · Max 1\b/i)).toBeInTheDocument();
  });

  it('Step3Details hides Number of Seats for Non-Expandable rooms and removes old fields', () => {
    render(
      <Step3Details
        formData={{
          building: 'Building 1 (Main)',
          rooms: ['Classroom 101'],
          date: '2026-12-01',
          startTime: '09:00',
          endTime: '10:00',
          seats: '',
          reasonCategory: '',
          customReason: '',
          specialRequirement: '',
          department: '',
          bookForEmails: [],
          supervisorEmail: '',
        }}
        update={vi.fn()}
        errors={{}}
        setErrors={vi.fn()}
        onNext={vi.fn()}
        onBack={vi.fn()}
      />
    );

    // Top Included Room Facilities box is visible
    expect(screen.getByText(/Included Room Facilities/i)).toBeInTheDocument();
    // Non-Expandable room MUST NOT ask for Number of Seats
    expect(screen.queryByLabelText(/Number of Seats/i)).not.toBeInTheDocument();
    // Removed fields MUST NOT exist
    expect(screen.queryByText(/Programme Name/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Generator Required/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Need Extension Cord/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Need Monitor/i)).not.toBeInTheDocument();
    // New fields MUST exist
    expect(screen.getByLabelText(/Reason for Booking/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Special Requirement/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Book For/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Supervisor Email/i)).toBeInTheDocument();
    // Verify all 14 departments & 10 supervisors (including sheran@scot.lk) are present in dropdowns
    expect(DEPARTMENTS).toHaveLength(14);
    expect(SUPERVISOR_EMAILS).toHaveLength(10);
    expect(SUPERVISOR_EMAILS).toContain('sheran@scot.lk');
    expect(BOOKING_REASONS).toEqual([
      'Class Conduction', 'Lecture Conduction', 'Exam Conduction', 'Clearance', 'Other',
    ]);
  });

  it('Step3Details shows seats input for Expandable rooms and blocks exceeding Max Capacity', () => {
    render(
      <Step3Details
        formData={{
          building: 'Building 1 (Main)',
          rooms: ['Board Room'],
          date: '2026-12-01',
          startTime: '09:00',
          endTime: '10:00',
          seats: '15', // Exceeds Board Room max 12
          reasonCategory: 'Other',
          customReason: '',
          specialRequirement: '',
          department: 'Admin Department',
          bookForEmails: ['kasun@scot.lk'],
          supervisorEmail: 'duminda@scot.lk',
        }}
        update={vi.fn()}
        errors={{}}
        setErrors={vi.fn()}
        onNext={vi.fn()}
        onBack={vi.fn()}
      />
    );

    expect(screen.getByLabelText(/Number of Seats/i)).toBeInTheDocument();
    expect(screen.getByText(/Max capacity is 12 seats!/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Review/i })).toBeDisabled();
    // Other custom reason box appears
    expect(screen.getByPlaceholderText(/Please type your reason/i)).toBeInTheDocument();
  });

  it('Step3Details rejects non-@scot.lk email in Book For input', () => {
    const updateMock = vi.fn();
    render(
      <Step3Details
        formData={{
          building: 'Building 1 (Main)',
          rooms: ['Classroom 101'],
          date: '2026-12-01',
          startTime: '09:00',
          endTime: '10:00',
          seats: '',
          reasonCategory: 'Class Conduction',
          customReason: '',
          specialRequirement: '',
          department: 'HR Department',
          bookForEmails: [],
          supervisorEmail: 'duminda@scot.lk',
        }}
        update={updateMock}
        errors={{}}
        setErrors={vi.fn()}
        onNext={vi.fn()}
        onBack={vi.fn()}
      />
    );

    const input = screen.getByLabelText(/Book For/i);
    fireEvent.change(input, { target: { value: 'someone@gmail.com' } });
    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));
    expect(screen.getByText(/Only valid @scot\.lk emails are allowed/i)).toBeInTheDocument();
    expect(updateMock).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: 'jayanai@scot.lk' } });
    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));
    expect(updateMock).toHaveBeenCalledWith({ bookForEmails: ['jayanai@scot.lk'] });
  });

  it('Step4Confirm clearly shows Review summary & email invite recipients', () => {
    render(
      <Step4Confirm
        formData={{
          building: 'Building 1 (Main)',
          rooms: ['Board Room'],
          date: '2026-12-01',
          startTime: '09:00',
          endTime: '12:00',
          seats: '12',
          department: 'C&C Department',
          reasonCategory: 'Class Conduction',
          specialRequirement: 'Need markers',
          bookForEmails: ['jayanai@scot.lk'],
          supervisorEmail: 'duminda@scot.lk',
        }}
        onBack={vi.fn()}
        onSubmit={vi.fn()}
        loading={false}
      />
    );

    expect(screen.getByText('Review & Confirm Booking')).toBeInTheDocument();
    expect(screen.getByText('jayanai@scot.lk, duminda@scot.lk')).toBeInTheDocument();
    expect(screen.getByText('Need markers')).toBeInTheDocument();
  });

  it('GanttChartPage renders clean internal Gantt Chart without Staff Mobile View, Phone Alerts, or Share Link', () => {
    render(
      <MemoryRouter>
        <GanttChartPage />
      </MemoryRouter>
    );

    expect(screen.getByText(/Gantt Chart View/i)).toBeInTheDocument();
    expect(screen.getByText(/Daily Classroom Schedule/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Download PDF/i })).toBeInTheDocument();

    // Removed portal buttons MUST NOT exist
    expect(screen.queryByRole('button', { name: /Staff Mobile View/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Enable Phone Alerts/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Share Link/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Table$/i })).not.toBeInTheDocument();
  });

  it('BookEquipmentPage disables fully booked items on the same day with hover tooltip and scopes bookings for non-admins', () => {
    // 1. Admin view sees all 2 bookings + Generator (max 1, booked 1 on minEqDate) is disabled with hover message
    mockAuthState.isAdmin = true;
    mockAuthState.role = 'admin';
    const { unmount } = render(
      <MemoryRouter>
        <BookEquipmentPage />
      </MemoryRouter>
    );

    expect(screen.getByText('Book Equipment')).toBeInTheDocument();
    expect(screen.getByText(/Active Equipment Bookings/i)).toBeInTheDocument();
    expect(screen.queryByText(/Equipment Usage Summary/i)).not.toBeInTheDocument();
    expect(screen.getAllByText('Generator').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Projector').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Extension Cord').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Camera').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Tripod').length).toBeGreaterThan(0);

    // Date starts empty & required; select minEqDateTestStr to check live same-day stock
    const step0DateInput = screen.getByLabelText(/Booking Date/i);
    expect(step0DateInput).toHaveValue('');
    fireEvent.change(step0DateInput, { target: { value: minEqDateTestStr } });

    // Generator has maxQuantity 1 and 1 is already booked on minEqDate -> disabled + hover tooltip
    expect(screen.getByText(/0\/1 left · Fully Booked/i)).toBeInTheDocument();
    expect(screen.getByRole('tooltip')).toHaveTextContent(/Please try again on a different date/i);

    // Admin sees all 2 equipment bookings
    fireEvent.click(screen.getByRole('button', { name: /All Equipment Bookings/i }));
    expect(screen.getByText(/Admin View · Showing all staff equipment bookings \(2\)/i)).toBeInTheDocument();
    unmount();

    // 2. Non-admin regular user sees ONLY their own 1 equipment booking
    mockAuthState.isAdmin = false;
    mockAuthState.role = 'user';
    render(
      <MemoryRouter>
        <BookEquipmentPage />
      </MemoryRouter>
    );
    fireEvent.click(screen.getByRole('button', { name: /All Equipment Bookings/i }));
    expect(screen.getByText(/Showing your equipment bookings only \(1\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Building 2 - Library/i)).toBeInTheDocument();
    expect(screen.queryByText(/Building 1 - Board Room/i)).not.toBeInTheDocument();
  });

  it('BookEquipmentPage requires date, blocks overlapping booked rooms, suggests available equipped rooms when venue lacks item, and handles built-in duplicate equipment', () => {
    render(
      <MemoryRouter>
        <BookEquipmentPage />
      </MemoryRouter>
    );

    // Select Projector on Step 0 without picking a date -> Continue is blocked with required date error
    const projectorCards = screen.getAllByText('Projector');
    fireEvent.click(projectorCards[projectorCards.length - 1]);
    fireEvent.click(screen.getByRole('button', { name: /Continue →/i }));
    expect(screen.getByText(/Please select a booking date/i)).toBeInTheDocument();

    // Now select a valid date (>= 3 days ahead) and proceed to Step 1
    fireEvent.change(screen.getByLabelText(/Booking Date/i), { target: { value: minEqDateTestStr } });
    fireEvent.click(screen.getByRole('button', { name: /Continue →/i }));

    // Set overlapping time 09:00 - 11:00
    fireEvent.change(screen.getByLabelText(/Start Time/i), { target: { value: '09:00' } });
    fireEvent.change(screen.getByLabelText(/End Time/i), { target: { value: '11:00' } });

    // SCENARIO 1: Choose Building 1 - Board Room (booked 09:00-12:00 by jayanai@scot.lk) -> Hard-block conflict modal
    const venueSelect = screen.getByLabelText(/Venue \/ Location/i);
    fireEvent.change(venueSelect, { target: { value: 'Building 1 - Board Room' } });
    expect(screen.getByText(/Location Already Booked During This Time/i)).toBeInTheDocument();
    expect(screen.getAllByText(/jayanai@scot\.lk/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/09:00 – 12:00/i).length).toBeGreaterThan(0);

    // Click "Select Another Location" inside modal -> clears venue & closes modal
    const chooseLocBtns = screen.getAllByRole('button', { name: /Select Another Location/i });
    fireEvent.click(chooseLocBtns[chooseLocBtns.length - 1]);
    expect(screen.queryByText(/Location Already Booked During This Time/i)).not.toBeInTheDocument();

    // SCENARIO 2: Choose Building 2 - Library (No Projector) -> Opens Available Equipped Rooms popup
    fireEvent.change(venueSelect, { target: { value: 'Building 2 - Library' } });
    expect(screen.getByText(/Rooms With This Equipment Are Available!/i)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Book This Room/i }).length).toBeGreaterThan(0);

    // Submitting empty location justification fails inside modal
    fireEvent.click(screen.getByRole('button', { name: /Proceed Anyway & Notify Supervisor/i }));
    expect(screen.getByText(/Please explain why you cannot use one of the available equipped rooms/i)).toBeInTheDocument();

    // Enter mandatory location-only justification and confirm
    const overrideBox = screen.getByLabelText(/Why can't you use one of the available equipped rooms above\?/i);
    fireEvent.change(overrideBox, { target: { value: 'Library archive materials needed for this class' } });
    fireEvent.click(screen.getByRole('button', { name: /Proceed Anyway & Notify Supervisor/i }));
    expect(screen.queryByText(/Rooms With This Equipment Are Available!/i)).not.toBeInTheDocument();

    // SCENARIO 3: Choose Building 1 - Classroom 101 (free at 09:00-11:00, already has Projector 1 built in)
    fireEvent.change(venueSelect, { target: { value: 'Building 1 - Classroom 101' } });
    expect(screen.getByText(/Classroom Already Has This Equipment/i)).toBeInTheDocument();
    const modalTextarea = screen.getByLabelText(/This classroom already has a Projector\. Why do you need another one\?/i);
    fireEvent.change(modalTextarea, { target: { value: 'Dual projection setup for guest seminar' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Reason & Continue/i }));
    expect(screen.queryByText(/Classroom Already Has This Equipment/i)).not.toBeInTheDocument();
    expect(screen.getByDisplayValue('Dual projection setup for guest seminar')).toBeInTheDocument();
  });

  it('findAvailableEquippedRooms and findRoomBookingTimeConflicts compute free slots and room conflicts accurately', () => {
    const suggested = findAvailableEquippedRooms({
      selectedItems: [{ id: 'projector', name: 'Projector', quantity: 1 }],
      date: '2026-12-15',
      startTime: '09:00',
      endTime: '11:00',
      roomBookings: [
        {
          id: 'rm_busy_1',
          building: 'Building 1 (Main)',
          room: 'Classroom 101',
          date: '2026-12-15',
          startTime: '09:00',
          endTime: '11:00',
          status: 'Approved',
        },
      ],
      excludeVenueOption: 'Building 2 - Library',
    });
    expect(suggested.length).toBeGreaterThan(0);

    // Board Room (Building 1) has Projector 1 and is completely free 08:00-18:00
    const boardRoom = suggested.find((r) => r.room === 'Board Room');
    expect(boardRoom).toBeDefined();
    expect(boardRoom.isFreeForRequestedSlot).toBe(true);
    expect(boardRoom.freeSlots).toContain('08:00 – 18:00');

    // Classroom 101 (Building 1) is busy 09:00-11:00 so free slots split around it
    const c101 = suggested.find((r) => r.buildingShort === 'Building 1' && r.room === 'Classroom 101');
    expect(c101).toBeDefined();
    expect(c101.isFreeForRequestedSlot).toBe(false);
    expect(c101.freeSlots).toEqual(['08:00 – 09:00', '11:00 – 18:00']);

    // Room-booking overlap check for equipment location
    const roomConflicts = findRoomBookingTimeConflicts({
      locationOption: 'Building 1 - Classroom 101',
      date: '2026-12-15',
      startTime: '09:30',
      endTime: '10:30',
      roomBookings: [
        {
          id: 'rm_busy_1',
          building: 'Building 1 (Main)',
          room: 'Classroom 101',
          date: '2026-12-15',
          startTime: '09:00',
          endTime: '11:00',
          bookedFor: 'kasun@scot.lk',
          reason: 'Lecture Conduction',
          status: 'Approved',
        },
      ],
    });
    expect(roomConflicts).toHaveLength(1);
    expect(roomConflicts[0].bookedFor).toBe('kasun@scot.lk');

    // Own room booking MUST NOT hard-block the owner from requesting equipment for their own room,
    // while another user IS still hard-blocked!
    expect(
      findRoomBookingTimeConflicts({
        locationOption: 'Building 1 - Classroom 101',
        date: '2026-12-15',
        startTime: '09:30',
        endTime: '10:30',
        currentUserEmail: 'kasun@scot.lk',
        roomBookings: [
          {
            id: 'rm_own_1',
            building: 'Building 1 (Main)',
            room: 'Classroom 101',
            date: '2026-12-15',
            startTime: '09:00',
            endTime: '11:00',
            userEmail: 'kasun@scot.lk',
            bookedFor: 'kasun@scot.lk',
            status: 'Approved',
          },
        ],
      })
    ).toEqual([]);

    // Non-overlapping afternoon Projector booking succeeds even if all 4 projectors are used in the morning
    expect(
      findEquipmentTimeOverlaps({
        items: [{ id: 'projector', name: 'Projector', quantity: 1 }],
        date: '2026-12-15',
        startTime: '14:00',
        endTime: '16:00',
        location: 'Building 2 - Library',
        existingBookings: [
          {
            id: 'eq_morning_full',
            date: '2026-12-15',
            startTime: '08:00',
            endTime: '10:00',
            location: 'Building 2 - Library',
            status: 'Approved',
            items: [{ id: 'projector', name: 'Projector', quantity: 4 }],
          },
        ],
        catalogItems: [{ id: 'projector', name: 'Projector', maxQuantity: 4 }],
      })
    ).toEqual([]);

    // Equipment time-slot overlap check (same venue + overlapping time)
    const eqConflicts = findEquipmentTimeOverlaps({
      items: [{ id: 'projector', name: 'Projector', quantity: 1 }],
      date: '2026-12-15',
      startTime: '09:30',
      endTime: '10:30',
      location: 'Building 2 - Library',
      existingBookings: [
        {
          id: 'eq_busy_1',
          date: '2026-12-15',
          startTime: '09:00',
          endTime: '11:00',
          location: 'Building 2 - Library',
          status: 'Approved',
          items: [{ id: 'projector', name: 'Projector', quantity: 1 }],
        },
      ],
      catalogItems: [{ id: 'projector', name: 'Projector', maxQuantity: 5 }],
    });
    expect(eqConflicts.length).toBeGreaterThan(0);
  });

  it('PDF and Excel exporters run cleanly without errors', () => {
    const sampleRooms = [
      {
        id: 'r1',
        building: 'Building 1 (Main)',
        room: 'Board Room',
        date: '2026-11-25',
        startTime: '09:00',
        endTime: '12:00',
        department: 'C&C Department',
        bookedFor: 'jayanai@scot.lk',
        reason: 'Class Conduction',
        seats: 10,
        specialRequirement: 'Extra chairs',
        status: 'Approved',
      },
    ];
    downloadDailyBookingsPDF(sampleRooms, '2026-11-25');
    expect(pdfSaveMock).toHaveBeenCalledWith('SCOT_Classroom_Schedule_2026-11-25.pdf');

    downloadRoomExcelReport(sampleRooms, '2026-11-01', '2026-11-30');
    expect(xlsxWriteFileMock).toHaveBeenCalledTimes(1);

    const sampleEq = [
      {
        id: 'eq1',
        items: [{ name: 'Generator', quantity: 1 }, { name: 'Camera', quantity: 2 }],
        date: '2026-12-05',
        startTime: '09:00',
        endTime: '12:00',
        location: 'Main Hall',
        department: 'Admin Department',
        reason: 'Exam Conduction',
        bookedFor: 'kasun@scot.lk',
        supervisorEmail: 'duminda@scot.lk',
        status: 'Approved',
      },
    ];
    downloadEquipmentExcelReport(sampleEq);
    expect(xlsxWriteFileMock).toHaveBeenCalledTimes(2);
    const [wb, filename] = xlsxWriteFileMock.mock.calls[1];
    expect(wb.SheetNames).toEqual(['Equipment Bookings', 'Summary']);
    expect(filename).toMatch(/^SCOT_Equipment_Bookings_Report_.*\.xlsx$/);
  });

  it('distinguishes Room-Checked (Monitor, Projector, Extension Cord) vs Portable equipment (Camera/Tripod 2, Sound System 1, Portable Whiteboard 1) and lets users assign portable gear to their booked rooms without overlap interference', () => {
    // 1. Verify catalog defaults & room-checked classification
    const byId = Object.fromEntries(EQUIPMENT_ITEMS.map((it) => [it.id, it]));
    expect(byId.monitor).toBeDefined();
    expect(isRoomOverlapCheckedEquipment(byId.monitor)).toBe(true);
    expect(isRoomOverlapCheckedEquipment(byId.projector)).toBe(true);
    expect(isRoomOverlapCheckedEquipment(byId['extension-cord'])).toBe(true);

    expect(byId.camera.maxQuantity).toBe(2);
    expect(byId.tripod.maxQuantity).toBe(2);
    expect(byId['pa-system'].maxQuantity).toBe(1);
    expect(byId['portable-whiteboard'].maxQuantity).toBe(1);
    expect(isRoomOverlapCheckedEquipment(byId.camera)).toBe(false);
    expect(isRoomOverlapCheckedEquipment(byId.tripod)).toBe(false);
    expect(isRoomOverlapCheckedEquipment(byId['pa-system'])).toBe(false);
    expect(isRoomOverlapCheckedEquipment(byId['portable-whiteboard'])).toBe(false);

    // 2. Verify room tags connect directly to Book Equipment items (including custom tags)
    const monitorRooms = findRoomsWithEquipmentItem(byId.monitor);
    expect(monitorRooms.length).toBeGreaterThan(0);
    const customRooms = findRoomsWithEquipmentItem(
      { id: 'smart-board', name: 'Smart Board' },
      { 'Building 1 (Main)': { 'Board Room': { customTags: ['Smart Board'] } } }
    );
    expect(customRooms).toHaveLength(1);
    expect(customRooms[0].room).toBe('Board Room');

    // 3. Portable items MUST NOT trigger room booking conflict, time overlap, or available equipped rooms popups
    const portableItem = [{ id: 'pa-system', name: 'PA / Sound System', quantity: 1 }];
    expect(
      findRoomBookingTimeConflicts({
        locationOption: 'Building 1 - Classroom 102',
        date: minEqDateTestStr,
        startTime: '10:00',
        endTime: '12:00',
        roomBookings: [
          {
            id: 'b4',
            building: 'Building 1 (Main)',
            room: 'Classroom 102',
            date: minEqDateTestStr,
            startTime: '10:00',
            endTime: '12:00',
            status: 'Approved',
          },
        ],
        items: portableItem,
      })
    ).toEqual([]);

    expect(
      findEquipmentTimeOverlaps({
        items: portableItem,
        date: minEqDateTestStr,
        startTime: '10:00',
        endTime: '12:00',
        location: 'Building 1 - Classroom 102',
        existingBookings: [
          {
            id: 'eq_pa_1',
            date: minEqDateTestStr,
            startTime: '10:00',
            endTime: '12:00',
            location: 'Building 1 - Classroom 102',
            status: 'Approved',
            items: portableItem,
          },
        ],
        catalogItems: EQUIPMENT_ITEMS,
      })
    ).toEqual([]);

    expect(
      findAvailableEquippedRooms({
        selectedItems: portableItem,
        date: minEqDateTestStr,
        startTime: '10:00',
        endTime: '12:00',
        roomBookings: [],
      })
    ).toEqual([]);

    // 4. UI verification: color-coded tiers on Step 0 + User Booked Rooms allocation panel on Step 1
    mockAuthState.isAdmin = false;
    mockAuthState.role = 'user';
    const { container } = render(
      <MemoryRouter>
        <BookEquipmentPage />
      </MemoryRouter>
    );

    expect(container.querySelector('#equipment-color-legend')).toBeInTheDocument();
    const roomCheckedCards = container.querySelectorAll('[data-equipment-tier="room-checked"]');
    expect(roomCheckedCards.length).toBe(3); // Monitor, Projector, Extension Cord

    // Pick booking date & portable item PA / Sound System -> Continue to Step 1
    fireEvent.change(screen.getByLabelText(/Booking Date/i), { target: { value: minEqDateTestStr } });
    const soundCards = screen.getAllByText('PA / Sound System');
    fireEvent.click(soundCards[soundCards.length - 1]);
    fireEvent.click(screen.getByRole('button', { name: /Continue →/i }));

    // Step 1 shows User's Booked Rooms Allocation panel with Classroom 102 (10:00 - 12:00)
    expect(screen.getByText(/Assign to Your Booked Room Allocation/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Building 1 - Classroom 102/i).length).toBeGreaterThan(0);

    // Click "Assign to This Room" -> auto-fills venue, times, department WITHOUT any conflict popup
    fireEvent.click(screen.getByRole('button', { name: /Assign to This Room/i }));
    expect(screen.getByLabelText(/Venue \/ Location/i)).toHaveValue('Building 1 - Classroom 102');
    expect(screen.getByLabelText(/Start Time/i)).toHaveValue('10:00');
    expect(screen.getByLabelText(/End Time/i)).toHaveValue('12:00');
    expect(screen.queryByText(/Location Already Booked During This Time/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Rooms With This Equipment Are Available!/i)).not.toBeInTheDocument();
  });
});
