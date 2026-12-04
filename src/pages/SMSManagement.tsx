import React, { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { smsService } from '../services/smsService'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { RefreshCw, Search, Send, Users, Loader2, MessageSquare, Radio, BarChart2, CheckCircle, XCircle, Clock, BookUser, Plus, Trash2, Pencil, AlertCircle, Wand2 } from 'lucide-react'
import { CustomNumbersHelper } from '../components/ui/CustomNumbersHelper'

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
  channels: Set<'sms' | 'whatsapp'>
  showToast: (msg: string, type: 'success' | 'error') => void
  onDone: () => void
}) {
  const { name, type, message, recipients, cohortId, staffId, staffName, channels, showToast, onDone } = opts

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
      channels: Array.from(channels), // Store which channels were used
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

    // Send via each selected channel
    for (const channel of channels) {
      try {
        if (channel === 'sms') {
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
        } else if (channel === 'whatsapp') {
          const { sendWhatsApp } = await import('../lib/messagingService')
          const result = await sendWhatsApp(r.name, phone, msgToSend, {
            recipientType: r.type,
            recipientId: r.id,
            messageType: type,
          })

          if (result.success) success++
          else failed++
        }
      } catch (err) {
        failed++
        console.error(`Failed to send ${channel}:`, err)
      }
    }
  }

  // Update campaign
  await supabase.from('sms_campaigns').update({
    status: 'completed',
    sent_count: success,
    failed_count: failed,
    sent_at: new Date().toISOString(),
  }).eq('id', campaign.id)

  showToast(`Sent ${success} / ${recipients.length * channels.size} messages${failed > 0 ? ` (${failed} failed)` : ''}`, success > 0 ? 'success' : 'error')
  onDone()
}

// ─── Tab: Summary ─────────────────────────────────────────────────────────────

