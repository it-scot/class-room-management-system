// src/pages/DocPage.jsx
// Public interactive documentation portal at /doc.
// Features dynamic TOC, live search, dark/light reading mode, click-to-zoom HD screenshot lightbox,
// print/PDF export, and direct link to /doc/edit for administrators.

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  MagnifyingGlassIcon,
  XMarkIcon,
  PrinterIcon,
  PencilSquareIcon,
  ArrowTopRightOnSquareIcon,
  SunIcon,
  MoonIcon,
  Bars3BottomLeftIcon,
  PhotoIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  MagnifyingGlassPlusIcon,
  MagnifyingGlassMinusIcon,
  ArrowUpIcon,
  BookOpenIcon,
} from '@heroicons/react/24/outline';
import { DEFAULT_DOC_TITLE, DEFAULT_DOC_HTML } from '../data/defaultDocHtml';
import { fetchLiveDocumentation, subscribeToDocUpdates } from '../services/docsService';
import { processDocHtml } from '../utils/docSanitizer';
import { useAuth } from '../store/AuthContext';
import '../styles/docsPortal.css';

const DocPage = () => {
  const { isAdmin } = useAuth();
  const isSessionAdmin = typeof sessionStorage !== 'undefined' && sessionStorage.getItem('scot_admin_auth') === 'true';
  const canEditHighlight = isAdmin || isSessionAdmin;

  const [liveDoc, setLiveDoc] = useState(null);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeId, setActiveId] = useState('');
  const [lightMode, setLightMode] = useState(false);
  const [mobileTocOpen, setMobileTocOpen] = useState(false);
  const [lightboxIdx, setLightboxIdx] = useState(null);
  const [lightboxZoomed, setLightboxZoomed] = useState(false);
  const [showBackToTop, setShowBackToTop] = useState(false);

  const articleRef = useRef(null);

  useEffect(() => {
    let mounted = true;
    const unsub = subscribeToDocUpdates((docObj) => {
      if (mounted) setLiveDoc(docObj);
    });
    fetchLiveDocumentation()
      .then((docObj) => {
        if (mounted) setLiveDoc(docObj);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  const docTitle = liveDoc?.title || DEFAULT_DOC_TITLE;
  const rawHtml = liveDoc?.html || DEFAULT_DOC_HTML;

  const processed = useMemo(() => processDocHtml(rawHtml), [rawHtml]);

  useEffect(() => {
    if (processed.headings.length > 0 && !activeId) {
      setActiveId(processed.headings[0].id);
    }
  }, [processed.headings, activeId]);

  // Scroll spy & back-to-top visibility
  useEffect(() => {
    const handleScroll = () => {
      setShowBackToTop(window.scrollY > 500);
      if (!articleRef.current || processed.headings.length === 0) return;
      let current = processed.headings[0].id;
      for (const h of processed.headings) {
        const el = document.getElementById(h.id);
        if (el) {
          const rect = el.getBoundingClientRect();
          if (rect.top <= 140) {
            current = h.id;
          }
        }
      }
      setActiveId(current);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [processed.headings]);

  // Live search matching across sections in the rendered DOM
  const matchingSectionIds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return null;
    if (typeof DOMParser === 'undefined') return new Set();
    const parser = new DOMParser();
    const doc = parser.parseFromString(`<div>${processed.html}</div>`, 'text/html');
    const sections = Array.from(doc.querySelectorAll('section[id]'));
    const matched = new Set();
    sections.forEach((sec) => {
      if ((sec.textContent || '').toLowerCase().includes(q)) {
        matched.add(sec.getAttribute('id'));
      }
    });
    // Also match headings if custom HTML didn't wrap in <section>
    processed.headings.forEach((h) => {
      if (h.text.toLowerCase().includes(q)) matched.add(h.id);
    });
    return matched;
  }, [searchQuery, processed.html, processed.headings]);

  // Visually filter/highlight sections when searching
  useEffect(() => {
    const root = articleRef.current;
    if (!root) return;
    const sections = Array.from(root.querySelectorAll('section[id]'));
    sections.forEach((sec) => {
      const id = sec.getAttribute('id');
      if (!matchingSectionIds) {
        sec.style.display = '';
        sec.classList.remove('doc-search-hit');
      } else if (matchingSectionIds.has(id)) {
        sec.style.display = '';
        sec.classList.add('doc-search-hit');
      } else {
        sec.style.display = 'none';
        sec.classList.remove('doc-search-hit');
      }
    });
  }, [matchingSectionIds, processed.html]);

  const jumpToSection = useCallback((id) => {
    setMobileTocOpen(false);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setActiveId(id);
    }
  }, []);

  // Delegate clicks inside rendered HTML: open HD lightbox on image clicks, smooth-scroll on #hash links
  const handleArticleClick = (e) => {
    const img = e.target.closest('img');
    if (img) {
      e.preventDefault();
      const idxAttr = img.getAttribute('data-doc-img-idx');
      const idx = idxAttr !== null ? Number(idxAttr) : processed.images.findIndex((i) => i.src === img.getAttribute('src'));
      if (idx >= 0 && processed.images[idx]) {
        setLightboxIdx(idx);
        setLightboxZoomed(false);
      }
      return;
    }

    const link = e.target.closest('a[href^="#"]');
    if (link) {
      const targetId = link.getAttribute('href').slice(1);
      if (targetId) {
        e.preventDefault();
        jumpToSection(targetId);
      }
    }
  };

  // Keyboard navigation for lightbox
  useEffect(() => {
    if (lightboxIdx === null) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setLightboxIdx(null);
      } else if (e.key === 'ArrowRight') {
        setLightboxIdx((prev) => (prev + 1) % processed.images.length);
        setLightboxZoomed(false);
      } else if (e.key === 'ArrowLeft') {
        setLightboxIdx((prev) => (prev - 1 + processed.images.length) % processed.images.length);
        setLightboxZoomed(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxIdx, processed.images.length]);

  const activeLightboxImage = lightboxIdx !== null ? processed.images[lightboxIdx] : null;
  const visibleHeadings = matchingSectionIds
    ? processed.headings.filter((h) => matchingSectionIds.has(h.id))
    : processed.headings;

  const formattedUpdatedAt = liveDoc?.updatedAt
    ? new Date(liveDoc.updatedAt).toLocaleString([], {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  return (
    <div
      className={`min-h-screen transition-colors duration-300 ${
        lightMode
          ? 'doc-theme-light bg-slate-50 text-slate-900'
          : 'bg-[#070B14] text-slate-100'
      }`}
    >
      {/* Top Sticky Documentation Navigation Bar */}
      <header
        className={`doc-no-print sticky top-0 z-40 border-b backdrop-blur-xl transition-colors ${
          lightMode
            ? 'bg-white/90 border-slate-200/90 shadow-sm'
            : 'bg-[#0B0F19]/85 border-white/10 shadow-xl'
        }`}
      >
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          {/* Brand */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileTocOpen((v) => !v)}
              className={`lg:hidden p-2 rounded-xl border transition-colors ${
                lightMode
                  ? 'border-slate-200 text-slate-700 hover:bg-slate-100'
                  : 'border-white/10 text-slate-300 hover:bg-white/10'
              }`}
              aria-label="Toggle table of contents"
            >
              <Bars3BottomLeftIcon className="w-5 h-5" />
            </button>
            <Link to="/doc" className="flex items-center gap-2.5 shrink-0">
              <img
                src="/scot-logo.png"
                alt="SCOT Campus Logo"
                className="w-9 h-9 rounded-xl object-contain"
              />
              <div className="hidden sm:flex flex-col">
                <span className={`font-extrabold text-sm leading-tight ${lightMode ? 'text-slate-900' : 'text-white'}`}>
                  SCOT FMS Docs
                </span>
                <span className={`text-[10px] font-bold uppercase tracking-widest ${lightMode ? 'text-indigo-600' : 'text-indigo-400'}`}>
                  Interactive User Guide
                </span>
              </div>
            </Link>
          </div>

          {/* Live Search Bar */}
          <div className="flex-1 max-w-md relative">
            <MagnifyingGlassIcon
              className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none ${
                lightMode ? 'text-slate-400' : 'text-slate-400'
              }`}
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search guide (e.g. projector, KPI, cancel, 3 days)…"
              aria-label="Search documentation"
              className={`w-full pl-10 pr-9 py-2 rounded-xl text-sm border outline-none transition-all ${
                lightMode
                  ? 'bg-slate-100 border-slate-200 text-slate-900 placeholder-slate-400 focus:bg-white focus:border-indigo-500'
                  : 'bg-white/5 border-white/10 text-white placeholder-slate-400 focus:bg-white/10 focus:border-indigo-400'
              }`}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-indigo-400"
                aria-label="Clear search"
              >
                <XMarkIcon className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Right Action Controls */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setLightMode((v) => !v)}
              className={`p-2 rounded-xl border transition-colors ${
                lightMode
                  ? 'border-slate-200 text-slate-700 hover:bg-slate-100'
                  : 'border-white/10 text-slate-300 hover:bg-white/10'
              }`}
              title={lightMode ? 'Switch to Dark Reading Mode' : 'Switch to Light Paper Mode'}
              aria-label="Toggle reading theme"
            >
              {lightMode ? <MoonIcon className="w-4 h-4" /> : <SunIcon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className={`hidden md:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-colors ${
                lightMode
                  ? 'border-slate-200 text-slate-700 hover:bg-slate-100'
                  : 'border-white/10 text-slate-200 hover:bg-white/10'
              }`}
              title="Print or Save as PDF"
            >
              <PrinterIcon className="w-4 h-4" />
              <span>Print / PDF</span>
            </button>

            <Link
              to="/doc/edit"
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-all ${
                canEditHighlight
                  ? 'bg-amber-500/15 border-amber-500/35 text-amber-400 hover:bg-amber-500/25'
                  : lightMode
                    ? 'border-slate-200 text-slate-700 hover:bg-slate-100'
                    : 'border-white/10 text-slate-300 hover:bg-white/10'
              }`}
              title="Edit documentation HTML & content (Admin)"
            >
              <PencilSquareIcon className="w-4 h-4" />
              <span className="hidden sm:inline">Edit Docs</span>
            </Link>

            <Link
              to="/"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg shadow-indigo-600/25 transition-all"
            >
              <span className="hidden sm:inline">Open Portal</span>
              <ArrowTopRightOnSquareIcon className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </header>

      {/* Mobile TOC Drawer */}
      {mobileTocOpen && (
        <div className="doc-no-print lg:hidden fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex">
          <div
            className={`w-80 max-w-[85vw] h-full p-5 overflow-y-auto shadow-2xl ${
              lightMode ? 'bg-white text-slate-900' : 'bg-[#0E1424] text-slate-100'
            }`}
          >
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-white/10">
              <span className="font-extrabold text-sm flex items-center gap-2">
                <BookOpenIcon className="w-4 h-4 text-indigo-400" />
                Table of Contents
              </span>
              <button
                type="button"
                onClick={() => setMobileTocOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/10"
              >
                <XMarkIcon className="w-5 h-5" />
              </button>
            </div>
            <nav className="space-y-1">
              {visibleHeadings.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => jumpToSection(h.id)}
                  className={`w-full text-left px-3 py-2 rounded-xl text-sm font-medium transition-colors ${
                    activeId === h.id
                      ? 'bg-indigo-600/20 text-indigo-400 font-bold'
                      : lightMode
                        ? 'text-slate-600 hover:bg-slate-100'
                        : 'text-slate-300 hover:bg-white/5'
                  }`}
                >
                  {h.text}
                </button>
              ))}
            </nav>
          </div>
          <div className="flex-1" onClick={() => setMobileTocOpen(false)} />
        </div>
      )}

      {/* Main Content Wrapper */}
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-8">
        {/* Hero Header Card */}
        <div
          className={`rounded-3xl p-6 sm:p-9 mb-8 border relative overflow-hidden ${
            lightMode
              ? 'bg-gradient-to-br from-indigo-600 via-indigo-700 to-slate-900 text-white border-indigo-500/20 shadow-xl'
              : 'bg-gradient-to-br from-indigo-950/90 via-[#111827] to-[#0B0F19] text-white border-indigo-500/25 shadow-2xl'
          }`}
        >
          <div className="absolute -right-16 -top-16 w-72 h-72 rounded-full bg-indigo-500/20 blur-3xl pointer-events-none" />
          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-3 max-w-3xl">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-xs font-bold text-indigo-200">
                <BookOpenIcon className="w-3.5 h-3.5" />
                <span>Official Interactive Documentation</span>
                {liveDoc && (
                  <span className="ml-1 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px]">
                    Live Custom Edition
                  </span>
                )}
              </div>
              <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-white">
                {docTitle}
              </h1>
              <p className="text-sm sm:text-base text-indigo-100/85 leading-relaxed">
                Explore step-by-step workflows, visual guides, and click any screenshot to zoom in full-screen HD.
                {formattedUpdatedAt && (
                  <span className="block text-xs text-indigo-200/75 mt-1.5">
                    Last updated {formattedUpdatedAt} by {liveDoc.updatedBy}
                  </span>
                )}
              </p>
            </div>

            <div className="doc-no-print flex flex-wrap items-center gap-2.5 shrink-0">
              {processed.images.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setLightboxIdx(0);
                    setLightboxZoomed(false);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white text-xs font-bold transition-all"
                >
                  <PhotoIcon className="w-4 h-4" />
                  <span>Browse {processed.images.length} HD Screenshots</span>
                </button>
              )}
              <Link
                to="/doc/edit"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white text-slate-900 hover:bg-indigo-50 text-xs font-extrabold shadow-lg transition-all"
              >
                <PencilSquareIcon className="w-4 h-4 text-indigo-600" />
                <span>Customize HTML</span>
              </Link>
            </div>
          </div>
        </div>

        {/* Search Results Banner */}
        {matchingSectionIds && (
          <div
            className={`doc-no-print mb-6 px-4 py-3 rounded-2xl border flex items-center justify-between gap-3 text-sm ${
              lightMode
                ? 'bg-indigo-50 border-indigo-200 text-indigo-900'
                : 'bg-indigo-500/10 border-indigo-500/30 text-indigo-200'
            }`}
          >
            <span>
              Showing <strong>{matchingSectionIds.size}</strong> matching section{matchingSectionIds.size === 1 ? '' : 's'} for{' '}
              <code className="px-1.5 py-0.5 rounded bg-black/20 font-bold">{searchQuery}</code>
            </span>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="text-xs font-bold underline hover:opacity-80"
            >
              Show All Sections
            </button>
          </div>
        )}

        {/* Two-Column Body: Sticky Sidebar TOC + Interactive Content */}
        <div className="grid grid-cols-1 lg:grid-cols-[270px_minmax(0,1fr)] gap-8 items-start">
          {/* Desktop Sticky Sidebar TOC */}
          <aside className="doc-no-print hidden lg:block sticky top-24">
            <div
              className={`rounded-2xl p-4 border ${
                lightMode
                  ? 'bg-white border-slate-200 shadow-sm'
                  : 'bg-[#0D1322]/90 border-white/10 shadow-xl'
              }`}
            >
              <div className="flex items-center justify-between mb-3 px-2">
                <span className={`text-[11px] font-extrabold uppercase tracking-widest ${lightMode ? 'text-slate-500' : 'text-slate-400'}`}>
                  On This Page
                </span>
                <span className="text-[11px] font-bold text-indigo-400">
                  {visibleHeadings.length} sections
                </span>
              </div>
              <nav className="space-y-1 max-h-[calc(100vh-210px)] overflow-y-auto pr-1">
                {visibleHeadings.map((h) => {
                  const isActive = activeId === h.id;
                  return (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => jumpToSection(h.id)}
                      className={`w-full text-left px-3 py-2 rounded-xl text-xs font-semibold transition-all leading-snug ${
                        isActive
                          ? lightMode
                            ? 'bg-indigo-50 text-indigo-700 border-l-2 border-indigo-600 font-bold'
                            : 'bg-indigo-500/15 text-indigo-300 border-l-2 border-indigo-400 font-bold'
                          : lightMode
                            ? 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                            : 'text-slate-400 hover:bg-white/5 hover:text-white'
                      }`}
                    >
                      {h.text}
                    </button>
                  );
                })}
                {visibleHeadings.length === 0 && (
                  <p className="text-xs text-slate-500 px-2 py-3">No matching sections.</p>
                )}
              </nav>
            </div>
          </aside>

          {/* Main Rendered HTML Documentation */}
          <main
            className={`rounded-3xl p-5 sm:p-9 border ${
              lightMode
                ? 'bg-white border-slate-200 shadow-sm'
                : 'bg-[#0D1322]/75 border-white/10 shadow-2xl'
            }`}
          >
            {loading ? (
              <div className="py-16 text-center text-slate-400 text-sm">
                Loading interactive documentation…
              </div>
            ) : matchingSectionIds && matchingSectionIds.size === 0 ? (
              <div className="py-16 text-center space-y-3">
                <p className="text-lg font-bold">No matching documentation sections found</p>
                <p className="text-sm text-slate-400">
                  Try another keyword like <code>room</code>, <code>projector</code>, <code>portable</code>, <code>cancel</code>, or <code>KPI</code>.
                </p>
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-500"
                >
                  Reset Search
                </button>
              </div>
            ) : (
              <article
                ref={articleRef}
                onClick={handleArticleClick}
                className="doc-pro"
                dangerouslySetInnerHTML={{ __html: processed.html }}
              />
            )}
          </main>
        </div>
      </div>

      {/* Floating Back to Top Button */}
      {showBackToTop && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="doc-no-print fixed bottom-6 right-6 z-30 p-3 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white shadow-xl shadow-indigo-600/35 transition-all"
          title="Back to top"
          aria-label="Back to top"
        >
          <ArrowUpIcon className="w-5 h-5" />
        </button>
      )}

      {/* Full-Screen HD Image Lightbox Carousel */}
      {activeLightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Screenshot Fullscreen Viewer"
          className="doc-no-print fixed inset-0 z-50 bg-black/92 backdrop-blur-md flex flex-col"
          onClick={() => setLightboxIdx(null)}
        >
          {/* Top Lightbox Toolbar */}
          <div
            className="flex items-center justify-between px-4 sm:px-6 py-3.5 border-b border-white/10 bg-black/40"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-w-0 pr-4">
              <p className="text-sm font-bold text-white truncate">{activeLightboxImage.caption}</p>
              <p className="text-xs text-slate-400">
                Screenshot {lightboxIdx + 1} of {processed.images.length} · Use ← / → arrows or click outside to close
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setLightboxZoomed((z) => !z)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition-colors"
                title={lightboxZoomed ? 'Fit to screen' : 'Zoom to full resolution'}
              >
                {lightboxZoomed ? (
                  <>
                    <MagnifyingGlassMinusIcon className="w-4 h-4" />
                    <span className="hidden sm:inline">Fit Screen</span>
                  </>
                ) : (
                  <>
                    <MagnifyingGlassPlusIcon className="w-4 h-4" />
                    <span className="hidden sm:inline">Zoom HD</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setLightboxIdx(null)}
                className="p-2 rounded-xl bg-white/10 hover:bg-red-500/80 text-white transition-colors"
                aria-label="Close lightbox"
              >
                <XMarkIcon className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Lightbox Image Viewport */}
          <div className="flex-1 relative flex items-center justify-center overflow-auto p-4 sm:p-8">
            {processed.images.length > 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxIdx((prev) => (prev - 1 + processed.images.length) % processed.images.length);
                  setLightboxZoomed(false);
                }}
                className="fixed left-3 sm:left-6 top-1/2 -translate-y-1/2 z-20 p-3 rounded-full bg-black/70 hover:bg-indigo-600 text-white border border-white/20 shadow-xl transition-all"
                aria-label="Previous screenshot"
              >
                <ChevronLeftIcon className="w-6 h-6" />
              </button>
            )}

            <img
              src={activeLightboxImage.src}
              alt={activeLightboxImage.alt}
              onClick={(e) => {
                e.stopPropagation();
                setLightboxZoomed((z) => !z);
              }}
              className={`rounded-2xl border border-white/15 shadow-2xl transition-all duration-200 ${
                lightboxZoomed
                  ? 'max-w-none w-[1360px] cursor-zoom-out'
                  : 'max-w-full max-h-[76vh] object-contain cursor-zoom-in'
              }`}
            />

            {processed.images.length > 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxIdx((prev) => (prev + 1) % processed.images.length);
                  setLightboxZoomed(false);
                }}
                className="fixed right-3 sm:right-6 top-1/2 -translate-y-1/2 z-20 p-3 rounded-full bg-black/70 hover:bg-indigo-600 text-white border border-white/20 shadow-xl transition-all"
                aria-label="Next screenshot"
              >
                <ChevronRightIcon className="w-6 h-6" />
              </button>
            )}
          </div>

          {/* Bottom Thumbnail Strip */}
          {processed.images.length > 1 && (
            <div
              className="px-4 py-3 border-t border-white/10 bg-black/50 flex items-center gap-2 overflow-x-auto"
              onClick={(e) => e.stopPropagation()}
            >
              {processed.images.map((img, i) => (
                <button
                  key={`${img.src}-${i}`}
                  type="button"
                  onClick={() => {
                    setLightboxIdx(i);
                    setLightboxZoomed(false);
                  }}
                  className={`shrink-0 rounded-lg overflow-hidden border-2 transition-all ${
                    i === lightboxIdx
                      ? 'border-indigo-400 ring-2 ring-indigo-500/50 opacity-100 scale-105'
                      : 'border-white/15 opacity-55 hover:opacity-90'
                  }`}
                  title={img.caption}
                >
                  <img src={img.src} alt={img.alt} className="h-11 w-20 object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default DocPage;
