// src/pages/DocEditorPage.jsx
// Admin-protected live HTML & Visual Documentation Editor at /doc/edit.
// Supports Split View (Raw HTML + Live Preview), Visual Rich-Text Canvas, and Full HTML Code mode,
// plus a 1-click HD Screenshot Gallery Picker, HTML backup download, Save & Publish, and Reset to Default.

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  ArrowLeftIcon,
  CodeBracketIcon,
  EyeIcon,
  PencilIcon,
  PhotoIcon,
  CloudArrowUpIcon,
  ArrowPathIcon,
  ArrowDownTrayIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  SunIcon,
  MoonIcon,
  PlusIcon,
  SparklesIcon,
} from '@heroicons/react/24/outline';
import { DEFAULT_DOC_TITLE, DEFAULT_DOC_HTML, DOC_IMAGE_GALLERY } from '../data/defaultDocHtml';
import {
  fetchLiveDocumentation,
  saveLiveDocumentation,
  resetLiveDocumentation,
} from '../services/docsService';
import { sanitizeDocHtml } from '../utils/docSanitizer';
import { useAuth } from '../store/AuthContext';
import Modal from '../components/common/Modal';
import '../styles/docsPortal.css';

const SNIPPET_TEMPLATES = {
  section: `\n<section id="new-section" class="doc-section">\n  <h2>New Section Heading</h2>\n  <p>Write your clear step-by-step explanation here.</p>\n</section>\n`,
  alertRed: `\n<div class="doc-alert alert-red">\n  <strong>Important Notice:</strong> Highlight critical rules or warnings here.\n</div>\n`,
  alertTeal: `\n<div class="doc-alert alert-teal">\n  <strong>Helpful Tip:</strong> Share a quick shortcut or best practice here.\n</div>\n`,
  callouts: `\n<div class="doc-callouts">\n  <div class="doc-callout-pill"><span class="pin">1</span> <strong>First Step:</strong> Describe what the user should click or enter.</div>\n  <div class="doc-callout-pill pill-emerald"><span class="pin">2</span> <strong>Second Step:</strong> Explain the expected result.</div>\n</div>\n`,
  faq: `\n<details open>\n  <summary>New Frequently Asked Question?</summary>\n  <p>Provide a clear, helpful answer here.</p>\n</details>\n`,
  table: `\n<div class="doc-table-wrap">\n  <table>\n    <thead>\n      <tr><th>Column 1</th><th>Column 2</th><th>Notes</th></tr>\n    </thead>\n    <tbody>\n      <tr><td><strong>Item A</strong></td><td>Detail</td><td>Additional info</td></tr>\n    </tbody>\n  </table>\n</div>\n`,
};

