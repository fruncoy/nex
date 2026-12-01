import type { ServiceCategory, HomeSize, PackageFrequency } from '../../types/xtras'

const SERVICE_CATEGORY_OPTIONS: { value: ServiceCategory; label: string }[] = [
  { value: 'housekeeping_only', label: 'Housekeeping Only' },
  { value: 'housekeeping_laundry', label: 'Housekeeping + Laundry' },
  { value: 'home_cook_daily', label: 'Home Cook (Daily)' },
  { value: 'meal_prep_session', label: 'Meal Prep Session' },
  { value: 'babysitting_session', label: 'Babysitting Session' },
]

const HOME_SIZE_OPTIONS: { value: HomeSize; label: string }[] = [
  { value: 'studio', label: 'Studio' },
  { value: '1_bedroom', label: '1 Bedroom' },
  { value: '2_bedroom', label: '2 Bedroom' },
  { value: '3_bedroom', label: '3 Bedroom' },
  { value: '4_bedroom', label: '4 Bedroom' },
]

const PACKAGE_FREQUENCY_OPTIONS: { value: PackageFrequency; label: string }[] = [
  { value: 'single', label: 'One-Time' },
  { value: 'weekly', label: 'Weekly (4 visits)' },
  { value: 'twice_a_week', label: 'Twice a Week (8 visits)' },
]

const HOME_SIZE_SERVICES: ServiceCategory[] = ['housekeeping_only', 'housekeeping_laundry']

interface ServiceSelectorProps {
  serviceCategory: ServiceCategory | null
  homeSize: HomeSize | null
  packageFrequency: PackageFrequency | null
  onChange: (field: 'serviceCategory' | 'homeSize' | 'packageFrequency', value: string | null) => void
}

export default function ServiceSelector({
  serviceCategory,
  homeSize,
  packageFrequency,
  onChange,
}: ServiceSelectorProps) {
  const showHomeSize = serviceCategory !== null && HOME_SIZE_SERVICES.includes(serviceCategory)

  return (
    <div className="space-y-4">
      {/* Service Category */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Service Category
        </label>
        <select
          value={serviceCategory ?? ''}
          onChange={(e) => onChange('serviceCategory', e.target.value || null)}
          className="block w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
        >
          <option value="">Select a service...</option>
          {SERVICE_CATEGORY_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      {/* Home Size — only shown for housekeeping services */}
      {showHomeSize && (
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Home Size
          </label>
          <select
            value={homeSize ?? ''}
            onChange={(e) => onChange('homeSize', e.target.value || null)}
            className="block w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          >
            <option value="">Select home size...</option>
            {HOME_SIZE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Package Frequency */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Package Frequency
        </label>
        <select
          value={packageFrequency ?? ''}
          onChange={(e) => onChange('packageFrequency', e.target.value || null)}
          className="block w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
        >
          <option value="">Select frequency...</option>
          {PACKAGE_FREQUENCY_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  )
}
