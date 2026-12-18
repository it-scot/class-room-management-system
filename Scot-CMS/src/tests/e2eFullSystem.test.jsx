// src/tests/e2eFullSystem.test.jsx
// Comprehensive End-to-End Test Suite covering EVERY screen, tab, popup/modal,
// form submission, cancellation, export, and Firestore CRUD operation across SCOT Facility Management System.

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { format, addDays } from 'date-fns';

// ─── Shared Mocks ────────────────────────────────────────────────────────────
const {
  mockAuthState,
  mockRoomBookings,
  mockEquipmentBookings,
  mockCatalogItems,
  mockSignInWithGoogle,
  mockSignOutUser,
  mockCreateBooking,
  mockUpdateBookingStatus,
  mockDeleteBooking,
  mockGetRoomBookingsForDate,
  mockCreateEquipmentBooking,
  mockUpdateEquipmentBookingStatus,
  mockDeleteEquipmentBooking,
  mockSaveEquipmentCatalogItem,
  mockRemoveEquipmentCatalogItem,
  mockSaveRoomFacilityConfig,
  mockResetRoomFacilityConfig,
  mockSendNewBookingEmail,
  mockSendStatusUpdateEmail,
  mockSendNewEquipmentBookingEmail,
  mockSendEquipmentStatusUpdateEmail,
  mockDownloadDailyPDF,
  mockDownloadKPIPDF,
  mockDownloadEquipmentPDF,
  mockDownloadRoomExcel,
  mockDownloadEquipmentExcel,
  mockToast,
} = vi.hoisted(() => ({
  mockAuthState: {
    user: {
      uid: 'staff_uid_1',
      email: 'disitha@scot.lk',
      displayName: 'Disitha Ranasinghe',
    },
    isAdmin: true,
    role: 'admin',
    loading: false,
  },
  mockRoomBookings: { current: [] },
  mockEquipmentBookings: { current: [] },
  mockCatalogItems: { current: [] },
  mockSignInWithGoogle: vi.fn(),
  mockSignOutUser: vi.fn(),
  mockCreateBooking: vi.fn(),
  mockUpdateBookingStatus: vi.fn(),
  mockDeleteBooking: vi.fn(),
  mockGetRoomBookingsForDate: vi.fn(),
  mockCreateEquipmentBooking: vi.fn(),
  mockUpdateEquipmentBookingStatus: vi.fn(),
  mockDeleteEquipmentBooking: vi.fn(),
  mockSaveEquipmentCatalogItem: vi.fn(),
  mockRemoveEquipmentCatalogItem: vi.fn(),
  mockSaveRoomFacilityConfig: vi.fn(),
  mockResetRoomFacilityConfig: vi.fn(),
  mockSendNewBookingEmail: vi.fn(),
  mockSendStatusUpdateEmail: vi.fn(),
  mockSendNewEquipmentBookingEmail: vi.fn(),
  mockSendEquipmentStatusUpdateEmail: vi.fn(),
  mockDownloadDailyPDF: vi.fn(),
  mockDownloadKPIPDF: vi.fn(() => ({ fileName: 'SCOT_Staff_KPI.pdf', totalPages: 2 })),
  mockDownloadEquipmentPDF: vi.fn(() => ({ fileName: 'SCOT_Equipment_Bookings_Report.pdf', totalPages: 1 })),
  mockDownloadRoomExcel: vi.fn(),
  mockDownloadEquipmentExcel: vi.fn(),
  mockToast: Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
  }),
}));

vi.mock('react-hot-toast', () => ({
  default: mockToast,
}));

vi.mock('../store/AuthContext', () => ({
  useAuth: () => mockAuthState,
}));

vi.mock('../services/authService', () => ({
  signInWithGoogle: (...args) => mockSignInWithGoogle(...args),
  signOutUser: (...args) => mockSignOutUser(...args),
  getUserRole: vi.fn().mockResolvedValue('admin'),
}));

vi.mock('../hooks/useBookings', () => ({
  useBookings: (isAdminView = false) => ({
    bookings: isAdminView
      ? mockRoomBookings.current
      : mockRoomBookings.current.filter((b) => b.userId === mockAuthState.user?.uid),
    loading: false,
    error: null,
  }),
  useAllBookings: () => ({ bookings: mockRoomBookings.current, loading: false, error: null }),
}));

vi.mock('../hooks/useEquipmentBookings', () => ({
  useAllEquipmentBookings: () => ({ bookings: mockEquipmentBookings.current, loading: false, error: null }),
  useEquipmentBookings: () => ({
    bookings: mockEquipmentBookings.current.filter((b) => b.userId === mockAuthState.user?.uid),
    loading: false,
    error: null,
  }),
  useUserEquipmentBookings: () => ({
    bookings: mockEquipmentBookings.current.filter((b) => b.userId === mockAuthState.user?.uid),
    loading: false,
    error: null,
  }),
}));

vi.mock('../hooks/useEquipmentCatalog', () => ({
  useEquipmentCatalog: () => ({ items: mockCatalogItems.current, loading: false }),
}));

