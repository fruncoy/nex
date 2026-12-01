import type { BookingStatus, ServiceCategory } from '../../types/xtras'

interface DispatchBooking {
  id: string
  clientName: string
  clientPhone: string
  clientLocation: string
  serviceCategory: ServiceCategory
  startTime: string
  endTime: string
  staffNames: string[]
  status: BookingStatus
}

interface DispatchBookingCardProps {
  booking: DispatchBooking
  onClick: () => void
}

const SERVICE_LABELS: Record<ServiceCategory, string> = {
  housekeeping_only: 'Housekeeping',
  housekeeping_laundry: 'Housekeeping + Laundry',
  home_cook_daily: 'Home Cook (Daily)',
  meal_prep_session: 'Meal Prep Session',
  babysitting_session: 'Babysitting',
}

const STATUS_STYLES: Record<BookingStatus, { badge: string; border: string }> = {
  pending: {
    badge: 'bg-yellow-100 text-yellow-800',
    border: 'border-l-yellow-400',
  },
  confirmed: {
    badge: 'bg-blue-100 text-blue-800',
    border: 'border-l-blue-400',
  },
  completed: {
    badge: 'bg-green-100 text-green-800',
    border: 'border-l-green-400',
  },
  cancelled: {
    badge: 'bg-gray-100 text-gray-500',
    border: 'border-l-gray-300',
  },
}

export default function DispatchBookingCard({ booking, onClick }: DispatchBookingCardProps) {
  const { badge, border } = STATUS_STYLES[booking.status]

  return (
    <button
      onClick={onClick}
      className={`w-full text-left bg-white rounded-lg border border-l-4 ${border} border-gray-200 shadow-sm p-4 active:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500 min-h-[72px]`}
    >
      {/* Top row: time + status badge */}
      <div className="flex items-center justify-between gap-2 mb-2">
        <span className="text-sm font-semibold text-gray-700">
          {booking.startTime} – {booking.endTime}
        </span>
        <span className={`text-xs font-medium px-2 py-0.5 rounded-full capitalize ${badge}`}>
          {booking.status}
        </span>
      </div>

      {/* Client name */}
      <p className="text-base font-semibold text-gray-900 leading-tight truncate">
        {booking.clientName}
      </p>

      {/* Location */}
      {booking.clientLocation && (
        <p className="text-sm text-gray-500 truncate mt-0.5">
          {booking.clientLocation}
        </p>
      )}

      {/* Service label */}
      <p className="text-sm text-gray-600 mt-1">
        {SERVICE_LABELS[booking.serviceCategory] ?? booking.serviceCategory}
      </p>

      {/* Staff names */}
      {booking.staffNames.length > 0 && (
        <p className="text-sm text-gray-500 mt-1 truncate">
          Staff: {booking.staffNames.join(', ')}
        </p>
      )}
    </button>
  )
}

export type { DispatchBooking }
