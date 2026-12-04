// src/utils/constants.js
// Central place for all application-level constants.

export const APP_NAME = 'SCOT Facility Management System';
export const APP_SHORT_NAME = 'SCOT FMS';
export const ALLOWED_DOMAIN = 'scot.lk';
export const OPERATIONS_ALERT_EMAIL = 'dayananda@scot.lk';

export const BUILDINGS = {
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

// Detailed metadata & built-in facilities for each room (keyed by building -> room)
export const ROOM_DETAILS = {
  'Building 1 (Main)': {
    'Board Room': {
      monitor: 'Monitor 1 with HDMI',
      hasMonitor: true,
      projector: 'Projector 1',
      hasProjector: true,
      chromecast: true,
      powerExtension: true,
      capacity: 10,
      maxCapacity: 12,
      expandable: true,
    },
    'E&E Lab': {
      monitor: 'Monitor 1 with HDMI',
      hasMonitor: true,
      projector: 'Projector 2',
      hasProjector: true,
      chromecast: true,
      powerExtension: true,
      capacity: 40,
      maxCapacity: 40,
      expandable: false,
    },
    'Admission Office': {
      monitor: null,
      hasMonitor: false,
      projector: null,
      hasProjector: false,
      chromecast: false,
      powerExtension: false,
      capacity: 12,
      maxCapacity: 12,
      expandable: false,
    },
    'Classroom 101': {
      monitor: 'Monitor 1 with HDMI',
      hasMonitor: true,
      projector: 'Projector 1',
      hasProjector: true,
      chromecast: false,
      powerExtension: true,
      capacity: 24,
      maxCapacity: 24,
      expandable: false,
    },
    'Classroom 102': {
      monitor: 'Monitor 1 with HDMI',
      hasMonitor: true,
      projector: 'Projector 1',
      hasProjector: true,
      chromecast: false,
      powerExtension: true,
      capacity: 24,
      maxCapacity: 24,
      expandable: false,
    },
    'Classroom 103': {
      monitor: 'Monitor 1 with HDMI',
      hasMonitor: true,
      projector: 'Projector 1',
      hasProjector: true,
      chromecast: false,
      powerExtension: true,
      capacity: 24,
      maxCapacity: 24,
      expandable: false,
    },
    'Computer Lab': {
      monitor: 'Monitor 1 with HDMI',
      hasMonitor: true,
      projector: 'Projector 1',
      hasProjector: true,
      chromecast: false,
      powerExtension: true,
      capacity: 20,
      maxCapacity: 24,
      expandable: true,
    },
    'Admin Room': {
      monitor: null,
      hasMonitor: false,
      projector: null,
      hasProjector: false,
      chromecast: false,
      powerExtension: true,
      capacity: 1,
      maxCapacity: 1,
      expandable: false,
    },
    'ME Lab': {
      monitor: 'Monitor 1 with HDMI',
      hasMonitor: true,
      projector: 'Projector 1',
      hasProjector: true,
      chromecast: true,
      powerExtension: true,
      capacity: 20,
      maxCapacity: 24,
      expandable: true,
    },
  },
  'Building 2 (New)': {
    'Library': {
      monitor: null,
      hasMonitor: false,
      projector: null,
      hasProjector: false,
      chromecast: false,
      powerExtension: true,
      capacity: 24,
      maxCapacity: 32,
      expandable: true,
    },
    'Classroom 101': {
      monitor: 'Monitor 1 with HDMI',
      hasMonitor: true,
      projector: 'Projector 1',
      hasProjector: true,
      chromecast: false,
      powerExtension: true,
      capacity: 24,
      maxCapacity: 24,
      expandable: false,
    },
    'Classroom 102': {
      monitor: 'Monitor 1 with HDMI',
      hasMonitor: true,
      projector: 'Projector 1',
      hasProjector: true,
      chromecast: false,
      powerExtension: true,
      capacity: 24,
      maxCapacity: 24,
      expandable: false,
    },
    'Classroom 201': {
      monitor: 'Monitor 1 with HDMI',
      hasMonitor: true,
      projector: 'Projector 1',
      hasProjector: true,
      chromecast: false,
      powerExtension: true,
      capacity: 24,
      maxCapacity: 24,
      expandable: false,
    },
    'Classroom 202': {
      monitor: 'Monitor 1 with HDMI',
      hasMonitor: true,
      projector: 'Projector 1',
      hasProjector: true,
      chromecast: false,
      powerExtension: true,
      capacity: 24,
      maxCapacity: 24,
      expandable: false,
    },
    'Classroom 301': {
      monitor: 'Monitor 1 with HDMI',
      hasMonitor: true,
      projector: 'Projector 1',
      hasProjector: true,
      chromecast: false,
      powerExtension: true,
      capacity: 24,
      maxCapacity: 24,
      expandable: false,
    },
  },
};

export const getRoomDetails = (building, room) => {
  if (!room) return null;
  if (building && ROOM_DETAILS[building]?.[room]) {
    return ROOM_DETAILS[building][room];
  }
  // Fallback match by normalized building name or room name
  const normB = (building || '').replace(/ \(.+\)/, '').trim().toLowerCase();
  for (const [bKey, roomsMap] of Object.entries(ROOM_DETAILS)) {
    if (!normB || bKey.toLowerCase().startsWith(normB)) {
      if (roomsMap[room]) return roomsMap[room];
    }
  }
  for (const roomsMap of Object.values(ROOM_DETAILS)) {
    if (roomsMap[room]) return roomsMap[room];
  }
  return {
    monitor: null,
    hasMonitor: false,
    projector: null,
    hasProjector: false,
    chromecast: false,
    powerExtension: false,
    capacity: 24,
    maxCapacity: 24,
    expandable: false,
  };
};

/**
 * Parse a Venue / Location dropdown value like "Building 1 - Classroom 101"
 * into { building, room, details } if it matches a known classroom in BUILDINGS.
 */
export const parseVenueRoom = (locationOption) => {
  if (!locationOption || locationOption === 'Other') return null;
  const sepIdx = locationOption.indexOf(' - ');
  if (sepIdx === -1) return null;

  const buildingPart = locationOption.slice(0, sepIdx).trim();
  const roomPart = locationOption.slice(sepIdx + 3).trim();
  if (!buildingPart || !roomPart) return null;

  const matchedBuildingKey = Object.keys(BUILDINGS).find(
    (bKey) => bKey === buildingPart || bKey.replace(/ \(.+\)/, '').trim().toLowerCase() === buildingPart.toLowerCase()
  );
  if (!matchedBuildingKey) return null;

  const matchedRoom = BUILDINGS[matchedBuildingKey].find(
    (r) => r.toLowerCase() === roomPart.toLowerCase()
  );
  if (!matchedRoom) return null;

  return {
    building: matchedBuildingKey,
    buildingShort: matchedBuildingKey.replace(/ \(.+\)/, '').trim(),
    room: matchedRoom,
    details: getRoomDetails(matchedBuildingKey, matchedRoom),
  };
};

/**
 * Returns true ONLY for room-linked built-in equipment (Monitor, Projector, Extension Cord)
 * that requires room-booking overlap checks, time-slot conflict checks, and equipped-room suggestions.
 */
export const isRoomOverlapCheckedEquipment = (item) => {
  if (!item) return false;
  if (item.roomOverlapChecked === true) return true;
  const key = `${item.id || ''} ${item.name || ''}`.toLowerCase();
  return (
    key.includes('monitor') ||
    key.includes('projector') ||
    key.includes('extension')
  );
};

export const filterRoomOverlapCheckedItems = (items = []) =>
  Array.isArray(items) ? items.filter(isRoomOverlapCheckedEquipment) : [];

export const hasRoomOverlapCheckedItems = (items = []) =>
  filterRoomOverlapCheckedItems(items).length > 0;

const isGeneratorItem = (item) => {
  const id = String(item?.id || '').trim().toLowerCase();
  const name = String(item?.name || '').trim().toLowerCase();
  return id === 'generator' || name === 'generator';
};

const normalizeBuildingShort = (b) =>
  String(b || '').replace(/\s*\(.+\)/, '').trim().toLowerCase();

const resolveRoomDetailsFromMap = (building, room, roomFacilities = null) => {
  if (roomFacilities && building && roomFacilities[building]?.[room]) {
    return roomFacilities[building][room];
  }
  if (roomFacilities && room) {
    const normB = normalizeBuildingShort(building);
    for (const [bKey, roomsMap] of Object.entries(roomFacilities)) {
      if (!normB || normalizeBuildingShort(bKey) === normB) {
        if (roomsMap?.[room]) return roomsMap[room];
      }
    }
  }
  return getRoomDetails(building, room);
};

/**
 * Match a catalog equipment item against a classroom's built-in flags and custom tags.
 * Returns the matched built-in label string or null.
 */
export const matchEquipmentItemToRoomDetails = (item, details) => {
  if (!item || !details) return null;
  const key = `${item.id || ''} ${item.name || ''}`.toLowerCase();
  const nameClean = String(item.name || '').trim().toLowerCase();

  if (key.includes('projector') && details.hasProjector) {
    return details.projector || 'Projector';
  }
  if (key.includes('extension') && details.powerExtension) {
    return 'Power Extension Cable';
  }
  if (key.includes('monitor') && details.hasMonitor) {
    return details.monitor || 'Monitor with HDMI';
  }
  if (key.includes('chromecast') && details.chromecast) {
    return 'Chromecast';
  }

  // Also check live admin-managed custom tags on the room
  const customTags = Array.isArray(details.customTags) ? details.customTags : [];
  if (nameClean.length >= 3 && customTags.length > 0) {
    const matchedTag = customTags.find((tag) => {
      const t = String(tag || '').trim().toLowerCase();
      return t && (t === nameClean || t.includes(nameClean) || nameClean.includes(t));
    });
    if (matchedTag) return matchedTag;
  }

  return null;
};

/**
 * Return all campus rooms that currently have the given equipment item as a built-in/custom room tag.
 */
export const findRoomsWithEquipmentItem = (item, roomFacilities = null) => {
  if (!item) return [];
  const matches = [];
  Object.entries(BUILDINGS).forEach(([buildingFull, rooms]) => {
    const bShort = buildingFull.replace(/\s*\(.+\)/, '').trim();
    rooms.forEach((room) => {
      const details = resolveRoomDetailsFromMap(buildingFull, room, roomFacilities);
      const builtInLabel = matchEquipmentItemToRoomDetails(item, details);
      if (builtInLabel) {
        matches.push({
          building: buildingFull,
          buildingShort: bShort,
          room,
          venueLabel: `${bShort} - ${room}`,
          builtInLabel,
        });
      }
    });
  });
  return matches;
};

/**
 * Detect selected room-checked equipment items (Monitor, Projector, Extension Cord)
 * that are already built into the chosen classroom.
 * Returns an array of { itemId, itemName, quantity, builtInLabel, room, buildingShort }.
 */
export const findRoomEquipmentOverlaps = (locationOption, selectedItems = [], roomFacilities = null) => {
  const venue = parseVenueRoom(locationOption);
  const checkedItems = filterRoomOverlapCheckedItems(selectedItems);
  if (!venue || checkedItems.length === 0) {
    return [];
  }

  const details = resolveRoomDetailsFromMap(venue.building, venue.room, roomFacilities) || venue.details;
  if (!details) return [];

  const { room, buildingShort } = venue;
  const overlaps = [];

  checkedItems.forEach((item) => {
    const builtInLabel = matchEquipmentItemToRoomDetails(item, details);
    if (builtInLabel) {
      overlaps.push({
        itemId: item.id || item.name,
        itemName: item.name,
        quantity: Number(item.quantity || 1),
        builtInLabel,
        room,
        buildingShort,
      });
    }
  });

  return overlaps;
};

const timeToMin = (hhmm) => {
  if (!hhmm || typeof hhmm !== 'string' || !hhmm.includes(':')) return null;
  const [h, m] = hhmm.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
};

const minToTime = (mins) => {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

const doTimesOverlap = (s1, e1, s2, e2) => {
  const a1 = timeToMin(s1);
  const b1 = timeToMin(e1);
  const a2 = timeToMin(s2);
  const b2 = timeToMin(e2);
  if (a1 === null || b1 === null || a2 === null || b2 === null) return true;
  return a1 < b2 && b1 > a2;
};

/**
 * Compute free 08:00–18:00 time windows for a room on a date given its active bookings.
 */
const computeFreeTimeSlots = (roomDayBookings = [], dayStart = '08:00', dayEnd = '18:00') => {
  const startMin = timeToMin(dayStart);
  const endMin = timeToMin(dayEnd);
  const busy = (roomDayBookings || [])
    .map((b) => [timeToMin(b.startTime), timeToMin(b.endTime)])
    .filter(([s, e]) => s !== null && e !== null && e > s)
    .map(([s, e]) => [Math.max(startMin, s), Math.min(endMin, e)])
    .filter(([s, e]) => e > s)
    .sort((a, b) => a[0] - b[0]);

  // Merge overlapping/adjacent busy intervals
  const merged = [];
  busy.forEach(([s, e]) => {
    if (!merged.length || s > merged[merged.length - 1][1]) {
      merged.push([s, e]);
    } else {
      merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], e);
    }
  });

  const free = [];
  let cursor = startMin;
  merged.forEach(([s, e]) => {
    if (s - cursor >= 30) {
      free.push(`${minToTime(cursor)} – ${minToTime(s)}`);
    }
    cursor = Math.max(cursor, e);
  });
  if (endMin - cursor >= 30) {
    free.push(`${minToTime(cursor)} – ${minToTime(endMin)}`);
  }
  return free;
};

