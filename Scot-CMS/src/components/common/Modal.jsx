// src/components/common/Modal.jsx
// Reusable modal dialog rendered via React Portal into document.body so it always
// centers cleanly over the viewport regardless of page scroll, transforms, or animations.

import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { XMarkIcon } from '@heroicons/react/24/outline';

const Modal = ({ isOpen, onClose, title, children, size = 'md' }) => {
  // Close on Escape key & lock background page scroll while modal is open
  useEffect(() => {
    if (!isOpen) return undefined;
    const handler = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', handler);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handler);
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const sizeClass = {
    sm: 'max-w-md',
    md: 'max-w-lg',
    lg: 'max-w-2xl',
    xl: 'max-w-4xl',
  }[size] || 'max-w-lg';

  const modalContent = (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />
      {/* Panel */}
      <div
        className={`relative z-10 w-full ${sizeClass} bg-surface-800/95 backdrop-blur-xl border border-white/15 rounded-2xl shadow-2xl animate-slide-up p-4 sm:p-6 max-h-[88dvh] overflow-y-auto my-auto`}
      >
        <div className="flex items-center justify-between gap-3 mb-4 pb-3 border-b border-white/10">
          <h2 id="modal-title" className="text-base sm:text-lg font-bold text-white leading-snug">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="btn-ghost p-1.5 min-h-[36px] rounded-lg shrink-0"
            aria-label="Close modal"
          >
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
};

export default Modal;
