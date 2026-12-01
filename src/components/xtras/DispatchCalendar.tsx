import DispatchBookingCard, { type DispatchBooking } from './DispatchBookingCard'

interface DispatchCalendarProps {
  selectedDate: string // YYYY-MM-DD
  bookings: DispatchBooking[]
  onBookingClick: (booking: DispatchBooking) => void
  onDateChange: (date: string) => void
}

export default function DispatchCalendar({
  selectedDate,
  bookings,
  onBookingClick,
  onDateChange: _onDateChange,
}: DispatchCalendarProps) {
  const sorted = [...bookings].sort((a, b) => a.startTime.localeCompare(b.startTime))

  return (
    <div className="flex flex-col h-full">
      {/* Bookings list */}
      <div className="flex-1 overflow-y-auto px-4 py-4">
        {sorted.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <p className="text-gray-500 text-base font-medium">No bookings for this day</p>
            <p className="text-gray-400 text-sm mt-1">
              Select a different date or create a new booking.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-gray-400 font-medium uppercase tracking-wide">
              {sorted.length} booking{sorted.length !== 1 ? 's' : ''}
            </p>
            {sorted.map((booking) => (
              <DispatchBookingCard
                key={booking.id}
                booking={booking}
                onClick={() => onBookingClick(booking)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

export type { DispatchBooking }