/**
 * Find all campus rooms that ALREADY HAVE one or more of the user's selected
 * room-checked equipment (Monitor, Projector, Extension Cord) built in,
 * along with their real-time availability & free time slots on `date`.
 */
export const findAvailableEquippedRooms = ({
  selectedItems = [],
  date = '',
  startTime = '',
  endTime = '',
  roomBookings = [],
  excludeVenueOption = '',
  roomFacilities = null,
} = {}) => {
  const checkedItems = filterRoomOverlapCheckedItems(selectedItems);
  if (checkedItems.length === 0 || !date) {
    return [];
  }

  const excludedVenue = parseVenueRoom(excludeVenueOption);

  // Exclude items that the currently selected classroom ALREADY has built in,
  // so suggestions target only requested equipment missing from the chosen location.
  const builtInAtSelectedIds = new Set(
    excludedVenue
      ? findRoomEquipmentOverlaps(excludeVenueOption, checkedItems, roomFacilities).map((o) => o.itemId)
      : []
  );
  const missingSelectedItems = checkedItems.filter(
    (it) => !builtInAtSelectedIds.has(it.id || it.name)
  );
  if (missingSelectedItems.length === 0) {
    return [];
  }

  const activeDayRoomBookings = (roomBookings || []).filter(
    (b) =>
      b &&
      b.date === date &&
      b.status !== BOOKING_STATUS.CANCELLED &&
      b.status !== BOOKING_STATUS.REJECTED
  );

  const suggestions = [];

  Object.entries(BUILDINGS).forEach(([buildingFull, roomList]) => {
    const bShort = buildingFull.replace(/\s*\(.+\)/, '').trim();
    const bNorm = bShort.toLowerCase();

    roomList.forEach((room) => {
      if (
        excludedVenue &&
        excludedVenue.room.toLowerCase() === room.toLowerCase() &&
        excludedVenue.buildingShort.toLowerCase() === bNorm
      ) {
        return;
      }

      const venueLabel = `${bShort} - ${room}`;
      const matchedItems = findRoomEquipmentOverlaps(venueLabel, missingSelectedItems, roomFacilities);
      if (matchedItems.length === 0) return;

      const roomDayBookings = activeDayRoomBookings.filter(
        (b) =>
          normalizeBuildingShort(b.building) === bNorm &&
          String(b.room || '').trim().toLowerCase() === room.toLowerCase()
      );

      const freeSlots = computeFreeTimeSlots(roomDayBookings);
      if (freeSlots.length === 0) return; // Fully booked all day

      const hasRequestedWindow = Boolean(startTime && endTime && endTime > startTime);
      const isFreeForRequestedSlot = hasRequestedWindow
        ? !roomDayBookings.some((b) => doTimesOverlap(startTime, endTime, b.startTime, b.endTime))
        : true;

      const details = resolveRoomDetailsFromMap(buildingFull, room, roomFacilities);
      suggestions.push({
        building: buildingFull,
        buildingShort: bShort,
        room,
        venueLabel,
        capacity: details?.capacity || 24,
        maxCapacity: details?.maxCapacity || details?.capacity || 24,
        expandable: Boolean(details?.expandable),
        matchedItems,
        matchedSummary: matchedItems.map((m) => `${m.itemName} (${m.builtInLabel})`).join(', '),
        isFreeForRequestedSlot,
        freeSlots,
      });
    });
  });

  // Sort: rooms free during the exact requested time slot FIRST, then most matched equipment
  return suggestions.sort((a, b) => {
    if (a.isFreeForRequestedSlot !== b.isFreeForRequestedSlot) {
      return a.isFreeForRequestedSlot ? -1 : 1;
    }
    if (b.matchedItems.length !== a.matchedItems.length) {
      return b.matchedItems.length - a.matchedItems.length;
    }
    return a.venueLabel.localeCompare(b.venueLabel);
  });
};

