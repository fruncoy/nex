import React, { useEffect, useState } from 'react'
import { MessageCircle, MessageSquare, CheckCircle, AlertCircle, Clock } from 'lucide-react'
import { getMessageLogs, MessageChannel } from '../../lib/messagingService'

interface MessageLog {
  id: string
  phone_number: string
  recipient_name: string
  message_content: string
  status: 'sent' | 'failed' | 'pending'
  created_at: string
  sent_at?: string
}

interface MessageHistoryProps {
  recipientId: string
  channel?: MessageChannel
}

export function MessageHistory({ recipientId, channel = 'whatsapp' }: MessageHistoryProps) {
  const [messages, setMessages] = useState<MessageLog[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    loadMessages()
  }, [recipientId, channel])

  const loadMessages = async () => {
    try {
      setLoading(true)
      setError(null)
      const data = await getMessageLogs(channel, recipientId)
      setMessages(data || [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load messages')
    } finally {
      setLoading(false)
    }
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

  const getStatusBadge = (status: string) => {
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

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr)
    return date.toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    })
  }

  if (loading) {
    return (
      <div className="flex justify-center items-center py-8">
        <div className="animate-spin">
          <Clock size={24} className="text-gray-400" />
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
        {error}
      </div>
    )
  }

  if (messages.length === 0) {
    return (
      <div className="p-8 text-center text-gray-500">
        <div className="mb-2">
          {channel === 'whatsapp' ? (
            <MessageCircle size={32} className="mx-auto text-gray-300 mb-2" />
          ) : (
            <MessageSquare size={32} className="mx-auto text-gray-300 mb-2" />
          )}
        </div>
        <p>No {channel.toUpperCase()} messages yet</p>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <h3 className="text-sm font-semibold text-gray-700 flex items-center gap-2">
        {channel === 'whatsapp' ? (
          <>
            <MessageCircle size={16} className="text-green-500" />
            WhatsApp History
          </>
        ) : (
          <>
            <MessageSquare size={16} className="text-blue-500" />
            SMS History
          </>
        )}
      </h3>

      <div className="space-y-2 max-h-96 overflow-y-auto">
        {messages.map((msg) => (
          <div key={msg.id} className="p-3 bg-gray-50 border border-gray-200 rounded-lg">
            <div className="flex items-start justify-between mb-2">
              <div className="flex items-center gap-2">
                {getStatusIcon(msg.status)}
                <span className={`text-xs font-medium px-2 py-1 rounded ${getStatusBadge(msg.status)}`}>
                  {msg.status.charAt(0).toUpperCase() + msg.status.slice(1)}
                </span>
              </div>
              <span className="text-xs text-gray-500">{formatDate(msg.created_at)}</span>
            </div>

            <p className="text-sm text-gray-700 mb-2 break-words">{msg.message_content}</p>

            <div className="text-xs text-gray-500 flex items-center justify-between">
              <span>To: {msg.phone_number}</span>
              {msg.sent_at && (
                <span>Sent: {new Date(msg.sent_at).toLocaleTimeString('en-GB', {
                  hour: '2-digit',
                  minute: '2-digit'
                })}</span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
