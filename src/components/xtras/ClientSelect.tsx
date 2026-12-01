import { useState, useEffect, useRef } from 'react'
import type { XtrasClient } from '../../types/xtras'
import xtrasService from '../../services/xtrasService'

interface ClientSelectProps {
  value: string | null
  onChange: (clientId: string | null, data?: Partial<XtrasClient>) => void
  phone?: string
}

export default function ClientSelect({ value, onChange, phone }: ClientSelectProps) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<XtrasClient[]>([])
  const [isSearching, setIsSearching] = useState(false)
  const [showDropdown, setShowDropdown] = useState(false)
  const [repeatClient, setRepeatClient] = useState<XtrasClient | null>(null)
  const [selectedName, setSelectedName] = useState<string>('')
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setShowDropdown(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  // Phone blur: check for repeat client
  async function handlePhoneBlur() {
    if (!phone || phone.trim() === '') return
    const result = await xtrasService.getClientByPhone(phone.trim())
    if (result.success && result.data) {
      setRepeatClient(result.data)
      setSelectedName(result.data.name)
      onChange(result.data.id, result.data)
    } else {
      setRepeatClient(null)
    }
  }

  // Trigger phone lookup when the phone prop changes and blurs
  // The parent controls when blur happens; this component exposes handlePhoneBlur via onBlur on input
  // But since phone is a prop, we watch for external changes after a short delay (optional pattern)
  // For the primary use case, the parent should pass phone and call blur themselves; we also expose
  // an effect that fires when phone prop changes if needed.

  // Search input handler with debounce
  function handleQueryChange(e: React.ChangeEvent<HTMLInputElement>) {
    const val = e.target.value
    setQuery(val)

    if (debounceTimer.current) clearTimeout(debounceTimer.current)

    if (val.trim() === '') {
      setResults([])
      setShowDropdown(false)
      return
    }

    debounceTimer.current = setTimeout(async () => {
      setIsSearching(true)
      const result = await xtrasService.searchClients(val.trim())
      if (result.success && result.data) {
        setResults(result.data)
      } else {
        setResults([])
      }
      setIsSearching(false)
      setShowDropdown(true)
    }, 300)
  }

  function handleSelectClient(client: XtrasClient) {
    setSelectedName(client.name)
    setQuery(client.name)
    setShowDropdown(false)
    setResults([])
    onChange(client.id, client)
  }

  function handleSelectNew() {
    setShowDropdown(false)
    setResults([])
    onChange(null)
    setRepeatClient(null)
  }

  function handleClear() {
    setQuery('')
    setSelectedName('')
    setRepeatClient(null)
    setResults([])
    setShowDropdown(false)
    onChange(null)
  }

  return (
    <div className="space-y-2" ref={containerRef}>
      <label className="block text-sm font-medium text-gray-700">Client</label>

      {/* Phone-based repeat detection */}
      {phone && (
        <div className="text-xs text-gray-500">
          <span
            className="cursor-pointer text-blue-600 underline"
            onClick={handlePhoneBlur}
          >
            Check if repeat client
          </span>
          {' '}by phone
        </div>
      )}

      {/* Repeat client badge */}
      {repeatClient && (
        <div className="flex items-center gap-2 rounded-md border border-green-300 bg-green-50 px-3 py-2 text-sm">
          <span className="font-medium text-green-800">{repeatClient.name}</span>
          <span className="rounded-full bg-green-600 px-2 py-0.5 text-xs font-semibold text-white">
            Repeat Client ✓
          </span>
          <button
            type="button"
            onClick={handleClear}
            className="ml-auto text-green-600 hover:text-green-800 focus:outline-none"
            aria-label="Clear selection"
          >
            ✕
          </button>
        </div>
      )}

      {/* Search box — hidden when repeat client is auto-filled */}
      {!repeatClient && (
        <div className="relative">
          <input
            type="text"
            value={query}
            onChange={handleQueryChange}
            onFocus={() => results.length > 0 && setShowDropdown(true)}
            placeholder="Search by name or phone..."
            className="block w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />

          {/* Selected indicator */}
          {value && selectedName && !showDropdown && (
            <div className="mt-1 flex items-center justify-between rounded-md border border-blue-200 bg-blue-50 px-3 py-1.5 text-sm text-blue-800">
              <span>{selectedName}</span>
              <button
                type="button"
                onClick={handleClear}
                className="ml-2 text-blue-500 hover:text-blue-700 focus:outline-none"
                aria-label="Clear selection"
              >
                ✕
              </button>
            </div>
          )}

          {/* Dropdown */}
          {showDropdown && (
            <div className="absolute z-10 mt-1 w-full rounded-md border border-gray-200 bg-white shadow-lg">
              {isSearching ? (
                <div className="flex items-center gap-2 px-4 py-3 text-sm text-gray-500">
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-gray-300 border-t-blue-600" />
                  Searching...
                </div>
              ) : results.length > 0 ? (
                <ul className="max-h-60 overflow-y-auto py-1" role="listbox">
                  {results.map((client) => (
                    <li key={client.id} role="option" aria-selected={client.id === value}>
                      <button
                        type="button"
                        onClick={() => handleSelectClient(client)}
                        className="flex w-full items-center justify-between px-4 py-2 text-sm hover:bg-gray-50"
                      >
                        <span className="font-medium text-gray-900">{client.name}</span>
                        <span className="text-gray-500">{client.phone}</span>
                      </button>
                    </li>
                  ))}
                  <li role="option" aria-selected={false}>
                    <button
                      type="button"
                      onClick={handleSelectNew}
                      className="flex w-full items-center px-4 py-2 text-sm text-blue-600 hover:bg-blue-50"
                    >
                      + New Client
                    </button>
                  </li>
                </ul>
              ) : (
                <div className="py-1">
                  <p className="px-4 py-2 text-sm text-gray-500">No clients found</p>
                  <button
                    type="button"
                    onClick={handleSelectNew}
                    className="flex w-full items-center px-4 py-2 text-sm text-blue-600 hover:bg-blue-50"
                  >
                    + New Client
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