/**
 * Prevent overlapping equipment bookings by date, time, item stock, and venue
 * ONLY for room-checked equipment (Monitor, Projector, Extension Cord) and Generator.
 * Portable items (Camera, Tripod, PA / Sound System, Portable Whiteboard, etc.)
 * are booked freely without time/venue overlap interference (enforced by daily stock limit only).
 */
export const findEquipmentTimeOverlaps = ({
  items = [],
  date = '',
  startTime = '',
  endTime = '',
  location = '',
  existingBookings = [],
  catalogItems = [],
  ignoreBookingId = null,
} = {}) => {
  const overlapCheckedItems = (items || []).filter(
    (it) => isRoomOverlapCheckedEquipment(it) || isGeneratorItem(it)
  );
  if (!date || !startTime || !endTime || endTime <= startTime || overlapCheckedItems.length === 0) {
    return [];
  }

  const activeOverlapping = (existingBookings || []).filter((b) => {
    if (!b || b.date !== date) return false;
    if (ignoreBookingId && b.id === ignoreBookingId) return false;
    if (b.status === BOOKING_STATUS.CANCELLED || b.status === BOOKING_STATUS.REJECTED) return false;
    return doTimesOverlap(startTime, endTime, b.startTime, b.endTime);
  });

  if (activeOverlapping.length === 0) return [];

  const normLoc = String(location || '').trim().toLowerCase();
  const conflicts = [];

  overlapCheckedItems.forEach((sel) => {
    const reqQty = Math.max(1, Number(sel.quantity || 1));
    const selId = String(sel.id || '').toLowerCase();
    const selName = String(sel.name || '').toLowerCase();

    const catalogMatch = (catalogItems || []).find(
      (c) =>
        (selId && String(c.id || '').toLowerCase() === selId) ||
        (selName && String(c.name || '').toLowerCase() === selName)
    );
    const totalStock = Math.max(1, Number(catalogMatch?.maxQuantity ?? catalogMatch?.totalQty ?? 1));

    let overlappingUsed = 0;
    const conflictingSlots = [];
    let sameVenueConflict = null;

    activeOverlapping.forEach((b) => {
      const matchedLine = (b.items || []).find(
        (it) =>
          (selId && String(it.id || '').toLowerCase() === selId) ||
          (selName && String(it.name || '').toLowerCase() === selName)
      );
      if (!matchedLine) return;

      const qty = Math.max(1, Number(matchedLine.quantity || 1));
      overlappingUsed += qty;
      const slotDesc = `${b.startTime || '?'}–${b.endTime || '?'}${b.location ? ` (${b.location})` : ''}`;
      conflictingSlots.push(slotDesc);

      if (normLoc && String(b.location || '').trim().toLowerCase() === normLoc) {
        sameVenueConflict = slotDesc;
      }
    });

    const remainingInSlot = Math.max(0, totalStock - overlappingUsed);

    if (overlappingUsed + reqQty > totalStock) {
      conflicts.push(
        `${sel.name}: Time slot overlap (${startTime}–${endTime}) — only ${remainingInSlot} of ${totalStock} unit${totalStock === 1 ? '' : 's'} available. Conflicting booking: ${conflictingSlots.join(', ')}.`
      );
    } else if (sameVenueConflict) {
      conflicts.push(
        `${sel.name}: Already booked for ${location} during an overlapping time (${sameVenueConflict}). Please choose a different time slot or venue.`
      );
    }
  });

  return conflicts;
};

