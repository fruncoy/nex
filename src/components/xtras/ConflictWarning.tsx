import type { SchedulingConflict } from '../../types/xtras'

interface ConflictWarningProps {
  conflicts: SchedulingConflict[]
  isOpen: boolean
  onOverride: () => void
  onCancel: () => void
}

export default function ConflictWarning({
  conflicts,
  isOpen,
  onOverride,
  onCancel,
}: ConflictWarningProps) {
  if (!isOpen) return null

  return (
    /* Backdrop */
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="conflict-warning-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-center gap-3 border-b border-gray-200 px-6 py-4">
          <span className="text-2xl" aria-hidden="true">⚠️</span>
          <h2 id="conflict-warning-title" className="text-lg font-semibold text-gray-900">
            Scheduling Conflict Detected
          </h2>
        </div>

        {/* Body */}
        <div className="px-6 py-4">
          <p className="mb-4 text-sm text-gray-600">
            {conflicts.length === 1
              ? 'The following staff member has an overlapping booking:'
              : 'The following staff members have overlapping bookings:'}
          </p>

          <ul className="space-y-3">
            {conflicts.map((conflict, index) => (
              <li
                key={`${conflict.staffId}-${index}`}
                className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3"
              >
                <p className="font-medium text-amber-900">{conflict.staffName}</p>
                <p className="mt-0.5 text-sm text-amber-700">
                  Already booked for{' '}
                  <span className="font-medium">{conflict.conflictingBooking.clientName}</span>
                  {' '}·{' '}
                  {conflict.conflictingBooking.startTime} – {conflict.conflictingBooking.endTime}
                </p>
              </li>
            ))}
          </ul>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 border-t border-gray-200 px-6 py-4">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-gray-400 focus:ring-offset-2"
          >
            Go Back
          </button>
          <button
            type="button"
            onClick={onOverride}
            className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-medium text-white hover:bg-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:ring-offset-2"
          >
            Override Anyway
          </button>
        </div>
      </div>
    </div>
  )
}
