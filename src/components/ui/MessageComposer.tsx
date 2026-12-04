import React, { useState } from 'react'
import { Send, MessageSquare, MessageCircle } from 'lucide-react'
import { sendSMS, sendWhatsApp, MessageChannel } from '../../lib/messagingService'
import { useToast } from '../../contexts/ToastContext'

interface MessageComposerProps {
  recipientName: string
  phoneNumber: string
  recipientId?: string
  recipientType?: 'candidate' | 'client' | 'training_lead' | 'staff'
  messageType?: string
  onMessageSent?: () => void
}

export function MessageComposer({
  recipientName,
  phoneNumber,
  recipientId,
  recipientType = 'candidate',
  messageType = 'generic',
  onMessageSent
}: MessageComposerProps) {
  const [message, setMessage] = useState('')
  const [channel, setChannel] = useState<MessageChannel>('whatsapp')
  const [sending, setSending] = useState(false)
  const { showToast } = useToast()

  const handleSend = async () => {
    if (!message.trim()) {
      showToast('Please enter a message', 'error')
      return
    }

    setSending(true)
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
        showToast(
          `${channel.toUpperCase()} sent to ${recipientName}`,
          'success'
        )
        setMessage('')
        onMessageSent?.()
      } else {
        showToast(
          `Failed to send ${channel.toUpperCase()}: ${response.error || 'Unknown error'}`,
          'error'
        )
      }
    } catch (err) {
      showToast(
        `Error sending ${channel.toUpperCase()}: ${err instanceof Error ? err.message : 'Unknown error'}`,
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

  return (
    <div className="flex flex-col gap-3 p-4 border rounded-lg bg-gray-50">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-gray-700">Send message to {recipientName}</span>
        <div className="flex gap-2">
          <button
            onClick={() => setChannel('whatsapp')}
            className={`flex items-center gap-1 px-3 py-2 rounded text-sm font-medium transition-colors ${
              channel === 'whatsapp'
                ? 'bg-green-100 text-green-700 border border-green-300'
                : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'
            }`}
          >
            <MessageCircle size={16} />
            WhatsApp
          </button>
          <button
            onClick={() => setChannel('sms')}
            className={`flex items-center gap-1 px-3 py-2 rounded text-sm font-medium transition-colors ${
              channel === 'sms'
                ? 'bg-blue-100 text-blue-700 border border-blue-300'
                : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'
            }`}
          >
            <MessageSquare size={16} />
            SMS
          </button>
        </div>
      </div>

      <textarea
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={`Type your message here... (Ctrl+Enter to send via ${channel.toUpperCase()})`}
        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none"
        rows={4}
        disabled={sending}
      />

      <div className="flex items-center justify-between">
        <span className="text-xs text-gray-500">
          Character count: {message.length} | Phone: {phoneNumber}
        </span>
        <button
          onClick={handleSend}
          disabled={sending || !message.trim()}
          className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-400 disabled:cursor-not-allowed transition-colors font-medium"
        >
          <Send size={16} />
          {sending ? 'Sending...' : `Send via ${channel.toUpperCase()}`}
        </button>
      </div>
    </div>
  )
}