/**
 * Detect if the campus classroom/location chosen for a room-checked equipment booking
 * (Monitor, Projector, Extension Cord) is ALREADY booked in `bookings` during an overlapping time window.
 * When `items` is provided and contains ONLY portable items (no Monitor/Projector/Extension Cord),
 * returns [] so users can freely assign portable gear to their own booked room.
 */
export const findRoomBookingTimeConflicts = ({
  locationOption = '',
  location = '',
  date = '',
  startTime = '',
  endTime = '',
  roomBookings = [],
  items = null,
  currentUserId = '',
  currentUserEmail = '',
} = {}) => {
  if (Array.isArray(items) && items.length > 0 && !hasRoomOverlapCheckedItems(items)) {
    return [];
  }
  const venue = parseVenueRoom(locationOption || location);
  if (!venue || !date || !startTime || !endTime || endTime <= startTime || !Array.isArray(roomBookings)) {
    return [];
  }

  const targetRoom = venue.room.toLowerCase();
  const targetBldg = venue.buildingShort.toLowerCase();
  const myUid = String(currentUserId || '').trim();
  const myEmail = String(currentUserEmail || '').trim().toLowerCase();

  return roomBookings
    .filter((b) => {
      if (!b || b.date !== date) return false;
      if (b.status === BOOKING_STATUS.CANCELLED || b.status === BOOKING_STATUS.REJECTED) {
        return false;
      }
      if (!b.startTime || !b.endTime) return false;
      if (String(b.room || '').trim().toLowerCase() !== targetRoom) return false;
      if (b.building && normalizeBuildingShort(b.building) !== targetBldg) return false;
      if (!doTimesOverlap(startTime, endTime, b.startTime, b.endTime)) return false;

      // Do NOT block a user from requesting equipment for their OWN booked classroom
      // (their request still goes through equipped-room suggestions / duplicate-equipment checks).
      const isOwnBooking =
        (myUid && b.userId && b.userId === myUid) ||
        (myEmail && String(b.userEmail || '').trim().toLowerCase() === myEmail) ||
        (myEmail &&
          Array.isArray(b.bookForEmails) &&
          b.bookForEmails.some((e) => String(e).trim().toLowerCase() === myEmail));
      if (isOwnBooking) return false;

      return true;
    })
    .map((b) => ({
      id: b.id,
      room: b.room,
      building: b.building || venue.building,
      buildingShort: venue.buildingShort,
      date: b.date,
      startTime: b.startTime,
      endTime: b.endTime,
      bookedByEmail: b.userEmail || b.bookedFor || 'SCOT Staff',
      bookedFor: b.bookedFor || b.inPersonLecturers || b.userEmail || 'SCOT Staff',
      department: b.department || '',
      reason: b.reason || 'Scheduled Session',
    }))
    .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
};

