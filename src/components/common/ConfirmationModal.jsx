import LoadingSpinner from './LoadingSpinner'
import Modal from './Modal'

export default function ConfirmationModal({
  isOpen,
  title = 'Confirm action',
  subtitle,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'default',
  isLoading = false,
  onConfirm,
  onClose,
}) {
  const confirmButtonClasses =
    variant === 'danger'
      ? 'bg-red-700 text-white hover:bg-red-800 focus-visible:outline-red-700'
      : 'bg-[#11121B] text-[#D4AF37] border border-[#D4AF37]/60 hover:bg-[#1e2030] focus-visible:outline-[#D4AF37]'

  return (
    <Modal isOpen={isOpen} title={title} subtitle={subtitle} onClose={onClose}>
      <div className="space-y-5">
        {message && (
          <p className="text-sm leading-relaxed text-[#242424]">{message}</p>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[#11121B]/10 pt-4">
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            className="rounded-full border border-[#11121B]/20 bg-white px-4 py-2 text-xs font-medium text-[#242424] hover:bg-[#FAF8F2] disabled:opacity-50"
          >
            {cancelLabel}
          </button>

          <button
            type="button"
            onClick={onConfirm}
            disabled={isLoading}
            className={`inline-flex items-center gap-2 rounded-full px-5 py-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60 ${confirmButtonClasses}`}
          >
            {isLoading && <LoadingSpinner size="sm" />}
            <span>{confirmLabel}</span>
          </button>
        </div>
      </div>
    </Modal>
  )
}
