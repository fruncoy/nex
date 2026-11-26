import { useState, useEffect } from 'react'
import { Loader2, Search } from 'lucide-react'
import { useToast } from '../contexts/ToastContext'
import { xtrasService } from '../services/xtrasService'
import { supabase } from '../lib/supabase'
import type { StaffMember } from '../types/xtras'

interface StaffWithStats extends StaffMember {
  totalBookings: number
  completedBookings: number
  upcomingBookings: number
}

export function XtrasStaff() {
  const [staff, setStaff] = useState<StaffWithStats[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const { showToast } = useToast()

  useEffect(() => {
    load()
  }, [])

  const load = async () => {
    setLoading(true)
    try {
      // Get all bookings first
      const result = await xtrasService.getBookings()
      const bookings = result.success ? (result.data ?? []) : []

      // Extract unique staff IDs that have actually been assigned to Xtras bookings
      const xtrasStaffIds = new Set<string>()
      bookings.forEach(b => (b.staff_ids ?? []).forEach((id: string) => xtrasStaffIds.add(id)))

      if (xtrasStaffIds.size === 0) {
        setStaff([])
        return
      }

      // Fetch only those staff members
      const { data: staffData, error: staffError } = await supabase
        .from('newstaff_members')
        .select('id, name, phone, cohort_label, employment_status')
        .in('id', Array.from(xtrasStaffIds))
        .order('name')

      if (staffError) throw staffError

      const today = new Date().toISOString().slice(0, 10)

      const withStats: StaffWithStats[] = (staffData ?? []).map((s: any) => {
        const mine = bookings.filter(b => b.staff_ids?.includes(s.id) && b.status !== 'cancelled')
        return {
          id: s.id,
          name: s.name,
          phone: s.phone,
          cohort_label: s.cohort_label,
          employment_status: s.employment_status,
          totalBookings: mine.length,
          completedBookings: mine.filter(b => b.status === 'completed').length,
          upcomingBookings: mine.filter(b => b.booking_date >= today && b.status !== 'completed').length,
        } as StaffWithStats
      })

      setStaff(withStats)
    } catch {
      showToast('Failed to load staff', 'error')
    } finally {
      setLoading(false)
    }
  }

  const filtered = staff.filter(s => {
    if (!search.trim()) return true
    const q = search.toLowerCase()
    return s.name.toLowerCase().includes(q) || (s.phone ?? '').includes(q)
  })

  return (
    <div className="p-4 sm:p-6 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <p className="text-sm text-gray-500">{staff.length} staff assigned to Xtras</p>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            type="text"
            placeholder="Search name or phone..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-9 pr-4 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-nestalk-primary w-56"
          />
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 text-sm text-gray-500 py-16">
          <Loader2 className="w-5 h-5 animate-spin" />
          Loading staff...
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 text-gray-400 text-sm">
          {search ? 'No staff match your search.' : 'No staff have been assigned to any Xtras bookings yet.'}
        </div>
      ) : (
        <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600">Name</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600">Phone</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600">Cohort</th>
                <th className="text-center px-4 py-3 text-xs font-semibold text-gray-600">Status</th>
                <th className="text-center px-4 py-3 text-xs font-semibold text-gray-600">Total Jobs</th>
                <th className="text-center px-4 py-3 text-xs font-semibold text-gray-600">Completed</th>
                <th className="text-center px-4 py-3 text-xs font-semibold text-gray-600">Upcoming</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filtered.map(s => (
                <tr key={s.id} className={`hover:bg-gray-50 ${(s as any).employment_status === 'Blacklisted' ? 'bg-red-50/40' : ''}`}>
                  <td className="px-4 py-3 font-medium text-gray-900">{s.name}</td>
                  <td className="px-4 py-3 text-gray-700">{s.phone}</td>
                  <td className="px-4 py-3 text-gray-500 text-xs">{s.cohort_label ?? 'N/A'}</td>
                  <td className="px-4 py-3 text-center">
                    {(s as any).employment_status === 'Blacklisted' ? (
                      <span className="text-xs bg-red-100 text-red-700 px-2 py-0.5 rounded-full font-medium">Blacklisted</span>
                    ) : (
                      <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full font-medium">Employed</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-center font-semibold text-gray-900">{s.totalBookings}</td>
                  <td className="px-4 py-3 text-center text-emerald-700 font-semibold">{s.completedBookings}</td>
                  <td className="px-4 py-3 text-center text-blue-700 font-semibold">{s.upcomingBookings}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