export const DEPARTMENTS = [
  'Admin Department',
  'HR Department',
  'Marketing Department',
  'Registrar Office',
  'Admission Office',
  'Finance Department',
  'Digital Infrastructure Department',
  'R & D Department',
  'C-Suite',
  'Library',
  'C&C Department',
  'E&E Department',
  'ME Department',
  'SoBM Department',
];

export const BOOKING_REASONS = [
  'Class Conduction',
  'Lecture Conduction',
  'Exam Conduction',
  'Clearance',
  'Other',
];

export const SUPERVISOR_EMAILS = [
  'duminda@scot.lk',
  'shanaka@scot.lk',
  'shamila@scot.lk',
  'nimantha@scot.lk',
  'niroshan@scot.lk',
  'disitha@scot.lk',
  'prbash@scot.lk',
  'yohan@scot.lk',
  'ishan.madhuranga@scot.lk',
  'sheran@scot.lk',
];

/**
 * Returns true when the selected equipment list consists solely of the campus Generator.
 */
export const isGeneratorOnlyItems = (items = []) =>
  Array.isArray(items) &&
  items.length > 0 &&
  items.every((item) => {
    const id = String(item?.id || '').trim().toLowerCase();
    const name = String(item?.name || '').trim().toLowerCase();
    return id === 'generator' || name === 'generator';
  });

