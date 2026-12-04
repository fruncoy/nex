import React from 'react'

interface CustomNumbersHelperProps {
  onClose: () => void
}

export function CustomNumbersHelper({ onClose }: CustomNumbersHelperProps) {
  const chatgptPrompt = `Generate SMS campaign data via Celecom API.

CRITICAL RULES:
- SMS limit: 2 pages (~300 characters max)
- Keep messages SHORT, clear, no repetition
- NO SCAM language (no "claim prize", "verify account", "confirm details")
- NO SPAM (no over-promising, no urgency tactics, no caps lock)
- Professional & legitimate communication only
- Numbers: NO COMMAS (write 5000 not 5,000)

Format exactly:

PHONE_AND_NAMES:
0712345678, John Doe, Manager
0723456789, Jane Smith, 5000
0734567890, Mike Johnson, Nairobi Branch

MESSAGE:
Hi {firstName}, as a {xxx}, here's your message...

Rules:
- Phone: Real Kenyan numbers (07xxxxxxxx or +254xxxxxxxxx)
- extra_detail: role, amount, location, department (NO COMMAS in amounts)
- Tokens: {firstName}, {name}, {xxx} only
- Message: SHORT, clean, professional, under 300 chars
- No placeholders like [PHONE], use actual numbers

Your request: [DESCRIBE YOUR CAMPAIGN HERE]`

  const handleOpenChatGPT = () => {
    const encoded = encodeURIComponent(chatgptPrompt)
    window.open(`https://chatgpt.com/?q=${encoded}`, '_blank')
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="bg-white rounded-xl shadow-xl p-8 w-full max-w-md mx-4 space-y-4 text-center">
        <div>
          <h2 className="text-lg font-bold text-gray-900">Generate Campaign Data</h2>
          <p className="text-sm text-gray-600 mt-2">
            Describe your campaign and get formatted phone numbers with extra details
          </p>
        </div>

        <div className="bg-blue-50 p-4 rounded-lg border border-blue-200 text-left text-sm text-gray-700">
          <p className="font-semibold mb-2">What to do:</p>
          <ol className="space-y-1 text-xs">
            <li>1. Click button to open ChatGPT with format</li>
            <li>2. Replace [DESCRIBE YOUR CAMPAIGN HERE] with your request</li>
            <li>3. Copy PHONE_AND_NAMES section to left textarea</li>
            <li>4. Copy MESSAGE section to right textarea</li>
          </ol>
        </div>

        <button
          onClick={handleOpenChatGPT}
          className="w-full flex items-center justify-center gap-2 px-6 py-3 bg-black text-white rounded-lg hover:bg-gray-800 transition-colors font-medium"
        >
          Ask
          <img src="/gpt.svg" alt="GPT" className="w-7 h-7" />
        </button>

        <button
          onClick={onClose}
          className="w-full px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors"
        >
          Close
        </button>
      </div>
    </div>
  )
}
