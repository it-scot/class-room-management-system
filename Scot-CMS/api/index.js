// api/index.js
// Express / Vercel serverless backend for SCOT Facility Management System.
require('dotenv').config();
const crypto     = require('crypto');
const express    = require('express');
const cors       = require('cors');
const nodemailer = require('nodemailer');
const { google } = require('googleapis');
const { getFirestore } = require('firebase-admin/firestore');
const { cert, getApps, initializeApp } = require('firebase-admin/app');
const { getMessaging } = require('firebase-admin/messaging');

const APP_NAME = 'SCOT Facility Management System';
const APP_TAG  = 'SCOT FMS';
const OPERATIONS_ALERT_EMAIL = 'dayananda@scot.lk';
const EQUIPMENT_ALERT_EMAILS = [
  OPERATIONS_ALERT_EMAIL,
  'ishan.madhuranga@scot.lk',
  'disitha@scot.lk',
  'menura@scot.lk',
  'krishan@scot.lk',
];
const EQUIPMENT_ISSUED_NOTIFY_EMAILS = [
  'ishan.madhuranga@scot.lk',
  'disitha@scot.lk',
];
const ROOM_READY_NOTIFY_EMAILS = [
  'ishan.madhuranga@scot.lk',
  'disitha@scot.lk',
  'menura@scot.lk',
  'krishan@scot.lk',
];
const ALLOWED_DOMAIN = 'scot.lk';
const ADMIN_EMAILS = [
  'admin@scot.lk',
  'it@scot.lk',
  'disitha@scot.lk',
  'shanaka@scot.lk',
  'duminda@scot.lk',
  'shamila@scot.lk',
  'nimantha@scot.lk',
  'menura@scot.lk',
];

const GANTT_BUILDINGS = {
  'Building 1 (Main)': [
    'Board Room',
    'E&E Lab',
    'Admission Office',
    'Classroom 101',
    'Classroom 102',
    'Classroom 103',
    'Computer Lab',
    'Admin Room',
    'ME Lab',
  ],
  'Building 2 (New)': [
    'Library',
    'Classroom 101',
    'Classroom 102',
    'Classroom 201',
    'Classroom 202',
    'Classroom 301',
  ],
};

const FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'scot-class-mgt-new';
let _firebaseInitError = null;
let _firebaseProjectId = null;

const parseServiceAccountEnv = (raw) => {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed.private_key === 'string') {
      parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
    }
    return parsed;
  } catch {
    try {
      // Support base64-encoded service account JSON
      const decoded = Buffer.from(trimmed, 'base64').toString('utf8');
      const parsed = JSON.parse(decoded);
      if (parsed && typeof parsed.private_key === 'string') {
        parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
      }
      return parsed;
    } catch {
      return null;
    }
  }
};

if (process.env.NODE_ENV !== 'test' && getApps().length === 0) {
  try {
    const serviceAccount =
      parseServiceAccountEnv(process.env.FIREBASE_SERVICE_ACCOUNT_JSON) ||
      parseServiceAccountEnv(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
    if (serviceAccount && serviceAccount.project_id && serviceAccount.private_key) {
      initializeApp({
        credential: cert(serviceAccount),
        projectId: serviceAccount.project_id || FIREBASE_PROJECT_ID,
      });
      _firebaseProjectId = serviceAccount.project_id;
    } else {
      _firebaseInitError = 'No valid FIREBASE_SERVICE_ACCOUNT_JSON / GOOGLE_SERVICE_ACCOUNT_JSON found';
    }
  } catch (initErr) {
    _firebaseInitError = initErr.message || String(initErr);
    console.error('[FIREBASE ADMIN] Failed to initialize:', initErr.message);
  }
}

const app  = express();
const PORT = 3001;

// ─── Middleware ─────────────────────────────────────────────────────────────
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'x-api-key', 'x-scot-app', 'Authorization'],
}));
app.use(express.json({ limit: '1mb' }));

// HTML sanitizer for all email templates (prevents HTML/XSS injection)
const escapeHtml = (val) =>
  String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

// ─── Helpers & Env Validation ───────────────────────────────────────────────

const requireEnvVar = (name) => {
  if (!process.env[name]) {
    console.warn(`[WARNING] Missing environment variable: ${name}`);
  }
};

requireEnvVar('GMAIL_USER');
requireEnvVar('GMAIL_APP_PASSWORD');
requireEnvVar('GOOGLE_SERVICE_ACCOUNT_JSON');
requireEnvVar('GOOGLE_SHEET_ID');

let _transporter = null;
const setTransporter = (t) => {
  _transporter = t;
};

const getTransporter = () => {
  if (!_transporter) {
    _transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: process.env.GMAIL_USER,
        pass: process.env.GMAIL_APP_PASSWORD,
      },
    });
  }
  return _transporter;
};

app.setTransporter = setTransporter;