// Equipment catalog for Book Equipment tab (synced with Book Room equipment tags)
export const EQUIPMENT_ITEMS = [
  {
    id: 'monitor',
    name: 'Monitor',
    category: 'AV Equipment',
    description: 'External HDMI display monitor for classrooms, labs, and presentations',
    maxQuantity: 4,
    tags: ['HDMI Display', 'Room-Linked'],
    roomOverlapChecked: true,
  },
  {
    id: 'projector',
    name: 'Projector',
    category: 'AV Equipment',
    description: 'Portable HD multimedia projector with HDMI & VGA support',
    maxQuantity: 4,
    tags: ['HDMI', 'Portable'],
    roomOverlapChecked: true,
  },
  {
    id: 'extension-cord',
    name: 'Extension Cord',
    category: 'Power',
    description: 'Heavy-duty multi-socket power extension cable',
    maxQuantity: 10,
    tags: ['Multi-Socket', 'Power'],
    roomOverlapChecked: true,
  },
  {
    id: 'camera',
    name: 'Camera',
    category: 'Media',
    description: 'DSLR / Video recording camera kit for events and lectures',
    maxQuantity: 2,
    tags: ['HD Video', 'Photography'],
  },
  {
    id: 'tripod',
    name: 'Tripod',
    category: 'Media',
    description: 'Adjustable height tripod stand for camera or phone mount',
    maxQuantity: 2,
    tags: ['Camera Mount', 'Adjustable'],
  },
  {
    id: 'pa-system',
    name: 'PA / Sound System',
    category: 'Audio',
    description: 'Portable speaker system with amplifier for auditoriums & events',
    maxQuantity: 1,
    tags: ['Audio', 'Bluetooth / Aux'],
  },
  {
    id: 'portable-whiteboard',
    name: 'Portable Whiteboard',
    category: 'Classroom',
    description: 'Freestanding mobile whiteboard with markers and duster',
    maxQuantity: 1,
    tags: ['Stand Included', 'Markers'],
  },
  {
    id: 'chromecast',
    name: 'Chromecast',
    category: 'AV Equipment',
    description: 'Wireless screen casting device for classroom displays and projectors',
    maxQuantity: 2,
    tags: ['Wireless Cast', 'HDMI'],
  },
  {
    id: 'wireless-mic',
    name: 'Wireless Microphone',
    category: 'Audio',
    description: 'Handheld / lapel wireless microphone set',
    maxQuantity: 4,
    tags: ['Audio', 'Wireless'],
  },
  {
    id: 'hdmi-cable',
    name: 'HDMI / VGA Cable Kit',
    category: 'Accessories',
    description: 'HDMI, USB-C to HDMI, and VGA display adapters & cables',
    maxQuantity: 6,
    tags: ['Adapters', 'Display'],
  },
  {
    id: 'generator',
    name: 'Generator',
    category: 'Power',
    description: 'Backup power generator for exams, events, and critical sessions',
    maxQuantity: 1,
    tags: ['Heavy Equipment', 'Backup Power'],
  },
];

