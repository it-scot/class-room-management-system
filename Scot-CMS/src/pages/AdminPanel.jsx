// src/pages/AdminPanel.jsx
// Admin panel: manage Room Bookings & Equipment Bookings, approve/reject,
// monitor live Supporting Staff KPIs, and download Executive PDF, Excel (.xlsx) & CSV reports.

import React, { useState, useMemo, useEffect } from 'react';
import { useBookings } from '../hooks/useBookings';
import { useAllEquipmentBookings } from '../hooks/useEquipmentBookings';
import { useEquipmentCatalog } from '../hooks/useEquipmentCatalog';
import { useRoomFacilities } from '../hooks/useRoomFacilities';
import { useAuth } from '../store/AuthContext';
import { updateBookingStatus } from '../services/bookingService';
import { updateEquipmentBookingStatus } from '../services/equipmentBookingService';
import {
  subscribeToStaffAcknowledgements,
  subscribeToRoomReadiness,
  subscribeToOverdueWarnings,
} from '../services/staffTrackingService';
import {
  saveEquipmentCatalogItem,
  removeEquipmentCatalogItem,
} from '../services/equipmentCatalogService';
import {
  saveRoomFacilityConfig,
  resetRoomFacilityConfig,
} from '../services/roomFacilitiesService';
import { getEquipmentVisual } from '../components/booking/EquipmentIcons';
import RoomFacilityTags, { RoomCapacityBadge } from '../components/booking/RoomFacilityTags';
import {
  sendStatusUpdateEmail,
  sendEquipmentStatusUpdateEmail,
} from '../services/emailService';
import { updateSheetStatus } from '../services/sheetsService';
import {
  downloadEquipmentExcelReport,
  downloadRoomExcelReport,
} from '../utils/excelExport';
import {
  downloadComprehensiveKPIReportPDF,
  downloadEquipmentBookingsPDF,
} from '../utils/pdfExport';
import {
  buildStaffKPIReport,
  formatLeadTime,
  formatTurnaround,
} from '../utils/kpiAnalytics';
import Badge from '../components/common/Badge';
import Spinner from '../components/common/Spinner';
import Modal from '../components/common/Modal';
import ConfirmDialog from '../components/common/ConfirmDialog';
import EmptyState from '../components/common/EmptyState';
import { formatDate, todayStr } from '../utils/dateHelpers';
import { BOOKING_STATUS, BUILDINGS } from '../utils/constants';
import { format, subDays, startOfMonth } from 'date-fns';
import {
  FunnelIcon,
  CheckCircleIcon,
  XCircleIcon,
  MagnifyingGlassIcon,
  ShieldCheckIcon,
  ArrowDownTrayIcon,
  AcademicCapIcon,
  WrenchScrewdriverIcon,
  TableCellsIcon,
  PlusIcon,
  TrashIcon,
  CubeIcon,
  PencilSquareIcon,
  DocumentChartBarIcon,
  DocumentArrowDownIcon,
  ExclamationTriangleIcon,
  ClockIcon,
  BuildingOffice2Icon,
  TagIcon,
  ArrowPathIcon,
} from '@heroicons/react/24/outline';
import toast from 'react-hot-toast';

const STATUS_FILTERS = ['All', BOOKING_STATUS.PENDING, BOOKING_STATUS.APPROVED, BOOKING_STATUS.REJECTED, BOOKING_STATUS.CANCELLED];
const EQUIPMENT_CATEGORIES = ['Power', 'AV Equipment', 'Media', 'Audio', 'Accessories', 'Classroom', 'General'];

const EMPTY_CATALOG_FORM = {
  id: '',
  name: '',
  category: 'AV Equipment',
  maxQuantity: 1,
  description: '',
  tags: '',
};

