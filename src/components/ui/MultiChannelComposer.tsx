import React, { useState } from 'react'
import { Send, MessageSquare, MessageCircle, Loader } from 'lucide-react'
import { sendSMS, sendWhatsApp, MessageChannel } from '../../lib/messagingService'
import { useToast } from '../../contexts/ToastContext'

interface MultiChannelComposerProps {
  recipientName: string
  phoneNumber: string
  recipientId?: string
  recipientType?: 'candidate' | 'client' | 'training_lead' | 'staff'
  messageType?: string
  onMessageSent?: (channel: MessageChannel) => void
}

export function MultiChannelComposer({
  recipientName,
  phoneNumber,
  recipientId,
  recipientType = 'candidate',
  messageType = 'generic',
  onMessageSent
}: MultiChannelComposerProps) {
  const [message, setMessage] = useState('')
  const [channels, setChannels] = useState<MessageChannel[]>(['whatsapp'])
  const [sending, setSending] = useState(false)
  const { showToast } = useToast()

  const toggleChannel = (channel: MessageChannel) => {
    setChannels(prev =>
      prev.includes(channel)
        ? prev.filter(c => c !== channel)
        : [...prev, channel]
    )
  }

  const handleSend = async () => {
    if (!message.trim()) {
      showToast('Please enter a message', 'error')
      return
    }

    if (channels.length === 0) {
      showToast('Select at least one channel', 'error')
      return
    }

    setSending(true)
    const results = { success: 0, failed: 0 }

    try {
      for (const channel of channels) {
        try {
          const response = channel === 'sms'
            ? await sendSMS(recipientName, phoneNumber, message, {
                recipientId,
                recipientType,
                messageType
              })
            : await sendWhatsApp(recipientName, phoneNumber, message, {
                recipientId,
                recipientType,
                messageType
              })

          if (response.success) {
            results.success++
            onMessageSent?.(channel)
          } else {
            results.failed++
          }
        } catch (err) {
          results.failed++
          console.error(`Failed to send ${channel}:`, err)
        }
      }

      if (results.success > 0) {
        const channelNames = channels.map(c => c.toUpperCase()).join(' + ')
        showToast(
          `Sent via ${channelNames} to ${recipientName}`,
          'success'
        )
        setMessage('')
      }

      if (results.failed > 0) {
        showToast(
          `${results.failed} channel(s) failed. Check details above.`,
          'error'
        )
      }
    } catch (err) {
      showToast(
        `Error: ${err instanceof Error ? err.message : 'Unknown error'}`,
        'error'
      )
    } finally {
      setSending(false)
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && e.ctrlKey) {
      handleSend()
    }
  }

  const channelLabels: Record<MessageChannel, string> = {
    whatsapp: 'WhatsApp',
    sms: 'SMS'
  }

  return (
    <div className="flex flex-col gap-3 p-4 border rounded-lg bg-gray-50">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-gray-700">Send message to {recipientName}</span>
      </div>

      {/* Channel Selection */}
      <div className="flex gap-2">
        {(['whatsapp', 'sms'] as const).map(channel => (
          <button
            key={channel}
            onClick={() => toggleChannel(channel)}
            className={`flex items-center gap-1 px-3 py-2 rounded text-sm font-medium transition-colors ${
              channels.includes(channel)
                ? channel === 'whatsapp'
                  ? 'bg-green-100 text-green-700 border border-green-300'
                  : 'bg-blue-100 text-blue-700 border border-blue-300'
                : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'
            }`}
            disabled={sending}
          >
            {channel === 'whatsapp' ? (
              <MessageCircle size={16} />
            ) : (
              <MessageSquare size={16} />
            )}
            {channelLabels[channel]}
            {channels.includes(channel) && <span className="ml-1">✓</span>}
          </button>
        ))}
      </div>

      {/* Message Input */}
      <textarea
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={`Type your message here... (Ctrl+Enter to send via ${
          channels.length === 0 ? 'selected channels' : channels.map(c => c.toUpperCase()).join(' + ')
        })`}
        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none"
        rows={4}
        disabled={sending}
      />

      {/* Info and Send */}
      <div className="flex items-center justify-between">
        <div className="text-xs text-gray-500">
          <span>Characters: {message.length}</span>
          <span className="mx-2">•</span>
          <span>Channels: {channels.length}</span>
          <span className="mx-2">•</span>
          <span>Phone: {phoneNumber}</span>
        </div>
        <button
          onClick={handleSend}
          disabled={sending || !message.trim() || channels.length === 0}
          className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-400 disabled:cursor-not-allowed transition-colors font-medium"
        >
          {sending ? (
            <>
              <Loader size={16} className="animate-spin" />
              Sending...
            </>
          ) : (
            <>
              <Send size={16} />
              Send via {channels.length === 0 ? 'Channels' : channels.map(c => c.toUpperCase()).join('+')}
            </>
          )}
        </button>
      </div>

      {/* Selected Channels Info */}
      {channels.length > 0 && (
        <div className="text-xs text-gray-600 bg-blue-50 p-2 rounded border border-blue-200">
          📤 This message will be sent to <strong>{recipientName}</strong> via:{' '}
          <strong>{channels.map(c => channelLabels[c]).join(' and ')}</strong>
        </div>
      )}
    </div>
  )
}
