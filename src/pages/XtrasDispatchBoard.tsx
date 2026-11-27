import { useState, useEffect, useCallback } from 'react'
import { Loader2, X, ChevronDown } from 'lucide-react'
import { useToast } from '../contexts/ToastContext'
import { useAuth } from '../contexts/AuthContext'
import { xtrasService } from '../services/xtrasService'
import { BookingForm } from '../components/xtras/BookingForm'
import { sendBookingConfirmationSMS } from '../services/xtrasSmsSevice'
import type { DispatchBooking } from '../components/xtras/DispatchBookingCard'
import type { XtrasBooking, BookingStatus, BookingFormData, ServiceCategory } from '../types/xtras'

const STATUS_FLOW: BookingStatus[] = ['pending', 'confirmed', 'completed']

const STATUS_COLORS: Record<BookingStatus, string> = {
  pending: 'bg-yellow-100 text-yellow-800 border-yellow-200',
  confirmed: 'bg-blue-100 text-blue-800 border-blue-200',
  completed: 'bg-green-100 text-green-800 border-green-200',
  cancelled: 'bg-gray-100 text-gray-500 border-gray-200',
}

const SERVICE_LABELS: Record<string, string> = {
  housekeeping_only: 'Housekeeping',
  housekeeping_laundry: 'Housekeeping + Laundry',
  home_cook_daily: 'Home Cook',
  meal_prep_session: 'Meal Prep',
  babysitting_session: 'Babysitting',
}

type FilterTab = 'all' | BookingStatus

const FILTER_TABS: { id: FilterTab; label: string }[] = [
  { id: 'all',       label: 'All' },
  { id: 'pending',   label: 'Pending' },
  { id: 'confirmed', label: 'Confirmed' },
  { id: 'completed', label: 'Completed' },
  { id: 'cancelled', label: 'Cancelled' },
]

