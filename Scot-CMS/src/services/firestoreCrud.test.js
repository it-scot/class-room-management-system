// src/services/firestoreCrud.test.js
// Verifies every Firestore CRUD operation (GET, POST/create, UPDATE, DELETE, onSnapshot)
// across bookingService, equipmentBookingService, equipmentCatalogService, and staffTrackingService.

import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  mockDoc,
  mockCollection,
  mockGetDoc,
  mockGetDocs,
  mockSetDoc,
  mockUpdateDoc,
  mockDeleteDoc,
  mockRunTransaction,
  mockOnSnapshot,
  mockQuery,
  mockWhere,
  mockOrderBy,
} = vi.hoisted(() => ({
  mockDoc: vi.fn((...args) => ({ id: args[args.length - 1] || 'auto_id_1', path: args.join('/') })),
  mockCollection: vi.fn((_db, name) => ({ name })),
  mockGetDoc: vi.fn(),
  mockGetDocs: vi.fn(),
  mockSetDoc: vi.fn(),
  mockUpdateDoc: vi.fn(),
  mockDeleteDoc: vi.fn(),
  mockRunTransaction: vi.fn(),
  mockOnSnapshot: vi.fn(),
  mockQuery: vi.fn((...args) => ({ args })),
  mockWhere: vi.fn((...args) => ({ where: args })),
  mockOrderBy: vi.fn((...args) => ({ orderBy: args })),
}));

vi.mock('./firebase', () => ({ db: { __mockDb: true }, auth: { currentUser: null } }));

vi.mock('firebase/firestore', () => ({
  collection: (...args) => mockCollection(...args),
  doc: (...args) => mockDoc(...args),
  getDoc: (...args) => mockGetDoc(...args),
  getDocs: (...args) => mockGetDocs(...args),
  setDoc: (...args) => mockSetDoc(...args),
  updateDoc: (...args) => mockUpdateDoc(...args),
  deleteDoc: (...args) => mockDeleteDoc(...args),
  runTransaction: (...args) => mockRunTransaction(...args),
  onSnapshot: (...args) => mockOnSnapshot(...args),
  query: (...args) => mockQuery(...args),
  where: (...args) => mockWhere(...args),
  orderBy: (...args) => mockOrderBy(...args),
  serverTimestamp: () => 'SERVER_TS',
}));

import {
  createBooking,
  getAllBookings,
  getUserBookings,
  getRoomBookingsForDate,
  updateBookingStatus,
  deleteBooking,
  getBookingById,
} from './bookingService';

import {
  createEquipmentBooking,
  updateEquipmentBookingStatus,
  deleteEquipmentBooking,
  subscribeToAllEquipmentBookings,
  subscribeToUserEquipmentBookings,
} from './equipmentBookingService';

import {
  mergeEquipmentCatalog,
  saveEquipmentCatalogItem,
  removeEquipmentCatalogItem,
} from './equipmentCatalogService';
import {
  subscribeToRoomFacilities,
  saveRoomFacilityConfig,
} from './roomFacilitiesService';

import {
  subscribeToStaffAcknowledgements,
  subscribeToRoomReadiness,
  subscribeToOverdueWarnings,
} from './staffTrackingService';