let _sheets = null;
const getSheets = () => {
  if (_sheets) return _sheets;

  let credentials;
  try {
    credentials = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON || '{}');
    if (!credentials || !credentials.client_email) return null;
  } catch (e) {
    console.error('Failed to parse GOOGLE_SERVICE_ACCOUNT_JSON:', e.message);
    return null;
  }
  const auth = new google.auth.GoogleAuth({
    credentials,
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
  _sheets = google.sheets({ version: 'v4', auth });
  return _sheets;
};

const getSpreadsheetId = () => {
  const raw = process.env.GOOGLE_SHEET_ID || '';
  const match = raw.match(/\/d\/([a-zA-Z0-9-_]+)/);
  return match ? match[1] : raw;
};

const SHEET_NAME = 'Bookings';
const EQUIPMENT_SHEET_NAME = 'EquipmentBookings';

const HEADERS = [
  'Booking ID', 'User Name', 'User Email', 'Supervisor Email',
  'Building', 'Room', 'Date', 'Start Time', 'End Time',
  'Seats', 'Reason', 'Status', 'Created At', 'Room Type',
  'Department', 'Special Requirement', '', '', '', 'Book For',
];

const EQUIPMENT_HEADERS = [
  'Booking ID', 'User Name', 'User Email', 'Supervisor Email',
  'Items', 'Location', 'Date', 'Start Time', 'End Time',
  'Department', 'Reason', 'Special Requirement', 'Book For', 'Status', 'Created At',
];

const bookingToRow = (b) => [
  b.id || '',
  b.userName || '',
  b.userEmail || '',
  b.supervisorEmail || '',
  b.building || '',
  b.room || '',
  b.date || '',
  b.startTime || '',
  b.endTime || '',
  String(b.seats || ''),
  b.reason || '',
  b.status || 'Approved',
  b.createdAt || new Date().toISOString(),
  b.roomType || '',
  b.department || '',
  b.specialRequirement || '',
  '',
  '',
  '',
  b.bookedFor || b.inPersonLecturers || '',
];

const equipmentBookingToRow = (b) => [
  b.id || '',
  b.userName || '',
  b.userEmail || '',
  b.supervisorEmail || '',
  Array.isArray(b.items) ? b.items.map(i => `${i.name} (x${i.quantity || 1})`).join(', ') : (b.itemsSummary || ''),
  b.location || '',
  b.date || '',
  b.startTime || '',
  b.endTime || '',
  b.department || '',
  b.reason || '',
  b.specialRequirement || '',
  b.bookedFor || (Array.isArray(b.bookForEmails) ? b.bookForEmails.join(', ') : ''),
  b.status || 'Approved',
  b.createdAt || new Date().toISOString(),
];

// Helper: Check if two time ranges overlap (HH:MM strings)
const timesOverlap = (s1, e1, s2, e2) => s1 < e2 && e1 > s2;

// Helper: Normalize building names to consider 'Building 1' and 'Building 1 (Main)' as equal
const normalizeBuilding = (b) => (b || '').replace(/ \(.+\)/, '').trim();

// Helper: Extract valid @scot.lk emails from Book For array or comma-separated string
const extractBookForEmails = (booking) => {
  let list = [];
  if (Array.isArray(booking.bookForEmails)) {
    list = booking.bookForEmails;
  } else if (typeof booking.bookedFor === 'string' && booking.bookedFor.trim()) {
    list = booking.bookedFor.split(',');
  } else if (typeof booking.inPersonLecturers === 'string' && booking.inPersonLecturers.trim()) {
    list = booking.inPersonLecturers.split(',');
  }
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return [...new Set(
    list
      .map(e => String(e || '').trim().toLowerCase())
      .filter(e => emailRegex.test(e) && e.endsWith(`@${ALLOWED_DOMAIN}`))
  )];
};

// Helper: Build invite recipients strictly from Book For + Supervisor (NO admin broadcast)
const getBookingInviteRecipients = (booking) => {
  const bookFor = extractBookForEmails(booking);
  const supervisor = (booking.supervisorEmail || '').trim().toLowerCase();
  // Send ONLY to Book For emails and selected Supervisor (fallback to userEmail only if bookFor is completely empty)
  const baseList = bookFor.length > 0 ? bookFor : [booking.userEmail];
  return [...new Set([...baseList, supervisor].filter(Boolean))];
};

// Helper: Build equipment booking recipients — always includes the booking creator (userEmail), Book For, and Supervisor
const getEquipmentBookingRecipients = (booking) => {
  const bookFor = extractBookForEmails(booking);
  const creator = (booking.userEmail || '').trim().toLowerCase();
  const supervisor = (booking.supervisorEmail || '').trim().toLowerCase();
  return [...new Set([creator, ...bookFor, supervisor].filter(Boolean))];
};

// Helper: Sanitize single-line ICS text values to prevent header/line injection
const sanitizeIcsText = (val) =>
  String(val ?? '')
    .replace(/\r\n|\r|\n/g, ' ')
    .replace(/([,;])/g, '\\$1')
    .trim();

// Helper: Build ICS calendar invitation content
const buildIcsContent = ({ uid, date, startTime, endTime, summary, description, location, attendees }) => {
  const dtstart = String(date || '').replace(/-/g, '') + 'T' + String(startTime || '').replace(':', '') + '00';
  const dtend   = String(date || '').replace(/-/g, '') + 'T' + String(endTime || '').replace(':', '') + '00';
  const dtstamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const safeUid = String(uid || 'booking').replace(/[^a-zA-Z0-9._-]/g, '');
  const safeDescription = String(description || '').replace(/\r\n|\r|\n/g, '\\n');
  const attendeeLines = (attendees || [])
    .map(email => {
      const clean = String(email || '').replace(/[\r\n"]/g, '').trim();
      return clean ? `ATTENDEE;RSVP=TRUE;CN="${clean}":mailto:${clean}` : '';
    })
    .filter(Boolean)
    .join('\n');

  return `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//SCOT FMS//${APP_NAME}//EN
CALSCALE:GREGORIAN
METHOD:REQUEST
BEGIN:VEVENT
UID:${safeUid}@scot.lk
DTSTAMP:${dtstamp}
DTSTART;TZID=Asia/Colombo:${dtstart}
DTEND;TZID=Asia/Colombo:${dtend}
SUMMARY:${sanitizeIcsText(summary)}
DESCRIPTION:${safeDescription}
LOCATION:${sanitizeIcsText(location)}
ORGANIZER;CN="${APP_NAME}":mailto:${process.env.GMAIL_USER || 'no-reply@scot.lk'}
${attendeeLines}
STATUS:CONFIRMED
END:VEVENT
END:VCALENDAR`;
};

// ─── Email HTML Templates ───────────────────────────────────────────────────

const base = (content, subtitle = 'Facility Booking Notification') => `<!DOCTYPE html>
<html><head><meta charset="UTF-8"/>
<style>
  body{font-family:'Segoe UI',Arial,sans-serif;background:#0f172a;color:#e2e8f0;margin:0;padding:0}
  .wrap{max-width:600px;margin:40px auto;background:#1e293b;border-radius:16px;overflow:hidden;border:1px solid rgba(255,255,255,0.08)}
  .hdr{background:linear-gradient(135deg,#4f46e5,#7c3aed);padding:32px;text-align:center}
  .hdr h1{color:#fff;font-size:21px;margin:0} .hdr p{color:rgba(255,255,255,0.75);margin:6px 0 0;font-size:14px}
  .body{padding:32px}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:16px}
  .field{margin-bottom:16px} .lbl{font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:#94a3b8;margin-bottom:4px}
  .val{font-size:15px;color:#e2e8f0;font-weight:500}
  .divider{border:none;border-top:1px solid rgba(255,255,255,0.08);margin:20px 0}
  .badge{display:inline-block;padding:4px 12px;border-radius:20px;font-size:13px;font-weight:600}
  .Pending{background:rgba(245,158,11,0.2);color:#fbbf24;border:1px solid rgba(245,158,11,0.3)}
  .Approved{background:rgba(16,185,129,0.2);color:#34d399;border:1px solid rgba(16,185,129,0.3)}
  .Rejected,.Cancelled{background:rgba(239,68,68,0.2);color:#f87171;border:1px solid rgba(239,68,68,0.3)}
  .ftr{padding:20px 32px;background:#0f172a;text-align:center;font-size:12px;color:#64748b}
</style></head><body>
<div class="wrap">
  <div class="hdr"><h1>🏛️ ${APP_NAME}</h1><p>${subtitle}</p></div>
  <div class="body">${content}</div>
  <div class="ftr">This is an automated email from ${APP_NAME}. Please do not reply.</div>
</div></body></html>`;

const newBookingHtml = (b) => {
  const bookForStr = b.bookedFor || (Array.isArray(b.bookForEmails) ? b.bookForEmails.join(', ') : b.inPersonLecturers) || b.userEmail;
  return base(`
    <h2 style="color:#e2e8f0;margin-top:0">Room Booking Confirmed</h2>
    <p style="color:#94a3b8;font-size:14px;margin-bottom:24px">A room booking has been confirmed. A Google Calendar invitation is attached to this email.</p>
    <div class="grid">
      <div class="field"><div class="lbl">Building</div><div class="val">${escapeHtml(b.building || '—')}</div></div>
      <div class="field"><div class="lbl">Room</div><div class="val">${escapeHtml(b.room)}</div></div>
      <div class="field"><div class="lbl">Date</div><div class="val">${escapeHtml(b.date)}</div></div>
      <div class="field"><div class="lbl">Time</div><div class="val">${escapeHtml(b.startTime)} – ${escapeHtml(b.endTime)}</div></div>
      <div class="field"><div class="lbl">Department</div><div class="val">${escapeHtml(b.department || '—')}</div></div>
      <div class="field"><div class="lbl">Seats</div><div class="val">${escapeHtml(b.seats || 'Standard')}</div></div>
      <div class="field"><div class="lbl">Booked By</div><div class="val">${escapeHtml(b.userName || b.userEmail)}</div></div>
      <div class="field"><div class="lbl">Status</div><div class="val"><span class="badge Approved">Approved</span></div></div>
    </div>
    <hr class="divider"/>
    <div class="field"><div class="lbl">Book For</div><div class="val">${escapeHtml(bookForStr)}</div></div>
    <div class="field"><div class="lbl">Supervisor</div><div class="val">${escapeHtml(b.supervisorEmail || '—')}</div></div>
    <div class="field"><div class="lbl">Reason</div><div class="val">${escapeHtml(b.reason || '—')}</div></div>
    ${b.assignedRoomSummary ? `<div class="field"><div class="lbl">Assigned Room Allocation</div><div class="val" style="color:#5eead4">${escapeHtml(b.assignedRoomSummary)}</div></div>` : ''}
    ${b.duplicateEquipmentNote ? `<div class="field"><div class="lbl">Extra Equipment Justification</div><div class="val" style="color:#fb923c">${escapeHtml(b.duplicateEquipmentNote)}</div></div>` : ''}
    ${b.skippedAvailableRoomsReason ? `<div class="field"><div class="lbl">Reason for Skipping Available Equipped Rooms</div><div class="val" style="color:#f87171">${escapeHtml(b.skippedAvailableRoomsReason)}</div></div>` : ''}
    ${b.specialRequirement ? `<div class="field"><div class="lbl">Special Requirement</div><div class="val" style="color:#fbbf24">${escapeHtml(b.specialRequirement)}</div></div>` : ''}
    <div class="field"><div class="lbl">Booking ID</div><div class="val" style="font-family:monospace;font-size:12px;color:#64748b">${escapeHtml(b.id)}</div></div>
  `, 'Room Booking Confirmation');
};

const statusUpdateHtml = (b) => {
  const icon = b.status === 'Approved' ? '✅' : '❌';
  const safeStatus = ['Pending', 'Approved', 'Rejected', 'Cancelled'].includes(b.status) ? b.status : 'Pending';
  const bookForStr = b.bookedFor || (Array.isArray(b.bookForEmails) ? b.bookForEmails.join(', ') : b.inPersonLecturers) || b.userEmail;
  return base(`
    <h2 style="color:#e2e8f0;margin-top:0">${icon} Room Booking ${escapeHtml(b.status)}</h2>
    <p style="color:#94a3b8;font-size:14px;margin-bottom:24px">
      This room booking status has been updated to <strong style="color:#e2e8f0">${escapeHtml(b.status)}</strong>.
    </p>
    <div class="grid">
      <div class="field"><div class="lbl">Room</div><div class="val">${escapeHtml(b.room)}</div></div>
      <div class="field"><div class="lbl">Building</div><div class="val">${escapeHtml(b.building || '—')}</div></div>
      <div class="field"><div class="lbl">Date</div><div class="val">${escapeHtml(b.date)}</div></div>
      <div class="field"><div class="lbl">Time</div><div class="val">${escapeHtml(b.startTime)} – ${escapeHtml(b.endTime)}</div></div>
      <div class="field"><div class="lbl">Department</div><div class="val">${escapeHtml(b.department || '—')}</div></div>
      <div class="field"><div class="lbl">Seats</div><div class="val">${escapeHtml(b.seats || 'Standard')}</div></div>
      <div class="field"><div class="lbl">Book For</div><div class="val">${escapeHtml(bookForStr)}</div></div>
      <div class="field"><div class="lbl">Status</div><div class="val"><span class="badge ${safeStatus}">${escapeHtml(b.status)}</span></div></div>
    </div>
    <hr class="divider"/>
    <div class="field"><div class="lbl">Reason</div><div class="val">${escapeHtml(b.reason || '—')}</div></div>
    ${b.assignedRoomSummary ? `<div class="field"><div class="lbl">Assigned Room Allocation</div><div class="val" style="color:#5eead4">${escapeHtml(b.assignedRoomSummary)}</div></div>` : ''}
    ${b.duplicateEquipmentNote ? `<div class="field"><div class="lbl">Extra Equipment Justification</div><div class="val" style="color:#fb923c">${escapeHtml(b.duplicateEquipmentNote)}</div></div>` : ''}
    ${b.skippedAvailableRoomsReason ? `<div class="field"><div class="lbl">Reason for Skipping Available Equipped Rooms</div><div class="val" style="color:#f87171">${escapeHtml(b.skippedAvailableRoomsReason)}</div></div>` : ''}
    ${b.specialRequirement ? `<div class="field"><div class="lbl">Special Requirement</div><div class="val" style="color:#fbbf24">${escapeHtml(b.specialRequirement)}</div></div>` : ''}
    ${b.adminReason ? `<div class="field"><div class="lbl">Note / Reason</div><div class="val" style="color:#f87171">${escapeHtml(b.adminReason)}</div></div>` : ''}
    <div class="field"><div class="lbl">Booking ID</div><div class="val" style="font-family:monospace;font-size:12px;color:#64748b">${escapeHtml(b.id)}</div></div>
  `, 'Room Booking Status Update');
};

const equipmentBookingHtml = (b, heading = 'Equipment Booking Confirmed') => {
  const safeStatus = ['Pending', 'Approved', 'Rejected', 'Cancelled'].includes(b.status) ? b.status : 'Approved';
  const bookForStr = b.bookedFor || (Array.isArray(b.bookForEmails) ? b.bookForEmails.join(', ') : '') || b.userEmail;
  const itemsText = Array.isArray(b.items)
    ? b.items.map(i => `${i.name} (Qty: ${i.quantity || 1})`).join(', ')
    : (b.itemsSummary || '—');
  return base(`
    <h2 style="color:#e2e8f0;margin-top:0">${escapeHtml(heading)}</h2>
    <p style="color:#94a3b8;font-size:14px;margin-bottom:24px">Equipment reservation details are listed below.</p>
    <div class="grid">
      <div class="field"><div class="lbl">Equipment</div><div class="val">${escapeHtml(itemsText)}</div></div>
      <div class="field"><div class="lbl">Location / Venue</div><div class="val">${escapeHtml(b.location || '—')}</div></div>
      <div class="field"><div class="lbl">Date</div><div class="val">${escapeHtml(b.date)}</div></div>
      <div class="field"><div class="lbl">Time</div><div class="val">${escapeHtml(b.startTime)} – ${escapeHtml(b.endTime)}</div></div>
      <div class="field"><div class="lbl">Department</div><div class="val">${escapeHtml(b.department || '—')}</div></div>
      <div class="field"><div class="lbl">Status</div><div class="val"><span class="badge ${safeStatus}">${escapeHtml(b.status || 'Approved')}</span></div></div>
    </div>
    <hr class="divider"/>
    <div class="field"><div class="lbl">Book For</div><div class="val">${escapeHtml(bookForStr)}</div></div>
    <div class="field"><div class="lbl">Supervisor</div><div class="val">${escapeHtml(b.supervisorEmail || '—')}</div></div>
    <div class="field"><div class="lbl">Reason</div><div class="val">${escapeHtml(b.reason || '—')}</div></div>
    ${b.assignedRoomSummary ? `<div class="field"><div class="lbl">Assigned Room Allocation</div><div class="val" style="color:#5eead4">${escapeHtml(b.assignedRoomSummary)}</div></div>` : ''}
    ${b.duplicateEquipmentNote ? `<div class="field"><div class="lbl">Extra Equipment Justification</div><div class="val" style="color:#fb923c">${escapeHtml(b.duplicateEquipmentNote)}</div></div>` : ''}
    ${b.skippedAvailableRoomsReason ? `<div class="field"><div class="lbl">Reason for Skipping Available Equipped Rooms</div><div class="val" style="color:#f87171">${escapeHtml(b.skippedAvailableRoomsReason)}</div></div>` : ''}
    ${b.specialRequirement ? `<div class="field"><div class="lbl">Special Requirement</div><div class="val" style="color:#fbbf24">${escapeHtml(b.specialRequirement)}</div></div>` : ''}
    ${b.adminReason ? `<div class="field"><div class="lbl">Admin Note</div><div class="val" style="color:#f87171">${escapeHtml(b.adminReason)}</div></div>` : ''}
    <div class="field"><div class="lbl">Booking ID</div><div class="val" style="font-family:monospace;font-size:12px;color:#64748b">${escapeHtml(b.id)}</div></div>
  `, 'Equipment Booking Notification');
};

const supervisorEquippedRoomsAlertHtml = (b) => {
  const itemsText = Array.isArray(b.items)
    ? b.items.map(i => `${i.name} (x${i.quantity || 1})`).join(', ')
    : (b.itemsSummary || 'Equipment');
  const bookForStr = b.bookedFor || (Array.isArray(b.bookForEmails) ? b.bookForEmails.join(', ') : '') || b.userEmail;
  const rooms = Array.isArray(b.skippedAvailableRooms) ? b.skippedAvailableRooms : [];

  const rowsHtml = rooms
    .map((r) => {
      const slotsStr = Array.isArray(r.freeSlots) ? r.freeSlots.join(', ') : String(r.freeSlots || '—');
      const slotBadge = r.freeForRequestedSlot
        ? `<span class="badge Approved">Free during ${escapeHtml(b.startTime)}–${escapeHtml(b.endTime)} ✓</span>`
        : `<span class="badge Pending">Other slots free</span>`;
      return `
        <tr>
          <td style="padding:8px 10px;border-bottom:1px solid rgba(255,255,255,0.08);color:#f8fafc;font-weight:600">${escapeHtml(r.room)}<br/><span style="font-size:11px;color:#94a3b8;font-weight:400">${escapeHtml(r.building || '')}</span></td>
          <td style="padding:8px 10px;border-bottom:1px solid rgba(255,255,255,0.08);color:#c4b5fd">${escapeHtml(r.matchedEquipment || '—')}</td>
          <td style="padding:8px 10px;border-bottom:1px solid rgba(255,255,255,0.08)">${slotBadge}</td>
          <td style="padding:8px 10px;border-bottom:1px solid rgba(255,255,255,0.08);color:#6ee7b7;font-size:12px">${escapeHtml(slotsStr)}</td>
        </tr>
      `;
    })
    .join('');

  return base(`
    <div style="background:rgba(245,158,11,0.16);border:1px solid rgba(251,191,36,0.45);border-radius:12px;padding:16px;margin-bottom:22px">
      <h2 style="color:#fde68a;margin:0 0 6px 0;font-size:18px">⚠️ Supervisor Notice: Equipment Booked While Equipped Rooms Were Available</h2>
      <p style="color:#fef3c7;font-size:13.5px;margin:0;line-height:1.5">
        <strong>${escapeHtml(b.userName || b.userEmail)}</strong> booked portable equipment instead of selecting an available campus classroom that already has this equipment built in.
      </p>
    </div>

    <div class="grid">
      <div class="field"><div class="lbl">Requested Equipment</div><div class="val">${escapeHtml(itemsText)}</div></div>
      <div class="field"><div class="lbl">Chosen Venue</div><div class="val">${escapeHtml(b.location || '—')}</div></div>
      <div class="field"><div class="lbl">Date</div><div class="val">${escapeHtml(b.date)}</div></div>
      <div class="field"><div class="lbl">Requested Time</div><div class="val">${escapeHtml(b.startTime)} – ${escapeHtml(b.endTime)}</div></div>
      <div class="field"><div class="lbl">Booked By / For</div><div class="val">${escapeHtml(bookForStr)}</div></div>
      <div class="field"><div class="lbl">Department</div><div class="val">${escapeHtml(b.department || '—')}</div></div>
    </div>

    <div class="field" style="background:rgba(239,68,68,0.12);border:1px solid rgba(248,113,113,0.35);border-radius:10px;padding:12px;margin-top:8px">
      <div class="lbl" style="color:#fca5a5">User&apos;s Stated Reason for Not Taking an Available Equipped Room</div>
      <div class="val" style="color:#fee2e2;margin-top:4px">${escapeHtml(b.skippedAvailableRoomsReason || 'Not provided')}</div>
    </div>

    <hr class="divider"/>

    <h3 style="color:#e2e8f0;font-size:15px;margin:0 0 12px 0">🏫 Available Equipped Rooms at Time of Booking (${escapeHtml(b.date)})</h3>
    <table style="width:100%;border-collapse:collapse;background:#0f172a;border-radius:10px;overflow:hidden;font-size:12.5px">
      <thead>
        <tr style="background:rgba(99,102,241,0.2);text-align:left">
          <th style="padding:9px 10px;color:#cbd5e1;font-size:11px;text-transform:uppercase">Room</th>
          <th style="padding:9px 10px;color:#cbd5e1;font-size:11px;text-transform:uppercase">Built-In Equipment</th>
          <th style="padding:9px 10px;color:#cbd5e1;font-size:11px;text-transform:uppercase">Slot Status</th>
          <th style="padding:9px 10px;color:#cbd5e1;font-size:11px;text-transform:uppercase">Available Time Frames</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>
    <div class="field" style="margin-top:16px"><div class="lbl">Booking ID</div><div class="val" style="font-family:monospace;font-size:12px;color:#64748b">${escapeHtml(b.id)}</div></div>
  `, 'Supervisor Resource Optimization Notice');
};

// ─── Routes ──────────────────────────────────────────────────────────────────

// Health check (both /health for local dev and /api/health for Vercel serverless routing)
app.get(['/health', '/api/health'], (_, res) => res.json({ status: 'ok', app: APP_NAME }));

// ─── Strict Read-Only Gantt API Key Middleware & Schedule Loaders ────────────
let _cachedFirestoreKey = { value: null, active: false, fetchedAt: 0 };
const API_KEY_CACHE_TTL_MS = 15000;

const safeCompare = (a, b) => {
  if (!a || !b) return false;
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
};

const hasFirebaseAdmin = () => getApps().length > 0 && _firebaseProjectId === FIREBASE_PROJECT_ID;

const getActiveGanttApiKeys = async (forceRefresh = false) => {
  const keys = [];
  if (process.env.GANTT_PUBLIC_API_KEY) {
    keys.push(process.env.GANTT_PUBLIC_API_KEY.trim());
  }

  try {
    if (hasFirebaseAdmin()) {
      const now = Date.now();
      if (forceRefresh || now - _cachedFirestoreKey.fetchedAt > API_KEY_CACHE_TTL_MS) {
        const db = getFirestore();
        const snap = await db.collection('api_keys').doc('gantt_mobile').get();
        if (snap.exists) {
          const data = snap.data() || {};
          _cachedFirestoreKey = {
            value: typeof data.key === 'string' ? data.key.trim() : null,
            active: data.active !== false,
            fetchedAt: now,
          };
        } else {
          _cachedFirestoreKey = { value: null, active: false, fetchedAt: now };
        }
      }
      if (_cachedFirestoreKey.active && _cachedFirestoreKey.value) {
        keys.push(_cachedFirestoreKey.value);
      }
    }
  } catch (err) {
    console.warn('[API KEY] Failed to read Firestore api_keys/gantt_mobile:', err.message);
  }

  return [...new Set(keys.filter(Boolean))];
};

const requireGanttApiKey = async (req, res, next) => {
  try {
    const suppliedKey = String(req.headers['x-api-key'] || req.query.apiKey || req.query.key || '').trim();
    if (!suppliedKey) {
      return res.status(401).json({ ok: false, error: 'API key required. Pass it via the x-api-key header.' });
    }

    let activeKeys = await getActiveGanttApiKeys(false);
    let matched = activeKeys.some((k) => safeCompare(k, suppliedKey));

    // If mismatch, refresh cache once in case admin just rotated the key
    if (!matched && hasFirebaseAdmin()) {
      activeKeys = await getActiveGanttApiKeys(true);
      matched = activeKeys.some((k) => safeCompare(k, suppliedKey));
    }

    if (activeKeys.length === 0) {
      return res.status(503).json({
        ok: false,
        error: 'No active Gantt API key is configured on the server. Ask an admin to generate one in the Admin Panel.',
      });
    }

    if (!matched) {
      return res.status(401).json({ ok: false, error: 'Invalid or disabled API key.' });
    }

    return next();
  } catch (err) {
    console.error('[API KEY MIDDLEWARE]', err.message);
    return res.status(500).json({ ok: false, error: 'API key validation failed.' });
  }
};

// Middleware for mobile app operational email triggers (Mark Done / Issued / Read / Overdue).
// Allows either a valid x-api-key OR the built-in SCOT Live Schedule mobile app header (`x-scot-app: scot-live-schedule`),
// since these endpoints only email hardcoded SCOT managers and are idempotent per booking ID.
const requireMobileAppOrApiKey = async (req, res, next) => {
  const appHeader = String(req.headers['x-scot-app'] || '').trim().toLowerCase();
  if (appHeader === 'scot-live-schedule') {
    return next();
  }
  return requireGanttApiKey(req, res, next);
};

const sanitizeRoomBooking = (id, d) => ({
  id,
  building: d.building || '',
  room: d.room || '',
  date: d.date || '',
  startTime: d.startTime || '',
  endTime: d.endTime || '',
  seats: d.seats || '',
  department: d.department || '',
  bookedFor: d.bookedFor || d.inPersonLecturers || d.userEmail || '',
  reason: d.reason || '',
  specialRequirement: d.specialRequirement || '',
  status: d.status || 'Approved',
});

const sanitizeEquipmentBooking = (id, d) => {
  const items = Array.isArray(d.items) ? d.items : [];
  const itemsSummary =
    d.itemsSummary ||
    items.map((i) => `${i.name} (x${i.quantity || 1})`).join(', ');
  const totalQuantity =
    d.totalQuantity ||
    items.reduce((sum, i) => sum + Number(i.quantity || 1), 0) ||
    1;

  return {
    id,
    items,
    itemsSummary,
    totalQuantity,
    location: d.location || '',
    date: d.date || '',
    startTime: d.startTime || '',
    endTime: d.endTime || '',
    department: d.department || '',
    bookedFor: d.bookedFor || (Array.isArray(d.bookForEmails) ? d.bookForEmails.join(', ') : '') || d.userEmail || '',
    reason: d.reason || '',
    specialRequirement: d.specialRequirement || '',
    duplicateEquipmentNote: d.duplicateEquipmentNote || '',
    status: d.status || 'Approved',
    issued: Boolean(d.issued),
    issuedAt: d.issuedAt || null,
  };
};

// Short-TTL in-memory schedule cache so simultaneous mobile devices share Firestore reads
const SCHEDULE_CACHE_TTL_MS = 3000;
const _scheduleCache = new Map();
let _hasEquipmentSheetTab = false;

const invalidateScheduleCache = () => {
  _scheduleCache.clear();
};

const fetchActiveRoomBookings = async (filterDate = null) => {
  let bookings = [];
  let firestoreSucceeded = false;

  // 1. Primary: Firestore via firebase-admin
  try {
    if (hasFirebaseAdmin()) {
      const db = getFirestore();
      let queryRef = db.collection('bookings');
      if (filterDate) {
        queryRef = queryRef.where('date', '==', filterDate);
      }
      const snap = await queryRef.get();
      bookings = snap.docs
        .map((doc) => sanitizeRoomBooking(doc.id, doc.data() || {}))
        .filter((b) => b.status !== 'Rejected' && b.status !== 'Cancelled');
      firestoreSucceeded = true;
    }
  } catch (fsErr) {
    console.warn('[GANTT API] Firestore rooms fallback to Sheets:', fsErr.message);
  }

  // 2. Fallback: Google Sheets (ONLY if Firestore is unavailable or failed — never on a valid empty result)
  if (!firestoreSucceeded) {
    try {
      const sheets = getSheets();
      const spreadsheetId = getSpreadsheetId();
      if (sheets && spreadsheetId) {
        const resp = await sheets.spreadsheets.values.get({ spreadsheetId, range: `${SHEET_NAME}!A:T` });
        const rows = (resp.data.values || []).slice(1);
        bookings = rows
          .map((row) =>
            sanitizeRoomBooking(row[0] || '', {
              userName: row[1] || '',
              userEmail: row[2] || '',
              building: row[4] || '',
              room: row[5] || '',
              date: row[6] || '',
              startTime: row[7] || '',
              endTime: row[8] || '',
              seats: row[9] || '',
              reason: row[10] || '',
              status: row[11] || 'Approved',
              department: row[14] || '',
              specialRequirement: row[15] || '',
              bookedFor: row[19] || row[2] || '',
            })
          )
          .filter(
            (b) =>
              b.id &&
              b.status !== 'Rejected' &&
              b.status !== 'Cancelled' &&
              (!filterDate || b.date === filterDate)
          );
      }
    } catch (sheetErr) {
      console.error('[GANTT API] Sheets rooms fallback error:', sheetErr.message);
    }
  }

  return bookings.sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime));
};

const fetchActiveEquipmentBookings = async (filterDate = null) => {
  let equipmentBookings = [];
  let firestoreSucceeded = false;

  // 1. Primary: Firestore via firebase-admin
  try {
    if (hasFirebaseAdmin()) {
      const db = getFirestore();
      let queryRef = db.collection('equipment_bookings');
      if (filterDate) {
        queryRef = queryRef.where('date', '==', filterDate);
      }
      const snap = await queryRef.get();
      equipmentBookings = snap.docs
        .map((doc) => sanitizeEquipmentBooking(doc.id, doc.data() || {}))
        .filter((b) => b.status !== 'Rejected' && b.status !== 'Cancelled');
      firestoreSucceeded = true;
    }
  } catch (fsErr) {
    console.warn('[GANTT API] Firestore equipment fallback to Sheets:', fsErr.message);
  }

  // 2. Fallback: Google Sheets EquipmentBookings tab (ONLY if Firestore failed or is unavailable)
  if (!firestoreSucceeded) {
    try {
      const sheets = getSheets();
      const spreadsheetId = getSpreadsheetId();
      if (sheets && spreadsheetId) {
        const resp = await sheets.spreadsheets.values.get({
          spreadsheetId,
          range: `${EQUIPMENT_SHEET_NAME}!A:O`,
        });
        const rows = (resp.data.values || []).slice(1);
        equipmentBookings = rows
          .map((row) =>
            sanitizeEquipmentBooking(row[0] || '', {
              userEmail: row[2] || '',
              itemsSummary: row[4] || '',
              location: row[5] || '',
              date: row[6] || '',
              startTime: row[7] || '',
              endTime: row[8] || '',
              department: row[9] || '',
              reason: row[10] || '',
              specialRequirement: row[11] || '',
              bookedFor: row[12] || row[2] || '',
              status: row[13] || 'Approved',
            })
          )
          .filter(
            (b) =>
              b.id &&
              b.status !== 'Rejected' &&
              b.status !== 'Cancelled' &&
              (!filterDate || b.date === filterDate)
          );
      }
    } catch (sheetErr) {
      console.warn('[GANTT API] Sheets equipment fallback:', sheetErr.message);
    }
  }

  return equipmentBookings.sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime));
};

