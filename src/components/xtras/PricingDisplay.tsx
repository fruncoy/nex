import type { PackageFrequency } from '../../types/xtras'

const VISIT_COUNTS: Partial<Record<PackageFrequency, number>> = {
  weekly: 4,
  twice_a_week: 8,
}

interface PricingDisplayProps {
  price: number
  frequency: PackageFrequency | null
  isLoading?: boolean
}

export default function PricingDisplay({ price, frequency, isLoading = false }: PricingDisplayProps) {
  const visitCount = frequency ? VISIT_COUNTS[frequency] : undefined

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
      <p className="text-sm font-medium text-gray-500 mb-2">Total Price</p>

      {isLoading ? (
        <div className="flex items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-200 border-t-blue-600" />
          <span className="text-gray-400 text-sm">Calculating...</span>
        </div>
      ) : (
        <p className="text-4xl font-bold text-gray-900 tracking-tight">
          KES {price.toLocaleString()}
        </p>
      )}

      {!isLoading && visitCount !== undefined && (
        <p className="mt-2 text-sm text-gray-500">
          {visitCount} visits included
        </p>
      )}

      {!isLoading && price === 0 && frequency && (
        <p className="mt-2 text-sm text-amber-600">
          No rate found for this combination — price to be confirmed.
        </p>
      )}
    </div>
  )
}