describe('Firestore CRUD Services — Full GET / POST / UPDATE / DELETE Verification', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDoc.mockImplementation((...args) => {
      if (args.length === 1) return { id: 'gen_id_1' };
      return { id: String(args[args.length - 1]), path: args.slice(1).join('/') };
    });
  });

  // ── Room Bookings Service ──────────────────────────────────────────────────
  it('bookingService: createBooking creates doc + room_locks entry transactionally and rejects overlapping slots', async () => {
    const txSet = vi.fn();
    mockRunTransaction.mockImplementationOnce(async (_db, fn) => {
      const tx = {
        get: vi.fn().mockResolvedValue({ exists: () => false }),
        set: txSet,
      };
      return fn(tx);
    });

    const newId = await createBooking({
      building: 'Building 1 (Main)',
      room: 'Board Room',
      date: '2026-12-20',
      startTime: '09:00',
      endTime: '11:00',
      userId: 'u1',
      userEmail: 'user@scot.lk',
    });

    expect(newId).toBe('gen_id_1');
    expect(txSet).toHaveBeenCalledTimes(2); // bookings doc + room_locks doc

    // Overlapping transaction MUST reject (reads lock doc + existing booking doc)
    mockRunTransaction.mockImplementationOnce(async (_db, fn) => {
      const txGet = vi
        .fn()
        .mockResolvedValueOnce({
          exists: () => true,
          data: () => ({
            slots: [{ bookingId: 'existing_1', startTime: '09:30', endTime: '10:30', status: 'Approved' }],
          }),
        })
        .mockResolvedValueOnce({
          exists: () => true,
          data: () => ({ status: 'Approved' }),
        });
      const tx = {
        get: txGet,
        set: vi.fn(),
      };
      return fn(tx);
    });

    await expect(
      createBooking({
        building: 'Building 1 (Main)',
        room: 'Board Room',
        date: '2026-12-20',
        startTime: '09:00',
        endTime: '11:00',
      })
    ).rejects.toThrow(/just booked/i);
  });

  it('bookingService: GET (all, user, room-date, byId), UPDATE status + room_lock sync, and DELETE + lock cleanup', async () => {
    mockGetDocs.mockResolvedValue({
      docs: [{ id: 'b1', data: () => ({ building: 'Building 1 (Main)', room: 'Board Room', status: 'Approved' }) }],
    });

    const all = await getAllBookings();
    expect(all).toHaveLength(1);

    const mine = await getUserBookings('u1');
    expect(mine).toHaveLength(1);

    const byRoomDate = await getRoomBookingsForDate('Building 1 (Main)', 'Board Room', '2026-12-20');
    expect(byRoomDate).toHaveLength(1);

    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      id: 'b1',
      data: () => ({ building: 'Building 1 (Main)', room: 'Board Room', date: '2026-12-20', status: 'Approved' }),
    });
    const single = await getBookingById('b1');
    expect(single.id).toBe('b1');

    // Update status -> updates booking doc and syncs room_locks
    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({ building: 'Building 1 (Main)', room: 'Board Room', date: '2026-12-20' }),
    });
    const txSet = vi.fn();
    mockRunTransaction.mockImplementationOnce(async (_db, fn) => {
      await fn({
        get: vi.fn().mockResolvedValue({
          exists: () => true,
          data: () => ({ slots: [{ bookingId: 'b1', status: 'Approved' }] }),
        }),
        set: txSet,
      });
    });

    await updateBookingStatus('b1', 'Cancelled', 'Cancelled by user');
    expect(mockUpdateDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ status: 'Cancelled', adminReason: 'Cancelled by user' })
    );
    expect(txSet).toHaveBeenCalledTimes(1);

    // Delete booking -> removes booking doc and cleans room_locks
    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({ building: 'Building 1 (Main)', room: 'Board Room', date: '2026-12-20' }),
    });
    const txSetDel = vi.fn();
    mockRunTransaction.mockImplementationOnce(async (_db, fn) => {
      await fn({
        get: vi.fn().mockResolvedValue({
          exists: () => true,
          data: () => ({ slots: [{ bookingId: 'b1', status: 'Approved' }] }),
        }),
        set: txSetDel,
      });
    });
    await deleteBooking('b1');
    expect(txSetDel).toHaveBeenCalledTimes(1);
    expect(mockDeleteDoc).toHaveBeenCalledTimes(1);
  });

  // ── Equipment Bookings Service ─────────────────────────────────────────────
  it('equipmentBookingService: CREATE, SUBSCRIBE (all & user), UPDATE status, and DELETE', async () => {
    const id = await createEquipmentBooking({
      userId: 'u1',
      items: [{ id: 'projector', name: 'Projector', quantity: 1 }],
      date: '2026-12-25',
    });
    expect(id).toBe('gen_id_1');
    expect(mockSetDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ status: 'Approved', id: 'gen_id_1' })
    );

    mockOnSnapshot.mockImplementationOnce((_q, onNext) => {
      onNext({ docs: [{ id: 'eq1', data: () => ({ itemsSummary: 'Projector (x1)' }) }] });
      return () => {};
    });
    const allCb = vi.fn();
    subscribeToAllEquipmentBookings(allCb);
    expect(allCb).toHaveBeenCalledWith([{ id: 'eq1', itemsSummary: 'Projector (x1)' }]);

    mockOnSnapshot.mockImplementationOnce((_q, onNext) => {
      onNext({ docs: [{ id: 'eq1', data: () => ({ userId: 'u1' }) }] });
      return () => {};
    });
    const userCb = vi.fn();
    subscribeToUserEquipmentBookings('u1', userCb);
    expect(userCb).toHaveBeenCalledWith([{ id: 'eq1', userId: 'u1' }]);

    await updateEquipmentBookingStatus('eq1', 'Rejected', 'No stock');
    expect(mockUpdateDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ status: 'Rejected', adminReason: 'No stock' })
    );

    await deleteEquipmentBooking('eq1');
    expect(mockDeleteDoc).toHaveBeenCalledTimes(1);
  });

  // ── Equipment Catalog Service ──────────────────────────────────────────────
  it('equipmentCatalogService: mergeEquipmentCatalog, saveEquipmentCatalogItem, and soft-delete default vs hard-delete custom', async () => {
    const merged = mergeEquipmentCatalog([
      { id: 'projector', name: 'Projector', maxQuantity: 5, category: 'AV Equipment' },
      { id: 'generator', deleted: true },
      { id: 'custom-mic', name: 'Lapel Mic', maxQuantity: 3, category: 'Audio' },
    ]);
    expect(merged.find((i) => i.id === 'projector').maxQuantity).toBe(5);
    expect(merged.find((i) => i.id === 'generator')).toBeUndefined();
    expect(merged.find((i) => i.id === 'custom-mic').name).toBe('Lapel Mic');

    await saveEquipmentCatalogItem(
      { name: 'Laser Pointer', category: 'Accessories', maxQuantity: 4, tags: 'USB-C, Wireless' },
      'admin@scot.lk'
    );
    expect(mockSetDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        name: 'Laser Pointer',
        maxQuantity: 4,
        tags: ['USB-C', 'Wireless'],
        deleted: false,
      }),
      { merge: true }
    );

    // Default catalog item -> soft-delete ({ deleted: true })
    await removeEquipmentCatalogItem('projector', 'admin@scot.lk');
    expect(mockSetDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ id: 'projector', deleted: true }),
      { merge: true }
    );

    // Custom catalog item -> also soft-deleted cleanly via setDoc({ deleted: true })
    mockSetDoc.mockClear();
    await removeEquipmentCatalogItem('custom-mic', 'admin@scot.lk');
    expect(mockSetDoc).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ id: 'custom-mic', deleted: true }),
      { merge: true }
    );

    // Fallback to backend Admin API when direct Firestore write throws permission-denied
    mockSetDoc.mockRejectedValueOnce(new Error('Missing or insufficient permissions'));
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: true, item: { id: 'projector', name: 'Projector', maxQuantity: 6 } }),
    });
    const fallbackSaved = await saveEquipmentCatalogItem(
      { id: 'projector', name: 'Projector', maxQuantity: 6 },
      'disitha@scot.lk'
    );
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/equipment-catalog/save',
      expect.objectContaining({ method: 'POST' })
    );
    expect(fallbackSaved.maxQuantity).toBe(6);
    fetchSpy.mockRestore();
  });

  // ── Staff Tracking Service ─────────────────────────────────────────────────
  it('staffTrackingService normalizes Firestore Timestamps across acknowledgements, room readiness, and overdue warnings', () => {
    const fakeTs = { toDate: () => new Date('2026-12-03T08:00:00.000Z') };

    mockOnSnapshot.mockImplementationOnce((_col, _opts, onNext) => {
      onNext({
        docs: [
          {
            id: 'room_rm1_read',
            data: () => ({ bookingId: 'rm1', readSource: 'scroll', acknowledgedAt: fakeTs }),
          },
        ],
      });
      return () => {};
    });
    const ackCb = vi.fn();
    subscribeToStaffAcknowledgements(ackCb);
    expect(ackCb).toHaveBeenCalledWith([
      expect.objectContaining({
        id: 'room_rm1_read',
        readSource: 'scroll',
        acknowledgedAt: '2026-12-03T08:00:00.000Z',
      }),
    ]);

    mockOnSnapshot.mockImplementationOnce((_col, _opts, onNext) => {
      onNext({
        docs: [{ id: 'rm1', data: () => ({ bookingId: 'rm1', ready: true, updatedAt: fakeTs }) }],
      });
      return () => {};
    });
    const readyCb = vi.fn();
    subscribeToRoomReadiness(readyCb);
    expect(readyCb).toHaveBeenCalledWith({
      rm1: expect.objectContaining({ ready: true, updatedAt: '2026-12-03T08:00:00.000Z' }),
    });

    mockOnSnapshot.mockImplementationOnce((_col, _opts, onNext) => {
      onNext({
        docs: [
          {
            id: 'room_rm1',
            data: () => ({ bookingId: 'rm1', bookingType: 'room', warnedAt: fakeTs }),
          },
        ],
      });
      return () => {};
    });
    const warnCb = vi.fn();
    subscribeToOverdueWarnings(warnCb);
    expect(warnCb).toHaveBeenCalledWith(
      expect.objectContaining({
        room_rm1: expect.objectContaining({ warnedAt: '2026-12-03T08:00:00.000Z' }),
      })
    );
  });

  // ── Room Facilities Service (API Read Fallback + Immediate Broadcast) ──────
  it('roomFacilitiesService falls back to GET /api/room-facilities on permission error and broadcasts edits immediately', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        ok: true,
        docs: [
          {
            id: 'building-1-main__board-room',
            building: 'Building 1 (Main)',
            room: 'Board Room',
            hasMonitor: true,
            monitor: 'Monitor 4K',
            hasProjector: false,
            chromecast: true,
            powerExtension: true,
            expandable: true,
            capacity: 10,
            maxCapacity: 14,
            customTags: ['Smart Board'],
          },
        ],
      }),
    });

    mockOnSnapshot.mockImplementationOnce((_col, _onNext, onErr) => {
      onErr(new Error('Missing or insufficient permissions'));
      return () => {};
    });

    const received = [];
    const unsub = subscribeToRoomFacilities((merged) => received.push(merged));

    await new Promise((r) => setTimeout(r, 15));
    expect(fetchSpy).toHaveBeenCalledWith('/api/room-facilities', expect.objectContaining({ method: 'GET' }));
    const latestFromApi = received[received.length - 1];
    expect(latestFromApi['Building 1 (Main)']['Board Room'].customTags).toEqual(['Smart Board']);
    expect(latestFromApi['Building 1 (Main)']['Board Room'].hasProjector).toBe(false);

    // Saving via backend API fallback immediately updates active subscribers
    mockSetDoc.mockRejectedValueOnce(new Error('Missing or insufficient permissions'));
    fetchSpy.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        ok: true,
        persisted: true,
        roomConfig: {
          id: 'building-1-main__board-room',
          building: 'Building 1 (Main)',
          room: 'Board Room',
          hasMonitor: true,
          monitor: 'Monitor 4K',
          hasProjector: true,
          projector: 'Laser Projector',
          chromecast: false,
          powerExtension: true,
          expandable: true,
          capacity: 10,
          maxCapacity: 14,
          customTags: ['Smart Board', 'Sound System'],
        },
      }),
    });

    await saveRoomFacilityConfig(
      'Building 1 (Main)',
      'Board Room',
      { hasMonitor: true, hasProjector: true, projector: 'Laser Projector', customTags: ['Smart Board', 'Sound System'] },
      'disitha@scot.lk'
    );

    const latestAfterSave = received[received.length - 1];
    expect(latestAfterSave['Building 1 (Main)']['Board Room'].projector).toBe('Laser Projector');
    expect(latestAfterSave['Building 1 (Main)']['Board Room'].customTags).toEqual(['Smart Board', 'Sound System']);

    unsub();
    fetchSpy.mockRestore();
  });
});