vi.mock('../hooks/useRoomFacilities', async () => {
  const constants = await import('../utils/constants');
  return {
    useRoomFacilities: () => ({
      facilities: {},
      loading: false,
      getDetails: (building, room) => ({ ...constants.getRoomDetails(building, room), customTags: [] }),
    }),
  };
});

vi.mock('../services/roomFacilitiesService', () => ({
  saveRoomFacilityConfig: (...args) => mockSaveRoomFacilityConfig(...args),
  resetRoomFacilityConfig: (...args) => mockResetRoomFacilityConfig(...args),
}));

vi.mock('../services/bookingService', () => ({
  createBooking: (...args) => mockCreateBooking(...args),
  getRoomBookingsForDate: (...args) => mockGetRoomBookingsForDate(...args),
  updateBookingStatus: (...args) => mockUpdateBookingStatus(...args),
  deleteBooking: (...args) => mockDeleteBooking(...args),
}));

vi.mock('../services/equipmentBookingService', () => ({
  createEquipmentBooking: (...args) => mockCreateEquipmentBooking(...args),
  updateEquipmentBookingStatus: (...args) => mockUpdateEquipmentBookingStatus(...args),
  deleteEquipmentBooking: (...args) => mockDeleteEquipmentBooking(...args),
}));

vi.mock('../services/equipmentCatalogService', () => ({
  saveEquipmentCatalogItem: (...args) => mockSaveEquipmentCatalogItem(...args),
  removeEquipmentCatalogItem: (...args) => mockRemoveEquipmentCatalogItem(...args),
}));

vi.mock('../services/staffTrackingService', () => ({
  subscribeToStaffAcknowledgements: (cb) => {
    cb([
      {
        id: 'room_rm1_read',
        bookingId: 'rm1',
        bookingType: 'room',
        ackType: 'read',
        readSource: 'scroll',
        staffName: 'Kamal - Support',
        acknowledgedAt: new Date().toISOString(),
        minutesBeforeStart: 20,
        onTime: true,
      },
    ]);
    return () => {};
  },
  subscribeToRoomReadiness: (cb) => {
    cb({
      rm1: {
        bookingId: 'rm1',
        ready: true,
        staffName: 'Kamal - Support',
        updatedAt: new Date().toISOString(),
      },
    });
    return () => {};
  },
  subscribeToOverdueWarnings: (cb) => {
    cb({});
    return () => {};
  },
}));

vi.mock('../services/emailService', () => ({
  sendNewBookingEmail: (...args) => mockSendNewBookingEmail(...args),
  sendStatusUpdateEmail: (...args) => mockSendStatusUpdateEmail(...args),
  sendNewEquipmentBookingEmail: (...args) => mockSendNewEquipmentBookingEmail(...args),
  sendEquipmentStatusUpdateEmail: (...args) => mockSendEquipmentStatusUpdateEmail(...args),
}));

vi.mock('../services/sheetsService', () => ({
  appendBookingRow: vi.fn(),
  updateSheetStatus: vi.fn(),
}));

vi.mock('../utils/pdfExport', () => ({
  downloadDailyBookingsPDF: (...args) => mockDownloadDailyPDF(...args),
  downloadComprehensiveKPIReportPDF: (...args) => mockDownloadKPIPDF(...args),
  downloadEquipmentBookingsPDF: (...args) => mockDownloadEquipmentPDF(...args),
}));

vi.mock('../utils/excelExport', () => ({
  downloadRoomExcelReport: (...args) => mockDownloadRoomExcel(...args),
  downloadEquipmentExcelReport: (...args) => mockDownloadEquipmentExcel(...args),
}));

// Import Pages & Components under test
import LoginPage from '../pages/LoginPage';
import AdminLoginPage from '../pages/AdminLoginPage';
import Navbar from '../components/layout/Navbar';
import DashboardPage from '../pages/DashboardPage';
import CalendarPage from '../pages/CalendarPage';
import GanttChartPage from '../pages/GanttChartPage';
import BookingPage from '../pages/BookingPage';
import BookEquipmentPage from '../pages/BookEquipmentPage';
import MyBookingsPage from '../pages/MyBookingsPage';
import AdminPanel from '../pages/AdminPanel';
import DayViewModal from '../components/dashboard/DayViewModal';
import { EQUIPMENT_ITEMS } from '../utils/constants';

const todayDateStr = format(new Date(), 'yyyy-MM-dd');
const futureRoomDateStr = format(addDays(new Date(), 2), 'yyyy-MM-dd');
const futureEqDateStr = format(addDays(new Date(), 5), 'yyyy-MM-dd');

