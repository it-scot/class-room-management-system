import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import app from './index.js';

// Mock firebase-admin
vi.mock('firebase-admin', () => {
  return {
    default: {
      apps: [],
      app: vi.fn(),
      initializeApp: vi.fn(),
    },
    apps: [],
    app: vi.fn(),
    initializeApp: vi.fn(),
  };
});

vi.mock('firebase-admin/app', () => ({
  cert: vi.fn(),
}));

vi.mock('firebase-admin/firestore', () => ({
  getFirestore: vi.fn(() => ({
    collection: vi.fn(() => ({
      get: vi.fn().mockResolvedValue({ docs: [] }),
      where: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ docs: [] }) })),
    })),
  })),
}));

vi.mock('googleapis', () => {
  return {
    google: {
      auth: {
        GoogleAuth: class { constructor() {} },
      },
      sheets: vi.fn(() => ({
        spreadsheets: {
          values: {
            get: vi.fn().mockResolvedValue({ data: { values: [['Header']] } }),
            append: vi.fn().mockResolvedValue({}),
            update: vi.fn().mockResolvedValue({}),
          }
        }
      }))
    }
  };
});

const sendMailMock = vi.fn().mockResolvedValue({});
vi.mock('nodemailer', () => {
  return {
    default: {
      createTransport: vi.fn(() => ({
        sendMail: sendMailMock,
      })),
    },
    createTransport: vi.fn(() => ({
      sendMail: sendMailMock,
    }))
  };
});

process.env.GOOGLE_SHEET_ID = ''; // Disable sheets for unit tests
process.env.GANTT_PUBLIC_API_KEY = 'scot_gantt_test_secret_key_12345';
app.setTransporter({ sendMail: sendMailMock });

