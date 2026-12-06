import { AlertCircle } from 'lucide-react'

export default function ErrorMessage({
  title,
  message,
  onRetry,
  retryLabel = 'Try again',
  className = '',
}) {
  if (!message) {
    return null
  }

  return (
    <div
      role="alert"
      className={`flex items-start justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 ${className}`}
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle
          className="mt-0.5 h-4 w-4 shrink-0 text-red-700"
          aria-hidden="true"
        />
        <div>
          {title && <p className="font-semibold text-red-950">{title}</p>}
          <p className={title ? 'mt-0.5 text-xs leading-relaxed' : ''}>
            {message}
          </p>
        </div>
      </div>

      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="shrink-0 rounded-full border border-red-300 bg-white px-3 py-1 text-xs font-medium text-red-800 hover:bg-red-100"
        >
          {retryLabel}
        </button>
      )}
    </div>
  )
}