const DocEditorPage = () => {
  const { user } = useAuth();
  const adminEmail = user?.email || 'admin@scot.lk';

  const [title, setTitle] = useState(DEFAULT_DOC_TITLE);
  const [html, setHtml] = useState(DEFAULT_DOC_HTML);
  const [isCustomized, setIsCustomized] = useState(false);
  const [lastUpdatedInfo, setLastUpdatedInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [dirty, setDirty] = useState(false);

  // Modes: 'split' (HTML + live preview), 'visual' (contentEditable), 'code' (full HTML)
  const [mode, setMode] = useState('split');
  const [lightPreview, setLightPreview] = useState(false);

  // Modals
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [customImgUrl, setCustomImgUrl] = useState('');
  const [customImgCaption, setCustomImgCaption] = useState('');
  const [resetModalOpen, setResetModalOpen] = useState(false);

  const textareaRef = useRef(null);
  const visualRef = useRef(null);
  const visualSeedVersionRef = useRef(0);
  const [visualSeedVersion, setVisualSeedVersion] = useState(0);

  useEffect(() => {
    let mounted = true;
    fetchLiveDocumentation()
      .then((docObj) => {
        if (!mounted) return;
        if (docObj && docObj.html) {
          setTitle(docObj.title || DEFAULT_DOC_TITLE);
          setHtml(docObj.html);
          setIsCustomized(true);
          setLastUpdatedInfo({
            updatedBy: docObj.updatedBy,
            updatedAt: docObj.updatedAt,
          });
        } else {
          setTitle(DEFAULT_DOC_TITLE);
          setHtml(DEFAULT_DOC_HTML);
          setIsCustomized(false);
          setLastUpdatedInfo(null);
        }
        visualSeedVersionRef.current += 1;
        setVisualSeedVersion(visualSeedVersionRef.current);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  // Seed visual contentEditable canvas only when switching into visual mode or reloading/resetting
  useEffect(() => {
    if (mode === 'visual' && visualRef.current) {
      visualRef.current.innerHTML = sanitizeDocHtml(html);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, visualSeedVersion]);

  const sanitizedPreviewHtml = useMemo(() => sanitizeDocHtml(html), [html]);

  const insertHtmlSnippet = (snippet) => {
    if (mode === 'visual' && visualRef.current) {
      visualRef.current.focus();
      try {
        document.execCommand('insertHTML', false, snippet);
      } catch {
        visualRef.current.insertAdjacentHTML('beforeend', snippet);
      }
      setHtml(visualRef.current.innerHTML);
      setDirty(true);
      return;
    }

    const ta = textareaRef.current;
    if (ta) {
      const start = ta.selectionStart ?? html.length;
      const end = ta.selectionEnd ?? html.length;
      const next = html.slice(0, start) + snippet + html.slice(end);
      setHtml(next);
      setDirty(true);
      requestAnimationFrame(() => {
        ta.focus();
        const cursor = start + snippet.length;
        ta.setSelectionRange(cursor, cursor);
      });
    } else {
      setHtml((prev) => prev + snippet);
      setDirty(true);
    }
  };

  const applyVisualFormat = (command, value = null) => {
    if (mode !== 'visual') {
      toast('Switch to Visual mode to use inline rich-text buttons, or insert HTML snippets directly.', { icon: 'ℹ️' });
      return;
    }
    if (!visualRef.current) return;
    visualRef.current.focus();
    document.execCommand(command, false, value);
    setHtml(visualRef.current.innerHTML);
    setDirty(true);
  };

  const handleInsertGalleryImage = (src, caption) => {
    const safeSrc = String(src || '').trim();
    if (!safeSrc) {
      toast.error('Please enter a valid image URL.');
      return;
    }
    const safeCaption = String(caption || 'SCOT Facility Management System Screenshot')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    const figureHtml = `\n<figure class="doc-figure">\n  <div class="doc-img-shell">\n    <img src="${safeSrc}" alt="${safeCaption}" />\n    <span class="doc-zoom-hint">Click image to zoom HD</span>\n  </div>\n  <figcaption>${safeCaption}</figcaption>\n</figure>\n`;
    insertHtmlSnippet(figureHtml);
    setGalleryOpen(false);
    setCustomImgUrl('');
    setCustomImgCaption('');
    toast.success('Screenshot figure inserted!');
  };

  const handleSave = async () => {
    const trimmedHtml = String(html || '').trim();
    if (!trimmedHtml) {
      toast.error('Documentation HTML cannot be empty.');
      return;
    }
    setSaving(true);
    try {
      const saved = await saveLiveDocumentation({
        title: title.trim() || DEFAULT_DOC_TITLE,
        html: trimmedHtml,
        adminEmail,
      });
      setIsCustomized(true);
      setDirty(false);
      setLastUpdatedInfo({
        updatedBy: saved?.updatedBy || adminEmail,
        updatedAt: saved?.updatedAt || new Date().toISOString(),
      });
      toast.success('Documentation published live to /doc!');
    } catch (err) {
      toast.error(err?.message || 'Failed to publish documentation.');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setResetting(true);
    try {
      await resetLiveDocumentation(adminEmail);
      setTitle(DEFAULT_DOC_TITLE);
      setHtml(DEFAULT_DOC_HTML);
      setIsCustomized(false);
      setLastUpdatedInfo(null);
      setDirty(false);
      visualSeedVersionRef.current += 1;
      setVisualSeedVersion(visualSeedVersionRef.current);
      setResetModalOpen(false);
      toast.success('Documentation restored to the built-in default guide.');
    } catch (err) {
      toast.error(err?.message || 'Failed to reset documentation.');
    } finally {
      setResetting(false);
    }
  };

  const handleDownloadHtml = () => {
    const fullDoc = `<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="UTF-8" />\n<title>${title.replace(/</g, '&lt;')}</title>\n</head>\n<body>\n${html}\n</body>\n</html>`;
    const blob = new Blob([fullDoc], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'SCOT_FMS_Documentation.html';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success('HTML backup downloaded.');
  };

  const galleryGroups = useMemo(() => {
    const map = new Map();
    DOC_IMAGE_GALLERY.forEach((item) => {
      if (!map.has(item.group)) map.set(item.group, []);
      map.get(item.group).push(item);
    });
    return Array.from(map.entries());
  }, []);

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100 flex flex-col">
      {/* Top Sticky Editor Toolbar */}
      <header className="sticky top-0 z-40 bg-[#0B0F19]/95 backdrop-blur-xl border-b border-white/10 shadow-xl">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          {/* Left: Back + Status */}
          <div className="flex items-center gap-3">
            <Link
              to="/doc"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-slate-200 transition-colors"
            >
              <ArrowLeftIcon className="w-4 h-4" />
              <span>View Live /doc</span>
            </Link>

            <div className="flex items-center gap-2">
              <span className="font-extrabold text-sm text-white hidden sm:inline">
                Documentation HTML Editor
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                  isCustomized
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                    : 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30'
                }`}
              >
                {isCustomized ? 'Custom Live' : 'Default Template'}
              </span>
              {dirty && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                  Unsaved
                </span>
              )}
            </div>
          </div>

          {/* Center: View Mode Switcher */}
          <div className="flex items-center bg-white/5 p-1 rounded-xl border border-white/10">
            <button
              type="button"
              onClick={() => setMode('split')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                mode === 'split'
                  ? 'bg-indigo-600 text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <EyeIcon className="w-3.5 h-3.5" />
              <span>Split Preview</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('visual')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                mode === 'visual'
                  ? 'bg-indigo-600 text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <PencilIcon className="w-3.5 h-3.5" />
              <span>Visual Editor</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('code')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                mode === 'code'
                  ? 'bg-indigo-600 text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <CodeBracketIcon className="w-3.5 h-3.5" />
              <span>HTML Code</span>
            </button>
          </div>

          {/* Right: Actions */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLightPreview((v) => !v)}
              className="p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 transition-colors"
              title={lightPreview ? 'Preview in Dark Mode' : 'Preview in Light Mode'}
              aria-label="Toggle preview theme"
            >
              {lightPreview ? <MoonIcon className="w-4 h-4" /> : <SunIcon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={handleDownloadHtml}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-slate-300 transition-colors"
              title="Download HTML Backup"
            >
              <ArrowDownTrayIcon className="w-4 h-4" />
              <span>Export HTML</span>
            </button>

            <button
              type="button"
              onClick={() => setResetModalOpen(true)}
              disabled={saving || resetting}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-xs font-bold text-red-300 transition-colors disabled:opacity-50"
            >
              <ArrowPathIcon className="w-4 h-4" />
              <span className="hidden md:inline">Reset Default</span>
            </button>

            <button
              type="button"
              onClick={handleSave}
              disabled={saving || loading}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold shadow-lg shadow-emerald-600/25 transition-all disabled:opacity-50"
            >
              <CloudArrowUpIcon className="w-4 h-4" />
              <span>{saving ? 'Publishing…' : 'Save & Publish'}</span>
            </button>
          </div>
        </div>

        {/* Secondary Formatting & Snippet Toolbar */}
        <div className="border-t border-white/5 bg-[#090D16]/90">
          <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center gap-2">
            {/* Title Input */}
            <div className="flex items-center gap-2 flex-1 min-w-[240px] max-w-md">
              <label htmlFor="doc-title-input" className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 shrink-0">
                Title:
              </label>
              <input
                id="doc-title-input"
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setDirty(true);
                }}
                className="w-full px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-xs font-semibold text-white focus:border-indigo-400 outline-none"
                placeholder="Documentation Title"
              />
            </div>

            <div className="h-5 w-px bg-white/10 hidden sm:block" />

            {/* Rich Text Controls (Active in Visual Mode) */}
            {mode === 'visual' && (
              <div className="flex items-center gap-1">
                <button type="button" onClick={() => applyVisualFormat('formatBlock', 'h2')} className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/15 text-xs font-bold text-slate-200">H2</button>
                <button type="button" onClick={() => applyVisualFormat('formatBlock', 'h3')} className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/15 text-xs font-bold text-slate-200">H3</button>
                <button type="button" onClick={() => applyVisualFormat('bold')} className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/15 text-xs font-black text-slate-200">B</button>
                <button type="button" onClick={() => applyVisualFormat('italic')} className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/15 text-xs italic font-bold text-slate-200">I</button>
                <button type="button" onClick={() => applyVisualFormat('insertUnorderedList')} className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/15 text-xs font-semibold text-slate-200">• List</button>
                <button type="button" onClick={() => applyVisualFormat('insertOrderedList')} className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/15 text-xs font-semibold text-slate-200">1. List</button>
              </div>
            )}

            {/* 1-Click Component Inserts (Work in ALL modes) */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setGalleryOpen(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/30 text-indigo-200 text-xs font-bold transition-colors"
              >
                <PhotoIcon className="w-3.5 h-3.5" />
                <span>Insert Screenshot</span>
              </button>
              <button
                type="button"
                onClick={() => insertHtmlSnippet(SNIPPET_TEMPLATES.section)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 text-xs font-semibold"
              >
                <PlusIcon className="w-3.5 h-3.5" />
                <span>Section</span>
              </button>
              <button
                type="button"
                onClick={() => insertHtmlSnippet(SNIPPET_TEMPLATES.callouts)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 text-xs font-semibold"
              >
                <SparklesIcon className="w-3.5 h-3.5 text-amber-400" />
                <span>Step Pills</span>
              </button>
              <button
                type="button"
                onClick={() => insertHtmlSnippet(SNIPPET_TEMPLATES.alertRed)}
                className="px-2.5 py-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-red-300 text-xs font-semibold"
              >
                + Warning Box
              </button>
              <button
                type="button"
                onClick={() => insertHtmlSnippet(SNIPPET_TEMPLATES.alertTeal)}
                className="px-2.5 py-1.5 rounded-lg bg-teal-500/10 hover:bg-teal-500/20 border border-teal-500/25 text-teal-300 text-xs font-semibold"
              >
                + Tip Box
              </button>
              <button
                type="button"
                onClick={() => insertHtmlSnippet(SNIPPET_TEMPLATES.table)}
                className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 text-xs font-semibold"
              >
                + Table
              </button>
              <button
                type="button"
                onClick={() => insertHtmlSnippet(SNIPPET_TEMPLATES.faq)}
                className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 text-xs font-semibold"
              >
                + FAQ Item
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Editor Workspace */}
      <main className="flex-1 max-w-[1600px] w-full mx-auto p-4 sm:p-6">
        {loading ? (
          <div className="py-24 text-center text-slate-400 text-sm">
            Loading documentation editor…
          </div>
        ) : (
          <div
            className={`grid gap-5 ${
              mode === 'split' ? 'grid-cols-1 xl:grid-cols-2' : 'grid-cols-1'
            }`}
          >
            {/* Raw HTML Code Pane (Split & Code Modes) */}
            {(mode === 'split' || mode === 'code') && (
              <div className="flex flex-col rounded-2xl border border-white/10 bg-[#0B1020] overflow-hidden shadow-2xl">
                <div className="px-4 py-2.5 bg-white/[0.03] border-b border-white/10 flex items-center justify-between text-xs">
                  <span className="font-bold text-indigo-300 flex items-center gap-1.5">
                    <CodeBracketIcon className="w-4 h-4" />
                    HTML Source Code
                  </span>
                  <span className="text-slate-400 font-mono">
                    {html.length.toLocaleString()} chars · Editing as {adminEmail}
                  </span>
                </div>
                <textarea
                  ref={textareaRef}
                  aria-label="Documentation HTML source code"
                  value={html}
                  onChange={(e) => {
                    setHtml(e.target.value);
                    setDirty(true);
                  }}
                  spellCheck={false}
                  className={`w-full flex-1 p-4 bg-transparent text-slate-100 font-mono text-[13px] leading-relaxed outline-none resize-none ${
                    mode === 'split' ? 'min-h-[72vh]' : 'min-h-[76vh]'
                  }`}
                />
              </div>
            )}

            {/* Live Styled Preview Pane (Split Mode) */}
            {mode === 'split' && (
              <div
                className={`flex flex-col rounded-2xl border overflow-hidden shadow-2xl ${
                  lightPreview
                    ? 'doc-theme-light bg-white border-slate-200'
                    : 'bg-[#0D1322] border-white/10'
                }`}
              >
                <div
                  className={`px-4 py-2.5 border-b flex items-center justify-between text-xs ${
                    lightPreview
                      ? 'bg-slate-50 border-slate-200 text-slate-700'
                      : 'bg-white/[0.03] border-white/10 text-emerald-300'
                  }`}
                >
                  <span className="font-bold flex items-center gap-1.5">
                    <CheckCircleIcon className="w-4 h-4" />
                    Live Preview ({lightPreview ? 'Light Paper' : 'Dark SCOT Theme'})
                  </span>
                  <span className="text-[11px] opacity-75">
                    Sidebar TOC auto-updates from &lt;h2&gt; headings
                  </span>
                </div>
                <div className="p-6 overflow-y-auto max-h-[74vh]">
                  <article
                    className="doc-pro"
                    dangerouslySetInnerHTML={{ __html: sanitizedPreviewHtml }}
                  />
                </div>
              </div>
            )}

            {/* Visual Rich-Text Canvas (Visual Mode) */}
            {mode === 'visual' && (
              <div
                className={`rounded-2xl border overflow-hidden shadow-2xl ${
                  lightPreview
                    ? 'doc-theme-light bg-white border-slate-200'
                    : 'bg-[#0D1322] border-white/10'
                }`}
              >
                <div
                  className={`px-4 py-2.5 border-b flex items-center justify-between text-xs ${
                    lightPreview
                      ? 'bg-slate-50 border-slate-200 text-slate-700'
                      : 'bg-white/[0.03] border-white/10 text-indigo-300'
                  }`}
                >
                  <span className="font-bold flex items-center gap-1.5">
                    <PencilIcon className="w-4 h-4" />
                    Visual Editor — Click anywhere below to type &amp; edit directly
                  </span>
                  <span className="text-[11px] opacity-75">
                    Changes sync automatically with HTML Code
                  </span>
                </div>
                <div className="p-6 sm:p-9 max-w-5xl mx-auto">
                  <div
                    ref={visualRef}
                    role="textbox"
                    aria-label="Visual documentation editor"
                    aria-multiline="true"
                    contentEditable
                    suppressContentEditableWarning
                    onInput={() => {
                      if (visualRef.current) {
                        setHtml(visualRef.current.innerHTML);
                        setDirty(true);
                      }
                    }}
                    className="doc-pro doc-visual-canvas min-h-[70vh]"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {lastUpdatedInfo?.updatedAt && (
          <p className="mt-4 text-xs text-slate-500 text-right">
            Last published: {new Date(lastUpdatedInfo.updatedAt).toLocaleString()} by {lastUpdatedInfo.updatedBy}
          </p>
        )}
      </main>

      {/* Screenshot Gallery Picker Modal */}
      <Modal
        isOpen={galleryOpen}
        onClose={() => setGalleryOpen(false)}
        title="Insert HD Screenshot Into Documentation"
        size="lg"
      >
        <div className="space-y-5 max-h-[72vh] overflow-y-auto pr-1">
          {/* Custom Image URL Option */}
          <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-3">
            <p className="text-xs font-extrabold uppercase tracking-wider text-indigo-300">
              Option 1: Insert Custom Image URL
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={customImgUrl}
                onChange={(e) => setCustomImgUrl(e.target.value)}
                placeholder="https://… or /docs-images/custom.png"
                className="px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-white placeholder-slate-500 outline-none focus:border-indigo-400"
              />
              <input
                type="text"
                value={customImgCaption}
                onChange={(e) => setCustomImgCaption(e.target.value)}
                placeholder="Figure caption…"
                className="px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-white placeholder-slate-500 outline-none focus:border-indigo-400"
              />
            </div>
            <button
              type="button"
              onClick={() => handleInsertGalleryImage(customImgUrl, customImgCaption)}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-colors"
            >
              Insert Custom Image
            </button>
          </div>

          {/* Built-In 19 HD Screenshots Gallery */}
          <div className="space-y-4">
            <p className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
              Option 2: Built-In Crisp 1360px HD Screenshots ({DOC_IMAGE_GALLERY.length})
            </p>
            {galleryGroups.map(([groupName, items]) => (
              <div key={groupName} className="space-y-2">
                <h4 className="text-xs font-bold text-indigo-300">{groupName}</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {items.map((item) => (
                    <button
                      key={item.src}
                      type="button"
                      onClick={() => handleInsertGalleryImage(item.src, item.label)}
                      className="group text-left rounded-xl overflow-hidden border border-white/10 bg-white/[0.02] hover:border-indigo-400/60 hover:bg-indigo-500/10 transition-all"
                    >
                      <div className="aspect-[16/9] bg-[#0B0F19] overflow-hidden border-b border-white/10">
                        <img
                          src={item.src}
                          alt={item.label}
                          className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-300"
                        />
                      </div>
                      <div className="p-2.5 flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-200 truncate">
                          {item.label}
                        </span>
                        <span className="text-[10px] font-extrabold text-indigo-400 shrink-0">
                          + Insert
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </Modal>

      {/* Reset to Default Confirmation Modal */}
      <Modal
        isOpen={resetModalOpen}
        onClose={() => !resetting && setResetModalOpen(false)}
        title="Reset Documentation to Built-In Default?"
        size="sm"
      >
        <div className="flex items-start gap-3.5">
          <div className="shrink-0 w-10 h-10 rounded-xl flex items-center justify-center border bg-red-500/15 border-red-500/30">
            <ExclamationTriangleIcon className="w-5 h-5 text-red-400" />
          </div>
          <p className="text-sm text-slate-200 leading-relaxed">
            This will remove all custom edits published to <code>/doc</code> and restore the original built-in SCOT Facility Management System guide.
          </p>
        </div>
        <div className="flex flex-col-reverse sm:flex-row gap-2.5 mt-6 sm:justify-end">
          <button
            type="button"
            className="btn-secondary btn-sm w-full sm:w-auto"
            onClick={() => setResetModalOpen(false)}
            disabled={resetting}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn-danger btn-sm w-full sm:w-auto"
            onClick={handleReset}
            disabled={resetting}
          >
            {resetting ? 'Resetting…' : 'Yes, Reset to Default'}
          </button>
        </div>
      </Modal>
    </div>
  );
};

export default DocEditorPage;