const AdminPanel = () => {
  const { user } = useAuth();
  const { bookings: roomBookings, loading: roomsLoading } = useBookings(true);
  const { bookings: equipmentBookings, loading: eqLoading } = useAllEquipmentBookings();
  const { items: catalogItems, loading: catalogLoading } = useEquipmentCatalog();
  const { facilities: roomFacilities, loading: facilitiesLoading, getDetails: getRoomFacilityDetails } = useRoomFacilities();

  const [activeTab, setActiveTab] = useState('rooms'); // 'rooms' | 'equipment' | 'catalog' | 'rooms_config' | 'tracking'
  const [roomBuildingFilter, setRoomBuildingFilter] = useState('All');
  const [roomTagModal, setRoomTagModal] = useState({ isOpen: false, building: '', room: '' });
  const [roomTagForm, setRoomTagForm] = useState({
    hasMonitor: false,
    monitor: '',
    hasProjector: false,
    projector: '',
    chromecast: false,
    powerExtension: false,
    expandable: false,
    capacity: 24,
    maxCapacity: 24,
    customTags: [],
  });
  const [newCustomTagInput, setNewCustomTagInput] = useState('');
  const [roomTagSaving, setRoomTagSaving] = useState(false);
  const [kpiDateFrom, setKpiDateFrom] = useState(() => todayStr());
  const [kpiDateTo, setKpiDateTo] = useState(() => todayStr());
  const [kpiCategoryFilter, setKpiCategoryFilter] = useState('all'); // 'all' | 'room' | 'equipment' | 'overdue'
  const [staffAcks, setStaffAcks] = useState([]);
  const [roomReadinessMap, setRoomReadinessMap] = useState({});
  const [overdueWarningsMap, setOverdueWarningsMap] = useState({});
  const [filter, setFilter] = useState('All');

  // Real-time staff acknowledgement, room readiness, and overdue SLA warning listeners
  // Active across the Admin Panel so KPI PDF exports always contain up-to-the-second mobile data.
  useEffect(() => {
    const unsubAcks = subscribeToStaffAcknowledgements(setStaffAcks);
    const unsubReady = subscribeToRoomReadiness(setRoomReadinessMap);
    const unsubWarn = subscribeToOverdueWarnings(setOverdueWarningsMap);
    return () => {
      unsubAcks();
      unsubReady();
      unsubWarn();
    };
  }, []);
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [updating, setUpdating] = useState({});

  // Equipment Catalog Modal state
  const [catalogModalOpen, setCatalogModalOpen] = useState(false);
  const [catalogForm, setCatalogForm] = useState(EMPTY_CATALOG_FORM);
  const [catalogSaving, setCatalogSaving] = useState(false);
  const [catalogToDelete, setCatalogToDelete] = useState(null);

  // Modal state
  const [actionModal, setActionModal] = useState({ isOpen: false, bookingId: null, status: null, type: 'room' });
  const [adminReason, setAdminReason] = useState('');

  // Filtered Room Bookings
  const filteredRooms = useMemo(() => {
    let list = roomBookings;
    if (filter !== 'All') list = list.filter(b => b.status === filter);
    if (dateFrom) list = list.filter(b => b.date >= dateFrom);
    if (dateTo) list = list.filter(b => b.date <= dateTo);
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(b =>
        (b.room || '').toLowerCase().includes(q) ||
        (b.userName || '').toLowerCase().includes(q) ||
        (b.userEmail || '').toLowerCase().includes(q) ||
        (b.bookedFor || '').toLowerCase().includes(q) ||
        (b.inPersonLecturers || '').toLowerCase().includes(q) ||
        (b.supervisorEmail || '').toLowerCase().includes(q) ||
        (b.building || '').toLowerCase().includes(q) ||
        (b.reason || '').toLowerCase().includes(q) ||
        (b.department || '').toLowerCase().includes(q) ||
        (b.specialRequirement || '').toLowerCase().includes(q)
      );
    }
    return list;
  }, [roomBookings, filter, search, dateFrom, dateTo]);

  // Filtered Equipment Bookings
  const filteredEquipment = useMemo(() => {
    let list = equipmentBookings;
    if (filter !== 'All') list = list.filter(b => b.status === filter);
    if (dateFrom) list = list.filter(b => b.date >= dateFrom);
    if (dateTo) list = list.filter(b => b.date <= dateTo);
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(b =>
        (b.itemsSummary || '').toLowerCase().includes(q) ||
        (b.location || '').toLowerCase().includes(q) ||
        (b.userName || '').toLowerCase().includes(q) ||
        (b.userEmail || '').toLowerCase().includes(q) ||
        (b.bookedFor || '').toLowerCase().includes(q) ||
        (b.supervisorEmail || '').toLowerCase().includes(q) ||
        (b.department || '').toLowerCase().includes(q) ||
        (b.reason || '').toLowerCase().includes(q) ||
        (b.specialRequirement || '').toLowerCase().includes(q)
      );
    }
    return list;
  }, [equipmentBookings, filter, search, dateFrom, dateTo]);

  const handleDownloadCSV = () => {
    if (filteredRooms.length === 0) return toast.error('No room records to download');

    const headers = ['Booked By', 'Email', 'Book For', 'Supervisor', 'Building', 'Room', 'Department', 'Date', 'Start', 'End', 'Seats', 'Status', 'Reason', 'Special Request', 'Admin Note'];
    const rows = filteredRooms.map(b => [
      `"${b.userName || b.userEmail}"`,
      `"${b.userEmail}"`,
      `"${b.bookedFor || b.inPersonLecturers || ''}"`,
      `"${b.supervisorEmail || ''}"`,
      `"${b.building}"`,
      `"${b.room}"`,
      `"${b.department || ''}"`,
      `"${b.date}"`,
      `"${b.startTime}"`,
      `"${b.endTime}"`,
      b.seats || '',
      `"${b.status}"`,
      `"${(b.reason || '').replace(/"/g, '""')}"`,
      `"${(b.specialRequirement || '').replace(/"/g, '""')}"`,
      `"${(b.adminReason || '').replace(/"/g, '""')}"`,
    ]);

    const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const rangeLabel = dateFrom || dateTo
      ? `_${dateFrom || 'start'}_to_${dateTo || 'end'}`
      : `_all_${new Date().toISOString().split('T')[0]}`;
    link.setAttribute('download', `room_bookings_export${rangeLabel}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleDownloadRoomExcel = () => {
    if (filteredRooms.length === 0) return toast.error('No room bookings to export.');
    downloadRoomExcelReport(filteredRooms, dateFrom, dateTo);
    toast.success('Room Bookings Excel report downloaded!');
  };

  const handleDownloadEquipmentExcel = () => {
    if (filteredEquipment.length === 0) return toast.error('No equipment bookings to export.');
    downloadEquipmentExcelReport(filteredEquipment, dateFrom, dateTo);
    toast.success('Equipment Bookings Excel report downloaded!');
  };

  const handleDownloadEquipmentPDF = () => {
    if (filteredEquipment.length === 0) return toast.error('No equipment bookings to export.');
    try {
      const { fileName, totalPages } = downloadEquipmentBookingsPDF(filteredEquipment, {
        dateFrom,
        dateTo,
        statusFilter: filter,
        searchQuery: search,
        generatedBy: user?.email || 'Admin',
      });
      toast.success(
        `Equipment Bookings PDF downloaded (${totalPages} page${totalPages === 1 ? '' : 's'}): ${fileName}`
      );
    } catch (err) {
      console.error('[Equipment PDF Export]', err);
      toast.error('Could not generate Equipment Bookings PDF. Please try again.');
    }
  };

  const executeStatusUpdate = async () => {
    const { bookingId, status, type } = actionModal;
    if (!bookingId) return;

    setUpdating(u => ({ ...u, [bookingId]: true }));
    setActionModal({ isOpen: false, bookingId: null, status: null, type: 'room' });

    try {
      if (type === 'room') {
        await updateBookingStatus(bookingId, status, adminReason);
        const booking = roomBookings.find(b => b.id === bookingId);
        if (booking) {
          sendStatusUpdateEmail({ ...booking, status, adminReason }).catch(() => { });
          updateSheetStatus(bookingId, status);
        }
      } else {
        await updateEquipmentBookingStatus(bookingId, status, adminReason);
        const booking = equipmentBookings.find(b => b.id === bookingId);
        if (booking) {
          sendEquipmentStatusUpdateEmail({ ...booking, status, adminReason }).catch(() => { });
        }
      }

      toast.success(`Booking ${status.toLowerCase()} successfully.`);
    } catch {
      toast.error('Failed to update status. Please try again.');
    } finally {
      setUpdating(u => { const n = { ...u }; delete n[bookingId]; return n; });
      setAdminReason('');
    }
  };

  const confirmAction = (bookingId, status, type = 'room') => {
    setActionModal({ isOpen: true, bookingId, status, type });
    setAdminReason('');
  };

  // Equipment Catalog CRUD handlers
  const openAddEquipmentModal = () => {
    setCatalogForm(EMPTY_CATALOG_FORM);
    setCatalogModalOpen(true);
  };

  const openEditEquipmentModal = (item) => {
    setCatalogForm({
      id: item.id,
      name: item.name,
      category: item.category || 'General',
      maxQuantity: Number(item.maxQuantity || 1),
      description: item.description || '',
      tags: Array.isArray(item.tags) ? item.tags.join(', ') : '',
    });
    setCatalogModalOpen(true);
  };

  const handleSaveCatalogItem = async (e) => {
    e.preventDefault();
    if (!catalogForm.name.trim()) {
      toast.error('Please enter an equipment name.');
      return;
    }
    const qty = Number(catalogForm.maxQuantity);
    if (isNaN(qty) || qty < 1) {
      toast.error('Quantity must be at least 1.');
      return;
    }
    setCatalogSaving(true);
    try {
      await saveEquipmentCatalogItem(
        {
          id: catalogForm.id || undefined,
          name: catalogForm.name.trim(),
          category: catalogForm.category,
          maxQuantity: qty,
          description: catalogForm.description.trim(),
          tags: catalogForm.tags,
        },
        user?.email || 'admin@scot.lk'
      );
      toast.success(catalogForm.id ? 'Equipment updated!' : 'Equipment added to Book Equipment catalog!');
      setCatalogModalOpen(false);
    } catch (err) {
      console.error('[Catalog Save]', err);
      toast.error('Failed to save equipment. Ensure you are signed in with an Admin @scot.lk account.');
    } finally {
      setCatalogSaving(false);
    }
  };

  const handleQuickAdjustStock = async (item, delta) => {
    const nextQty = Math.max(1, Number(item.maxQuantity || 1) + delta);
    if (nextQty === Number(item.maxQuantity || 1)) return;
    setUpdating((u) => ({ ...u, [`cat-${item.id}`]: true }));
    try {
      await saveEquipmentCatalogItem(
        { ...item, maxQuantity: nextQty },
        user?.email || 'admin@scot.lk'
      );
      toast.success(`${item.name} quantity updated to ${nextQty}`);
    } catch (err) {
      console.error('[Catalog Qty]', err);
      toast.error('Failed to update quantity.');
    } finally {
      setUpdating((u) => { const n = { ...u }; delete n[`cat-${item.id}`]; return n; });
    }
  };

  const handleDeleteCatalogItem = (item) => {
    setCatalogToDelete(item);
  };

  const confirmDeleteCatalogItem = async () => {
    const item = catalogToDelete;
    if (!item) return;
    setUpdating((u) => ({ ...u, [`cat-${item.id}`]: true }));
    try {
      await removeEquipmentCatalogItem(item.id, user?.email || 'admin@scot.lk');
      toast.success(`Removed "${item.name}" from catalog.`);
      setCatalogToDelete(null);
    } catch (err) {
      console.error('[Catalog Remove]', err);
      toast.error('Failed to remove equipment.');
    } finally {
      setUpdating((u) => { const n = { ...u }; delete n[`cat-${item.id}`]; return n; });
    }
  };

  // Room Facilities & Equipment Tags CRUD handlers
  const totalManagedRooms = useMemo(
    () => Object.values(BUILDINGS).reduce((sum, list) => sum + list.length, 0),
    []
  );

  const openEditRoomTagsModal = (building, room) => {
    const details = getRoomFacilityDetails(building, room);
    setRoomTagForm({
      hasMonitor: Boolean(details?.hasMonitor),
      monitor: details?.monitor || 'Monitor 1 with HDMI',
      hasProjector: Boolean(details?.hasProjector),
      projector: details?.projector || 'Projector 1',
      chromecast: Boolean(details?.chromecast),
      powerExtension: Boolean(details?.powerExtension),
      expandable: Boolean(details?.expandable),
      capacity: Number(details?.capacity || 24),
      maxCapacity: Number(details?.maxCapacity || details?.capacity || 24),
      customTags: Array.isArray(details?.customTags) ? [...details.customTags] : [],
    });
    setNewCustomTagInput('');
    setRoomTagModal({ isOpen: true, building, room });
  };

  const handleAddCustomRoomTag = () => {
    const clean = newCustomTagInput.trim();
    if (!clean) return;
    const exists = (roomTagForm.customTags || []).some(
      (t) => t.toLowerCase() === clean.toLowerCase()
    );
    if (exists) {
      toast.error(`Tag "${clean}" is already added.`);
      return;
    }
    setRoomTagForm((prev) => ({
      ...prev,
      customTags: [...(prev.customTags || []), clean],
    }));
    setNewCustomTagInput('');
  };

  const handleRemoveCustomRoomTag = (tagToRemove) => {
    setRoomTagForm((prev) => ({
      ...prev,
      customTags: (prev.customTags || []).filter((t) => t !== tagToRemove),
    }));
  };

  const handleToggleCatalogTagOnRoom = (tagName) => {
    const clean = String(tagName || '').trim();
    if (!clean) return;
    setRoomTagForm((prev) => {
      const list = prev.customTags || [];
      const exists = list.some((t) => t.toLowerCase() === clean.toLowerCase());
      return {
        ...prev,
        customTags: exists
          ? list.filter((t) => t.toLowerCase() !== clean.toLowerCase())
          : [...list, clean],
      };
    });
  };

  const handleSaveRoomTags = async (e) => {
    e.preventDefault();
    const { building, room } = roomTagModal;
    if (!building || !room) return;
    setRoomTagSaving(true);
    try {
      const pendingTag = newCustomTagInput.trim();
      const mergedTags = pendingTag
        ? [...new Set([...(roomTagForm.customTags || []), pendingTag])]
        : roomTagForm.customTags || [];
      await saveRoomFacilityConfig(
        building,
        room,
        { ...roomTagForm, customTags: mergedTags },
        user?.email || 'admin@scot.lk'
      );
      toast.success(`Updated equipment tags for ${room}!`);
      setRoomTagModal({ isOpen: false, building: '', room: '' });
      setNewCustomTagInput('');
    } catch (err) {
      console.error('[Room Facilities Save]', err);
      toast.error('Failed to update room tags. Ensure you are signed in with an Admin @scot.lk account.');
    } finally {
      setRoomTagSaving(false);
    }
  };

  const handleResetRoomTags = async () => {
    const { building, room } = roomTagModal;
    if (!building || !room) return;
    setRoomTagSaving(true);
    try {
      await resetRoomFacilityConfig(building, room, user?.email || 'admin@scot.lk');
      toast.success(`Reset ${room} tags back to default.`);
      setRoomTagModal({ isOpen: false, building: '', room: '' });
    } catch (err) {
      console.error('[Room Facilities Reset]', err);
      toast.error('Failed to reset room tags.');
    } finally {
      setRoomTagSaving(false);
    }
  };

  const overviewStats = useMemo(() => {
    const today = todayStr();
    const activeRooms = roomBookings.filter(
      (b) => b.status !== BOOKING_STATUS.REJECTED && b.status !== BOOKING_STATUS.CANCELLED
    );
    const activeEq = equipmentBookings.filter(
      (b) => b.status !== BOOKING_STATUS.REJECTED && b.status !== BOOKING_STATUS.CANCELLED
    );
    const todayRooms = activeRooms.filter((b) => b.date === today).length;
    const todayEq = activeEq.filter((b) => b.date === today).length;
    const customizedRooms = Object.values(roomFacilities || {}).reduce(
      (sum, roomsMap) =>
        sum + Object.values(roomsMap || {}).filter((d) => d?.isCustomized).length,
      0
    );
    return {
      activeRoomsCount: activeRooms.length,
      todayRooms,
      activeEqCount: activeEq.length,
      todayEq,
      catalogCount: catalogItems.length,
      customizedRooms,
    };
  }, [roomBookings, equipmentBookings, catalogItems, roomFacilities]);

  // Comprehensive Staff KPI & Operations Report for selected date range
  const kpiReport = useMemo(
    () =>
      buildStaffKPIReport({
        roomBookings,
        equipmentBookings,
        staffAcks,
        roomReadinessMap,
        overdueWarningsMap,
        dateFrom: kpiDateFrom,
        dateTo: kpiDateTo,
      }),
    [roomBookings, equipmentBookings, staffAcks, roomReadinessMap, overdueWarningsMap, kpiDateFrom, kpiDateTo]
  );

  const filteredKpiRows = useMemo(() => {
    const rows = kpiReport.allRows;
    if (kpiCategoryFilter === 'room') return rows.filter((r) => r.type === 'room');
    if (kpiCategoryFilter === 'equipment') return rows.filter((r) => r.type === 'equipment');
    if (kpiCategoryFilter === 'overdue') return rows.filter((r) => r.isOverdue || !r.isRead || !r.isDone);
    return rows;
  }, [kpiReport.allRows, kpiCategoryFilter]);

  const applyKpiPreset = (preset) => {
    const now = new Date();
    const today = todayStr();
    if (preset === 'today') {
      setKpiDateFrom(today);
      setKpiDateTo(today);
    } else if (preset === 'yesterday') {
      const y = format(subDays(now, 1), 'yyyy-MM-dd');
      setKpiDateFrom(y);
      setKpiDateTo(y);
    } else if (preset === '7d') {
      setKpiDateFrom(format(subDays(now, 6), 'yyyy-MM-dd'));
      setKpiDateTo(today);
    } else if (preset === 'month') {
      setKpiDateFrom(format(startOfMonth(now), 'yyyy-MM-dd'));
      setKpiDateTo(today);
    } else {
      setKpiDateFrom('');
      setKpiDateTo('');
    }
  };

  const handleDownloadKPIPdf = () => {
    try {
      const { fileName, totalPages } = downloadComprehensiveKPIReportPDF(kpiReport, {
        generatedBy: user?.email || 'Admin',
      });
      toast.success(`KPI PDF Report downloaded (${totalPages} page${totalPages === 1 ? '' : 's'}): ${fileName}`);
    } catch (err) {
      console.error('[KPI PDF Export]', err);
      toast.error('Could not generate KPI PDF report. Please try again.');
    }
  };

  const loading =
    activeTab === 'rooms'
      ? roomsLoading
      : activeTab === 'equipment'
        ? eqLoading
        : activeTab === 'catalog'
          ? catalogLoading
          : activeTab === 'rooms_config'
            ? facilitiesLoading
            : roomsLoading && eqLoading;

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-6 sm:py-8 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4 mb-6">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl bg-accent-500/15 flex items-center justify-center shrink-0">
            <ShieldCheckIcon className="w-4 h-4 sm:w-5 sm:h-5 text-accent-400" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-white">Admin Panel</h1>
            <p className="text-slate-400 text-xs sm:text-sm">Manage classroom & equipment reservations and export reports.</p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
          {activeTab === 'rooms' ? (
            <>
              <button
                type="button"
                id="header-download-kpi-pdf-btn"
                onClick={handleDownloadKPIPdf}
                className="btn-secondary btn-sm flex items-center gap-1.5 border-emerald-500/35 text-emerald-300 hover:bg-emerald-500/15"
                title="Download comprehensive Staff KPI & Operations PDF report"
              >
                <DocumentChartBarIcon className="w-4 h-4" />
                KPI PDF Report
              </button>
              <button onClick={handleDownloadRoomExcel} className="btn-primary btn-sm flex items-center gap-1.5">
                <TableCellsIcon className="w-4 h-4" />
                Download Excel
              </button>
              <button onClick={handleDownloadCSV} className="btn-secondary btn-sm flex items-center gap-1.5">
                <ArrowDownTrayIcon className="w-4 h-4" />
                CSV
              </button>
            </>
          ) : activeTab === 'equipment' ? (
            <>
              <button
                type="button"
                onClick={handleDownloadKPIPdf}
                className="btn-secondary btn-sm flex items-center gap-1.5 border-emerald-500/35 text-emerald-300 hover:bg-emerald-500/15"
              >
                <DocumentChartBarIcon className="w-4 h-4" />
                KPI PDF Report
              </button>
              <button
                id="download-equipment-pdf-btn"
                type="button"
                onClick={handleDownloadEquipmentPDF}
                className="btn-secondary btn-sm flex items-center gap-1.5 border-rose-500/35 text-rose-300 hover:bg-rose-500/15"
                title="Download organized Equipment Bookings PDF report (grouped by date, no booking IDs)"
              >
                <DocumentArrowDownIcon className="w-4 h-4" />
                Download Equipment PDF
              </button>
              <button
                id="download-equipment-excel-btn"
                onClick={handleDownloadEquipmentExcel}
                className="btn-primary btn-sm flex items-center gap-1.5"
              >
                <TableCellsIcon className="w-4 h-4" />
                Download Equipment Excel (.xlsx)
              </button>
            </>
          ) : activeTab === 'tracking' || activeTab === 'rooms_config' ? null : (
            <button
              id="add-equipment-item-btn"
              type="button"
              onClick={openAddEquipmentModal}
              className="btn-primary btn-sm flex items-center gap-1.5"
            >
              <PlusIcon className="w-4 h-4" />
              Add Equipment
            </button>
          )}
        </div>
      </div>

      {/* Comprehensive Operations Overview Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-5">
        <button
          type="button"
          onClick={() => setActiveTab('rooms')}
          className={`text-left rounded-2xl p-3.5 border transition-all ${
            activeTab === 'rooms'
              ? 'bg-primary-500/15 border-primary-400/45 shadow-lg shadow-primary-500/10'
              : 'bg-[#0e1529]/90 border-white/[0.08] hover:border-white/20'
          }`}
        >
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Active Room Bookings</p>
          <p className="text-xl font-extrabold text-white mt-1">{overviewStats.activeRoomsCount}</p>
          <p className="text-[11px] text-primary-300 mt-0.5">{overviewStats.todayRooms} scheduled today</p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('equipment')}
          className={`text-left rounded-2xl p-3.5 border transition-all ${
            activeTab === 'equipment'
              ? 'bg-indigo-500/15 border-indigo-400/45 shadow-lg shadow-indigo-500/10'
              : 'bg-[#0e1529]/90 border-white/[0.08] hover:border-white/20'
          }`}
        >
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Equipment Requests</p>
          <p className="text-xl font-extrabold text-indigo-300 mt-1">{overviewStats.activeEqCount}</p>
          <p className="text-[11px] text-slate-400 mt-0.5">{overviewStats.todayEq} scheduled today</p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('catalog')}
          className={`text-left rounded-2xl p-3.5 border transition-all ${
            activeTab === 'catalog'
              ? 'bg-amber-500/15 border-amber-400/45 shadow-lg shadow-amber-500/10'
              : 'bg-[#0e1529]/90 border-white/[0.08] hover:border-white/20'
          }`}
        >
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Equipment Catalog</p>
          <p className="text-xl font-extrabold text-amber-300 mt-1">{overviewStats.catalogCount}</p>
          <p className="text-[11px] text-slate-400 mt-0.5">Live inventory types</p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('rooms_config')}
          className={`text-left rounded-2xl p-3.5 border transition-all ${
            activeTab === 'rooms_config'
              ? 'bg-fuchsia-500/15 border-fuchsia-400/45 shadow-lg shadow-fuchsia-500/10'
              : 'bg-[#0e1529]/90 border-white/[0.08] hover:border-white/20'
          }`}
        >
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Classrooms &amp; Tags</p>
          <p className="text-xl font-extrabold text-fuchsia-300 mt-1">{totalManagedRooms}</p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            {overviewStats.customizedRooms > 0
              ? `${overviewStats.customizedRooms} customized`
              : 'Edit room equipment tags'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('tracking')}
          className={`text-left rounded-2xl p-3.5 border transition-all col-span-2 lg:col-span-1 ${
            activeTab === 'tracking'
              ? 'bg-emerald-500/15 border-emerald-400/45 shadow-lg shadow-emerald-500/10'
              : 'bg-[#0e1529]/90 border-white/[0.08] hover:border-white/20'
          }`}
        >
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Staff SLA Score</p>
          <p className="text-xl font-extrabold text-emerald-400 mt-1">
            {kpiReport.summary.gradeInfo.grade} · {kpiReport.summary.slaScore}%
          </p>
          <p className={`text-[11px] mt-0.5 ${kpiReport.summary.overdueCount > 0 ? 'text-red-400 font-semibold' : 'text-slate-400'}`}>
            {kpiReport.summary.overdueCount > 0
              ? `${kpiReport.summary.overdueCount} overdue alert(s)`
              : 'All SLAs on track'}
          </p>
        </button>
      </div>

      {/* Section Tabs: Room Bookings | Equipment Bookings | Manage Equipment | Room Tags | Staff KPI */}
      <div className="flex items-center gap-1.5 sm:gap-2 mb-5 bg-surface-800 p-1.5 rounded-xl border border-white/10 w-full sm:w-fit overflow-x-auto sm:overflow-visible scrollbar-none">
        <button
          type="button"
          onClick={() => setActiveTab('rooms')}
          className={`px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0 ${activeTab === 'rooms' ? 'bg-primary-600 text-white shadow' : 'text-slate-400 hover:text-white'
            }`}
        >
          <AcademicCapIcon className="w-4 h-4 shrink-0" />
          Room Bookings
          <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-white/15">{roomBookings.length}</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('equipment')}
          className={`px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0 ${activeTab === 'equipment' ? 'bg-primary-600 text-white shadow' : 'text-slate-400 hover:text-white'
            }`}
        >
          <WrenchScrewdriverIcon className="w-4 h-4 shrink-0" />
          Equipment Bookings
          <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-white/15">{equipmentBookings.length}</span>
        </button>
        <button
          type="button"
          id="tab-manage-equipment"
          onClick={() => setActiveTab('catalog')}
          className={`px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0 ${activeTab === 'catalog' ? 'bg-primary-600 text-white shadow' : 'text-slate-400 hover:text-white'
            }`}
        >
          <CubeIcon className="w-4 h-4 shrink-0" />
          Manage Equipment
          <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-white/15">{catalogItems.length}</span>
        </button>
        <button
          type="button"
          id="tab-manage-room-tags"
          onClick={() => setActiveTab('rooms_config')}
          className={`px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0 ${activeTab === 'rooms_config' ? 'bg-fuchsia-600 text-white shadow' : 'text-slate-400 hover:text-white'
            }`}
        >
          <TagIcon className="w-4 h-4 shrink-0" />
          Room Equipment Tags
          <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-white/15">{totalManagedRooms}</span>
        </button>
        <button
          type="button"
          id="tab-staff-tracking"
          onClick={() => setActiveTab('tracking')}
          className={`px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0 ${activeTab === 'tracking' ? 'bg-emerald-600 text-white shadow' : 'text-slate-400 hover:text-white'
            }`}
        >
          <DocumentChartBarIcon className="w-4 h-4 shrink-0" />
          Staff KPI & Reports
          {kpiReport.summary.overdueCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-red-500 text-white font-bold">
              {kpiReport.summary.overdueCount}
            </span>
          )}
        </button>
      </div>

      {/* Filters (only for booking tables) */}
        {(activeTab === 'rooms' || activeTab === 'equipment') && (
          <div className="glass-dark p-3 sm:p-4 mb-4 sm:mb-6 flex flex-col gap-3">
            <div className="flex flex-col sm:flex-row gap-3">
              {/* Search */}
              <div className="relative flex-1">
                <MagnifyingGlassIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                <input
                  id="admin-search"
                  type="search"
                  placeholder={activeTab === 'rooms' ? 'Search by room, book for, department, reason…' : 'Search by equipment, venue, department, person…'}
                  className="input pl-9"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                />
              </div>
              {/* Date Range Filter */}
              <div className="grid grid-cols-1 sm:flex sm:items-center gap-2.5 sm:gap-2 pt-1 sm:pt-0">
                <div className="relative min-w-0">
                  <label className="block sm:absolute sm:-top-2 sm:left-3 text-[10px] font-semibold text-slate-400 uppercase tracking-wider sm:bg-[#0f172a] sm:px-1 mb-1 sm:mb-0">
                    From
                  </label>
                  <input
                    id="date-from"
                    type="date"
                    className="input w-full sm:w-auto sm:pt-3"
                    value={dateFrom}
                    max={dateTo || undefined}
                    onChange={e => setDateFrom(e.target.value)}
                  />
                </div>
                <span className="text-slate-500 text-sm hidden sm:block">→</span>
                <div className="relative min-w-0">
                  <label className="block sm:absolute sm:-top-2 sm:left-3 text-[10px] font-semibold text-slate-400 uppercase tracking-wider sm:bg-[#0f172a] sm:px-1 mb-1 sm:mb-0">
                    To
                  </label>
                  <input
                    id="date-to"
                    type="date"
                    className="input w-full sm:w-auto sm:pt-3"
                    value={dateTo}
                    min={dateFrom || undefined}
                    onChange={e => setDateTo(e.target.value)}
                  />
                </div>
                {(dateFrom || dateTo) && (
                  <button
                    id="clear-date-range"
                    onClick={() => { setDateFrom(''); setDateTo(''); }}
                    className="btn-secondary btn-sm whitespace-nowrap w-full sm:w-auto"
                    title="Clear date range"
                  >
                    ✕ Clear
                  </button>
                )}
              </div>
            </div>
            {/* Status filter */}
            <div className="flex gap-2 overflow-x-auto pb-1 -mb-1 scrollbar-none">
              {STATUS_FILTERS.map(f => (
                <button
                  key={f}
                  id={`filter-${f.toLowerCase()}`}
                  onClick={() => setFilter(f)}
                  className={`btn btn-sm whitespace-nowrap transition-all ${filter === f
                      ? 'bg-primary-600 text-white border-primary-500'
                      : 'btn-secondary'
                    }`}
                >
                  <FunnelIcon className="w-3.5 h-3.5" />
                  {f}
                </button>
              ))}
            </div>
          </div>
        )}

      {/* Tables / Catalog */}
      {loading ? (
        <div className="space-y-3 mt-4">
          {[1, 2, 3, 4, 5].map(i => <div key={i} className="animate-pulse bg-white/5 h-16 rounded-xl w-full" />)}
        </div>
      ) : activeTab === 'tracking' ? (
        /* LIVE SUPPORTING STAFF KPI ANALYTICS & EXECUTIVE PDF REPORT DASHBOARD */
        <div className="space-y-5 animate-fade-in">
          {/* Toolbar: Date Range Presets + Custom Range + Download Full KPI PDF */}
          <div className="rounded-2xl bg-[#0e1529]/90 border border-white/[0.08] p-4 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  Supporting Staff KPI & Operations Analysis
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Live mobile-app tracking of Mark-as-Read times, Class Key Handover / Equipment Issue times, turnaround speed, and overdue warnings.
                </p>
              </div>
              <button
                type="button"
                id="panel-download-kpi-pdf-btn"
                onClick={handleDownloadKPIPdf}
                className="btn-success btn-sm flex items-center gap-2 self-start lg:self-auto whitespace-nowrap shadow-lg shadow-emerald-500/20"
              >
                <DocumentChartBarIcon className="w-4 h-4" />
                Export Full KPI Report (PDF)
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/[0.07]">
              {/* Quick Presets */}
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { key: 'today', label: 'Today' },
                  { key: 'yesterday', label: 'Yesterday' },
                  { key: '7d', label: 'Last 7 Days' },
                  { key: 'month', label: 'This Month' },
                  { key: 'all', label: 'All Time' },
                ].map((p) => {
                  const today = todayStr();
                  const isActive =
                    (p.key === 'today' && kpiDateFrom === today && kpiDateTo === today) ||
                    (p.key === 'all' && !kpiDateFrom && !kpiDateTo);
                  return (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => applyKpiPreset(p.key)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all border ${
                        isActive
                          ? 'bg-emerald-600/25 text-emerald-300 border-emerald-500/40'
                          : 'bg-white/[0.04] text-slate-300 border-white/10 hover:bg-white/10'
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>

              {/* Custom Date Range */}
              <div className="flex items-center gap-2 flex-wrap">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-400">From</span>
                  <input
                    id="kpi-date-from"
                    type="date"
                    className="input py-1 px-2 text-xs"
                    value={kpiDateFrom}
                    max={kpiDateTo || undefined}
                    onChange={(e) => setKpiDateFrom(e.target.value)}
                  />
                </div>
                <span className="text-slate-500 text-xs">→</span>
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-400">To</span>
                  <input
                    id="kpi-date-to"
                    type="date"
                    className="input py-1 px-2 text-xs"
                    value={kpiDateTo}
                    min={kpiDateFrom || undefined}
                    onChange={(e) => setKpiDateTo(e.target.value)}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* 6 Executive KPI Scorecard Cards */}
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
            <div className="rounded-2xl bg-[#0e1529]/90 border border-indigo-500/30 p-4">
              <p className="text-[10px] text-indigo-300 font-semibold uppercase tracking-wider">Overall SLA Grade</p>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-2xl font-extrabold text-white">{kpiReport.summary.gradeInfo.grade}</span>
                <span className="text-xs font-bold text-indigo-300">{kpiReport.summary.slaScore}%</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1">{kpiReport.summary.gradeInfo.label}</p>
            </div>

            <div className="rounded-2xl bg-[#0e1529]/90 border border-white/[0.08] p-4">
              <p className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider">Total Scheduled</p>
              <p className="text-2xl font-extrabold text-white mt-1">{kpiReport.summary.total}</p>
              <p className="text-[11px] text-slate-400 mt-1">
                {kpiReport.roomsSummary.total} Rooms · {kpiReport.equipmentSummary.total} Equip
              </p>
            </div>

            <div className="rounded-2xl bg-[#0e1529]/90 border border-emerald-500/25 p-4">
              <p className="text-[10px] text-emerald-300 font-semibold uppercase tracking-wider">Mark-as-Read Rate</p>
              <p className="text-2xl font-extrabold text-emerald-400 mt-1">
                {kpiReport.summary.readRatePct}%
              </p>
              <p className="text-[11px] text-slate-400 mt-1">
                {kpiReport.summary.readCount}/{kpiReport.summary.total} · Avg {formatLeadTime(kpiReport.summary.avgReadLeadMin)}
              </p>
            </div>

            <div className="rounded-2xl bg-[#0e1529]/90 border border-cyan-500/25 p-4">
              <p className="text-[10px] text-cyan-300 font-semibold uppercase tracking-wider">Key & Issue Done</p>
              <p className="text-2xl font-extrabold text-cyan-300 mt-1">
                {kpiReport.summary.doneRatePct}%
              </p>
              <p className="text-[11px] text-slate-400 mt-1">
                {kpiReport.summary.doneCount}/{kpiReport.summary.total} · Avg {formatLeadTime(kpiReport.summary.avgDoneLeadMin)}
              </p>
            </div>

            <div className="rounded-2xl bg-[#0e1529]/90 border border-primary-500/25 p-4">
              <p className="text-[10px] text-primary-300 font-semibold uppercase tracking-wider flex items-center gap-1">
                <ClockIcon className="w-3.5 h-3.5" /> Read → Done Avg
              </p>
              <p className="text-2xl font-extrabold text-primary-300 mt-1">
                {formatTurnaround(kpiReport.summary.avgTurnaroundMin)}
              </p>
              <p className="text-[11px] text-slate-400 mt-1">
                On-Time Done: {kpiReport.summary.doneOnTimePct}%
              </p>
            </div>

            <div
              className={`rounded-2xl bg-[#0e1529]/90 border p-4 ${
                kpiReport.summary.overdueCount > 0 ? 'border-red-500/40' : 'border-emerald-500/25'
              }`}
            >
              <p
                className={`text-[10px] font-semibold uppercase tracking-wider flex items-center gap-1 ${
                  kpiReport.summary.overdueCount > 0 ? 'text-red-300' : 'text-emerald-300'
                }`}
              >
                <ExclamationTriangleIcon className="w-3.5 h-3.5" /> Overdue / Warnings
              </p>
              <p
                className={`text-2xl font-extrabold mt-1 ${
                  kpiReport.summary.overdueCount > 0 ? 'text-red-400' : 'text-emerald-400'
                }`}
              >
                {kpiReport.summary.overdueCount}
              </p>
              <p className="text-[11px] text-slate-400 mt-1">
                {kpiReport.summary.warningEmailCount} alert email(s) sent
              </p>
            </div>
          </div>

          {/* Category Filter Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'all', label: `All Tasks (${kpiReport.summary.total})` },
                { id: 'room', label: `Classrooms (${kpiReport.roomsSummary.total})` },
                { id: 'equipment', label: `Equipment (${kpiReport.equipmentSummary.total})` },
                { id: 'overdue', label: `Pending / Overdue (${kpiReport.allRows.filter((r) => r.isOverdue || !r.isRead || !r.isDone).length})` },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setKpiCategoryFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                    kpiCategoryFilter === tab.id
                      ? 'bg-primary-600 text-white border-primary-500'
                      : 'bg-white/[0.04] text-slate-300 border-white/10 hover:bg-white/10'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-slate-400">
              Showing {filteredKpiRows.length} booking(s) · Includes full room, equipment, read time & done time in PDF
            </p>
          </div>

          {filteredKpiRows.length === 0 ? (
            <div className="glass">
              <EmptyState
                title="No bookings match this filter & date range"
                description="Try choosing Last 7 Days, This Month, or All Time above to inspect supporting staff KPI logs."
              />
            </div>
          ) : (
            <div className="table-container">
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead>
                    <tr className="table-header">
                      {[
                        'Date & Time',
                        'Type',
                        'Booking Details',
                        'Mark as Read Time',
                        'Done / Key / Issued Time',
                        'Staff',
                        'SLA Status',
                      ].map((h) => (
                        <th key={h} className="table-cell py-3 text-xs whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredKpiRows.map((r) => {
                      const slaPillClass =
                        r.slaStatus === 'ON_TIME'
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                          : r.slaStatus === 'OVERDUE_WARNED' || r.slaStatus === 'OVERDUE_PENDING'
                            ? 'bg-red-500/15 text-red-300 border-red-500/40'
                            : r.slaStatus === 'LATE_DONE'
                              ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                              : r.slaStatus === 'READ_PENDING'
                                ? 'bg-blue-500/15 text-blue-300 border-blue-500/35'
                                : 'bg-white/5 text-slate-400 border-white/10';

                      return (
                        <tr key={`${r.type}-${r.id}`} className="table-row">
                          <td className="table-cell whitespace-nowrap">
                            <p className="text-xs font-semibold text-slate-200">{formatDate(r.date)}</p>
                            <p className="font-mono text-[11px] font-bold text-primary-300 mt-0.5">
                              {r.timeRange12h}
                            </p>
                          </td>
                          <td className="table-cell">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                                r.type === 'equipment'
                                  ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30'
                                  : 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30'
                              }`}
                            >
                              {r.typeLabel}
                            </span>
                          </td>
                          <td className="table-cell max-w-[260px]">
                            <p className="font-semibold text-white text-sm">{r.title}</p>
                            <p className="text-xs text-slate-400">{r.subtitle}</p>
                            <p className="text-[11px] text-emerald-300/90 mt-0.5 truncate">
                              For: {r.bookedFor}
                            </p>
                            {r.specialRequirement && (
                              <p className="text-[11px] text-amber-400 mt-0.5">Note: {r.specialRequirement}</p>
                            )}
                          </td>
                          <td className="table-cell whitespace-nowrap">
                            {r.isRead ? (
                              <div>
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                                  ✓ {r.readTimeLabel}
                                </span>
                                <p
                                  className={`text-[11px] mt-1 ${
                                    r.readOnTime === false ? 'text-amber-400' : 'text-slate-400'
                                  }`}
                                >
                                  {r.readLeadLabel}
                                  {r.readSourceLabel ? ` · ${r.readSourceLabel}` : ''}
                                </p>
                              </div>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                                Not Read
                              </span>
                            )}
                          </td>
                          <td className="table-cell whitespace-nowrap">
                            {r.isDone ? (
                              <div>
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold bg-cyan-500/15 text-cyan-200 border border-cyan-400/35">
                                  ✓ {r.doneTimeLabel}
                                </span>
                                <p
                                  className={`text-[11px] mt-1 ${
                                    r.doneOnTime === false ? 'text-amber-400' : 'text-slate-400'
                                  }`}
                                >
                                  {r.doneLeadLabel}
                                  {r.turnaroundMin !== null ? ` · ${r.turnaroundLabel} after read` : ''}
                                </p>
                              </div>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-white/5 text-slate-400 border border-white/10">
                                {r.doneLabel}
                              </span>
                            )}
                          </td>
                          <td className="table-cell text-xs font-medium text-slate-200 whitespace-nowrap">
                            {r.staffName}
                          </td>
                          <td className="table-cell whitespace-nowrap">
                            <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${slaPillClass}`}>
                              {r.slaStatusLabel}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : activeTab === 'rooms_config' ? (
        /* MANAGE CLASSROOM EQUIPMENT TAGS & CAPACITY SPECS */
        <div className="space-y-5 animate-fade-in">
          <div className="rounded-2xl bg-[#0e1529]/90 border border-white/[0.08] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                <TagIcon className="w-4 h-4 text-fuchsia-400" />
                Classroom Equipment Tags &amp; Facilities
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Add, rename, toggle, or remove equipment tags shown on every classroom card during Room Booking and Equipment Booking. Changes sync live immediately.
              </p>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              {['All', ...Object.keys(BUILDINGS)].map((bName) => (
                <button
                  key={bName}
                  type="button"
                  onClick={() => setRoomBuildingFilter(bName)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                    roomBuildingFilter === bName
                      ? 'bg-fuchsia-600 text-white border-fuchsia-500'
                      : 'bg-white/[0.04] text-slate-300 border-white/10 hover:bg-white/10'
                  }`}
                >
                  {bName === 'All' ? 'All Buildings' : bName.replace(/ \(.+\)/, '')}
                </button>
              ))}
            </div>
          </div>

          {Object.entries(BUILDINGS)
            .filter(([bName]) => roomBuildingFilter === 'All' || roomBuildingFilter === bName)
            .map(([buildingName, roomNames]) => (
              <div key={buildingName} className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-primary-300 flex items-center gap-2 px-1">
                  <BuildingOffice2Icon className="w-4 h-4" />
                  {buildingName} ({roomNames.length} rooms)
                </h3>
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {roomNames.map((roomName) => {
                    const details = getRoomFacilityDetails(buildingName, roomName);
                    return (
                      <div
                        key={`${buildingName}-${roomName}`}
                        className="rounded-2xl bg-[#0e1529]/90 border border-white/[0.08] hover:border-fuchsia-400/30 transition-all p-4 flex flex-col gap-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="text-sm font-bold text-white truncate">{roomName}</p>
                              {details?.isCustomized && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-fuchsia-500/20 text-fuchsia-300 border border-fuchsia-400/30">
                                  Custom
                                </span>
                              )}
                            </div>
                            <div className="mt-1.5">
                              <RoomCapacityBadge details={details} />
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => openEditRoomTagsModal(buildingName, roomName)}
                            className="btn-secondary btn-sm shrink-0 flex items-center gap-1.5 text-xs"
                            title={`Edit equipment tags for ${roomName}`}
                          >
                            <PencilSquareIcon className="w-3.5 h-3.5" />
                            Edit Tags
                          </button>
                        </div>

                        <RoomFacilityTags details={details} variant="compact" />
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
        </div>
      ) : activeTab === 'catalog' ? (
        <div className="space-y-4 animate-fade-in">
          <div className="rounded-2xl bg-[#0e1529]/90 border border-white/[0.08] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-white">Equipment Inventory & Quantities</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Items added or updated here immediately appear on the Book Equipment page with live same-day stock limits.
              </p>
            </div>
            <button
              type="button"
              onClick={openAddEquipmentModal}
              className="btn-primary btn-sm self-start sm:self-auto flex items-center gap-1.5"
            >
              <PlusIcon className="w-4 h-4" />
              Add New Equipment
            </button>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {catalogItems.map((item) => {
              const { Icon, wellClass, dotClass } = getEquipmentVisual(item.id || item.name);
              const busy = !!updating[`cat-${item.id}`];

              return (
                <div
                  key={item.id}
                  className="rounded-2xl bg-[#0e1529]/90 border border-white/[0.08] hover:border-white/[0.16] transition-all p-4 flex flex-col gap-3"
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${wellClass}`}>
                        <Icon active className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-white truncate">{item.name}</p>
                        <div className="mt-1 inline-flex items-center gap-1.5 rounded-lg bg-white/[0.05] border border-white/[0.08] px-2 py-0.5 text-[10px] font-medium text-slate-300">
                          <span className={`w-1.5 h-1.5 rounded-full ${dotClass}`} />
                          <span>{item.category}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditEquipmentModal(item)}
                        disabled={busy}
                        className="p-1.5 rounded-lg bg-white/5 text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
                        title="Edit equipment"
                      >
                        <PencilSquareIcon className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteCatalogItem(item)}
                        disabled={busy}
                        className="p-1.5 rounded-lg bg-white/5 text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition-colors"
                        title="Remove equipment"
                      >
                        <TrashIcon className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <p className="text-xs text-slate-400 leading-relaxed flex-1">
                    {item.description}
                  </p>

                  <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-white/[0.07]">
                    <span className="text-[11px] font-semibold text-slate-400">
                      Total Stock Qty
                    </span>
                    <div className="flex items-center gap-1.5 bg-[#0a1020] border border-white/10 rounded-xl px-1.5 py-0.5">
                      <button
                        type="button"
                        disabled={busy || Number(item.maxQuantity) <= 1}
                        onClick={() => handleQuickAdjustStock(item, -1)}
                        className="w-6 h-6 rounded-lg text-slate-300 hover:bg-white/10 disabled:opacity-35 font-bold text-sm"
                      >
                        -
                      </button>
                      <span className="text-xs font-extrabold text-white min-w-[24px] text-center font-mono">
                        {item.maxQuantity}
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleQuickAdjustStock(item, 1)}
                        className="w-6 h-6 rounded-lg text-slate-300 hover:bg-white/10 disabled:opacity-35 font-bold text-sm"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : activeTab === 'rooms' ? (
        filteredRooms.length === 0 ? (
          <div className="glass">
            <EmptyState title="No room bookings found" description="Try changing your search or filter." />
          </div>
        ) : (
          <div className="table-container">
            {/* Desktop Room Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="table-header">
                    {['Book For / User', 'Room / Building', 'Date & Time', 'Seats', 'Status', 'Actions'].map(h => (
                      <th key={h} className="table-cell py-3 text-xs">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredRooms.map(b => (
                    <tr key={b.id} className="table-row">
                      <td className="table-cell">
                        <p className="font-medium text-emerald-300 text-xs break-all">
                          {b.bookedFor || b.inPersonLecturers || b.userEmail}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate max-w-[200px]">
                          By: {b.userName || b.userEmail}
                        </p>
                        {b.supervisorEmail && (
                          <p className="text-[11px] text-slate-500 truncate max-w-[200px]">
                            Sup: {b.supervisorEmail}
                          </p>
                        )}
                      </td>
                      <td className="table-cell">
                        <p className="font-medium text-slate-200">{b.room}</p>
                        <p className="text-xs text-slate-500">
                          {b.building}{b.department ? ` • ${b.department}` : ''}
                        </p>
                        <p className="text-xs text-slate-400 mt-0.5">{b.reason}</p>
                        {b.specialRequirement && (
                          <p className="text-xs text-amber-400 mt-0.5">Note: {b.specialRequirement}</p>
                        )}
                      </td>
                      <td className="table-cell">
                        <p className="text-slate-200">{formatDate(b.date)}</p>
                        <p className="text-xs text-slate-500">{b.startTime} – {b.endTime}</p>
                      </td>
                      <td className="table-cell">{b.seats || '—'}</td>
                      <td className="table-cell"><Badge status={b.status} /></td>
                      <td className="table-cell">
                        <div className="flex gap-2">
                          {b.status !== BOOKING_STATUS.APPROVED && (
                            <button
                              id={`approve-${b.id}`}
                              onClick={() => confirmAction(b.id, BOOKING_STATUS.APPROVED, 'room')}
                              disabled={updating[b.id]}
                              className="btn-success btn-sm"
                            >
                              {updating[b.id] ? <Spinner size="sm" /> : <CheckCircleIcon className="w-4 h-4" />}
                              Approve
                            </button>
                          )}
                          {b.status !== BOOKING_STATUS.REJECTED && (
                            <button
                              id={`reject-${b.id}`}
                              onClick={() => confirmAction(b.id, BOOKING_STATUS.REJECTED, 'room')}
                              disabled={updating[b.id]}
                              className="btn-danger btn-sm"
                            >
                              {updating[b.id] ? <Spinner size="sm" /> : <XCircleIcon className="w-4 h-4" />}
                              Reject
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Room Cards */}
            <div className="md:hidden divide-y divide-white/6">
              {filteredRooms.map(b => (
                <div key={b.id} className="p-4 space-y-2">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="font-semibold text-white">{b.room}</p>
                      <p className="text-xs text-slate-500">
                        {b.building}{b.department ? ` • ${b.department}` : ''}
                      </p>
                    </div>
                    <Badge status={b.status} />
                  </div>
                  <p className="text-xs text-emerald-300">Book For: {b.bookedFor || b.inPersonLecturers || b.userEmail}</p>
                  <p className="text-xs text-slate-400">{formatDate(b.date)} · {b.startTime}–{b.endTime}</p>
                  {b.specialRequirement && (
                    <p className="text-xs text-amber-400">Special Req: {b.specialRequirement}</p>
                  )}
                  <div className="flex gap-2 pt-1">
                    {b.status !== BOOKING_STATUS.APPROVED && (
                      <button onClick={() => confirmAction(b.id, BOOKING_STATUS.APPROVED, 'room')} disabled={updating[b.id]} className="btn-success btn-sm flex-1">
                        {updating[b.id] ? <Spinner size="sm" /> : '✓'} Approve
                      </button>
                    )}
                    {b.status !== BOOKING_STATUS.REJECTED && (
                      <button onClick={() => confirmAction(b.id, BOOKING_STATUS.REJECTED, 'room')} disabled={updating[b.id]} className="btn-danger btn-sm flex-1">
                        {updating[b.id] ? <Spinner size="sm" /> : '✕'} Reject
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )
      ) : (
        /* EQUIPMENT BOOKINGS TABLE */
        filteredEquipment.length === 0 ? (
          <div className="glass">
            <EmptyState title="No equipment bookings found" description="Try changing your search or filter." />
          </div>
        ) : (
          <div className="table-container">
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="table-header">
                    {['Book For / User', 'Equipment & Venue', 'Date & Time', 'Department', 'Status', 'Actions'].map(h => (
                      <th key={h} className="table-cell py-3 text-xs">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredEquipment.map(b => (
                    <tr key={b.id} className="table-row">
                      <td className="table-cell">
                        <p className="font-medium text-emerald-300 text-xs break-all">
                          {b.bookedFor || b.userEmail}
                        </p>
                        <p className="text-[11px] text-slate-500">Sup: {b.supervisorEmail || '—'}</p>
                      </td>
                      <td className="table-cell">
                        <div className="flex flex-wrap gap-1 mb-1">
                          {(b.items || []).map((it, idx) => (
                            <span key={idx} className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-primary-500/20 text-primary-200 border border-primary-500/30">
                              {it.name} ×{it.quantity || 1}
                            </span>
                          ))}
                        </div>
                        <p className="text-xs text-slate-400">Venue: {b.location || '—'} · {b.reason}</p>
                        {b.duplicateEquipmentNote && (
                          <p className="text-xs text-orange-300 mt-0.5">Extra Eq. Reason: {b.duplicateEquipmentNote}</p>
                        )}
                        {b.skippedAvailableRoomsReason && (
                          <p className="text-xs text-sky-300 mt-0.5">Location-Only Reason: {b.skippedAvailableRoomsReason}</p>
                        )}
                        {b.specialRequirement && (
                          <p className="text-xs text-amber-400 mt-0.5">Note: {b.specialRequirement}</p>
                        )}
                      </td>
                      <td className="table-cell">
                        <p className="text-slate-200">{formatDate(b.date)}</p>
                        <p className="text-xs text-slate-500">{b.startTime} – {b.endTime}</p>
                      </td>
                      <td className="table-cell text-xs">{b.department || '—'}</td>
                      <td className="table-cell"><Badge status={b.status} /></td>
                      <td className="table-cell">
                        <div className="flex gap-2">
                          {b.status !== BOOKING_STATUS.APPROVED && (
                            <button
                              onClick={() => confirmAction(b.id, BOOKING_STATUS.APPROVED, 'equipment')}
                              disabled={updating[b.id]}
                              className="btn-success btn-sm"
                            >
                              {updating[b.id] ? <Spinner size="sm" /> : <CheckCircleIcon className="w-4 h-4" />}
                              Approve
                            </button>
                          )}
                          {b.status !== BOOKING_STATUS.REJECTED && (
                            <button
                              onClick={() => confirmAction(b.id, BOOKING_STATUS.REJECTED, 'equipment')}
                              disabled={updating[b.id]}
                              className="btn-danger btn-sm"
                            >
                              {updating[b.id] ? <Spinner size="sm" /> : <XCircleIcon className="w-4 h-4" />}
                              Reject
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Equipment Cards */}
            <div className="md:hidden divide-y divide-white/6">
              {filteredEquipment.map(b => (
                <div key={b.id} className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold text-white text-sm">{b.itemsSummary}</p>
                    <Badge status={b.status} />
                  </div>
                  <p className="text-xs text-slate-400">{b.location} · {b.department}</p>
                  <p className="text-xs text-emerald-300">Book For: {b.bookedFor || b.userEmail}</p>
                  <p className="text-xs text-slate-400">{formatDate(b.date)} · {b.startTime}–{b.endTime}</p>
                  {b.skippedAvailableRoomsReason && (
                    <p className="text-xs text-sky-300">Location-Only Reason: {b.skippedAvailableRoomsReason}</p>
                  )}
                  <div className="flex gap-2 pt-1">
                    {b.status !== BOOKING_STATUS.APPROVED && (
                      <button onClick={() => confirmAction(b.id, BOOKING_STATUS.APPROVED, 'equipment')} disabled={updating[b.id]} className="btn-success btn-sm flex-1">
                        ✓ Approve
                      </button>
                    )}
                    {b.status !== BOOKING_STATUS.REJECTED && (
                      <button onClick={() => confirmAction(b.id, BOOKING_STATUS.REJECTED, 'equipment')} disabled={updating[b.id]} className="btn-danger btn-sm flex-1">
                        ✕ Reject
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )
      )}

      <Modal
        isOpen={actionModal.isOpen}
        onClose={() => setActionModal({ isOpen: false, bookingId: null, status: null, type: 'room' })}
        title={`Confirm ${actionModal.status}`}
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-300">
            Are you sure you want to <strong className={actionModal.status === BOOKING_STATUS.APPROVED ? 'text-emerald-400' : 'text-red-400'}>{actionModal.status?.toLowerCase()}</strong> this booking?
          </p>
          <div>
            <label className="block text-xs font-semibold text-slate-400 mb-1">Reason (Optional)</label>
            <textarea
              className="input w-full min-h-[100px]"
              placeholder="Provide a reason for the user..."
              value={adminReason}
              onChange={e => setAdminReason(e.target.value)}
            />
          </div>
          <div className="flex gap-3 pt-2">
            <button
              onClick={() => setActionModal({ isOpen: false, bookingId: null, status: null, type: 'room' })}
              className="btn-secondary flex-1"
            >
              Cancel
            </button>
            <button
              onClick={executeStatusUpdate}
              className={`${actionModal.status === BOOKING_STATUS.APPROVED ? 'btn-success' : 'btn-danger'} flex-1`}
            >
              Confirm
            </button>
          </div>
        </div>
      </Modal>
      {/* Add / Edit Equipment Catalog Modal */}
      <Modal
        isOpen={catalogModalOpen}
        onClose={() => setCatalogModalOpen(false)}
        title={catalogForm.id ? 'Edit Equipment Item' : 'Add New Equipment'}
        size="md"
      >
        <form onSubmit={handleSaveCatalogItem} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Equipment Name *
            </label>
            <input
              type="text"
              required
              className="input w-full"
              placeholder="e.g. Laser Pointer, Portable Speaker, Extension Cord"
              value={catalogForm.name}
              onChange={(e) => setCatalogForm((f) => ({ ...f, name: e.target.value }))}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Category *
              </label>
              <select
                className="input w-full"
                value={catalogForm.category}
                onChange={(e) => setCatalogForm((f) => ({ ...f, category: e.target.value }))}
              >
                {EQUIPMENT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Total Quantity Available *
              </label>
              <input
                type="number"
                min="1"
                max="500"
                required
                className="input w-full"
                value={catalogForm.maxQuantity}
                onChange={(e) => setCatalogForm((f) => ({ ...f, maxQuantity: e.target.value }))}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Description
            </label>
            <textarea
              rows={2}
              className="input w-full resize-none"
              placeholder="Short description shown on the Book Equipment card…"
              value={catalogForm.description}
              onChange={(e) => setCatalogForm((f) => ({ ...f, description: e.target.value }))}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Spec Tags <span className="text-slate-500 font-normal">(comma-separated)</span>
            </label>
            <input
              type="text"
              className="input w-full"
              placeholder="e.g. HDMI, Portable, Backup Power"
              value={catalogForm.tags}
              onChange={(e) => setCatalogForm((f) => ({ ...f, tags: e.target.value }))}
            />
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={() => setCatalogModalOpen(false)}
              className="btn-secondary flex-1"
              disabled={catalogSaving}
            >
              Cancel
            </button>
            <button type="submit" className="btn-primary flex-1" disabled={catalogSaving}>
              {catalogSaving ? <Spinner size="sm" /> : (catalogForm.id ? 'Save Changes' : 'Add Equipment')}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={!!catalogToDelete}
        onClose={() => setCatalogToDelete(null)}
        onConfirm={confirmDeleteCatalogItem}
        loading={catalogToDelete ? !!updating[`cat-${catalogToDelete.id}`] : false}
        title="Remove Equipment Item"
        message={`Are you sure you want to remove "${catalogToDelete?.name || ''}" from the Book Equipment catalog?`}
        confirmLabel="Yes, Remove"
        danger
      >
        {catalogToDelete && (
          <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3 text-xs text-slate-300 space-y-0.5">
            <p className="font-semibold text-white">{catalogToDelete.name}</p>
            <p className="text-slate-400">
              {catalogToDelete.category} · Stock Qty: {catalogToDelete.maxQuantity}
            </p>
          </div>
        )}
      </ConfirmDialog>

      {/* Edit Classroom Equipment Tags & Capacity Modal */}
      <Modal
        isOpen={roomTagModal.isOpen}
        onClose={() => setRoomTagModal({ isOpen: false, building: '', room: '' })}
        title={`Edit Room Tags — ${roomTagModal.room}`}
        size="lg"
      >
        <form onSubmit={handleSaveRoomTags} className="space-y-4">
          <p className="text-xs text-slate-400">
            <span className="font-semibold text-primary-300">{roomTagModal.building}</span> · Toggle built-in hardware, customize labels, or add/remove custom equipment tags.
          </p>

          {/* Built-in Hardware Switches (Synced with Book Equipment) */}
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="rounded-xl bg-amber-500/[0.06] border border-amber-400/25 p-3 space-y-2">
              <label className="flex items-center justify-between gap-2 text-xs font-semibold text-white cursor-pointer">
                <span>Monitor <span className="text-[10px] font-normal text-amber-300">(Room-Checked)</span></span>
                <input
                  type="checkbox"
                  checked={roomTagForm.hasMonitor}
                  onChange={(e) => setRoomTagForm((f) => ({ ...f, hasMonitor: e.target.checked }))}
                  className="accent-primary-500 w-4 h-4"
                />
              </label>
              {roomTagForm.hasMonitor && (
                <input
                  type="text"
                  className="input text-xs py-1.5"
                  placeholder="e.g. Monitor 1 with HDMI"
                  value={roomTagForm.monitor}
                  onChange={(e) => setRoomTagForm((f) => ({ ...f, monitor: e.target.value }))}
                />
              )}
            </div>

            <div className="rounded-xl bg-amber-500/[0.06] border border-amber-400/25 p-3 space-y-2">
              <label className="flex items-center justify-between gap-2 text-xs font-semibold text-white cursor-pointer">
                <span>Projector <span className="text-[10px] font-normal text-amber-300">(Room-Checked)</span></span>
                <input
                  type="checkbox"
                  checked={roomTagForm.hasProjector}
                  onChange={(e) => setRoomTagForm((f) => ({ ...f, hasProjector: e.target.checked }))}
                  className="accent-primary-500 w-4 h-4"
                />
              </label>
              {roomTagForm.hasProjector && (
                <input
                  type="text"
                  className="input text-xs py-1.5"
                  placeholder="e.g. Projector 1, Projector 2"
                  value={roomTagForm.projector}
                  onChange={(e) => setRoomTagForm((f) => ({ ...f, projector: e.target.value }))}
                />
              )}
            </div>

            <label className="rounded-xl bg-surface-900/80 border border-white/10 p-3 flex items-center justify-between gap-2 text-xs font-semibold text-white cursor-pointer">
              <span>Chromecast (Wireless Cast)</span>
              <input
                type="checkbox"
                checked={roomTagForm.chromecast}
                onChange={(e) => setRoomTagForm((f) => ({ ...f, chromecast: e.target.checked }))}
                className="accent-primary-500 w-4 h-4"
              />
            </label>

            <label className="rounded-xl bg-amber-500/[0.06] border border-amber-400/25 p-3 flex items-center justify-between gap-2 text-xs font-semibold text-white cursor-pointer">
              <span>Extension Cord <span className="text-[10px] font-normal text-amber-300">(Room-Checked)</span></span>
              <input
                type="checkbox"
                checked={roomTagForm.powerExtension}
                onChange={(e) => setRoomTagForm((f) => ({ ...f, powerExtension: e.target.checked }))}
                className="accent-primary-500 w-4 h-4"
              />
            </label>
          </div>

          {/* Quick-Link Items from Book Equipment Catalog */}
          <div className="rounded-xl bg-surface-900/80 border border-primary-400/25 p-3.5 space-y-2">
            <p className="text-xs font-semibold text-primary-200">
              Connect Items from Book Equipment Catalog
            </p>
            <p className="text-[11px] text-slate-400">
              Click any item below to link it as a room tag — synced between Book Room and Book Equipment.
            </p>
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {catalogItems
                .filter((ci) => !['monitor', 'projector', 'extension-cord', 'chromecast', 'generator'].includes(String(ci.id || '').toLowerCase()))
                .map((ci) => {
                  const active = (roomTagForm.customTags || []).some(
                    (t) => t.toLowerCase() === String(ci.name || '').toLowerCase()
                  );
                  return (
                    <button
                      key={ci.id}
                      type="button"
                      onClick={() => handleToggleCatalogTagOnRoom(ci.name)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-all ${
                        active
                          ? 'bg-primary-500/25 text-primary-100 border-primary-400/60'
                          : 'bg-white/[0.04] text-slate-300 border-white/10 hover:border-white/25 hover:text-white'
                      }`}
                    >
                      {active ? '✓ ' : '+ '}
                      {ci.name}
                    </button>
                  );
                })}
            </div>
          </div>

          {/* Custom Equipment Tags (Add / Remove) */}
          <div className="rounded-xl bg-surface-900/80 border border-fuchsia-400/25 p-3.5 space-y-2.5">
            <label htmlFor="new-room-custom-tag" className="block text-xs font-semibold text-fuchsia-200">
              Additional Equipment Tags (Add / Remove)
            </label>
            <div className="flex gap-2">
              <input
                id="new-room-custom-tag"
                type="text"
                className="input flex-1 text-xs"
                placeholder="e.g. Smart Board, Sound System, Wireless Mic, Whiteboard…"
                value={newCustomTagInput}
                onChange={(e) => setNewCustomTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCustomRoomTag();
                  }
                }}
              />
              <button
                type="button"
                onClick={handleAddCustomRoomTag}
                className="btn-secondary btn-sm shrink-0"
              >
                + Add Tag
              </button>
            </div>
            {(roomTagForm.customTags || []).length > 0 ? (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {roomTagForm.customTags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-fuchsia-500/20 text-fuchsia-200 border border-fuchsia-400/35"
                  >
                    {tag}
                    <button
                      type="button"
                      onClick={() => handleRemoveCustomRoomTag(tag)}
                      className="hover:text-white font-bold"
                      aria-label={`Remove tag ${tag}`}
                    >
                      &times;
                    </button>
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-slate-500">No custom tags added yet.</p>
            )}
          </div>

          {/* Capacity & Expandable Settings */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Base Seats *</label>
              <input
                type="number"
                min="1"
                max="500"
                required
                className="input text-xs"
                value={roomTagForm.capacity}
                onChange={(e) => setRoomTagForm((f) => ({ ...f, capacity: Number(e.target.value) }))}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Max Seats *</label>
              <input
                type="number"
                min="1"
                max="500"
                required
                className="input text-xs"
                value={roomTagForm.expandable ? roomTagForm.maxCapacity : roomTagForm.capacity}
                disabled={!roomTagForm.expandable}
                onChange={(e) => setRoomTagForm((f) => ({ ...f, maxCapacity: Number(e.target.value) }))}
              />
            </div>
            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={roomTagForm.expandable}
                  onChange={(e) =>
                    setRoomTagForm((f) => ({
                      ...f,
                      expandable: e.target.checked,
                      maxCapacity: e.target.checked ? Math.max(f.capacity, f.maxCapacity) : f.capacity,
                    }))
                  }
                  className="accent-emerald-500 w-4 h-4"
                />
                Expandable
              </label>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <button
              type="button"
              onClick={handleResetRoomTags}
              disabled={roomTagSaving}
              className="btn-secondary text-xs flex items-center justify-center gap-1.5 text-amber-300 border-amber-400/30 hover:bg-amber-500/15"
            >
              <ArrowPathIcon className="w-3.5 h-3.5" />
              Reset Default
            </button>
            <div className="flex gap-2.5 flex-1">
              <button
                type="button"
                onClick={() => setRoomTagModal({ isOpen: false, building: '', room: '' })}
                className="btn-secondary flex-1"
                disabled={roomTagSaving}
              >
                Cancel
              </button>
              <button type="submit" className="btn-primary flex-1" disabled={roomTagSaving}>
                {roomTagSaving ? <Spinner size="sm" /> : 'Save Room Tags'}
              </button>
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default AdminPanel;