// Verify API key for mobile app setup
app.get('/api/gantt/verify', requireGanttApiKey, (_, res) => {
  res.json({
    ok: true,
    app: APP_NAME,
    scope: 'gantt:read',
    buildings: GANTT_BUILDINGS,
  });
});

let _lastOverdueSweepAt = 0;

// Dedicated Read-Only Gantt Schedule Endpoint (Rooms + Equipment + Building metadata)
const handleGanttScheduleRequest = async (req, res) => {
  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    // Throttled non-blocking overdue sweep (at most once per 60s)
    if (Date.now() - _lastOverdueSweepAt > 60000) {
      _lastOverdueSweepAt = Date.now();
      sweepOverdueBookingsNow().catch(() => {});
    }
    const filterDate = req.query.date || null;
    const cacheKey = `schedule:${filterDate || 'all'}`;
    const cached = _scheduleCache.get(cacheKey);
    if (cached && Date.now() - cached.fetchedAt < SCHEDULE_CACHE_TTL_MS) {
      return res.json(cached.payload);
    }

    const [bookings, equipmentBookings] = await Promise.all([
      fetchActiveRoomBookings(filterDate),
      fetchActiveEquipmentBookings(filterDate),
    ]);

    const payload = {
      ok: true,
      updatedAt: new Date().toISOString(),
      buildings: GANTT_BUILDINGS,
      bookings,
      equipmentBookings,
    };
    _scheduleCache.set(cacheKey, { fetchedAt: Date.now(), payload });
    res.json(payload);
  } catch (error) {
    console.error('[GANTT SCHEDULE] Unexpected error:', error);
    res.status(500).json({ ok: false, error: 'Failed to load Gantt schedule' });
  }
};

app.get('/api/gantt/schedule', requireGanttApiKey, handleGanttScheduleRequest);
// Backward-compatible alias now strictly protected by API key
app.get('/api/public/bookings', requireGanttApiKey, handleGanttScheduleRequest);

// Dedicated Read-Only Equipment List Endpoint
app.get('/api/gantt/equipment', requireGanttApiKey, async (req, res) => {
  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    const filterDate = req.query.date || null;
    const cacheKey = `equipment:${filterDate || 'all'}`;
    const cached = _scheduleCache.get(cacheKey);
    if (cached && Date.now() - cached.fetchedAt < SCHEDULE_CACHE_TTL_MS) {
      return res.json(cached.payload);
    }

    const equipmentBookings = await fetchActiveEquipmentBookings(filterDate);
    const payload = {
      ok: true,
      updatedAt: new Date().toISOString(),
      equipmentBookings,
    };
    _scheduleCache.set(cacheKey, { fetchedAt: Date.now(), payload });
    res.json(payload);
  } catch (error) {
    console.error('[GANTT EQUIPMENT] Unexpected error:', error);
    res.status(500).json({ ok: false, error: 'Failed to load equipment schedule' });
  }
});

// Mark Equipment Booking as Issued from Mobile App → Persist in Firestore + Auto-Email ishan.madhuranga@scot.lk & disitha@scot.lk
app.post('/api/gantt/equipment/issue', requireMobileAppOrApiKey, async (req, res) => {
  try {
    const booking = req.body || {};
    if (!booking.id) {
      return res.status(400).json({ ok: false, error: 'Missing equipment booking id' });
    }

    const issuedAt = booking.issuedAt || new Date().toISOString();
    let stored = booking;

    // 1. Check Firestore state & persist issued flag (idempotent via issuedEmailSent so direct mobile writes still trigger exactly one email)
    let docRef = null;
    if (hasFirebaseAdmin()) {
      try {
        const db = getFirestore();
        docRef = db.collection('equipment_bookings').doc(booking.id);
        const snap = await docRef.get();
        if (snap.exists) {
          const existing = snap.data() || {};
          if (existing.issuedEmailSent) {
            return res.json({
              ok: true,
              id: booking.id,
              issued: true,
              alreadyIssued: true,
              issuedAt: existing.issuedAt || issuedAt,
              notified: [],
            });
          }
          stored = { id: snap.id, ...existing, ...booking };
        }
        await docRef.set(
          {
            issued: true,
            issuedAt,
          },
          { merge: true }
        );
        invalidateScheduleCache();
      } catch (fsErr) {
        console.warn('[EQUIPMENT ISSUED] Firestore update skipped:', fsErr.message);
      }
    }

    // 2. Send automated email strictly to ishan.madhuranga@scot.lk & disitha@scot.lk
    const itemsText = Array.isArray(stored.items) && stored.items.length > 0
      ? stored.items.map((i) => `${i.name} (x${i.quantity || 1})`).join(', ')
      : (stored.itemsSummary || 'Equipment');

    let emailSent = false;
    let emailWarning = null;
    try {
      const transporter = getTransporter();
      await transporter.sendMail({
        from:    `"${APP_NAME}" <${process.env.GMAIL_USER}>`,
        to:      EQUIPMENT_ISSUED_NOTIFY_EMAILS.join(', '),
        subject: `[${APP_TAG}] ✅ Equipment Issued: ${itemsText} (${stored.date || ''})`,
        html:    equipmentBookingHtml(
          {
            ...stored,
            status: 'Approved',
            adminReason: `Marked as Issued & Handed Over via SCOT Live Schedule Mobile App at ${new Date(issuedAt).toLocaleString('en-LK', { timeZone: 'Asia/Colombo' })}`,
          },
          '✅ Equipment Issued & Ready'
        ),
      });
      emailSent = true;
      console.log('[EQUIPMENT ISSUED EMAIL SENT] →', EQUIPMENT_ISSUED_NOTIFY_EMAILS.join(', '));
      if (docRef) {
        await docRef.set({ issuedEmailSent: true }, { merge: true }).catch(() => {});
      }
    } catch (mailErr) {
      emailWarning = mailErr.message || 'SMTP email delivery failed';
      console.error('[EQUIPMENT ISSUED EMAIL] Error:', mailErr.message);
    }

    res.json({
      ok: true,
      id: booking.id,
      issued: true,
      issuedAt,
      emailSent,
      ...(emailWarning ? { emailWarning } : {}),
      notified: emailSent ? EQUIPMENT_ISSUED_NOTIFY_EMAILS : [],
    });
  } catch (error) {
    console.error('[EQUIPMENT ISSUED] Unexpected error:', error);
    res.status(500).json({ ok: false, error: 'Failed to mark equipment as issued' });
  }
});

// Mark Individual Classroom Booking as Ready & Class Key Handed Over → Lock in Firestore + Auto-Email operations managers (ishan.madhuranga, disitha, menura, krishan)
app.post('/api/gantt/room/ready', requireMobileAppOrApiKey, async (req, res) => {
  try {
    const booking = req.body || {};
    if (!booking.id) {
      return res.status(400).json({ ok: false, error: 'Missing room booking id' });
    }

    const readyAt = booking.readyAt || new Date().toISOString();
    const staffName = String(booking.staffName || 'Campus Staff').trim().slice(0, 60);
    let stored = booking;
    let readyDocRef = null;

    if (hasFirebaseAdmin()) {
      try {
        const db = getFirestore();
        readyDocRef = db.collection('room_readiness').doc(booking.id);
        const [readySnap, bookingSnap] = await Promise.all([
          readyDocRef.get(),
          db.collection('bookings').doc(booking.id).get(),
        ]);

        if (bookingSnap.exists) {
          stored = { id: bookingSnap.id, ...bookingSnap.data(), ...booking };
        }
        if (readySnap.exists && readySnap.data()?.readyEmailSent) {
          return res.json({
            ok: true,
            id: booking.id,
            ready: true,
            alreadyNotified: true,
            readyAt: readySnap.data()?.updatedAt || readyAt,
            notified: [],
          });
        }

        await readyDocRef.set(
          {
            bookingId: booking.id,
            date: stored.date || '',
            ready: true,
            staffName,
            updatedAt: readyAt,
          },
          { merge: true }
        );
        invalidateScheduleCache();
      } catch (fsErr) {
        console.warn('[ROOM READY] Firestore update skipped:', fsErr.message);
      }
    }

    const roomLabel = stored.room || 'Classroom';
    const bldgLabel = stored.building || '';
    const bookForStr =
      stored.bookedFor ||
      stored.inPersonLecturers ||
      (Array.isArray(stored.bookForEmails) ? stored.bookForEmails.join(', ') : '') ||
      stored.userEmail ||
      'SCOT Staff';
    const timeFormatted = new Date(readyAt).toLocaleString('en-LK', { timeZone: 'Asia/Colombo' });

    const roomReadyHtml = base(
      `
      <h2 style="color:#e2e8f0;margin-top:0">🔑 Room Ready & Class Key Handed Over</h2>
      <p style="color:#94a3b8;font-size:14px;margin-bottom:24px">
        Supporting staff confirmed this classroom is opened, prepared, and the class key has been handed over.
      </p>
      <div class="grid">
        <div class="field"><div class="lbl">Room</div><div class="val">${escapeHtml(roomLabel)}</div></div>
        <div class="field"><div class="lbl">Building</div><div class="val">${escapeHtml(bldgLabel || '—')}</div></div>
        <div class="field"><div class="lbl">Date</div><div class="val">${escapeHtml(stored.date || '—')}</div></div>
        <div class="field"><div class="lbl">Time</div><div class="val">${escapeHtml(stored.startTime || '')} – ${escapeHtml(stored.endTime || '')}</div></div>
        <div class="field"><div class="lbl">Department</div><div class="val">${escapeHtml(stored.department || '—')}</div></div>
        <div class="field"><div class="lbl">Seats</div><div class="val">${escapeHtml(stored.seats || 'Standard')}</div></div>
        <div class="field"><div class="lbl">Confirmed By</div><div class="val" style="color:#34d399">${escapeHtml(staffName)}</div></div>
        <div class="field"><div class="lbl">Status</div><div class="val"><span class="badge Approved">Room Ready ✓</span></div></div>
      </div>
      <hr class="divider"/>
      <div class="field"><div class="lbl">Book For</div><div class="val">${escapeHtml(bookForStr)}</div></div>
      <div class="field"><div class="lbl">Reason</div><div class="val">${escapeHtml(stored.reason || '—')}</div></div>
      ${stored.specialRequirement ? `<div class="field"><div class="lbl">Special Request</div><div class="val" style="color:#fbbf24">${escapeHtml(stored.specialRequirement)}</div></div>` : ''}
      <div class="field"><div class="lbl">Completed At</div><div class="val">${escapeHtml(timeFormatted)}</div></div>
      <div class="field"><div class="lbl">Booking ID</div><div class="val" style="font-family:monospace;font-size:12px;color:#64748b">${escapeHtml(stored.id)}</div></div>
      `,
      'Classroom Ready & Key Handover Confirmation'
    );

    let emailSent = false;
    let emailWarning = null;
    try {
      const transporter = getTransporter();
      await transporter.sendMail({
        from: `"${APP_NAME}" <${process.env.GMAIL_USER}>`,
        to: ROOM_READY_NOTIFY_EMAILS.join(', '),
        subject: `[${APP_TAG}] 🔑 Room Ready & Key Handed Over: ${roomLabel} (${stored.date || ''} ${stored.startTime || ''})`,
        html: roomReadyHtml,
      });
      emailSent = true;
      console.log('[ROOM READY EMAIL SENT] →', ROOM_READY_NOTIFY_EMAILS.join(', '));
      if (readyDocRef) {
        await readyDocRef.set({ readyEmailSent: true }, { merge: true }).catch(() => {});
      }
    } catch (mailErr) {
      emailWarning = mailErr.message || 'SMTP email delivery failed';
      console.error('[ROOM READY EMAIL] Error:', mailErr.message);
    }

    res.json({
      ok: true,
      id: booking.id,
      ready: true,
      readyAt,
      staffName,
      emailSent,
      ...(emailWarning ? { emailWarning } : {}),
      notified: emailSent ? ROOM_READY_NOTIFY_EMAILS : [],
    });
  } catch (error) {
    console.error('[ROOM READY] Unexpected error:', error);
    res.status(500).json({ ok: false, error: 'Failed to mark room as ready' });
  }
});

