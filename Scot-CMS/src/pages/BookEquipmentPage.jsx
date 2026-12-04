// src/pages/BookEquipmentPage.jsx
// Equipment Booking Portal: 3-day advance constraint, item catalog with quantities,
// real-time equipment booking summary, and clean equipment bookings list.

import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  WrenchScrewdriverIcon,
  CalendarDaysIcon,
  ClockIcon,
  MapPinIcon,
  EnvelopeIcon,
  CubeIcon,
  TrashIcon,
  MagnifyingGlassIcon,
  SparklesIcon,
  BoltIcon,
  ExclamationTriangleIcon,
  BuildingOffice2Icon,
  CheckCircleIcon,
  ArrowRightIcon,
} from '@heroicons/react/24/outline';
import { getEquipmentVisual, EquipmentChip } from '../components/booking/EquipmentIcons';

import {
  BUILDINGS,
  TIME_SLOTS,
  DEPARTMENTS,
  BOOKING_REASONS,
  SUPERVISOR_EMAILS,
  ALLOWED_DOMAIN,
  BOOKING_STATUS,
  parseVenueRoom,
  findRoomEquipmentOverlaps,
  findAvailableEquippedRooms,
  findEquipmentTimeOverlaps,
  findRoomBookingTimeConflicts,
  findRoomsWithEquipmentItem,
  isRoomOverlapCheckedEquipment,
  hasRoomOverlapCheckedItems,
  isGeneratorOnlyItems,
} from '../utils/constants';
import { slugifyEquipmentId } from '../services/equipmentCatalogService';
import {
  getMinEquipmentBookingDate,
  isBeforeMinEquipmentBookingDate,
  formatDate,
  todayStr,
} from '../utils/dateHelpers';
import { validateDomain, validateEquipmentBooking } from '../utils/validators';
import { useAuth } from '../store/AuthContext';
import { useAllBookings } from '../hooks/useBookings';
import { useAllEquipmentBookings } from '../hooks/useEquipmentBookings';
import { useEquipmentCatalog } from '../hooks/useEquipmentCatalog';
import { useRoomFacilities } from '../hooks/useRoomFacilities';
import {
  createEquipmentBooking,
  updateEquipmentBookingStatus,
  deleteEquipmentBooking,
} from '../services/equipmentBookingService';
import {
  sendNewEquipmentBookingEmail,
  sendEquipmentStatusUpdateEmail,
} from '../services/emailService';
import Badge from '../components/common/Badge';
import Spinner from '../components/common/Spinner';
import EmptyState from '../components/common/EmptyState';
import ConfirmDialog from '../components/common/ConfirmDialog';
import Modal from '../components/common/Modal';

const STEPS = ['Select Equipment', 'Booking Details', 'Review & Confirm'];

const ErrorMsg = ({ msg }) =>
  msg ? <p className="text-xs text-red-400 mt-1 animate-fade-in">{msg}</p> : null;

