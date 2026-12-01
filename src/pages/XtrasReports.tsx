import React, { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { Loader2 } from 'lucide-react'

const SERVICE_LABELS: Record<string, string> = {
  housekeeping_only: 'Housekeeping Only',
  housekeeping_laundry: 'Housekeeping + Laundry',
  home_cook_daily: 'Home Cook (Daily)',
  meal_prep_session: 'Meal Prep Session',
  babysitting_session: 'Babysitting',
}
const HOME_SIZE_LABELS: Record<string, string> = {
  studio: 'Studio',
  '1_bedroom': '1 Bedroom',
  '2_bedroom': '2 Bedroom',
  '3_bedroom': '3 Bedroom',
  '4_bedroom': '4 Bedroom',
}
const SOURCE_LABELS: Record<string, string> = {
  instagram: 'Instagram',
  tiktok: 'TikTok',
  referral: 'Referral',
  word_of_mouth: 'Word of Mouth',
  sms_campaign: 'SMS Campaign',
}

interface ReportData {
  totalBookings: number
  totalRevenue: number
  byService: Record<string, number>
  byHomeSize: Record<string, number>
  bySource: Record<string, number>
  topClients: { name: string; phone: string; count: number }[]
  topStaff: { name: string; count: number }[]
}

async function fetchReport(from: string, to: string): Promise<ReportData> {
  const { data: bookings, error } = await supabase
    .from('xtras_bookings')
    .select('service_category, home_size, price, status, staff_ids, client_id, xtras_clients ( name, phone, source )')
    .gte('booking_date', from)
    .lte('booking_date', to)
  if (error) throw new Error(error.message)
  const active = (bookings ?? []).filter((r: any) => r.status !== 'cancelled')
  const byService: Record<string, number> = {}
  const byHomeSize: Record<string, number> = {}
  const bySource: Record<string, number> = {}
  const clientMap: Record<string, { name: string; phone: string; count: number }> = {}
  const staffCountMap: Record<string, number> = {}
  let totalRevenue = 0
  for (const row of active) {
    byService[row.service_category] = (byService[row.service_category] ?? 0) + 1
    if (row.home_size) byHomeSize[row.home_size] = (byHomeSize[row.home_size] ?? 0) + 1
    const src = row.xtras_clients?.source
    if (src) bySource[src] = (bySource[src] ?? 0) + 1
    totalRevenue += row.price ?? 0
    if (row.client_id && row.xtras_clients) {
      if (!clientMap[row.client_id]) clientMap[row.client_id] = { name: row.xtras_clients.name, phone: row.xtras_clients.phone, count: 0 }
      clientMap[row.client_id].count++
    }
    for (const id of (row.staff_ids ?? [])) staffCountMap[id] = (staffCountMap[id] ?? 0) + 1
  }
  const staffIds = Object.keys(staffCountMap)
  let topStaff: { name: string; count: number }[] = []
  if (staffIds.length > 0) {
    const { data: staffData } = await supabase.from('staff').select('id, name').in('id', staffIds)
    const nameMap: Record<string, string> = {}
    ;(staffData ?? []).forEach((s: any) => { nameMap[s.id] = s.name })
    topStaff = staffIds.map(id => ({ name: nameMap[id] ?? id, count: staffCountMap[id] })).sort((a, b) => b.count - a.count).slice(0, 5)
  }
  return {
    totalBookings: active.length, totalRevenue, byService, byHomeSize, bySource,
    topClients: Object.values(clientMap).sort((a, b) => b.count - a.count).slice(0, 5),
    topStaff,
  }
}

function BreakdownTable({ title, rows, labelMap }: { title: string; rows: [string, number][]; labelMap: Record<string, string> }) {
  if (rows.length === 0) return null
  const max = Math.max(...rows.map(r => r[1]), 1)
  return (
    <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
      <div className="px-4 py-3 border-b border-gray-100">
        <h3 className="text-sm font-medium text-gray-700">{title}</h3>
      </div>
      <div className="divide-y divide-gray-100">
        {[...rows].sort((a, b) => b[1] - a[1]).map(([key, count]) => (
          <div key={key} className="px-4 py-2.5 flex items-center gap-3">
            <span className="text-sm text-gray-700 w-44 shrink-0 truncate">{labelMap[key] ?? key}</span>
            <div className="flex-1 bg-gray-100 rounded-full h-1.5">
              <div className="bg-nestalk-primary h-1.5 rounded-full" style={{ width: `${(count / max) * 100}%` }} />
            </div>
            <span className="text-sm font-semibold text-gray-900 w-5 text-right shrink-0">{count}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function ReportView({ report }: { report: ReportData }) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="bg-white rounded-lg border border-gray-200 p-4">
          <p className="text-xs text-gray-500 mb-1">Total Bookings</p>
          <p className="text-2xl font-bold text-gray-900">{report.totalBookings}</p>
        </div>
        <div className="bg-white rounded-lg border border-gray-200 p-4">
          <p className="text-xs text-gray-500 mb-1">Revenue</p>
          <p className="text-2xl font-bold text-gray-900">KES {report.totalRevenue.toLocaleString()}</p>
        </div>
      </div>
      <BreakdownTable title="Services" rows={Object.entries(report.byService)} labelMap={SERVICE_LABELS} />
      <BreakdownTable title="Room Sizes" rows={Object.entries(report.byHomeSize)} labelMap={HOME_SIZE_LABELS} />
      <BreakdownTable title="Client Sources" rows={Object.entries(report.bySource)} labelMap={SOURCE_LABELS} />
      {report.topStaff.length > 0 && (
        <BreakdownTable title="Top Staff" rows={report.topStaff.map(s => [s.name, s.count] as [string, number])} labelMap={{}} />
      )}
      {report.topClients.length > 0 && (
        <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-100">
            <h3 className="text-sm font-medium text-gray-700">Top Clients</h3>
          </div>
          <div className="divide-y divide-gray-100">
            {report.topClients.map(c => (
              <div key={c.phone} className="px-4 py-2.5 flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-gray-900">{c.name}</p>
                  <p className="text-xs text-gray-400">{c.phone}</p>
                </div>
                <span className="text-sm font-bold text-gray-900">{c.count} bookings</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

type RangePreset = 'today' | 'yesterday' | 'this_week' | 'this_month' | 'last_month' | 'custom'

const PRESET_LABELS: Record<RangePreset, string> = {
  today: 'Today',
  yesterday: 'Yesterday',
  this_week: 'This Week',
  this_month: 'This Month',
  last_month: 'Last Month',
  custom: 'Custom',
}

function getRangeForPreset(preset: RangePreset): { from: string; to: string } | null {
  const fmt = (d: Date) => d.toISOString().slice(0, 10)
  const today = new Date()
  if (preset === 'today') { const s = fmt(today); return { from: s, to: s } }
  if (preset === 'yesterday') { const y = new Date(today); y.setDate(today.getDate() - 1); const s = fmt(y); return { from: s, to: s } }
  if (preset === 'this_week') {
    const day = today.getDay(); const diff = day === 0 ? -6 : 1 - day
    const monday = new Date(today); monday.setDate(today.getDate() + diff)
    const sunday = new Date(monday); sunday.setDate(monday.getDate() + 6)
    return { from: fmt(monday), to: fmt(sunday) }
  }
  if (preset === 'this_month') {
    return { from: fmt(new Date(today.getFullYear(), today.getMonth(), 1)), to: fmt(new Date(today.getFullYear(), today.getMonth() + 1, 0)) }
  }
  if (preset === 'last_month') {
    return { from: fmt(new Date(today.getFullYear(), today.getMonth() - 1, 1)), to: fmt(new Date(today.getFullYear(), today.getMonth(), 0)) }
  }
  return null
}

export function XtrasReports() {
  const [preset, setPreset] = useState<RangePreset>('this_week')
  const [customFrom, setCustomFrom] = useState('')
  const [customTo, setCustomTo] = useState('')
  const [report, setReport] = useState<ReportData | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [rangeLabel, setRangeLabel] = useState('')

  const load = (from: string, to: string, label: string) => {
    setLoading(true); setError(null); setRangeLabel(label)
    fetchReport(from, to).then(setReport).catch(e => setError(e.message)).finally(() => setLoading(false))
  }

  useEffect(() => {
    if (preset === 'custom') return
    const range = getRangeForPreset(preset)
    if (!range) return
    load(range.from, range.to, PRESET_LABELS[preset])
  }, [preset])

  return (
    <div className="p-4 sm:p-6">
      <div className="flex items-center justify-between mb-6">
        <p className="text-xs text-gray-400">{rangeLabel}</p>
        <select
          value={preset}
          onChange={e => setPreset(e.target.value as RangePreset)}
          className="border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-nestalk-primary bg-white"
        >
          {(Object.keys(PRESET_LABELS) as RangePreset[]).map(key => (
            <option key={key} value={key}>{PRESET_LABELS[key]}</option>
          ))}
        </select>
      </div>

      {preset === 'custom' && (
        <div className="flex gap-3 items-end flex-wrap mb-6">
          <div>
            <label className="block text-xs text-gray-500 mb-1">From</label>
            <input type="date" value={customFrom} onChange={e => setCustomFrom(e.target.value)}
              className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-nestalk-primary" />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">To</label>
            <input type="date" value={customTo} onChange={e => setCustomTo(e.target.value)}
              className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-nestalk-primary" />
          </div>
          <button
            onClick={() => { if (customFrom && customTo) load(customFrom, customTo, `${customFrom} – ${customTo}`) }}
            disabled={loading || !customFrom || !customTo}
            className="px-4 py-2 bg-nestalk-primary text-white rounded-lg text-sm font-medium hover:opacity-90 disabled:opacity-50">
            {loading ? 'Loading…' : 'Generate'}
          </button>
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-gray-400 py-10">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading…
        </div>
      ) : error ? (
        <p className="text-sm text-red-500">{error}</p>
      ) : report ? (
        <ReportView report={report} />
      ) : preset === 'custom' ? (
        <p className="text-sm text-gray-400">Select a date range and click Generate.</p>
      ) : null}
    </div>
  )
}