// ─── Native Background Push Notifications (Direct FCM + Expo Push + Firestore REST Fallback) ──
// Wakes supporting staff phones immediately even when the app is closed or screen is locked.
const PUSH_TOKENS_COLLECTION = 'staff_push_tokens';
const ANDROID_ALERT_CHANNEL_ID = 'scot-alerts';
const FIRESTORE_REST_BASE = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents`;

const hashPushToken = (token) =>
  crypto.createHash('sha256').update(String(token || '')).digest('hex').slice(0, 32);

const stringifyPushData = (data = {}) => {
  const out = {};
  Object.entries(data || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null) {
      out[String(k)] = String(v);
    }
  });
  return out;
};

const parseFirestoreRestDoc = (docObj) => {
  if (!docObj || !docObj.fields) return null;
  const f = docObj.fields;
  const readStr = (key) => f[key]?.stringValue || '';
  const readBool = (key) => (f[key]?.booleanValue !== undefined ? Boolean(f[key].booleanValue) : true);
  const nameParts = String(docObj.name || '').split('/');
  return {
    id: nameParts[nameParts.length - 1] || '',
    fcmToken: readStr('fcmToken'),
    expoPushToken: readStr('expoPushToken'),
    platform: readStr('platform') || 'android',
    staffName: readStr('staffName') || 'Campus Staff',
    active: readBool('active'),
    updatedAt: readStr('updatedAt'),
  };
};

const readPushTokensFromFirestoreRest = async () => {
  if (typeof fetch !== 'function' || process.env.NODE_ENV === 'test') return [];
  try {
    const res = await fetch(`${FIRESTORE_REST_BASE}/${PUSH_TOKENS_COLLECTION}?pageSize=200`);
    if (!res.ok) return [];
    const json = await res.json().catch(() => ({}));
    return (json.documents || [])
      .map(parseFirestoreRestDoc)
      .filter((d) => d && d.active !== false && (d.fcmToken || d.expoPushToken));
  } catch (err) {
    console.warn('[PUSH REST READ] Skipped:', err.message);
    return [];
  }
};

const writePushTokenToFirestoreRest = async (docId, record) => {
  if (typeof fetch !== 'function' || process.env.NODE_ENV === 'test') return false;
  try {
    const fields = {
      platform: { stringValue: String(record.platform || 'android') },
      staffName: { stringValue: String(record.staffName || 'Campus Staff') },
      active: { booleanValue: true },
      updatedAt: { stringValue: String(record.updatedAt || new Date().toISOString()) },
    };
    if (record.fcmToken) fields.fcmToken = { stringValue: String(record.fcmToken) };
    if (record.expoPushToken) fields.expoPushToken = { stringValue: String(record.expoPushToken) };
    const res = await fetch(`${FIRESTORE_REST_BASE}/${PUSH_TOKENS_COLLECTION}/${encodeURIComponent(docId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields }),
    });
    return res.ok;
  } catch (err) {
    console.warn('[PUSH REST WRITE] Skipped:', err.message);
    return false;
  }
};

const loadAllActivePushTokens = async (targetToken = null) => {
  const canUseAdminFirestore = hasFirebaseAdmin() && _firebaseProjectId === FIREBASE_PROJECT_ID;
  if (canUseAdminFirestore) {
    try {
      const db = getFirestore();
      if (targetToken) {
        const snap = await db.collection(PUSH_TOKENS_COLLECTION).doc(hashPushToken(targetToken)).get();
        if (snap.exists) return [{ id: snap.id, ...snap.data() }];
        return [
          {
            id: hashPushToken(targetToken),
            ...(String(targetToken).startsWith('ExponentPushToken[')
              ? { expoPushToken: targetToken }
              : { fcmToken: targetToken }),
          },
        ];
      }
      const snap = await db.collection(PUSH_TOKENS_COLLECTION).where('active', '==', true).get();
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch (err) {
      console.warn('[PUSH ADMIN READ] Falling back to REST:', err.message);
    }
  }

  if (targetToken) {
    return [
      {
        id: hashPushToken(targetToken),
        ...(String(targetToken).startsWith('ExponentPushToken[')
          ? { expoPushToken: targetToken }
          : { fcmToken: targetToken }),
      },
    ];
  }
  return readPushTokensFromFirestoreRest();
};

const sendStaffPushNotification = async ({ title, body, data = {}, urgent = false, targetToken = null }) => {
  if (process.env.NODE_ENV === 'test') {
    return { sent: 0, skipped: true, reason: 'test_env' };
  }
  try {
    const tokenDocs = await loadAllActivePushTokens(targetToken);
    if (tokenDocs.length === 0) {
      return {
        sent: 0,
        targeted: 0,
        reason: 'no_registered_devices',
        hasFirebaseAdmin: hasFirebaseAdmin(),
        firebaseProjectId: _firebaseProjectId,
      };
    }

    const canSendDirectFcm =
      hasFirebaseAdmin() &&
      typeof getMessaging === 'function';

    const fcmTokens = canSendDirectFcm
      ? [...new Set(tokenDocs.map((d) => d.fcmToken).filter(Boolean))]
      : [];

    // Send via Expo Push API for devices not sent via direct FCM (works on Vercel with zero Firebase Admin key!)
    const expoTokens = [
      ...new Set(
        tokenDocs
          .filter(
            (d) =>
              d.expoPushToken &&
              String(d.expoPushToken).startsWith('ExponentPushToken[') &&
              !(canSendDirectFcm && d.fcmToken)
          )
          .map((d) => d.expoPushToken)
      ),
    ];

    let viaFcm = 0;
    let viaExpo = 0;
    const staleDocIds = [];
    const deliveryErrors = [];
    const safeData = stringifyPushData({ ...data, urgent: urgent ? '1' : '0' });

    // 1. Direct high-priority FCM push via Firebase Admin SDK (wakes closed apps & locked screens immediately)
    if (fcmTokens.length > 0) {
      const messaging = getMessaging();
      for (let i = 0; i < fcmTokens.length; i += 500) {
        const batch = fcmTokens.slice(i, i + 500);
        const resp = await messaging.sendEachForMulticast({
          tokens: batch,
          notification: {
            title: String(title || 'SCOT Live Schedule'),
            body: String(body || ''),
          },
          data: safeData,
          android: {
            priority: 'high',
            ttl: 3600 * 1000,
            notification: {
              channelId: ANDROID_ALERT_CHANNEL_ID,
              sound: 'default',
              priority: 'max',
              visibility: 'public',
              defaultVibrateTimings: true,
              color: '#b91c1c',
              ...(safeData.bookingId ? { tag: safeData.bookingId } : {}),
            },
          },
          apns: {
            headers: { 'apns-priority': '10' },
            payload: {
              aps: {
                sound: 'default',
                contentAvailable: true,
              },
            },
          },
        });
        viaFcm += resp.successCount || 0;
        (resp.responses || []).forEach((r, idx) => {
          if (!r.success) {
            const code = r.error?.code || '';
            deliveryErrors.push(r.error?.message || code);
            if (
              code === 'messaging/registration-token-not-registered' ||
              code === 'messaging/invalid-registration-token'
            ) {
              staleDocIds.push(hashPushToken(batch[idx]));
            }
          }
        });
      }
    }

    // 2. Expo Push API (works with ZERO Firebase Admin SDK on Vercel once FCM V1 key is uploaded to EAS!)
    if (expoTokens.length > 0 && typeof fetch === 'function') {
      try {
        for (let i = 0; i < expoTokens.length; i += 100) {
          const batch = expoTokens.slice(i, i + 100);
          const messages = batch.map((to) => ({
            to,
            title: String(title || 'SCOT Live Schedule'),
            body: String(body || ''),
            data: safeData,
            sound: 'default',
            priority: 'high',
            channelId: ANDROID_ALERT_CHANNEL_ID,
            ttl: 3600,
          }));
          const res = await fetch('https://exp.host/--/api/v2/push/send', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
              'Accept-Encoding': 'gzip, deflate',
            },
            body: JSON.stringify(messages),
          });
          const bodyJson = await res.json().catch(() => ({}));
          const tickets = Array.isArray(bodyJson.data) ? bodyJson.data : [];
          tickets.forEach((t) => {
            if (t.status === 'ok') {
              viaExpo += 1;
            } else if (t.message) {
              deliveryErrors.push(t.message);
            }
          });
        }
      } catch (expoErr) {
        deliveryErrors.push(expoErr.message);
        console.warn('[PUSH EXPO] Error:', expoErr.message);
      }
    }

    // Prune expired / uninstalled device tokens
    if (staleDocIds.length > 0 && canSendDirectFcm) {
      const db = getFirestore();
      await Promise.allSettled(
        staleDocIds.map((docId) => db.collection(PUSH_TOKENS_COLLECTION).doc(docId).delete())
      );
    }

    const totalSent = viaFcm + viaExpo;
    if (totalSent > 0) {
      console.log(`[PUSH SENT] "${title}" → ${totalSent} staff device(s) (FCM:${viaFcm}, Expo:${viaExpo})`);
    }
    return {
      sent: totalSent,
      targeted: fcmTokens.length + expoTokens.length,
      viaFcm,
      viaExpo,
      ...(deliveryErrors.length > 0 ? { errors: deliveryErrors.slice(0, 5) } : {}),
    };
  } catch (err) {
    console.error('[PUSH SEND] Error:', err.message);
    return { sent: 0, error: err.message };
  }
};