function SummaryTab({ logs, onRefresh, loading, selectedChannels }: { logs: SMSLog[]; onRefresh: () => void; loading: boolean; selectedChannels: Set<'sms' | 'whatsapp'> }) {
  const [showErrorRef, setShowErrorRef] = useState(false)
  const [whatsappLogs, setWhatsappLogs] = useState<any[]>([])

  useEffect(() => {
    loadWhatsappLogs()
  }, [])

  const loadWhatsappLogs = async () => {
    const { data } = await supabase
      .from('whatsapp_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(500)
    setWhatsappLogs(data || [])
  }

  const smsStats = {
    total: logs.length,
    sent: logs.filter(l => l.status === 'sent').length,
    failed: logs.filter(l => l.status === 'failed').length,
    today: logs.filter(l => new Date(l.created_at).toDateString() === new Date().toDateString()).length,
    thisWeek: logs.filter(l => new Date(l.created_at) >= new Date(Date.now() - 7 * 86400000)).length,
    successRate: logs.length > 0 ? Math.round((logs.filter(l => l.status === 'sent').length / logs.length) * 100) : 0,
  }

  const whatsappStats = {
    total: whatsappLogs.length,
    sent: whatsappLogs.filter(l => l.status === 'sent').length,
    failed: whatsappLogs.filter(l => l.status === 'failed').length,
    today: whatsappLogs.filter(l => new Date(l.created_at).toDateString() === new Date().toDateString()).length,
    thisWeek: whatsappLogs.filter(l => new Date(l.created_at) >= new Date(Date.now() - 7 * 86400000)).length,
    successRate: whatsappLogs.length > 0 ? Math.round((whatsappLogs.filter(l => l.status === 'sent').length / whatsappLogs.length) * 100) : 0,
  }

  const totalStats = {
    total: smsStats.total + whatsappStats.total,
    sent: smsStats.sent + whatsappStats.sent,
    failed: smsStats.failed + whatsappStats.failed,
    today: smsStats.today + whatsappStats.today,
    thisWeek: smsStats.thisWeek + whatsappStats.thisWeek,
    successRate: (smsStats.total + whatsappStats.total) > 0 ? Math.round(((smsStats.sent + whatsappStats.sent) / (smsStats.total + whatsappStats.total)) * 100) : 0,
  }

  return (
    <div className="space-y-6">
      {/* Overall Stats */}
      <div>
        <h2 className="text-sm font-semibold text-gray-700 mb-3">Overall</h2>
        <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
          {[
            { label: 'Total', value: totalStats.total, color: 'bg-blue-500' },
            { label: 'Sent', value: totalStats.sent, color: 'bg-emerald-500' },
            { label: 'Failed', value: totalStats.failed, color: 'bg-red-500' },
            { label: 'Today', value: totalStats.today, color: 'bg-purple-500' },
            { label: 'This Week', value: totalStats.thisWeek, color: 'bg-orange-500' },
            { label: 'Success Rate', value: `${totalStats.successRate}%`, color: 'bg-indigo-500' },
          ].map(s => (
            <div key={s.label} className={`${s.color} text-white rounded-lg p-4`}>
              <div className="text-xs font-medium opacity-80">{s.label}</div>
              <div className="text-2xl font-bold">{s.value}</div>
            </div>
          ))}
        </div>
      </div>

      {/* SMS Stats */}
      <div>
        <h2 className="text-sm font-semibold text-gray-700 mb-3">📱 SMS</h2>
        <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
          {[
            { label: 'Total', value: smsStats.total, color: 'bg-blue-500' },
            { label: 'Sent', value: smsStats.sent, color: 'bg-emerald-500' },
            { label: 'Failed', value: smsStats.failed, color: 'bg-red-500' },
            { label: 'Today', value: smsStats.today, color: 'bg-purple-500' },
            { label: 'This Week', value: smsStats.thisWeek, color: 'bg-orange-500' },
            { label: 'Success Rate', value: `${smsStats.successRate}%`, color: 'bg-indigo-500' },
          ].map(s => (
            <div key={`sms-${s.label}`} className={`${s.color} text-white rounded-lg p-4`}>
              <div className="text-xs font-medium opacity-80">{s.label}</div>
              <div className="text-2xl font-bold">{s.value}</div>
            </div>
          ))}
        </div>
      </div>

      {/* WhatsApp Stats */}
      <div>
        <h2 className="text-sm font-semibold text-gray-700 mb-3">💬 WhatsApp</h2>
        <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
          {[
            { label: 'Total', value: whatsappStats.total, color: 'bg-green-500' },
            { label: 'Sent', value: whatsappStats.sent, color: 'bg-emerald-500' },
            { label: 'Failed', value: whatsappStats.failed, color: 'bg-red-500' },
            { label: 'Today', value: whatsappStats.today, color: 'bg-purple-500' },
            { label: 'This Week', value: whatsappStats.thisWeek, color: 'bg-orange-500' },
            { label: 'Success Rate', value: `${whatsappStats.successRate}%`, color: 'bg-indigo-500' },
          ].map(s => (
            <div key={`wa-${s.label}`} className={`${s.color} text-white rounded-lg p-4`}>
              <div className="text-xs font-medium opacity-80">{s.label}</div>
              <div className="text-2xl font-bold">{s.value}</div>
            </div>
          ))}
        </div>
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
    </div>
  )
}

// ─── Tab: Weekly Digest ───────────────────────────────────────────────────────

// ─── Tab: Directions ─────────────────────────────────────────────────────────

function DirectionsTab({ onRefresh, selectedChannels, toggleChannel }: { onRefresh: () => void; selectedChannels: Set<'sms' | 'whatsapp'>; toggleChannel: (channel: 'sms' | 'whatsapp') => void }) {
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
    if (!isValid || selectedChannels.size === 0) return
    setSending(true)
    try {
      const formatted = formatPhoneInput(phone)
      
      for (const channel of selectedChannels) {
        if (channel === 'sms') {
          const result = await smsService.sendSMS({
            recipientType: 'candidate',
            recipientName: formatted,
            phoneNumber: formatted,
            messageType: 'notification',
            messageContent: DIRECTIONS_MSG,
            sentBy: staff?.id || '',
          })
          if (!result.success) {
            showToast(`SMS Failed: ${result.error}`, 'error')
            return
          }
        } else {
          const { sendWhatsApp } = await import('../lib/messagingService')
          const result = await sendWhatsApp(formatted, formatted, DIRECTIONS_MSG, {
            recipientType: 'candidate',
            messageType: 'notification',
          })
          if (!result.success) {
            showToast(`WhatsApp Failed: ${result.error}`, 'error')
            return
          }
        }
      }
      
      showToast(`Directions sent via ${Array.from(selectedChannels).join(' + ')}!`, 'success')
      setPhone('')
      onRefresh()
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
        disabled={sending || !isValid || selectedChannels.size === 0}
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

type BroadcastSubTab = 'staff' | 'custom' | 'clients' | 'history'

function BroadcastTab({ onRefresh, selectedChannels, toggleChannel }: { onRefresh: () => void; selectedChannels: Set<'sms' | 'whatsapp'>; toggleChannel: (channel: 'sms' | 'whatsapp') => void }) {
  const { staff } = useAuth()
  const { showToast } = useToast()
  const [activeSubTab, setActiveSubTab] = useState<BroadcastSubTab>('staff')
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
  const [showHelper, setShowHelper] = useState(false)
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
      channels: selectedChannels,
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

    // Send to new recipients via selected channels
    let success = 0, failed = 0
    for (const r of toAdd) {
      const resolvedMsg = resolveMessage(addRecipientsMessage, r.name)
      
      // Send via each selected channel
      for (const channel of selectedChannels) {
        try {
          if (channel === 'sms') {
            const result = await smsService.sendSMS({
              recipientType: r.type,
              recipientId: r.id,
              recipientName: r.name,
              phoneNumber: r.phone,
              messageType: 'broadcast',
              messageContent: resolvedMsg,
              sentBy: staff?.id || '',
            })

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
          } else {
            const { sendWhatsApp } = await import('../lib/messagingService')
            const result = await sendWhatsApp(r.name, r.phone, resolvedMsg, {
              recipientType: r.type,
              recipientId: r.id,
              messageType: 'broadcast',
            })

            if (result.success) success++
            else failed++
          }
        } catch (err) {
          failed++
          console.error(`Failed to send ${channel}:`, err)
        }
      }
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

    showToast(`Added ${success} messages (${failed} failed)`, success > 0 ? 'success' : 'error')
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

  const parseCustomNumbers = () => {
    return customNumbers
      .split('\n')
      .map(line => line.trim())
      .filter(Boolean)
      .map(line => {
        // Parse: phone, name, details
        const parts = line.split(',').map(p => p.trim())
        
        if (parts.length >= 2) {
          const phone = formatPhone(parts[0])
          const name = parts[1]
          const firstName = name.split(' ')[0]
          const details = parts[2] || '' // Extra field for {xxx}
          
          return { 
            name, 
            phone, 
            type: 'candidate' as const,
            details // Store extra details
          }
        } else {
          // Just a phone number
          const phone = formatPhone(parts[0])
          return { 
            name: phone, 
            phone, 
            type: 'candidate' as const,
            details: ''
          }
        }
      })
  }

  // Enhanced message resolver
  const resolveCustomMessage = (template: string, recipient: ReturnType<typeof parseCustomNumbers>[0]) => {
    let resolved = template
    
    // Replace tokens
    resolved = resolved.replace(/{firstName}/gi, recipient.name.split(' ')[0])
    resolved = resolved.replace(/{name}/gi, recipient.name)
    resolved = resolved.replace(/{xxx}/gi, recipient.details)
    
    // Remove any unreplaced tokens
    resolved = resolved.replace(/{[^}]+}/g, '')
    
    return resolved.trim()
  }

  const finalRecipients = activeSubTab === 'custom'
    ? parseCustomNumbers()
    : activeSubTab === 'staff'
      ? allStaff.filter(m => selectedStaffIds.has(m.id)).map(m => ({ id: m.id, name: m.name, phone: formatPhone(m.phone), type: 'staff' as const }))
      : activeSubTab === 'clients'
        ? allClients.filter(c => selectedClientIds.has(c.id)).map(c => ({ id: c.id, name: c.full_name, phone: formatPhone(c.phone), type: 'client' as const }))
        : []

  const handleSend = async () => {
    if (!finalRecipients.length || !message.trim()) return
    setSending(true)
    const audienceLabel = activeSubTab === 'staff' ? 'Staff Members' : activeSubTab === 'clients' ? 'Clients' : 'Custom'
    const recipientsWithMsg = finalRecipients.map(r => ({ 
      ...r, 
      personalizedMessage: activeSubTab === 'custom' 
        ? resolveCustomMessage(message, r as ReturnType<typeof parseCustomNumbers>[0])
        : resolveMessage(message, r.name)
    }))
    await sendCampaign({
      name: `Broadcast - ${audienceLabel} - ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`,
      type: 'broadcast',
      message,
      recipients: recipientsWithMsg,
      channels: selectedChannels,
      staffId: staff?.id || '',
      staffName: staff?.name || 'System',
      showToast,
      onDone: () => { setMessage(''); loadCampaigns(); onRefresh() },
    })
    setSending(false)
  }

  return (
    <div className="space-y-6">
      {/* Sub-tabs */}
      <div className="flex overflow-x-auto border-b border-gray-200 gap-1 scrollbar-hide">
        {[
          { id: 'staff', label: 'Staff Members' },
          { id: 'clients', label: 'Clients' },
          { id: 'custom', label: 'Custom Numbers' },
          { id: 'history', label: 'History' },
        ].map(tab => (
          <button key={tab.id} onClick={() => setActiveSubTab(tab.id as BroadcastSubTab)}
            className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap flex-shrink-0 ${
              activeSubTab === tab.id
                ? 'border-nestalk-primary text-nestalk-primary'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}>
            {tab.label}
          </button>
        ))}
      </div>

      {/* Staff Members Tab */}
      {activeSubTab === 'staff' && (
        <div className="space-y-4">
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
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Staff list */}
            <div className="border border-gray-200 rounded-lg overflow-hidden max-h-80 overflow-y-auto">
              {loadingRecipients ? (
                <div className="flex items-center justify-center py-6"><Loader2 className="w-4 h-4 animate-spin text-gray-400" /></div>
              ) : filteredStaff.length === 0 ? (
                <div className="text-sm text-gray-400 text-center py-6">No staff found</div>
              ) : filteredStaff.map(m => (
                <div key={m.id} onClick={() => {
                  const next = new Set(selectedStaffIds)
                  next.has(m.id) ? next.delete(m.id) : next.add(m.id)
                  setSelectedStaffIds(next)
                }} className={`flex items-center justify-between px-4 py-3 border-b border-gray-100 last:border-0 cursor-pointer hover:bg-gray-50 ${
                  selectedStaffIds.has(m.id) ? 'bg-nestalk-primary/5' : ''
                }`}>
                  <div className="flex items-center gap-3">
                    <div className={`w-4 h-4 rounded border-2 flex-shrink-0 ${
                      selectedStaffIds.has(m.id) ? 'border-nestalk-primary bg-nestalk-primary' : 'border-gray-300'
                    }`} />
                    <div>
                      <div className="text-sm font-medium text-gray-900">{m.name}</div>
                      <div className="text-xs text-gray-400">{m.employment_status}</div>
                    </div>
                  </div>
                  <span className="text-xs font-mono text-gray-500">{m.phone}</span>
                </div>
              ))}
            </div>

            {/* Compose for staff */}
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Message</label>
                <textarea value={message} onChange={e => setMessage(e.target.value)} rows={5}
                  placeholder="Type your broadcast message..."
                  className="w-full text-sm border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-nestalk-primary focus:border-transparent" />
                <div className="text-xs text-gray-400 mt-1">{message.length} characters</div>
              </div>
              <button type="button" onClick={() => setMessage(m => m + '{firstName}')}
                className="text-xs px-3 py-1.5 border border-nestalk-primary text-nestalk-primary rounded hover:bg-nestalk-primary/10 transition-colors">
                + Insert {'{firstName}'} token
              </button>

              {/* Preview */}
              {selectedStaffIds.size > 0 && message.trim() && (
                <div className="border border-gray-200 rounded-lg p-3 bg-gray-50 max-h-40 overflow-y-auto">
                  <p className="text-xs font-semibold text-gray-600 mb-2">Preview (first 3 selected)</p>
                  <div className="space-y-2">
                    {Array.from(selectedStaffIds).slice(0, 3).map((id, idx) => {
                      const staff = allStaff.find(m => m.id === id)
                      if (!staff) return null
                      const preview = resolveMessage(message, staff.name)
                      return (
                        <div key={id} className="bg-white border border-gray-100 rounded p-2 text-xs">
                          <div className="font-medium text-gray-700">{staff.name}</div>
                          <div className="text-gray-600 mt-1 leading-relaxed">{preview}</div>
                        </div>
                      )
                    })}
                    {selectedStaffIds.size > 3 && (
                      <div className="text-xs text-gray-500 text-center py-1">... and {selectedStaffIds.size - 3} more</div>
                    )}
                  </div>
                </div>
              )}

              <button onClick={handleSend} disabled={sending || !selectedStaffIds.size || !message.trim()}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-nestalk-primary text-white rounded-lg hover:bg-nestalk-primary/90 disabled:opacity-50 transition-colors text-sm font-medium">
                {sending ? <><Loader2 className="w-4 h-4 animate-spin" /> Sending...</> : <><Send className="w-4 h-4" /> Send to {selectedStaffIds.size} Staff</>}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Custom Numbers Tab */}
      {activeSubTab === 'custom' && (
        <div className="space-y-4">
          <button
            onClick={() => setShowHelper(true)}
            className="flex items-center gap-2 px-4 py-2 bg-black text-white rounded-lg hover:bg-gray-800 transition-colors text-sm font-medium"
          >
            Ask
            <img src="/gpt.svg" alt="GPT" className="w-6 h-6" />
          </button>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Phone input */}
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">Phone Numbers & Names</label>
              <textarea value={customNumbers} onChange={e => setCustomNumbers(e.target.value)} rows={8}
                placeholder={`0712345678, John Doe, Manager\n0723456789, Jane Smith, Developer\n+254734567890, Mike Johnson, Sales\n\n(Format: phone, name, details)`}
                className="w-full text-sm border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-nestalk-primary font-mono" />
              <div className="text-xs text-gray-400 mt-1">{parseCustomNumbers().length} recipients parsed</div>
            </div>

            {/* Compose */}
            <div className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-sm font-semibold text-gray-700">Message</label>
                  <div className="flex gap-1.5">
                    <button type="button" onClick={() => setMessage(m => m + '{firstName}')}
                      className="text-xs px-2 py-1 border border-nestalk-primary text-nestalk-primary rounded hover:bg-nestalk-primary/10 transition-colors whitespace-nowrap">
                      + {'{firstName}'}
                    </button>
                    <button type="button" onClick={() => setMessage(m => m + '{name}')}
                      className="text-xs px-2 py-1 border border-nestalk-primary text-nestalk-primary rounded hover:bg-nestalk-primary/10 transition-colors whitespace-nowrap">
                      + {'{name}'}
                    </button>
                    <button type="button" onClick={() => setMessage(m => m + '{xxx}')}
                      className="text-xs px-2 py-1 border border-nestalk-primary text-nestalk-primary rounded hover:bg-nestalk-primary/10 transition-colors whitespace-nowrap">
                      + {'{xxx}'}
                    </button>
                  </div>
                </div>
                <textarea value={message} onChange={e => setMessage(e.target.value)} rows={5}
                  placeholder="Hi {firstName}, you are a {xxx}. Looking forward to working with you!"
                  className="w-full text-sm border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-nestalk-primary focus:border-transparent" />
                <div className="text-xs text-gray-400 mt-1">{message.length} characters</div>
              </div>

              {/* Preview */}
              {parseCustomNumbers().length > 0 && message.trim() && (
                <div className="border border-gray-200 rounded-lg p-3 bg-gray-50 max-h-40 overflow-y-auto">
                  <p className="text-xs font-semibold text-gray-600 mb-2">Preview (first 3 recipients)</p>
                  <div className="space-y-2">
                    {parseCustomNumbers().slice(0, 3).map((num, idx) => (
                      <div key={idx} className="bg-white border border-gray-100 rounded p-2 text-xs">
                        <div className="text-gray-600 leading-relaxed">{resolveCustomMessage(message, num)}</div>
                      </div>
                    ))}
                    {parseCustomNumbers().length > 3 && (
                      <div className="text-xs text-gray-500 text-center py-1">... and {parseCustomNumbers().length - 3} more</div>
                    )}
                  </div>
                </div>
              )}

              <button onClick={handleSend} disabled={sending || !parseCustomNumbers().length || !message.trim()}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-nestalk-primary text-white rounded-lg hover:bg-nestalk-primary/90 disabled:opacity-50 transition-colors text-sm font-medium">
                {sending ? <><Loader2 className="w-4 h-4 animate-spin" /> Sending...</> : <><Send className="w-4 h-4" /> Send to {parseCustomNumbers().length} Recipients</>}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clients Tab */}
      {activeSubTab === 'clients' && (
        <div className="space-y-4">
          <div className="flex gap-1 border border-gray-200 rounded-lg p-0.5 bg-gray-50 w-fit">
            {(['all', 'placement', 'non-placement'] as const).map(t => {
              const count = t === 'all' ? allClients.length : allClients.filter(c => c.contact_type === t).length
              return (
                <button key={t} onClick={() => {
                  setClientTypeFilter(t)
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
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Clients list */}
            <div className="border border-gray-200 rounded-lg overflow-hidden max-h-80 overflow-y-auto">
              {filteredClients.length === 0 ? (
                <div className="text-sm text-gray-400 text-center py-6">No clients found</div>
              ) : filteredClients.map(c => (
                <div key={c.id} onClick={() => {
                  const next = new Set(selectedClientIds)
                  next.has(c.id) ? next.delete(c.id) : next.add(c.id)
                  setSelectedClientIds(next)
                }} className={`flex items-center justify-between px-4 py-3 border-b border-gray-100 last:border-0 cursor-pointer hover:bg-gray-50 ${
                  selectedClientIds.has(c.id) ? 'bg-nestalk-primary/5' : ''
                }`}>
                  <div className="flex items-center gap-3">
                    <div className={`w-4 h-4 rounded border-2 flex-shrink-0 ${
                      selectedClientIds.has(c.id) ? 'border-nestalk-primary bg-nestalk-primary' : 'border-gray-300'
                    }`} />
                    <div>
                      <div className="text-sm font-medium text-gray-900">{c.full_name}</div>
                      <div className={`text-xs px-2 py-0.5 rounded-full w-fit ${c.contact_type === 'placement' ? 'bg-blue-100 text-blue-700' : 'bg-purple-100 text-purple-700'}`}>
                        {c.contact_type === 'placement' ? 'Placement' : 'Non-Placement'}
                      </div>
                    </div>
                  </div>
                  <span className="text-xs font-mono text-gray-500">{c.phone}</span>
                </div>
              ))}
            </div>

            {/* Compose */}
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Message</label>
                <textarea value={message} onChange={e => setMessage(e.target.value)} rows={5}
                  placeholder="Type your broadcast message..."
                  className="w-full text-sm border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-nestalk-primary focus:border-transparent" />
                <div className="text-xs text-gray-400 mt-1">{message.length} characters</div>
              </div>
              <button type="button" onClick={() => setMessage(m => m + '{firstName}')}
                className="text-xs px-3 py-1.5 border border-nestalk-primary text-nestalk-primary rounded hover:bg-nestalk-primary/10 transition-colors">
                + Insert {'{firstName}'} token
              </button>

              {/* Preview */}
              {selectedClientIds.size > 0 && message.trim() && (
                <div className="border border-gray-200 rounded-lg p-3 bg-gray-50 max-h-40 overflow-y-auto">
                  <p className="text-xs font-semibold text-gray-600 mb-2">Preview (first 3 selected)</p>
                  <div className="space-y-2">
                    {Array.from(selectedClientIds).slice(0, 3).map((id, idx) => {
                      const client = allClients.find(c => c.id === id)
                      if (!client) return null
                      const preview = resolveMessage(message, client.full_name)
                      return (
                        <div key={id} className="bg-white border border-gray-100 rounded p-2 text-xs">
                          <div className="font-medium text-gray-700">{client.full_name}</div>
                          <div className="text-gray-600 mt-1 leading-relaxed">{preview}</div>
                        </div>
                      )
                    })}
                    {selectedClientIds.size > 3 && (
                      <div className="text-xs text-gray-500 text-center py-1">... and {selectedClientIds.size - 3} more</div>
                    )}
                  </div>
                </div>
              )}

              <button onClick={handleSend} disabled={sending || !selectedClientIds.size || !message.trim()}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-nestalk-primary text-white rounded-lg hover:bg-nestalk-primary/90 disabled:opacity-50 transition-colors text-sm font-medium">
                {sending ? <><Loader2 className="w-4 h-4 animate-spin" /> Sending...</> : <><Send className="w-4 h-4" /> Send to {selectedClientIds.size} Clients</>}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* History Tab */}
      {activeSubTab === 'history' && (
        <div className="space-y-4">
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
                {campaigns.length === 0 ? (
                  <tr><td colSpan={7} className="text-center py-6 text-gray-400 text-sm">No campaigns yet</td></tr>
                ) : campaigns.map(c => {
                  const remaining = c.recipients_count - c.sent_count - c.failed_count
                  return (
                    <React.Fragment key={c.id}>
                      <tr className="hover:bg-gray-50">
                        <td className="px-4 py-3 font-medium text-gray-900 max-w-[150px] truncate">{c.name}</td>
                        <td className="px-4 py-3 text-xs text-gray-600 max-w-[200px] truncate" title={c.message}>{c.message}</td>
                        <td className="text-center px-4 py-3 text-emerald-700 font-semibold">{c.sent_count}/{c.recipients_count}</td>
                        <td className="text-center px-4 py-3 text-red-600 font-semibold">{c.failed_count}</td>
                        <td className="px-4 py-3 text-xs text-gray-500">{c.created_by}</td>
                        <td className="px-4 py-3 text-xs text-gray-500">{new Date(c.created_at).toLocaleDateString('en-GB')}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1">
                            <button onClick={() => toggleCampaignRecords(c.id)}
                              className="flex items-center gap-1 text-xs text-gray-400 hover:text-gray-600 px-2 py-1 rounded hover:bg-gray-50">
                              <Users className="w-3 h-3" />
                            </button>
                            {remaining > 0 && (
                              <button onClick={() => handleResumeCampaign(c)} disabled={resendingCampaign === c.id}
                                className="flex items-center gap-1 text-xs text-emerald-600 hover:text-emerald-800 disabled:opacity-50 px-2 py-1 rounded hover:bg-emerald-50">
                                {resendingCampaign === c.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
                              </button>
                            )}
                            <button onClick={() => setAddingRecipientsToCampaign(c)}
                              className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 px-2 py-1 rounded hover:bg-blue-50">
                              <Plus className="w-3 h-3" />
                            </button>
                            <button onClick={() => setEditingCampaign({ id: c.id, name: c.name })}
                              className="flex items-center gap-1 text-xs text-gray-400 hover:text-blue-600 px-2 py-1 rounded hover:bg-blue-50">
                              <Pencil className="w-3 h-3" />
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
                                </div>
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Edit campaign modal */}
      {editingCampaign && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg shadow-lg p-6 max-w-sm">
            <h3 className="text-lg font-semibold text-gray-900 mb-4">Rename Campaign</h3>
            <input type="text" value={editingCampaign.name} onChange={e => setEditingCampaign({ ...editingCampaign, name: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg mb-4 text-sm focus:ring-2 focus:ring-nestalk-primary focus:border-transparent" />
            <div className="flex gap-2">
              <button onClick={handleRenameCampaign} disabled={editCampaignSaving}
                className="flex-1 px-4 py-2 bg-nestalk-primary text-white rounded-lg hover:bg-nestalk-primary/90 disabled:opacity-50 text-sm font-medium">
                {editCampaignSaving ? 'Saving...' : 'Save'}
              </button>
              <button onClick={() => setEditingCampaign(null)}
                className="flex-1 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 text-sm font-medium">
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Helper Modal */}
      {showHelper && (
        <CustomNumbersHelper
          onApply={(numbers, messageText) => {
            setCustomNumbers(numbers)
            setMessage(messageText)
            setShowHelper(false)
          }}
          onClose={() => setShowHelper(false)}
        />
      )}
    </div>
  )
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

interface Contact {
  id: string
  full_name: string
  phone: string | null
  contact_type: string
  notes: string | null
  created_at: string
  exclude_from_sms: boolean
  balance: number
}

function parseContactsText(raw: string): { full_name: string; phone: string | null }[] {
  return raw.split('\n')
    .map(line => line.trim())
    .filter(Boolean)
    .map(line => {
      const parts = line.split(/\t|  +|,|;/).map(p => p.trim()).filter(Boolean)
      if (parts.length === 0) return null
      const phoneIdx = parts.findIndex(p => /[\d]{7,}/.test(p.replace(/[\s+\-()]/g, '')))
      if (phoneIdx === -1) return { full_name: parts[0], phone: null }
      const phone = parts[phoneIdx].replace(/\s/g, '')
      const nameParts = parts.filter((_, i) => i !== phoneIdx)
      return { full_name: nameParts.join(' ') || phone, phone }
    })
    .filter(Boolean) as { full_name: string; phone: string | null }[]
}

// Normalize phone to 2547XXXXXXXX for dedup comparison
const normalizePhone = (phone: string) => {
  let digits = phone.replace(/\D/g, '')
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

function ContactsTab({ selectedChannels }: { selectedChannels: Set<'sms' | 'whatsapp'> }) {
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
  const [editingContact, setEditingContact] = useState<{ id: string; full_name: string; phone: string; contact_type: string; exclude_from_sms: boolean; balance: number } | null>(null)
  const [editSaving, setEditSaving] = useState(false)
  const [typeFilter, setTypeFilter] = useState<'all' | 'placement' | 'non-placement'>('all')
  const [newContactType, setNewContactType] = useState<'placement' | 'non-placement'>('placement')
  const [showExcluded, setShowExcluded] = useState(true)
  const fileInputRef = React.useRef<HTMLInputElement>(null)

  useEffect(() => { loadContacts() }, [])

  const loadContacts = async () => {
    setLoading(true)
    const { data } = await supabase.from('sms_contacts').select('id, full_name, phone, contact_type, notes, created_at, exclude_from_sms, balance').order('full_name')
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
      balance: editingContact.balance,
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
                <th className="text-right px-4 py-3 text-xs font-semibold text-gray-600">Balance</th>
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
                  <td className="px-4 py-3 text-right">
                    <span className="px-2 py-0.5 text-xs font-semibold text-gray-800 bg-gray-100 rounded-full">
                      Ksh {c.balance.toLocaleString()}
                    </span>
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
                      <button onClick={() => setEditingContact({ id: c.id, full_name: c.full_name, phone: c.phone || '', contact_type: c.contact_type, exclude_from_sms: c.exclude_from_sms, balance: c.balance })}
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
                <label className="text-xs font-medium text-gray-600 mb-1 block">Balance (Ksh)</label>
                <input type="number" value={editingContact.balance}
                  onChange={e => setEditingContact(prev => prev ? { ...prev, balance: parseFloat(e.target.value) || 0 } : null)}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-nestalk-primary" />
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






// ─── Tab: Reports ────────────────────────────────────────────────────────────

function ReportsTab({ selectedChannels }: { selectedChannels: Set<'sms' | 'whatsapp'> }) {
  const [channel, setChannel] = useState<'sms' | 'whatsapp'>('sms')
  const [messages, setMessages] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')

  useEffect(() => {
    loadMessages()
  }, [channel])

  const loadMessages = async () => {
    setLoading(true)
    const tableName = channel === 'sms' ? 'sms_logs' : 'whatsapp_logs'
    const { data } = await supabase
      .from(tableName)
      .select('*')
      .order('created_at', { ascending: false })
      .limit(500)
    setMessages(data || [])
    setLoading(false)
  }

  const stats = {
    total: messages.length,
    sent: messages.filter(m => m.status === 'sent').length,
    failed: messages.filter(m => m.status === 'failed').length,
    successRate: messages.length > 0 ? Math.round((messages.filter(m => m.status === 'sent').length / messages.length) * 100) : 0,
  }

  const filtered = messages.filter(m => {
    if (!search) return true
    return (
      (m.recipient_name?.toLowerCase() || '').includes(search.toLowerCase()) ||
      (m.phone_number || m.recipient_phone || '').includes(search) ||
      (m.message_content?.toLowerCase() || '').includes(search.toLowerCase())
    )
  })

  return (
    <div className="space-y-6">
      {/* Channel toggle */}
      <div className="flex gap-3">
        <button onClick={() => setChannel('sms')}
          className={`flex-1 py-3 rounded-lg border text-sm font-medium transition-colors ${
            channel === 'sms' ? 'border-nestalk-primary bg-nestalk-primary/5 text-nestalk-primary' : 'border-gray-200 text-gray-600 hover:border-gray-300'
          }`}>
          SMS Messages
        </button>
        <button onClick={() => setChannel('whatsapp')}
          className={`flex-1 py-3 rounded-lg border text-sm font-medium transition-colors ${
            channel === 'whatsapp' ? 'border-purple-500 bg-purple-50 text-purple-700' : 'border-gray-200 text-gray-600 hover:border-gray-300'
          }`}>
          WhatsApp Messages
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: 'Total', value: stats.total, color: 'bg-blue-500' },
          { label: 'Sent', value: stats.sent, color: 'bg-emerald-500' },
          { label: 'Failed', value: stats.failed, color: 'bg-red-500' },
          { label: 'Success Rate', value: `${stats.successRate}%`, color: 'bg-indigo-500' },
        ].map(s => (
          <div key={s.label} className={`${s.color} text-white rounded-lg p-4`}>
            <div className="text-xs font-medium opacity-80">{s.label}</div>
            <div className="text-2xl font-bold">{s.value}</div>
          </div>
        ))}
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
        <input value={search} onChange={e => setSearch(e.target.value)}
          placeholder="Search recipient, phone, or message..."
          className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-nestalk-primary focus:border-transparent" />
      </div>

      {/* Messages table */}
      <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600">Recipient</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600">Phone</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600">Message</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600">Status</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-600">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr><td colSpan={5} className="text-center py-10"><Loader2 className="w-5 h-5 animate-spin text-gray-400 mx-auto" /></td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={5} className="text-center py-10 text-gray-400 text-sm">No messages found</td></tr>
              ) : filtered.map(msg => (
                <tr key={msg.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-medium text-gray-900">{msg.recipient_name || 'Unknown'}</td>
                  <td className="px-4 py-3 font-mono text-xs text-gray-600">{msg.phone_number || msg.recipient_phone || '-'}</td>
                  <td className="px-4 py-3 text-xs text-gray-700 max-w-[300px] truncate">{msg.message_content || msg.message || '-'}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-1 text-xs font-medium rounded-full ${
                      msg.status === 'sent' ? 'bg-green-100 text-green-800' : msg.status === 'failed' ? 'bg-red-100 text-red-800' : 'bg-gray-100 text-gray-700'
                    }`}>
                      {msg.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-500">
                    {new Date(msg.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                    <div>{new Date(msg.created_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

// --- Main Component -----------------------------------------------------------

type Tab = 'summary' | 'directions' | 'broadcast' | 'contacts' | 'reports'

const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: 'summary', label: 'Summary', icon: <BarChart2 className="w-4 h-4" /> },
  { id: 'directions', label: 'Directions', icon: <Send className="w-4 h-4" /> },
  { id: 'broadcast', label: 'Broadcast', icon: <Radio className="w-4 h-4" /> },
  { id: 'contacts', label: 'Contacts', icon: <BookUser className="w-4 h-4" /> },
  { id: 'reports', label: 'Reports', icon: <BarChart2 className="w-4 h-4" /> },
]
export function SMSManagement() {
  const [activeTab, setActiveTab] = useState<Tab>('summary')
  const [logs, setLogs] = useState<SMSLog[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedChannels, setSelectedChannels] = useState<Set<'sms' | 'whatsapp'>>(new Set(['sms']))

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

  const toggleChannel = (channel: 'sms' | 'whatsapp') => {
    const newChannels = new Set(selectedChannels)
    if (newChannels.has(channel)) {
      newChannels.delete(channel)
    } else {
      newChannels.add(channel)
    }
    setSelectedChannels(newChannels)
  }

  return (
    <div className="p-4 md:p-6">
      {/* Header */}
      <div className="mb-4 md:mb-6">
        <h1 className="text-xl md:text-2xl font-bold text-gray-900">Messaging</h1>
        <p className="text-sm text-gray-500">Send and track all communications (SMS & WhatsApp)</p>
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

      {/* Channel toggles - positioned on the right */}
      {(activeTab === 'directions' || activeTab === 'broadcast') && (
        <div className="mb-4 md:mb-6 flex justify-end">
          <div className="inline-flex gap-4 items-center border border-gray-200 rounded-lg px-4 py-2.5 bg-white">
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-gray-600">SMS</span>
              <button onClick={() => toggleChannel('sms')}
                className={`h-6 w-12 rounded-full transition-colors flex-shrink-0 ${
                  selectedChannels.has('sms') ? 'bg-green-500' : 'bg-gray-300'
                }`} />
            </div>
            <div className="w-px h-5 bg-gray-200" />
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-gray-600">WhatsApp</span>
              <button onClick={() => toggleChannel('whatsapp')}
                className={`h-6 w-12 rounded-full transition-colors flex-shrink-0 ${
                  selectedChannels.has('whatsapp') ? 'bg-green-500' : 'bg-gray-300'
                }`} />
            </div>
          </div>
        </div>
      )}

      {/* Content */}
      {activeTab === 'summary' && <SummaryTab logs={logs} onRefresh={loadLogs} loading={loading} selectedChannels={selectedChannels} />}
      {activeTab === 'directions' && <DirectionsTab onRefresh={loadLogs} selectedChannels={selectedChannels} toggleChannel={toggleChannel} />}
      {activeTab === 'broadcast' && <BroadcastTab onRefresh={loadLogs} selectedChannels={selectedChannels} toggleChannel={toggleChannel} />}
      {activeTab === 'contacts' && <ContactsTab selectedChannels={selectedChannels} />}
      {activeTab === 'reports' && <ReportsTab selectedChannels={selectedChannels} />}
    </div>
  )
}