export function XtrasDispatchBoard() {
  const [bookings, setBookings] = useState<DispatchBooking[]>([])
  const [loading, setLoading] = useState(true)
  const [staffMap, setStaffMap] = useState<Record<string, string>>({})
  const [activeTab, setActiveTab] = useState<FilterTab>('all')

  const [selectedBooking, setSelectedBooking] = useState<DispatchBooking | null>(null)
  const [updating, setUpdating] = useState(false)
  const [bookingModalOpen, setBookingModalOpen] = useState(false)
  const [_submitting, setSubmitting] = useState(false)
  const [ratingValue, setRatingValue] = useState<number>(0)
  const [ratingNotes, setRatingNotes] = useState('')
  const [savingRating, setSavingRating] = useState(false)

  const { showToast } = useToast()
  const { staff, user } = useAuth()

  useEffect(() => {
    xtrasService.getAvailableStaff().then(result => {
      if (result.success && result.data) {
        const map: Record<string, string> = {}
        result.data.forEach(s => { map[s.id] = s.name })
        setStaffMap(map)
      }
    })
  }, [])

  const loadBookings = useCallback(async () => {
    setLoading(true)
    try {
      const result = await xtrasService.getBookings()
      if (!result.success || !result.data) {
        showToast(result.error ?? 'Failed to load bookings', 'error')
        setBookings([])
        return
      }

      const dispatchBookings: DispatchBooking[] = result.data.map((b: XtrasBooking) => ({
        id: b.id,
        clientName: (b as any).client?.name ?? 'Unknown',
        clientPhone: (b as any).client?.phone ?? '',
        clientLocation: (b as any).client?.location ?? '',
        serviceCategory: b.service_category,
        bookingDate: b.booking_date,
        startTime: b.start_time,
        endTime: b.end_time,
        staffNames: (b.staff_ids ?? []).map((id: string) => staffMap[id] ?? id),
        status: b.status,
        price: b.price,
      }))

      setBookings(dispatchBookings)
    } catch (error: any) {
      showToast('Failed to load bookings', 'error')
    } finally {
      setLoading(false)
    }
  }, [staffMap, showToast])

  useEffect(() => {
    loadBookings()
  }, [loadBookings])

  const handleStatusUpdate = async (newStatus: BookingStatus) => {
    if (!selectedBooking) return
    setUpdating(true)
    try {
      const result = await xtrasService.updateBookingStatus(
        selectedBooking.id,
        newStatus,
        null,
        staff?.name ?? user?.email ?? null
      )
      if (!result.success) {
        showToast(result.error ?? 'Failed to update status', 'error')
        return
      }
      showToast(`Booking marked as ${newStatus}`, 'success')
      setSelectedBooking(null)
      loadBookings()
    } catch (error: any) {
      showToast(error?.message ?? 'Failed to update status', 'error')
    } finally {
      setUpdating(false)
    }
  }

  const handleCancel = async () => {
    if (!selectedBooking) return
    if (!confirm('Cancel this booking?')) return
    setUpdating(true)
    try {
      const result = await xtrasService.updateBookingStatus(
        selectedBooking.id,
        'cancelled',
        null,
        staff?.name ?? user?.email ?? null
      )
      if (!result.success) {
        showToast(result.error ?? 'Failed to cancel booking', 'error')
        return
      }
      showToast('Booking cancelled', 'success')
      setSelectedBooking(null)
      loadBookings()
    } catch (error: any) {
      showToast(error?.message ?? 'Failed to cancel', 'error')
    } finally {
      setUpdating(false)
    }
  }

  const nextStatus = (current: BookingStatus): BookingStatus | null => {
    const idx = STATUS_FLOW.indexOf(current)
    if (idx === -1 || idx === STATUS_FLOW.length - 1) return null
    return STATUS_FLOW[idx + 1]
  }

  const handleFormSubmit = async (formData: BookingFormData) => {
    setSubmitting(true)
    try {
      let clientId = formData.clientId
      if (!clientId) {
        const clientResult = await xtrasService.createClient({
          name: formData.clientName,
          phone: formData.clientPhone,
          location: formData.clientLocation || null,
          source: formData.clientSource,
        })
        if (!clientResult.success || !clientResult.data) {
          showToast(clientResult.error ?? 'Failed to create client', 'error')
          return
        }
        clientId = clientResult.data.id
      }
      const bookingResult = await xtrasService.createBooking({
        client_id: clientId,
        service_category: formData.serviceCategory as ServiceCategory,
        home_size: (formData.homeSize as any) || null,
        package_frequency: formData.packageFrequency,
        price: formData.price,
        booking_date: formData.bookingDate,
        start_time: formData.startTime,
        end_time: formData.endTime,
        staff_ids: formData.staffIds,
        created_by: staff?.name ?? user?.email ?? null,
      })
      if (!bookingResult.success || !bookingResult.data) {
        showToast(bookingResult.error ?? 'Failed to create booking', 'error')
        return
      }
      const booking = bookingResult.data
      await xtrasService.updateBookingStatus(booking.id, 'confirmed', null, staff?.name ?? user?.email ?? null)
      const staffResult = await xtrasService.getAvailableStaff()
      const staffMapLocal: Record<string, string> = {}
      staffResult.data?.forEach(s => { staffMapLocal[s.id] = s.name })
      const resolvedNames = (formData.staffIds ?? []).map((id: string) => staffMapLocal[id] ?? id)
      await sendBookingConfirmationSMS({ ...booking, staffNames: resolvedNames })
      showToast('Booking created and confirmed!', 'success')
      setBookingModalOpen(false)
      loadBookings()
    } catch (error: any) {
      showToast(error?.message ?? 'An unexpected error occurred', 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const handleSaveRating = async () => {
    if (!selectedBooking || ratingValue === 0) return
    setSavingRating(true)
    try {
      const result = await xtrasService.updateBookingRating(selectedBooking.id, ratingValue, ratingNotes || null)
      if (!result.success) { showToast(result.error ?? 'Failed to save rating', 'error'); return }
      showToast('Rating saved', 'success')
      loadBookings()
    } catch {
      showToast('Failed to save rating', 'error')
    } finally {
      setSavingRating(false)
    }
  }

  const filtered = activeTab === 'all' ? bookings : bookings.filter(b => b.status === activeTab)

  return (
    <div className="p-4 sm:p-6 space-y-4">
      {/* Top bar */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <p className="text-sm text-gray-500">{bookings.length} total bookings</p>
        <button
          onClick={() => setBookingModalOpen(true)}
          className="px-4 py-2 bg-nestalk-primary text-white rounded-lg text-sm font-medium hover:opacity-90"
        >
          + New Booking
        </button>
      </div>

      {/* Filter tabs */}
      <div className="border-b border-gray-200">
        <nav className="flex space-x-4 overflow-x-auto">
          {FILTER_TABS.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`pb-3 text-sm font-medium border-b-2 whitespace-nowrap transition-colors ${
                activeTab === tab.id
                  ? 'border-nestalk-primary text-nestalk-primary'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              {tab.label}
              {!loading && (
                <span className="ml-1.5 text-xs px-1.5 py-0.5 rounded-full bg-gray-100 text-gray-600">
                  {tab.id === 'all' ? bookings.length : bookings.filter(b => b.status === tab.id).length}
                </span>
              )}
            </button>
          ))}
        </nav>
      </div>

      {/* Bookings table */}
      {loading ? (
        <div className="flex items-center gap-2 text-sm text-gray-500 py-10 justify-center">
          <Loader2 className="w-5 h-5 animate-spin" />
          Loading bookings...
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 text-gray-400 text-sm">No {activeTab === 'all' ? '' : activeTab} bookings.</div>
      ) : (
        <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600">Client</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600">Service</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600">Date</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600">Time</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600">Staff</th>
                <th className="text-center px-4 py-3 text-xs font-semibold text-gray-600">Status</th>
                <th className="text-center px-4 py-3 text-xs font-semibold text-gray-600">Rating</th>
                <th className="text-right px-4 py-3 text-xs font-semibold text-gray-600">Price</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filtered.map(b => (
                <tr key={b.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3">
                    <p className="font-medium text-gray-900">{b.clientName}</p>
                    {b.clientLocation && <p className="text-xs text-gray-400">{b.clientLocation}</p>}
                  </td>
                  <td className="px-4 py-3 text-gray-700">{SERVICE_LABELS[b.serviceCategory] ?? b.serviceCategory}</td>
                  <td className="px-4 py-3 text-gray-700">
                    {(b as any).bookingDate
                      ? new Date((b as any).bookingDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
                      : 'N/A'}
                  </td>
                  <td className="px-4 py-3 text-gray-700 whitespace-nowrap">{b.startTime} – {b.endTime}</td>
                  <td className="px-4 py-3 text-gray-600 text-xs">{b.staffNames.length > 0 ? b.staffNames.join(', ') : 'Unassigned'}</td>
                  <td className="px-4 py-3 text-center">
                    <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium border ${STATUS_COLORS[b.status]}`}>
                      {b.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-center text-sm">
                    {(b as any).client_rating
                      ? <span className="text-yellow-400">{'★'.repeat((b as any).client_rating)}{'☆'.repeat(5 - (b as any).client_rating)}</span>
                      : <span className="text-gray-300 text-xs">No rating</span>}
                  </td>
                  <td className="px-4 py-3 text-right font-medium text-gray-900">
                    {(b as any).price != null ? `KES ${Number((b as any).price).toLocaleString()}` : 'N/A'}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={() => { setRatingValue((b as any).client_rating ?? 0); setRatingNotes((b as any).rating_notes ?? ''); setSelectedBooking(b) }}
                      className="text-xs px-2.5 py-1 rounded-lg bg-nestalk-primary/10 text-nestalk-primary font-semibold hover:bg-nestalk-primary/20 transition-colors"
                    >
                      Update
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Status update modal */}
      {selectedBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-sm">
            <div className="flex items-center justify-between p-4 border-b border-gray-100">
              <h2 className="font-semibold text-gray-900">Update Booking</h2>
              <button onClick={() => setSelectedBooking(null)} className="p-1 rounded-md text-gray-400 hover:text-gray-600 hover:bg-gray-100">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 space-y-2">
              <p className="text-sm font-medium text-gray-900">{selectedBooking.clientName}</p>
              <p className="text-sm text-gray-500">{selectedBooking.clientLocation}</p>
              <p className="text-sm text-gray-500">{selectedBooking.startTime} – {selectedBooking.endTime}</p>
              {selectedBooking.staffNames.length > 0 && (
                <p className="text-sm text-gray-500">Staff: {selectedBooking.staffNames.join(', ')}</p>
              )}
              <div className="pt-1">
                <span className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium border ${STATUS_COLORS[selectedBooking.status]}`}>
                  {selectedBooking.status}
                </span>
              </div>

              {/* Client rating — always visible, editable */}
              <div className="pt-3 border-t border-gray-100">
                <p className="text-xs font-semibold text-gray-500 mb-2">Client Rating</p>
                <div className="flex gap-1 mb-2">
                  {[1,2,3,4,5].map(star => (
                    <button
                      key={star}
                      onClick={() => setRatingValue(star)}
                      className={`text-2xl transition-colors ${star <= ratingValue ? 'text-yellow-400' : 'text-gray-200 hover:text-yellow-300'}`}
                    >
                      ★
                    </button>
                  ))}
                  {ratingValue > 0 && (
                    <button onClick={() => setRatingValue(0)} className="text-xs text-gray-400 hover:text-gray-600 ml-1 self-center">Clear</button>
                  )}
                </div>
                <textarea
                  rows={2}
                  placeholder="Notes (optional)..."
                  value={ratingNotes}
                  onChange={e => setRatingNotes(e.target.value)}
                  className="w-full text-xs border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-nestalk-primary resize-none"
                />
                <button
                  onClick={handleSaveRating}
                  disabled={savingRating || ratingValue === 0}
                  className="mt-2 w-full px-4 py-2 bg-nestalk-primary text-white rounded-lg text-sm font-medium hover:opacity-90 disabled:opacity-40 flex items-center justify-center gap-2"
                >
                  {savingRating && <Loader2 className="w-4 h-4 animate-spin" />}
                  Save Rating
                </button>
              </div>
            </div>
            <div className="p-4 border-t border-gray-100 space-y-2">
              {nextStatus(selectedBooking.status) && (
                <button
                  onClick={() => handleStatusUpdate(nextStatus(selectedBooking.status)!)}
                  disabled={updating}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50"
                >
                  {updating ? <Loader2 className="w-4 h-4 animate-spin" /> : <ChevronDown className="w-4 h-4" />}
                  Mark as {nextStatus(selectedBooking.status)}
                </button>
              )}
              {selectedBooking.status !== 'cancelled' && selectedBooking.status !== 'completed' && (
                <button
                  onClick={handleCancel}
                  disabled={updating}
                  className="w-full px-4 py-2 border border-red-300 text-red-600 rounded-lg hover:bg-red-50 transition-colors disabled:opacity-50 text-sm"
                >
                  Cancel Booking
                </button>
              )}
              <button onClick={() => setSelectedBooking(null)} className="w-full px-4 py-2 text-gray-600 hover:text-gray-800 text-sm">
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Booking creation modal */}
      {bookingModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50" onClick={e => { if (e.target === e.currentTarget) setBookingModalOpen(false) }}>
          <div className="bg-white rounded-xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex justify-end p-3 border-b border-gray-100">
              <button onClick={() => setBookingModalOpen(false)} className="text-gray-400 hover:text-gray-600 text-xl font-light leading-none">✕</button>
            </div>
            <BookingForm onSubmit={handleFormSubmit} onCancel={() => setBookingModalOpen(false)} />
          </div>
        </div>
      )}
    </div>
  )
}
