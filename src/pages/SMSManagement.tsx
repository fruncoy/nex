import React, { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { smsService } from '../services/smsService'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { RefreshCw, Search, Send, Users, Loader2, GraduationCap, MessageSquare, Radio, BarChart2, CheckCircle, XCircle, Clock, BookUser, Plus, Trash2, Pencil } from 'lucide-react'

// ─── Types ────────────────────────────────────────────────────────────────────

interface SMSLog {
  id: string
  recipient_type: string
  recipient_name: string
  phone_number: string
  message_type: string
  message_content: string
  status: string
  response_code: number
  retry_count: number
  sent_at: string
  created_at: string
  campaign_id?: string
  staff?: { name: string }
}

interface Campaign {
  id: string
  name: string
  campaign_type: string
  message: string
  recipients_count: number
  sent_count: number
  failed_count: number
  status: string
  created_by: string
  sent_at: string
  created_at: string
  audience_type?: string
}

interface Cohort {
  id: string
  cohort_number: number
  start_date: string
  end_date: string
  status: string
  trainee_count?: number
}

interface Trainee {
  id: string
  name: string
  phone: string
  course: string
  cohort_id?: string
  cohortNumber?: number
  formattedPhone?: string
}

interface StaffMember {
  id: string
  name: string
  phone?: string
  role?: string
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const formatPhone = (phone: string) => {
  if (!phone) return phone
  const digits = phone.replace(/\D/g, '')
  // Fix +2540XXXXXXXXX (extra 0 after 254) → 13 digits starting with 2540
  if (digits.startsWith('2540') && digits.length === 13) return `+254${digits.slice(4)}`
  if (digits.startsWith('254') && digits.length === 12) return `+${digits}`
  if (digits.startsWith('0') && digits.length === 10) return `+254${digits.slice(1)}`
  if (digits.length === 9) return `+254${digits}`
  return `+${digits}`
}

const MSG_TYPE_LABEL: Record<string, string> = {
  interview_reminder: 'Interview Reminder',
  welcome: 'Welcome',
  notification: 'Notification',
  bulk: 'Bulk',
  graduation: 'Graduation',
  weekly_digest: 'Weekly Digest',
  broadcast: 'Broadcast',
}

const ERROR_CODES: Record<number, string> = {
  200: 'Success',
  1001: 'Invalid sender ID',
  1002: 'Network not allowed',
  1003: 'Invalid mobile number',
  1004: 'Low bulk credits',
  1005: 'System error',
  1006: 'Invalid credentials',
  1007: 'System error',
  1008: 'No delivery report',
  1009: 'Unsupported data type',
  1010: 'Unsupported request type',
  4090: 'Internal error',
  4091: 'No Partner ID',
  4092: 'No API key',
  4093: 'Details not found',
}

// ─── Shared send helper ───────────────────────────────────────────────────────

// ─── Personalization helper ───────────────────────────────────────────────────
// Always called before any send — resolves {firstName} with the recipient's
// first name. Falls back to empty string if name is missing/numeric so the
// token is removed rather than sent raw.
function resolveMessage(template: string, recipientName: string): string {
  const raw = recipientName?.trim() ?? ''
  // If name looks like a phone number (all digits / starts with +/0) use empty string
  const firstName = /^[+\d]/.test(raw) ? '' : raw.split(' ')[0]
  return template
    .replace(/\{firstName\}/gi, firstName)
    .replace(/\{name\}/gi, firstName)
    .replace(/\{[^}]+\}/g, '') // strip any other unreplaced tokens
    .trim()
}

async function sendCampaign(opts: {
  name: string
  type: 'graduation' | 'weekly_digest' | 'broadcast'
  message: string
  recipients: { id?: string; name: string; phone: string; type: 'candidate' | 'staff' | 'client'; personalizedMessage?: string }[]
  cohortId?: string
  staffId: string
  staffName: string
  showToast: (msg: string, type: 'success' | 'error') => void
  onDone: () => void
}) {
  const { name, type, message, recipients, cohortId, staffId, staffName, showToast, onDone } = opts

  // Create campaign
  const { data: campaign, error: campErr } = await supabase
    .from('sms_campaigns')
    .insert({
      name,
      campaign_type: type,
      message,
      cohort_id: cohortId || null,
      recipients_count: recipients.length,
      status: 'sending',
      created_by: staffName,
    })
    .select()
    .single()

  if (campErr || !campaign) {
    showToast('Failed to create campaign', 'error')
    return
  }

  let success = 0, failed = 0

  for (const r of recipients) {
    const phone = formatPhone(r.phone)
    const msgToSend = resolveMessage(r.personalizedMessage ?? message, r.name)
    const result = await smsService.sendSMS({
      recipientType: r.type,
      recipientId: r.id,
      recipientName: r.name,
      phoneNumber: phone,
      messageType: type,
      messageContent: msgToSend,
      sentBy: staffId,
    })

    // Log to sms_records
    await supabase.from('sms_records').insert({
      campaign_id: campaign.id,
      recipient_name: r.name,
      recipient_phone: phone,
      message: msgToSend,
      status: result.success ? 'sent' : 'failed',
      error_message: result.error || null,
    })

    if (result.success) success++
    else failed++
  }

  // Update campaign
  await supabase.from('sms_campaigns').update({
    status: 'completed',
    sent_count: success,
    failed_count: failed,
    sent_at: new Date().toISOString(),
  }).eq('id', campaign.id)

  showToast(`Sent ${success} / ${recipients.length} messages${failed > 0 ? ` (${failed} failed)` : ''}`, success > 0 ? 'success' : 'error')
  onDone()
}

// ─── Tab: Summary ─────────────────────────────────────────────────────────────

function SummaryTab({ logs, onRefresh, loading }: { logs: SMSLog[]; onRefresh: () => void; loading: boolean }) {
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [typeFilter, setTypeFilter] = useState('all')
  const [retryingIds, setRetryingIds] = useState<Set<string>>(new Set())
  const [showErrorRef, setShowErrorRef] = useState(false)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const { showToast } = useToast()

  const filtered = logs.filter(l => {
    if (statusFilter !== 'all' && l.status !== statusFilter) return false
    if (typeFilter !== 'all' && l.message_type !== typeFilter) return false
    if (search && !l.recipient_name.toLowerCase().includes(search.toLowerCase()) &&
        !l.phone_number.includes(search) && !l.message_content.toLowerCase().includes(search.toLowerCase())) return false
    return true
  })

  const stats = {
    total: logs.length,
    sent: logs.filter(l => l.status === 'sent').length,
    failed: logs.filter(l => l.status === 'failed').length,
    today: logs.filter(l => new Date(l.created_at).toDateString() === new Date().toDateString()).length,
    thisWeek: logs.filter(l => new Date(l.created_at) >= new Date(Date.now() - 7 * 86400000)).length,
    successRate: logs.length > 0 ? Math.round((logs.filter(l => l.status === 'sent').length / logs.length) * 100) : 0,
  }

  const handleRetry = async (logId: string) => {
    setRetryingIds(prev => new Set([...prev, logId]))
    try {
      const result = await smsService.retryFailedSMS(logId)
      if (result.success) { showToast('Retry successful', 'success'); onRefresh() }
      else showToast(`Retry failed: ${result.error}`, 'error')
    } finally {
      setRetryingIds(prev => { const s = new Set(prev); s.delete(logId); return s })
    }
  }

  return (
    <div className="space-y-6">
      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
        {[
          { label: 'Total', value: stats.total, color: 'bg-blue-500' },
          { label: 'Sent', value: stats.sent, color: 'bg-emerald-500' },
          { label: 'Failed', value: stats.failed, color: 'bg-red-500' },
          { label: 'Today', value: stats.today, color: 'bg-purple-500' },
          { label: 'This Week', value: stats.thisWeek, color: 'bg-orange-500' },
          { label: 'Success Rate', value: `${stats.successRate}%`, color: 'bg-indigo-500' },
        ].map(s => (
          <div key={s.label} className={`${s.color} text-white rounded-lg p-4`}>
            <div className="text-xs font-medium opacity-80">{s.label}</div>
            <div className="text-2xl font-bold">{s.value}</div>
          </div>
        ))}
      </div>

      {/* Error codes toggle */}
      <div>
        <button onClick={() => setShowErrorRef(!showErrorRef)} className="text-xs text-gray-500 underline">
          {showErrorRef ? 'Hide' : 'Show'} error code reference
        </button>
        {showErrorRef && (
          <div className="mt-2 bg-gray-50 border border-gray-200 rounded-lg p-4 grid grid-cols-2 md:grid-cols-3 gap-1 text-xs">
            {Object.entries(ERROR_CODES).map(([code, desc]) => (
              <div key={code}><span className="font-mono text-gray-700">{code}</span> — {desc}</div>
            ))}
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search name, phone, message..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-nestalk-primary focus:border-transparent" />
        </div>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
          className="text-sm border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-nestalk-primary">
          <option value="all">All Status</option>
          <option value="sent">Sent</option>
          <option value="failed">Failed</option>
        </select>
        <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)}
          className="text-sm border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-nestalk-primary">
          <option value="all">All Types</option>
          {Object.entries(MSG_TYPE_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <button onClick={onRefresh} className="p-2 border border-gray-300 rounded-lg hover:bg-gray-50">
          <RefreshCw className={`w-4 h-4 text-gray-500 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Logs table */}
      <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600">Recipient</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600">Type</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600">Message</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600">Status</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600">Sent By</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600">Date</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filtered.map(log => (
                <React.Fragment key={log.id}>
                  <tr className="hover:bg-gray-50 cursor-pointer" onClick={() => setExpandedId(expandedId === log.id ? null : log.id)}>
                    <td className="px-4 py-3">
                      <div className="font-medium text-gray-900">{log.recipient_name}</div>
                      <div className="text-xs text-gray-500">{log.phone_number}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-1 text-xs bg-gray-100 text-gray-700 rounded-full">
                        {MSG_TYPE_LABEL[log.message_type] || log.message_type}
                      </span>
                    </td>
                    <td className="px-4 py-3 max-w-[240px]">
                      <div className="text-gray-700 truncate text-xs">{log.message_content}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-1 text-xs font-medium rounded-full ${log.status === 'sent' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                        {log.status}
                      </span>
                      {log.response_code && log.response_code !== 200 && (
                        <div className="text-xs text-gray-400 mt-0.5">{log.response_code}</div>
                      )}
                      {log.retry_count > 0 && <div className="text-xs text-gray-400">{log.retry_count}x retry</div>}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-600">{log.staff?.name || 'System'}</td>
                    <td className="px-4 py-3 text-xs text-gray-500">
                      {new Date(log.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                      <div>{new Date(log.created_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</div>
                    </td>
                    <td className="px-4 py-3">
                      {log.status === 'failed' && ![1004, 1006].includes(log.response_code) && (
                        <button onClick={e => { e.stopPropagation(); handleRetry(log.id) }} disabled={retryingIds.has(log.id)}
                          className="text-xs text-blue-600 hover:text-blue-800 disabled:opacity-50">
                          {retryingIds.has(log.id) ? 'Retrying...' : 'Retry'}
                        </button>
                      )}
                    </td>
                  </tr>
                  {expandedId === log.id && (
                    <tr className="bg-gray-50">
                      <td colSpan={6} className="px-6 py-4">
                        <div className="text-xs font-semibold text-gray-500 uppercase mb-2">Full Message</div>
                        <div className="text-sm text-gray-800 whitespace-pre-wrap bg-white border border-gray-200 rounded-lg p-3">{log.message_content}</div>
                        <div className="mt-3 grid grid-cols-2 md:grid-cols-4 gap-3 text-xs text-gray-500">
                          <div><span className="font-medium text-gray-700">Recipient:</span> {log.recipient_name}</div>
                          <div><span className="font-medium text-gray-700">Phone:</span> {log.phone_number}</div>
                          <div><span className="font-medium text-gray-700">Type:</span> {MSG_TYPE_LABEL[log.message_type] || log.message_type}</div>
                          <div><span className="font-medium text-gray-700">Response:</span> {log.response_code} — {ERROR_CODES[log.response_code] || 'Unknown'}</div>
                          <div><span className="font-medium text-gray-700">Sent by:</span> {log.staff?.name || 'System'}</div>
                          <div><span className="font-medium text-gray-700">Date:</span> {new Date(log.created_at).toLocaleString('en-GB')}</div>
                          {log.retry_count > 0 && <div><span className="font-medium text-gray-700">Retries:</span> {log.retry_count}</div>}
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))}
              {filtered.length === 0 && (
                <tr><td colSpan={6} className="text-center py-10 text-gray-400 text-sm">No logs found</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

// ─── Tab: Graduation ──────────────────────────────────────────────────────────

function GraduationTab({ onRefresh }: { onRefresh: () => void }) {
  const { staff } = useAuth()
  const { showToast } = useToast()
  const [cohorts, setCohorts] = useState<Cohort[]>([])
  const [selectedCohorts, setSelectedCohorts] = useState<string[]>([])
  const [trainees, setTrainees] = useState<Trainee[]>([])
  const [message, setMessage] = useState('')
  const [sending, setSending] = useState(false)
  const [loading, setLoading] = useState(true)
  const [campaigns, setCampaigns] = useState<Campaign[]>([])
  const [smsType, setSmsType] = useState<'graduated' | 'completed'>('graduated')

  useEffect(() => {
    loadCohorts()
    loadCampaigns()
  }, [])

  useEffect(() => {
    // Reset selections when type changes
    setSelectedCohorts([])
    setTrainees([])
    setMessage('')
  }, [smsType])

  const loadCohorts = async () => {
    setLoading(true)
    const { data } = await supabase
      .from('niche_cohorts')
      .select('*')
      .in('status', ['completed', 'graduated', 'active'])
      .order('cohort_number', { ascending: false })

    const withCounts = await Promise.all((data || []).map(async c => {
      const { count: gradCount } = await supabase.from('niche_training')
        .select('*', { count: 'exact', head: true })
        .eq('cohort_id', c.id).eq('status', 'Graduated')
        .not('phone', 'is', null).neq('phone', '')
      const { count: compCount } = await supabase.from('niche_training')
        .select('*', { count: 'exact', head: true })
        .eq('cohort_id', c.id).eq('status', 'Completed')
        .not('phone', 'is', null).neq('phone', '')
      return { ...c, trainee_count: gradCount || 0, completed_count: compCount || 0 }
    }))
    setCohorts(withCounts.filter(c => (c.trainee_count > 0 || (c as any).completed_count > 0)))
    setLoading(false)
  }

  const loadCampaigns = async () => {
    const { data } = await supabase.from('sms_campaigns')
      .select('*').eq('campaign_type', 'graduation')
      .order('created_at', { ascending: false }).limit(10)
    setCampaigns(data || [])
  }

  const toggleCohort = async (cohortId: string) => {
    const next = selectedCohorts.includes(cohortId)
      ? selectedCohorts.filter(id => id !== cohortId)
      : [...selectedCohorts, cohortId]
    setSelectedCohorts(next)

    if (next.length === 0) { setTrainees([]); setMessage(''); return }

    const statusFilter = smsType === 'graduated' ? 'Graduated' : 'Completed'
    const { data } = await supabase.from('niche_training')
      .select('id, name, phone, course, cohort_id')
      .in('cohort_id', next)
      .eq('status', statusFilter)
      .not('phone', 'is', null).neq('phone', '')

    const formatted = (data || []).map(t => ({
      ...t,
      formattedPhone: formatPhone(t.phone),
      cohortNumber: cohorts.find(c => c.id === t.cohort_id)?.cohort_number,
    }))
    setTrainees(formatted)

    const nums = next.map(id => cohorts.find(c => c.id === id)?.cohort_number).filter(Boolean).sort((a,b) => a-b)
    const cohortText = nums.length === 1 ? `Cohort ${nums[0]}` : `Cohorts ${nums.join(', ')}`

    if (smsType === 'graduated') {
      setMessage(`Congratulations! You have successfully completed your NICHE 2-Week Training Program (${cohortText}). We are proud of your achievement and wish you success in your career. - Nestara Team`)
    } else {
      setMessage(`Thank you for completing your NICHE Short Course (${cohortText})! We hope it was valuable. We'd love your feedback — please reply to this message or call us. - Nestara Team`)
    }
  }

  const handleSend = async () => {
    if (!trainees.length || !message.trim()) return
    setSending(true)
    const nums = selectedCohorts.map(id => cohorts.find(c => c.id === id)?.cohort_number).filter(Boolean).sort((a,b) => a-b)
    const label = smsType === 'graduated' ? 'Graduation' : 'Short Course Completion'
    await sendCampaign({
      name: `${label} - Cohort${nums.length > 1 ? 's' : ''} ${nums.join(', ')}`,
      type: 'graduation',
      message,
      recipients: trainees.map(t => ({ id: t.id, name: t.name, phone: t.formattedPhone!, type: 'candidate' })),
      cohortId: selectedCohorts[0],
      staffId: staff?.id || '',
      staffName: staff?.name || 'System',
      showToast,
      onDone: () => { setSelectedCohorts([]); setTrainees([]); setMessage(''); loadCampaigns(); onRefresh() },
    })
    setSending(false)
  }

  const sentCohortIds = new Set(campaigns.map(c => c.cohort_id).filter(Boolean))

  return (
    <div className="space-y-6">
      {/* Type selector */}
      <div className="flex gap-3">
        <button onClick={() => setSmsType('graduated')}
          className={`flex-1 py-3 rounded-lg border text-sm font-medium transition-colors ${
            smsType === 'graduated' ? 'border-nestalk-primary bg-nestalk-primary/5 text-nestalk-primary' : 'border-gray-200 text-gray-600 hover:border-gray-300'
          }`}>
          🎓 2-Week Flagship Graduation
        </button>
        <button onClick={() => setSmsType('completed')}
          className={`flex-1 py-3 rounded-lg border text-sm font-medium transition-colors ${
            smsType === 'completed' ? 'border-purple-500 bg-purple-50 text-purple-700' : 'border-gray-200 text-gray-600 hover:border-gray-300'
          }`}>
          ✅ Short Course Completion + Feedback
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left: compose */}
        <div className="space-y-5">
          <div>
            <div className="text-sm font-semibold text-gray-700 mb-3">
              Select Cohorts — <span className="font-normal text-gray-500">{smsType === 'graduated' ? 'showing Graduated trainees' : 'showing Completed trainees'}</span>
            </div>
            {loading ? (
              <div className="flex items-center gap-2 text-gray-400 text-sm py-6"><Loader2 className="w-4 h-4 animate-spin" /> Loading cohorts...</div>
            ) : cohorts.length === 0 ? (
              <div className="text-sm text-gray-400 py-6 text-center">No cohorts found</div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {cohorts.map(c => {
                  const count = smsType === 'graduated' ? c.trainee_count : (c as any).completed_count
                  if (count === 0) return null
                  return (
                    <button key={c.id} onClick={() => toggleCohort(c.id)}
                      className={`text-left p-3 rounded-lg border transition-all ${
                        selectedCohorts.includes(c.id)
                          ? smsType === 'graduated' ? 'border-nestalk-primary bg-nestalk-primary/5' : 'border-purple-500 bg-purple-50'
                          : 'border-gray-200 hover:border-gray-300'
                      }`}>
                      <div className="flex items-center justify-between">
                        <div className="font-semibold text-sm text-gray-900">Cohort {c.cohort_number}</div>
                        {sentCohortIds.has(c.id) && <span className="text-xs bg-emerald-100 text-emerald-700 px-1.5 py-0.5 rounded-full">Sent</span>}
                      </div>
                      <div className="text-xs text-gray-500">{new Date(c.end_date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</div>
                      <div className={`text-xs font-medium ${smsType === 'graduated' ? 'text-emerald-600' : 'text-purple-600'}`}>{count} trainees</div>
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          {trainees.length > 0 && (
            <div>
              <div className="text-sm font-semibold text-gray-700 mb-2">Message <span className="text-gray-400 font-normal">({message.length} chars)</span></div>
              <textarea value={message} onChange={e => setMessage(e.target.value)} rows={5}
                className="w-full text-sm border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-nestalk-primary focus:border-transparent" />
              <button onClick={handleSend} disabled={sending || !message.trim()}
                className={`mt-3 w-full flex items-center justify-center gap-2 px-4 py-2.5 text-white rounded-lg disabled:opacity-50 transition-colors text-sm font-medium ${
                  smsType === 'graduated' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-purple-600 hover:bg-purple-700'
                }`}>
                {sending ? <><Loader2 className="w-4 h-4 animate-spin" /> Sending...</> : <><Send className="w-4 h-4" /> Send to {trainees.length} Trainees</>}
              </button>
            </div>
          )}
        </div>

        {/* Right: recipients preview */}
        <div>
          <div className="text-sm font-semibold text-gray-700 mb-3">
            Recipients {trainees.length > 0 && <span className="text-gray-400 font-normal">({trainees.length})</span>}
          </div>
          {trainees.length === 0 ? (
            <div className="text-sm text-gray-400 text-center py-10 border border-dashed border-gray-200 rounded-lg">Select cohorts to preview recipients</div>
          ) : (
            <div className="border border-gray-200 rounded-lg overflow-hidden max-h-80 overflow-y-auto">
              {trainees.map((t, i) => (
                <div key={t.id} className="flex items-center justify-between px-4 py-2.5 border-b border-gray-100 last:border-0 hover:bg-gray-50">
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-gray-400 w-5">{i + 1}.</span>
                    <div>
                      <div className="text-sm font-medium text-gray-900">{t.name}</div>
                      <div className="text-xs text-gray-400">Cohort {t.cohortNumber}</div>
                    </div>
                  </div>
                  <div className="text-xs font-mono text-gray-500">{t.formattedPhone}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Past campaigns */}
      {campaigns.length > 0 && (
        <div>
          <div className="text-sm font-semibold text-gray-700 mb-3">Past Graduation Campaigns</div>
          <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600">Campaign</th>
                  
                  <th className="text-center px-4 py-3 text-xs font-semibold text-gray-600">Sent</th>
                  <th className="text-center px-4 py-3 text-xs font-semibold text-gray-600">Failed</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {campaigns.map(c => (
                  <tr key={c.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 font-medium text-gray-900">{c.name}</td>
                    
                    <td className="text-center px-4 py-3 text-emerald-700 font-semibold">{c.sent_count}/{c.recipients_count}</td>
                    <td className="text-center px-4 py-3 text-red-600">{c.failed_count}/{c.recipients_count}</td>
                    <td className="px-4 py-3 text-xs text-gray-500">{new Date(c.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Tab: Weekly Digest ───────────────────────────────────────────────────────

function WeeklyTab({ onRefresh }: { onRefresh: () => void }) {
  const { staff } = useAuth()
  const { showToast } = useToast()
  const [staffList, setStaffList] = useState<StaffMember[]>([])
  const [selectedStaff, setSelectedStaff] = useState<string[]>([])
  const [message, setMessage] = useState('')
  const [sending, setSending] = useState(false)
  const [stats, setStats] = useState({ activeTrainees: 0, availableStaff: 0, interviewsThisWeek: 0, graduatedTotal: 0, cohortNumber: 0, daysRemaining: 0, topPerformerName: '', topPerformerScore: 0, mostImprovedName: '' })
  const [campaigns, setCampaigns] = useState<Campaign[]>([])

  useEffect(() => {
    loadStaff()
    loadStats()
    loadCampaigns()
  }, [])

  const loadStaff = async () => {
    const { data } = await supabase.from('staff').select('id, name, role, username, phone').not('phone', 'is', null).neq('phone', '')
    setStaffList(data || [])
    setSelectedStaff((data || []).map((s: any) => s.id))
  }

  const loadStats = async () => {
    const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString()
    const [{ count: activeTrainees }, { count: availableStaff }, { count: interviewsThisWeek }, { count: graduatedTotal }] = await Promise.all([
      supabase.from('niche_training').select('*', { count: 'exact', head: true }).eq('status', 'Active'),
      supabase.from('candidates').select('*', { count: 'exact', head: true }).eq('status', 'WON'),
      supabase.from('niche_interviews').select('*', { count: 'exact', head: true }).gte('date_time', weekAgo),
      supabase.from('niche_training').select('*', { count: 'exact', head: true }).eq('status', 'Graduated'),
    ])

    // Active cohort
    const { data: activeCohort } = await supabase.from('niche_cohorts').select('*').eq('status', 'active').single()
    const cohortNumber = activeCohort?.cohort_number || 0
    const daysRemaining = activeCohort ? Math.max(0, Math.ceil((new Date(activeCohort.end_date).getTime() - Date.now()) / 86400000)) : 0

    // Top performer and most improved from active cohort
    let topPerformerName = ''
    let topPerformerScore = 0
    let mostImprovedName = ''

    if (activeCohort?.id) {
      const { data: trainees } = await supabase.from('niche_training').select('id, name').eq('cohort_id', activeCohort.id)
      const traineeIds = trainees?.map(t => t.id) || []
      const nameMap: Record<string, string> = {}
      trainees?.forEach(t => { nameMap[t.id] = t.name })

      if (traineeIds.length > 0) {
        const { data: assessments } = await supabase
          .from('niche_progress_assessments')
          .select('trainee_id, assessment_day, question_1_score, question_2_score, question_3_score, question_4_score')
          .in('trainee_id', traineeIds)

        // Build per-trainee day averages
        const scoreMap: Record<string, Record<number, number>> = {}
        assessments?.forEach(a => {
          const sc = [a.question_1_score, a.question_2_score, a.question_3_score, a.question_4_score].filter(s => s != null && s > 0) as number[]
          if (sc.length > 0) {
            if (!scoreMap[a.trainee_id]) scoreMap[a.trainee_id] = {}
            scoreMap[a.trainee_id][a.assessment_day] = sc.reduce((s, v) => s + v, 0) / sc.length
          }
        })

        const traineeList = traineeIds
          .filter(id => scoreMap[id])
          .map(id => {
            const days = Object.keys(scoreMap[id]).map(Number).sort()
            const avg = days.reduce((s, d) => s + scoreMap[id][d], 0) / days.length
            const gain = days.length >= 2 ? scoreMap[id][days[days.length - 1]] - scoreMap[id][days[0]] : 0
            return { id, name: nameMap[id] || '', avg, gain }
          })

        const top = [...traineeList].sort((a, b) => b.avg - a.avg)[0]
        const improved = [...traineeList].filter(t => t.gain > 0).sort((a, b) => b.gain - a.gain)[0]

        topPerformerName = top?.name || ''
        topPerformerScore = top ? Math.round(top.avg * 10) / 10 : 0
        mostImprovedName = improved?.name || ''
      }
    }

    const s = { activeTrainees: activeTrainees || 0, availableStaff: availableStaff || 0, interviewsThisWeek: interviewsThisWeek || 0, graduatedTotal: graduatedTotal || 0, cohortNumber, daysRemaining, topPerformerName, topPerformerScore, mostImprovedName }
    setStats(s)
    buildMessage(s)
  }

  const loadCampaigns = async () => {
    const { data } = await supabase.from('sms_campaigns').select('*').eq('type', 'weekly_digest').order('created_at', { ascending: false }).limit(5)
    setCampaigns(data || [])
  }

  const buildMessage = (s: typeof stats) => {
    const today = new Date()
    const day = today.getDate()
    const month = today.toLocaleDateString('en-US', { month: 'long' })
    const year = today.getFullYear()
    const ROMAN = ['','I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII']
    const cohortRoman = ROMAN[s.cohortNumber] || s.cohortNumber

    let body = `Nestara Digest Day ${day} ${month} ${year}\n\n`

    if (s.cohortNumber > 0) {
      body += `Cohort ${cohortRoman} is now in its final stage with ${s.daysRemaining} day${s.daysRemaining !== 1 ? 's' : ''} left.`
      if (s.topPerformerName) {
        const firstName = s.topPerformerName.split(' ')[0]
        body += ` ${firstName} is leading the cohort with a score of ${s.topPerformerScore}.`
      }
      if (s.mostImprovedName) {
        const firstName = s.mostImprovedName.split(' ')[0]
        body += ` ${firstName} is the most improved.`
      }
      body += `\n\nMore: nestara.vercel.app/digest`
    } else {
      body += `Active trainees: ${s.activeTrainees}. Interviews this week: ${s.interviewsThisWeek}.\n\nMore: nestara.vercel.app/digest`
    }

    setMessage(body)
  }

  const toggleStaff = (id: string) =>
    setSelectedStaff(prev => prev.includes(id) ? prev.filter(s => s !== id) : [...prev, id])

  const handleSend = async () => {
    const recipients = staffList.filter(s => selectedStaff.includes(s.id))
    if (!recipients.length || !message.trim()) return
    setSending(true)
    await sendCampaign({
      name: `Weekly Digest - ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`,
      type: 'weekly_digest',
      message,
      recipients: recipients.map(s => ({ id: s.id, name: s.name, phone: s.phone!, type: 'staff' })),
      staffId: staff?.id || '',
      staffName: staff?.name || 'System',
      showToast,
      onDone: () => { loadCampaigns(); onRefresh() },
    })
    setSending(false)
  }

  return (
    <div className="space-y-6">
      {/* Live stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: 'Active Trainees', value: stats.activeTrainees, color: 'text-blue-700' },
          { label: 'Available Staff', value: stats.availableStaff, color: 'text-emerald-700' },
          { label: 'Interviews This Week', value: stats.interviewsThisWeek, color: 'text-purple-700' },
          { label: 'Total Graduates', value: stats.graduatedTotal, color: 'text-orange-700' },
        ].map(s => (
          <div key={s.label} className="bg-white border border-gray-200 rounded-lg p-4">
            <div className="text-xs text-gray-500 mb-1">{s.label}</div>
            <div className={`text-2xl font-bold ${s.color}`}>{s.value}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Message */}
        <div>
          <div className="text-sm font-semibold text-gray-700 mb-2">Message <span className="text-gray-400 font-normal">({message.length} chars)</span></div>
          <textarea value={message} onChange={e => setMessage(e.target.value)} rows={10}
            className="w-full text-sm border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-nestalk-primary focus:border-transparent" />
          <button onClick={() => buildMessage(stats)} className="mt-1 text-xs text-nestalk-primary underline">Reset to default</button>
          <button onClick={handleSend} disabled={sending || !selectedStaff.length || !message.trim()}
            className="mt-3 w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-nestalk-primary text-white rounded-lg hover:bg-nestalk-primary/90 disabled:opacity-50 transition-colors text-sm font-medium">
            {sending ? <><Loader2 className="w-4 h-4 animate-spin" /> Sending...</> : <><Send className="w-4 h-4" /> Send to {selectedStaff.length} Staff Members</>}
          </button>
        </div>

        {/* Staff selection */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <div className="text-sm font-semibold text-gray-700">Staff Recipients</div>
            <button onClick={() => setSelectedStaff(selectedStaff.length === staffList.length ? [] : staffList.map(s => s.id))}
              className="text-xs text-nestalk-primary underline">
              {selectedStaff.length === staffList.length ? 'Deselect all' : 'Select all'}
            </button>
          </div>
          <div className="border border-gray-200 rounded-lg overflow-hidden max-h-72 overflow-y-auto">
            {staffList.map(s => (
              <div key={s.id} onClick={() => toggleStaff(s.id)}
                className={`flex items-center justify-between px-4 py-2.5 border-b border-gray-100 last:border-0 cursor-pointer hover:bg-gray-50 ${selectedStaff.includes(s.id) ? 'bg-nestalk-primary/5' : ''}`}>
                <div className="flex items-center gap-3">
                  <div className={`w-4 h-4 rounded border-2 flex items-center justify-center flex-shrink-0 ${selectedStaff.includes(s.id) ? 'border-nestalk-primary bg-nestalk-primary' : 'border-gray-300'}`}>
                    {selectedStaff.includes(s.id) && <CheckCircle className="w-3 h-3 text-white" />}
                  </div>
                  <div>
                    <div className="text-sm font-medium text-gray-900">{s.name}</div>
                    <div className="text-xs text-gray-400">{s.role}</div>
                  </div>
                </div>
                <div className="text-xs font-mono text-gray-500">
                  {s.phone ? s.phone : <span className="text-orange-400">No phone</span>}
                </div>
              </div>
            ))}
            {staffList.length === 0 && <div className="text-sm text-gray-400 text-center py-8">No staff found</div>}
          </div>
        </div>
      </div>

      {/* Past campaigns */}
      {campaigns.length > 0 && (
        <div>
          <div className="text-sm font-semibold text-gray-700 mb-3">Past Weekly Digests</div>
          <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600">Name</th>
                  <th className="text-center px-4 py-3 text-xs font-semibold text-gray-600">Sent</th>
                  <th className="text-center px-4 py-3 text-xs font-semibold text-gray-600">Failed</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {campaigns.map(c => (
                  <tr key={c.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 font-medium text-gray-900">{c.name}</td>
                    <td className="text-center px-4 py-3 text-emerald-700 font-semibold">{c.sent_count}/{c.recipients_count}</td>
                    <td className="text-center px-4 py-3 text-red-600">{c.failed_count}/{c.recipients_count}</td>
                    <td className="px-4 py-3 text-xs text-gray-500">{new Date(c.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Tab: Directions ─────────────────────────────────────────────────────────

function DirectionsTab({ onRefresh }: { onRefresh: () => void }) {
  const { staff } = useAuth()
  const { showToast } = useToast()
  const [phone, setPhone] = useState('')
  const [sending, setSending] = useState(false)

  const DIRECTIONS_MSG = `Nestara Institute of Care and Hospitality Excellence

Directions:
Take a matatu on Ngong Road.
Stop at Corner Stage.
Ask anyone for Ngong Children's Home or Kanjo Gate.
Enter through the Kanjo Gate.
Ask the guard there for Nestara School.
Call: 0714681893 if you need help.

Karibu Sana!`

  const formatPhoneInput = (val: string) => {
    const digits = val.replace(/\D/g, '')
    if (digits.startsWith('254')) return `+${digits}`
    if (digits.startsWith('0')) return `+254${digits.slice(1)}`
    return `+254${digits}`
  }

  const isValid = phone.replace(/\D/g, '').length >= 9

  const handleSend = async () => {
    if (!isValid) return
    setSending(true)
    try {
      const formatted = formatPhoneInput(phone)
      const result = await smsService.sendSMS({
        recipientType: 'candidate',
        recipientName: formatted,
        phoneNumber: formatted,
        messageType: 'notification',
        messageContent: DIRECTIONS_MSG,
        sentBy: staff?.id || '',
      })
      if (result.success) {
        showToast('Directions sent!', 'success')
        setPhone('')
        onRefresh()
      } else {
        showToast(`Failed: ${result.error}`, 'error')
      }
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="max-w-md space-y-5">
      <div className="bg-gray-50 border border-gray-200 rounded-lg p-4">
        <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Message Preview</p>
        <p className="text-sm text-gray-800 whitespace-pre-wrap">{DIRECTIONS_MSG}</p>
      </div>
      <div>
        <label className="block text-sm font-semibold text-gray-700 mb-2">Phone Number</label>
        <div className="flex items-center border border-gray-300 rounded-lg overflow-hidden focus-within:ring-2 focus-within:ring-nestalk-primary">
          <span className="px-3 py-2 bg-gray-50 text-sm text-gray-500 border-r border-gray-300">+254</span>
          <input
            type="tel"
            value={phone}
            onChange={e => setPhone(e.target.value.replace(/\D/g, '').slice(0, 9))}
            placeholder="712 345 678"
            className="flex-1 px-3 py-2 text-sm focus:outline-none"
            maxLength={9}
          />
        </div>
        <p className="text-xs text-gray-400 mt-1">{phone.length}/9 digits</p>
      </div>
      <button
        onClick={handleSend}
        disabled={sending || !isValid}
        className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-nestalk-primary text-white rounded-lg hover:bg-nestalk-primary/90 disabled:opacity-50 transition-colors text-sm font-medium"
      >
        {sending ? <><Loader2 className="w-4 h-4 animate-spin" /> Sending...</> : <><Send className="w-4 h-4" /> Send Directions</>}
      </button>
    </div>
  )
}

interface StaffWithCohort {
  id: string
  name: string
  phone: string
  employment_status?: string
  cohort_label?: string
  niche_training?: { niche_cohorts?: { id: string; cohort_number: number } }
}

interface SmsRecord {
  id: string
  campaign_id: string
  recipient_name: string
  recipient_phone: string
  message: string
  status: string
  error_message?: string
}

function BroadcastTab({ onRefresh }: { onRefresh: () => void }) {
  const { staff } = useAuth()
  const { showToast } = useToast()
  const [audience, setAudience] = useState<'staff' | 'custom' | 'clients' | 'bad-debt'>('staff')
  const [allStaff, setAllStaff] = useState<StaffWithCohort[]>([])
  const [selectedStaffIds, setSelectedStaffIds] = useState<Set<string>>(new Set())
  const [staffSearch, setStaffSearch] = useState('')
  const [allClients, setAllClients] = useState<{ id: string; full_name: string; phone: string; contact_type: string }[]>([])
  const [selectedClientIds, setSelectedClientIds] = useState<Set<string>>(new Set())
  const [clientSearch, setClientSearch] = useState('')
  const [clientTypeFilter, setClientTypeFilter] = useState<'all' | 'placement' | 'non-placement'>('all')
  const [allBadDebt, setAllBadDebt] = useState<{ id: string; full_name: string; phone: string }[]>([])
  const [selectedBadDebtIds, setSelectedBadDebtIds] = useState<Set<string>>(new Set())
  const [badDebtSearch, setBadDebtSearch] = useState('')
  const [customNumbers, setCustomNumbers] = useState('')
  const [message, setMessage] = useState('')
  const [sending, setSending] = useState(false)
  const [loadingRecipients, setLoadingRecipients] = useState(false)
  const [campaigns, setCampaigns] = useState<Campaign[]>([])
  const [expandedCampaignId, setExpandedCampaignId] = useState<string | null>(null)
  const [campaignRecords, setCampaignRecords] = useState<Record<string, SmsRecord[]>>({})
  const [loadingRecords, setLoadingRecords] = useState<string | null>(null)
  const [editingCampaign, setEditingCampaign] = useState<{ id: string; name: string } | null>(null)
  const [editCampaignSaving, setEditCampaignSaving] = useState(false)
  const [resendingCampaign, setResendingCampaign] = useState<string | null>(null)
  const [addingRecipientsToCampaign, setAddingRecipientsToCampaign] = useState<Campaign | null>(null)
  const [addRecipientsAudience, setAddRecipientsAudience] = useState<'staff' | 'clients-placement' | 'clients-non-placement' | 'bad-debt' | 'custom'>('clients-placement')
  const [addRecipientsSearch, setAddRecipientsSearch] = useState('')
  const [addRecipientsSelected, setAddRecipientsSelected] = useState<Set<string>>(new Set())
  const [addRecipientsSending, setAddRecipientsSending] = useState(false)
  const [addRecipientsMessage, setAddRecipientsMessage] = useState('')
  const [addRecipientsShowSelected, setAddRecipientsShowSelected] = useState(false)
  const [addRecipientsAlreadyInCampaign, setAddRecipientsAlreadyInCampaign] = useState<Set<string>>(new Set())

  useEffect(() => {
    loadStaff()
    loadClients()
    loadBadDebt()
    loadCampaigns()
  }, [])

  const loadStaff = async () => {
    setLoadingRecipients(true)
    const { data } = await supabase.from('newstaff_members').select(`
      id, name, phone, employment_status, cohort_label,
      niche_training:niche_training_id(niche_cohorts:cohort_id(id, cohort_number))
    `).not('phone', 'is', null).neq('phone', '')
    const nonBlacklisted = (data || []).filter((m: any) => m.employment_status !== 'Blacklisted')
    setAllStaff(nonBlacklisted as StaffWithCohort[])
    setSelectedStaffIds(new Set(nonBlacklisted.map((m: any) => m.id)))
    setLoadingRecipients(false)
  }

  const loadClients = async () => {
    const { data } = await supabase.from('sms_contacts').select('id, full_name, phone, contact_type, exclude_from_sms').not('phone', 'is', null).neq('phone', '')
    const eligible = (data || []).filter(c => !c.exclude_from_sms)
    setAllClients(eligible)
    setSelectedClientIds(new Set(eligible.map((c: any) => c.id)))
  }

  const loadBadDebt = async () => {
    const { data } = await supabase.from('bad_debt_contacts').select('id, full_name, phone').not('phone', 'is', null).neq('phone', '')
    setAllBadDebt(data || [])
    setSelectedBadDebtIds(new Set((data || []).map((r: any) => r.id)))
  }

  const loadCampaigns = async () => {
    const { data } = await supabase.from('sms_campaigns').select('*').order('created_at', { ascending: false }).limit(20)
    if (!data) { setCampaigns([]); return }
    const enriched = await Promise.all(data.map(async c => {
      if (c.sent_count > 0 || c.failed_count > 0) return c
      const { data: records } = await supabase.from('sms_records').select('status').eq('campaign_id', c.id)
      if (!records || records.length === 0) return c
      const sent = records.filter((r: any) => r.status === 'sent').length
      const failed = records.filter((r: any) => r.status === 'failed').length
      await supabase.from('sms_campaigns').update({ sent_count: sent, failed_count: failed, recipients_count: records.length }).eq('id', c.id)
      return { ...c, sent_count: sent, failed_count: failed, recipients_count: records.length }
    }))
    setCampaigns(enriched)
  }

  const toggleCampaignRecords = async (campaignId: string) => {
    if (expandedCampaignId === campaignId) { setExpandedCampaignId(null); return }
    setExpandedCampaignId(campaignId)
    if (campaignRecords[campaignId]) return
    setLoadingRecords(campaignId)
    const { data } = await supabase.from('sms_records').select('*').eq('campaign_id', campaignId).order('recipient_name')
    setCampaignRecords(prev => ({ ...prev, [campaignId]: data || [] }))
    setLoadingRecords(null)
  }

  const handleRenameCampaign = async () => {
    if (!editingCampaign || !editingCampaign.name.trim()) return
    setEditCampaignSaving(true)
    const { error } = await supabase.from('sms_campaigns').update({ name: editingCampaign.name.trim() }).eq('id', editingCampaign.id)
    if (error) showToast('Failed to rename campaign', 'error')
    else {
      setCampaigns(prev => prev.map(c => c.id === editingCampaign.id ? { ...c, name: editingCampaign.name.trim() } : c))
      showToast('Campaign renamed', 'success')
      setEditingCampaign(null)
    }
    setEditCampaignSaving(false)
  }

  const handleResumeCampaign = async (campaign: Campaign) => {
    // Get already sent phone numbers from this campaign
    const { data: sentRecords } = await supabase.from('sms_records').select('recipient_phone').eq('campaign_id', campaign.id).eq('status', 'sent')
    const sentPhones = new Set((sentRecords || []).map(r => normalizePhone(r.recipient_phone)))

    // Determine audience type from campaign name or stored audience_type
    const audienceType = campaign.audience_type || (campaign.name.includes('Staff') ? 'staff' : campaign.name.includes('Clients') ? 'clients' : campaign.name.includes('Bad Debt') ? 'bad-debt' : 'clients')

    // Load appropriate recipients
    let allRecipients: { id: string; name: string; phone: string; type: 'staff' | 'client' }[] = []

    if (audienceType === 'staff') {
      const { data } = await supabase.from('newstaff_members').select('id, name, phone').not('phone', 'is', null).neq('phone', '')
      allRecipients = (data || []).filter(m => m.employment_status !== 'Blacklisted').map(m => ({ id: m.id, name: m.name, phone: formatPhone(m.phone), type: 'staff' as const }))
    } else if (audienceType === 'clients') {
      const { data } = await supabase.from('sms_contacts').select('id, full_name, phone, contact_type').not('phone', 'is', null).neq('phone', '').eq('exclude_from_sms', false)
      allRecipients = (data || []).map(c => ({ id: c.id, name: c.full_name, phone: formatPhone(c.phone), type: 'client' as const }))
    } else if (audienceType === 'bad-debt') {
      const { data } = await supabase.from('bad_debt_contacts').select('id, full_name, phone').not('phone', 'is', null).neq('phone', '')
      allRecipients = (data || []).map(r => ({ id: r.id, name: r.full_name, phone: formatPhone(r.phone), type: 'client' as const }))
    }

    // Filter out already sent
    const remaining = allRecipients.filter(r => !sentPhones.has(normalizePhone(r.phone)))

    if (remaining.length === 0) {
      showToast('All recipients already received this campaign', 'success')
      return
    }

    // Send to remaining — always resolve personalization tokens
    setResendingCampaign(campaign.id)
    await sendCampaign({
      name: `${campaign.name} (Resume)`,
      type: 'broadcast',
      message: campaign.message,
      recipients: remaining.map(r => ({ ...r, personalizedMessage: resolveMessage(campaign.message, r.name) })),
      staffId: staff?.id || '',
      staffName: staff?.name || 'System',
      showToast,
      onDone: () => { loadCampaigns(); onRefresh() },
    })
    setResendingCampaign(null)
  }

  const handleAddRecipientsToCampaign = async () => {
    if (!addingRecipientsToCampaign || addRecipientsSelected.size === 0) return

    // Get already sent phone numbers from this campaign
    const { data: sentRecords } = await supabase.from('sms_records').select('recipient_phone').eq('campaign_id', addingRecipientsToCampaign.id)
    const sentPhones = new Set((sentRecords || []).map(r => normalizePhone(r.recipient_phone)))

    // Build recipients list based on audience type
    let newRecipients: { id: string; name: string; phone: string; type: 'staff' | 'client' }[] = []

    if (addRecipientsAudience === 'staff') {
      newRecipients = allStaff.filter(m => addRecipientsSelected.has(m.id)).map(m => ({ id: m.id, name: m.name, phone: formatPhone(m.phone), type: 'staff' as const }))
    } else if (addRecipientsAudience === 'clients-placement' || addRecipientsAudience === 'clients-non-placement') {
      const contactType = addRecipientsAudience === 'clients-placement' ? 'placement' : 'non-placement'
      newRecipients = allClients.filter(c => addRecipientsSelected.has(c.id) && c.contact_type === contactType).map(c => ({ id: c.id, name: c.full_name, phone: formatPhone(c.phone), type: 'client' as const }))
    } else if (addRecipientsAudience === 'bad-debt') {
      newRecipients = allBadDebt.filter(r => addRecipientsSelected.has(r.id)).map(r => ({ id: r.id, name: r.full_name, phone: formatPhone(r.phone), type: 'client' as const }))
    }

    // Filter out already added
    const toAdd = newRecipients.filter(r => !sentPhones.has(normalizePhone(r.phone)))

    if (toAdd.length === 0) {
      showToast('All selected recipients already in campaign', 'error')
      return
    }

    setAddRecipientsSending(true)

    // Send SMS to new recipients — always resolve personalization tokens
    let success = 0, failed = 0
    for (const r of toAdd) {
      const resolvedMsg = resolveMessage(addRecipientsMessage, r.name)
      const result = await smsService.sendSMS({
        recipientType: r.type,
        recipientId: r.id,
        recipientName: r.name,
        phoneNumber: r.phone,
        messageType: 'broadcast',
        messageContent: resolvedMsg,
        sentBy: staff?.id || '',
      })

      // Log to sms_records
      await supabase.from('sms_records').insert({
        campaign_id: addingRecipientsToCampaign.id,
        recipient_name: r.name,
        recipient_phone: r.phone,
        message: resolvedMsg,
        status: result.success ? 'sent' : 'failed',
        error_message: result.error || null,
      })

      if (result.success) success++
      else failed++
    }

    // Update campaign counts
    const newSentCount = (addingRecipientsToCampaign.sent_count || 0) + success
    const newFailedCount = (addingRecipientsToCampaign.failed_count || 0) + failed
    const newRecipientsCount = (addingRecipientsToCampaign.recipients_count || 0) + toAdd.length

    await supabase.from('sms_campaigns').update({
      sent_count: newSentCount,
      failed_count: newFailedCount,
      recipients_count: newRecipientsCount,
    }).eq('id', addingRecipientsToCampaign.id)

    showToast(`Added ${success} recipients (${failed} failed)`, success > 0 ? 'success' : 'error')
    setAddRecipientsSending(false)
    setAddingRecipientsToCampaign(null)
    setAddRecipientsSelected(new Set())
    loadCampaigns()
    onRefresh()
  }

  const getAddRecipientsList = () => {
    if (addRecipientsAudience === 'staff') {
      return allStaff.filter(m => !addRecipientsSearch || m.name.toLowerCase().includes(addRecipientsSearch.toLowerCase()) || (m.phone || '').includes(addRecipientsSearch)).map(m => ({ id: m.id, name: m.name, phone: m.phone, excluded: false, alreadyInCampaign: addRecipientsAlreadyInCampaign.has(normalizePhone(m.phone)) }))
    } else if (addRecipientsAudience === 'clients-placement') {
      return allClients.filter(c => c.contact_type === 'placement' && (!addRecipientsSearch || c.full_name.toLowerCase().includes(addRecipientsSearch.toLowerCase()) || (c.phone || '').includes(addRecipientsSearch))).map(c => ({ id: c.id, name: c.full_name, phone: c.phone, excluded: c.exclude_from_sms, alreadyInCampaign: c.phone ? addRecipientsAlreadyInCampaign.has(normalizePhone(c.phone)) : false }))
    } else if (addRecipientsAudience === 'clients-non-placement') {
      return allClients.filter(c => c.contact_type === 'non-placement' && (!addRecipientsSearch || c.full_name.toLowerCase().includes(addRecipientsSearch.toLowerCase()) || (c.phone || '').includes(addRecipientsSearch))).map(c => ({ id: c.id, name: c.full_name, phone: c.phone, excluded: c.exclude_from_sms, alreadyInCampaign: c.phone ? addRecipientsAlreadyInCampaign.has(normalizePhone(c.phone)) : false }))
    } else if (addRecipientsAudience === 'bad-debt') {
      return allBadDebt.filter(r => !addRecipientsSearch || r.full_name.toLowerCase().includes(addRecipientsSearch.toLowerCase()) || (r.phone || '').includes(addRecipientsSearch)).map(r => ({ id: r.id, name: r.full_name, phone: r.phone, excluded: false, alreadyInCampaign: r.phone ? addRecipientsAlreadyInCampaign.has(normalizePhone(r.phone)) : false }))
    }
    return []
  }

  const getSelectedRecipientsList = () => {
    const list = getAddRecipientsList()
    return list.filter((item: any) => addRecipientsSelected.has(item.id))
  }

  const getAvailableCount = () => {
    return getAddRecipientsList().filter((item: any) => !item.excluded && !item.alreadyInCampaign).length
  }

  // Group staff by cohort
  const staffByCohort = (() => {
    const groups: { label: string; cohortNum: number; members: StaffWithCohort[] }[] = []
    const seen = new Map<string, number>()
    allStaff.forEach(m => {
      const cohortNum = m.niche_training?.niche_cohorts?.cohort_number
      const label = cohortNum ? `Cohort ${cohortNum}` : (m.cohort_label || 'No Cohort')
      const key = label
      if (!seen.has(key)) { seen.set(key, groups.length); groups.push({ label, cohortNum: cohortNum || 9999, members: [] }) }
      groups[seen.get(key)!].members.push(m)
    })
    return groups.sort((a, b) => a.cohortNum - b.cohortNum)
  })()

  const filteredStaff = allStaff.filter(m =>
    !staffSearch || m.name.toLowerCase().includes(staffSearch.toLowerCase()) || (m.phone || '').includes(staffSearch)
  )

  const filteredClients = allClients.filter(c => {
    if (clientTypeFilter !== 'all' && c.contact_type !== clientTypeFilter) return false
    return !clientSearch || c.full_name.toLowerCase().includes(clientSearch.toLowerCase()) || (c.phone || '').includes(clientSearch)
  })

  const filteredBadDebt = allBadDebt.filter(r =>
    !badDebtSearch || r.full_name.toLowerCase().includes(badDebtSearch.toLowerCase()) || (r.phone || '').includes(badDebtSearch)
  )

  const parseCustomNumbers = () =>
    customNumbers.split(/[\n,]+/).map(l => l.trim()).filter(Boolean)
      .map(phone => ({ name: phone, phone: formatPhone(phone), type: 'candidate' as const }))

  const finalRecipients = audience === 'custom'
    ? parseCustomNumbers()
    : audience === 'staff'
      ? allStaff.filter(m => selectedStaffIds.has(m.id)).map(m => ({ id: m.id, name: m.name, phone: formatPhone(m.phone), type: 'staff' as const }))
      : audience === 'clients'
        ? allClients.filter(c => selectedClientIds.has(c.id)).map(c => ({ id: c.id, name: c.full_name, phone: formatPhone(c.phone), type: 'client' as const }))
        : allBadDebt.filter(r => selectedBadDebtIds.has(r.id)).map(r => ({ id: r.id, name: r.full_name, phone: formatPhone(r.phone), type: 'client' as const }))

  const handleSend = async () => {
    if (!finalRecipients.length || !message.trim()) return
    setSending(true)
    const audienceLabel = audience === 'staff' ? 'Staff Members' : audience === 'clients' ? 'Clients' : audience === 'bad-debt' ? 'Bad Debt' : 'Custom'
    const recipientsWithMsg = finalRecipients.map(r => ({ ...r, personalizedMessage: resolveMessage(message, r.name) }))
    await sendCampaign({
      name: `Broadcast - ${audienceLabel} - ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`,
      type: 'broadcast',
      message,
      recipients: recipientsWithMsg,
      staffId: staff?.id || '',
      staffName: staff?.name || 'System',
      showToast,
      onDone: () => { setMessage(''); loadCampaigns(); onRefresh() },
    })
    setSending(false)
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left: compose */}
        <div className="space-y-4">
          {/* Audience */}
          <div>
            <div className="text-sm font-semibold text-gray-700 mb-2">Audience</div>
            <div className="grid grid-cols-2 gap-2">
              {[
                { value: 'staff', label: 'A. Staff Members' },
                { value: 'custom', label: 'B. Custom Numbers' },
                { value: 'clients', label: 'C. Clients' },
                { value: 'bad-debt', label: 'D. Bad Debt' },
              ].map(opt => (
                <button key={opt.value} onClick={() => setAudience(opt.value as any)}
                  className={`px-3 py-2 text-sm rounded-lg border transition-colors ${
                    audience === opt.value ? 'border-nestalk-primary bg-nestalk-primary/5 text-nestalk-primary font-medium' : 'border-gray-200 text-gray-600 hover:border-gray-300'
                  }`}>
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Staff selector */}
          {audience === 'staff' && (
            <div>
              <div className="flex items-center justify-between mb-2">
                <div className="text-sm font-semibold text-gray-700">Select Staff <span className="text-gray-400 font-normal">({selectedStaffIds.size} selected)</span></div>
                <button onClick={() => setSelectedStaffIds(
                  selectedStaffIds.size === allStaff.length ? new Set() : new Set(allStaff.map(m => m.id))
                )} className="text-xs text-nestalk-primary underline">
                  {selectedStaffIds.size === allStaff.length ? 'Deselect all' : 'Select all'}
                </button>
              </div>
              <div className="relative mb-2">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
                <input value={staffSearch} onChange={e => setStaffSearch(e.target.value)}
                  placeholder="Search staff..."
                  className="w-full pl-8 pr-3 py-1.5 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-nestalk-primary" />
              </div>
              <div className="border border-gray-200 rounded-lg overflow-hidden max-h-64 overflow-y-auto">
                {loadingRecipients ? (
                  <div className="flex items-center justify-center py-6"><Loader2 className="w-4 h-4 animate-spin text-gray-400" /></div>
                ) : staffByCohort.map(group => {
                  const groupMembers = group.members.filter(m =>
                    !staffSearch || m.name.toLowerCase().includes(staffSearch.toLowerCase()) || (m.phone || '').includes(staffSearch)
                  )
                  if (groupMembers.length === 0) return null
                  const allSelected = groupMembers.every(m => selectedStaffIds.has(m.id))
                  return (
                    <div key={group.label}>
                      <div className="flex items-center justify-between px-3 py-1.5 bg-gray-50 border-b border-gray-100">
                        <span className="text-xs font-semibold text-gray-600">{group.label}</span>
                        <button onClick={() => {
                          const next = new Set(selectedStaffIds)
                          groupMembers.forEach(m => allSelected ? next.delete(m.id) : next.add(m.id))
                          setSelectedStaffIds(next)
                        }} className="text-xs text-nestalk-primary underline">
                          {allSelected ? 'Deselect' : 'Select all'}
                        </button>
                      </div>
                      {groupMembers.map(m => (
                        <div key={m.id} onClick={() => {
                          const next = new Set(selectedStaffIds)
                          next.has(m.id) ? next.delete(m.id) : next.add(m.id)
                          setSelectedStaffIds(next)
                        }} className={`flex items-center justify-between px-3 py-2 border-b border-gray-100 last:border-0 cursor-pointer hover:bg-gray-50 ${
                          selectedStaffIds.has(m.id) ? 'bg-nestalk-primary/5' : ''
                        }`}>
                          <div className="flex items-center gap-2">
                            <div className={`w-3.5 h-3.5 rounded border-2 flex-shrink-0 ${
                              selectedStaffIds.has(m.id) ? 'border-nestalk-primary bg-nestalk-primary' : 'border-gray-300'
                            }`} />
                            <span className="text-sm text-gray-900">{m.name}</span>
                          </div>
                          <span className="text-xs font-mono text-gray-400">{m.phone}</span>
                        </div>
                      ))}
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* Custom numbers */}
          {audience === 'custom' && (
            <div>
              <div className="text-sm font-semibold text-gray-700 mb-2">Phone Numbers <span className="text-gray-400 font-normal text-xs">(one per line or comma separated)</span></div>
              <textarea value={customNumbers} onChange={e => setCustomNumbers(e.target.value)} rows={5}
                placeholder="0712345678&#10;0723456789&#10;+254734567890"
                className="w-full text-sm border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-nestalk-primary font-mono" />
              <div className="text-xs text-gray-400 mt-1">{parseCustomNumbers().length} numbers parsed</div>
            </div>
          )}

          {/* Clients selector */}
          {audience === 'clients' && (
            <div>
              <div className="flex items-center justify-between mb-2">
                <div className="text-sm font-semibold text-gray-700">Select Clients <span className="text-gray-400 font-normal">({selectedClientIds.size} selected)</span></div>
                <button onClick={() => {
                  const allSelected = filteredClients.every(c => selectedClientIds.has(c.id))
                  const next = new Set(selectedClientIds)
                  filteredClients.forEach(c => allSelected ? next.delete(c.id) : next.add(c.id))
                  setSelectedClientIds(next)
                }} className="text-xs text-nestalk-primary underline">
                  {filteredClients.every(c => selectedClientIds.has(c.id)) ? 'Deselect all' : 'Select all'}
                </button>
              </div>
              {/* Type filter */}
              <div className="flex gap-1 mb-2 border border-gray-200 rounded-lg p-0.5 bg-gray-50 w-fit">
                {(['all', 'placement', 'non-placement'] as const).map(t => {
                  const count = t === 'all' ? allClients.length : allClients.filter(c => c.contact_type === t).length
                  return (
                    <button key={t} onClick={() => {
                      setClientTypeFilter(t)
                      // Auto-update selection to match the chosen type
                      const matching = t === 'all' ? allClients : allClients.filter(c => c.contact_type === t)
                      setSelectedClientIds(new Set(matching.map(c => c.id)))
                    }}
                      className={`px-3 py-1 text-xs rounded-md transition-colors ${clientTypeFilter === t ? 'bg-white shadow text-gray-900 font-medium' : 'text-gray-500 hover:text-gray-700'}`}>
                      {t === 'all' ? 'All' : t === 'placement' ? 'Placement' : 'Non-Placement'} <span className="text-gray-400">({count})</span>
                    </button>
                  )
                })}
              </div>
              <div className="relative mb-2">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
                <input value={clientSearch} onChange={e => setClientSearch(e.target.value)}
                  placeholder="Search clients..."
                  className="w-full pl-8 pr-3 py-1.5 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-nestalk-primary" />
              </div>
              <div className="border border-gray-200 rounded-lg overflow-hidden max-h-64 overflow-y-auto">
                {filteredClients.map(c => (
                  <div key={c.id} onClick={() => {
                    const next = new Set(selectedClientIds)
                    next.has(c.id) ? next.delete(c.id) : next.add(c.id)
                    setSelectedClientIds(next)
                  }} className={`flex items-center justify-between px-3 py-2 border-b border-gray-100 last:border-0 cursor-pointer hover:bg-gray-50 ${
                    selectedClientIds.has(c.id) ? 'bg-nestalk-primary/5' : ''
                  }`}>
                    <div className="flex items-center gap-2">
                      <div className={`w-3.5 h-3.5 rounded border-2 flex-shrink-0 ${
                        selectedClientIds.has(c.id) ? 'border-nestalk-primary bg-nestalk-primary' : 'border-gray-300'
                      }`} />
                      <span className="text-sm text-gray-900">{c.full_name}</span>
                      <span className={`text-xs px-1.5 py-0.5 rounded-full ${c.contact_type === 'placement' ? 'bg-blue-100 text-blue-700' : 'bg-purple-100 text-purple-700'}`}>
                        {c.contact_type === 'placement' ? 'P' : 'NP'}
                      </span>
                    </div>
                    <span className="text-xs font-mono text-gray-400">{c.phone}</span>
                  </div>
                ))}
                {filteredClients.length === 0 && <div className="text-sm text-gray-400 text-center py-6">No clients found</div>}
              </div>
            </div>
          )}

          {/* Bad Debt selector */}
          {audience === 'bad-debt' && (
            <div>
              <div className="flex items-center justify-between mb-2">
                <div className="text-sm font-semibold text-gray-700">Select Bad Debt Contacts <span className="text-gray-400 font-normal">({selectedBadDebtIds.size} selected)</span></div>
                <button onClick={() => setSelectedBadDebtIds(
                  selectedBadDebtIds.size === allBadDebt.length ? new Set() : new Set(allBadDebt.map(r => r.id))
                )} className="text-xs text-nestalk-primary underline">
                  {selectedBadDebtIds.size === allBadDebt.length ? 'Deselect all' : 'Select all'}
                </button>
              </div>
              <div className="relative mb-2">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
                <input value={badDebtSearch} onChange={e => setBadDebtSearch(e.target.value)}
                  placeholder="Search bad debt contacts..."
                  className="w-full pl-8 pr-3 py-1.5 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-nestalk-primary" />
              </div>
              <div className="border border-gray-200 rounded-lg overflow-hidden max-h-64 overflow-y-auto">
                {filteredBadDebt.map(r => (
                  <div key={r.id} onClick={() => {
                    const next = new Set(selectedBadDebtIds)
                    next.has(r.id) ? next.delete(r.id) : next.add(r.id)
                    setSelectedBadDebtIds(next)
                  }} className={`flex items-center justify-between px-3 py-2 border-b border-gray-100 last:border-0 cursor-pointer hover:bg-gray-50 ${
                    selectedBadDebtIds.has(r.id) ? 'bg-red-50' : ''
                  }`}>
                    <div className="flex items-center gap-2">
                      <div className={`w-3.5 h-3.5 rounded border-2 flex-shrink-0 ${
                        selectedBadDebtIds.has(r.id) ? 'border-red-500 bg-red-500' : 'border-gray-300'
                      }`} />
                      <span className="text-sm text-gray-900">{r.full_name}</span>
                    </div>
                    <span className="text-xs font-mono text-gray-400">{r.phone}</span>
                  </div>
                ))}
                {filteredBadDebt.length === 0 && <div className="text-sm text-gray-400 text-center py-6">No bad debt contacts found</div>}
              </div>
            </div>
          )}

          {/* Message */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <div className="text-sm font-semibold text-gray-700">Message <span className="text-gray-400 font-normal">({message.length} chars)</span></div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setMessage(m => m + '{firstName}')}
                  className="text-xs px-2 py-1 border border-nestalk-primary text-nestalk-primary rounded hover:bg-nestalk-primary/10 transition-colors">
                  + {'{firstName}'}
                </button>
                <span className="text-xs text-gray-400">auto-replaced on send</span>
              </div>
            </div>
            <textarea value={message} onChange={e => setMessage(e.target.value)} rows={6}
              placeholder="Type your broadcast message..."
              className="w-full text-sm border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-nestalk-primary focus:border-transparent" />
            {finalRecipients.length > 0 && message.includes('{firstName}') && (
              <div className="mt-1.5 text-xs text-gray-500 bg-gray-50 border border-gray-200 rounded px-3 py-2">
                <span className="font-medium text-gray-600">Preview: </span>
                {resolveMessage(message, finalRecipients[0].name)}
              </div>
            )}
          </div>

          <button onClick={handleSend} disabled={sending || !finalRecipients.length || !message.trim()}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-nestalk-primary text-white rounded-lg hover:bg-nestalk-primary/90 disabled:opacity-50 transition-colors text-sm font-medium">
            {sending ? <><Loader2 className="w-4 h-4 animate-spin" /> Sending...</> : <><Send className="w-4 h-4" /> Send to {finalRecipients.length} Recipients</>}
          </button>
        </div>

        {/* Right: recipients preview */}
        <div>
          <div className="text-sm font-semibold text-gray-700 mb-3">
            Recipients Preview
            {loadingRecipients && <Loader2 className="w-3 h-3 animate-spin inline ml-2 text-gray-400" />}
            {finalRecipients.length > 0 && <span className="text-gray-400 font-normal ml-1">({finalRecipients.length})</span>}
          </div>
          {finalRecipients.length === 0 ? (
            <div className="text-sm text-gray-400 text-center py-10 border border-dashed border-gray-200 rounded-lg">No recipients selected</div>
          ) : (
            <div className="border border-gray-200 rounded-lg overflow-hidden max-h-96 overflow-y-auto">
              {finalRecipients.slice(0, 100).map((r, i) => (
                <div key={i} className="flex items-center justify-between px-4 py-2.5 border-b border-gray-100 last:border-0 hover:bg-gray-50">
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-gray-400 w-6">{i + 1}.</span>
                    <div className="text-sm font-medium text-gray-900">{r.name}</div>
                  </div>
                  <div className="text-xs font-mono text-gray-500">{r.phone}</div>
                </div>
              ))}
              {finalRecipients.length > 100 && (
                <div className="text-center py-2 text-xs text-gray-400">+{finalRecipients.length - 100} more</div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Past campaigns */}
      {campaigns.length > 0 && (
        <div>
          <div className="text-sm font-semibold text-gray-700 mb-3">Past Broadcasts</div>
          <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600">Campaign</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600">Message</th>
                  <th className="text-center px-4 py-3 text-xs font-semibold text-gray-600">Sent</th>
                  <th className="text-center px-4 py-3 text-xs font-semibold text-gray-600">Failed</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600">By</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600">Date</th>
                  <th className="px-4 py-3 text-xs font-semibold text-gray-600">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {campaigns.map(c => {
                  const remaining = c.recipients_count - c.sent_count - c.failed_count
                  return (
                  <React.Fragment key={c.id}>
                    <tr className="hover:bg-gray-50">
                      <td className="px-4 py-3 font-medium text-gray-900 max-w-[160px] truncate">{c.name}</td>
                      <td className="px-4 py-3 text-xs text-gray-500 max-w-[200px] truncate" title={c.message}>{c.message}</td>
                      <td className="text-center px-4 py-3 text-emerald-700 font-semibold">{c.sent_count}/{c.recipients_count}</td>
                      <td className="text-center px-4 py-3 text-red-600">{c.failed_count}/{c.recipients_count}</td>
                      <td className="px-4 py-3 text-xs text-gray-500">{c.created_by}</td>
                      <td className="px-4 py-3 text-xs text-gray-500">{new Date(c.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          <button onClick={async () => {
                            setAddingRecipientsToCampaign(c)
                            setAddRecipientsAudience('clients-placement')
                            setAddRecipientsSelected(new Set())
                            setAddRecipientsSearch('')
                            setAddRecipientsMessage(c.message)
                            setAddRecipientsShowSelected(false)
                            // Fetch already-in-campaign recipients
                            const { data: existingRecords } = await supabase.from('sms_records').select('recipient_phone').eq('campaign_id', c.id)
                            const existingPhones = new Set((existingRecords || []).map(r => normalizePhone(r.recipient_phone)))
                            setAddRecipientsAlreadyInCampaign(existingPhones)
                          }}
                            className="flex items-center gap-1 text-xs text-nestalk-primary hover:text-nestalk-primary/80 px-2 py-1 rounded hover:bg-nestalk-primary/10">
                            <Plus className="w-3 h-3" /> Add
                          </button>
                          {remaining > 0 && (
                            <button onClick={() => handleResumeCampaign(c)} disabled={resendingCampaign === c.id}
                              className="flex items-center gap-1 text-xs text-emerald-600 hover:text-emerald-800 disabled:opacity-50 px-2 py-1 rounded hover:bg-emerald-50">
                              {resendingCampaign === c.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
                              Resume ({remaining})
                            </button>
                          )}
                          <button onClick={() => setEditingCampaign({ id: c.id, name: c.name })}
                            className="flex items-center gap-1 text-xs text-gray-400 hover:text-blue-600 px-2 py-1 rounded hover:bg-blue-50">
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button onClick={() => toggleCampaignRecords(c.id)}
                            className="flex items-center gap-1 text-xs text-gray-400 hover:text-gray-600 px-2 py-1 rounded hover:bg-gray-50">
                            <Users className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                    </tr>
                    {expandedCampaignId === c.id && (
                      <tr>
                        <td colSpan={7} className="bg-gray-50 px-6 py-4">
                          {loadingRecords === c.id ? (
                            <div className="flex items-center gap-2 text-sm text-gray-400"><Loader2 className="w-4 h-4 animate-spin" /> Loading recipients...</div>
                          ) : (
                            <div>
                              <div className="text-xs font-semibold text-gray-500 uppercase mb-2">Recipients ({campaignRecords[c.id]?.length || 0})</div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-1.5 max-h-64 overflow-y-auto">
                                {(campaignRecords[c.id] || []).map((r, i) => (
                                  <div key={r.id} className="flex items-center justify-between bg-white border border-gray-100 rounded px-3 py-1.5 text-xs">
                                    <div className="flex items-center gap-2">
                                      <span className="text-gray-400">{i + 1}.</span>
                                      <div>
                                        <div className="font-medium text-gray-800">{r.recipient_name}</div>
                                        <div className="font-mono text-gray-400">{r.recipient_phone}</div>
                                      </div>
                                    </div>
                                    <span className={`px-1.5 py-0.5 rounded-full text-xs font-medium ${
                                      r.status === 'sent' ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-600'
                                    }`}>{r.status}</span>
                                  </div>
                                ))}
                                {(campaignRecords[c.id] || []).length === 0 && (
                                  <div className="text-sm text-gray-400">No records found</div>
                                )}
                              </div>
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                )})}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Edit Campaign Name Modal */}
      {editingCampaign && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl shadow-xl p-6 w-full max-w-sm mx-4 space-y-4">
            <p className="text-sm font-semibold text-gray-900">Rename Campaign</p>
            <div>
              <label className="text-xs font-medium text-gray-600 mb-1 block">Campaign Name</label>
              <input value={editingCampaign.name}
                onChange={e => setEditingCampaign(prev => prev ? { ...prev, name: e.target.value } : null)}
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-nestalk-primary" />
            </div>
            <div className="flex gap-2 justify-end">
              <button onClick={() => setEditingCampaign(null)}
                className="px-4 py-2 text-sm border border-gray-300 rounded-lg hover:bg-gray-50">Cancel</button>
              <button onClick={handleRenameCampaign} disabled={editCampaignSaving || !editingCampaign.name.trim()}
                className="px-4 py-2 text-sm bg-nestalk-primary text-white rounded-lg hover:bg-nestalk-primary/90 disabled:opacity-50">
                {editCampaignSaving ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Recipients to Campaign Modal */}
      {addingRecipientsToCampaign && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl shadow-xl p-6 w-full max-w-2xl mx-4 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold text-gray-900">Add Recipients to Campaign</p>
                <p className="text-xs text-gray-500">{addingRecipientsToCampaign.name}</p>
              </div>
              <button onClick={() => setAddingRecipientsToCampaign(null)} className="text-gray-400 hover:text-gray-600">
                ✕
              </button>
            </div>

            {/* Message editor */}
            <div>
              <label className="text-xs font-medium text-gray-600 mb-1 block">Message <span className="text-gray-400 font-normal">({addRecipientsMessage.length} chars)</span></label>
              <textarea value={addRecipientsMessage} onChange={e => setAddRecipientsMessage(e.target.value)} rows={4}
                className="w-full text-sm border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-nestalk-primary" />
            </div>

            {/* Audience selector */}
            <div>
              <label className="text-xs font-medium text-gray-600 mb-2 block">Select Audience</label>
              <div className="grid grid-cols-4 gap-2">
                {[
                  { value: 'staff', label: 'Staff' },
                  { value: 'clients-placement', label: 'Clients (Placement)' },
                  { value: 'clients-non-placement', label: 'Clients (Non-Placement)' },
                  { value: 'bad-debt', label: 'Bad Debt' },
                ].map(opt => {
                  let count = 0
                  if (opt.value === 'staff') count = allStaff.length
                  else if (opt.value === 'clients-placement') count = allClients.filter(c => c.contact_type === 'placement' && !c.exclude_from_sms).length
                  else if (opt.value === 'clients-non-placement') count = allClients.filter(c => c.contact_type === 'non-placement' && !c.exclude_from_sms).length
                  else if (opt.value === 'bad-debt') count = allBadDebt.length

                  return (
                  <button key={opt.value} onClick={() => { setAddRecipientsAudience(opt.value as any); setAddRecipientsSelected(new Set()) }}
                    className={`px-3 py-2 text-xs rounded-lg border transition-colors ${
                      addRecipientsAudience === opt.value ? 'border-nestalk-primary bg-nestalk-primary/5 text-nestalk-primary font-medium' : 'border-gray-200 text-gray-600 hover:border-gray-300'
                    }`}>
                    {opt.label} <span className="text-gray-400">({count})</span>
                  </button>
                )})}
              </div>
            </div>

            {/* Toggle between Select and View Selected */}
            <div className="flex gap-2">
              <button onClick={() => setAddRecipientsShowSelected(false)}
                className={`flex-1 py-2 text-xs font-medium rounded-lg border transition-colors ${
                  !addRecipientsShowSelected ? 'border-nestalk-primary bg-nestalk-primary/5 text-nestalk-primary' : 'border-gray-200 text-gray-600'
                }`}>
                Select Recipients ({getAvailableCount()} available)
              </button>
              <button onClick={() => setAddRecipientsShowSelected(true)}
                className={`flex-1 py-2 text-xs font-medium rounded-lg border transition-colors ${
                  addRecipientsShowSelected ? 'border-emerald-500 bg-emerald-50 text-emerald-700' : 'border-gray-200 text-gray-600'
                }`}>
                View Selected ({addRecipientsSelected.size})
              </button>
            </div>

            {/* Search */}
            {!addRecipientsShowSelected && (
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
                <input value={addRecipientsSearch} onChange={e => setAddRecipientsSearch(e.target.value)}
                  placeholder="Search..."
                  className="w-full pl-8 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-nestalk-primary" />
              </div>
            )}

            {/* Recipients list */}
            <div>
              {!addRecipientsShowSelected ? (
                <>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs font-medium text-gray-600">Select Recipients</label>
                    <button onClick={() => {
                      const list = getAddRecipientsList().filter((item: any) => !item.excluded && !item.alreadyInCampaign)
                      setAddRecipientsSelected(prev => {
                        const next = new Set(prev)
                        if (list.every((item: any) => next.has(item.id))) {
                          list.forEach((item: any) => next.delete(item.id))
                        } else {
                          list.forEach((item: any) => next.add(item.id))
                        }
                        return next
                      })
                    }} className="text-xs text-nestalk-primary underline">
                      {getAddRecipientsList().filter((item: any) => !item.excluded && !item.alreadyInCampaign).every((item: any) => addRecipientsSelected.has(item.id)) ? 'Deselect all' : 'Select all available'}
                    </button>
                  </div>
                  <div className="border border-gray-200 rounded-lg max-h-48 overflow-y-auto">
                    {getAddRecipientsList().map((item: any) => (
                      <div key={item.id} onClick={() => {
                        if (item.excluded || item.alreadyInCampaign) return
                        const next = new Set(addRecipientsSelected)
                        next.has(item.id) ? next.delete(item.id) : next.add(item.id)
                        setAddRecipientsSelected(next)
                      }} className={`flex items-center justify-between px-3 py-2 border-b border-gray-100 last:border-0 ${
                        item.alreadyInCampaign ? 'bg-gray-100 cursor-not-allowed opacity-50' : item.excluded ? 'bg-orange-50 cursor-not-allowed opacity-60' : 'cursor-pointer hover:bg-gray-50'
                      } ${addRecipientsSelected.has(item.id) ? 'bg-emerald-50' : ''}`}>
                        <div className="flex items-center gap-2">
                          <div className={`w-3.5 h-3.5 rounded border-2 flex-shrink-0 ${
                            addRecipientsSelected.has(item.id) ? 'border-emerald-500 bg-emerald-500' : item.alreadyInCampaign ? 'border-gray-300' : item.excluded ? 'border-orange-300' : 'border-gray-300'
                          }`} />
                          <span className="text-sm text-gray-900">{item.name}</span>
                          {item.alreadyInCampaign && <span className="text-xs text-gray-500">(Already in campaign)</span>}
                          {item.excluded && <span className="text-xs text-orange-600">(Excluded from SMS)</span>}
                        </div>
                        <span className="text-xs font-mono text-gray-400">{item.phone}</span>
                      </div>
                    ))}
                    {getAddRecipientsList().length === 0 && (
                      <div className="text-sm text-gray-400 text-center py-6">No contacts found</div>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs font-medium text-gray-600">Selected Recipients ({addRecipientsSelected.size})</label>
                    <button onClick={() => setAddRecipientsSelected(new Set())} className="text-xs text-red-600 underline">
                      Clear all
                    </button>
                  </div>
                  <div className="border border-gray-200 rounded-lg max-h-48 overflow-y-auto">
                    {getSelectedRecipientsList().map((item: any) => (
                      <div key={item.id} className="flex items-center justify-between px-3 py-2 border-b border-gray-100 last:border-0 bg-emerald-50">
                        <div className="flex items-center gap-2">
                          <span className="text-sm text-gray-900">{item.name}</span>
                          {item.excluded && <span className="text-xs text-orange-600">(Excluded)</span>}
                        </div>
                        <button onClick={() => {
                          const next = new Set(addRecipientsSelected)
                          next.delete(item.id)
                          setAddRecipientsSelected(next)
                        }} className="text-xs text-red-600 hover:text-red-800 px-2 py-1 rounded hover:bg-red-50">
                          Remove
                        </button>
                      </div>
                    ))}
                    {getSelectedRecipientsList().length === 0 && (
                      <div className="text-sm text-gray-400 text-center py-6">No recipients selected</div>
                    )}
                  </div>
                </>
              )}
            </div>

            <div className="flex gap-2 justify-end">
              <button onClick={() => setAddingRecipientsToCampaign(null)}
                className="px-4 py-2 text-sm border border-gray-300 rounded-lg hover:bg-gray-50">Cancel</button>
              <button onClick={handleAddRecipientsToCampaign} disabled={addRecipientsSending || addRecipientsSelected.size === 0 || !addRecipientsMessage.trim()}
                className="px-4 py-2 text-sm bg-nestalk-primary text-white rounded-lg hover:bg-nestalk-primary/90 disabled:opacity-50 flex items-center gap-2">
                {addRecipientsSending ? <><Loader2 className="w-4 h-4 animate-spin" /> Sending...</> : <><Send className="w-4 h-4" /> Send to {addRecipientsSelected.size}</>}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Tab: Contacts ───────────────────────────────────────────────────────────

interface Contact {
  id: string
  full_name: string
  phone: string | null
  contact_type: string
  notes: string | null
  created_at: string
  exclude_from_sms: boolean
}


function parseContactsText(raw: string): { full_name: string; phone: string | null }[] {
  return raw.split('\n')
    .map(line => line.trim())
    .filter(Boolean)
    .map(line => {
      // Split on tab, multiple spaces, or common delimiters
      const parts = line.split(/\t|  +|,|;/).map(p => p.trim()).filter(Boolean)
      if (parts.length === 0) return null
      // Detect which part is the phone (contains digits and +)
      const phoneIdx = parts.findIndex(p => /[\d]{7,}/.test(p.replace(/[\s+\-()]/g, '')))
      if (phoneIdx === -1) return { full_name: parts[0], phone: null }
      const phone = parts[phoneIdx].replace(/\s/g, '')
      const nameParts = parts.filter((_, i) => i !== phoneIdx)
      return { full_name: nameParts.join(' ') || phone, phone }
    })
    .filter(Boolean) as { full_name: string; phone: string | null }[]
}

// Normalize phone to 2547XXXXXXXX for dedup comparison
// Handles malformed +2540XXXXXXXXX (extra 0 after 254) from some imports
const normalizePhone = (phone: string) => {
  let digits = phone.replace(/\D/g, '')
  // Fix +2540XXXXXXXXX → 254XXXXXXXXX (extra 0 inserted)
  if (digits.startsWith('2540') && digits.length === 13) digits = '254' + digits.slice(4)
  if (digits.startsWith('254') && digits.length === 12) return digits
  if (digits.startsWith('0') && digits.length === 10) return '254' + digits.slice(1)
  if (digits.length === 9) return '254' + digits
  return digits
}

// Store phones as 07XXXXXXXX (local format)
const toLocalFormat = (phone: string) => {
  const norm = normalizePhone(phone)
  if (norm.startsWith('254') && norm.length === 12) return '0' + norm.slice(3)
  return phone.replace(/\D/g, '')
}

function ContactsTab() {
  const { staff } = useAuth()
  const { showToast } = useToast()
  const [contacts, setContacts] = useState<Contact[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [showUpload, setShowUpload] = useState(false)
  const [rawText, setRawText] = useState('')
  const [preview, setPreview] = useState<{ full_name: string; phone: string | null }[]>([])
  const [saving, setSaving] = useState(false)
  const [removingDupes, setRemovingDupes] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState<{ id: string; name: string } | null>(null)
  const [editingContact, setEditingContact] = useState<{ id: string; full_name: string; phone: string; contact_type: string; exclude_from_sms: boolean } | null>(null)
  const [editSaving, setEditSaving] = useState(false)
  const [typeFilter, setTypeFilter] = useState<'all' | 'placement' | 'non-placement'>('all')
  const [newContactType, setNewContactType] = useState<'placement' | 'non-placement'>('placement')
  const [showExcluded, setShowExcluded] = useState(true)
  const fileInputRef = React.useRef<HTMLInputElement>(null)

  useEffect(() => { loadContacts() }, [])

  const loadContacts = async () => {
    setLoading(true)
    const { data } = await supabase.from('sms_contacts').select('id, full_name, phone, contact_type, notes, created_at, exclude_from_sms').order('full_name')
    setContacts(data || [])
    setLoading(false)
  }

  const handleTextChange = (val: string) => {
    setRawText(val)
    setPreview(parseContactsText(val))
  }

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = ev => {
      const text = ev.target?.result as string
      setRawText(text)
      setPreview(parseContactsText(text))
    }
    reader.readAsText(file)
  }

  const handleSave = async () => {
    if (!preview.length) return
    setSaving(true)

    // Deduplicate against existing contacts by normalized phone
    const existingPhones = new Set(contacts.filter(c => c.phone).map(c => normalizePhone(c.phone!)))
    const newRows = preview
      .filter(p => !p.phone || !existingPhones.has(normalizePhone(p.phone)))
      .map(p => ({ full_name: p.full_name, phone: p.phone ? toLocalFormat(p.phone) : null, contact_type: newContactType, created_by: staff?.name || 'System' }))

    const skipped = preview.length - newRows.length

    if (newRows.length === 0) {
      showToast(`All ${skipped} contacts already exist (duplicate phones skipped)`, 'error')
      setSaving(false)
      return
    }

    const { error } = await supabase.from('sms_contacts').insert(newRows)
    if (error) showToast('Failed to save contacts', 'error')
    else {
      showToast(`${newRows.length} contacts saved${skipped > 0 ? `, ${skipped} duplicates skipped` : ''}`, 'success')
      setRawText(''); setPreview([]); setShowUpload(false)
      loadContacts()
    }
    setSaving(false)
  }

  const handleDelete = async () => {
    if (!confirmDelete) return
    await supabase.from('sms_contacts').delete().eq('id', confirmDelete.id)
    setContacts(prev => prev.filter(c => c.id !== confirmDelete.id))
    showToast('Contact deleted', 'success')
    setConfirmDelete(null)
  }

  const handleClearPhone = async (id: string) => {
    await supabase.from('sms_contacts').update({ phone: null }).eq('id', id)
    setContacts(prev => prev.map(c => c.id === id ? { ...c, phone: null } : c))
  }

  const handleUpdateContact = async () => {
    if (!editingContact || !editingContact.full_name.trim()) return
    setEditSaving(true)
    const updates = {
      full_name: editingContact.full_name.trim(),
      phone: editingContact.phone.trim() ? toLocalFormat(editingContact.phone.trim()) : null,
      contact_type: editingContact.contact_type,
      exclude_from_sms: editingContact.exclude_from_sms,
    }
    const { error } = await supabase.from('sms_contacts').update(updates).eq('id', editingContact.id)
    if (error) showToast('Failed to update contact', 'error')
    else {
      setContacts(prev => prev.map(c => c.id === editingContact.id ? { ...c, ...updates } : c))
      showToast('Contact updated', 'success')
      setEditingContact(null)
    }
    setEditSaving(false)
  }

  const handleToggleExclude = async (id: string, currentValue: boolean) => {
    const { error } = await supabase.from('sms_contacts').update({ exclude_from_sms: !currentValue }).eq('id', id)
    if (error) showToast('Failed to update exclusion status', 'error')
    else {
      setContacts(prev => prev.map(c => c.id === id ? { ...c, exclude_from_sms: !currentValue } : c))
      showToast(currentValue ? 'Contact included in SMS campaigns' : 'Contact excluded from SMS campaigns', 'success')
    }
  }

  const handleRemoveDuplicates = async () => {
    // Find duplicate phone numbers — keep the oldest (lowest created_at), delete the rest
    const withPhone = contacts.filter(c => c.phone)
    const seen = new Map<string, string>() // normalized phone -> id to keep
    const toDelete: string[] = []

    // Sort by created_at ascending so we keep the first one
    const sorted = [...withPhone].sort((a, b) => a.created_at.localeCompare(b.created_at))
    for (const c of sorted) {
      const norm = normalizePhone(c.phone!)
      if (seen.has(norm)) toDelete.push(c.id)
      else seen.set(norm, c.id)
    }

    if (toDelete.length === 0) {
      showToast('No duplicates found', 'success')
      return
    }

    if (!confirm(`Found ${toDelete.length} duplicate contact(s). Delete them?`)) return
    setRemovingDupes(true)
    const { error } = await supabase.from('sms_contacts').delete().in('id', toDelete)
    if (error) showToast('Failed to remove duplicates', 'error')
    else {
      showToast(`Removed ${toDelete.length} duplicate(s)`, 'success')
      loadContacts()
    }
    setRemovingDupes(false)
  }

  // Count duplicates for badge
  const dupCount = (() => {
    const seen = new Set<string>()
    let count = 0
    for (const c of contacts) {
      if (!c.phone) continue
      const norm = normalizePhone(c.phone)
      if (seen.has(norm)) count++
      else seen.add(norm)
    }
    return count
  })()

  const filtered = contacts.filter(c => {
    if (!showExcluded && c.exclude_from_sms) return false
    if (typeFilter !== 'all' && c.contact_type !== typeFilter) return false
    return c.full_name.toLowerCase().includes(search.toLowerCase()) || (c.phone || '').includes(search)
  })

  const excludedCount = contacts.filter(c => c.exclude_from_sms).length

  return (
    <div className="space-y-4">
      <div className="space-y-4">
      <div className="flex items-center gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search name or phone..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-nestalk-primary focus:border-transparent" />
        </div>
        <div className="flex gap-1 border border-gray-200 rounded-lg p-0.5 bg-gray-50">
          {(['all', 'placement', 'non-placement'] as const).map(t => {
            const count = t === 'all' ? contacts.length : contacts.filter(c => c.contact_type === t).length
            return (
              <button key={t} onClick={() => setTypeFilter(t)}
                className={`px-3 py-1 text-xs rounded-md transition-colors ${typeFilter === t ? 'bg-white shadow text-gray-900 font-medium' : 'text-gray-500 hover:text-gray-700'}`}>
                {t === 'all' ? 'All' : t === 'placement' ? 'Placement' : 'Non-Placement'} <span className="text-gray-400">({count})</span>
              </button>
            )
          })}
        </div>
        <button onClick={() => setShowExcluded(!showExcluded)}
          className={`flex items-center gap-1.5 px-3 py-2 text-sm rounded-lg transition-colors ${showExcluded ? 'bg-gray-100 text-gray-600' : 'bg-orange-100 text-orange-700'}`}>
          {showExcluded ? 'Hide Excluded' : 'Show Excluded'} {excludedCount > 0 && <span className="text-xs">({excludedCount})</span>}
        </button>
        {dupCount > 0 && (
          <button onClick={handleRemoveDuplicates} disabled={removingDupes}
            className="flex items-center gap-1.5 px-3 py-2 bg-red-600 text-white text-sm rounded-lg hover:bg-red-700 disabled:opacity-50">
            <Trash2 className="w-4 h-4" />
            Remove {dupCount} Duplicate{dupCount !== 1 ? 's' : ''}
          </button>
        )}
        <button onClick={() => setShowUpload(!showUpload)}
          className="flex items-center gap-1.5 px-3 py-2 bg-nestalk-primary text-white text-sm rounded-lg hover:bg-nestalk-primary/90">
          <Plus className="w-4 h-4" /> Upload
        </button>
      </div>

      {showUpload && (
        <div className="bg-gray-50 border border-gray-200 rounded-lg p-4 space-y-3">
          <div className="flex items-center gap-3">
            <div>
              <p className="text-xs font-semibold text-gray-600 mb-1">Paste names & numbers</p>
              <p className="text-xs text-gray-400">One per line — tab, comma, or space separated. E.g. <span className="font-mono">Jane Doe  +254712345678</span></p>
            </div>
            <div className="ml-auto">
              <input ref={fileInputRef} type="file" accept=".txt,.csv" className="hidden" onChange={handleFileUpload} />
              <button onClick={() => fileInputRef.current?.click()}
                className="text-xs px-3 py-1.5 border border-gray-300 rounded-lg hover:bg-white text-gray-600">
                Upload .txt / .csv
              </button>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-gray-600">Contact Type:</span>
            {(['placement', 'non-placement'] as const).map(t => (
              <button key={t} onClick={() => setNewContactType(t)}
                className={`px-3 py-1 text-xs rounded-full border transition-colors ${newContactType === t ? (t === 'placement' ? 'bg-blue-600 text-white border-blue-600' : 'bg-purple-600 text-white border-purple-600') : 'border-gray-300 text-gray-500 hover:border-gray-400'}`}>
                {t === 'placement' ? 'Placement' : 'Non-Placement'}
              </button>
            ))}
          </div>
          <textarea value={rawText} onChange={e => handleTextChange(e.target.value)} rows={6}
            placeholder={`Jane Doe\t+254712345678\nJohn Smith\t0723456789`}
            className="w-full text-sm font-mono border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-nestalk-primary" />
          {preview.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-gray-600 mb-2">{preview.length} contacts parsed — preview:</p>
              <div className="max-h-48 overflow-y-auto border border-gray-200 rounded-lg bg-white divide-y divide-gray-100">
                {preview.slice(0, 20).map((p, i) => (
                  <div key={i} className="flex items-center justify-between px-3 py-2 text-sm">
                    <span className="font-medium text-gray-800">{p.full_name}</span>
                    <span className="font-mono text-xs text-gray-500">{p.phone || <span className="text-gray-300">no phone</span>}</span>
                  </div>
                ))}
                {preview.length > 20 && <div className="text-center py-2 text-xs text-gray-400">+{preview.length - 20} more</div>}
              </div>
            </div>
          )}
          <div className="flex gap-2">
            <button onClick={handleSave} disabled={saving || !preview.length}
              className="px-4 py-2 bg-nestalk-primary text-white text-sm rounded-lg hover:bg-nestalk-primary/90 disabled:opacity-50">
              {saving ? 'Saving...' : `Save ${preview.length} Contacts`}
            </button>
            <button onClick={() => { setShowUpload(false); setRawText(''); setPreview([]) }}
              className="px-4 py-2 text-sm border border-gray-300 rounded-lg hover:bg-white">Cancel</button>
          </div>
        </div>
      )}

      <div className="text-xs text-gray-400">{filtered.length} contact{filtered.length !== 1 ? 's' : ''}</div>

      <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600">#</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600">Name</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600">Phone</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600">Type</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600">SMS</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600">Notes</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr><td colSpan={6} className="text-center py-10"><Loader2 className="w-5 h-5 animate-spin text-gray-400 mx-auto" /></td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={6} className="text-center py-10 text-gray-400 text-sm">No contacts found</td></tr>
              ) : filtered.map((c, i) => (
                <tr key={c.id} className={`hover:bg-gray-50 ${c.exclude_from_sms ? 'bg-orange-50' : ''}`}>
                  <td className="px-4 py-3 text-xs text-gray-400">{i + 1}</td>
                  <td className="px-4 py-3 font-medium text-gray-900">{c.full_name}</td>
                  <td className="px-4 py-3 font-mono text-xs text-gray-600">
                    {c.phone || <span className="text-gray-300">—</span>}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 text-xs rounded-full ${
                      c.contact_type === 'placement' || c.contact_type === 'client' ? 'bg-blue-100 text-blue-700' :
                      c.contact_type === 'non-placement' ? 'bg-purple-100 text-purple-700' :
                      c.contact_type === 'candidate' ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-600'
                    }`}>{c.contact_type === 'client' ? 'placement' : c.contact_type}</span>
                  </td>
                  <td className="px-4 py-3">
                    <button onClick={() => handleToggleExclude(c.id, c.exclude_from_sms)}
                      className={`text-xs px-2 py-0.5 rounded-full transition-colors ${
                        c.exclude_from_sms 
                          ? 'bg-red-100 text-red-700 hover:bg-red-200' 
                          : 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
                      }`}>
                      {c.exclude_from_sms ? 'Excluded' : 'Active'}
                    </button>
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-500 max-w-[200px] truncate">{c.notes || ''}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1">
                      <button onClick={() => setEditingContact({ id: c.id, full_name: c.full_name, phone: c.phone || '', contact_type: c.contact_type, exclude_from_sms: c.exclude_from_sms })}
                        className="flex items-center gap-1 text-xs text-gray-400 hover:text-blue-600 transition-colors px-2 py-1 rounded hover:bg-blue-50">
                        <Pencil className="w-3.5 h-3.5" /> Edit
                      </button>
                      <button onClick={() => setConfirmDelete({ id: c.id, name: c.full_name })}
                        className="flex items-center gap-1 text-xs text-gray-400 hover:text-red-600 transition-colors px-2 py-1 rounded hover:bg-red-50">
                        <Trash2 className="w-3.5 h-3.5" /> Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl shadow-xl p-6 w-full max-w-sm mx-4 space-y-4">
            <p className="text-sm font-semibold text-gray-900">Delete contact?</p>
            <p className="text-sm text-gray-500">This will permanently remove <span className="font-medium text-gray-800">{confirmDelete.name}</span>.</p>
            <div className="flex gap-2 justify-end">
              <button onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 text-sm border border-gray-300 rounded-lg hover:bg-gray-50">Cancel</button>
              <button onClick={handleDelete}
                className="px-4 py-2 text-sm bg-red-600 text-white rounded-lg hover:bg-red-700">Delete</button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Contact Modal */}
      {editingContact && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl shadow-xl p-6 w-full max-w-sm mx-4 space-y-4">
            <p className="text-sm font-semibold text-gray-900">Edit Contact</p>
            <div className="space-y-3">
              <div>
                <label className="text-xs font-medium text-gray-600 mb-1 block">Name</label>
                <input value={editingContact.full_name}
                  onChange={e => setEditingContact(prev => prev ? { ...prev, full_name: e.target.value } : null)}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-nestalk-primary" />
              </div>
              <div>
                <label className="text-xs font-medium text-gray-600 mb-1 block">Phone</label>
                <input value={editingContact.phone}
                  onChange={e => setEditingContact(prev => prev ? { ...prev, phone: e.target.value } : null)}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg font-mono focus:ring-2 focus:ring-nestalk-primary" />
              </div>
              <div>
                <label className="text-xs font-medium text-gray-600 mb-1 block">Type</label>
                <div className="flex gap-2">
                  {(['placement', 'non-placement'] as const).map(t => (
                    <button key={t} onClick={() => setEditingContact(prev => prev ? { ...prev, contact_type: t } : null)}
                      className={`flex-1 py-1.5 text-xs rounded-lg border transition-colors ${editingContact.contact_type === t ? (t === 'placement' ? 'bg-blue-600 text-white border-blue-600' : 'bg-purple-600 text-white border-purple-600') : 'border-gray-300 text-gray-500 hover:border-gray-400'}`}>
                      {t === 'placement' ? 'Placement' : 'Non-Placement'}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-gray-600 mb-1 block">SMS Status</label>
                <div className="flex gap-2">
                  <button onClick={() => setEditingContact(prev => prev ? { ...prev, exclude_from_sms: false } : null)}
                    className={`flex-1 py-1.5 text-xs rounded-lg border transition-colors ${!editingContact.exclude_from_sms ? 'bg-emerald-600 text-white border-emerald-600' : 'border-gray-300 text-gray-500 hover:border-gray-400'}`}>
                    Active (Receive SMS)
                  </button>
                  <button onClick={() => setEditingContact(prev => prev ? { ...prev, exclude_from_sms: true } : null)}
                    className={`flex-1 py-1.5 text-xs rounded-lg border transition-colors ${editingContact.exclude_from_sms ? 'bg-red-600 text-white border-red-600' : 'border-gray-300 text-gray-500 hover:border-gray-400'}`}>
                    Excluded (No SMS)
                  </button>
                </div>
              </div>
            </div>
            <div className="flex gap-2 justify-end">
              <button onClick={() => setEditingContact(null)}
                className="px-4 py-2 text-sm border border-gray-300 rounded-lg hover:bg-gray-50">Cancel</button>
              <button onClick={handleUpdateContact} disabled={editSaving || !editingContact.full_name.trim()}
                className="px-4 py-2 text-sm bg-nestalk-primary text-white rounded-lg hover:bg-nestalk-primary/90 disabled:opacity-50">
                {editSaving ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
    </div>
  )
}






// --- Main Component -----------------------------------------------------------

type Tab = 'summary' | 'directions' | 'graduation' | 'weekly' | 'broadcast' | 'contacts'

const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: 'summary', label: 'Summary', icon: <BarChart2 className="w-4 h-4" /> },
  { id: 'directions', label: 'Directions', icon: <Send className="w-4 h-4" /> },
  { id: 'graduation', label: 'Graduation', icon: <GraduationCap className="w-4 h-4" /> },
  { id: 'weekly', label: 'Daily Digest', icon: <MessageSquare className="w-4 h-4" /> },
  { id: 'broadcast', label: 'Broadcast', icon: <Radio className="w-4 h-4" /> },
  { id: 'contacts', label: 'Contacts', icon: <BookUser className="w-4 h-4" /> },
]
export function SMSManagement() {
  const [activeTab, setActiveTab] = useState<Tab>('summary')
  const [logs, setLogs] = useState<SMSLog[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => { loadLogs() }, [])

  const loadLogs = async () => {
    setLoading(true)
    const { data } = await supabase
      .from('sms_logs')
      .select('*, staff:sent_by(name)')
      .order('created_at', { ascending: false })
      .limit(500)
    setLogs(data || [])
    setLoading(false)
  }

  return (
    <div className="p-4 md:p-6">
      {/* Header */}
      <div className="mb-4 md:mb-6">
        <h1 className="text-xl md:text-2xl font-bold text-gray-900">SMS Management</h1>
        <p className="text-sm text-gray-500">Send and track all SMS communications</p>
      </div>

      {/* Tabs */}
      <div className="flex overflow-x-auto border-b border-gray-200 mb-4 md:mb-6 gap-1 scrollbar-hide">
        {TABS.map(tab => (
          <button key={tab.id} onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-1.5 px-3 md:px-5 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap flex-shrink-0 ${
              activeTab === tab.id
                ? 'border-nestalk-primary text-nestalk-primary'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}>
            {tab.icon}
            <span className="hidden sm:inline">{tab.label}</span>
          </button>
        ))}
      </div>

      {/* Content */}
      {activeTab === 'summary' && <SummaryTab logs={logs} onRefresh={loadLogs} loading={loading} />}
      {activeTab === 'directions' && <DirectionsTab onRefresh={loadLogs} />}
      {activeTab === 'graduation' && <GraduationTab onRefresh={loadLogs} />}
      {activeTab === 'weekly' && <WeeklyTab onRefresh={loadLogs} />}
      {activeTab === 'broadcast' && <BroadcastTab onRefresh={loadLogs} />}
      {activeTab === 'contacts' && <ContactsTab />}
    </div>
  )
}