// Diagnostics endpoint: check push delivery readiness & registered device count (no secrets exposed)
app.get('/api/gantt/push/status', requireMobileAppOrApiKey, async (_req, res) => {
  try {
    const tokens = await loadAllActivePushTokens();
    res.json({
      ok: true,
      hasFirebaseAdmin: hasFirebaseAdmin(),
      firebaseProjectId: _firebaseProjectId,
      expectedProjectId: FIREBASE_PROJECT_ID,
      firebaseAdminMatchesProject: hasFirebaseAdmin() && _firebaseProjectId === FIREBASE_PROJECT_ID,
      ...(hasFirebaseAdmin() ? {} : { firebaseInitError: _firebaseInitError }),
      registeredDevices: tokens.length,
      fcmTokenCount: tokens.filter((t) => Boolean(t.fcmToken)).length,
      expoTokenCount: tokens.filter((t) => Boolean(t.expoPushToken)).length,
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Register Supporting Staff Device Push Token (FCM / Expo) for Closed-App & Lock-Screen Alerts
app.post('/api/gantt/push/register', requireMobileAppOrApiKey, async (req, res) => {
  try {
    const payload = req.body || {};
    const fcmToken = typeof payload.fcmToken === 'string' ? payload.fcmToken.trim() : '';
    const expoPushToken = typeof payload.expoPushToken === 'string' ? payload.expoPushToken.trim() : '';
    if (!fcmToken && !expoPushToken) {
      return res.status(400).json({ ok: false, error: 'Missing fcmToken or expoPushToken' });
    }

    const platform = String(payload.platform || 'android').slice(0, 20);
    const staffName = String(payload.staffName || 'Campus Staff').trim().slice(0, 60);
    const updatedAt = new Date().toISOString();
    const docId = hashPushToken(fcmToken || expoPushToken);
    const record = {
      ...(fcmToken ? { fcmToken } : {}),
      ...(expoPushToken ? { expoPushToken } : {}),
      platform,
      staffName,
      active: true,
      updatedAt,
    };

    let persisted = false;
    if (hasFirebaseAdmin() && _firebaseProjectId === FIREBASE_PROJECT_ID) {
      try {
        const db = getFirestore();
        await db.collection(PUSH_TOKENS_COLLECTION).doc(docId).set(record, { merge: true });
        persisted = true;
      } catch (err) {
        console.warn('[PUSH REGISTER ADMIN] Falling back to REST:', err.message);
      }
    }
    if (!persisted) {
      persisted = await writePushTokenToFirestoreRest(docId, record);
    }

    res.json({ ok: true, id: docId, registered: true, persisted, updatedAt });
  } catch (error) {
    console.error('[PUSH REGISTER] Error:', error);
    res.status(500).json({ ok: false, error: 'Failed to register push token' });
  }
});

// Trigger a test background push notification to verify closed-app & lock-screen delivery
app.post('/api/gantt/push/test', requireMobileAppOrApiKey, async (req, res) => {
  try {
    const { fcmToken, expoPushToken, staffName } = req.body || {};
    const target =
      (typeof fcmToken === 'string' && fcmToken.trim()) ||
      (typeof expoPushToken === 'string' && expoPushToken.trim()) ||
      null;
    const result = await sendStaffPushNotification({
      title: '🔔 SCOT Background Alert Test',
      body: `Push notifications are working on ${staffName || 'your device'} — even when the app is closed!`,
      data: { type: 'test', tab: 'rooms' },
      urgent: true,
      targetToken: target,
    });
    res.json({ ok: true, ...result });
  } catch (error) {
    console.error('[PUSH TEST] Error:', error);
    res.status(500).json({ ok: false, error: 'Failed to send test push notification' });
  }
});

// Mark Individual Booking as Read → Persist in Firestore ONLY (no Seen email sent; emails are sent only on Room Ready / Equipment Issued / Overdue)
app.post('/api/gantt/acknowledge', requireMobileAppOrApiKey, async (req, res) => {
  try {
    const payload = req.body || {};
    if (!payload.bookingId) {
      return res.status(400).json({ ok: false, error: 'Missing bookingId' });
    }

    const bookingType = payload.bookingType === 'equipment' ? 'equipment' : 'room';
    const ackType = 'read';
    const readSource = payload.readSource === 'scroll' ? 'scroll' : 'manual';
    const acknowledgedAt = payload.acknowledgedAt || new Date().toISOString();
    const staffName = String(payload.staffName || 'Campus Staff').trim().slice(0, 60);
    const title = String(payload.title || (bookingType === 'equipment' ? 'Equipment' : 'Classroom')).slice(0, 140);
    const minutesBeforeStart = typeof payload.minutesBeforeStart === 'number' ? payload.minutesBeforeStart : null;
    const onTime = minutesBeforeStart === null ? true : minutesBeforeStart >= 0;

    if (hasFirebaseAdmin()) {
      try {
        const db = getFirestore();
        const docId = `${bookingType}_${payload.bookingId}_${ackType}`;
        const ackRef = db.collection('staff_acknowledgements').doc(docId);
        const snap = await ackRef.get();
        if (!snap.exists) {
          await ackRef.set(
            {
              bookingId: String(payload.bookingId),
              bookingType,
              ackType,
              readSource,
              title,
              date: String(payload.date || ''),
              startTime: String(payload.startTime || ''),
              endTime: String(payload.endTime || ''),
              staffName,
              acknowledgedAt,
              minutesBeforeStart: minutesBeforeStart ?? 0,
              onTime,
            },
            { merge: true }
          );
        }
      } catch (fsErr) {
        console.warn('[ACK READ] Firestore update skipped:', fsErr.message);
      }
    }

    res.json({
      ok: true,
      bookingId: payload.bookingId,
      readSource,
      acknowledgedAt,
      emailSent: false,
      notified: [],
    });
  } catch (error) {
    console.error('[ACK READ] Unexpected error:', error);
    res.status(500).json({ ok: false, error: 'Failed to record read confirmation' });
  }
});

// Helper: Send Urgent Overdue Warning Email (Exactly Once per booking via Firestore `overdue_warnings`)
const sendOverdueWarningIfNeeded = async (booking, bookingType = 'room') => {
  if (!booking?.id) return { sent: false, reason: 'missing_id' };
  const type = bookingType === 'equipment' ? 'equipment' : 'room';
  const warnDocId = `${type}_${booking.id}`;
  const warnedAt = new Date().toISOString();
  let warnRef = null;
  let stored = booking;
  let readInfo = null;

  if (hasFirebaseAdmin()) {
    try {
      const db = getFirestore();
      warnRef = db.collection('overdue_warnings').doc(warnDocId);
      const [warnSnap, readSnap, readySnap, liveSnap] = await Promise.all([
        warnRef.get(),
        db.collection('staff_acknowledgements').doc(`${type}_${booking.id}_read`).get(),
        type === 'room' ? db.collection('room_readiness').doc(booking.id).get() : Promise.resolve(null),
        db.collection(type === 'equipment' ? 'equipment_bookings' : 'bookings').doc(booking.id).get(),
      ]);

      // Already sent warning for this booking -> never duplicate!
      if (warnSnap.exists && warnSnap.data()?.warningSent) {
        return { sent: false, alreadyWarned: true };
      }

      if (liveSnap.exists) {
        stored = { id: liveSnap.id, ...liveSnap.data(), ...booking };
        if (stored.status === 'Rejected' || stored.status === 'Cancelled') {
          return { sent: false, reason: 'cancelled' };
        }
      }

      if (readSnap.exists) {
        readInfo = readSnap.data() || null;
      }

      // Already completed (Room Ready / Equipment Issued) -> no warning needed!
      // Note: Merely scrolling/reading does NOT suppress the overdue work warning,
      // so management clearly knows whether staff saw it without doing the work.
      if (type === 'room') {
        if (readySnap && readySnap.exists && readySnap.data()?.ready) {
          return { sent: false, reason: 'already_completed' };
        }
      } else {
        if (stored.issued) {
          return { sent: false, reason: 'already_completed' };
        }
      }

      // Reserve the warning lock in Firestore before sending email
      await warnRef.set(
        {
          bookingId: booking.id,
          bookingType: type,
          date: stored.date || '',
          startTime: stored.startTime || '',
          wasRead: Boolean(readInfo),
          warningSent: true,
          warnedAt,
        },
        { merge: true }
      );
    } catch (fsErr) {
      console.warn('[OVERDUE WARNING] Firestore guard skipped:', fsErr.message);
    }
  }

  const timeFormatted = new Date(warnedAt).toLocaleString('en-LK', { timeZone: 'Asia/Colombo' });
  const readTimeFormatted = readInfo?.acknowledgedAt
    ? new Date(readInfo.acknowledgedAt).toLocaleString('en-LK', { timeZone: 'Asia/Colombo' })
    : '';
  const readStatusSummary = readInfo
    ? `Seen at ${readTimeFormatted || 'earlier'} by ${readInfo.staffName || 'Campus Staff'} — Work NOT Done`
    : 'Not Read & Work NOT Done';
  const isEq = type === 'equipment';
  const label = isEq
    ? (Array.isArray(stored.items) && stored.items.length > 0
        ? stored.items.map((i) => `${i.name} (x${i.quantity || 1})`).join(', ')
        : stored.itemsSummary || 'Equipment')
    : (stored.room || 'Classroom');

  const bookForStr =
    stored.bookedFor ||
    stored.inPersonLecturers ||
    (Array.isArray(stored.bookForEmails) ? stored.bookForEmails.join(', ') : '') ||
    stored.userEmail ||
    'SCOT Staff';

  const warningHtml = base(
    `
    <div style="background:rgba(239,68,68,0.18);border:1px solid rgba(248,113,113,0.5);border-radius:12px;padding:16px;margin-bottom:22px">
      <h2 style="color:#fecaca;margin:0 0 6px 0;font-size:18px">
        ⚠️ URGENT WARNING: ${isEq ? 'Equipment Not Issued Yet' : 'Classroom Key & Room Not Taken / Handed Over Yet'}
      </h2>
      <p style="color:#fee2e2;font-size:13.5px;margin:0;line-height:1.5">
        ${
          isEq
            ? readInfo
              ? `The scheduled session started at <strong>${escapeHtml(stored.startTime || '')}</strong>. Supporting staff <strong>already saw this request</strong> (${escapeHtml(readTimeFormatted || 'earlier')}), but have <strong>NOT yet marked the equipment as Issued</strong>. Please follow up immediately.`
              : `The scheduled session started at <strong>${escapeHtml(stored.startTime || '')}</strong>, and supporting staff have <strong>NOT</strong> yet viewed or marked this equipment request as Issued in the SCOT Live Schedule app. Please follow up immediately.`
            : readInfo
              ? `The class in <strong>${escapeHtml(label)}</strong> started at <strong>${escapeHtml(stored.startTime || '')}</strong>. Supporting staff <strong>already saw this booking</strong> (${escapeHtml(readTimeFormatted || 'earlier')}), but have <strong>NOT yet confirmed Room Ready / Class Key Handover</strong>. Please check immediately.`
              : `The class in <strong>${escapeHtml(label)}</strong> started at <strong>${escapeHtml(stored.startTime || '')}</strong>, and management has <strong>NOT</strong> received a Read or Class Key Handover confirmation from supporting staff. Please check immediately that the classroom is unlocked and the key is handed over.`
        }
      </p>
    </div>
    <div class="grid">
      <div class="field"><div class="lbl">${isEq ? 'Equipment' : 'Room'}</div><div class="val">${escapeHtml(label)}</div></div>
      <div class="field"><div class="lbl">${isEq ? 'Venue / Location' : 'Building'}</div><div class="val">${escapeHtml((isEq ? stored.location : stored.building) || '—')}</div></div>
      <div class="field"><div class="lbl">Date</div><div class="val">${escapeHtml(stored.date || '—')}</div></div>
      <div class="field"><div class="lbl">Scheduled Time</div><div class="val" style="color:#fca5a5">${escapeHtml(stored.startTime || '')} – ${escapeHtml(stored.endTime || '')}</div></div>
      <div class="field"><div class="lbl">Department</div><div class="val">${escapeHtml(stored.department || '—')}</div></div>
      <div class="field"><div class="lbl">Read vs Work Status</div><div class="val"><span class="badge Rejected">${escapeHtml(readStatusSummary)}</span></div></div>
    </div>
    <hr class="divider"/>
    <div class="field"><div class="lbl">Book For</div><div class="val">${escapeHtml(bookForStr)}</div></div>
    <div class="field"><div class="lbl">Reason</div><div class="val">${escapeHtml(stored.reason || '—')}</div></div>
    ${stored.specialRequirement ? `<div class="field"><div class="lbl">Special Request</div><div class="val" style="color:#fbbf24">${escapeHtml(stored.specialRequirement)}</div></div>` : ''}
    <div class="field"><div class="lbl">Warning Triggered At</div><div class="val">${escapeHtml(timeFormatted)}</div></div>
    <div class="field"><div class="lbl">Booking ID</div><div class="val" style="font-family:monospace;font-size:12px;color:#64748b">${escapeHtml(stored.id)}</div></div>
    `,
    isEq ? 'Urgent Overdue Equipment Alert' : 'Urgent Classroom Key & Readiness Warning'
  );

  try {
    const transporter = getTransporter();
    await transporter.sendMail({
      from: `"${APP_NAME}" <${process.env.GMAIL_USER}>`,
      to: EQUIPMENT_ISSUED_NOTIFY_EMAILS.join(', '),
      subject: isEq
        ? `[${APP_TAG}] ⚠️ URGENT WARNING: Equipment Not Issued Yet — ${label} (${stored.startTime || ''})`
        : `[${APP_TAG}] ⚠️ URGENT WARNING: Classroom Key & Room Not Taken Yet — ${label} (${stored.startTime || ''})`,
      html: warningHtml,
    });
    console.log('[OVERDUE WARNING EMAIL SENT] →', EQUIPMENT_ISSUED_NOTIFY_EMAILS.join(', '), label);
    await sendStaffPushNotification({
      title: isEq ? `⚠️ OVERDUE Equipment: ${label}` : `⚠️ OVERDUE Room Key: ${label}`,
      body: `Started at ${stored.startTime || ''} (${stored.date || ''}) — action needed immediately!`,
      data: {
        type: type,
        bookingId: stored.id,
        date: stored.date || '',
        tab: isEq ? 'equipment' : 'rooms',
      },
      urgent: true,
    }).catch(() => {});
    return { sent: true, notified: EQUIPMENT_ISSUED_NOTIFY_EMAILS, warnedAt };
  } catch (mailErr) {
    console.error('[OVERDUE WARNING EMAIL] Error:', mailErr.message);
    if (warnRef) {
      await warnRef.set({ warningSent: false }, { merge: true }).catch(() => {});
    }
    return { sent: false, error: mailErr.message };
  }
};

// Mobile / Client-triggered Overdue Warning Endpoint (idempotent via Firestore `overdue_warnings`)
app.post('/api/gantt/overdue-warning', requireMobileAppOrApiKey, async (req, res) => {
  try {
    const { booking, bookingType = 'room' } = req.body || {};
    const target = booking && booking.id ? booking : req.body;
    if (!target || !target.id) {
      return res.status(400).json({ ok: false, error: 'Missing booking id' });
    }
    const result = await sendOverdueWarningIfNeeded(target, bookingType);
    res.json({ ok: true, ...result });
  } catch (error) {
    console.error('[OVERDUE WARNING ENDPOINT] Error:', error);
    res.status(500).json({ ok: false, error: 'Failed to process overdue warning' });
  }
});

const parseHHMMToMinutes = (hhmm) => {
  if (typeof hhmm !== 'string' || !hhmm.includes(':')) return null;
  const [h, m] = hhmm.trim().split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
};

// Server-Side Sweep: Checks all today's active bookings (Asia/Colombo) whose start time has passed
// without Room Ready / Equipment Issued confirmation, and sends the Overdue Warning Email + FCM Push
// automatically even when zero phones are open or screens are off!
const sweepOverdueBookingsNow = async () => {
  if (!hasFirebaseAdmin()) return { checked: 0, overdueFound: 0, warned: 0 };
  const slNow = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  const todayColombo = slNow.toISOString().slice(0, 10);
  const hhNum = slNow.getUTCHours();
  const mmNum = slNow.getUTCMinutes();
  const hh = String(hhNum).padStart(2, '0');
  const mm = String(mmNum).padStart(2, '0');
  const nowHHMM = `${hh}:${mm}`;
  const nowMin = hhNum * 60 + mmNum;

  const [todayRooms, todayEq] = await Promise.all([
    fetchActiveRoomBookings(todayColombo),
    fetchActiveEquipmentBookings(todayColombo),
  ]);

  let overdueFound = 0;
  let warned = 0;
  for (const r of todayRooms) {
    const startMin = parseHHMMToMinutes(r.startTime);
    const endMin = parseHHMMToMinutes(r.endTime);
    if (startMin !== null && nowMin >= startMin && (endMin === null || nowMin <= endMin + 120)) {
      overdueFound++;
      const res = await sendOverdueWarningIfNeeded(r, 'room');
      if (res.sent) warned++;
    }
  }
  for (const eq of todayEq) {
    const startMin = parseHHMMToMinutes(eq.startTime);
    const endMin = parseHHMMToMinutes(eq.endTime);
    if (!eq.issued && startMin !== null && nowMin >= startMin && (endMin === null || nowMin <= endMin + 120)) {
      overdueFound++;
      const res = await sendOverdueWarningIfNeeded(eq, 'equipment');
      if (res.sent) warned++;
    }
  }
  return {
    date: todayColombo,
    time: nowHHMM,
    checked: todayRooms.length + todayEq.length,
    overdueFound,
    warned,
  };
};

// Cron-callable endpoint (can be pinged every 5 mins by Vercel Cron / cron-job.org even when zero phones are open!)
app.get('/api/cron/overdue-alerts', async (req, res) => {
  try {
    const summary = await sweepOverdueBookingsNow();
    res.json({ ok: true, ...summary });
  } catch (error) {
    console.error('[CRON OVERDUE ALERTS] Error:', error);
    res.status(500).json({ ok: false, error: 'Failed to run overdue alerts sweep' });
  }
});

// Real-Time Server-Sent Events (SSE) Stream for Mobile App Live Sync & Instant Notifications
app.get('/api/gantt/stream', requireGanttApiKey, async (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (res.flushHeaders) res.flushHeaders();

  const sendEvent = (event, data) => {
    res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  let unsubRooms = null;
  let unsubEq = null;
  let roomsInit = false;
  let eqInit = false;

  const heartbeat = setInterval(() => {
    res.write(': heartbeat\n\n');
  }, 20000);

  if (hasFirebaseAdmin()) {
    try {
      const db = getFirestore();
      unsubRooms = db.collection('bookings').onSnapshot(
        (snap) => {
          const bookings = snap.docs
            .map((doc) => sanitizeRoomBooking(doc.id, doc.data() || {}))
            .filter((b) => b.status !== 'Rejected' && b.status !== 'Cancelled')
            .sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime));

          const added = roomsInit
            ? snap
                .docChanges()
                .filter((c) => c.type === 'added')
                .map((c) => sanitizeRoomBooking(c.doc.id, c.doc.data() || {}))
                .filter((b) => b.status !== 'Rejected' && b.status !== 'Cancelled')
            : [];

          roomsInit = true;
          sendEvent('rooms_update', {
            updatedAt: new Date().toISOString(),
            buildings: GANTT_BUILDINGS,
            bookings,
            added,
          });
        },
        (err) => {
          console.error('[SSE ROOMS]', err.message);
        }
      );

      unsubEq = db.collection('equipment_bookings').onSnapshot(
        (snap) => {
          const equipmentBookings = snap.docs
            .map((doc) => sanitizeEquipmentBooking(doc.id, doc.data() || {}))
            .filter((b) => b.status !== 'Rejected' && b.status !== 'Cancelled')
            .sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime));

          const added = eqInit
            ? snap
                .docChanges()
                .filter((c) => c.type === 'added')
                .map((c) => sanitizeEquipmentBooking(c.doc.id, c.doc.data() || {}))
                .filter((b) => b.status !== 'Rejected' && b.status !== 'Cancelled')
            : [];

          eqInit = true;
          sendEvent('equipment_update', {
            updatedAt: new Date().toISOString(),
            equipmentBookings,
            added,
          });
        },
        (err) => {
          console.error('[SSE EQUIPMENT]', err.message);
        }
      );
    } catch (err) {
      console.warn('[SSE INIT]', err.message);
    }
  } else {
    // Fallback snapshot when Firebase Admin is unavailable
    const [bookings, equipmentBookings] = await Promise.all([
      fetchActiveRoomBookings(),
      fetchActiveEquipmentBookings(),
    ]);
    sendEvent('rooms_update', {
      updatedAt: new Date().toISOString(),
      buildings: GANTT_BUILDINGS,
      bookings,
      added: [],
    });
    sendEvent('equipment_update', {
      updatedAt: new Date().toISOString(),
      equipmentBookings,
      added: [],
    });
  }

  req.on('close', () => {
    clearInterval(heartbeat);
    if (unsubRooms) unsubRooms();
    if (unsubEq) unsubEq();
    res.end();
  });
});

// ─── Direct Google Sheet Stats Endpoint ──────────────────────────────────────
app.get('/api/stats', async (req, res) => {
  try {
    const sheets = getSheets();
    if (!sheets) return res.status(500).json({ error: 'No sheets configured' });
    const spreadsheetId = getSpreadsheetId();
    if (!spreadsheetId) return res.status(500).json({ error: 'No sheet ID' });

    const resp = await sheets.spreadsheets.values.get({ spreadsheetId, range: `${SHEET_NAME}!A:T` });
    const rows = resp.data.values || [];

    const dataRows = rows.slice(1);
    let approved = 0;
    let pending  = 0;
    let today    = 0;

    const d = new Date();
    const todayStr = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

    dataRows.forEach(row => {
      const date   = row[6] || '';
      const status = row[11] || '';
      if (status === 'Approved') approved++;
      if (status === 'Pending') pending++;
      if (date === todayStr) today++;
    });

    res.json({ total: dataRows.length, pending, approved, today });
  } catch (error) {
    console.error('[STATS] Error fetching stats:', error);
    res.status(500).json({ error: 'Failed to fetch stats' });
  }
});

// ─── New Room Booking → Sheet Row + Calendar Invite (Book For + Supervisor) + Operations Trigger (dayananda@scot.lk) ──
app.post('/api/bookings/new', async (req, res) => {
  try {
    const booking = req.body;

    if (!booking || !booking.id || !booking.userEmail || !booking.room || !booking.date || !booking.startTime || !booking.endTime) {
      return res.status(400).json({ ok: false, error: 'Missing required booking fields' });
    }

    console.log('[NEW BOOKING]', booking.id, booking.room, booking.date);

    // 1. Append to sheet (with conflict check)
    try {
      const sheets = getSheets();
      if (sheets) {
        const spreadsheetId = getSpreadsheetId();
        if (spreadsheetId) {
          const resp = await sheets.spreadsheets.values.get({ spreadsheetId, range: `${SHEET_NAME}!A:T` });
          const rows = resp.data.values || [];
          const dataRows = rows.slice(1);

          const isOverlapping = dataRows.some(row => {
            const rBuilding = row[4];
            const rRoom     = row[5];
            const rDate     = row[6];
            const rStart    = row[7];
            const rEnd      = row[8];
            const rStatus   = row[11];

            if (normalizeBuilding(rBuilding) === normalizeBuilding(booking.building) && rRoom === booking.room && rDate === booking.date && rStatus !== 'Rejected' && rStatus !== 'Cancelled') {
              return timesOverlap(booking.startTime, booking.endTime, rStart, rEnd);
            }
            return false;
          });

          if (isOverlapping) {
            console.warn(`[SHEETS] Conflict detected for ${booking.id} in ${booking.room} on ${booking.date}`);
            return res.status(409).json({ ok: false, error: 'This slot is already booked. Please refresh and try again.' });
          }

          if (rows.length === 0) {
            await sheets.spreadsheets.values.update({
              spreadsheetId, range: `${SHEET_NAME}!A1`, valueInputOption: 'RAW',
              requestBody: { values: [HEADERS] },
            });
          }

          await sheets.spreadsheets.values.append({
            spreadsheetId,
            range:            `${SHEET_NAME}!A:T`,
            valueInputOption: 'RAW',
            insertDataOption: 'INSERT_ROWS',
            requestBody:      { values: [bookingToRow(booking)] },
          });
          console.log('[SHEETS] Row appended for', booking.id);
        }
      }
    } catch (sheetErr) {
      console.error('[SHEETS] Failed to append row:', sheetErr);
      return res.status(409).json({ ok: false, error: 'Failed to save booking to Sheets.' });
    }

    // 2. Send Email + ICS Calendar Invite ONLY to Book For + Supervisor (NO admin emails)
    //    AND trigger a classroom operations alert to dayananda@scot.lk
    try {
      const recipients = getBookingInviteRecipients(booking);
      const bookForStr = booking.bookedFor || (Array.isArray(booking.bookForEmails) ? booking.bookForEmails.join(', ') : booking.inPersonLecturers) || booking.userEmail;
      const icsContent = buildIcsContent({
        uid: booking.id,
        date: booking.date,
        startTime: booking.startTime,
        endTime: booking.endTime,
        summary: `Classroom Booking: ${booking.room} (${booking.department || 'SCOT'})`,
        description: `Book For: ${bookForStr}\\nDepartment: ${booking.department || 'N/A'}\\nReason: ${booking.reason || 'N/A'}\\nSpecial Requirement: ${booking.specialRequirement || 'None'}`,
        location: `${booking.building || ''}, ${booking.room}`,
        attendees: recipients,
      });

      const transporter = getTransporter();
      const mailTasks = [];
      if (recipients.length > 0) {
        mailTasks.push(
          transporter.sendMail({
            from:    `"${APP_NAME}" <${process.env.GMAIL_USER}>`,
            to:      recipients.join(', '),
            subject: `[${APP_TAG}] Room Booking Confirmed: ${booking.room} on ${booking.date}`,
            html:    newBookingHtml(booking),
            icalEvent: {
              filename: 'invitation.ics',
              method: 'request',
              content: icsContent,
            },
          }).then(() => console.log('[EMAIL SENT] Calendar invite →', recipients.join(', ')))
        );
      }

      // Trigger classroom alert to dayananda@scot.lk for operations/cleaning/opening readiness
      if (!recipients.includes(OPERATIONS_ALERT_EMAIL)) {
        mailTasks.push(
          transporter.sendMail({
            from:    `"${APP_NAME}" <${process.env.GMAIL_USER}>`,
            to:      OPERATIONS_ALERT_EMAIL,
            subject: `[${APP_TAG} Alert] Classroom Booked: ${booking.room} (${booking.date} ${booking.startTime}–${booking.endTime})`,
            html:    newBookingHtml(booking),
          }).then(() => console.log('[OPERATIONS ALERT SENT] →', OPERATIONS_ALERT_EMAIL))
        );
      }

      const mailResults = await Promise.allSettled(mailTasks);
      mailResults.forEach((r) => {
        if (r.status === 'rejected') console.error('[EMAIL FAILED] But booking was saved to sheets:', r.reason?.message || r.reason);
      });
    } catch (emailErr) {
      console.error('[EMAIL FAILED] But booking was saved to sheets:', emailErr.message);
    }

    // 3. Wake all supporting staff phones via high-priority FCM background push (works when app is closed / screen locked)
    await sendStaffPushNotification({
      title: `🏛️ New Classroom Booking: ${booking.room}`,
      body: `${booking.building || 'Campus'} · ${booking.date} (${booking.startTime}–${booking.endTime})${booking.department ? ` · ${booking.department}` : ''}`,
      data: {
        type: 'room',
        bookingId: booking.id,
        date: booking.date,
        tab: 'rooms',
      },
      urgent: true,
    }).catch(() => {});

    invalidateScheduleCache();
    res.json({ ok: true, message: 'Booking processed successfully' });
  } catch (error) {
    console.error('[NEW BOOKING] Unexpected error:', error);
    res.status(500).json({ ok: false, error: 'Internal server error processing booking' });
  }
});

// ─── Room Status Update → Email (Book For + Supervisor + dayananda@scot.lk) + Sheet Cell ──
app.post('/api/bookings/status', async (req, res) => {
  try {
    const booking = req.body;

    if (!booking || !booking.id || !booking.status || !booking.userEmail) {
      return res.status(400).json({ ok: false, error: 'Missing required fields for status update' });
    }

    console.log('[STATUS UPDATE]', booking.id, '→', booking.status);

    const recipients = getBookingInviteRecipients(booking);

    const results = await Promise.allSettled([
      // Send status update email ONLY to Book For + Supervisor, plus trigger to dayananda@scot.lk (in parallel)
      (async () => {
        const transporter = getTransporter();
        const tasks = [];
        if (recipients.length > 0) {
          tasks.push(
            transporter.sendMail({
              from:    `"${APP_NAME}" <${process.env.GMAIL_USER}>`,
              to:      recipients.join(', '),
              subject: `[${APP_TAG}] Booking ${booking.status}: ${booking.room} on ${booking.date}`,
              html:    statusUpdateHtml(booking),
            }).then(() => console.log('[EMAIL SENT] Status update →', recipients.join(', ')))
          );
        }

        if (!recipients.includes(OPERATIONS_ALERT_EMAIL)) {
          tasks.push(
            transporter.sendMail({
              from:    `"${APP_NAME}" <${process.env.GMAIL_USER}>`,
              to:      OPERATIONS_ALERT_EMAIL,
              subject: `[${APP_TAG} Alert] Classroom Booking ${booking.status}: ${booking.room} (${booking.date})`,
              html:    statusUpdateHtml(booking),
            }).then(() => console.log('[OPERATIONS ALERT SENT] Status update →', OPERATIONS_ALERT_EMAIL))
          );
        }
        await Promise.all(tasks);
      })(),

      // Update sheet status
      (async () => {
        const sheets = getSheets();
        if (!sheets) return;
        const spreadsheetId = getSpreadsheetId();
        if (!spreadsheetId) return;

        const resp = await sheets.spreadsheets.values.get({ spreadsheetId, range: `${SHEET_NAME}!A:A` });
        const rows = resp.data.values || [];
        const rowIndex = rows.findIndex(r => r[0] === booking.id);
        if (rowIndex === -1) { console.warn('[SHEETS] Booking not found in sheet:', booking.id); return; }

        const sheetRow = rowIndex + 1;
        await sheets.spreadsheets.values.update({
          spreadsheetId,
          range:            `${SHEET_NAME}!L${sheetRow}`,
          valueInputOption: 'RAW',
          requestBody:      { values: [[booking.status]] },
        });
        console.log(`[SHEETS] Row ${sheetRow} status updated to "${booking.status}"`);
      })(),
    ]);

    results.forEach((r, i) => {
      if (r.status === 'rejected') console.error(`[ERROR] Task ${i === 0 ? 'email' : 'sheets'}:`, r.reason?.message || r.reason);
    });

    // Wake supporting staff phones on room booking cancellation / status change
    await sendStaffPushNotification({
      title: `🏛️ Classroom Booking ${booking.status}: ${booking.room || 'Room'}`,
      body: `${booking.date || ''}${booking.startTime ? ` (${booking.startTime}–${booking.endTime || ''})` : ''}${booking.adminReason ? ` · ${booking.adminReason}` : ''}`,
      data: {
        type: 'room',
        bookingId: booking.id,
        date: booking.date || '',
        tab: 'rooms',
      },
      urgent: booking.status === 'Cancelled' || booking.status === 'Rejected',
    }).catch(() => {});

    invalidateScheduleCache();
    res.json({ ok: true });
  } catch (error) {
    console.error('[STATUS UPDATE] Unexpected error:', error);
    res.status(500).json({ ok: false, error: 'Internal server error processing status update' });
  }
});

// ─── Equipment Bookings Endpoints ────────────────────────────────────────────
app.post('/api/equipment-bookings/new', async (req, res) => {
  try {
    const booking = req.body;
    if (!booking || !booking.id || !booking.userEmail || !booking.date || !booking.startTime || !booking.endTime || !Array.isArray(booking.items) || booking.items.length === 0) {
      return res.status(400).json({ ok: false, error: 'Missing required equipment booking fields' });
    }

    // Validate 5-day advance rule (e.g. 18 Dec -> earliest 23 Dec)
    const slNow = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
    const minDate = new Date(Date.UTC(slNow.getUTCFullYear(), slNow.getUTCMonth(), slNow.getUTCDate() + 5));
    const minDateStr = minDate.toISOString().slice(0, 10);
    if (booking.date < minDateStr) {
      return res.status(400).json({ ok: false, error: 'Equipment must be booked at least 5 days in advance.' });
    }

    // Helper: ONLY Monitor, Projector, and Extension Cord enforce room/time-slot overlap checks
    const isRoomOverlapCheckedItem = (item) => {
      if (!item) return false;
      if (item.roomOverlapChecked === true) return true;
      const key = `${item.id || ''} ${item.name || ''}`.toLowerCase();
      return key.includes('monitor') || key.includes('projector') || key.includes('extension');
    };
    const isGeneratorItem = (item) => {
      const id = String(item?.id || '').trim().toLowerCase();
      const name = String(item?.name || '').trim().toLowerCase();
      return id === 'generator' || name === 'generator';
    };
    const DEFAULT_EQUIPMENT_STOCK = {
      monitor: 4,
      projector: 4,
      'extension-cord': 10,
      camera: 2,
      tripod: 2,
      'pa-system': 1,
      'portable-whiteboard': 1,
      chromecast: 2,
      'wireless-mic': 4,
      'hdmi-cable': 6,
      generator: 1,
    };
    const hasRoomCheckedItems = booking.items.some(isRoomOverlapCheckedItem);

    // Validate room booking overlap + equipment time-slot overlap / daily stock availability when Firebase Admin is configured
    if (hasFirebaseAdmin()) {
      try {
        const db = getFirestore();
        const [catalogSnap, dayBookingsSnap, dayRoomBookingsSnap] = await Promise.all([
          db.collection('equipment_catalog').get(),
          db.collection('equipment_bookings').where('date', '==', booking.date).get(),
          hasRoomCheckedItems
            ? db.collection('bookings').where('date', '==', booking.date).get()
            : Promise.resolve({ docs: [] }),
        ]);

        // 0. Hard-block ONLY for Monitor / Projector / Extension Cord if requested classroom is booked by ANOTHER user during an overlapping time
        const normLoc = String(booking.location || '').trim().toLowerCase();
        const reqUserEmail = String(booking.userEmail || '').trim().toLowerCase();
        const reqUserId = String(booking.userId || '').trim();
        if (hasRoomCheckedItems && normLoc && dayRoomBookingsSnap?.docs?.length > 0) {
          for (const roomDoc of dayRoomBookingsSnap.docs) {
            const rb = roomDoc.data() || {};
            if (rb.status === 'Rejected' || rb.status === 'Cancelled') continue;
            if (!rb.startTime || !rb.endTime || !timesOverlap(booking.startTime, booking.endTime, rb.startTime, rb.endTime)) {
              continue;
            }
            const isOwnRoomBooking =
              (reqUserId && rb.userId && rb.userId === reqUserId) ||
              (reqUserEmail && String(rb.userEmail || '').trim().toLowerCase() === reqUserEmail) ||
              (reqUserEmail &&
                Array.isArray(rb.bookForEmails) &&
                rb.bookForEmails.some((e) => String(e).trim().toLowerCase() === reqUserEmail));
            if (isOwnRoomBooking) continue;

            const rbBuildingShort = normalizeBuilding(rb.building || '').toLowerCase();
            const rbRoom = String(rb.room || '').trim().toLowerCase();
            const candidateFull = `${rbBuildingShort} - ${rbRoom}`;
            const candidateFullLong = `${String(rb.building || '').trim().toLowerCase()} - ${rbRoom}`;
            if (normLoc === candidateFull || normLoc === candidateFullLong || (rbRoom && normLoc === rbRoom)) {
              const bookedBy = rb.bookedFor || rb.inPersonLecturers || rb.userEmail || 'another user';
              return res.status(409).json({
                ok: false,
                error: `Cannot request equipment for ${booking.location} — this classroom is already booked by ${bookedBy} (${rb.startTime}–${rb.endTime}) on ${booking.date}. Please select another location or time slot.`,
              });
            }
          }
        }

        const stockById = new Map(Object.entries(DEFAULT_EQUIPMENT_STOCK));
        const stockByName = new Map();
        catalogSnap.docs.forEach((doc) => {
          const d = doc.data() || {};
          if (d.deleted) return;
          const qty = Number(d.maxQuantity ?? d.totalQty);
          if (!Number.isNaN(qty) && qty >= 0) {
            stockById.set(doc.id, qty);
            if (d.name) stockByName.set(String(d.name).toLowerCase(), qty);
          }
        });

        const overlapBookedById = new Map();
        const overlapBookedByName = new Map();
        const dailyBookedById = new Map();
        const dailyBookedByName = new Map();
        const venueOverlapConflicts = [];

        dayBookingsSnap.docs.forEach((doc) => {
          if (doc.id === booking.id) return;
          const d = doc.data() || {};
          if (d.status === 'Rejected' || d.status === 'Cancelled') return;

          const overlapsTime =
            !d.startTime ||
            !d.endTime ||
            timesOverlap(booking.startTime, booking.endTime, d.startTime, d.endTime);
          const sameVenue = normLoc && String(d.location || '').trim().toLowerCase() === normLoc;

          (Array.isArray(d.items) ? d.items : []).forEach((it) => {
            const q = Number(it.quantity || 1);
            const itId = it.id ? String(it.id).toLowerCase() : '';
            const itName = it.name ? String(it.name).toLowerCase() : '';

            // Always accumulate whole-day totals (used for portable items daily qty enforcement)
            if (itId) dailyBookedById.set(itId, (dailyBookedById.get(itId) || 0) + q);
            if (itName) dailyBookedByName.set(itName, (dailyBookedByName.get(itName) || 0) + q);

            if (overlapsTime) {
              if (itId) overlapBookedById.set(itId, (overlapBookedById.get(itId) || 0) + q);
              if (itName) overlapBookedByName.set(itName, (overlapBookedByName.get(itName) || 0) + q);

              // Same-venue overlap conflict ONLY applies to Monitor, Projector, Extension Cord, and Generator
              if (sameVenue) {
                const matchedReq = booking.items.find(
                  (reqItem) =>
                    (isRoomOverlapCheckedItem(reqItem) || isGeneratorItem(reqItem)) &&
                    ((reqItem.id && itId && String(reqItem.id).toLowerCase() === itId) ||
                      (reqItem.name && itName && String(reqItem.name).toLowerCase() === itName))
                );
                if (matchedReq) {
                  venueOverlapConflicts.push(
                    `${matchedReq.name} is already booked at ${booking.location} during ${d.startTime}–${d.endTime} on ${booking.date}.`
                  );
                }
              }
            }
          });
        });

        if (venueOverlapConflicts.length > 0) {
          return res.status(409).json({
            ok: false,
            error: venueOverlapConflicts[0],
          });
        }

        for (const item of booking.items) {
          const reqQty = Number(item.quantity || 1);
          const idKey = String(item.id || '').toLowerCase();
          const nameKey = String(item.name || '').toLowerCase();
          const stock =
            (idKey && stockById.has(idKey) ? stockById.get(idKey) : null) ??
            (nameKey && stockByName.has(nameKey) ? stockByName.get(nameKey) : null);

          if (stock !== null) {
            const useOverlapMode = isRoomOverlapCheckedItem(item) || isGeneratorItem(item);
            const usedIdMap = useOverlapMode ? overlapBookedById : dailyBookedById;
            const usedNameMap = useOverlapMode ? overlapBookedByName : dailyBookedByName;
            const alreadyUsed = Math.max(
              idKey && usedIdMap.has(idKey) ? usedIdMap.get(idKey) : 0,
              nameKey && usedNameMap.has(nameKey) ? usedNameMap.get(nameKey) : 0
            );
            if (alreadyUsed + reqQty > stock) {
              return res.status(409).json({
                ok: false,
                error: useOverlapMode
                  ? `${item.name || 'Equipment'} has an overlapping booking during ${booking.startTime}–${booking.endTime} on ${booking.date} (${Math.max(0, stock - alreadyUsed)} of ${stock} units available).`
                  : `${item.name || 'Equipment'} daily limit reached on ${booking.date} — only ${Math.max(0, stock - alreadyUsed)} of ${stock} unit${stock === 1 ? '' : 's'} remaining for the day.`,
              });
            }
          }
        }
      } catch (stockErr) {
        console.warn('[EQUIPMENT STOCK CHECK] Skipped:', stockErr.message);
      }
    }

    // 1. Append to EquipmentBookings sheet tab (cache tab check so we don't fetch workbook metadata every time)
    try {
      const sheets = getSheets();
      const spreadsheetId = getSpreadsheetId();
      if (sheets && spreadsheetId) {
        if (!_hasEquipmentSheetTab) {
          const meta = await sheets.spreadsheets.get({ spreadsheetId });
          const hasTab = (meta.data.sheets || []).some(s => s.properties?.title === EQUIPMENT_SHEET_NAME);
          if (!hasTab) {
            await sheets.spreadsheets.batchUpdate({
              spreadsheetId,
              requestBody: {
                requests: [{ addSheet: { properties: { title: EQUIPMENT_SHEET_NAME } } }],
              },
            });
            await sheets.spreadsheets.values.update({
              spreadsheetId,
              range: `${EQUIPMENT_SHEET_NAME}!A1`,
              valueInputOption: 'RAW',
              requestBody: { values: [EQUIPMENT_HEADERS] },
            });
          }
          _hasEquipmentSheetTab = true;
        }
        await sheets.spreadsheets.values.append({
          spreadsheetId,
          range: `${EQUIPMENT_SHEET_NAME}!A:O`,
          valueInputOption: 'RAW',
          insertDataOption: 'INSERT_ROWS',
          requestBody: { values: [equipmentBookingToRow(booking)] },
        });
      }
    } catch (sheetErr) {
      _hasEquipmentSheetTab = false;
      console.error('[EQUIPMENT SHEETS] Error:', sheetErr.message);
    }

    // 2. Send Calendar Invite to Booked Person (userEmail) + Book For + Supervisor + alert to equipment team (in parallel)
    try {
      const recipients = getEquipmentBookingRecipients(booking);
      const itemsText = booking.items.map(i => `${i.name} (x${i.quantity || 1})`).join(', ');
      const icsContent = buildIcsContent({
        uid: `eq-${booking.id}`,
        date: booking.date,
        startTime: booking.startTime,
        endTime: booking.endTime,
        summary: `Equipment Booking: ${itemsText}`,
        description: `Items: ${itemsText}\\nLocation: ${booking.location || 'N/A'}\\nDepartment: ${booking.department || 'N/A'}\\nReason: ${booking.reason || 'N/A'}`,
        location: booking.location || 'SCOT Campus',
        attendees: recipients,
      });

      const transporter = getTransporter();
      const mailTasks = [];
      const bookingThreadMessageId = `<eq-booking-${String(booking.id || Date.now()).replace(/[^a-zA-Z0-9._-]/g, '')}@scot.lk>`;
      const primaryBookingSubject = `[${APP_TAG}] Equipment Booking Confirmed: ${itemsText} (${booking.date})`;

      if (recipients.length > 0) {
        mailTasks.push(
          transporter.sendMail({
            from:      `"${APP_NAME}" <${process.env.GMAIL_USER}>`,
            to:        recipients.join(', '),
            messageId: bookingThreadMessageId,
            subject:   primaryBookingSubject,
            html:      equipmentBookingHtml(booking, 'Equipment Booking Confirmed'),
            icalEvent: {
              filename: 'equipment-invitation.ics',
              method: 'request',
              content: icsContent,
            },
          })
        );
      }

      const equipmentAlerts = EQUIPMENT_ALERT_EMAILS.filter(e => !recipients.includes(e));
      if (equipmentAlerts.length > 0) {
        mailTasks.push(
          transporter.sendMail({
            from:    `"${APP_NAME}" <${process.env.GMAIL_USER}>`,
            to:      equipmentAlerts.join(', '),
            subject: `[${APP_TAG} Alert] Equipment Booked: ${itemsText} (${booking.date} ${booking.startTime}–${booking.endTime})`,
            html:    equipmentBookingHtml(booking, 'New Equipment Booking Alert'),
          }).then(() => console.log('[EQUIPMENT ALERT SENT] →', equipmentAlerts.join(', ')))
        );
      }

      // Dedicated Supervisor Escalation Email chained onto the booking thread when user skipped available equipped rooms
      const supervisorEmailClean = String(booking.supervisorEmail || '').trim().toLowerCase();
      if (
        supervisorEmailClean &&
        Array.isArray(booking.skippedAvailableRooms) &&
        booking.skippedAvailableRooms.length > 0
      ) {
        const chainCcList = recipients.filter((em) => em && em !== supervisorEmailClean);
        mailTasks.push(
          transporter.sendMail({
            from:       `"${APP_NAME}" <${process.env.GMAIL_USER}>`,
            to:         supervisorEmailClean,
            ...(chainCcList.length > 0 ? { cc: chainCcList.join(', ') } : {}),
            inReplyTo:  bookingThreadMessageId,
            references: [bookingThreadMessageId],
            subject:    `Re: ${primaryBookingSubject} — ⚠️ Supervisor Notice: Equipped Rooms Available`,
            html:       supervisorEquippedRoomsAlertHtml(booking),
          }).then(() => console.log('[SUPERVISOR EQUIPPED ROOMS ALERT SENT] →', supervisorEmailClean))
        );
      }

      const mailResults = await Promise.allSettled(mailTasks);
      mailResults.forEach((r) => {
        if (r.status === 'rejected') console.error('[EQUIPMENT EMAIL] Error:', r.reason?.message || r.reason);
      });
    } catch (emailErr) {
      console.error('[EQUIPMENT EMAIL] Error:', emailErr.message);
    }

    // 3. Wake all supporting staff phones via high-priority FCM background push (works when app is closed / screen locked)
    const eqPushItems = booking.items.map((i) => `${i.name} (x${i.quantity || 1})`).join(', ');
    const isGenPushBooking = booking.items.some((i) => isGeneratorItem(i));
    await sendStaffPushNotification({
      title: isGenPushBooking
        ? `⚡ New Generator Booking`
        : `🔧 New Equipment Request: ${eqPushItems}`,
      body: `${booking.location || (isGenPushBooking ? 'Building 1' : 'SCOT Campus')} · ${booking.date} (${booking.startTime}–${booking.endTime})${booking.reason ? ` · ${booking.reason}` : ''}`,
      data: {
        type: isGenPushBooking ? 'generator' : 'equipment',
        bookingId: booking.id,
        date: booking.date,
        tab: isGenPushBooking ? 'generator' : 'equipment',
      },
      urgent: true,
    }).catch(() => {});

    invalidateScheduleCache();
    res.json({ ok: true, message: 'Equipment booking processed successfully' });
  } catch (error) {
    console.error('[NEW EQUIPMENT BOOKING] Unexpected error:', error);
    res.status(500).json({ ok: false, error: 'Internal server error processing equipment booking' });
  }
});

app.post('/api/equipment-bookings/status', async (req, res) => {
  try {
    const booking = req.body;
    if (!booking || !booking.id || !booking.status || !booking.userEmail) {
      return res.status(400).json({ ok: false, error: 'Missing required fields for equipment status update' });
    }

    const recipients = getEquipmentBookingRecipients(booking);
    const itemsText = Array.isArray(booking.items)
      ? booking.items.map(i => `${i.name} (x${i.quantity || 1})`).join(', ')
      : (booking.itemsSummary || 'Equipment');

    await Promise.allSettled([
      (async () => {
        const transporter = getTransporter();
        const tasks = [];
        if (recipients.length > 0) {
          tasks.push(
            transporter.sendMail({
              from:    `"${APP_NAME}" <${process.env.GMAIL_USER}>`,
              to:      recipients.join(', '),
              subject: `[${APP_TAG}] Equipment Booking ${booking.status}: ${itemsText}`,
              html:    equipmentBookingHtml(booking, `Equipment Booking ${booking.status}`),
            })
          );
        }
        const equipmentAlerts = EQUIPMENT_ALERT_EMAILS.filter(e => !recipients.includes(e));
        if (equipmentAlerts.length > 0) {
          tasks.push(
            transporter.sendMail({
              from:    `"${APP_NAME}" <${process.env.GMAIL_USER}>`,
              to:      equipmentAlerts.join(', '),
              subject: `[${APP_TAG} Alert] Equipment Booking ${booking.status}: ${itemsText}`,
              html:    equipmentBookingHtml(booking, `Equipment Booking ${booking.status}`),
            }).then(() => console.log('[EQUIPMENT ALERT SENT] Status update →', equipmentAlerts.join(', ')))
          );
        }
        await Promise.all(tasks);
      })(),
      (async () => {
        const sheets = getSheets();
        const spreadsheetId = getSpreadsheetId();
        if (!sheets || !spreadsheetId) return;

        const resp = await sheets.spreadsheets.values.get({ spreadsheetId, range: `${EQUIPMENT_SHEET_NAME}!A:A` });
        const rows = resp.data.values || [];
        const rowIndex = rows.findIndex(r => r[0] === booking.id);
        if (rowIndex === -1) return;

        await sheets.spreadsheets.values.update({
          spreadsheetId,
          range: `${EQUIPMENT_SHEET_NAME}!N${rowIndex + 1}`,
          valueInputOption: 'RAW',
          requestBody: { values: [[booking.status]] },
        });
      })(),
    ]);

    await sendStaffPushNotification({
      title: `🔧 Equipment ${booking.status}: ${itemsText}`,
      body: `${booking.location || 'SCOT Campus'} · ${booking.date || ''}${booking.startTime ? ` (${booking.startTime}–${booking.endTime || ''})` : ''}`,
      data: {
        type: 'equipment',
        bookingId: booking.id,
        date: booking.date || '',
        tab: 'equipment',
      },
      urgent: booking.status === 'Cancelled' || booking.status === 'Rejected',
    }).catch(() => {});

    invalidateScheduleCache();
    res.json({ ok: true });
  } catch (error) {
    console.error('[EQUIPMENT STATUS] Error:', error);
    res.status(500).json({ ok: false, error: 'Failed to update equipment booking status' });
  }
});

// ─── Admin Equipment Catalog CRUD (Server-Side Admin SDK Fallback) ───────────
const isAuthorizedAdminEmail = async (emailRaw) => {
  const email = String(emailRaw || '').trim().toLowerCase();
  if (!email || !email.endsWith(`@${ALLOWED_DOMAIN}`)) return false;
  if (ADMIN_EMAILS.includes(email)) return true;

  if (hasFirebaseAdmin()) {
    try {
      const db = getFirestore();
      const adminSnap = await db.collection('admins').doc(email).get();
      if (adminSnap.exists) return true;
      const userSnap = await db.collection('users').where('email', '==', email).get();
      if (userSnap.docs.some((d) => d.data()?.role === 'admin')) return true;
    } catch (err) {
      console.warn('[ADMIN CHECK] Firestore lookup failed:', err.message);
    }
  }
  return false;
};

app.get('/api/equipment-catalog', async (_, res) => {
  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    if (!hasFirebaseAdmin()) {
      return res.json({ ok: true, docs: [], source: 'defaults' });
    }
    const db = getFirestore();
    const snap = await db.collection('equipment_catalog').get();
    const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    res.json({ ok: true, docs, source: 'firestore' });
  } catch (error) {
    console.error('[EQUIPMENT CATALOG LIST] Error:', error);
    res.status(500).json({ ok: false, error: 'Failed to load equipment catalog.' });
  }
});

app.post('/api/equipment-catalog/save', async (req, res) => {
  try {
    const { item, adminEmail } = req.body || {};
    const authorized = await isAuthorizedAdminEmail(adminEmail);
    if (!authorized) {
      return res.status(403).json({
        ok: false,
        error: 'Unauthorized: Admin @scot.lk account required to manage equipment catalog.',
      });
    }
    if (!item || !String(item.name || '').trim()) {
      return res.status(400).json({ ok: false, error: 'Equipment name is required.' });
    }

    const id =
      String(item.id || '').trim() ||
      String(item.name)
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') ||
      `item-${Date.now()}`;

    const cleanTags = Array.isArray(item.tags)
      ? item.tags.map((t) => String(t).trim()).filter(Boolean)
      : String(item.tags || '')
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean);

    const payload = {
      id,
      name: String(item.name).trim(),
      category: String(item.category || 'General').trim(),
      description: String(item.description || '').trim() || 'Campus facility equipment',
      maxQuantity: Math.max(1, Number(item.maxQuantity || 1)),
      tags: cleanTags.length > 0 ? cleanTags : [String(item.category || 'Equipment').trim()],
      deleted: false,
      updatedBy: String(adminEmail).trim().toLowerCase(),
      updatedAt: new Date().toISOString(),
    };

    if (hasFirebaseAdmin()) {
      const db = getFirestore();
      await db.collection('equipment_catalog').doc(id).set(payload, { merge: true });
    } else if (process.env.NODE_ENV !== 'test') {
      return res.status(503).json({
        ok: false,
        error: 'Database service unavailable: FIREBASE_SERVICE_ACCOUNT_JSON is not configured on the server.',
      });
    }

    res.json({ ok: true, persisted: true, item: payload });
  } catch (error) {
    console.error('[EQUIPMENT CATALOG SAVE] Error:', error);
    res.status(500).json({ ok: false, error: 'Failed to save equipment catalog item.' });
  }
});

