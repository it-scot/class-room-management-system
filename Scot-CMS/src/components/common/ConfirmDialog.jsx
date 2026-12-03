// src/components/common/ConfirmDialog.jsx
// Clean, accessible confirm/cancel dialog built on Portal Modal.

import React from 'react';
import Modal from './Modal';
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline';

const ConfirmDialog = ({
  isOpen,
  onClose,
  onConfirm,
  title   = 'Are you sure?',
  message = 'This action cannot be undone.',
  confirmLabel = 'Confirm',
  cancelLabel  = 'Cancel',
  danger  = true,
  loading = false,
  children,
}) => (
  <Modal isOpen={isOpen} onClose={loading ? () => {} : onClose} title={title} size="sm">
    <div className="flex items-start gap-3.5">
      <div
        className={`shrink-0 w-10 h-10 rounded-xl flex items-center justify-center border ${
          danger
            ? 'bg-red-500/15 border-red-500/30'
            : 'bg-primary-500/15 border-primary-500/30'
        }`}
      >
        <ExclamationTriangleIcon className={`w-5 h-5 ${danger ? 'text-red-400' : 'text-primary-400'}`} />
      </div>
      <div className="flex-1 min-w-0 space-y-2.5">
        <p className="text-sm text-slate-200 leading-relaxed">{message}</p>
        {children}
      </div>
    </div>
    <div className="flex flex-col-reverse sm:flex-row gap-2.5 mt-6 sm:justify-end">
      <button
        type="button"
        className="btn-secondary btn-sm w-full sm:w-auto"
        onClick={onClose}
        disabled={loading}
      >
        {cancelLabel}
      </button>
      <button
        type="button"
        className={`${danger ? 'btn-danger' : 'btn-primary'} btn-sm w-full sm:w-auto`}
        onClick={onConfirm}
        disabled={loading}
      >
        {loading ? 'Cancelling…' : confirmLabel}
      </button>
    </div>
  </Modal>
);

export default ConfirmDialog;
