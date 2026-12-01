import type { XtrasPackage, ServiceCategory } from '../../types/xtras'

interface PackageProgressProps {
  package: XtrasPackage
  onScheduleVisit?: () => void
  onCompleteVisit?: () => void
}

const SERVICE_LABELS: Record<ServiceCategory, string> = {
  housekeeping_only: 'Housekeeping',
  housekeeping_laundry: 'Housekeeping + Laundry',
  home_cook_daily: 'Home Cook (Daily)',
  meal_prep_session: 'Meal Prep Session',
  babysitting_session: 'Babysitting',
}

const STATUS_BADGE: Record<XtrasPackage['status'], string> = {
  active: 'bg-blue-100 text-blue-800',
  completed: 'bg-green-100 text-green-800',
  cancelled: 'bg-gray-100 text-gray-500',
}

export default function PackageProgress({
  package: pkg,
  onScheduleVisit,
  onCompleteVisit,
}: PackageProgressProps) {
  const visitsRemaining = pkg.total_visits - pkg.visits_used
  const progressPercent =
    pkg.total_visits > 0 ? Math.round((pkg.visits_used / pkg.total_visits) * 100) : 0
  const isComplete = pkg.status === 'completed' || visitsRemaining <= 0
  const isCancelled = pkg.status === 'cancelled'

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
      {/* Header: service + status badge */}
      <div className="flex items-start justify-between gap-2 mb-3">
        <div>
          <p className="text-base font-semibold text-gray-900">
            {SERVICE_LABELS[pkg.service_category] ?? pkg.service_category}
          </p>
          {pkg.client?.name && (
            <p className="text-sm text-gray-500 mt-0.5">{pkg.client.name}</p>
          )}
        </div>
        <span
          className={`text-xs font-medium px-2 py-0.5 rounded-full capitalize whitespace-nowrap ${STATUS_BADGE[pkg.status]}`}
        >
          {pkg.status}
        </span>
      </div>

      {/* Progress bar */}
      <div className="mb-2">
        <div className="flex justify-between text-xs text-gray-500 mb-1">
          <span>
            {pkg.visits_used} / {pkg.total_visits} visits used
          </span>
          <span>{progressPercent}%</span>
        </div>
        <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              isComplete ? 'bg-green-500' : isCancelled ? 'bg-gray-300' : 'bg-blue-500'
            }`}
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>

      {/* Dot indicators */}
      <div className="flex flex-wrap gap-1.5 my-3">
        {Array.from({ length: pkg.total_visits }).map((_, i) => (
          <span
            key={i}
            className={`w-4 h-4 rounded-full border-2 inline-block ${
              i < pkg.visits_used
                ? isCancelled
                  ? 'bg-gray-300 border-gray-300'
                  : 'bg-blue-500 border-blue-500'
                : 'bg-white border-gray-300'
            }`}
            aria-label={i < pkg.visits_used ? 'Visit used' : 'Visit remaining'}
          />
        ))}
      </div>

      {/* Visits remaining text */}
      {isComplete ? (
        <p className="text-sm font-semibold text-green-700 mb-3">
          ✅ Package Complete
        </p>
      ) : isCancelled ? (
        <p className="text-sm text-gray-400 mb-3">Package cancelled</p>
      ) : (
        <p className="text-sm text-gray-600 mb-3">
          <span className="font-semibold text-gray-800">{visitsRemaining}</span>{' '}
          visit{visitsRemaining !== 1 ? 's' : ''} remaining
        </p>
      )}

      {/* Price */}
      <p className="text-xs text-gray-400 mb-4">
        KES {pkg.price_paid.toLocaleString()} paid
      </p>

      {/* Action buttons — hidden when cancelled */}
      {!isCancelled && !isComplete && (
        <div className="flex gap-2">
          {onScheduleVisit && (
            <button
              onClick={onScheduleVisit}
              className="flex-1 py-2 px-3 rounded-lg border border-blue-500 text-blue-600 text-sm font-medium hover:bg-blue-50 active:bg-blue-100 focus:outline-none focus:ring-2 focus:ring-blue-500 min-h-[44px]"
            >
              Schedule Next Visit
            </button>
          )}
          {onCompleteVisit && (
            <button
              onClick={onCompleteVisit}
              className="flex-1 py-2 px-3 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 active:bg-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-500 min-h-[44px]"
            >
              Mark Visit Complete
            </button>
          )}
        </div>
      )}
    </div>
  )
}