app.post('/api/equipment-catalog/delete', async (req, res) => {
  try {
    const { itemId, adminEmail } = req.body || {};
    const authorized = await isAuthorizedAdminEmail(adminEmail);
    if (!authorized) {
      return res.status(403).json({
        ok: false,
        error: 'Unauthorized: Admin @scot.lk account required to remove equipment.',
      });
    }
    if (!itemId) {
      return res.status(400).json({ ok: false, error: 'Equipment itemId is required.' });
    }

    const payload = {
      id: String(itemId),
      deleted: true,
      updatedBy: String(adminEmail).trim().toLowerCase(),
      updatedAt: new Date().toISOString(),
    };

    if (hasFirebaseAdmin()) {
      const db = getFirestore();
      await db.collection('equipment_catalog').doc(String(itemId)).set(payload, { merge: true });
    } else if (process.env.NODE_ENV !== 'test') {
      return res.status(503).json({
        ok: false,
        error: 'Database service unavailable: FIREBASE_SERVICE_ACCOUNT_JSON is not configured on the server.',
      });
    }

    res.json({ ok: true, persisted: true, id: String(itemId), deleted: true });
  } catch (error) {
    console.error('[EQUIPMENT CATALOG DELETE] Error:', error);
    res.status(500).json({ ok: false, error: 'Failed to remove equipment catalog item.' });
  }
});