const toDateInputStr = (dateObj) => {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const BookEquipmentPage = () => {
  const { user, isAdmin } = useAuth();
  const navigate = useNavigate();
  const canSeeAll = isAdmin || sessionStorage.getItem('scot_admin_auth') === 'true';

  const { bookings: allBookings, loading: bookingsLoading } = useAllEquipmentBookings();
  const { bookings: allRoomBookings } = useAllBookings();
  const { items: rawCatalogItems } = useEquipmentCatalog();
  const { facilities: roomFacilities, getDetails: getLiveRoomDetails } = useRoomFacilities();

  // Connect Book Room live equipment tags with Book Equipment catalog so any custom room tag
  // added on a classroom also appears as a selectable item here.
  const catalogItems = useMemo(() => {
    const existingIds = new Set();
    const existingNames = new Set();
    const list = (rawCatalogItems || []).map((item) => {
      if (item.id) existingIds.add(String(item.id).toLowerCase());
      if (item.name) existingNames.add(String(item.name).trim().toLowerCase());
      return item;
    });

    const roomTagExtras = [];
    Object.values(roomFacilities || {}).forEach((roomsMap) => {
      Object.values(roomsMap || {}).forEach((details) => {
        (details?.customTags || []).forEach((tag) => {
          const clean = String(tag || '').trim();
          if (!clean) return;
          const nameKey = clean.toLowerCase();
          const slug = slugifyEquipmentId(clean);
          if (existingNames.has(nameKey) || existingIds.has(slug)) return;
          existingNames.add(nameKey);
          existingIds.add(slug);
          roomTagExtras.push({
            id: slug,
            name: clean,
            category: 'Room Equipment',
            description: 'Synced from Book Room classroom equipment tags',
            maxQuantity: 1,
            tags: ['Room Tag', 'Synced'],
            fromRoomTag: true,
          });
        });
      });
    });

    return [...list, ...roomTagExtras];
  }, [rawCatalogItems, roomFacilities]);

  // Live map of how many campus rooms include each catalog item as a built-in/custom room tag
  const roomsByCatalogItemId = useMemo(() => {
    const map = {};
    catalogItems.forEach((item) => {
      map[item.id] = findRoomsWithEquipmentItem(item, roomFacilities);
    });
    return map;
  }, [catalogItems, roomFacilities]);

  const [activeTab, setActiveTab] = useState('book'); // 'book' | 'list'
  const [step, setStep] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState({});
  const [newEmail, setNewEmail] = useState('');
  const [emailInputError, setEmailInputError] = useState('');

  // Filters for Equipment Catalog & Bookings List tab
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [search, setSearch] = useState('');
  const [filterItem, setFilterItem] = useState('All');
  const [toCancel, setToCancel] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  const [duplicateModalOpen, setDuplicateModalOpen] = useState(false);
  const [duplicateModalError, setDuplicateModalError] = useState('');
  const [roomTimeConflictModalOpen, setRoomTimeConflictModalOpen] = useState(false);
  const [roomSuggestionModalOpen, setRoomSuggestionModalOpen] = useState(false);
  const [roomSuggestionError, setRoomSuggestionError] = useState('');
  const [roomSuggestionAckKey, setRoomSuggestionAckKey] = useState('');

  const minEqDate = useMemo(() => getMinEquipmentBookingDate(), []);
  const minEqDateStr = useMemo(() => toDateInputStr(minEqDate), [minEqDate]);

  const categories = useMemo(
    () => ['All', ...new Set(catalogItems.map((i) => i.category))],
    [catalogItems]
  );

  const visibleCatalogItems = useMemo(
    () =>
      selectedCategory === 'All'
        ? catalogItems
        : catalogItems.filter((i) => i.category === selectedCategory),
    [selectedCategory, catalogItems]
  );

  const [formData, setFormData] = useState({
    items: [], // [{ id, name, category, quantity }]
    date: '',
    startTime: '',
    endTime: '',
    locationOption: '',
    customLocation: '',
    location: '',
    assignedRoomBookingId: '',
    assignedRoomSummary: '',
    duplicateItemReasons: {},
    availableRoomsOverrideReason: '',
    department: '',
    reasonCategory: '',
    customReason: '',
    reason: '',
    specialRequirement: '',
    bookForEmails: [],
    supervisorEmail: '',
  });

  const update = (fields) => setFormData(prev => ({ ...prev, ...fields }));
  const clearErr = (field) => setErrors(e => { const n = { ...e }; delete n[field]; return n; });

  // Detect simplified Generator-only mode vs Room-Checked (Monitor/Projector/Extension Cord) vs Portable-Only mode
  const isGeneratorOnlyBooking = useMemo(
    () => isGeneratorOnlyItems(formData.items),
    [formData.items]
  );

  const hasRoomCheckedItems = useMemo(
    () => hasRoomOverlapCheckedItems(formData.items),
    [formData.items]
  );

  const isPortableOnlyBooking = useMemo(
    () => formData.items.length > 0 && !isGeneratorOnlyBooking && !hasRoomCheckedItems,
    [formData.items.length, isGeneratorOnlyBooking, hasRoomCheckedItems]
  );

  // Current user's active booked rooms so they can view a summary and assign portable equipment directly to their room allocation
  const userBookedRooms = useMemo(() => {
    const myUid = user?.uid;
    const myEmail = (user?.email || '').trim().toLowerCase();
    const today = todayStr();

    return (allRoomBookings || [])
      .filter((b) => {
        if (!b || b.status === BOOKING_STATUS.CANCELLED || b.status === BOOKING_STATUS.REJECTED) {
          return false;
        }
        if (b.date && b.date < today) return false;
        const emailMatches =
          (myEmail && String(b.userEmail || '').trim().toLowerCase() === myEmail) ||
          (myEmail && Array.isArray(b.bookForEmails) && b.bookForEmails.some((e) => String(e).trim().toLowerCase() === myEmail)) ||
          (myEmail && String(b.bookedFor || '').toLowerCase().includes(myEmail));
        const uidMatches = Boolean(myUid && b.userId === myUid);
        return uidMatches || emailMatches;
      })
      .map((b) => {
        const bShort = String(b.building || '').replace(/\s*\(.+\)/, '').trim();
        const venueLabel = bShort && b.room ? `${bShort} - ${b.room}` : (b.room || b.building || '');
        const matchesSelectedDate = Boolean(formData.date && b.date === formData.date);
        const meetsAdvanceRule = Boolean(b.date && !isBeforeMinEquipmentBookingDate(b.date));
        return {
          ...b,
          buildingShort: bShort,
          venueLabel,
          matchesSelectedDate,
          meetsAdvanceRule,
        };
      })
      .sort((a, b) => {
        if (a.matchesSelectedDate !== b.matchesSelectedDate) {
          return a.matchesSelectedDate ? -1 : 1;
        }
        return `${a.date || ''} ${a.startTime || ''}`.localeCompare(`${b.date || ''} ${b.startTime || ''}`);
      });
  }, [allRoomBookings, user, formData.date]);

  // Built-in classroom equipment lookup & overlap detection for selected Venue / Location (live admin-managed tags)
  const selectedVenueInfo = useMemo(() => {
    const parsed = parseVenueRoom(formData.locationOption);
    if (!parsed) return null;
    return {
      ...parsed,
      details: getLiveRoomDetails(parsed.building, parsed.room) || parsed.details,
    };
  }, [formData.locationOption, getLiveRoomDetails]);

  // ONLY check Monitor, Projector, Extension Cord for built-in classroom overlaps (live roomFacilities)
  const roomEquipmentOverlaps = useMemo(
    () => findRoomEquipmentOverlaps(formData.locationOption, formData.items, roomFacilities),
    [formData.locationOption, formData.items, roomFacilities]
  );

  // Scenario 1: ONLY check room booking time conflicts for Monitor, Projector, Extension Cord (excludes user's own booked room)
  const roomTimeConflicts = useMemo(
    () =>
      findRoomBookingTimeConflicts({
        locationOption: formData.locationOption,
        location: formData.location,
        date: formData.date,
        startTime: formData.startTime,
        endTime: formData.endTime,
        roomBookings: allRoomBookings,
        items: formData.items,
        currentUserId: user?.uid,
        currentUserEmail: user?.email,
      }),
    [formData.locationOption, formData.location, formData.date, formData.startTime, formData.endTime, allRoomBookings, formData.items, user]
  );

  // Strict time-slot overlap check ONLY for Monitor, Projector, Extension Cord (and Generator)
  const equipmentTimeOverlaps = useMemo(
    () =>
      findEquipmentTimeOverlaps({
        items: formData.items,
        date: formData.date,
        startTime: formData.startTime,
        endTime: formData.endTime,
        location: formData.location,
        existingBookings: allBookings,
        catalogItems,
      }),
    [formData.items, formData.date, formData.startTime, formData.endTime, formData.location, allBookings, catalogItems]
  );

  // Smart Room Suggestion: ONLY for Monitor, Projector, Extension Cord missing from chosen location (live roomFacilities)
  const availableEquippedRooms = useMemo(
    () =>
      roomTimeConflicts.length > 0
        ? []
        : findAvailableEquippedRooms({
            selectedItems: formData.items,
            date: formData.date,
            startTime: formData.startTime,
            endTime: formData.endTime,
            roomBookings: allRoomBookings,
            excludeVenueOption: formData.locationOption,
            roomFacilities,
          }),
    [roomTimeConflicts.length, formData.items, formData.date, formData.startTime, formData.endTime, allRoomBookings, formData.locationOption, roomFacilities]
  );

  const freeSlotEquippedRooms = useMemo(
    () => availableEquippedRooms.filter((r) => r.isFreeForRequestedSlot),
    [availableEquippedRooms]
  );

  const suggestionSignature = `${formData.date}|${formData.startTime}|${formData.endTime}|${formData.locationOption}|${formData.items
    .map((i) => i.id || i.name)
    .sort()
    .join(',')}`;

  const hasSelectedTimeWindow = Boolean(
    formData.date && formData.startTime && formData.endTime && formData.endTime > formData.startTime
  );
  const hasChosenLocation = Boolean(
    formData.locationOption &&
    (formData.locationOption !== 'Other' || (formData.location || formData.customLocation || '').trim())
  );

  const needsRoomSuggestionDecision =
    hasSelectedTimeWindow &&
    hasChosenLocation &&
    roomTimeConflicts.length === 0 &&
    availableEquippedRooms.length > 0;

  // Unified priority evaluator whenever Location or Time changes on Step 1:
  // Applies ONLY when room-checked equipment (Monitor, Projector, Extension Cord) is selected
  // AND BOTH Location + Start/End Time have been chosen:
  // 1) Room already booked & overlapping time -> Hard-block conflict popup (suggest changing location or time)
  // 2) Selected location lacks requested built-in equipment while equipped rooms exist -> Open Available Equipped Rooms panel & popup
  // 3) Selected free classroom already has requested built-in equipment -> Duplicate Equipment popup
  const evaluateBookingConstraints = (patch = {}, { forceSuggestionPopup = true } = {}) => {
    const next = { ...formData, ...patch };

    // Portable items (Camera, Tripod, Sound System, Portable Whiteboard, etc.) skip all room/overlap interference
    if (!hasRoomOverlapCheckedItems(next.items)) {
      setRoomTimeConflictModalOpen(false);
      setRoomSuggestionModalOpen(false);
      setDuplicateModalOpen(false);
      return;
    }

    const hasTimeWindow = Boolean(next.date && next.startTime && next.endTime && next.endTime > next.startTime);
    const hasVenueChosen = Boolean(
      next.locationOption &&
      (next.locationOption !== 'Other' || (next.location || next.customLocation || '').trim())
    );

    // Wait until BOTH Start & End Time and Location are selected before checking overlaps & opening panels
    if (!hasTimeWindow || !hasVenueChosen) {
      setRoomTimeConflictModalOpen(false);
      setRoomSuggestionModalOpen(false);
      setDuplicateModalOpen(false);
      return;
    }

    // Priority 1: Room time overlap hard-block (Monitor, Projector, Extension Cord only — excludes user's own booked room)
    const roomConflicts = findRoomBookingTimeConflicts({
      locationOption: next.locationOption,
      location: next.location,
      date: next.date,
      startTime: next.startTime,
      endTime: next.endTime,
      roomBookings: allRoomBookings,
      items: next.items,
      currentUserId: user?.uid,
      currentUserEmail: user?.email,
    });
    if (roomConflicts.length > 0) {
      setRoomTimeConflictModalOpen(true);
      setRoomSuggestionModalOpen(false);
      setDuplicateModalOpen(false);
      return;
    }
    setRoomTimeConflictModalOpen(false);

    // Priority 2: Location lacks requested built-in equipment while equipped classrooms are available
    const hasValidOverrideReason = (next.availableRoomsOverrideReason || '').trim().length >= 3;
    const matchingRooms = findAvailableEquippedRooms({
      selectedItems: next.items,
      date: next.date,
      startTime: next.startTime,
      endTime: next.endTime,
      roomBookings: allRoomBookings,
      excludeVenueOption: next.locationOption,
      roomFacilities,
    });
    if (matchingRooms.length > 0) {
      setDuplicateModalOpen(false);
      if (forceSuggestionPopup && !hasValidOverrideReason) {
        setRoomSuggestionError('');
        setRoomSuggestionModalOpen(true);
      }
      return;
    }
    setRoomSuggestionModalOpen(false);

    // Priority 3: Chosen free classroom already has built-in equipment matching requested item(s)
    const dupOverlaps = findRoomEquipmentOverlaps(next.locationOption, next.items, roomFacilities);
    const hasUnansweredDup = dupOverlaps.some(
      (ov) => ((next.duplicateItemReasons || {})[ov.itemId] || '').trim().length < 3
    );
    if (dupOverlaps.length > 0 && hasUnansweredDup) {
      setDuplicateModalError('');
      setDuplicateModalOpen(true);
    } else if (dupOverlaps.length === 0) {
      setDuplicateModalOpen(false);
    }
  };

  const handleAssignUserBookedRoom = (roomBooking) => {
    if (!roomBooking) return;
    if (roomBooking.date && isBeforeMinEquipmentBookingDate(roomBooking.date)) {
      toast.error(
        `This room booking is on ${formatDate(roomBooking.date)}, which is within the 3-day advance equipment notice window (earliest: ${formatDate(minEqDate)}).`
      );
      return;
    }

    // Re-check daily stock availability if assigning to a different date
    const targetDate = roomBooking.date || formData.date;
    for (const sel of formData.items) {
      const catalogMatch = catalogItems.find((c) => c.id === sel.id || c.name === sel.name);
      if (catalogMatch) {
        const { totalQty, remainingQty } = getAvailabilityForDate(catalogMatch, targetDate);
        if (Number(sel.quantity || 1) > remainingQty) {
          toast.error(
            `${sel.name} only has ${remainingQty} of ${totalQty} unit(s) available on ${formatDate(targetDate)}.`
          );
          return;
        }
      }
    }

    const venueLabel = roomBooking.venueLabel;
    const isKnownReason = BOOKING_REASONS.includes(roomBooking.reason);
    const nextReasonCategory = isKnownReason
      ? roomBooking.reason
      : roomBooking.reason
        ? 'Other'
        : formData.reasonCategory;
    const nextCustomReason = !isKnownReason && roomBooking.reason ? roomBooking.reason : formData.customReason;

    const existingEmails = formData.bookForEmails || [];
    const roomEmails = Array.isArray(roomBooking.bookForEmails) && roomBooking.bookForEmails.length > 0
      ? roomBooking.bookForEmails.map((e) => String(e).trim().toLowerCase()).filter(Boolean)
      : roomBooking.bookedFor
        ? String(roomBooking.bookedFor)
            .split(',')
            .map((e) => e.trim().toLowerCase())
            .filter((e) => validateDomain(e))
        : [];
    const nextEmails = existingEmails.length > 0 ? existingEmails : roomEmails;

    const summaryText = `${venueLabel} · ${formatDate(targetDate)} (${roomBooking.startTime}–${roomBooking.endTime})${
      roomBooking.reason ? ` · ${roomBooking.reason}` : ''
    }`;

    update({
      assignedRoomBookingId: roomBooking.id,
      assignedRoomSummary: summaryText,
      date: targetDate,
      startTime: roomBooking.startTime || formData.startTime,
      endTime: roomBooking.endTime || formData.endTime,
      locationOption: venueLabel,
      customLocation: '',
      location: venueLabel,
      department: roomBooking.department || formData.department,
      reasonCategory: nextReasonCategory,
      customReason: nextCustomReason,
      reason: roomBooking.reason || formData.reason,
      supervisorEmail:
        roomBooking.supervisorEmail && SUPERVISOR_EMAILS.includes(roomBooking.supervisorEmail.toLowerCase())
          ? roomBooking.supervisorEmail.toLowerCase()
          : formData.supervisorEmail,
      bookForEmails: nextEmails,
    });
    setErrors({});
    toast.success(`Assigned to your booked room: ${venueLabel} (${roomBooking.startTime}–${roomBooking.endTime})`);
  };

  const handleClearAssignedRoom = () => {
    update({
      assignedRoomBookingId: '',
      assignedRoomSummary: '',
    });
  };

  const handleChooseAnotherLocation = () => {
    setRoomTimeConflictModalOpen(false);
    update({
      locationOption: '',
      customLocation: '',
      location: '',
      availableRoomsOverrideReason: '',
    });
    setRoomSuggestionAckKey('');
    clearErr('locationConflict');
    clearErr('location');
    setTimeout(() => document.getElementById('eq-location')?.focus(), 80);
  };

  const handleChooseAnotherTime = () => {
    setRoomTimeConflictModalOpen(false);
    update({ startTime: '', endTime: '' });
    clearErr('locationConflict');
    clearErr('startTime');
    clearErr('endTime');
    setTimeout(() => document.getElementById('eq-start-time')?.focus(), 80);
  };

  const handleBookSuggestedRoom = (suggestion) => {
    const params = new URLSearchParams();
    params.set('building', suggestion.building);
    params.set('room', suggestion.room);
    if (formData.date) params.set('date', formData.date);
    if (formData.startTime) params.set('start', formData.startTime);
    if (formData.endTime) params.set('end', formData.endTime);
    setRoomSuggestionModalOpen(false);
    toast.success(`Opening Book Room for ${suggestion.buildingShort} - ${suggestion.room}…`);
    navigate(`/book?${params.toString()}`);
  };

  const handleConfirmRoomSuggestionOverride = () => {
    const reasonText = (formData.availableRoomsOverrideReason || '').trim();
    if (reasonText.length < 3) {
      setRoomSuggestionError(
        'Please explain why you cannot use one of the available equipped rooms above (at least 3 characters).'
      );
      return;
    }
    setRoomSuggestionError('');
    clearErr('availableRoomsOverrideReason');
    setRoomSuggestionAckKey(suggestionSignature);
    setRoomSuggestionModalOpen(false);
  };

  const updateDuplicateReason = (itemId, value) => {
    setFormData((prev) => ({
      ...prev,
      duplicateItemReasons: {
        ...(prev.duplicateItemReasons || {}),
        [itemId]: value,
      },
    }));
    clearErr('duplicateItemReasons');
    if (duplicateModalError) setDuplicateModalError('');
  };

  const removeDuplicateItem = (itemId) => {
    const remaining = formData.items.filter((i) => (i.id || i.name) !== itemId);
    const nextReasons = { ...(formData.duplicateItemReasons || {}) };
    delete nextReasons[itemId];
    update({ items: remaining, duplicateItemReasons: nextReasons });
    clearErr('duplicateItemReasons');

    const remainingOverlaps = findRoomEquipmentOverlaps(formData.locationOption, remaining, roomFacilities);
    if (remainingOverlaps.length === 0) {
      setDuplicateModalOpen(false);
      setDuplicateModalError('');
    }
    if (remaining.length === 0) {
      setStep(0);
      toast('Removed duplicate item. Please select any other equipment you need.', { icon: 'ℹ️' });
    }
  };

  const removeAllDuplicateItems = () => {
    const overlapIds = new Set(roomEquipmentOverlaps.map((ov) => ov.itemId));
    const remaining = formData.items.filter((i) => !overlapIds.has(i.id || i.name));
    const nextReasons = { ...(formData.duplicateItemReasons || {}) };
    overlapIds.forEach((id) => delete nextReasons[id]);
    update({ items: remaining, duplicateItemReasons: nextReasons });
    clearErr('duplicateItemReasons');
    setDuplicateModalOpen(false);
    setDuplicateModalError('');

    if (remaining.length === 0) {
      setStep(0);
      toast('Removed built-in room item(s). Select another item if needed.', { icon: 'ℹ️' });
    } else {
      toast.success('Removed duplicate item(s) already available in the classroom.');
    }
  };

  const handleConfirmDuplicateModal = () => {
    const missing = roomEquipmentOverlaps.filter(
      (ov) => ((formData.duplicateItemReasons || {})[ov.itemId] || '').trim().length < 3
    );
    if (missing.length > 0) {
      setDuplicateModalError(
        `Please enter a reason (at least 3 characters) for: ${missing.map((m) => m.itemName).join(', ')}.`
      );
      return;
    }
    setDuplicateModalError('');
    clearErr('duplicateItemReasons');
    setDuplicateModalOpen(false);
  };

  // Regular users only see their own equipment bookings; Admins see all bookings
  const visibleBookings = useMemo(() => {
    if (canSeeAll) return allBookings;
    const myUid = user?.uid;
    const myEmail = (user?.email || '').toLowerCase();
    return allBookings.filter(
      (b) =>
        (myUid && b.userId === myUid) ||
        (myEmail && (b.userEmail || '').toLowerCase() === myEmail)
    );
  }, [allBookings, canSeeAll, user]);

  // ─── Pre-indexed Same-Day Usage Map (O(1) lookup per item card instead of O(N×M) scan per render) ──
  const usageByDate = useMemo(() => {
    const byDate = new Map();
    allBookings.forEach((b) => {
      if (
        !b.date ||
        b.status === BOOKING_STATUS.REJECTED ||
        b.status === BOOKING_STATUS.CANCELLED
      ) {
        return;
      }
      let bucket = byDate.get(b.date);
      if (!bucket) {
        bucket = { byId: new Map(), byName: new Map() };
        byDate.set(b.date, bucket);
      }
      (b.items || []).forEach((it) => {
        const qty = Number(it.quantity || 1);
        const itId = (it.id || '').toLowerCase();
        const itName = (it.name || '').toLowerCase();
        if (itId) bucket.byId.set(itId, (bucket.byId.get(itId) || 0) + qty);
        if (itName) bucket.byName.set(itName, (bucket.byName.get(itName) || 0) + qty);
      });
    });
    return byDate;
  }, [allBookings]);

  // ─── Live Same-Day Availability Calculator (always across ALL users' active bookings) ──
  const getAvailabilityForDate = (catalogItem, dateStr = formData.date) => {
    const totalQty = Math.max(1, Number(catalogItem?.maxQuantity || 1));
    if (!dateStr || !catalogItem) {
      return { totalQty, usedQty: 0, remainingQty: totalQty, isFullyBooked: false };
    }
    const bucket = usageByDate.get(dateStr);
    if (!bucket) {
      return { totalQty, usedQty: 0, remainingQty: totalQty, isFullyBooked: false };
    }
    const targetId = (catalogItem.id || '').toLowerCase();
    const targetName = (catalogItem.name || '').toLowerCase();
    const usedById = targetId ? (bucket.byId.get(targetId) || 0) : 0;
    const usedByName = targetName ? (bucket.byName.get(targetName) || 0) : 0;
    const usedQty = Math.max(usedById, usedByName);

    const remainingQty = Math.max(0, totalQty - usedQty);
    return {
      totalQty,
      usedQty,
      remainingQty,
      isFullyBooked: remainingQty <= 0,
    };
  };

  // ─── Equipment Booking Summary Analytics (scoped to user unless Admin) ─────
  const summary = useMemo(() => {
    const active = visibleBookings.filter(
      b => b.status !== BOOKING_STATUS.REJECTED && b.status !== BOOKING_STATUS.CANCELLED
    );
    const today = todayStr();
    const upcoming = active.filter(b => b.date >= today);

    let totalUnits = 0;
    const byItem = {};
    catalogItems.forEach(item => {
      byItem[item.name] = { bookings: 0, units: 0 };
    });

    active.forEach(b => {
      (b.items || []).forEach(it => {
        const qty = Number(it.quantity || 1);
        totalUnits += qty;
        if (!byItem[it.name]) byItem[it.name] = { bookings: 0, units: 0 };
        byItem[it.name].bookings += 1;
        byItem[it.name].units += qty;
      });
    });

    const sortedItems = Object.entries(byItem)
      .filter(([, v]) => v.bookings > 0)
      .sort((a, b) => b[1].units - a[1].units);

    return {
      totalActive: active.length,
      upcomingCount: upcoming.length,
      totalUnits,
      topItem: sortedItems.length > 0 ? sortedItems[0][0] : 'None yet',
      breakdown: Object.entries(byItem),
    };
  }, [visibleBookings, catalogItems]);

  // ─── Item Selection Helpers ────────────────────────────────────────────────
  const toggleItem = (catalogItem) => {
    const exists = formData.items.find(i => i.id === catalogItem.id);
    if (exists) {
      update({ items: formData.items.filter(i => i.id !== catalogItem.id) });
      clearErr('items');
      return;
    }

    const { totalQty, isFullyBooked } = getAvailabilityForDate(catalogItem, formData.date);
    const isRoomChecked = isRoomOverlapCheckedEquipment(catalogItem);
    // Portable items & Generator are capped strictly by whole-day stock;
    // Monitor/Projector/Extension Cord allow non-overlapping time slots checked on Step 1.
    if (isFullyBooked && !isRoomChecked) {
      toast.error(
        `This item cannot be booked on ${formatDate(formData.date)} because we only have ${totalQty} unit${totalQty === 1 ? '' : 's'} and all are already in use. Please try a different date.`
      );
      return;
    }

    update({
      items: [
        ...formData.items,
        { id: catalogItem.id, name: catalogItem.name, category: catalogItem.category, quantity: 1 },
      ],
    });
    clearErr('items');
  };

  const changeItemQty = (itemId, delta, maxAvailableQty) => {
    update({
      items: formData.items.map(i =>
        i.id === itemId
          ? { ...i, quantity: Math.max(1, Math.min(maxAvailableQty, (i.quantity || 1) + delta)) }
          : i
      ),
    });
  };

  // ─── Email Helpers ─────────────────────────────────────────────────────────
  const addEmailToList = (rawEmail) => {
    const cleaned = rawEmail.trim().toLowerCase();
    if (!cleaned) return false;
    if (!validateDomain(cleaned)) {
      setEmailInputError(`Only valid @${ALLOWED_DOMAIN} emails are allowed.`);
      return false;
    }
    if (formData.bookForEmails.includes(cleaned)) {
      setEmailInputError('This email is already added.');
      return false;
    }
    update({ bookForEmails: [...formData.bookForEmails, cleaned] });
    setNewEmail('');
    setEmailInputError('');
    clearErr('bookForEmails');
    return true;
  };

  const handleDateChange = (rawVal) => {
    const nextDateStr =
      rawVal instanceof Date
        ? toDateInputStr(rawVal)
        : String(rawVal || '').trim();

    if (!nextDateStr) {
      update({ date: '' });
      setErrors((prev) => ({ ...prev, date: 'Please select a booking date.' }));
      return;
    }

    if (isBeforeMinEquipmentBookingDate(nextDateStr)) {
      update({ date: nextDateStr });
      setErrors((prev) => ({
        ...prev,
        date: `Equipment must be booked at least 3 days in advance (earliest: ${formatDate(minEqDate)}).`,
      }));
      return;
    }

    // Re-check currently selected items against stock availability on the new date
    const removedNames = [];
    const adjustedItems = [];
    formData.items.forEach((selected) => {
      const catalogMatch = catalogItems.find((c) => c.id === selected.id || c.name === selected.name);
      if (!catalogMatch || isRoomOverlapCheckedEquipment(catalogMatch)) {
        adjustedItems.push(selected);
        return;
      }
      const { remainingQty } = getAvailabilityForDate(catalogMatch, nextDateStr);
      if (remainingQty <= 0) {
        removedNames.push(selected.name);
      } else {
        adjustedItems.push({
          ...selected,
          quantity: Math.min(selected.quantity || 1, remainingQty),
        });
      }
    });

    if (removedNames.length > 0) {
      toast.error(
        `${removedNames.join(', ')} ${removedNames.length > 1 ? 'are' : 'is'} fully booked on ${formatDate(nextDateStr)} and removed from selection.`
      );
    }

    const nextPatch = { date: nextDateStr, items: adjustedItems };
    update(nextPatch);
    clearErr('date');
    clearErr('locationConflict');
    if (step === 1) {
      evaluateBookingConstraints(nextPatch);
    }
  };

  const endTimeOptions = formData.startTime
    ? TIME_SLOTS.filter(t => t > formData.startTime)
    : TIME_SLOTS;

  // ─── Step Navigation & Submit ──────────────────────────────────────────────
  const handleProceedToStep1 = () => {
    const step0Errors = {};
    if (!formData.date) {
      step0Errors.date = 'Please select a booking date (at least 3 days in advance).';
    } else if (isBeforeMinEquipmentBookingDate(formData.date)) {
      step0Errors.date = `Equipment must be booked at least 3 days in advance (earliest: ${formatDate(minEqDate)}).`;
    }
    if (formData.items.length === 0) {
      step0Errors.items = 'Please select at least one equipment item.';
    }
    if (Object.keys(step0Errors).length > 0) {
      setErrors((prev) => ({ ...prev, ...step0Errors }));
      if (step0Errors.date) {
        toast.error(step0Errors.date);
        document.getElementById('eq-step0-date')?.focus();
      }
      return;
    }

    clearErr('date');
    clearErr('items');
    let nextPatch = {};
    if (isGeneratorOnlyItems(formData.items)) {
      nextPatch = {
        locationOption: 'Building 1',
        location: 'Building 1',
        customLocation: '',
        department: '',
        availableRoomsOverrideReason: '',
        duplicateItemReasons: {},
      };
      update(nextPatch);
    } else if (formData.locationOption === 'Building 1') {
      nextPatch = {
        locationOption: '',
        location: '',
      };
      update(nextPatch);
    }
    setStep(1);
    evaluateBookingConstraints(nextPatch, { forceSuggestionPopup: false });
  };

  const handleProceedToReview = () => {
    let emails = formData.bookForEmails;
    if (newEmail.trim()) {
      const cleaned = newEmail.trim().toLowerCase();
      if (validateDomain(cleaned)) {
        if (!emails.includes(cleaned)) {
          emails = [...emails, cleaned];
          update({ bookForEmails: emails });
        }
        setNewEmail('');
        setEmailInputError('');
      } else {
        setEmailInputError(`Only valid @${ALLOWED_DOMAIN} emails are allowed.`);
        return;
      }
    }

    const { valid, errors: errs } = validateEquipmentBooking({
      ...formData,
      bookForEmails: emails,
      roomFacilities,
    });

    // Scenario 1: Hard-block if chosen classroom is already booked & overlaps requested time
    if (roomTimeConflicts.length > 0) {
      const first = roomTimeConflicts[0];
      errs.locationConflict = `Cannot request equipment here — ${first.room} is already booked by ${first.bookedFor} (${first.startTime} – ${first.endTime}). Please select another location or time slot.`;
    }

    if (equipmentTimeOverlaps.length > 0) {
      errs.overlap = equipmentTimeOverlaps.join('\n');
    }

    if (!valid || roomTimeConflicts.length > 0 || equipmentTimeOverlaps.length > 0) {
      setErrors(errs);
      if (errs.locationConflict) {
        setRoomTimeConflictModalOpen(true);
        return;
      }
      if (errs.overlap) {
        toast.error('Equipment time-slot overlap detected. Please select a different time or date.');
      } else if (errs.duplicateItemReasons && roomEquipmentOverlaps.length > 0) {
        setDuplicateModalError(errs.duplicateItemReasons);
        setDuplicateModalOpen(true);
      }
      return;
    }

    // Scenario 2: Suggest available rooms that already have missing requested equipment built-in
    // Require a mandatory justification reason if the user intentionally wants this non-equipped location only
    if (
      needsRoomSuggestionDecision &&
      (formData.availableRoomsOverrideReason || '').trim().length < 3
    ) {
      setErrors((prev) => ({
        ...prev,
        availableRoomsOverrideReason:
          'Please explain why you must book this location while equipped classrooms are available (at least 3 characters).',
      }));
      setRoomSuggestionError(
        'Please explain why you must book this location while equipped classrooms are available (at least 3 characters).'
      );
      setRoomSuggestionModalOpen(true);
      return;
    }
    if (needsRoomSuggestionDecision && roomSuggestionAckKey !== suggestionSignature) {
      setRoomSuggestionAckKey(suggestionSignature);
    }

    const resolvedReason =
      formData.reasonCategory === 'Other'
        ? (formData.customReason || '').trim()
        : formData.reasonCategory;

    update({ reason: resolvedReason });
    setErrors({});
    setStep(2);
  };

  const handleSubmit = async () => {
    // 0. Re-verify live room time conflict before saving (Monitor, Projector, Extension Cord only — excludes user's own booked room)
    const liveRoomConflicts = findRoomBookingTimeConflicts({
      locationOption: formData.locationOption,
      location: formData.location,
      date: formData.date,
      startTime: formData.startTime,
      endTime: formData.endTime,
      roomBookings: allRoomBookings,
      items: formData.items,
      currentUserId: user?.uid,
      currentUserEmail: user?.email,
    });
    if (liveRoomConflicts.length > 0) {
      setStep(1);
      setRoomTimeConflictModalOpen(true);
      toast.error('This room is already booked during your selected time slot. Please choose another location or time.');
      return;
    }

    // 0b. Re-verify compulsory reason if user ignored available equipped classrooms
    if (
      needsRoomSuggestionDecision &&
      (formData.availableRoomsOverrideReason || '').trim().length < 3
    ) {
      setStep(1);
      setErrors((prev) => ({
        ...prev,
        availableRoomsOverrideReason:
          'Reason is compulsory when proceeding with a location that lacks this equipment while equipped classrooms are available.',
      }));
      setRoomSuggestionError(
        'Please explain why you must book this location while equipped classrooms are available (at least 3 characters).'
      );
      setRoomSuggestionModalOpen(true);
      toast.error('Please enter the compulsory reason for not selecting an available equipped classroom.');
      return;
    }

    // 1. Re-verify real-time equipment time-slot overlaps (by date, time, item stock, and venue)
    const liveOverlaps = findEquipmentTimeOverlaps({
      items: formData.items,
      date: formData.date,
      startTime: formData.startTime,
      endTime: formData.endTime,
      location: formData.location,
      existingBookings: allBookings,
      catalogItems,
    });
    if (liveOverlaps.length > 0) {
      setErrors({ overlap: liveOverlaps.join('\n') });
      toast.error(liveOverlaps[0]);
      setStep(1);
      return;
    }

    // 2. Re-verify real-time same-day stock availability for Portable & Generator items
    // (Monitor, Projector, Extension Cord are strictly enforced by overlapping time slots above)
    for (const sel of formData.items) {
      if (isRoomOverlapCheckedEquipment(sel)) continue;
      const catalogMatch = catalogItems.find((c) => c.id === sel.id || c.name === sel.name);
      if (catalogMatch) {
        const { totalQty, remainingQty } = getAvailabilityForDate(catalogMatch, formData.date);
        if (Number(sel.quantity || 1) > remainingQty) {
          toast.error(
            `${sel.name} cannot be booked on ${formatDate(formData.date)} — only ${remainingQty} of ${totalQty} unit(s) remaining. Please choose another date.`
          );
          setStep(0);
          return;
        }
      }
    }

    setSubmitting(true);
    try {
      const resolvedReason =
        formData.reasonCategory === 'Other'
          ? (formData.customReason || formData.reason || '').trim()
          : (formData.reasonCategory || formData.reason || '').trim();

      const bookForList = formData.bookForEmails.map(e => e.trim().toLowerCase()).filter(Boolean);
      const duplicateEquipmentReasons = roomEquipmentOverlaps.map((ov) => ({
        itemId: ov.itemId,
        itemName: ov.itemName,
        builtInLabel: ov.builtInLabel,
        reason: ((formData.duplicateItemReasons || {})[ov.itemId] || '').trim(),
      }));
      const duplicateEquipmentNote = duplicateEquipmentReasons
        .map((d) => `${d.itemName} (Room already has ${d.builtInLabel}): ${d.reason}`)
        .join(' | ');

      const skippedAvailableRooms =
        needsRoomSuggestionDecision
          ? availableEquippedRooms.slice(0, 12).map((r) => ({
              room: r.room,
              building: r.buildingShort,
              matchedEquipment: r.matchedSummary,
              freeForRequestedSlot: r.isFreeForRequestedSlot,
              freeSlots: r.freeSlots,
            }))
          : [];
      const skippedAvailableRoomsReason =
        skippedAvailableRooms.length > 0
          ? (formData.availableRoomsOverrideReason || '').trim()
          : '';

      const payload = {
        userId: user.uid,
        userEmail: user.email,
        userName: user.displayName || user.email,
        items: formData.items,
        itemsSummary: formData.items.map(i => `${i.name} (x${i.quantity})`).join(', '),
        totalQuantity: formData.items.reduce((sum, i) => sum + Number(i.quantity || 1), 0),
        date: formData.date,
        startTime: formData.startTime,
        endTime: formData.endTime,
        location: formData.location.trim(),
        ...(formData.assignedRoomBookingId
          ? {
              assignedRoomBookingId: formData.assignedRoomBookingId,
              assignedRoomSummary: formData.assignedRoomSummary || formData.location.trim(),
            }
          : {}),
        department: formData.department,
        reason: resolvedReason,
        specialRequirement: (formData.specialRequirement || '').trim(),
        ...(duplicateEquipmentReasons.length > 0
          ? { duplicateEquipmentReasons, duplicateEquipmentNote }
          : {}),
        ...(skippedAvailableRooms.length > 0
          ? { skippedAvailableRooms, skippedAvailableRoomsReason }
          : {}),
        bookForEmails: bookForList,
        bookedFor: bookForList.join(', '),
        supervisorEmail: formData.supervisorEmail.trim().toLowerCase(),
      };

      const bookingId = await createEquipmentBooking(payload);

      try {
        await sendNewEquipmentBookingEmail({ ...payload, id: bookingId, status: BOOKING_STATUS.APPROVED });
      } catch (emailErr) {
        // If server rejected due to concurrent stock/time overlap (409) or rule violation (400), rollback Firestore doc
        if (emailErr.status === 409 || emailErr.status === 400) {
          await deleteEquipmentBooking(bookingId).catch(() => {});
          setErrors({ overlap: emailErr.message });
          setStep(1);
          throw emailErr;
        }
        console.warn('[Equipment Email]', emailErr.message);
      }

      toast.success(
        skippedAvailableRooms.length > 0
          ? '✅ Equipment booked! Calendar invite & Supervisor availability notice sent.'
          : '✅ Equipment booked successfully! Calendar invitation sent.'
      );
      setFormData({
        items: [],
        date: '',
        startTime: '',
        endTime: '',
        locationOption: '',
        customLocation: '',
        location: '',
        assignedRoomBookingId: '',
        assignedRoomSummary: '',
        duplicateItemReasons: {},
        availableRoomsOverrideReason: '',
        department: '',
        reasonCategory: '',
        customReason: '',
        reason: '',
        specialRequirement: '',
        bookForEmails: [],
        supervisorEmail: '',
      });
      setRoomSuggestionAckKey('');
      setStep(0);
      setActiveTab('list');
    } catch (err) {
      console.error('[Equipment Submit]', err);
      toast.error(err.message || 'Failed to submit equipment booking.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelBooking = async () => {
    if (!toCancel) return;
    setCancelling(true);
    try {
      const target = allBookings.find(b => b.id === toCancel);
      await updateEquipmentBookingStatus(toCancel, BOOKING_STATUS.CANCELLED, 'Cancelled by user');
      if (target) {
        sendEquipmentStatusUpdateEmail({ ...target, status: BOOKING_STATUS.CANCELLED, adminReason: 'Cancelled by user' }).catch(() => {});
      }
      toast.success('Equipment booking cancelled.');
      setToCancel(null);
    } catch {
      toast.error('Failed to cancel equipment booking.');
    } finally {
      setCancelling(false);
    }
  };

  const filteredList = useMemo(() => {
    return visibleBookings.filter(b => {
      if (filterItem !== 'All') {
        const hasMatch = (b.items || []).some(i => i.name === filterItem);
        if (!hasMatch) return false;
      }
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          (b.itemsSummary || '').toLowerCase().includes(q) ||
          (b.location || '').toLowerCase().includes(q) ||
          (b.department || '').toLowerCase().includes(q) ||
          (b.bookedFor || '').toLowerCase().includes(q) ||
          (b.userName || '').toLowerCase().includes(q) ||
          (b.reason || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [visibleBookings, filterItem, search]);

  return (
    <div className="page-wrap space-y-6 sm:space-y-8 animate-fade-in">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-white flex items-center gap-2.5">
            <WrenchScrewdriverIcon className="w-6 h-6 sm:w-7 sm:h-7 text-primary-400" />
            Book Equipment
          </h1>
          <p className="text-slate-400 text-xs sm:text-sm mt-1">
            Reserve generators, projectors, extension cords, cameras, tripods & more — requires at least 3 days advance notice.
          </p>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 sm:flex items-center bg-surface-800 p-1 rounded-xl border border-white/10 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setActiveTab('book')}
            className={`px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all text-center whitespace-nowrap ${
              activeTab === 'book' ? 'bg-primary-600 text-white shadow-md' : 'text-slate-400 hover:text-white'
            }`}
          >
            + New Booking
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('list')}
            className={`px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
              activeTab === 'list' ? 'bg-primary-600 text-white shadow-md' : 'text-slate-400 hover:text-white'
            }`}
          >
            <span className="truncate">All Equipment Bookings</span>
            <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-white/15 shrink-0">
              {visibleBookings.length}
            </span>
          </button>
        </div>
      </div>

      {/* Total Equipment Bookings Summary Section */}
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {[
            {
              label: 'Active Equipment Bookings',
              value: summary.totalActive,
              color: 'text-indigo-300',
              well: 'bg-indigo-400/[0.12] text-indigo-300 ring-1 ring-indigo-400/25',
              Icon: CubeIcon,
            },
            {
              label: 'Upcoming Bookings',
              value: summary.upcomingCount,
              color: 'text-emerald-300',
              well: 'bg-emerald-400/[0.12] text-emerald-300 ring-1 ring-emerald-400/25',
              Icon: CalendarDaysIcon,
            },
            {
              label: 'Total Units Reserved',
              value: summary.totalUnits,
              color: 'text-amber-300',
              well: 'bg-amber-400/[0.12] text-amber-300 ring-1 ring-amber-400/25',
              Icon: BoltIcon,
            },
            {
              label: 'Most Booked Item',
              value: summary.topItem,
              color: 'text-sky-300',
              well: 'bg-sky-400/[0.12] text-sky-300 ring-1 ring-sky-400/25',
              Icon: SparklesIcon,
              isText: true,
            },
          ].map(({ label, value, color, well, Icon, isText }) => (
            <div
              key={label}
              className="rounded-2xl bg-[#0e1529]/90 border border-white/[0.08] p-4 shadow-inner hover:border-white/[0.15] transition-all duration-200"
            >
              <div className={`w-9 h-9 rounded-xl ${well} flex items-center justify-center mb-3`}>
                <Icon className="w-4 h-4" />
              </div>
              <p className={`${isText ? 'text-base sm:text-lg truncate' : 'text-xl sm:text-2xl'} font-extrabold ${color} tracking-tight`}>
                {bookingsLoading ? '—' : value}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5 font-medium">{label}</p>
            </div>
          ))}
        </div>
      </div>

      {/* TAB 1: NEW EQUIPMENT BOOKING WIZARD */}
      {activeTab === 'book' && (
        <div className="max-w-4xl mx-auto">
          {/* Progress Steps */}
          <div className="flex items-center mb-6 sm:mb-8">
            {STEPS.map((label, i) => (
              <React.Fragment key={label}>
                <div className="flex flex-col items-center">
                  <div className={i < step ? 'step-done' : i === step ? 'step-active' : 'step-inactive'}>
                    {i < step ? '✓' : i + 1}
                  </div>
                  <span className={`text-[10px] sm:text-xs mt-1.5 font-medium ${i === step ? 'text-primary-300' : 'text-slate-600'}`}>
                    {label}
                  </span>
                </div>
                {i < STEPS.length - 1 && (
                  <div className={`flex-1 h-0.5 mx-2 mb-4 rounded-full transition-all duration-500 ${i < step ? 'bg-emerald-500' : 'bg-white/10'}`} />
                )}
              </React.Fragment>
            ))}
          </div>

          <div className="glass p-4 sm:p-6 md:p-8 animate-slide-up">
            {/* STEP 0: Select Equipment */}
            {step === 0 && (
              <div className="space-y-6 animate-fade-in">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-bold text-white mb-1">Select Equipment</h2>
                    <p className="text-sm text-slate-400">
                      Pick your booking date first to see live stock availability, then select hardware items.
                    </p>
                  </div>
                  <span className="text-[11px] font-medium text-slate-400 bg-white/[0.04] border border-white/[0.08] px-3 py-1 rounded-lg self-start sm:self-auto">
                    {catalogItems.length} catalog items
                  </span>
                </div>

                {/* Required Native Date Input on Step 0 so live same-day stock availability updates immediately */}
                <div
                  className={`rounded-2xl bg-[#0e1529]/90 border p-4 space-y-2.5 transition-all ${
                    errors.date
                      ? 'border-red-500/60 ring-1 ring-red-500/30'
                      : !formData.date
                        ? 'border-amber-400/35'
                        : 'border-white/[0.08]'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className="w-9 h-9 rounded-xl bg-amber-400/[0.12] ring-1 ring-amber-400/25 flex items-center justify-center shrink-0 mt-0.5">
                        <CalendarDaysIcon className="w-4 h-4 text-amber-300" />
                      </div>
                      <div>
                        <label htmlFor="eq-step0-date" className="text-xs font-bold text-white block">
                          Booking Date (Required) *
                        </label>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          Minimum 3 days advance (earliest:{' '}
                          <span className="text-amber-300 font-semibold">{formatDate(minEqDate)}</span>)
                          {formData.date && !errors.date ? (
                            <>
                              {' · '}Showing live remaining units for{' '}
                              <span className="text-primary-300 font-semibold">{formatDate(formData.date)}</span>
                            </>
                          ) : (
                            <> · Select a date to check live availability</>
                          )}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 sm:w-auto shrink-0">
                      <input
                        id="eq-step0-date"
                        type="date"
                        required
                        min={minEqDateStr}
                        value={formData.date}
                        onChange={(e) => handleDateChange(e.target.value)}
                        className="input w-full sm:w-48"
                        aria-label="Booking Date"
                      />
                      {!formData.date && (
                        <button
                          type="button"
                          onClick={() => handleDateChange(minEqDateStr)}
                          className="btn-secondary btn-sm whitespace-nowrap shrink-0"
                          title={`Select earliest available date (${formatDate(minEqDate)})`}
                        >
                          Earliest
                        </button>
                      )}
                    </div>
                  </div>
                  <ErrorMsg msg={errors.date} />
                </div>

                {/* Category Filter Pills */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  {categories.map((cat) => {
                    const active = selectedCategory === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setSelectedCategory(cat)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all whitespace-nowrap ${
                          active
                            ? 'bg-primary-600 text-white border-primary-400/50 shadow-sm shadow-primary-500/20'
                            : 'bg-[#0d1324]/80 text-slate-400 border-white/[0.08] hover:text-slate-200 hover:border-white/20'
                        }`}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>

                {/* Selected Gear Tray */}
                {formData.items.length > 0 && (
                  <div className="rounded-2xl bg-[#0e1529]/95 border border-primary-500/30 p-3.5 space-y-2.5 animate-fade-in">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-primary-300 flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-primary-500 flex items-center justify-center text-white text-[11px] font-bold">
                          {formData.items.length}
                        </span>
                        Selected Equipment
                      </span>
                      <button
                        type="button"
                        onClick={() => update({ items: [] })}
                        className="text-[11px] text-slate-400 hover:text-red-300 font-medium transition-colors"
                      >
                        Clear all
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {formData.items.map((item) => (
                        <EquipmentChip
                          key={item.id}
                          id={item.id}
                          name={item.name}
                          quantity={item.quantity}
                          selected
                          onRemove={() =>
                            update({ items: formData.items.filter((i) => i.id !== item.id) })
                          }
                        />
                      ))}
                    </div>
                  </div>
                )}

                {/* Color Legend: Room-Checked Equipment vs Direct Portable Equipment */}
                <div
                  id="equipment-color-legend"
                  className="grid sm:grid-cols-2 gap-2.5 text-xs"
                >
                  <div className="rounded-xl bg-amber-500/[0.11] border border-amber-400/40 px-3.5 py-2.5 flex items-start gap-2.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-400 shrink-0 mt-1 shadow-[0_0_8px_rgba(251,191,36,0.7)]" />
                    <div>
                      <p className="font-bold text-amber-200">
                        Room-Checked Equipment (Monitor, Projector, Extension Cord)
                      </p>
                      <p className="text-[11px] text-amber-100/75 mt-0.5 leading-snug">
                        Highlighted in amber — checks room schedules, time-slot overlaps &amp; built-in classroom tags.
                      </p>
                    </div>
                  </div>
                  <div className="rounded-xl bg-teal-500/[0.09] border border-teal-400/35 px-3.5 py-2.5 flex items-start gap-2.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-teal-400 shrink-0 mt-1 shadow-[0_0_8px_rgba(45,212,191,0.7)]" />
                    <div>
                      <p className="font-bold text-teal-200">
                        Portable / Direct Booking (Camera, Tripod, Sound System, Whiteboard…)
                      </p>
                      <p className="text-[11px] text-teal-100/75 mt-0.5 leading-snug">
                        No overlap interference — assign directly to your booked room allocation within daily stock qty.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Sculpted Hardware Equipment Cards */}
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {visibleCatalogItems.map(item => {
                    const selectedItem = formData.items.find(i => i.id === item.id);
                    const isSelected = !!selectedItem;
                    const isRoomChecked = isRoomOverlapCheckedEquipment(item);
                    const linkedRooms = roomsByCatalogItemId[item.id] || [];
                    const { Icon, wellClass, dotClass } = getEquipmentVisual(item.id || item.name);
                    const { totalQty, remainingQty, isFullyBooked } = getAvailabilityForDate(item, formData.date);
                    const isCardDisabled = isFullyBooked && !isRoomChecked;
                    const maxSelectableQty = isRoomChecked ? totalQty : remainingQty;

                    const unavailableMsg = `This item cannot be booked on ${formatDate(formData.date)} because we already have only ${totalQty} unit${totalQty === 1 ? '' : 's'} and all ${totalQty} are in use on the same day. Please try again on a different date.`;

                    return (
                      <div
                        key={item.id}
                        data-equipment-tier={isRoomChecked ? 'room-checked' : 'portable'}
                        onClick={() => toggleItem(item)}
                        role="button"
                        tabIndex={isCardDisabled ? -1 : 0}
                        aria-disabled={isCardDisabled}
                        title={isCardDisabled ? unavailableMsg : `${item.name} — ${isRoomChecked ? `${totalQty} total (checked by time slot)` : `${remainingQty} of ${totalQty} available`}`}
                        onKeyDown={e => {
                          if (!isCardDisabled && (e.key === 'Enter' || e.key === ' ')) {
                            e.preventDefault();
                            toggleItem(item);
                          }
                        }}
                        className={`group relative p-4 rounded-2xl border text-left transition-all duration-200 flex flex-col gap-3 ${
                          isCardDisabled
                            ? 'border-red-500/25 bg-[#0b1020]/70 opacity-65 cursor-not-allowed'
                            : isRoomChecked
                            ? isSelected
                              ? 'border-amber-400 bg-gradient-to-br from-amber-500/[0.24] via-amber-500/[0.12] to-orange-500/[0.14] shadow-lg shadow-amber-500/20 ring-1 ring-amber-400/50 cursor-pointer active:scale-[0.99]'
                              : 'border-amber-400/45 bg-gradient-to-br from-amber-500/[0.13] via-[#13192c]/90 to-orange-500/[0.08] hover:border-amber-300/75 hover:from-amber-500/[0.18] cursor-pointer active:scale-[0.99]'
                            : isSelected
                            ? 'border-teal-400/85 bg-teal-500/[0.13] shadow-lg shadow-teal-500/15 ring-1 ring-teal-400/40 cursor-pointer active:scale-[0.99]'
                            : 'border-teal-400/20 bg-[#0d1527]/80 hover:border-teal-400/45 hover:bg-[#111d34]/90 cursor-pointer active:scale-[0.99]'
                        }`}
                      >
                        {/* Custom Hover Tooltip when all units are booked on the selected date */}
                        {isCardDisabled && (
                          <div
                            role="tooltip"
                            className="pointer-events-none opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 absolute -top-2 left-1/2 -translate-x-1/2 -translate-y-full z-30 w-64 rounded-xl bg-[#0b1120] border border-red-400/40 p-3 shadow-2xl text-[11px] leading-relaxed text-red-100"
                          >
                            <div className="flex items-start gap-2">
                              <ExclamationTriangleIcon className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                              <span>{unavailableMsg}</span>
                            </div>
                          </div>
                        )}

                        <div className="flex items-start justify-between gap-2.5">
                          <div className="flex items-start gap-3 min-w-0">
                            <div
                              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-transform duration-200 ${
                                isCardDisabled
                                  ? 'bg-white/5 text-slate-500 ring-1 ring-white/10'
                                  : isRoomChecked
                                  ? 'group-hover:scale-105 bg-amber-400/[0.18] text-amber-300 ring-1 ring-amber-400/40'
                                  : `group-hover:scale-105 ${wellClass}`
                              }`}
                            >
                              <Icon active={!isCardDisabled} className="w-5 h-5" />
                            </div>
                            <div className="min-w-0">
                              <p className={`text-sm font-bold truncate ${isCardDisabled ? 'text-slate-400' : isRoomChecked ? 'text-amber-50' : isSelected ? 'text-white' : 'text-slate-100'}`}>
                                {item.name}
                              </p>
                              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                {isRoomChecked ? (
                                  <span className="inline-flex items-center gap-1 rounded-lg bg-amber-500/20 border border-amber-400/40 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                                    Room-Checked
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/[0.05] border border-white/[0.08] px-2 py-0.5 text-[10px] font-medium text-slate-300">
                                    <span className={`w-1.5 h-1.5 rounded-full ${isCardDisabled ? 'bg-slate-500' : dotClass}`} />
                                    <span>{item.category}</span>
                                  </span>
                                )}
                                {isCardDisabled ? (
                                  <span className="inline-flex items-center gap-1 rounded-lg bg-red-500/15 border border-red-400/30 px-2 py-0.5 text-[10px] font-bold text-red-300">
                                    0/{totalQty} left · Fully Booked
                                  </span>
                                ) : isRoomChecked && isFullyBooked ? (
                                  <span className="inline-flex items-center gap-1 rounded-lg bg-amber-500/15 border border-amber-400/35 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                                    Slots busy · Check time
                                  </span>
                                ) : remainingQty < totalQty ? (
                                  <span className="inline-flex items-center gap-1 rounded-lg bg-amber-500/15 border border-amber-400/30 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                                    {remainingQty}/{totalQty} left
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/10 border border-emerald-400/25 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                                    {totalQty} available
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 transition-all ${
                            isCardDisabled
                              ? 'border-red-500/30 bg-red-500/10'
                              : isSelected
                              ? isRoomChecked
                                ? 'bg-amber-500 border-amber-400 shadow-sm shadow-amber-500/50'
                                : 'bg-teal-500 border-teal-400 shadow-sm shadow-teal-500/50'
                              : isRoomChecked
                              ? 'border-amber-400/45 group-hover:border-amber-300'
                              : 'border-white/20 group-hover:border-white/35'
                          }`}>
                            {isCardDisabled ? (
                              <span className="text-red-400 text-[10px] font-bold leading-none">×</span>
                            ) : isSelected ? (
                              <span className="text-white text-xs font-bold leading-none">✓</span>
                            ) : null}
                          </div>
                        </div>

                        <p className="text-xs text-slate-400 leading-relaxed flex-1">
                          {item.description}
                        </p>

                        <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-white/[0.07]">
                          <div className="flex flex-wrap gap-1.5">
                            {linkedRooms.length > 0 && (
                              <span
                                title={`Built into: ${linkedRooms.map((r) => r.venueLabel).join(', ')}`}
                                className="inline-flex items-center gap-1 rounded-lg border border-sky-400/30 bg-sky-500/10 px-2 py-1 text-[10px] font-semibold text-sky-200 tracking-tight"
                              >
                                <BuildingOffice2Icon className="w-3 h-3 text-sky-300" />
                                In {linkedRooms.length} room{linkedRooms.length === 1 ? '' : 's'}
                              </span>
                            )}
                            {(item.tags || []).map(tag => (
                              <span
                                key={tag}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#0a1020]/90 px-2 py-1 text-[10px] font-medium text-slate-300 tracking-tight"
                              >
                                <span className={`w-1 h-1 rounded-full ${isCardDisabled ? 'bg-slate-600' : isRoomChecked ? 'bg-amber-400' : dotClass}`} />
                                {tag}
                              </span>
                            ))}
                          </div>

                          {!isCardDisabled && isSelected && maxSelectableQty > 1 && (
                            <div
                              className="flex items-center gap-1 bg-[#0a1020] border border-primary-500/40 rounded-xl px-1.5 py-0.5 shrink-0"
                              onClick={e => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={() => changeItemQty(item.id, -1, maxSelectableQty)}
                                className="w-6 h-6 rounded-lg text-slate-300 hover:bg-white/10 font-bold text-sm"
                              >
                                -
                              </button>
                              <span className="text-xs font-bold text-white min-w-[18px] text-center font-mono">
                                {selectedItem.quantity}
                              </span>
                              <button
                                type="button"
                                disabled={selectedItem.quantity >= maxSelectableQty}
                                onClick={() => changeItemQty(item.id, 1, maxSelectableQty)}
                                className="w-6 h-6 rounded-lg text-slate-300 hover:bg-white/10 disabled:opacity-35 font-bold text-sm"
                              >
                                +
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <ErrorMsg msg={errors.items} />

                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={formData.items.length === 0}
                    onClick={handleProceedToStep1}
                  >
                    Continue →
                  </button>
                </div>
              </div>
            )}

            {/* STEP 1: Equipment Booking Details */}
            {step === 1 && (
              <div className="space-y-5 animate-fade-in">
                <div className="rounded-2xl bg-[#0e1529]/90 border border-white/10 p-4 space-y-2.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Selected Hardware ({formData.items.length})
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {formData.items.map((item) => (
                      <EquipmentChip
                        key={item.id}
                        id={item.id}
                        name={item.name}
                        quantity={item.quantity}
                        selected
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <h2 className="text-xl font-bold text-white mb-1">
                    {isGeneratorOnlyBooking
                      ? 'Generator Booking Details'
                      : isPortableOnlyBooking
                      ? 'Portable Equipment Details & Room Allocation'
                      : 'Equipment Booking Details'}
                  </h2>
                  <p className="text-sm text-slate-400">
                    {isGeneratorOnlyBooking
                      ? 'Confirm time, Building 1 location, reason, and recipient details.'
                      : isPortableOnlyBooking
                      ? 'No room or time-overlap interference — assign directly to one of your booked rooms below, or choose any venue & time within daily stock.'
                      : 'Choose your venue/location and time slot — we\'ll check overlaps and show available equipped classrooms right after you select your time.'}
                  </p>
                </div>

                {/* Selected Date Summary Bar (Date was already selected on Step 0 — no duplicate date input) */}
                <div className="bg-amber-500/[0.09] border border-amber-400/25 rounded-2xl px-4 py-3 text-xs sm:text-sm text-amber-200 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-xl bg-amber-400/15 ring-1 ring-amber-400/25 flex items-center justify-center shrink-0">
                      <CalendarDaysIcon className="w-4 h-4 text-amber-300" />
                    </div>
                    <span>
                      Booking Date: <strong className="text-white">{formatDate(formData.date)}</strong>
                      <span className="text-amber-200/75 text-xs ml-2">(3-day advance verified)</span>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep(0)}
                    className="text-xs font-semibold text-amber-200 hover:text-white underline shrink-0"
                  >
                    Change Date
                  </button>
                </div>

                {/* GENERATOR-ONLY SIMPLIFIED FORM: Time -> Location (Building 1) */}
                {isGeneratorOnlyBooking ? (
                  <>
                    {/* Time */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                      <div className="input-group">
                        <label className="input-label" htmlFor="eq-start-time">Start Time *</label>
                        <select
                          id="eq-start-time"
                          className="input"
                          value={formData.startTime}
                          onChange={e => {
                            update({ startTime: e.target.value, endTime: '' });
                            clearErr('startTime');
                            clearErr('endTime');
                            clearErr('overlap');
                          }}
                        >
                          <option value="">— select —</option>
                          {TIME_SLOTS.map(t => <option key={t} value={t}>{t}</option>)}
                        </select>
                        <ErrorMsg msg={errors.startTime} />
                      </div>
                      <div className="input-group">
                        <label className="input-label" htmlFor="eq-end-time">End Time *</label>
                        <select
                          id="eq-end-time"
                          className="input"
                          value={formData.endTime}
                          onChange={e => {
                            update({ endTime: e.target.value });
                            clearErr('endTime');
                            clearErr('overlap');
                          }}
                          disabled={!formData.startTime}
                        >
                          <option value="">— select —</option>
                          {endTimeOptions.map(t => <option key={t} value={t}>{t}</option>)}
                        </select>
                        <ErrorMsg msg={errors.endTime} />
                      </div>
                    </div>

                    {/* Equipment Time-Slot Overlap Warning */}
                    {(equipmentTimeOverlaps.length > 0 || errors.overlap) && (
                      <div
                        id="equipment-overlap-error"
                        className="rounded-2xl bg-red-500/15 border border-red-500/45 p-4 flex items-start gap-3 animate-fade-in"
                      >
                        <ExclamationTriangleIcon className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
                        <div className="space-y-1 text-xs text-red-200">
                          <p className="font-bold text-red-300 text-sm">
                            Generator Booking Overlap Detected
                          </p>
                          <p className="whitespace-pre-line leading-relaxed">
                            {equipmentTimeOverlaps.length > 0
                              ? equipmentTimeOverlaps.join('\n')
                              : errors.overlap}
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Location Dropdown — Building 1 only */}
                    <div className="input-group">
                      <label className="input-label" htmlFor="eq-location">Location *</label>
                      <div className="relative">
                        <MapPinIcon className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <select
                          id="eq-location"
                          className="input pl-10"
                          value={formData.locationOption || 'Building 1'}
                          onChange={e => {
                            const val = e.target.value;
                            update({ locationOption: val, location: val });
                            clearErr('location');
                          }}
                        >
                          <option value="Building 1">Building 1</option>
                        </select>
                      </div>
                      <ErrorMsg msg={errors.location} />
                    </div>
                  </>
                ) : (
                  <>
                {/* Portable Equipment: Show User's Booked Rooms Summary for 1-Click Room Allocation Assignment */}
                {isPortableOnlyBooking && (
                  <div
                    id="user-booked-rooms-allocation-panel"
                    className="rounded-2xl bg-teal-500/[0.09] border border-teal-400/35 p-4 space-y-3 animate-fade-in"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-start gap-2.5">
                        <BuildingOffice2Icon className="w-5 h-5 text-teal-300 shrink-0 mt-0.5" />
                        <div>
                          <p className="text-sm font-bold text-teal-100">
                            Assign to Your Booked Room Allocation ({userBookedRooms.length})
                          </p>
                          <p className="text-xs text-teal-200/80 mt-0.5">
                            Portable equipment can be booked without room/time overlap interference (subject only to daily stock quantity). Pick one of your booked rooms below to auto-fill its venue, schedule, and details.
                          </p>
                        </div>
                      </div>
                      {formData.assignedRoomBookingId && (
                        <button
                          type="button"
                          onClick={handleClearAssignedRoom}
                          className="text-xs font-semibold text-slate-300 hover:text-white underline shrink-0 self-start sm:self-center"
                        >
                          Clear Room Link
                        </button>
                      )}
                    </div>

                    {formData.assignedRoomBookingId && formData.assignedRoomSummary && (
                      <div className="rounded-xl bg-emerald-500/15 border border-emerald-400/40 px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-emerald-100">
                        <CheckCircleIcon className="w-4 h-4 text-emerald-300 shrink-0" />
                        <span>
                          <strong>Assigned Room:</strong> {formData.assignedRoomSummary}
                        </span>
                      </div>
                    )}

                    {userBookedRooms.length === 0 ? (
                      <div className="rounded-xl bg-[#0b1120]/75 border border-white/10 px-3.5 py-3 text-xs text-slate-300">
                        No active upcoming room bookings found under your account ({user?.email}). You can still select any venue, date, and time below without overlap interference.
                      </div>
                    ) : (
                      <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
                        {userBookedRooms.map((rb) => {
                          const isAssigned = formData.assignedRoomBookingId === rb.id;
                          return (
                            <div
                              key={rb.id}
                              className={`rounded-xl p-3 border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-all ${
                                isAssigned
                                  ? 'bg-emerald-500/15 border-emerald-400/50 ring-1 ring-emerald-400/30'
                                  : rb.matchesSelectedDate
                                  ? 'bg-[#0b1120]/85 border-teal-400/35'
                                  : 'bg-[#0b1120]/65 border-white/10'
                              }`}
                            >
                              <div className="space-y-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-bold text-white text-xs sm:text-sm">
                                    {rb.venueLabel}
                                  </span>
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white/[0.07] text-slate-200 border border-white/10">
                                    {formatDate(rb.date)} · {rb.startTime} – {rb.endTime}
                                  </span>
                                  {rb.matchesSelectedDate && (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                                      Matches Selected Date
                                    </span>
                                  )}
                                  {!rb.meetsAdvanceRule && (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-400/30">
                                      Within 3-Day Window
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-slate-300">
                                  {rb.department ? <span className="text-primary-300 font-medium">{rb.department}</span> : null}
                                  {rb.department && rb.reason ? ' · ' : ''}
                                  <span>{rb.reason || 'Room Session'}</span>
                                  {rb.bookedFor ? <span className="text-slate-400"> · For: {rb.bookedFor}</span> : null}
                                </p>
                              </div>
                              <button
                                type="button"
                                disabled={!rb.meetsAdvanceRule}
                                onClick={() => handleAssignUserBookedRoom(rb)}
                                className={`btn-sm shrink-0 whitespace-nowrap ${
                                  isAssigned
                                    ? 'btn-success'
                                    : 'btn-secondary border-teal-400/45 text-teal-100 hover:bg-teal-500/20 disabled:opacity-45 disabled:cursor-not-allowed'
                                }`}
                              >
                                {isAssigned ? 'Assigned ✓' : 'Assign to This Room'}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* 1. FIRST: Location / Venue Selection (Buildings & Classrooms + Other) */}
                <div className="input-group">
                  <label className="input-label" htmlFor="eq-location">Venue / Location *</label>
                  <div className="relative">
                    <MapPinIcon className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <select
                      id="eq-location"
                      className="input pl-10"
                      value={formData.locationOption}
                      onChange={e => {
                        const val = e.target.value;
                        const nextLocation = val === 'Other' ? formData.customLocation : val;
                        const nextPatch = {
                          locationOption: val,
                          location: nextLocation,
                          assignedRoomBookingId: '',
                          assignedRoomSummary: '',
                          availableRoomsOverrideReason: '',
                        };
                        update(nextPatch);
                        setRoomSuggestionAckKey('');
                        clearErr('location');
                        clearErr('locationConflict');
                        clearErr('availableRoomsOverrideReason');
                        clearErr('duplicateItemReasons');
                        evaluateBookingConstraints(nextPatch);
                      }}
                    >
                      <option value="">— select venue / classroom —</option>
                      {Object.entries(BUILDINGS).map(([buildingName, rooms]) => {
                        const bShort = buildingName.replace(/ \(.+\)/, '').trim();
                        return (
                          <optgroup key={buildingName} label={buildingName} className="bg-surface-800 text-white">
                            {rooms.map(room => {
                              const label = `${bShort} - ${room}`;
                              return (
                                <option key={label} value={label}>
                                  {label}
                                </option>
                              );
                            })}
                          </optgroup>
                        );
                      })}
                      <optgroup label="Other Venue" className="bg-surface-800 text-white">
                        <option value="Other">Other (Specify location)</option>
                      </optgroup>
                    </select>
                  </div>
                  {formData.locationOption === 'Other' && (
                    <input
                      id="eq-custom-location"
                      type="text"
                      className="input mt-2.5 animate-fade-in"
                      placeholder="Type custom venue (e.g. Main Hall, Outdoor Lawn)…"
                      value={formData.customLocation}
                      onChange={e => {
                        update({ customLocation: e.target.value, location: e.target.value });
                        clearErr('location');
                      }}
                      onBlur={() => {
                        if (formData.customLocation.trim()) {
                          evaluateBookingConstraints({ location: formData.customLocation.trim() });
                        }
                      }}
                    />
                  )}
                  <ErrorMsg msg={errors.location} />

                  {/* Selected Classroom Built-In Facilities Summary */}
                  {selectedVenueInfo && (
                    <div className="mt-2.5 rounded-xl bg-[#0e1529]/90 border border-white/[0.08] p-3 text-xs space-y-2 animate-fade-in">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Built-In Equipment in {selectedVenueInfo.buildingShort} - {selectedVenueInfo.room}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        <span className={`px-2 py-0.5 rounded-md text-[11px] border ${
                          selectedVenueInfo.details.hasMonitor
                            ? 'bg-sky-500/15 text-sky-300 border-sky-500/25'
                            : 'bg-white/5 text-slate-500 border-white/5'
                        }`}>
                          {selectedVenueInfo.details.hasMonitor ? `${selectedVenueInfo.details.monitor} ✓` : 'No Monitor'}
                        </span>
                        <span className={`px-2 py-0.5 rounded-md text-[11px] border ${
                          selectedVenueInfo.details.hasProjector
                            ? 'bg-violet-500/15 text-violet-300 border-violet-500/25'
                            : 'bg-white/5 text-slate-500 border-white/5'
                        }`}>
                          {selectedVenueInfo.details.hasProjector ? `${selectedVenueInfo.details.projector} ✓` : 'No Projector'}
                        </span>
                        {selectedVenueInfo.details.chromecast && (
                          <span className="px-2 py-0.5 rounded-md text-[11px] bg-amber-500/15 text-amber-300 border border-amber-500/25">
                            Chromecast ✓
                          </span>
                        )}
                        {selectedVenueInfo.details.powerExtension && (
                          <span className="px-2 py-0.5 rounded-md text-[11px] bg-teal-500/15 text-teal-300 border border-teal-500/25">
                            Extension Cord ✓
                          </span>
                        )}
                        {(selectedVenueInfo.details.customTags || []).map((tag) => (
                          <span
                            key={tag}
                            className="px-2 py-0.5 rounded-md text-[11px] bg-fuchsia-500/15 text-fuchsia-300 border border-fuchsia-500/25"
                          >
                            {tag} ✓
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* 2. SECOND: Start & End Time Selection (Overlap check + Equipped Rooms Panel trigger ONLY after time is selected) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                  <div className="input-group">
                    <label className="input-label" htmlFor="eq-start-time">Start Time *</label>
                    <select
                      id="eq-start-time"
                      className="input"
                      value={formData.startTime}
                      onChange={e => {
                        update({ startTime: e.target.value, endTime: '' });
                        clearErr('startTime');
                        clearErr('endTime');
                        clearErr('overlap');
                        clearErr('locationConflict');
                        setRoomTimeConflictModalOpen(false);
                        setRoomSuggestionModalOpen(false);
                        setDuplicateModalOpen(false);
                      }}
                    >
                      <option value="">— select —</option>
                      {TIME_SLOTS.map(t => <option key={t} value={t}>{t}</option>)}
                    </select>
                    <ErrorMsg msg={errors.startTime} />
                  </div>
                  <div className="input-group">
                    <label className="input-label" htmlFor="eq-end-time">End Time *</label>
                    <select
                      id="eq-end-time"
                      className="input"
                      value={formData.endTime}
                      onChange={e => {
                        const nextEnd = e.target.value;
                        const nextPatch = { endTime: nextEnd };
                        update(nextPatch);
                        clearErr('endTime');
                        clearErr('overlap');
                        clearErr('locationConflict');
                        evaluateBookingConstraints(nextPatch);
                      }}
                      disabled={!formData.startTime}
                    >
                      <option value="">— select —</option>
                      {endTimeOptions.map(t => <option key={t} value={t}>{t}</option>)}
                    </select>
                    <ErrorMsg msg={errors.endTime} />
                  </div>
                </div>

                {/* 3. AFTER SELECTING TIME: Overlap Check & Available Equipped Rooms / Duplicate Panels */}
                {/* Room Time Conflict Warning (Hard Block when chosen room is already booked during this time) */}
                {roomTimeConflicts.length > 0 && (
                  <div
                    id="room-time-conflict-warning"
                    className="rounded-2xl bg-red-500/15 border border-red-500/45 p-4 space-y-3 animate-fade-in"
                  >
                    <div className="flex items-start gap-3">
                      <ExclamationTriangleIcon className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
                      <div className="flex-1 space-y-1.5 text-xs text-red-200">
                        <p className="font-bold text-red-300 text-sm">
                          Cannot Request {formData.items.map((i) => i.name).join(', ')} Here — Location Already Booked
                        </p>
                        <p className="text-red-200/90">
                          <strong>{formData.location}</strong> is already allocated for the following session on{' '}
                          <strong>{formatDate(formData.date)}</strong>:
                        </p>
                        <div className="space-y-1.5">
                          {roomTimeConflicts.map((c) => (
                            <div
                              key={c.id || `${c.startTime}-${c.endTime}`}
                              className="rounded-xl bg-[#0b1120]/85 border border-red-500/30 px-3 py-2 text-red-100"
                            >
                              <p className="font-semibold">
                                {c.reason}{c.department ? ` · ${c.department}` : ''}
                              </p>
                              <p className="text-red-200/90 mt-0.5">
                                Used by: <strong>{c.bookedFor}</strong> · Time: <strong>{c.startTime} – {c.endTime}</strong>
                              </p>
                            </div>
                          ))}
                        </div>
                        <div className="flex flex-wrap gap-2 pt-1">
                          <button
                            type="button"
                            onClick={handleChooseAnotherLocation}
                            className="btn-secondary btn-sm border-red-400/40 text-red-200 hover:bg-red-500/20"
                          >
                            Select Another Location
                          </button>
                          <button
                            type="button"
                            onClick={handleChooseAnotherTime}
                            className="btn-secondary btn-sm border-amber-400/40 text-amber-200 hover:bg-amber-500/20"
                          >
                            Change Time Slot
                          </button>
                        </div>
                      </div>
                    </div>
                    <ErrorMsg msg={errors.locationConflict} />
                  </div>
                )}

                {/* Equipment Time-Slot Overlap Warning (Blocks double-booking by date, time, stock & venue + suggests editing time/location) */}
                {(equipmentTimeOverlaps.length > 0 || errors.overlap) && (
                  <div
                    id="equipment-overlap-error"
                    className="rounded-2xl bg-red-500/15 border border-red-500/45 p-4 flex items-start gap-3 animate-fade-in"
                  >
                    <ExclamationTriangleIcon className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
                    <div className="space-y-2 text-xs text-red-200 flex-1">
                      <p className="font-bold text-red-300 text-sm">
                        Equipment Booking Overlap Detected
                      </p>
                      <p className="whitespace-pre-line leading-relaxed">
                        {equipmentTimeOverlaps.length > 0
                          ? equipmentTimeOverlaps.join('\n')
                          : errors.overlap}
                      </p>
                      <div className="flex flex-wrap gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={handleChooseAnotherTime}
                          className="btn-secondary btn-sm border-amber-400/40 text-amber-200 hover:bg-amber-500/20"
                        >
                          Edit Time Slot
                        </button>
                        <button
                          type="button"
                          onClick={handleChooseAnotherLocation}
                          className="btn-secondary btn-sm border-red-400/40 text-red-200 hover:bg-red-500/20"
                        >
                          Edit Location
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Available Equipped Classrooms Panel (Opens ONLY AFTER selecting Location + Start & End Time) */}
                {needsRoomSuggestionDecision && (
                  <div
                    id="available-equipped-rooms-banner"
                    className="rounded-2xl bg-emerald-500/10 border border-emerald-400/35 p-4 space-y-3.5 animate-fade-in"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="flex items-start gap-2.5">
                        <BuildingOffice2Icon className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                        <div className="text-xs">
                          <p className="font-bold text-emerald-200 text-sm">
                            Available Locations With This Equipment ({availableEquippedRooms.length}) — {formatDate(formData.date)}
                            {formData.startTime && formData.endTime && freeSlotEquippedRooms.length > 0
                              ? ` · ${freeSlotEquippedRooms.length} Free ${formData.startTime}–${formData.endTime}`
                              : ''}
                          </p>
                          <p className="text-emerald-200/80 mt-0.5">
                            {formData.location?.trim()
                              ? `${formData.location} does not include your requested built-in equipment. `
                              : ''}
                            Switch to one of the equipped classrooms below, or enter a compulsory reason to proceed and notify your supervisor via email chain.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setRoomSuggestionError('');
                          setRoomSuggestionModalOpen(true);
                        }}
                        className="btn-secondary btn-sm border-emerald-400/40 text-emerald-200 hover:bg-emerald-500/20 shrink-0"
                      >
                        Open Pop-Up ({availableEquippedRooms.length})
                      </button>
                    </div>

                    {/* Inline Equipped Locations List with Free Time Slots & Direct "Book This Room" Action */}
                    <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
                      {availableEquippedRooms.map((r) => (
                        <div
                          key={r.venueLabel}
                          className={`rounded-xl p-3 border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                            r.isFreeForRequestedSlot
                              ? 'bg-[#0b1120]/85 border-emerald-400/30'
                              : 'bg-[#0b1120]/65 border-white/10'
                          }`}
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-white text-xs sm:text-sm">
                                {r.buildingShort} - {r.room}
                              </span>
                              <span className="text-[11px] text-slate-400">
                                ({r.expandable ? `${r.capacity}–${r.maxCapacity}` : r.maxCapacity} seats)
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  r.isFreeForRequestedSlot
                                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                    : 'bg-sky-500/15 text-sky-300 border border-sky-500/25'
                                }`}
                              >
                                {r.isFreeForRequestedSlot ? `✓ Free ${formData.startTime}–${formData.endTime}` : 'Free Other Slots'}
                              </span>
                            </div>
                            <p className="text-[11px] text-primary-300">
                              <span className="text-slate-400">Built-In:</span> {r.matchedSummary}
                            </p>
                            <p className="text-[11px] text-slate-300">
                              <span className="text-slate-400">Available Times:</span>{' '}
                              <span className="font-medium text-emerald-200">{r.freeSlots.join(', ')}</span>
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleBookSuggestedRoom(r)}
                            className="btn-success btn-sm shrink-0 whitespace-nowrap"
                          >
                            Book This Room
                            <ArrowRightIcon className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>

                    {/* Compulsory Reason Box whenever user ignores the available equipped rooms above */}
                    <div className="rounded-xl bg-red-500/10 border border-red-400/35 p-3.5 space-y-2">
                      <div className="flex items-start gap-2">
                        <ExclamationTriangleIcon className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                        <div className="text-xs text-red-200">
                          <label
                            htmlFor="override-available-rooms-reason-inline"
                            className="block font-bold text-red-100"
                          >
                            Still proceeding with {formData.location?.trim() || 'this location'} (equipment not available here)? Reason is required *
                          </label>
                          <p className="text-[11px] text-red-200/80 mt-0.5">
                            You must provide a valid reason below to proceed. Your supervisor will automatically be notified in the booking email chain with your reason and the available equipped rooms.
                          </p>
                        </div>
                      </div>
                      <textarea
                        id="override-available-rooms-reason-inline"
                        rows={2}
                        required
                        className="input resize-none text-xs border-red-400/35 focus:ring-red-400/60"
                        placeholder={`Compulsory: explain why you cannot use the equipped rooms above and must book ${formData.location?.trim() || 'this location'}…`}
                        value={formData.availableRoomsOverrideReason || ''}
                        onChange={(e) => {
                          update({ availableRoomsOverrideReason: e.target.value });
                          clearErr('availableRoomsOverrideReason');
                          if (roomSuggestionError) setRoomSuggestionError('');
                        }}
                      />
                      <ErrorMsg msg={errors.availableRoomsOverrideReason} />
                    </div>
                  </div>
                )}

                {/* Inline Duplicate Equipment Warning & Reason Input Box (shown after selecting time when chosen classroom already has built-in item) */}
                {hasSelectedTimeWindow && roomTimeConflicts.length === 0 && roomEquipmentOverlaps.length > 0 && (
                  <div
                    id="duplicate-equipment-warning"
                    className="rounded-2xl bg-amber-500/10 border border-amber-400/40 p-4 space-y-3 animate-fade-in"
                  >
                    <div className="flex items-start gap-2.5">
                      <ExclamationTriangleIcon className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                      <div className="flex-1">
                        <p className="text-sm font-bold text-amber-200">
                          This classroom already has{' '}
                          {roomEquipmentOverlaps.map((o) => o.itemName).join(', ')}!
                        </p>
                        <p className="text-xs text-amber-200/80 mt-0.5">
                          Please explain why you need an additional unit, or remove it from your request.
                        </p>
                      </div>
                    </div>

                    <div className="space-y-3">
                      {roomEquipmentOverlaps.map((ov) => (
                        <div
                          key={ov.itemId}
                          className="rounded-xl bg-[#0b1120]/80 border border-amber-400/25 p-3 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <label
                              htmlFor={`dup-reason-inline-${ov.itemId}`}
                              className="text-xs font-semibold text-amber-200"
                            >
                              {ov.room} already has a {ov.itemName} ({ov.builtInLabel}). Why do you need another one? *
                            </label>
                            <button
                              type="button"
                              onClick={() => removeDuplicateItem(ov.itemId)}
                              className="text-[11px] font-semibold text-red-300 hover:text-red-200 underline"
                            >
                              Remove {ov.itemName}
                            </button>
                          </div>
                          <textarea
                            id={`dup-reason-inline-${ov.itemId}`}
                            rows={2}
                            className="input resize-none text-xs"
                            placeholder={`Explain why you need an extra ${ov.itemName} in ${ov.room}…`}
                            value={(formData.duplicateItemReasons || {})[ov.itemId] || ''}
                            onChange={(e) => updateDuplicateReason(ov.itemId, e.target.value)}
                          />
                        </div>
                      ))}
                    </div>
                    <ErrorMsg msg={errors.duplicateItemReasons} />
                  </div>
                )}

                {/* Department (omitted for Generator-only booking) */}
                <div className="input-group">
                  <label className="input-label" htmlFor="eq-department">Select Department *</label>
                  <select
                    id="eq-department"
                    className="input"
                    value={formData.department}
                    onChange={e => { update({ department: e.target.value }); clearErr('department'); }}
                  >
                    <option value="">— select department —</option>
                    {DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}
                  </select>
                  <ErrorMsg msg={errors.department} />
                </div>
                  </>
                )}

                {/* Reason */}
                <div className="input-group">
                  <label className="input-label" htmlFor="eq-reason">Reason for Booking *</label>
                  <select
                    id="eq-reason"
                    className="input"
                    value={formData.reasonCategory}
                    onChange={e => {
                      const val = e.target.value;
                      update({ reasonCategory: val, reason: val === 'Other' ? formData.customReason : val });
                      clearErr('reason');
                    }}
                  >
                    <option value="">— select reason —</option>
                    {BOOKING_REASONS.map(r => <option key={r} value={r}>{r}</option>)}
                  </select>
                  {formData.reasonCategory === 'Other' && (
                    <input
                      type="text"
                      className="input mt-2.5 animate-fade-in"
                      placeholder="Type your reason…"
                      value={formData.customReason}
                      onChange={e => { update({ customReason: e.target.value, reason: e.target.value }); clearErr('reason'); }}
                    />
                  )}
                  <ErrorMsg msg={errors.reason} />
                </div>

                {/* Special Requirement */}
                <div className="input-group">
                  <label className="input-label" htmlFor="eq-special">
                    Special Requirement <span className="text-slate-500 font-normal">(Optional)</span>
                  </label>
                  <textarea
                    id="eq-special"
                    rows={2}
                    className="input resize-none"
                    placeholder="e.g. Setup support needed 30 mins prior, specific adapters…"
                    value={formData.specialRequirement}
                    onChange={e => update({ specialRequirement: e.target.value })}
                  />
                </div>

                {/* Book For (@scot.lk emails) */}
                <div className="input-group">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <label className="input-label mb-0" htmlFor="eq-book-for">Book For (@{ALLOWED_DOMAIN} emails) *</label>
                    {user?.email && !formData.bookForEmails.includes(user.email.toLowerCase()) && (
                      <button
                        type="button"
                        onClick={() => addEmailToList(user.email)}
                        className="text-[11px] font-semibold text-primary-400 hover:text-primary-300"
                      >
                        + Add Myself ({user.email})
                      </button>
                    )}
                  </div>
                  <div className="flex gap-2 mt-1.5">
                    <div className="relative flex-1">
                      <EnvelopeIcon className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="eq-book-for"
                        type="email"
                        className="input pl-10"
                        placeholder={`e.g. staff@${ALLOWED_DOMAIN}`}
                        value={newEmail}
                        onChange={e => { setNewEmail(e.target.value); if (emailInputError) setEmailInputError(''); }}
                        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addEmailToList(newEmail); } }}
                      />
                    </div>
                    <button type="button" onClick={() => addEmailToList(newEmail)} className="btn-secondary">
                      Add
                    </button>
                  </div>
                  {emailInputError && <p className="text-xs text-red-400 mt-1">{emailInputError}</p>}
                  {formData.bookForEmails.length > 0 && (
                    <div className="flex flex-wrap gap-2 mt-2">
                      {formData.bookForEmails.map((em, idx) => (
                        <span key={em} className="bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 rounded-full px-3 py-1 text-xs flex items-center gap-2">
                          {em}
                          <button
                            type="button"
                            onClick={() => update({ bookForEmails: formData.bookForEmails.filter((_, i) => i !== idx) })}
                            className="hover:text-white font-bold"
                          >
                            &times;
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  <ErrorMsg msg={errors.bookForEmails} />
                </div>

                {/* Supervisor Email */}
                <div className="input-group">
                  <label className="input-label" htmlFor="eq-supervisor">Supervisor Email *</label>
                  <select
                    id="eq-supervisor"
                    className="input"
                    value={formData.supervisorEmail}
                    onChange={e => { update({ supervisorEmail: e.target.value }); clearErr('supervisorEmail'); }}
                  >
                    <option value="">— select supervisor —</option>
                    {SUPERVISOR_EMAILS.map(em => <option key={em} value={em}>{em}</option>)}
                  </select>
                  <ErrorMsg msg={errors.supervisorEmail} />
                </div>

                <div className="flex flex-col-reverse sm:flex-row sm:justify-between gap-2.5 pt-2">
                  <button type="button" className="btn-secondary w-full sm:w-auto" onClick={() => setStep(0)}>← Back</button>
                  <button type="button" className="btn-primary w-full sm:w-auto" onClick={handleProceedToReview}>Review →</button>
                </div>
              </div>
            )}

            {/* STEP 2: Review & Confirm */}
            {step === 2 && (
              <div className="space-y-6 animate-fade-in">
                <div>
                  <h2 className="text-xl font-bold text-white mb-1">Review Equipment Booking</h2>
                  <p className="text-sm text-slate-400">Confirm the equipment items and booking details below.</p>
                </div>

                <div className="bg-[#0e1529]/90 rounded-2xl p-5 border border-white/[0.08] space-y-2.5 text-sm">
                  <div className="flex flex-col sm:flex-row sm:justify-between gap-2.5 pb-3 border-b border-white/[0.07]">
                    <span className="text-xs text-slate-400 font-medium">Equipment Items</span>
                    <div className="flex flex-wrap sm:justify-end gap-2">
                      {formData.items.map(i => (
                        <EquipmentChip
                          key={i.id}
                          id={i.id}
                          name={i.name}
                          quantity={i.quantity}
                          selected
                        />
                      ))}
                    </div>
                  </div>
                  {[
                    ['Date', formatDate(formData.date)],
                    ['Time', `${formData.startTime} – ${formData.endTime}`],
                    ['Venue / Location', formData.location],
                    ...(formData.assignedRoomSummary
                      ? [['Assigned Room Allocation', formData.assignedRoomSummary]]
                      : []),
                    ...(roomEquipmentOverlaps.length > 0
                      ? [[
                          'Extra Equipment Justification',
                          roomEquipmentOverlaps
                            .map((ov) => `${ov.itemName} (Room has ${ov.builtInLabel}): ${(formData.duplicateItemReasons || {})[ov.itemId] || ''}`)
                            .join(' | '),
                        ]]
                      : []),
                    ...(needsRoomSuggestionDecision && formData.availableRoomsOverrideReason?.trim()
                      ? [[
                          'Reason for Not Using Available Equipped Room',
                          formData.availableRoomsOverrideReason.trim(),
                        ]]
                      : []),
                    ...(formData.department ? [['Department', formData.department]] : []),
                    ['Reason', formData.reasonCategory === 'Other' ? formData.customReason : formData.reasonCategory],
                    ...(formData.specialRequirement?.trim() ? [['Special Requirement', formData.specialRequirement.trim()]] : []),
                    ['Book For', formData.bookForEmails.join(', ')],
                    ['Supervisor Email', formData.supervisorEmail],
                  ].map(([lbl, val]) => (
                    <div key={lbl} className="flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-4 py-2 border-b border-white/6 last:border-0">
                      <span className="text-xs text-slate-500 shrink-0">{lbl}</span>
                      <span className="text-slate-200 font-medium sm:text-right break-words">{val}</span>
                    </div>
                  ))}
                </div>

                {needsRoomSuggestionDecision && (
                  <div className="rounded-xl bg-amber-500/10 border border-amber-400/35 p-3.5 text-xs text-amber-200 flex items-start gap-2.5">
                    <ExclamationTriangleIcon className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold text-amber-100">
                        Supervisor Notification Will Be Sent ({formData.supervisorEmail})
                      </p>
                      <p className="text-amber-200/85 mt-0.5 leading-relaxed">
                        Your supervisor will automatically receive an alert listing your equipment booking along with the{' '}
                        <span className="font-semibold text-white">{availableEquippedRooms.length} available equipped room{availableEquippedRooms.length > 1 ? 's' : ''}</span>{' '}
                        and their open time slots on {formatDate(formData.date)}.
                      </p>
                    </div>
                  </div>
                )}

                <div className="flex flex-col-reverse sm:flex-row sm:justify-between gap-2.5 pt-2">
                  <button type="button" className="btn-secondary w-full sm:w-auto" onClick={() => setStep(1)} disabled={submitting}>← Back</button>
                  <button type="button" className="btn-primary btn-lg w-full sm:w-auto" onClick={handleSubmit} disabled={submitting}>
                    {submitting ? <><Spinner size="sm" /> Submitting…</> : '🚀 Confirm Equipment Booking'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: ALL EQUIPMENT BOOKINGS LIST (User's own only; Admin sees all) */}
      {activeTab === 'list' && (
        <div className="space-y-4 animate-fade-in">
          {/* Scope Notice */}
          <div className="flex items-center justify-between gap-2 px-1">
            <p className="text-xs text-slate-400">
              {canSeeAll
                ? `Admin View · Showing all staff equipment bookings (${visibleBookings.length})`
                : `Showing your equipment bookings only (${visibleBookings.length})`}
            </p>
          </div>

          {/* Filters */}
          <div className="glass-dark p-4 flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <MagnifyingGlassIcon className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                className="input pl-10"
                placeholder="Search by equipment, venue, department, person…"
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>
            <select
              className="input sm:w-56"
              value={filterItem}
              onChange={e => setFilterItem(e.target.value)}
            >
              <option value="All">All Equipment Types</option>
              {catalogItems.map(item => (
                <option key={item.id} value={item.name}>{item.name}</option>
              ))}
            </select>
          </div>

          {bookingsLoading ? (
            <div className="space-y-3">
              {[1, 2, 3].map(i => <div key={i} className="animate-pulse bg-white/5 h-24 rounded-2xl" />)}
            </div>
          ) : filteredList.length === 0 ? (
            <div className="glass">
              <EmptyState
                icon={WrenchScrewdriverIcon}
                title="No equipment bookings found"
                description="Click '+ New Booking' to reserve equipment (3 days in advance)."
              />
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-4">
              {filteredList.map(b => {
                const isOwner = user && b.userId === user.uid;
                const canCancel = isOwner && (b.status === BOOKING_STATUS.APPROVED || b.status === BOOKING_STATUS.PENDING);
                return (
                  <div key={b.id} className="rounded-2xl bg-[#0e1529]/90 border border-white/[0.08] hover:border-white/[0.15] transition-all p-5 flex flex-col gap-3.5 shadow-inner">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap gap-2">
                        {(b.items || []).map((item, idx) => (
                          <EquipmentChip
                            key={`${b.id}-${idx}`}
                            id={item.id}
                            name={item.name}
                            quantity={item.quantity || 1}
                            selected
                          />
                        ))}
                      </div>
                      <Badge status={b.status} />
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs text-slate-300">
                      <span className="flex items-center gap-1.5">
                        <CalendarDaysIcon className="w-4 h-4 text-slate-500 shrink-0" />
                        {formatDate(b.date)}
                      </span>
                      <span className="flex items-center gap-1.5">
                        <ClockIcon className="w-4 h-4 text-slate-500 shrink-0" />
                        {b.startTime} – {b.endTime}
                      </span>
                      <span className="flex items-center gap-1.5 col-span-2 truncate">
                        <MapPinIcon className="w-4 h-4 text-slate-500 shrink-0" />
                        {b.location} {b.department ? `· ${b.department}` : ''}
                      </span>
                    </div>

                    <div className="text-xs text-slate-400 space-y-1 pt-2 border-t border-white/8">
                      <p><span className="text-slate-500">Book For:</span> <span className="text-emerald-300">{b.bookedFor || b.userEmail}</span></p>
                      <p><span className="text-slate-500">Supervisor:</span> {b.supervisorEmail}</p>
                      <p><span className="text-slate-500">Reason:</span> {b.reason}</p>
                      {b.assignedRoomSummary && (
                        <p className="text-teal-300">
                          <span className="text-teal-400 font-semibold">Assigned Room:</span> {b.assignedRoomSummary}
                        </p>
                      )}
                      {b.duplicateEquipmentNote && (
                        <p className="text-amber-300">
                          <span className="text-amber-500 font-semibold">Extra Equipment Reason:</span> {b.duplicateEquipmentNote}
                        </p>
                      )}
                      {b.skippedAvailableRoomsReason && (
                        <p className="text-sky-300">
                          <span className="text-sky-400 font-semibold">Location-Only Reason:</span> {b.skippedAvailableRoomsReason}
                        </p>
                      )}
                      {b.specialRequirement && (
                        <p className="text-amber-300"><span className="text-amber-500">Special Req:</span> {b.specialRequirement}</p>
                      )}
                    </div>

                    {canCancel && (
                      <div className="pt-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => setToCancel(b.id)}
                          className="btn-danger btn-sm"
                        >
                          <TrashIcon className="w-3.5 h-3.5" />
                          Cancel Booking
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Pop-Up Modal: Requested Location / Room Already Booked During Time Frame */}
      <Modal
        isOpen={roomTimeConflictModalOpen && roomTimeConflicts.length > 0}
        onClose={() => setRoomTimeConflictModalOpen(false)}
        title="Location Already Booked During This Time"
        size="md"
      >
        <div className="space-y-4 animate-fade-in">
          <div className="flex items-start gap-3 rounded-xl bg-red-500/15 border border-red-500/40 p-3.5">
            <ExclamationTriangleIcon className="w-6 h-6 text-red-400 shrink-0 mt-0.5" />
            <div className="text-sm text-red-100 space-y-1">
              <p className="font-bold text-red-200">
                You cannot request {formData.items.map((i) => i.name).join(', ')} for{' '}
                {formData.location} at this time.
              </p>
              <p className="text-xs text-red-200/85 leading-relaxed">
                This location is already allocated for the following session on{' '}
                <strong>{formatDate(formData.date)}</strong>. Please select another location or another time slot.
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            {roomTimeConflicts.map((c) => (
              <div
                key={c.id || `${c.startTime}-${c.endTime}`}
                className="rounded-xl bg-surface-900/90 border border-red-500/30 p-3.5 text-xs space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-white text-sm">
                    {c.buildingShort} - {c.room}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-red-500/20 text-red-300 border border-red-500/35 font-mono font-bold">
                    {c.startTime} – {c.endTime}
                  </span>
                </div>
                <p className="text-slate-300">
                  <span className="text-slate-500">Session:</span>{' '}
                  <strong>{c.reason}</strong>
                  {c.department ? ` (${c.department})` : ''}
                </p>
                <p className="text-emerald-300">
                  <span className="text-slate-500">Used by:</span>{' '}
                  <strong>{c.bookedFor}</strong>
                  {c.bookedByEmail && c.bookedByEmail !== c.bookedFor
                    ? ` (booked by ${c.bookedByEmail})`
                    : ''}
                </p>
              </div>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <button
              type="button"
              id="conflict-choose-location-btn"
              onClick={handleChooseAnotherLocation}
              className="btn-primary flex-1"
            >
              Select Another Location
            </button>
            <button
              type="button"
              id="conflict-choose-time-btn"
              onClick={handleChooseAnotherTime}
              className="btn-secondary flex-1"
            >
              Change Time Slot
            </button>
          </div>
        </div>
      </Modal>

      {/* Pop-Up Modal: Equipped Rooms Available on Selected Date (Suggest Room Booking or Escalate to Supervisor) */}
      <Modal
        isOpen={roomSuggestionModalOpen && needsRoomSuggestionDecision && roomTimeConflicts.length === 0}
        onClose={() => setRoomSuggestionModalOpen(false)}
        title="Rooms With This Equipment Are Available!"
        size="lg"
      >
        <div className="space-y-4 animate-fade-in">
          <div className="flex items-start gap-3 rounded-xl bg-emerald-500/15 border border-emerald-400/35 p-3.5">
            <BuildingOffice2Icon className="w-6 h-6 text-emerald-400 shrink-0 mt-0.5" />
            <div className="text-sm text-emerald-100">
              <p className="font-bold text-emerald-200">
                Save setup time — book a classroom that already has this equipment built in!
              </p>
              <p className="text-xs text-emerald-200/85 mt-1 leading-relaxed">
                On <span className="font-semibold text-white">{formatDate(formData.date)}</span>
                {formData.startTime && formData.endTime
                  ? ` (${formData.startTime} – ${formData.endTime})`
                  : ''}
                , the following rooms already include your requested equipment and have open time slots.
              </p>
            </div>
          </div>

          {/* Available Equipped Rooms List */}
          <div className="max-h-64 overflow-y-auto space-y-2.5 pr-1">
            {availableEquippedRooms.map((r) => (
              <div
                key={r.venueLabel}
                className={`rounded-xl p-3.5 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  r.isFreeForRequestedSlot
                    ? 'bg-emerald-500/10 border-emerald-400/35'
                    : 'bg-surface-900/80 border-white/10'
                }`}
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-white text-sm">
                      {r.buildingShort} - {r.room}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      ({r.expandable ? `${r.capacity}–${r.maxCapacity}` : r.maxCapacity} seats)
                    </span>
                    {formData.startTime && formData.endTime && (
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          r.isFreeForRequestedSlot
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            : 'bg-sky-500/15 text-sky-300 border border-sky-500/25'
                        }`}
                      >
                        {r.isFreeForRequestedSlot ? (
                          <>
                            <CheckCircleIcon className="w-3 h-3" />
                            Free {formData.startTime}–{formData.endTime}
                          </>
                        ) : (
                          'Free Other Slots'
                        )}
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-primary-300">
                    <span className="text-slate-400">Built-In:</span> {r.matchedSummary}
                  </p>
                  <p className="text-xs text-slate-300">
                    <span className="text-slate-400">Available Times:</span>{' '}
                    <span className="font-medium text-emerald-200">{r.freeSlots.join(', ')}</span>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => handleBookSuggestedRoom(r)}
                  className="btn-success btn-sm shrink-0 whitespace-nowrap"
                >
                  Book This Room
                  <ArrowRightIcon className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          {/* Override Option — Escalates Automatically to User's Supervisor */}
          <div className="rounded-xl bg-red-500/10 border border-red-500/35 p-4 space-y-2.5">
            <div className="flex items-start gap-2.5">
              <ExclamationTriangleIcon className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
              <div className="text-xs text-red-200">
                <p className="font-bold text-red-300">
                  Still want to proceed without taking an available equipped room?
                </p>
                <p className="mt-0.5 leading-relaxed text-red-200/85">
                  If you continue with portable equipment instead, a notification will automatically be emailed to your Supervisor
                  {formData.supervisorEmail ? ` (${formData.supervisorEmail})` : ''} showing your booking AND all available equipped rooms &amp; free time slots listed above.
                </p>
              </div>
            </div>

            <div>
              <label
                htmlFor="override-available-rooms-reason"
                className="block text-xs font-semibold text-white mb-1.5"
              >
                Why can&apos;t you use one of the available equipped rooms above? *
              </label>
              <textarea
                id="override-available-rooms-reason"
                rows={2}
                className="input resize-none text-xs"
                placeholder="e.g. Lab equipment is only in E&E Lab / Outdoor event / Specific hall required…"
                value={formData.availableRoomsOverrideReason || ''}
                onChange={(e) => {
                  update({ availableRoomsOverrideReason: e.target.value });
                  if (roomSuggestionError) setRoomSuggestionError('');
                }}
              />
              {roomSuggestionError && (
                <p className="text-xs text-red-400 mt-1 animate-fade-in">{roomSuggestionError}</p>
              )}
            </div>

            <div className="flex flex-col-reverse sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setRoomSuggestionModalOpen(false)}
                className="btn-secondary flex-1"
              >
                Go Back &amp; Edit
              </button>
              <button
                type="button"
                id="confirm-override-equipped-rooms-btn"
                onClick={handleConfirmRoomSuggestionOverride}
                className="btn-danger flex-1"
              >
                Proceed Anyway &amp; Notify Supervisor
              </button>
            </div>
          </div>
        </div>
      </Modal>

      {/* Pop-Up Modal: Classroom Already Has Selected Equipment */}
      <Modal
        isOpen={duplicateModalOpen && roomEquipmentOverlaps.length > 0 && roomTimeConflicts.length === 0}
        onClose={() => setDuplicateModalOpen(false)}
        title="Classroom Already Has This Equipment"
        size="md"
      >
        <div className="space-y-4 animate-fade-in">
          <div className="flex items-start gap-3 rounded-xl bg-amber-500/15 border border-amber-400/35 p-3.5">
            <ExclamationTriangleIcon className="w-6 h-6 text-amber-400 shrink-0 mt-0.5" />
            <div className="text-sm text-amber-100">
              <p className="font-bold text-amber-200">
                {selectedVenueInfo
                  ? `${selectedVenueInfo.buildingShort} - ${selectedVenueInfo.room}`
                  : formData.location}{' '}
                already has{' '}
                {roomEquipmentOverlaps.map((ov) => `${ov.itemName} (${ov.builtInLabel})`).join(', ')}.
              </p>
              <p className="text-xs text-amber-200/80 mt-1">
                Please provide a reason explaining why you need an additional one, or remove the duplicate item from your booking.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {roomEquipmentOverlaps.map((ov) => (
              <div
                key={ov.itemId}
                className="rounded-xl bg-surface-900/80 border border-white/10 p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor={`dup-reason-modal-${ov.itemId}`}
                    className="text-xs font-semibold text-white"
                  >
                    This classroom already has a {ov.itemName}. Why do you need another one? *
                  </label>
                  <button
                    type="button"
                    onClick={() => removeDuplicateItem(ov.itemId)}
                    className="text-[11px] font-semibold text-red-400 hover:text-red-300 shrink-0"
                  >
                    Remove
                  </button>
                </div>
                <textarea
                  id={`dup-reason-modal-${ov.itemId}`}
                  rows={3}
                  className="input resize-none text-sm"
                  placeholder={`e.g. Need an extra ${ov.itemName} for dual display / backup / larger setup…`}
                  value={(formData.duplicateItemReasons || {})[ov.itemId] || ''}
                  onChange={(e) => updateDuplicateReason(ov.itemId, e.target.value)}
                />
              </div>
            ))}
          </div>

          {duplicateModalError && (
            <p className="text-xs text-red-400 animate-fade-in">{duplicateModalError}</p>
          )}

          <div className="flex flex-col-reverse sm:flex-row gap-2.5 pt-1">
            <button
              type="button"
              onClick={removeAllDuplicateItems}
              className="btn-secondary flex-1 text-red-300 border-red-500/30 hover:bg-red-500/15"
            >
              Remove Duplicate {roomEquipmentOverlaps.length > 1 ? 'Items' : 'Item'}
            </button>
            <button
              type="button"
              id="confirm-duplicate-reason-btn"
              onClick={handleConfirmDuplicateModal}
              className="btn-primary flex-1"
            >
              Save Reason & Continue
            </button>
          </div>
        </div>
      </Modal>

      {(() => {
        const cancelTarget = allBookings.find((b) => b.id === toCancel) || null;
        return (
          <ConfirmDialog
            isOpen={!!toCancel}
            onClose={() => setToCancel(null)}
            onConfirm={handleCancelBooking}
            loading={cancelling}
            title="Cancel Equipment Booking"
            message="Are you sure you want to cancel this equipment booking? The items will immediately be released for other staff."
            confirmLabel="Yes, Cancel"
            danger
          >
            {cancelTarget && (
              <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3 text-xs text-slate-300 space-y-1">
                <p className="font-semibold text-white">{cancelTarget.itemsSummary}</p>
                <p className="text-slate-400">
                  {formatDate(cancelTarget.date)} · {cancelTarget.startTime} – {cancelTarget.endTime}
                </p>
                {cancelTarget.location && (
                  <p className="text-slate-400">Venue: {cancelTarget.location}</p>
                )}
              </div>
            )}
          </ConfirmDialog>
        );
      })()}
    </div>
  );
};

export default BookEquipmentPage;