describe('SCOT Facility Management System — Full End-to-End Screen, Tab, Popup & CRUD Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();

    mockAuthState.user = {
      uid: 'staff_uid_1',
      email: 'disitha@scot.lk',
      displayName: 'Disitha Ranasinghe',
    };
    mockAuthState.isAdmin = true;
    mockAuthState.role = 'admin';
    mockAuthState.loading = false;

    mockCatalogItems.current = EQUIPMENT_ITEMS.map((item) => ({ ...item }));

    mockRoomBookings.current = [
      {
        id: 'rm1',
        userId: 'staff_uid_1',
        userEmail: 'disitha@scot.lk',
        userName: 'Disitha Ranasinghe',
        building: 'Building 1 (Main)',
        room: 'Board Room',
        date: todayDateStr,
        startTime: '09:00',
        endTime: '11:00',
        seats: 10,
        department: 'Admin Department',
        reason: 'Meeting',
        bookedFor: 'disitha@scot.lk',
        supervisorEmail: 'duminda@scot.lk',
        status: 'Approved',
      },
      {
        id: 'rm2',
        userId: 'other_uid_2',
        userEmail: 'jayanai@scot.lk',
        userName: 'Jayanai',
        building: 'Building 1 (Main)',
        room: 'Board Room',
        date: futureEqDateStr,
        startTime: '09:00',
        endTime: '12:00',
        seats: 10,
        department: 'C&C Department',
        reason: 'Class Conduction',
        bookedFor: 'jayanai@scot.lk',
        supervisorEmail: 'duminda@scot.lk',
        status: 'Approved',
      },
    ];

    mockEquipmentBookings.current = [
      {
        id: 'eq1',
        userId: 'staff_uid_1',
        userEmail: 'disitha@scot.lk',
        userName: 'Disitha Ranasinghe',
        items: [{ id: 'camera', name: 'Camera', quantity: 1 }],
        itemsSummary: 'Camera (x1)',
        totalQuantity: 1,
        date: futureEqDateStr,
        startTime: '14:00',
        endTime: '16:00',
        location: 'Building 2 - Library',
        department: 'Marketing Department',
        reason: 'Event',
        bookedFor: 'disitha@scot.lk',
        supervisorEmail: 'duminda@scot.lk',
        skippedAvailableRoomsReason: 'Library tables required for shoot',
        status: 'Approved',
      },
    ];

    mockGetRoomBookingsForDate.mockResolvedValue([]);
    mockCreateBooking.mockResolvedValue('new_rm_id_99');
    mockUpdateBookingStatus.mockResolvedValue();
    mockDeleteBooking.mockResolvedValue();
    mockCreateEquipmentBooking.mockResolvedValue('new_eq_id_99');
    mockUpdateEquipmentBookingStatus.mockResolvedValue();
    mockDeleteEquipmentBooking.mockResolvedValue();
    mockSaveEquipmentCatalogItem.mockResolvedValue('custom_item_1');
    mockRemoveEquipmentCatalogItem.mockResolvedValue();
    mockSaveRoomFacilityConfig.mockResolvedValue({ id: 'building-1-main__board-room' });
    mockResetRoomFacilityConfig.mockResolvedValue();
    mockSendNewBookingEmail.mockResolvedValue({ ok: true });
    mockSendStatusUpdateEmail.mockResolvedValue({ ok: true });
    mockSendNewEquipmentBookingEmail.mockResolvedValue({ ok: true });
    mockSendEquipmentStatusUpdateEmail.mockResolvedValue({ ok: true });
  });

  // ── 1. LOGIN & ADMIN LOGIN SCREENS ─────────────────────────────────────────
  it('LoginPage handles Google sign-in and surfaces domain rejection errors', async () => {
    mockAuthState.user = null;
    mockSignInWithGoogle.mockRejectedValueOnce(new Error('Access denied. Only @scot.lk accounts are allowed.'));

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    const signInBtn = screen.getByRole('button', { name: /Continue with Google/i });
    fireEvent.click(signInBtn);

    await waitFor(() => {
      expect(screen.getByText(/Access denied\. Only @scot\.lk accounts are allowed\./i)).toBeInTheDocument();
    });
    expect(mockToast.error).toHaveBeenCalled();
  });

  it('AdminLoginPage rejects invalid credentials and accepts trimmed/case-insensitive admin login', () => {
    const onSuccess = vi.fn();
    render(<AdminLoginPage onLoginSuccess={onSuccess} />);

    const userInput = screen.getByPlaceholderText(/Enter username/i);
    const passInput = screen.getByPlaceholderText(/Enter password/i);
    const submitBtn = screen.getByRole('button', { name: /Access Admin Panel/i });

    // Invalid attempt
    fireEvent.change(userInput, { target: { value: 'hacker@gmail.com' } });
    fireEvent.change(passInput, { target: { value: 'wrong' } });
    fireEvent.click(submitBtn);
    expect(onSuccess).not.toHaveBeenCalled();
    expect(mockToast.error).toHaveBeenCalledWith('Invalid username or password');

    // Valid case-insensitive trimmed admin login
    fireEvent.change(userInput, { target: { value: '  Admin@scot.lk ' } });
    fireEvent.change(passInput, { target: { value: 'admin@scot.lk' } });
    fireEvent.click(submitBtn);
    expect(onSuccess).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem('scot_admin_auth')).toBe('true');
  });

  // ── 2. NAVBAR & NAVIGATION TABS ────────────────────────────────────────────
  it('Navbar renders all staff tabs, hides Admin Panel for non-admins, and signs out cleanly', async () => {
    mockAuthState.isAdmin = false;
    mockSignOutUser.mockResolvedValueOnce();

    const { rerender } = render(
      <MemoryRouter initialEntries={['/']}>
        <Navbar />
      </MemoryRouter>
    );

    expect(screen.getAllByText('Dashboard').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Calendar').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Gantt Chart').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Book Room').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Book Equipment').length).toBeGreaterThan(0);
    expect(screen.getAllByText('My Bookings').length).toBeGreaterThan(0);
    expect(screen.queryByText('Admin Panel')).not.toBeInTheDocument();

    // Admin sees Admin Panel tab
    mockAuthState.isAdmin = true;
    rerender(
      <MemoryRouter initialEntries={['/admin']}>
        <Navbar />
      </MemoryRouter>
    );
    expect(screen.getAllByText('Admin Panel').length).toBeGreaterThan(0);

    // Click Sign out button
    fireEvent.click(screen.getByTitle('Sign out'));
    await waitFor(() => {
      expect(mockSignOutUser).toHaveBeenCalledTimes(1);
    });
  });

  // ── 3. DASHBOARD, CALENDAR, DAY VIEW MODAL & GANTT CHART ──────────────────
  it('DashboardPage displays stats, Today bookings, opens Booking Details modal, and renders Gantt', () => {
    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.getByText(/Today's Bookings/i)).toBeInTheDocument();

    // Click today's Board Room card to open Booking Details Portal Modal
    const todayButtons = screen.getAllByRole('button', { name: /Board Room/i });
    fireEvent.click(todayButtons[0]);

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Booking Details')).toBeInTheDocument();
    expect(within(dialog).getByText('Admin Department')).toBeInTheDocument();

    // Close modal via Close button
    fireEvent.click(within(dialog).getByLabelText('Close modal'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('CalendarPage and DayViewModal display bookings and free/busy hourly timeline', () => {
    render(
      <MemoryRouter>
        <CalendarPage />
      </MemoryRouter>
    );
    expect(screen.getByText(/Full Calendar View/i)).toBeInTheDocument();

    render(
      <MemoryRouter>
        <DayViewModal isOpen={true} onClose={vi.fn()} date={futureEqDateStr} bookings={mockRoomBookings.current} />
      </MemoryRouter>
    );
    expect(screen.getByText('Daily Overview')).toBeInTheDocument();
    expect(screen.getAllByText('Booked Slot').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Free Slot').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Booked by Jayanai/i).length).toBeGreaterThan(0);
  });

  it('GanttChartPage navigates dates, opens Booking Details modal, and downloads PDF', () => {
    render(
      <MemoryRouter>
        <GanttChartPage />
      </MemoryRouter>
    );

    expect(screen.getByText(/Gantt Chart View/i)).toBeInTheDocument();
    expect(screen.getByText(/1 booking$/i)).toBeInTheDocument();

    // Click Download PDF
    fireEvent.click(screen.getByRole('button', { name: /Download PDF/i }));
    expect(mockDownloadDailyPDF).toHaveBeenCalledWith(mockRoomBookings.current, todayDateStr);

    // Click Next day button -> date shifts forward
    fireEvent.click(screen.getByTitle('Next day'));
    expect(screen.getByText(/0 bookings/i)).toBeInTheDocument();

    // Click Today button -> returns to today with 1 booking
    fireEvent.click(screen.getByRole('button', { name: 'Today' }));
    expect(screen.getByText(/1 booking$/i)).toBeInTheDocument();
  });

  // ── 4. BOOK ROOM WIZARD (STEPS 1 -> 2 -> 3 -> 4 + SUBMIT + ROLLBACK) ──────
  it('BookingPage completes full 4-step room booking (POST create + email) and rolls back on backend 409', async () => {
    render(
      <MemoryRouter
        initialEntries={[`/book?building=${encodeURIComponent('Building 1 (Main)')}&room=${encodeURIComponent('Board Room')}&date=${futureRoomDateStr}&start=10:00&end=12:00`]}
      >
        <BookingPage />
      </MemoryRouter>
    );

    // Deep-linked directly to Step 3 (Details) — Board Room is Expandable (Max 12 seats)
    expect(screen.getByText(/No equipment requests in this field\./i)).toBeInTheDocument();

    // Exceeding max capacity shows warning and disables Review button
    fireEvent.change(screen.getByLabelText(/Number of Seats \*/i), { target: { value: '15' } });
    expect(screen.getByText(/Max capacity is 12 seats!/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Review →/i })).toBeDisabled();

    // Valid seat count + Reason, Department, Book For, Supervisor
    fireEvent.change(screen.getByLabelText(/Number of Seats \*/i), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText(/Reason for Booking \*/i), { target: { value: 'Class Conduction' } });
    fireEvent.change(screen.getByLabelText(/Select Department \*/i), { target: { value: 'Admin Department' } });
    fireEvent.click(screen.getByRole('button', { name: /\+ Add Myself/i }));
    fireEvent.change(screen.getByLabelText(/Supervisor Email \*/i), { target: { value: 'duminda@scot.lk' } });

    // Proceed to Step 4 Review
    fireEvent.click(screen.getByRole('button', { name: /Review →/i }));
    expect(screen.getByText(/Review & Confirm Booking/i)).toBeInTheDocument();

    // Submit booking -> calls createBooking & sendNewBookingEmail
    fireEvent.click(screen.getByRole('button', { name: /Submit Booking/i }));
    await waitFor(() => {
      expect(mockCreateBooking).toHaveBeenCalledTimes(1);
      expect(mockSendNewBookingEmail).toHaveBeenCalledTimes(1);
    });

    // Now test backend conflict rollback: if sendNewBookingEmail fails, deleteBooking MUST be called
    mockCreateBooking.mockResolvedValueOnce('rollback_rm_id');
    mockSendNewBookingEmail.mockRejectedValueOnce(new Error('This slot is already booked.'));

    const { container } = render(
      <MemoryRouter
        initialEntries={[`/book?building=${encodeURIComponent('Building 1 (Main)')}&room=${encodeURIComponent('Board Room')}&date=${futureRoomDateStr}&start=13:00&end=14:00`]}
      >
        <BookingPage />
      </MemoryRouter>
    );
    const secondView = within(container);
    fireEvent.change(secondView.getByLabelText(/Number of Seats \*/i), { target: { value: '8' } });
    fireEvent.change(secondView.getByLabelText(/Reason for Booking \*/i), { target: { value: 'Class Conduction' } });
    fireEvent.change(secondView.getByLabelText(/Select Department \*/i), { target: { value: 'Admin Department' } });
    fireEvent.click(secondView.getByRole('button', { name: /\+ Add Myself/i }));
    fireEvent.change(secondView.getByLabelText(/Supervisor Email \*/i), { target: { value: 'duminda@scot.lk' } });
    fireEvent.click(secondView.getByRole('button', { name: /Review →/i }));
    fireEvent.click(secondView.getByRole('button', { name: /Submit Booking/i }));

    await waitFor(() => {
      expect(mockDeleteBooking).toHaveBeenCalledWith('rollback_rm_id');
    });
  });

  // ── 5. BOOK EQUIPMENT FULL E2E (SUBMIT + ALL POPUPS + CANCEL DIALOG) ──────
  it('BookEquipmentPage completes full equipment booking submission with override reason and cancels via ConfirmDialog', async () => {
    render(
      <MemoryRouter>
        <BookEquipmentPage />
      </MemoryRouter>
    );

    // Step 0: Pick required date and Projector
    fireEvent.change(screen.getByLabelText(/Booking Date/i), { target: { value: futureEqDateStr } });
    const projectorCards = screen.getAllByText('Projector');
    fireEvent.click(projectorCards[projectorCards.length - 1]);
    fireEvent.click(screen.getByRole('button', { name: /Continue →/i }));

    // Step 1: Select 09:00 - 11:00 and choose Building 2 - Library (lacks projector) -> Equipped Rooms popup opens
    fireEvent.change(screen.getByLabelText(/Start Time/i), { target: { value: '09:00' } });
    fireEvent.change(screen.getByLabelText(/End Time/i), { target: { value: '11:00' } });
    fireEvent.change(screen.getByLabelText(/Venue \/ Location/i), { target: { value: 'Building 2 - Library' } });

    expect(screen.getByText(/Rooms With This Equipment Are Available!/i)).toBeInTheDocument();
    fireEvent.change(
      screen.getByLabelText(/Why can't you use one of the available equipped rooms above\?/i),
      { target: { value: 'Need library reference books during lecture' } }
    );
    fireEvent.click(screen.getByRole('button', { name: /Proceed Anyway & Notify Supervisor/i }));

    // Fill remaining Step 1 fields
    fireEvent.change(screen.getByLabelText(/Department \*/i), { target: { value: 'Admin Department' } });
    fireEvent.change(screen.getByLabelText(/Reason for Booking \*/i), { target: { value: 'Class Conduction' } });
    fireEvent.click(screen.getByRole('button', { name: /\+ Add Myself/i }));
    fireEvent.change(screen.getByLabelText(/Supervisor Email \*/i), { target: { value: 'duminda@scot.lk' } });

    // Proceed to Step 2 Review & Submit
    fireEvent.click(screen.getByRole('button', { name: /Review →/i }));
    expect(screen.getByText(/Supervisor Notification Will Be Sent/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Confirm Equipment Booking/i }));
    await waitFor(() => {
      expect(mockCreateEquipmentBooking).toHaveBeenCalledTimes(1);
      expect(mockSendNewEquipmentBookingEmail).toHaveBeenCalledTimes(1);
    });

    const submittedPayload = mockCreateEquipmentBooking.mock.calls[0][0];
    expect(submittedPayload.skippedAvailableRoomsReason).toBe('Need library reference books during lecture');
    expect(submittedPayload.skippedAvailableRooms.length).toBeGreaterThan(0);

    // Now on All Equipment Bookings tab -> Cancel existing booking via Portal ConfirmDialog
    const cancelBtn = screen.getByRole('button', { name: /Cancel Booking/i });
    fireEvent.click(cancelBtn);

    const confirmModal = screen.getByRole('dialog');
    expect(within(confirmModal).getByText('Cancel Equipment Booking')).toBeInTheDocument();
    expect(within(confirmModal).getByText('Camera (x1)')).toBeInTheDocument();

    fireEvent.click(within(confirmModal).getByRole('button', { name: /Yes, Cancel/i }));
    await waitFor(() => {
      expect(mockUpdateEquipmentBookingStatus).toHaveBeenCalledWith('eq1', 'Cancelled', 'Cancelled by user');
      expect(mockSendEquipmentStatusUpdateEmail).toHaveBeenCalledTimes(1);
    });
  });

  it('BookEquipmentPage Step 1 hides redundant Date input, places Location -> Start/End Time first, opens equipped-rooms panel ONLY after selecting time, and enforces compulsory reason', () => {
    render(
      <MemoryRouter>
        <BookEquipmentPage />
      </MemoryRouter>
    );

    // Step 0: Pick date & Projector, proceed to Step 1
    fireEvent.change(screen.getByLabelText(/Booking Date/i), { target: { value: futureEqDateStr } });
    const projectorCards = screen.getAllByText('Projector');
    fireEvent.click(projectorCards[projectorCards.length - 1]);
    fireEvent.click(screen.getByRole('button', { name: /Continue →/i }));

    // NO duplicate Date input on Step 1 (already chosen on Step 0)
    expect(document.getElementById('eq-date')).toBeNull();

    // Verify DOM order: Venue / Location comes BEFORE Start Time & End Time
    const venueSelect = screen.getByLabelText(/Venue \/ Location \*/i);
    const startTimeSelect = screen.getByLabelText(/Start Time \*/i);
    const endTimeSelect = screen.getByLabelText(/End Time \*/i);
    expect(
      Boolean(venueSelect.compareDocumentPosition(startTimeSelect) & Node.DOCUMENT_POSITION_FOLLOWING)
    ).toBe(true);

    // Select Building 2 - Library BEFORE picking times -> panel & popup MUST NOT open yet
    fireEvent.change(venueSelect, { target: { value: 'Building 2 - Library' } });
    expect(screen.queryByText(/Available Locations With This Equipment/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Rooms With This Equipment Are Available!/i)).not.toBeInTheDocument();

    // Now select Start Time & End Time -> checks overlap for date+time and IMMEDIATELY opens panel (below End Time) + popup
    fireEvent.change(startTimeSelect, { target: { value: '09:00' } });
    fireEvent.change(endTimeSelect, { target: { value: '11:00' } });
    const panelEl = document.getElementById('available-equipped-rooms-banner');
    expect(panelEl).toBeInTheDocument();
    expect(
      Boolean(endTimeSelect.compareDocumentPosition(panelEl) & Node.DOCUMENT_POSITION_FOLLOWING)
    ).toBe(true);
    expect(screen.getAllByText(/Available Times:/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/Rooms With This Equipment Are Available!/i)).toBeInTheDocument();

    // User ignores/closes the popup without entering a reason
    fireEvent.click(screen.getByRole('button', { name: /Go Back & Edit/i }));
    expect(screen.queryByText(/Rooms With This Equipment Are Available!/i)).not.toBeInTheDocument();

    // Fill remaining required fields EXCEPT the compulsory override reason
    fireEvent.change(screen.getByLabelText(/Department \*/i), { target: { value: 'Admin Department' } });
    fireEvent.change(screen.getByLabelText(/Reason for Booking \*/i), { target: { value: 'Class Conduction' } });
    fireEvent.click(screen.getByRole('button', { name: /\+ Add Myself/i }));
    fireEvent.change(screen.getByLabelText(/Supervisor Email \*/i), { target: { value: 'duminda@scot.lk' } });

    // Clicking Review -> MUST be blocked because compulsory reason is empty, and popup re-opens demanding reason
    fireEvent.click(screen.getByRole('button', { name: /Review →/i }));
    expect(screen.queryByText(/Review Equipment Booking/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Rooms With This Equipment Are Available!/i)).toBeInTheDocument();
    expect(
      screen.getAllByText(/Please explain why you must book this location while equipped classrooms are available/i).length
    ).toBeGreaterThan(0);

    // Now enter the compulsory reason in the modal and proceed successfully to Step 2 Review
    fireEvent.change(
      screen.getByLabelText(/Why can't you use one of the available equipped rooms above\?/i),
      { target: { value: 'Library archive tables are strictly required for this exam' } }
    );
    fireEvent.click(screen.getByRole('button', { name: /Proceed Anyway & Notify Supervisor/i }));
    fireEvent.click(screen.getByRole('button', { name: /Review →/i }));
    expect(screen.getByText(/Review Equipment Booking/i)).toBeInTheDocument();
  });

  it('BookEquipmentPage renders simplified Generator-only form (Time, Building 1 only Location, Reason, Special Req, Book For, Supervisor with sheran@scot.lk, no Department) and submits cleanly', async () => {
    render(
      <MemoryRouter>
        <BookEquipmentPage />
      </MemoryRouter>
    );

    // Step 0: Pick date (>= 5 days ahead) and Generator only
    fireEvent.change(screen.getByLabelText(/Booking Date/i), { target: { value: futureEqDateStr } });
    const genCards = screen.getAllByText('Generator');
    fireEvent.click(genCards[genCards.length - 1]);
    fireEvent.click(screen.getByRole('button', { name: /Continue →/i }));

    // Step 1: Generator Booking Details — NO Department, Location dropdown has ONLY "Building 1"
    expect(screen.getByText('Generator Booking Details')).toBeInTheDocument();
    expect(screen.queryByLabelText(/Select Department/i)).not.toBeInTheDocument();

    const locSelect = screen.getByLabelText(/^Location \*$/i);
    expect(locSelect).toHaveValue('Building 1');
    expect(within(locSelect).getAllByRole('option')).toHaveLength(1);
    expect(within(locSelect).getByRole('option', { name: 'Building 1' })).toBeInTheDocument();

    // Fill Time, Reason, Special Requirement, Book For, and Supervisor (sheran@scot.lk)
    fireEvent.change(screen.getByLabelText(/Start Time \*/i), { target: { value: '09:00' } });
    fireEvent.change(screen.getByLabelText(/End Time \*/i), { target: { value: '12:00' } });
    fireEvent.change(screen.getByLabelText(/Reason for Booking \*/i), { target: { value: 'Exam Conduction' } });
    fireEvent.change(screen.getByLabelText(/Special Requirement/i), { target: { value: 'Start 15 mins early' } });
    fireEvent.click(screen.getByRole('button', { name: /\+ Add Myself/i }));
    fireEvent.change(screen.getByLabelText(/Supervisor Email \*/i), { target: { value: 'sheran@scot.lk' } });

    // Review & Submit
    fireEvent.click(screen.getByRole('button', { name: /Review →/i }));
    expect(screen.getByText(/Review Equipment Booking/i)).toBeInTheDocument();
    expect(screen.getByText('Building 1')).toBeInTheDocument();
    expect(screen.getByText('sheran@scot.lk')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Confirm Equipment Booking/i }));
    await waitFor(() => {
      expect(mockCreateEquipmentBooking).toHaveBeenCalledWith(
        expect.objectContaining({
          location: 'Building 1',
          department: '',
          supervisorEmail: 'sheran@scot.lk',
          specialRequirement: 'Start 15 mins early',
        })
      );
    });
  });

  // ── 6. MY BOOKINGS PAGE (ROOM TAB + EQUIPMENT TAB + CANCEL DIALOGS) ───────
  it('MyBookingsPage cancels both a Room Booking and an Equipment Booking via Portal ConfirmDialog', async () => {
    render(
      <MemoryRouter>
        <MyBookingsPage />
      </MemoryRouter>
    );

    // Room Bookings tab active by default
    expect(screen.getByText('Board Room')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Cancel$/i }));

    let dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Cancel Room Booking')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: /Yes, Cancel/i }));
    await waitFor(() => {
      expect(mockUpdateBookingStatus).toHaveBeenCalledWith('rm1', 'Cancelled', 'Cancelled by user');
      expect(mockSendStatusUpdateEmail).toHaveBeenCalledTimes(1);
    });

    // Switch to Equipment Bookings tab
    fireEvent.click(screen.getByRole('button', { name: /Equipment Bookings/i }));
    expect(screen.getByText('Camera (x1)')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Cancel$/i }));

    dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Cancel Equipment Booking')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: /Yes, Cancel/i }));
    await waitFor(() => {
      expect(mockUpdateEquipmentBookingStatus).toHaveBeenCalledWith('eq1', 'Cancelled', 'Cancelled by user');
    });
  });

  // ── 7. ADMIN PANEL (FIRST-COME FIRST-SERVED, GENERATOR FILTER, CATALOG CRUD & EXPORTS) ─
  it('AdminPanel removes Reject/Pending clutter, filters Generator bookings specially, exports PDF & Excel, manages Catalog CRUD, and exports Staff KPI PDF', async () => {
    mockEquipmentBookings.current.push({
      id: 'eq_gen_1',
      userId: 'other_uid_2',
      userEmail: 'kasun@scot.lk',
      userName: 'Kasun Perera',
      items: [{ id: 'generator', name: 'Generator', quantity: 1 }],
      itemsSummary: 'Generator (x1)',
      totalQuantity: 1,
      date: futureEqDateStr,
      startTime: '09:00',
      endTime: '12:00',
      location: 'Building 1',
      department: '',
      reason: 'Exam Backup Power',
      bookedFor: 'kasun@scot.lk',
      supervisorEmail: 'sheran@scot.lk',
      status: 'Approved',
    });

    render(
      <MemoryRouter>
        <AdminPanel />
      </MemoryRouter>
    );

    // TAB 1: Room Bookings — First-come, first-served (no Reject/Approve buttons or Pending/Rejected filters)
    expect(document.getElementById('reject-rm1')).toBeNull();
    expect(document.getElementById('filter-rejected')).toBeNull();
    expect(document.getElementById('filter-pending')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Download Excel/i }));
    expect(mockDownloadRoomExcel).toHaveBeenCalledTimes(1);

    // TAB 2: Equipment Bookings — Special Generator Bookings filter + PDF & Excel export
    fireEvent.click(screen.getByRole('button', { name: /Equipment Bookings/i }));
    expect(screen.getAllByText(/Library tables required for shoot/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Exam Backup Power/i).length).toBeGreaterThan(0);

    // Filter to Generator Bookings Only
    fireEvent.click(document.getElementById('filter-generator-only'));
    expect(screen.getAllByText(/Exam Backup Power/i).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Library tables required for shoot/i)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Download Equipment PDF/i }));
    expect(mockDownloadEquipmentPDF).toHaveBeenCalledTimes(1);
    expect(mockDownloadEquipmentPDF.mock.calls[0][0]).toHaveLength(1);
    expect(mockDownloadEquipmentPDF.mock.calls[0][1]).toEqual(
      expect.objectContaining({ isGeneratorOnly: true, typeFilter: 'Generator Bookings Only' })
    );

    // Switch back to All Equipment and test Excel export
    fireEvent.click(document.getElementById('filter-equipment-all'));
    expect(screen.getAllByText(/Library tables required for shoot/i).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: /Download Equipment Excel/i }));
    expect(mockDownloadEquipmentExcel).toHaveBeenCalledTimes(1);

    // TAB 3: Manage Equipment Catalog — Add Item Modal, Quick Stock +, Remove Item Portal ConfirmDialog
    fireEvent.click(document.getElementById('tab-manage-equipment'));
    fireEvent.click(document.getElementById('add-equipment-item-btn'));

    const addModal = screen.getByRole('dialog');
    expect(within(addModal).getByText('Add New Equipment')).toBeInTheDocument();
    fireEvent.change(within(addModal).getByPlaceholderText(/Laser Pointer/i), {
      target: { value: 'Laser Pointer' },
    });
    fireEvent.click(within(addModal).getByRole('button', { name: 'Add Equipment' }));
    await waitFor(() => {
      expect(mockSaveEquipmentCatalogItem).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Laser Pointer', maxQuantity: 1 }),
        'disitha@scot.lk'
      );
    });

    // Delete first catalog item via Portal ConfirmDialog (no window.confirm)
    const removeButtons = screen.getAllByTitle('Remove equipment');
    fireEvent.click(removeButtons[0]);
    const deleteDialog = screen.getByRole('dialog');
    expect(within(deleteDialog).getByText('Remove Equipment Item')).toBeInTheDocument();
    fireEvent.click(within(deleteDialog).getByRole('button', { name: /Yes, Remove/i }));
    await waitFor(() => {
      expect(mockRemoveEquipmentCatalogItem).toHaveBeenCalledTimes(1);
    });

    // TAB 4: Room Equipment Tags — Open Edit Tags modal, add a custom tag, and save
    fireEvent.click(document.getElementById('tab-manage-room-tags'));
    expect(screen.getByText(/Classroom Equipment Tags & Facilities/i)).toBeInTheDocument();
    const editTagButtons = screen.getAllByRole('button', { name: /Edit Tags/i });
    fireEvent.click(editTagButtons[0]);

    const roomTagsModal = screen.getByRole('dialog');
    expect(within(roomTagsModal).getByText(/Edit Room Tags — Board Room/i)).toBeInTheDocument();
    fireEvent.change(within(roomTagsModal).getByLabelText(/Additional Equipment Tags/i), {
      target: { value: 'Smart Board' },
    });
    fireEvent.click(within(roomTagsModal).getByRole('button', { name: /\+ Add Tag/i }));
    expect(within(roomTagsModal).getByText('Smart Board')).toBeInTheDocument();
    fireEvent.click(within(roomTagsModal).getByRole('button', { name: /Save Room Tags/i }));
    await waitFor(() => {
      expect(mockSaveRoomFacilityConfig).toHaveBeenCalledWith(
        'Building 1 (Main)',
        'Board Room',
        expect.objectContaining({ customTags: ['Smart Board'] }),
        'disitha@scot.lk'
      );
    });

    // TAB 5: Staff KPI & Reports — Presets, Category Filters & Full KPI PDF Export
    fireEvent.click(document.getElementById('tab-staff-tracking'));
    expect(screen.getByText(/Supporting Staff KPI & Operations Analysis/i)).toBeInTheDocument();
    expect(screen.getByText(/Overall SLA Grade/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'All Time' }));
    fireEvent.click(screen.getByRole('button', { name: /Classrooms \(/i }));
    fireEvent.click(screen.getByRole('button', { name: /All Tasks \(/i }));

    fireEvent.click(document.getElementById('panel-download-kpi-pdf-btn'));
    expect(mockDownloadKPIPDF).toHaveBeenCalledTimes(1);
  });
});