describe('SCOT Facility Management System — Backend API Tests', () => {
  it('GET /health and GET /api/health should return status ok and app name', async () => {
    const res1 = await request(app).get('/health');
    expect(res1.status).toBe(200);
    expect(res1.body).toEqual({ status: 'ok', app: 'SCOT Facility Management System' });

    const res2 = await request(app).get('/api/health');
    expect(res2.status).toBe(200);
    expect(res2.body).toEqual({ status: 'ok', app: 'SCOT Facility Management System' });
  });

  it('GET /api/stats returns 500 when Google Sheet is not configured', async () => {
    const res = await request(app).get('/api/stats');
    expect(res.status).toBe(500);
    expect(res.body.error).toBeTruthy();
  });

  it('GET /api/gantt/schedule should reject requests without a valid API key (401)', async () => {
    const noKeyRes = await request(app).get('/api/gantt/schedule');
    expect(noKeyRes.status).toBe(401);
    expect(noKeyRes.body.ok).toBe(false);

    const badKeyRes = await request(app)
      .get('/api/gantt/schedule')
      .set('x-api-key', 'wrong_key');
    expect(badKeyRes.status).toBe(401);
    expect(badKeyRes.body.ok).toBe(false);
  });

  it('GET /api/gantt/verify, /api/gantt/schedule, and /api/gantt/equipment should succeed with valid x-api-key', async () => {
    const verifyRes = await request(app)
      .get('/api/gantt/verify')
      .set('x-api-key', process.env.GANTT_PUBLIC_API_KEY);
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.ok).toBe(true);
    expect(verifyRes.body.scope).toBe('gantt:read');

    const scheduleRes = await request(app)
      .get('/api/gantt/schedule')
      .set('x-api-key', process.env.GANTT_PUBLIC_API_KEY);
    expect(scheduleRes.status).toBe(200);
    expect(scheduleRes.body.ok).toBe(true);
    expect(Array.isArray(scheduleRes.body.bookings)).toBe(true);
    expect(Array.isArray(scheduleRes.body.equipmentBookings)).toBe(true);
    expect(scheduleRes.body.buildings).toBeDefined();

    const eqRes = await request(app)
      .get('/api/gantt/equipment')
      .set('x-api-key', process.env.GANTT_PUBLIC_API_KEY);
    expect(eqRes.status).toBe(200);
    expect(eqRes.body.ok).toBe(true);
    expect(Array.isArray(eqRes.body.equipmentBookings)).toBe(true);
  });

  describe('POST /api/bookings/new', () => {
    it('should return 400 if required fields are missing', async () => {
      const res = await request(app)
        .post('/api/bookings/new')
        .send({ id: '123' });
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Missing required booking fields');
    });

    it('should send calendar invite ONLY to Book For + Supervisor (no admin broadcast) and trigger dayananda@scot.lk', async () => {
      sendMailMock.mockClear();
      const validBooking = {
        id: 'new_booking_1',
        userEmail: 'creator@scot.lk',
        bookForEmails: ['jayanai@scot.lk'],
        bookedFor: 'jayanai@scot.lk',
        supervisorEmail: 'duminda@scot.lk',
        building: 'Building 1 (Main)',
        room: 'Board Room',
        department: 'C&C Department',
        reason: 'Class Conduction',
        date: '2026-12-01',
        startTime: '10:00',
        endTime: '12:00',
      };

      const res = await request(app)
        .post('/api/bookings/new')
        .send(validBooking);

      expect(res.status).toBe(200);
      expect(res.body.ok).toBe(true);
      expect(sendMailMock).toHaveBeenCalledTimes(2);

      // Call 1: Calendar invite strictly to Book For + Supervisor
      const inviteMail = sendMailMock.mock.calls[0][0];
      expect(inviteMail.to).toContain('jayanai@scot.lk');
      expect(inviteMail.to).toContain('duminda@scot.lk');
      expect(inviteMail.to).not.toContain('admin@scot.lk');
      expect(inviteMail.to).not.toContain('it@scot.lk');
      expect(inviteMail.icalEvent).toBeDefined();

      // Call 2: Classroom trigger alert strictly to dayananda@scot.lk (NOT equipment-only recipients)
      const opsMail = sendMailMock.mock.calls[1][0];
      expect(opsMail.to).toBe('dayananda@scot.lk');
      expect(opsMail.to).not.toContain('ishan.madhuranga@scot.lk');
      expect(opsMail.to).not.toContain('disitha@scot.lk');
    });
  });

  describe('POST /api/bookings/status', () => {
    it('should return 400 if required fields are missing', async () => {
      const res = await request(app)
        .post('/api/bookings/status')
        .send({ id: '123' });
      expect(res.status).toBe(400);
    });

    it('should return 200 and notify Book For, Supervisor, and dayananda@scot.lk (without admin broadcast)', async () => {
      sendMailMock.mockClear();
      const res = await request(app)
        .post('/api/bookings/status')
        .send({
          id: '123',
          status: 'Approved',
          userEmail: 'user@scot.lk',
          bookedFor: 'kasun@scot.lk',
          supervisorEmail: 'shanaka@scot.lk',
          room: 'Classroom 101',
          date: '2026-12-01',
        });
      expect(res.status).toBe(200);
      expect(res.body.ok).toBe(true);
      expect(sendMailMock).toHaveBeenCalledTimes(2);
      expect(sendMailMock.mock.calls[0][0].to).toContain('kasun@scot.lk');
      expect(sendMailMock.mock.calls[0][0].to).toContain('shanaka@scot.lk');
      expect(sendMailMock.mock.calls[0][0].to).not.toContain('admin@scot.lk');
      expect(sendMailMock.mock.calls[1][0].to).toBe('dayananda@scot.lk');
    });
  });

  describe('POST /api/equipment-bookings/new', () => {
    it('should enforce 5-day advance booking rule for equipment (e.g. 18 Dec -> earliest 23 Dec)', async () => {
      const fourDaysAhead = new Date(Date.now() + 4 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const res = await request(app)
        .post('/api/equipment-bookings/new')
        .send({
          id: 'eq_1',
          userEmail: 'user@scot.lk',
          items: [{ id: 'generator', name: 'Generator', quantity: 1 }],
          date: fourDaysAhead,
          startTime: '09:00',
          endTime: '11:00',
        });
      expect(res.status).toBe(400);
      expect(res.body.error).toContain('5 days');
    });

    it('should accept equipment booking >= 5 days ahead and notify creator, Book For, Supervisor, dayananda@scot.lk, ishan.madhuranga@scot.lk, disitha@scot.lk, menura@scot.lk, and krishan@scot.lk', async () => {
      sendMailMock.mockClear();
      const future = new Date(Date.now() + 6 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const res = await request(app)
        .post('/api/equipment-bookings/new')
        .send({
          id: 'eq_2',
          userEmail: 'requester@scot.lk',
          bookForEmails: ['nimantha@scot.lk'],
          supervisorEmail: 'duminda@scot.lk',
          items: [{ id: 'camera', name: 'Camera', quantity: 1 }, { id: 'tripod', name: 'Tripod', quantity: 1 }],
          location: 'Building 1 - Board Room',
          department: 'Marketing Department',
          reason: 'Lecture Conduction',
          duplicateEquipmentNote: 'Projector (Room has Projector 1): Dual screen demo',
          date: future,
          startTime: '09:00',
          endTime: '12:00',
        });
      expect(res.status).toBe(200);
      expect(res.body.ok).toBe(true);
      expect(sendMailMock).toHaveBeenCalledTimes(2);
      // Booking creator + Book For + Supervisor receive calendar invite
      expect(sendMailMock.mock.calls[0][0].to).toContain('requester@scot.lk');
      expect(sendMailMock.mock.calls[0][0].to).toContain('nimantha@scot.lk');
      expect(sendMailMock.mock.calls[0][0].to).toContain('duminda@scot.lk');
      expect(sendMailMock.mock.calls[0][0].html).toContain('Dual screen demo');
      // Equipment alert recipients receive alert email
      expect(sendMailMock.mock.calls[1][0].to).toContain('dayananda@scot.lk');
      expect(sendMailMock.mock.calls[1][0].to).toContain('ishan.madhuranga@scot.lk');
      expect(sendMailMock.mock.calls[1][0].to).toContain('disitha@scot.lk');
      expect(sendMailMock.mock.calls[1][0].to).toContain('menura@scot.lk');
      expect(sendMailMock.mock.calls[1][0].to).toContain('krishan@scot.lk');
    });

    it('POST /api/equipment-bookings/new sends dedicated Supervisor Alert listing available equipped rooms & time frames when skipped', async () => {
      sendMailMock.mockClear();
      const future = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const res = await request(app)
        .post('/api/equipment-bookings/new')
        .send({
          id: 'eq_sup_alert_1',
          userEmail: 'requester@scot.lk',
          userName: 'Kasun Perera',
          bookForEmails: ['kasun@scot.lk'],
          supervisorEmail: 'duminda@scot.lk',
          items: [{ id: 'projector', name: 'Projector', quantity: 1 }],
          location: 'Building 2 - Library',
          department: 'Admin Department',
          reason: 'Lecture Conduction',
          skippedAvailableRoomsReason: 'Need library tables for group work',
          skippedAvailableRooms: [
            {
              room: 'Classroom 101',
              building: 'Building 1',
              matchedEquipment: 'Projector (Projector 1)',
              freeForRequestedSlot: true,
              freeSlots: ['08:00 – 12:00', '14:00 – 18:00'],
            },
          ],
          date: future,
          startTime: '09:00',
          endTime: '11:00',
        });

      expect(res.status).toBe(200);
      expect(res.body.ok).toBe(true);
      // 3 emails: (1) requester/bookFor/supervisor calendar invite, (2) equipment team alert, (3) threaded supervisor notice in same email chain
      expect(sendMailMock).toHaveBeenCalledTimes(3);
      const primaryMail = sendMailMock.mock.calls[0][0];
      const supervisorMail = sendMailMock.mock.calls[2][0];
      expect(primaryMail.messageId).toContain('eq-booking-eq_sup_alert_1');
      expect(supervisorMail.to).toBe('duminda@scot.lk');
      expect(supervisorMail.cc).toContain('requester@scot.lk');
      expect(supervisorMail.inReplyTo).toBe(primaryMail.messageId);
      expect(supervisorMail.references).toEqual([primaryMail.messageId]);
      expect(supervisorMail.subject).toContain('Supervisor Notice');
      expect(supervisorMail.html).toContain('Classroom 101');
      expect(supervisorMail.html).toContain('Projector (Projector 1)');
      expect(supervisorMail.html).toContain('08:00 – 12:00');
      expect(supervisorMail.html).toContain('Need library tables for group work');
    });

    it('POST /api/equipment-bookings/status notifies creator, Book For, Supervisor, and all equipment alert recipients', async () => {
      sendMailMock.mockClear();
      const res = await request(app)
        .post('/api/equipment-bookings/status')
        .send({
          id: 'eq_2',
          status: 'Cancelled',
          userEmail: 'requester@scot.lk',
          bookForEmails: ['nimantha@scot.lk'],
          supervisorEmail: 'duminda@scot.lk',
          items: [{ id: 'camera', name: 'Camera', quantity: 1 }],
          date: '2026-12-10',
          startTime: '09:00',
          endTime: '12:00',
        });
      expect(res.status).toBe(200);
      expect(res.body.ok).toBe(true);
      expect(sendMailMock).toHaveBeenCalledTimes(2);
      expect(sendMailMock.mock.calls[0][0].to).toContain('requester@scot.lk');
      expect(sendMailMock.mock.calls[0][0].to).toContain('nimantha@scot.lk');
      expect(sendMailMock.mock.calls[0][0].to).toContain('duminda@scot.lk');
      expect(sendMailMock.mock.calls[1][0].to).toContain('ishan.madhuranga@scot.lk');
      expect(sendMailMock.mock.calls[1][0].to).toContain('disitha@scot.lk');
      expect(sendMailMock.mock.calls[1][0].to).toContain('menura@scot.lk');
      expect(sendMailMock.mock.calls[1][0].to).toContain('krishan@scot.lk');
    });

    it('GET /api/cron/overdue-alerts returns 200 ok', async () => {
      const res = await request(app).get('/api/cron/overdue-alerts');
      expect(res.status).toBe(200);
      expect(res.body.ok).toBe(true);
    });

    it('POST /api/gantt/equipment/issue requires API key and emails ishan.madhuranga@scot.lk & disitha@scot.lk', async () => {
      const unauthRes = await request(app)
        .post('/api/gantt/equipment/issue')
        .send({ id: 'eq_issue_1' });
      expect(unauthRes.status).toBe(401);

      sendMailMock.mockClear();
      const res = await request(app)
        .post('/api/gantt/equipment/issue')
        .set('x-api-key', process.env.GANTT_PUBLIC_API_KEY)
        .send({
          id: 'eq_issue_1',
          items: [{ id: 'generator', name: 'Generator', quantity: 1 }],
          itemsSummary: 'Generator (x1)',
          location: 'Building 1 - Board Room',
          date: '2026-12-01',
          startTime: '09:00',
          endTime: '12:00',
          department: 'Admin Department',
          bookedFor: 'kasun@scot.lk',
          reason: 'Exam Conduction',
        });

      expect(res.status).toBe(200);
      expect(res.body.ok).toBe(true);
      expect(res.body.issued).toBe(true);
      expect(sendMailMock).toHaveBeenCalledTimes(1);
      expect(sendMailMock.mock.calls[0][0].to).toContain('ishan.madhuranga@scot.lk');
      expect(sendMailMock.mock.calls[0][0].to).toContain('disitha@scot.lk');
    });

    it('POST /api/gantt/room/ready requires API key and sends individual room ready & key handover email to all 4 managers', async () => {
      const unauthRes = await request(app)
        .post('/api/gantt/room/ready')
        .send({ id: 'room_ready_1' });
      expect(unauthRes.status).toBe(401);

      sendMailMock.mockClear();
      const res = await request(app)
        .post('/api/gantt/room/ready')
        .set('x-api-key', process.env.GANTT_PUBLIC_API_KEY)
        .send({
          id: 'room_ready_1',
          room: 'Board Room',
          building: 'Building 1 (Main)',
          date: '2026-12-01',
          startTime: '09:30',
          endTime: '12:00',
          department: 'C&C Department',
          seats: 10,
          bookedFor: 'kasun@scot.lk',
          reason: 'Lecture Conduction',
          staffName: 'Kamal - Support',
        });

      expect(res.status).toBe(200);
      expect(res.body.ok).toBe(true);
      expect(res.body.ready).toBe(true);
      expect(sendMailMock).toHaveBeenCalledTimes(1);
      expect(sendMailMock.mock.calls[0][0].to).toContain('ishan.madhuranga@scot.lk');
      expect(sendMailMock.mock.calls[0][0].to).toContain('disitha@scot.lk');
      expect(sendMailMock.mock.calls[0][0].to).toContain('menura@scot.lk');
      expect(sendMailMock.mock.calls[0][0].to).toContain('krishan@scot.lk');
      expect(sendMailMock.mock.calls[0][0].subject).toContain('Room Ready');
    });

    it('POST /api/gantt/acknowledge requires API key and records Seen WITHOUT sending an email', async () => {
      const unauthRes = await request(app)
        .post('/api/gantt/acknowledge')
        .send({ bookingId: 'room_ack_1' });
      expect(unauthRes.status).toBe(401);

      sendMailMock.mockClear();
      const res = await request(app)
        .post('/api/gantt/acknowledge')
        .set('x-api-key', process.env.GANTT_PUBLIC_API_KEY)
        .send({
          bookingId: 'room_ack_1',
          bookingType: 'room',
          title: 'Board Room (Building 1)',
          date: '2026-12-01',
          startTime: '08:00',
          endTime: '10:00',
          staffName: 'Kamal - Support',
          minutesBeforeStart: 25,
        });

      expect(res.status).toBe(200);
      expect(res.body.ok).toBe(true);
      expect(res.body.emailSent).toBe(false);
      expect(res.body.notified).toEqual([]);
      expect(sendMailMock).not.toHaveBeenCalled();
    });

    it('POST /api/gantt/overdue-warning requires API key and sends urgent key & room not taken warning email', async () => {
      const unauthRes = await request(app)
        .post('/api/gantt/overdue-warning')
        .send({ bookingId: 'room_overdue_1' });
      expect(unauthRes.status).toBe(401);

      sendMailMock.mockClear();
      const res = await request(app)
        .post('/api/gantt/overdue-warning')
        .set('x-api-key', process.env.GANTT_PUBLIC_API_KEY)
        .send({
          bookingType: 'room',
          booking: {
            id: 'room_overdue_1',
            room: 'Classroom 101',
            building: 'Building 1 (Main)',
            date: '2026-12-01',
            startTime: '08:00',
            endTime: '10:00',
            department: 'E&E Department',
            bookedFor: 'shanaka@scot.lk',
            reason: 'Lecture Conduction',
          },
        });

      expect(res.status).toBe(200);
      expect(res.body.ok).toBe(true);
      expect(res.body.sent).toBe(true);
      expect(sendMailMock).toHaveBeenCalledTimes(1);
      expect(sendMailMock.mock.calls[0][0].to).toContain('ishan.madhuranga@scot.lk');
      expect(sendMailMock.mock.calls[0][0].to).toContain('disitha@scot.lk');
      expect(sendMailMock.mock.calls[0][0].subject).toContain('URGENT WARNING');
      expect(sendMailMock.mock.calls[0][0].html).toContain('Classroom Key');
    });

    it('mobile app email endpoints work automatically with x-scot-app header (no manual API key needed)', async () => {
      sendMailMock.mockClear();
      const readyRes = await request(app)
        .post('/api/gantt/room/ready')
        .set('x-scot-app', 'scot-live-schedule')
        .send({
          id: 'room_ready_keyless_1',
          room: 'Board Room',
          building: 'Building 1 (Main)',
          date: '2026-12-01',
          startTime: '09:00',
          endTime: '11:00',
          staffName: 'Kamal',
        });
      expect(readyRes.status).toBe(200);
      expect(readyRes.body.ok).toBe(true);
      expect(readyRes.body.emailSent).toBe(true);
      expect(readyRes.body.notified).toEqual([
        'ishan.madhuranga@scot.lk',
        'disitha@scot.lk',
        'menura@scot.lk',
        'krishan@scot.lk',
      ]);

      const issueRes = await request(app)
        .post('/api/gantt/equipment/issue')
        .set('x-scot-app', 'scot-live-schedule')
        .send({
          id: 'eq_issue_keyless_1',
          items: [{ id: 'projector', name: 'Projector', quantity: 1 }],
          date: '2026-12-01',
          startTime: '09:00',
          endTime: '11:00',
        });
      expect(issueRes.status).toBe(200);
      expect(issueRes.body.ok).toBe(true);
      expect(issueRes.body.emailSent).toBe(true);

      const ackRes = await request(app)
        .post('/api/gantt/acknowledge')
        .set('x-scot-app', 'scot-live-schedule')
        .send({
          bookingId: 'ack_keyless_1',
          bookingType: 'room',
          readSource: 'scroll',
          title: 'Board Room',
          date: '2026-12-01',
          startTime: '09:00',
          endTime: '11:00',
        });
      expect(ackRes.status).toBe(200);
      expect(ackRes.body.ok).toBe(true);
      expect(ackRes.body.emailSent).toBe(false);
      expect(ackRes.body.readSource).toBe('scroll');
      expect(sendMailMock).toHaveBeenCalledTimes(2);
    });

    it('POST /api/gantt/push/register registers Android FCM tokens for background closed-app push notifications', async () => {
      const unauthRes = await request(app)
        .post('/api/gantt/push/register')
        .send({ fcmToken: 'test_token' });
      expect(unauthRes.status).toBe(401);

      const badRes = await request(app)
        .post('/api/gantt/push/register')
        .set('x-scot-app', 'scot-live-schedule')
        .send({});
      expect(badRes.status).toBe(400);

      const okRes = await request(app)
        .post('/api/gantt/push/register')
        .set('x-scot-app', 'scot-live-schedule')
        .send({
          fcmToken: 'fcm_android_token_123456',
          platform: 'android',
          staffName: 'Kamal - Security',
        });
      expect(okRes.status).toBe(200);
      expect(okRes.body.ok).toBe(true);
      expect(okRes.body.registered).toBe(true);
    });

    it('GET /api/gantt/push/status and POST /api/gantt/push/test enforce auth and return structured responses', async () => {
      const unauthStatus = await request(app).get('/api/gantt/push/status');
      expect(unauthStatus.status).toBe(401);

      const statusRes = await request(app)
        .get('/api/gantt/push/status')
        .set('x-scot-app', 'scot-live-schedule');
      expect(statusRes.status).toBe(200);
      expect(statusRes.body.ok).toBe(true);

      const unauthTest = await request(app).post('/api/gantt/push/test').send({});
      expect(unauthTest.status).toBe(401);

      const testRes = await request(app)
        .post('/api/gantt/push/test')
        .set('x-scot-app', 'scot-live-schedule')
        .send({ title: 'Test Ping', body: 'Checking push channel' });
      expect(testRes.status).toBe(200);
      expect(testRes.body.ok).toBe(true);
    });

    it('POST /api/equipment-bookings/new rejects missing required fields with 400 and POST /api/equipment-bookings/status rejects missing fields with 400', async () => {
      const badNew = await request(app)
        .post('/api/equipment-bookings/new')
        .send({ id: 'eq_missing' });
      expect(badNew.status).toBe(400);

      const badStatus = await request(app)
        .post('/api/equipment-bookings/status')
        .send({ id: 'eq_missing' });
      expect(badStatus.status).toBe(400);
    });

    it('POST /api/equipment-catalog/save and /delete reject non-admin accounts (403) and allow disitha@scot.lk (200)', async () => {
      const denied = await request(app)
        .post('/api/equipment-catalog/save')
        .send({ item: { name: 'Laser Pointer', maxQuantity: 2 }, adminEmail: 'student@scot.lk' });
      expect(denied.status).toBe(403);

      const saved = await request(app)
        .post('/api/equipment-catalog/save')
        .send({
          item: { id: 'projector', name: 'Projector', category: 'AV Equipment', maxQuantity: 4 },
          adminEmail: 'disitha@scot.lk',
        });
      expect(saved.status).toBe(200);
      expect(saved.body.ok).toBe(true);
      expect(saved.body.item.maxQuantity).toBe(4);
      expect(saved.body.item.updatedBy).toBe('disitha@scot.lk');

      const deleted = await request(app)
        .post('/api/equipment-catalog/delete')
        .send({ itemId: 'custom-item', adminEmail: 'disitha@scot.lk' });
      expect(deleted.status).toBe(200);
      expect(deleted.body.ok).toBe(true);
      expect(deleted.body.deleted).toBe(true);
    });

    it('POST /api/room-facilities/save and /reset enforce admin auth and persist room equipment tags', async () => {
      const denied = await request(app)
        .post('/api/room-facilities/save')
        .send({
          building: 'Building 1 (Main)',
          room: 'Board Room',
          config: { hasMonitor: true, customTags: ['Smart Board'] },
          adminEmail: 'student@scot.lk',
        });
      expect(denied.status).toBe(403);

      const saved = await request(app)
        .post('/api/room-facilities/save')
        .send({
          building: 'Building 1 (Main)',
          room: 'Board Room',
          config: {
            hasMonitor: true,
            monitor: 'Monitor 1 with HDMI',
            hasProjector: true,
            projector: 'Projector 1',
            chromecast: true,
            powerExtension: true,
            expandable: true,
            capacity: 10,
            maxCapacity: 12,
            customTags: ['Smart Board', 'Wireless Mic'],
          },
          adminEmail: 'disitha@scot.lk',
        });
      expect(saved.status).toBe(200);
      expect(saved.body.ok).toBe(true);
      expect(saved.body.roomConfig.customTags).toEqual(['Smart Board', 'Wireless Mic']);

      const resetRes = await request(app)
        .post('/api/room-facilities/reset')
        .send({ building: 'Building 1 (Main)', room: 'Board Room', adminEmail: 'disitha@scot.lk' });
      expect(resetRes.status).toBe(200);
      expect(resetRes.body.reset).toBe(true);

      const listFacilities = await request(app).get('/api/room-facilities');
      expect(listFacilities.status).toBe(200);
      expect(listFacilities.body.ok).toBe(true);
      expect(Array.isArray(listFacilities.body.docs)).toBe(true);

      const listCatalog = await request(app).get('/api/equipment-catalog');
      expect(listCatalog.status).toBe(200);
      expect(listCatalog.body.ok).toBe(true);
      expect(Array.isArray(listCatalog.body.docs)).toBe(true);
    });

    it('GET /api/cron/equipment-reminders returns 200 ok and emails ishan.madhuranga@scot.lk & disitha@scot.lk', async () => {
      sendMailMock.mockClear();
      const res = await request(app)
        .get('/api/cron/equipment-reminders?date=2026-12-20')
        .send({
          bookings: [
            {
              id: 'eq_rem_1',
              itemsSummary: 'Generator (x1)',
              location: 'Building 1',
              date: '2026-12-20',
              startTime: '09:00',
              endTime: '12:00',
              bookedFor: 'kasun@scot.lk',
              reason: 'Exam Conduction',
            },
          ],
        });
      expect(res.status).toBe(200);
      expect(res.body.ok).toBe(true);
      expect(res.body.emailSent).toBe(true);
      expect(res.body.notified).toEqual(['ishan.madhuranga@scot.lk', 'disitha@scot.lk']);
      expect(sendMailMock).toHaveBeenCalledTimes(1);
      expect(sendMailMock.mock.calls[0][0].to).toContain('ishan.madhuranga@scot.lk');
      expect(sendMailMock.mock.calls[0][0].to).toContain('disitha@scot.lk');
      expect(sendMailMock.mock.calls[0][0].subject).toContain('13:00 Reminder');
    });

    it('GET/POST /api/docs, /api/docs/save, /api/docs/reset enforce admin auth, validate HTML, and save/reset cleanly', async () => {
      const initial = await request(app).get('/api/docs');
      expect(initial.status).toBe(200);
      expect(initial.body.ok).toBe(true);

      const nonAdminSave = await request(app)
        .post('/api/docs/save')
        .send({ title: 'Test', html: '<h2>Hack</h2>', adminEmail: 'student@scot.lk' });
      expect(nonAdminSave.status).toBe(403);

      const emptySave = await request(app)
        .post('/api/docs/save')
        .send({ title: 'Test', html: '   ', adminEmail: 'disitha@scot.lk' });
      expect(emptySave.status).toBe(400);

      const okSave = await request(app)
        .post('/api/docs/save')
        .send({
          title: 'Custom SCOT Guide',
          html: '<section id="intro"><h2>Custom Intro</h2><p>Updated live</p></section>',
          adminEmail: 'disitha@scot.lk',
        });
      expect(okSave.status).toBe(200);
      expect(okSave.body.ok).toBe(true);
      expect(okSave.body.doc.title).toBe('Custom SCOT Guide');
      expect(okSave.body.doc.html).toContain('Custom Intro');

      const nonAdminReset = await request(app)
        .post('/api/docs/reset')
        .send({ adminEmail: 'student@scot.lk' });
      expect(nonAdminReset.status).toBe(403);

      const okReset = await request(app)
        .post('/api/docs/reset')
        .send({ adminEmail: 'disitha@scot.lk' });
      expect(okReset.status).toBe(200);
      expect(okReset.body.ok).toBe(true);
      expect(okReset.body.reset).toBe(true);
    });
  });
});