// Vibrant preset colors for different rooms
export const ROOM_COLORS = [
  'bg-blue-500/80 border-blue-400 text-white shadow-lg shadow-blue-500/20 backdrop-blur-md hover:bg-blue-500',
  'bg-emerald-500/80 border-emerald-400 text-white shadow-lg shadow-emerald-500/20 backdrop-blur-md hover:bg-emerald-500',
  'bg-violet-500/80 border-violet-400 text-white shadow-lg shadow-violet-500/20 backdrop-blur-md hover:bg-violet-500',
  'bg-rose-500/80 border-rose-400 text-white shadow-lg shadow-rose-500/20 backdrop-blur-md hover:bg-rose-500',
  'bg-amber-500/80 border-amber-400 text-white shadow-lg shadow-amber-500/20 backdrop-blur-md hover:bg-amber-500',
  'bg-cyan-500/80 border-cyan-400 text-white shadow-lg shadow-cyan-500/20 backdrop-blur-md hover:bg-cyan-500',
  'bg-fuchsia-500/80 border-fuchsia-400 text-white shadow-lg shadow-fuchsia-500/20 backdrop-blur-md hover:bg-fuchsia-500',
  'bg-teal-500/80 border-teal-400 text-white shadow-lg shadow-teal-500/20 backdrop-blur-md hover:bg-teal-500',
  'bg-indigo-500/80 border-indigo-400 text-white shadow-lg shadow-indigo-500/20 backdrop-blur-md hover:bg-indigo-500',
  'bg-orange-500/80 border-orange-400 text-white shadow-lg shadow-orange-500/20 backdrop-blur-md hover:bg-orange-500',
  'bg-sky-500/80 border-sky-400 text-white shadow-lg shadow-sky-500/20 backdrop-blur-md hover:bg-sky-500',
  'bg-lime-500/80 border-lime-400 text-white shadow-lg shadow-lime-500/20 backdrop-blur-md hover:bg-lime-500',
  'bg-pink-500/80 border-pink-400 text-white shadow-lg shadow-pink-500/20 backdrop-blur-md hover:bg-pink-500',
  'bg-purple-500/80 border-purple-400 text-white shadow-lg shadow-purple-500/20 backdrop-blur-md hover:bg-purple-500',
  'bg-red-500/80 border-red-400 text-white shadow-lg shadow-red-500/20 backdrop-blur-md hover:bg-red-500',
];