// ─── Admin Room Facilities & Equipment Tags CRUD (Server-Side Admin SDK Fallback) ──
const buildRoomFacilityDocId = (building, room) => {
  const bSlug = String(building || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const rSlug = String(room || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return `${bSlug}__${rSlug}`;
};

app.get('/api/room-facilities', async (_, res) => {
  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    if (!hasFirebaseAdmin()) {
      return res.json({ ok: true, docs: [], source: 'defaults' });
    }
    const db = getFirestore();
    const snap = await db.collection('room_facilities').get();
    const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    res.json({ ok: true, docs, source: 'firestore' });
  } catch (error) {
    console.error('[ROOM FACILITIES LIST] Error:', error);
    res.status(500).json({ ok: false, error: 'Failed to load room facilities.' });
  }
});

app.post('/api/room-facilities/save', async (req, res) => {
  try {
    const { building, room, config, adminEmail } = req.body || {};
    const authorized = await isAuthorizedAdminEmail(adminEmail);
    if (!authorized) {
      return res.status(403).json({
        ok: false,
        error: 'Unauthorized: Admin @scot.lk account required to update room equipment tags.',
      });
    }
    if (!building || !room || !config) {
      return res.status(400).json({ ok: false, error: 'Building, room, and config are required.' });
    }

    const id = buildRoomFacilityDocId(building, room);
    const hasMonitor = Boolean(config.hasMonitor);
    const hasProjector = Boolean(config.hasProjector);
    const expandable = Boolean(config.expandable);
    const baseCap = Math.max(1, Number(config.capacity || 1));
    const maxCap = expandable ? Math.max(baseCap, Number(config.maxCapacity || baseCap)) : baseCap;
    const rawTags = Array.isArray(config.customTags)
      ? config.customTags
      : String(config.customTags || '').split(',');
    const customTags = [...new Set(rawTags.map((t) => String(t || '').trim()).filter(Boolean))];

    const roomConfig = {
      id,
      building: String(building).trim(),
      room: String(room).trim(),
      hasMonitor,
      monitor: hasMonitor ? (String(config.monitor || '').trim() || 'Monitor 1 with HDMI') : null,
      hasProjector,
      projector: hasProjector ? (String(config.projector || '').trim() || 'Projector 1') : null,
      chromecast: Boolean(config.chromecast),
      powerExtension: Boolean(config.powerExtension),
      expandable,
      capacity: baseCap,
      maxCapacity: maxCap,
      customTags,
      reset: false,
      updatedBy: String(adminEmail).trim().toLowerCase(),
      updatedAt: new Date().toISOString(),
    };

    if (hasFirebaseAdmin()) {
      const db = getFirestore();
      await db.collection('room_facilities').doc(id).set(roomConfig, { merge: true });
    } else if (process.env.NODE_ENV !== 'test') {
      return res.status(503).json({
        ok: false,
        error: 'Database service unavailable: FIREBASE_SERVICE_ACCOUNT_JSON is not configured on the server.',
      });
    }

    res.json({ ok: true, persisted: true, roomConfig });
  } catch (error) {
    console.error('[ROOM FACILITIES SAVE] Error:', error);
    res.status(500).json({ ok: false, error: 'Failed to save room facilities.' });
  }
});

app.post('/api/room-facilities/reset', async (req, res) => {
  try {
    const { building, room, adminEmail } = req.body || {};
    const authorized = await isAuthorizedAdminEmail(adminEmail);
    if (!authorized) {
      return res.status(403).json({
        ok: false,
        error: 'Unauthorized: Admin @scot.lk account required to reset room facilities.',
      });
    }
    if (!building || !room) {
      return res.status(400).json({ ok: false, error: 'Building and room are required.' });
    }

    const id = buildRoomFacilityDocId(building, room);
    if (hasFirebaseAdmin()) {
      const db = getFirestore();
      await db.collection('room_facilities').doc(id).delete();
    } else if (process.env.NODE_ENV !== 'test') {
      return res.status(503).json({
        ok: false,
        error: 'Database service unavailable: FIREBASE_SERVICE_ACCOUNT_JSON is not configured on the server.',
      });
    }

    res.json({ ok: true, persisted: true, id, reset: true });
  } catch (error) {
    console.error('[ROOM FACILITIES RESET] Error:', error);
    res.status(500).json({ ok: false, error: 'Failed to reset room facilities.' });
  }
});

// ─── Interactive User Manual (/doc & /doc/edit) Live HTML Persistence ────────
const SITE_DOCS_COLLECTION = 'site_docs';
const USER_MANUAL_DOC_ID = 'user_manual';

app.get('/api/docs', async (_, res) => {
  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    if (!hasFirebaseAdmin()) {
      return res.json({ ok: true, customized: false, doc: null, source: 'default' });
    }
    const db = getFirestore();
    const snap = await db.collection(SITE_DOCS_COLLECTION).doc(USER_MANUAL_DOC_ID).get();
    if (!snap.exists) {
      return res.json({ ok: true, customized: false, doc: null, source: 'default' });
    }
    const data = snap.data() || {};
    if (data.reset || !data.html) {
      return res.json({ ok: true, customized: false, doc: null, source: 'default' });
    }
    res.json({
      ok: true,
      customized: true,
      source: 'firestore',
      doc: {
        id: USER_MANUAL_DOC_ID,
        title: data.title || 'SCOT Facility Management System — User Guide',
        html: data.html,
        updatedBy: data.updatedBy || '',
        updatedAt: data.updatedAt || '',
      },
    });
  } catch (error) {
    console.error('[DOCS GET] Error:', error);
    res.status(500).json({ ok: false, error: 'Failed to load documentation.' });
  }
});

