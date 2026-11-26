import React, { useState, useEffect } from 'react'
import { Loader2, Search } from 'lucide-react'
import { useToast } from '../contexts/ToastContext'
import { xtrasService } from '../services/xtrasService'
import type { XtrasClient } from '../types/xtras'

const SOURCE_LABELS: Record<string, string> = {
  instagram: 'Instagram',
  tiktok: 'TikTok',
  referral: 'Referral',
  word_of_mouth: 'Word of Mouth',
  sms_campaign: 'SMS Campaign',
}

export function XtrasClients() {
  const [clients, setClients] = useState<XtrasClient[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const { showToast } = useToast()

  useEffect(() => {
    load()
  }, [])

  const load = async () => {
    setLoading(true)
    try {
      const result = await xtrasService.getClients()
      if (!result.success) {
        showToast(result.error ?? 'Failed to load clients', 'error')
        return
      }
      setClients(result.data ?? [])
    } catch {
      showToast('Failed to load clients', 'error')
    } finally {
      setLoading(false)
    }
  }

  const filtered = clients.filter(c => {
    if (!search.trim()) return true
    const q = search.toLowerCase()
    return c.name.toLowerCase().includes(q) || c.phone.includes(q)
  })

  return (
    <div className="p-4 sm:p-6 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <p className="text-sm text-gray-500">{clients.length} clients total</p>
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
          Loading clients...
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 text-gray-400 text-sm">
          {search ? 'No clients match your search.' : 'No clients yet.'}
        </div>
      ) : (
        <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600">Name</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600">Phone</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600">Location</th>
                <th className="text-center px-4 py-3 text-xs font-semibold text-gray-600">Source</th>
                <th className="text-center px-4 py-3 text-xs font-semibold text-gray-600">Bookings</th>
                <th className="text-center px-4 py-3 text-xs font-semibold text-gray-600">Repeat</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600">First Booking</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filtered.map(c => (
                <tr key={c.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-medium text-gray-900">{c.name}</td>
                  <td className="px-4 py-3 text-gray-700">{c.phone}</td>
                  <td className="px-4 py-3 text-gray-500">{c.location ?? 'N/A'}</td>
                  <td className="px-4 py-3 text-center text-gray-600">
                    {SOURCE_LABELS[c.source] ?? c.source}
                  </td>
                  <td className="px-4 py-3 text-center font-semibold text-gray-900">{c.total_bookings}</td>
                  <td className="px-4 py-3 text-center">
                    {c.is_repeat ? (
                      <span className="text-xs bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full font-medium">Repeat</span>
                    ) : (
                      <span className="text-xs text-gray-400">New</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-gray-500 text-xs">
                    {c.first_booking_date
                      ? new Date(c.first_booking_date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
                      : 'N/A'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
