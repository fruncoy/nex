import React, { useState, useEffect } from 'react'
import { Edit, Loader2, X, Save } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useToast } from '../contexts/ToastContext'
import { xtrasService } from '../services/xtrasService'
import type { XtrasRateCard, ServiceCategory } from '../types/xtras'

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

const CATEGORY_ORDER: ServiceCategory[] = [
  'housekeeping_only',
  'housekeeping_laundry',
  'home_cook_daily',
  'meal_prep_session',
  'babysitting_session',
]

function groupByCategory(cards: XtrasRateCard[]): Record<ServiceCategory, XtrasRateCard[]> {
  const grouped: Record<string, XtrasRateCard[]> = {}
  for (const card of cards) {
    if (!grouped[card.service_category]) grouped[card.service_category] = []
    grouped[card.service_category].push(card)
  }
  return grouped as Record<ServiceCategory, XtrasRateCard[]>
}

export function XtrasRateCards() {
  const [rateCards, setRateCards] = useState<XtrasRateCard[]>([])
  const [loading, setLoading] = useState(true)
  const [editingCard, setEditingCard] = useState<XtrasRateCard | null>(null)
  const [editPrice, setEditPrice] = useState('')
  const [saving, setSaving] = useState(false)

  const { showToast } = useToast()

  useEffect(() => {
    loadRateCards()
  }, [])

  const loadRateCards = async () => {
    setLoading(true)
    try {
      const result = await xtrasService.getRateCards()
      if (!result.success) {
        showToast(result.error ?? 'Failed to load rate cards', 'error')
        return
      }
      setRateCards(result.data ?? [])
    } catch (error: any) {
      showToast('Failed to load rate cards', 'error')
    } finally {
      setLoading(false)
    }
  }

  const openEditModal = (card: XtrasRateCard) => {
    setEditingCard(card)
    setEditPrice(String(card.price))
  }

  const closeEditModal = () => {
    setEditingCard(null)
    setEditPrice('')
  }

  const handleSavePrice = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingCard) return

    const parsed = parseFloat(editPrice)
    if (isNaN(parsed) || parsed < 0) {
      showToast('Please enter a valid price', 'error')
      return
    }

    setSaving(true)
    try {
      const { error } = await supabase
        .from('xtras_rate_cards')
        .update({ price: parsed })
        .eq('id', editingCard.id)

      if (error) {
        showToast(error.message, 'error')
        return
      }

      showToast('Price updated successfully', 'success')
      closeEditModal()
      loadRateCards()
    } catch (error: any) {
      showToast(error?.message ?? 'Failed to update price', 'error')
    } finally {
      setSaving(false)
    }
  }

  const grouped = groupByCategory(rateCards)

  return (
    <div className="p-4 sm:p-6 space-y-6">
      <p className="text-sm text-gray-500">{rateCards.length} rate cards</p>

      {loading ? (
        <div className="flex items-center justify-center gap-2 text-sm text-gray-500 py-16">
          <Loader2 className="w-5 h-5 animate-spin" />
          Loading rate cards…
        </div>
      ) : rateCards.length === 0 ? (
        <div className="text-center py-16 text-gray-400 text-sm">
          No rate cards found.
        </div>
      ) : (
        <div className="space-y-6">
          {CATEGORY_ORDER.filter(cat => grouped[cat]?.length).map(category => (
            <div key={category} className="bg-white rounded-lg shadow overflow-hidden">
              <div className="px-4 py-3 bg-gray-50 border-b border-gray-200">
                <h2 className="font-semibold text-gray-800">
                  {SERVICE_LABELS[category]}
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Service
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Home Size
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Frequency
                      </th>
                      <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Price (KES)
                      </th>
                      <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-gray-100">
                    {grouped[category].map(card => (
                      <tr key={card.id} className="hover:bg-gray-50 transition-colors">
                        <td className="px-4 py-3 text-sm text-gray-900">
                          {SERVICE_LABELS[card.service_category]}
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-600">
                          {card.home_size ? HOME_SIZE_LABELS[card.home_size] ?? card.home_size : '—'}
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-600">
                          {FREQUENCY_LABELS[card.package_frequency] ?? card.package_frequency}
                        </td>
                        <td className="px-4 py-3 text-sm font-semibold text-gray-900 text-right">
                          {card.price.toLocaleString()}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            onClick={() => openEditModal(card)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-blue-600 border border-blue-200 rounded hover:bg-blue-50 transition-colors"
                          >
                            <Edit className="w-3 h-3" />
                            Edit
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Edit modal */}
      {editingCard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-sm">
            {/* Header */}
            <div className="flex items-center justify-between p-4 border-b border-gray-100">
              <h2 className="font-semibold text-gray-900">Edit Price</h2>
              <button
                onClick={closeEditModal}
                className="p-1 rounded-md text-gray-400 hover:text-gray-600 hover:bg-gray-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Details */}
            <div className="p-4 space-y-1 text-sm text-gray-600">
              <p><span className="font-medium">Service:</span> {SERVICE_LABELS[editingCard.service_category]}</p>
              {editingCard.home_size && (
                <p><span className="font-medium">Home Size:</span> {HOME_SIZE_LABELS[editingCard.home_size] ?? editingCard.home_size}</p>
              )}
              <p><span className="font-medium">Frequency:</span> {FREQUENCY_LABELS[editingCard.package_frequency] ?? editingCard.package_frequency}</p>
            </div>

            {/* Form */}
            <form onSubmit={handleSavePrice} className="p-4 space-y-4 border-t border-gray-100">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Price (KES)
                </label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={editPrice}
                  onChange={e => setEditPrice(e.target.value)}
                  required
                  autoFocus
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-400 text-sm"
                  placeholder="Enter price in KES"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 flex items-center justify-center gap-2 px-4 py-2 bg-orange-600 text-white rounded-lg hover:bg-orange-700 transition-colors disabled:opacity-50 text-sm font-medium"
                >
                  {saving ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  Save
                </button>
                <button
                  type="button"
                  onClick={closeEditModal}
                  className="px-4 py-2 border border-gray-300 text-gray-600 rounded-lg hover:bg-gray-50 transition-colors text-sm"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