app.post('/api/docs/save', async (req, res) => {
  try {
    const { title, html, adminEmail } = req.body || {};
    const authorized = await isAuthorizedAdminEmail(adminEmail);
    if (!authorized) {
      return res.status(403).json({
        ok: false,
        error: 'Unauthorized: Admin @scot.lk account required to edit documentation.',
      });
    }
    const htmlStr = String(html || '').trim();
    if (!htmlStr) {
      return res.status(400).json({ ok: false, error: 'Documentation HTML content cannot be empty.' });
    }
    if (htmlStr.length > 2_000_000) {
      return res.status(400).json({ ok: false, error: 'Documentation HTML exceeds the 2 MB size limit.' });
    }

    const payload = {
      id: USER_MANUAL_DOC_ID,
      title: String(title || 'SCOT Facility Management System — User Guide').trim().slice(0, 180),
      html: htmlStr,
      reset: false,
      updatedBy: String(adminEmail).trim().toLowerCase(),
      updatedAt: new Date().toISOString(),
    };

    if (hasFirebaseAdmin()) {
      const db = getFirestore();
      await db.collection(SITE_DOCS_COLLECTION).doc(USER_MANUAL_DOC_ID).set(payload, { merge: true });
    } else if (process.env.NODE_ENV !== 'test') {
      return res.status(503).json({
        ok: false,
        error: 'Database service unavailable: FIREBASE_SERVICE_ACCOUNT_JSON is not configured on the server.',
      });
    }

    res.json({ ok: true, persisted: true, doc: payload });
  } catch (error) {
    console.error('[DOCS SAVE] Error:', error);
    res.status(500).json({ ok: false, error: 'Failed to save documentation.' });
  }
});

app.post('/api/docs/reset', async (req, res) => {
  try {
    const { adminEmail } = req.body || {};
    const authorized = await isAuthorizedAdminEmail(adminEmail);
    if (!authorized) {
      return res.status(403).json({
        ok: false,
        error: 'Unauthorized: Admin @scot.lk account required to reset documentation.',
      });
    }

    if (hasFirebaseAdmin()) {
      const db = getFirestore();
      await db.collection(SITE_DOCS_COLLECTION).doc(USER_MANUAL_DOC_ID).delete();
    } else if (process.env.NODE_ENV !== 'test') {
      return res.status(503).json({
        ok: false,
        error: 'Database service unavailable: FIREBASE_SERVICE_ACCOUNT_JSON is not configured on the server.',
      });
    }

    res.json({ ok: true, persisted: true, reset: true });
  } catch (error) {
    console.error('[DOCS RESET] Error:', error);
    res.status(500).json({ ok: false, error: 'Failed to reset documentation.' });
  }
});

// ─── Day-Before 13:00 PM Equipment Booking Reminder Cron ─────────────────────
// Triggered daily at 13:00 Sri Lanka Time (07:30 UTC) by GitHub Actions cron.
// Sends a reminder email to ishan.madhuranga@scot.lk & disitha@scot.lk for all
// active equipment bookings scheduled for TOMORROW (or ?date=YYYY-MM-DD).
const EQUIPMENT_REMINDER_RECIPIENTS = [
  'ishan.madhuranga@scot.lk',
  'disitha@scot.lk',
];

const equipmentDayBeforeReminderHtml = (targetDate, bookingsList) => {
  const rowsHtml = bookingsList
    .map((b) => {
      const itemsText =
        b.itemsSummary ||
        (Array.isArray(b.items) ? b.items.map((i) => `${i.name} (x${i.quantity || 1})`).join(', ') : 'Equipment');
      const bookedFor = b.bookedFor || (Array.isArray(b.bookForEmails) ? b.bookForEmails.join(', ') : '') || b.userEmail || '—';
      return `
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid rgba(255,255,255,0.08);font-weight:700;color:#e2e8f0;white-space:nowrap">${escapeHtml(b.startTime || '')} – ${escapeHtml(b.endTime || '')}</td>
          <td style="padding:10px 12px;border-bottom:1px solid rgba(255,255,255,0.08);font-weight:700;color:#a5b4fc">${escapeHtml(itemsText)}</td>
          <td style="padding:10px 12px;border-bottom:1px solid rgba(255,255,255,0.08);color:#cbd5e1">${escapeHtml(b.location || 'SCOT Campus')}</td>
          <td style="padding:10px 12px;border-bottom:1px solid rgba(255,255,255,0.08);color:#6ee7b7">${escapeHtml(bookedFor)}</td>
          <td style="padding:10px 12px;border-bottom:1px solid rgba(255,255,255,0.08);color:#cbd5e1">${escapeHtml(b.reason || '—')}${b.specialRequirement ? `<br><span style="color:#fbbf24;font-size:11px">Note: ${escapeHtml(b.specialRequirement)}</span>` : ''}</td>
        </tr>`;
    })
    .join('');

  return base(`
    <h2 style="color:#e2e8f0;margin-top:0">⏰ 13:00 PM Day-Before Equipment Reminder</h2>
    <p style="color:#cbd5e1;font-size:14px;margin-top:0">
      There ${bookingsList.length === 1 ? 'is <strong>1 equipment booking</strong>' : `are <strong>${bookingsList.length} equipment bookings</strong>`} scheduled for tomorrow, <strong style="color:#a5b4fc">${escapeHtml(targetDate)}</strong>.
    </p>
    <p style="color:#94a3b8;font-size:13px;margin-top:0">
      Please prepare, test, and stage the equipment listed below ahead of each session start time.
    </p>
    <table style="width:100%;border-collapse:collapse;margin-top:14px;font-size:13px;border:1px solid rgba(255,255,255,0.1);border-radius:8px;overflow:hidden">
      <thead>
        <tr style="background:rgba(255,255,255,0.06);text-align:left">
          <th style="padding:10px 12px;color:#94a3b8;font-size:11px;text-transform:uppercase">Time</th>
          <th style="padding:10px 12px;color:#94a3b8;font-size:11px;text-transform:uppercase">Equipment</th>
          <th style="padding:10px 12px;color:#94a3b8;font-size:11px;text-transform:uppercase">Location</th>
          <th style="padding:10px 12px;color:#94a3b8;font-size:11px;text-transform:uppercase">Book For</th>
          <th style="padding:10px 12px;color:#94a3b8;font-size:11px;text-transform:uppercase">Reason / Notes</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
  `, `Tomorrow's Equipment Schedule Reminder (${targetDate})`);
};

app.get('/api/cron/equipment-reminders', async (req, res) => {
  try {
    // Compute tomorrow's date in Sri Lanka Time (UTC+5:30), or use optional ?date=YYYY-MM-DD
    const slNow = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
    const tomorrowSl = new Date(Date.UTC(slNow.getUTCFullYear(), slNow.getUTCMonth(), slNow.getUTCDate() + 1));
    const defaultTomorrowStr = tomorrowSl.toISOString().slice(0, 10);
    const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.date || ''))
      ? String(req.query.date)
      : defaultTomorrowStr;
    const forceSend = String(req.query.force || '') === '1';

    let tomorrowBookings = [];
    if (hasFirebaseAdmin()) {
      const db = getFirestore();
      const snap = await db.collection('equipment_bookings').where('date', '==', targetDate).get();
      tomorrowBookings = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((b) => b.status !== 'Cancelled' && b.status !== 'Rejected')
        .sort((a, b) => String(a.startTime || '').localeCompare(String(b.startTime || '')));

      if (tomorrowBookings.length === 0) {
        return res.json({ ok: true, targetDate, bookingsFound: 0, reminded: 0, emailSent: false });
      }

      // Deduplicate per booking unless force=1
      if (!forceSend) {
        const remSnaps = await Promise.all(
          tomorrowBookings.map((b) => db.collection('equipment_reminders').doc(b.id).get())
        );
        const unreminded = tomorrowBookings.filter((_, idx) => !remSnaps[idx]?.exists);
        if (unreminded.length === 0) {
          return res.json({
            ok: true,
            targetDate,
            bookingsFound: tomorrowBookings.length,
            reminded: 0,
            emailSent: false,
            alreadyReminded: true,
          });
        }
        tomorrowBookings = unreminded;
      }
    } else if (Array.isArray(req.body?.bookings) && req.body.bookings.length > 0) {
      tomorrowBookings = req.body.bookings;
    }

    if (tomorrowBookings.length === 0) {
      return res.json({ ok: true, targetDate, bookingsFound: 0, reminded: 0, emailSent: false });
    }

    const transporter = getTransporter();
    await transporter.sendMail({
      from: `"${APP_NAME}" <${process.env.GMAIL_USER}>`,
      to: EQUIPMENT_REMINDER_RECIPIENTS.join(', '),
      subject: `[${APP_TAG} 13:00 Reminder] ${tomorrowBookings.length} Equipment Booking${tomorrowBookings.length === 1 ? '' : 's'} Tomorrow (${targetDate})`,
      html: equipmentDayBeforeReminderHtml(targetDate, tomorrowBookings),
    });

    if (hasFirebaseAdmin()) {
      const db = getFirestore();
      const nowIso = new Date().toISOString();
      await Promise.all(
        tomorrowBookings.map((b) =>
          db
            .collection('equipment_reminders')
            .doc(b.id)
            .set(
              {
                bookingId: b.id,
                targetDate,
                notified: EQUIPMENT_REMINDER_RECIPIENTS,
                sentAt: nowIso,
              },
              { merge: true }
            )
        )
      );
    }

    console.log(
      `[EQUIPMENT 13:00 REMINDER SENT] ${tomorrowBookings.length} booking(s) for ${targetDate} → ${EQUIPMENT_REMINDER_RECIPIENTS.join(', ')}`
    );

    res.json({
      ok: true,
      targetDate,
      bookingsFound: tomorrowBookings.length,
      reminded: tomorrowBookings.length,
      notified: EQUIPMENT_REMINDER_RECIPIENTS,
      emailSent: true,
    });
  } catch (error) {
    console.error('[EQUIPMENT REMINDER CRON] Error:', error);
    res.status(500).json({ ok: false, error: 'Failed to process equipment day-before reminders.' });
  }
});

// ─── Start ───────────────────────────────────────────────────────────────────
if (process.env.NODE_ENV !== 'production' && process.env.NODE_ENV !== 'test' && !process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`\n✅ ${APP_NAME} backend running on http://localhost:${PORT}`);
    console.log(`   Gmail user  : ${process.env.GMAIL_USER}`);
    console.log(`   Sheet ID    : ${getSpreadsheetId() || '(not set)'}`);
    console.log(`   Ops alerts  : ${OPERATIONS_ALERT_EMAIL}`);
    console.log('');
  });
}

module.exports = app;
