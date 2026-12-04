import React, { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { MessageSquare, MessageCircle, TrendingUp, AlertCircle, CheckCircle, Clock, Calendar, Download, Filter, RefreshCw } from 'lucide-react'

interface MessageLog {
  id: string
  phone_number: string
  recipient_name: string
  message_content: string
  status: 'sent' | 'failed' | 'pending'
  created_at: string
  sent_at?: string
  message_type: string
  recipient_type: string
}

interface Stats {
  total: number
  sent: number
  failed: number
  pending: number
  successRate: number
  avgTimeToSend: number
}

export function MessagingReports() {
  const [channel, setChannel] = useState<'whatsapp' | 'sms'>('whatsapp')
  const [messages, setMessages] = useState<MessageLog[]>([])
  const [stats, setStats] = useState<Stats>({
    total: 0,
    sent: 0,
    failed: 0,
    pending: 0,
    successRate: 0,
    avgTimeToSend: 0
  })
  const [loading, setLoading] = useState(true)
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [messageType, setMessageType] = useState('')
  const [status, setStatus] = useState('')

  useEffect(() => {
    loadData()
  }, [channel])

  const loadData = async () => {
    try {
      setLoading(true)
      const tableName = channel === 'sms' ? 'sms_logs' : 'whatsapp_logs'

      let query = supabase.from(tableName).select('*')

      // Apply filters
      if (dateFrom) {
        query = query.gte('created_at', dateFrom)
      }
      if (dateTo) {
        query = query.lte('created_at', dateTo)
      }
      if (messageType) {
        query = query.eq('message_type', messageType)
      }
      if (status) {
        query = query.eq('status', status)
      }

      const { data, error } = await query.order('created_at', { ascending: false }).limit(1000)

      if (error) throw error

      setMessages(data || [])

      // Calculate stats
      const total = data?.length || 0
      const sent = data?.filter(m => m.status === 'sent').length || 0
      const failed = data?.filter(m => m.status === 'failed').length || 0
      const pending = data?.filter(m => m.status === 'pending').length || 0

      let avgTime = 0
      const sentMessages = data?.filter(m => m.sent_at && m.created_at) || []
      if (sentMessages.length > 0) {
        const totalTime = sentMessages.reduce((sum, m) => {
          const created = new Date(m.created_at).getTime()
          const sent = new Date(m.sent_at).getTime()
          return sum + (sent - created)
        }, 0)
        avgTime = Math.round(totalTime / sentMessages.length / 1000) // Convert to seconds
      }

      setStats({
        total,
        sent,
        failed,
        pending,
        successRate: total > 0 ? Math.round((sent / total) * 100) : 0,
        avgTimeToSend: avgTime
      })
    } catch (err) {
      console.error('Failed to load messages:', err)
    } finally {
      setLoading(false)
    }
  }

  const handleExport = () => {
    if (messages.length === 0) return

    const csv = [
      ['Phone', 'Name', 'Type', 'Message', 'Status', 'Created At', 'Sent At'],
      ...messages.map(m => [
        m.phone_number,
        m.recipient_name,
        m.message_type,
        m.message_content.substring(0, 50),
        m.status,
        new Date(m.created_at).toLocaleString(),
        m.sent_at ? new Date(m.sent_at).toLocaleString() : 'N/A'
      ])
    ]

    const csvContent = csv.map(row => row.map(cell => `"${cell}"`).join(',')).join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv' })
    const url = window.URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${channel}-messages-${new Date().toISOString().split('T')[0]}.csv`
    a.click()
  }

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'sent':
        return <CheckCircle size={16} className="text-green-500" />
      case 'failed':
        return <AlertCircle size={16} className="text-red-500" />
      case 'pending':
        return <Clock size={16} className="text-yellow-500" />
      default:
        return null
    }
  }

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'sent':
        return 'bg-green-100 text-green-800'
      case 'failed':
        return 'bg-red-100 text-red-800'
      case 'pending':
        return 'bg-yellow-100 text-yellow-800'
      default:
        return 'bg-gray-100 text-gray-800'
    }
  }

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Messaging Reports</h1>
          <p className="text-gray-600 mt-1">Track all WhatsApp and SMS messages</p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={loadData}
            className="flex items-center gap-2 px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors"
          >
            <RefreshCw size={16} />
            Refresh
          </button>
          <button
            onClick={handleExport}
            disabled={messages.length === 0}
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-400 transition-colors"
          >
            <Download size={16} />
            Export
          </button>
        </div>
      </div>

      {/* Channel Selection */}
      <div className="flex gap-2">
        {(['whatsapp', 'sms'] as const).map(ch => (
          <button
            key={ch}
            onClick={() => setChannel(ch)}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors ${
              channel === ch
                ? ch === 'whatsapp'
                  ? 'bg-green-100 text-green-700 border-2 border-green-300'
                  : 'bg-blue-100 text-blue-700 border-2 border-blue-300'
                : 'bg-gray-100 text-gray-600 border-2 border-transparent hover:bg-gray-200'
            }`}
          >
            {ch === 'whatsapp' ? <MessageCircle size={18} /> : <MessageSquare size={18} />}
            {ch === 'whatsapp' ? 'WhatsApp' : 'SMS'}
          </button>
        ))}
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <div className="bg-white p-4 rounded-lg border border-gray-200">
          <div className="text-sm text-gray-600">Total Messages</div>
          <div className="text-2xl font-bold text-gray-900 mt-1">{stats.total}</div>
        </div>

        <div className="bg-green-50 p-4 rounded-lg border border-green-200">
          <div className="text-sm text-green-700 font-medium">✓ Sent</div>
          <div className="text-2xl font-bold text-green-700 mt-1">{stats.sent}</div>
        </div>

        <div className="bg-red-50 p-4 rounded-lg border border-red-200">
          <div className="text-sm text-red-700 font-medium">✗ Failed</div>
          <div className="text-2xl font-bold text-red-700 mt-1">{stats.failed}</div>
        </div>

        <div className="bg-yellow-50 p-4 rounded-lg border border-yellow-200">
          <div className="text-sm text-yellow-700 font-medium">⏳ Pending</div>
          <div className="text-2xl font-bold text-yellow-700 mt-1">{stats.pending}</div>
        </div>

        <div className="bg-purple-50 p-4 rounded-lg border border-purple-200">
          <div className="text-sm text-purple-700 font-medium">Success Rate</div>
          <div className="text-2xl font-bold text-purple-700 mt-1">{stats.successRate}%</div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white p-4 rounded-lg border border-gray-200 space-y-4">
        <div className="flex items-center gap-2 mb-4">
          <Filter size={18} className="text-gray-600" />
          <h3 className="font-semibold text-gray-900">Filters</h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            placeholder="From date"
          />

          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            placeholder="To date"
          />

          <select
            value={messageType}
            onChange={(e) => setMessageType(e.target.value)}
            className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
          >
            <option value="">All Message Types</option>
            <option value="generic">Generic</option>
            <option value="interview-reminder">Interview Reminder</option>
            <option value="notification">Notification</option>
            <option value="broadcast">Broadcast</option>
            <option value="bulk">Bulk</option>
          </select>

          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
          >
            <option value="">All Statuses</option>
            <option value="sent">Sent</option>
            <option value="failed">Failed</option>
            <option value="pending">Pending</option>
          </select>
        </div>

        <button
          onClick={loadData}
          className="w-full px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium"
        >
          Apply Filters
        </button>
      </div>

      {/* Messages Table */}
      <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="px-6 py-3 text-left text-sm font-semibold text-gray-900">Phone</th>
                <th className="px-6 py-3 text-left text-sm font-semibold text-gray-900">Name</th>
                <th className="px-6 py-3 text-left text-sm font-semibold text-gray-900">Channel</th>
                <th className="px-6 py-3 text-left text-sm font-semibold text-gray-900">Type</th>
                <th className="px-6 py-3 text-left text-sm font-semibold text-gray-900">Message</th>
                <th className="px-6 py-3 text-left text-sm font-semibold text-gray-900">Status</th>
                <th className="px-6 py-3 text-left text-sm font-semibold text-gray-900">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-gray-500">
                    Loading...
                  </td>
                </tr>
              ) : messages.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-gray-500">
                    No messages found
                  </td>
                </tr>
              ) : (
                messages.map(msg => (
                  <tr key={msg.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-6 py-4 text-sm text-gray-700">{msg.phone_number}</td>
                    <td className="px-6 py-4 text-sm text-gray-700">{msg.recipient_name}</td>
                    <td className="px-6 py-4 text-sm">
                      <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium ${
                        channel === 'whatsapp' 
                          ? 'bg-green-100 text-green-800' 
                          : 'bg-blue-100 text-blue-800'
                      }`}>
                        {channel === 'whatsapp' ? '💬' : '📱'} {channel.toUpperCase()}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-600">{msg.message_type}</td>
                    <td className="px-6 py-4 text-sm text-gray-600 max-w-xs truncate">{msg.message_content}</td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2">
                        {getStatusIcon(msg.status)}
                        <span className={`text-xs font-medium px-2 py-1 rounded ${getStatusColor(msg.status)}`}>
                          {msg.status.charAt(0).toUpperCase() + msg.status.slice(1)}
                        </span>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-600">
                      {new Date(msg.created_at).toLocaleDateString('en-GB', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                      })}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Footer */}
      <div className="text-sm text-gray-600 text-center py-4">
        Showing {messages.length} message{messages.length !== 1 ? 's' : ''}
      </div>
    </div>
  )
}