// Helper to get consistent room color class
export const getRoomColorClass = (building, room) => {
  let index = 0;
  for (const [bName, rooms] of Object.entries(BUILDINGS)) {
    for (const rName of rooms) {
      if (bName === building && rName === room) {
        return ROOM_COLORS[index % ROOM_COLORS.length];
      }
      index++;
    }
  }
  return ROOM_COLORS[0];
};

export const BOOKING_STATUS = {
  PENDING: 'Pending',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
};

// Hardcoded admin emails (fallback — primary source is Firestore /admins collection)
export const ADMIN_EMAILS_FALLBACK = [
  'admin@scot.lk',
  'it@scot.lk',
  'disitha@scot.lk',
  'shanaka@scot.lk',
  'duminda@scot.lk',
  'shamila@scot.lk',
  'nimantha@scot.lk',
  'menura@scot.lk',
];

export const TIME_SLOTS = (() => {
  const slots = [];
  for (let h = 7; h <= 20; h++) {
    for (const m of [0, 30]) {
      const hStr = String(h).padStart(2, '0');
      const mStr = String(m).padStart(2, '0');
      slots.push(`${hStr}:${mStr}`);
    }
  }
  return slots;
})();

export const MAX_SEATS = 200;
export const MIN_SEATS = 1;

// Backward-compatible flat capacity lookup (max capacity per room)
export const ROOM_CAPACITY = {
  'Board Room':       12,
  'ME Lab':           24,
  'Mechatronics Lab': 24,
  'E&E Lab':          40,
  'Admin Room':       1,
  'Admission Office': 12,
  'Computer Lab':     24,
  'Classroom 101':    24,
  'Classroom 102':    24,
  'Classroom 103':    24,
  'Library':          32,
  'Classroom 201':    24,
  'Classroom 202':    24,
  'Classroom 301':    24,
};
