import React, { useState, useEffect } from 'react'
import { X, Save, Loader2 } from 'lucide-react'
import type { XtrasRateCard, ServiceCategory } from '../../types/xtras'

const SERVICE_LABELS: Record<ServiceCategory, string> = {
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

const FREQUENCY_LABELS: Record<string, string> = {
  single: 'Single Visit',
  weekly: 'Weekly',
  twice_a_week: 'Twice a Week',
}

export interface RateCardEditModalProps {
  rateCard: XtrasRateCard | null
  isOpen: boolean
  onClose: () => void
  onSave: (id: string, newPrice: number) => void
}

export function RateCardEditModal({
  rateCard,
  isOpen,
  onClose,
  onSave,
}: RateCardEditModalProps) {
  const [price, setPrice] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Sync local price state whenever the rateCard prop changes
  useEffect(() => {
    if (rateCard) {
      setPrice(String(rateCard.price))
      setError(null)
    }
  }, [rateCard])

  if (!isOpen || !rateCard) return null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    const parsed = parseFloat(price)
    if (isNaN(parsed) || parsed < 0) {
      setError('Please enter a valid price (0 or greater).')
      return
    }

    setSaving(true)
    try {
      await onSave(rateCard.id, parsed)
    } finally {
      setSaving(false)
    }
  }

  const handleClose = () => {
    if (!saving) onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div
        className="bg-white rounded-xl shadow-xl w-full max-w-sm"
        role="dialog"
        aria-modal="true"
        aria-labelledby="rate-card-edit-title"
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-gray-100">
          <h2
            id="rate-card-edit-title"
            className="font-semibold text-gray-900"
          >
            Edit Price
          </h2>
          <button
            type="button"
            onClick={handleClose}
            disabled={saving}
            className="p-1 rounded-md text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors disabled:opacity-50"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Rate card details */}
        <div className="px-4 pt-4 pb-2 space-y-1 text-sm text-gray-600">
          <p>
            <span className="font-medium text-gray-700">Service:</span>{' '}
            {SERVICE_LABELS[rateCard.service_category]}
          </p>
          {rateCard.home_size && (
            <p>
              <span className="font-medium text-gray-700">Home Size:</span>{' '}
              {HOME_SIZE_LABELS[rateCard.home_size] ?? rateCard.home_size}
            </p>
          )}
          <p>
            <span className="font-medium text-gray-700">Frequency:</span>{' '}
            {FREQUENCY_LABELS[rateCard.package_frequency] ?? rateCard.package_frequency}
          </p>
          <p>
            <span className="font-medium text-gray-700">Current Price:</span>{' '}
            KES {rateCard.price.toLocaleString()}
          </p>
        </div>

        {/* Edit form */}
        <form onSubmit={handleSubmit} className="p-4 space-y-4 border-t border-gray-100">
          <div>
            <label
              htmlFor="rate-card-price"
              className="block text-sm font-medium text-gray-700 mb-1"
            >
              New Price (KES)
            </label>
            <input
              id="rate-card-price"
              type="number"
              min="0"
              step="1"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              required
              autoFocus
              disabled={saving}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-400 text-sm disabled:bg-gray-50 disabled:cursor-not-allowed"
              placeholder="Enter price in KES"
            />
            {error && (
              <p className="mt-1.5 text-xs text-red-600">{error}</p>
            )}
          </div>

          <div className="flex gap-2">
            <button
              type="submit"
              disabled={saving}
              className="flex-1 flex items-center justify-center gap-2 px-4 py-2 bg-orange-600 text-white rounded-lg hover:bg-orange-700 active:bg-orange-800 transition-colors disabled:opacity-50 text-sm font-medium min-h-[44px]"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              {saving ? 'Saving…' : 'Save'}
            </button>
            <button
              type="button"
              onClick={handleClose}
              disabled={saving}
              className="px-4 py-2 border border-gray-300 text-gray-600 rounded-lg hover:bg-gray-50 transition-colors disabled:opacity-50 text-sm min-h-[44px]"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default RateCardEditModal
