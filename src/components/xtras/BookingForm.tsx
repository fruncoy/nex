import React, { useState, useEffect, useCallback } from 'react'
import { 
  ChevronRight, 
  ChevronLeft, 
  User, 
  MapPin, 
  Users,
  AlertTriangle,
  CheckCircle,
  Loader2
} from 'lucide-react'
import { xtrasService, requiresSecondStaff } from '../../services/xtrasService'
import type { 
  ServiceCategory, 
  HomeSize, 
  PackageFrequency, 
  ClientSource,
  SchedulingConflict,
  StaffMember,
  XtrasClient,
  BookingFormData
} from '../../types/xtras'

export type { BookingFormData }

interface BookingFormProps {
  onSubmit: (data: BookingFormData) => void | Promise<void>
  onCancel?: () => void
  initialData?: Partial<BookingFormData>
}

// Constants for dropdowns
const SERVICE_CATEGORIES: { value: ServiceCategory; label: string }[] = [
  { value: 'housekeeping_only', label: 'Housekeeping Only' },
  { value: 'housekeeping_laundry', label: 'Housekeeping + Laundry' },
  { value: 'home_cook_daily', label: 'Home Cook (Daily)' },
  { value: 'meal_prep_session', label: 'Meal Prep Session' },
  { value: 'babysitting_session', label: 'Babysitting Session' },
]

const HOME_SIZES: { value: HomeSize; label: string }[] = [
  { value: 'studio', label: 'Studio' },
  { value: '1_bedroom', label: '1 Bedroom' },
  { value: '2_bedroom', label: '2 Bedroom' },
  { value: '3_bedroom', label: '3 Bedroom' },
  { value: '4_bedroom', label: '4 Bedroom' },
]

const PACKAGE_FREQUENCIES: { value: PackageFrequency; label: string; visits: number }[] = [
  { value: 'single', label: 'Single Visit', visits: 1 },
  { value: 'weekly', label: 'Weekly (4 visits)', visits: 4 },
  { value: 'twice_a_week', label: 'Twice a Week (8 visits)', visits: 8 },
]

const CLIENT_SOURCES: { value: ClientSource; label: string }[] = [
  { value: 'instagram', label: 'Instagram' },
  { value: 'tiktok', label: 'TikTok' },
  { value: 'referral', label: 'Referral' },
  { value: 'word_of_mouth', label: 'Word of Mouth' },
  { value: 'sms_campaign', label: 'SMS Campaign' },
]

// Default form state
const defaultFormData: BookingFormData = {
  clientId: null,
  clientName: '',
  clientPhone: '',
  clientLocation: '',
  clientSource: 'instagram',
  isRepeatClient: false,
  serviceCategory: '',
  homeSize: '',
  packageFrequency: 'single',
  bookingDate: new Date().toISOString().split('T')[0],
  startTime: '08:00',
  endTime: '17:00',
  staffIds: [],
  price: 0,
  requiresSecondStaff: false,
}

export function BookingForm({ onSubmit, onCancel, initialData }: BookingFormProps) {
  // Form state
  const [currentStep, setCurrentStep] = useState(1)
  const [formData, setFormData] = useState<BookingFormData>({
    ...defaultFormData,
    ...initialData,
  })
  const [errors, setErrors] = useState<Partial<Record<keyof BookingFormData, string>>>({})
  const [generatedDates, setGeneratedDates] = useState<string[]>([])

  const [staffSearch, setStaffSearch] = useState('')

  // Async state
  const [isCheckingPhone, setIsCheckingPhone] = useState(false)
  const [isCalculatingPrice, setIsCalculatingPrice] = useState(false)
  const [staffList, setStaffList] = useState<StaffMember[]>([])
  const [isLoadingStaff, setIsLoadingStaff] = useState(false)
  const [conflicts, setConflicts] = useState<SchedulingConflict[]>([])
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Check for repeat client when phone changes
  const checkRepeatClient = useCallback(async (phone: string) => {
    if (!phone || phone.length < 10) return

    setIsCheckingPhone(true)
    try {
      const result = await xtrasService.getClientByPhone(phone)
      if (result.success && result.data) {
        setFormData(prev => ({
          ...prev,
          clientId: result.data!.id,
          clientName: result.data!.name,
          clientLocation: result.data!.location || prev.clientLocation,
          clientSource: result.data!.source,
          isRepeatClient: true,
        }))
      } else {
        setFormData(prev => ({
          ...prev,
          clientId: null,
          isRepeatClient: false,
        }))
      }
    } catch (error) {
      console.error('Error checking repeat client:', error)
    } finally {
      setIsCheckingPhone(false)
    }
  }, [])

  // Debounced phone check
  useEffect(() => {
    const timer = setTimeout(() => {
      if (formData.clientPhone && formData.clientPhone.length >= 10) {
        checkRepeatClient(formData.clientPhone)
      }
    }, 500)

    return () => clearTimeout(timer)
  }, [formData.clientPhone, checkRepeatClient])

  // Calculate price when service details change
  useEffect(() => {
    const calculatePrice = async () => {
      if (!formData.serviceCategory) {
        setFormData(prev => ({ ...prev, price: 0 }))
        return
      }

      // Specialized services don't require home size
      const isSpecializedService = ['home_cook_daily', 'meal_prep_session', 'babysitting_session'].includes(formData.serviceCategory)
      
      if (!isSpecializedService && !formData.homeSize) {
        setFormData(prev => ({ ...prev, price: 0 }))
        return
      }

      setIsCalculatingPrice(true)
      try {
        const homeSize = isSpecializedService ? null : formData.homeSize as HomeSize
        const result = await xtrasService.calculatePrice(
          formData.serviceCategory as ServiceCategory,
          homeSize,
          formData.packageFrequency
        )

        if (result.success) {
          setFormData(prev => ({ ...prev, price: result.price || 0 }))
        }
      } catch (error) {
        console.error('Error calculating price:', error)
      } finally {
        setIsCalculatingPrice(false)
      }
    }

    calculatePrice()
  }, [formData.serviceCategory, formData.homeSize, formData.packageFrequency])

  // Check if second staff is required
  useEffect(() => {
    const needsSecondStaff = requiresSecondStaff(
      formData.serviceCategory as ServiceCategory,
      formData.homeSize as HomeSize
    )
    setFormData(prev => ({ ...prev, requiresSecondStaff: needsSecondStaff }))

    // Reset staff if we now need more/less
    if (needsSecondStaff && formData.staffIds.length < 2) {
      // Keep existing selection, just note that more are needed
    }
  }, [formData.serviceCategory, formData.homeSize])

  // Load staff list when entering step 4
  useEffect(() => {
    if (currentStep === 4 && staffList.length === 0) {
      loadStaffList()
    }
  }, [currentStep])

  // Check for conflicts when staff/date/time changes
  useEffect(() => {
    const checkConflicts = async () => {
      if (formData.staffIds.length === 0 || !formData.bookingDate || !formData.startTime || !formData.endTime) {
        setConflicts([])
        return
      }

      try {
        const result = await xtrasService.detectAllConflicts(
          formData.staffIds,
          formData.bookingDate,
          formData.startTime,
          formData.endTime
        )

        if (result.success) {
          setConflicts(result.data || [])
        }
      } catch (error) {
        console.error('Error checking conflicts:', error)
      }
    }

    checkConflicts()
  }, [formData.staffIds, formData.bookingDate, formData.startTime, formData.endTime])

  // Generate visit dates when booking date or frequency changes
  useEffect(() => {
    if (formData.bookingDate) {
      setGeneratedDates(generateVisitDates(formData.bookingDate, formData.packageFrequency))
    }
  }, [formData.bookingDate, formData.packageFrequency])

  const loadStaffList = async () => {    setIsLoadingStaff(true)
    try {
      const result = await xtrasService.getAvailableStaff()
      if (result.success && result.data) {
        setStaffList(result.data)
      }
    } catch (error) {
      console.error('Error loading staff:', error)
    } finally {
      setIsLoadingStaff(false)
    }
  }

  // Form validation
  const validateStep = (step: number): boolean => {
    const newErrors: Partial<Record<keyof BookingFormData, string>> = {}

    switch (step) {
      case 1:
        if (!formData.clientPhone || formData.clientPhone.length < 10) {
          newErrors.clientPhone = 'Please enter a valid phone number'
        }
        if (!formData.clientName.trim()) {
          newErrors.clientName = 'Client name is required'
        }
        if (!formData.clientLocation.trim()) {
          newErrors.clientLocation = 'Location is required'
        }
        break

      case 2:
        if (!formData.serviceCategory) {
          newErrors.serviceCategory = 'Please select a service'
        }
        const isSpecializedService = ['home_cook_daily', 'meal_prep_session', 'babysitting_session'].includes(formData.serviceCategory)
        if (!isSpecializedService && !formData.homeSize) {
          newErrors.homeSize = 'Please select home size'
        }
        break

      case 3:
        if (!formData.bookingDate) {
          newErrors.bookingDate = 'Please select a date'
        }
        break

      case 4:
        if (formData.staffIds.length === 0) {
          newErrors.staffIds = 'Please assign at least one staff member'
        }
        if (formData.requiresSecondStaff && formData.staffIds.length < 2) {
          newErrors.staffIds = 'This booking requires 2 staff members'
        }
        break
    }

    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  const handleNext = () => {
    if (validateStep(currentStep)) {
      setCurrentStep(prev => Math.min(prev + 1, 4))
    }
  }

  const handleBack = () => {
    setCurrentStep(prev => Math.max(prev - 1, 1))
  }

  const handleSubmit = async () => {
    if (!validateStep(4)) return

    setIsSubmitting(true)
    try {
      await onSubmit({
        ...formData,
        startTime: '08:00',
        endTime: '17:00',
        notes: generatedDates.length > 1
          ? JSON.stringify({ visitDates: generatedDates })
          : (formData.notes ?? null),
      })
    } catch (error) {
      console.error('Error submitting form:', error)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleStaffToggle = (staffId: string) => {
    setFormData(prev => ({
      ...prev,
      staffIds: prev.staffIds.includes(staffId)
        ? prev.staffIds.filter(id => id !== staffId)
        : [...prev.staffIds, staffId],
    }))
  }

  function generateVisitDates(firstDate: string, frequency: PackageFrequency): string[] {
    if (!firstDate) return []
    if (frequency === 'single') return [firstDate]
    const start = new Date(firstDate + 'T00:00:00')
    if (frequency === 'weekly') {
      return Array.from({ length: 4 }, (_, i) => {
        const d = new Date(start)
        d.setDate(start.getDate() + i * 7)
        return d.toISOString().slice(0, 10)
      })
    }
    if (frequency === 'twice_a_week') {
      const dates: string[] = []
      for (let week = 0; week < 4; week++) {
        const day1 = new Date(start)
        day1.setDate(start.getDate() + week * 7)
        dates.push(day1.toISOString().slice(0, 10))
        const day2 = new Date(day1)
        day2.setDate(day1.getDate() + 3)
        dates.push(day2.toISOString().slice(0, 10))
      }
      return dates
    }
    return [firstDate]
  }

  function formatDate(iso: string): string {
    const d = new Date(iso + 'T00:00:00')
    return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  }

  const handleChangeSingleDate = (index: number, newDate: string) => {
    setGeneratedDates(prev => {
      const updated = [...prev]
      updated[index] = newDate
      return updated
    })
    if (index === 0) {
      setFormData(prev => ({ ...prev, bookingDate: newDate }))
    }
  }

  // Helper to determine if service needs home size
  const needsHomeSize = formData.serviceCategory && !['home_cook_daily', 'meal_prep_session', 'babysitting_session'].includes(formData.serviceCategory)
  // Get staff name by ID
  const getStaffName = (staffId: string) => {
    return staffList.find(s => s.id === staffId)?.name || staffId
  }

  return (
    <div className="bg-white">
      {/* Progress strip */}
      <div className="flex gap-1 px-6 pt-4 pb-1">
        {[1,2,3,4].map(step => (
          <div key={step} className={`h-1 flex-1 rounded-full transition-colors ${step <= currentStep ? 'bg-purple-600' : 'bg-gray-200'}`} />
        ))}
      </div>

      {/* Form Content */}
      <div className="p-6">
        {/* Step 1: Client Info */}
        {currentStep === 1 && (
          <div className="space-y-5">
            <h3 className="text-base font-medium text-gray-900 flex items-center gap-2">
              <User className="w-4 h-4" />
              Client Information
            </h3>

            {/* Phone */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">
                Phone Number *
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 font-medium text-sm select-none pointer-events-none">
                  +254
                </span>
                <input
                  type="tel"
                  value={formData.clientPhone.replace('+254', '')}
                  onChange={e => {
                    const digits = e.target.value.replace(/\D/g, '')
                    setFormData(prev => ({
                      ...prev,
                      clientPhone: digits ? `+254${digits}` : '',
                    }))
                  }}
                  className={`w-full pl-14 pr-10 py-3 border rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent text-base ${
                    errors.clientPhone ? 'border-red-300' : 'border-gray-300'
                  }`}
                  placeholder="700123456"
                  maxLength={9}
                />
                {isCheckingPhone && (
                  <div className="absolute right-3 top-1/2 -translate-y-1/2">
                    <Loader2 className="w-4 h-4 animate-spin text-gray-400" />
                  </div>
                )}
                {formData.isRepeatClient && !isCheckingPhone && (
                  <div className="absolute right-3 top-1/2 -translate-y-1/2">
                    <CheckCircle className="w-4 h-4 text-green-500" />
                  </div>
                )}
              </div>
              {errors.clientPhone && (
                <p className="mt-1 text-sm text-red-500">{errors.clientPhone}</p>
              )}
              {formData.isRepeatClient && (
                <p className="mt-1 text-sm text-green-600 flex items-center gap-1">
                  <CheckCircle className="w-3 h-3" />
                  Repeat client detected
                </p>
              )}
            </div>

            {/* Name */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">
                Client Name *
              </label>
              <input
                type="text"
                value={formData.clientName}
                onChange={e => setFormData(prev => ({ ...prev, clientName: e.target.value }))}
                className={`w-full px-3 py-3 border rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent text-base ${
                  errors.clientName ? 'border-red-300' : 'border-gray-300'
                }`}
                placeholder="Enter client name"
              />
              {errors.clientName && (
                <p className="mt-1 text-sm text-red-500">{errors.clientName}</p>
              )}
            </div>

            {/* Location */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">
                Location *
              </label>
              <div className="relative">
                <div className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">
                  <MapPin className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  value={formData.clientLocation}
                  onChange={e => setFormData(prev => ({ ...prev, clientLocation: e.target.value }))}
                  className={`w-full pl-10 py-3 border rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent text-base ${
                    errors.clientLocation ? 'border-red-300' : 'border-gray-300'
                  }`}
                  placeholder="e.g., Kilimani, Kileleshwa"
                />
              </div>
              {errors.clientLocation && (
                <p className="mt-1 text-sm text-red-500">{errors.clientLocation}</p>
              )}
            </div>

            {/* Source */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">
                How did they find us?
              </label>
              <select
                value={formData.clientSource}
                onChange={e => setFormData(prev => ({ ...prev, clientSource: e.target.value as ClientSource }))}
                className="w-full px-3 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent text-base"
              >
                {CLIENT_SOURCES.map(source => (
                  <option key={source.value} value={source.value}>
                    {source.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* Step 2: Service Selection */}
        {currentStep === 2 && (
          <div className="space-y-5">
            <h3 className="text-base font-medium text-gray-900">Service Details</h3>

            {/* Service Category */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">
                Service Type *
              </label>
              <select
                value={formData.serviceCategory}
                onChange={e => setFormData(prev => ({ 
                  ...prev, 
                  serviceCategory: e.target.value as ServiceCategory,
                  homeSize: '', // Reset home size when service changes
                }))}
                className={`w-full px-3 py-3 border rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent text-base ${
                  errors.serviceCategory ? 'border-red-300' : 'border-gray-300'
                }`}
              >
                <option value="">Select a service</option>
                {SERVICE_CATEGORIES.map(cat => (
                  <option key={cat.value} value={cat.value}>
                    {cat.label}
                  </option>
                ))}
              </select>
              {errors.serviceCategory && (
                <p className="mt-1 text-sm text-red-500">{errors.serviceCategory}</p>
              )}
            </div>

            {/* Home Size - Conditional */}
            {needsHomeSize && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">
                  Home Size *
                </label>
                <select
                  value={formData.homeSize}
                  onChange={e => setFormData(prev => ({ ...prev, homeSize: e.target.value as HomeSize }))}
                  className={`w-full px-3 py-3 border rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent text-base ${
                    errors.homeSize ? 'border-red-300' : 'border-gray-300'
                  }`}
                >
                  <option value="">Select home size</option>
                  {HOME_SIZES.map(size => (
                    <option key={size.value} value={size.value}>
                      {size.label}
                    </option>
                  ))}
                </select>
                {errors.homeSize && (
                  <p className="mt-1 text-sm text-red-500">{errors.homeSize}</p>
                )}
              </div>
            )}

            {/* Package Frequency */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">
                Frequency *
              </label>
              <div className="grid grid-cols-1 gap-2">
                {PACKAGE_FREQUENCIES.map(freq => (
                  <button
                    key={freq.value}
                    type="button"
                    onClick={() => setFormData(prev => ({ ...prev, packageFrequency: freq.value }))}
                    className={`px-4 py-3 border rounded-lg text-left transition-colors ${
                      formData.packageFrequency === freq.value
                        ? 'border-purple-500 bg-purple-50 text-purple-700'
                        : 'border-gray-300 hover:border-gray-400'
                    }`}
                  >
                    <div className="font-medium">{freq.label}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Price Display */}
            {(formData.serviceCategory && (!needsHomeSize || formData.homeSize)) && (
              <div className="bg-gradient-to-r from-purple-600 to-indigo-600 rounded-xl p-5 text-white">
                <div className="text-sm font-medium opacity-90">Calculated Price</div>
                <div className="mt-1 flex items-baseline gap-2">
                  {isCalculatingPrice ? (
                    <Loader2 className="w-6 h-6 animate-spin" />
                  ) : (
                    <>
                      <span className="text-3xl font-bold">
                        KES {formData.price.toLocaleString()}
                      </span>
                      {formData.packageFrequency !== 'single' && (
                        <span className="text-sm opacity-75">
                          per package
                        </span>
                      )}
                    </>
                  )}
                </div>
                {formData.requiresSecondStaff && (
                  <div className="mt-3 text-sm flex items-center gap-2 opacity-90">
                    <Users className="w-4 h-4" />
                    Requires 2 staff members
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Step 3: Schedule */}
        {currentStep === 3 && (
          <div className="space-y-5">
            <h3 className="text-base font-medium text-gray-900">Schedule</h3>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">
                {formData.packageFrequency === 'single' ? 'Booking Date *' : 'First Visit Date *'}
              </label>
              <input
                type="date"
                value={formData.bookingDate}
                min={new Date().toISOString().split('T')[0]}
                onChange={e => setFormData(prev => ({ ...prev, bookingDate: e.target.value }))}
                className={`w-full px-3 py-3 border rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-transparent text-base ${
                  errors.bookingDate ? 'border-red-300' : 'border-gray-300'
                }`}
              />
              {errors.bookingDate && <p className="mt-1 text-sm text-red-500">{errors.bookingDate}</p>}
              <p className="mt-1 text-xs text-gray-400">Time: 08:00 – 17:00</p>
            </div>

            {formData.packageFrequency !== 'single' && generatedDates.length > 0 && formData.bookingDate && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Visit Schedule ({generatedDates.length} visits)
                </label>
                <div className="space-y-2">
                  {generatedDates.map((date, index) => (
                    <div key={index} className="flex items-center justify-between gap-3 bg-gray-50 rounded-lg px-3 py-2.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-xs font-medium text-gray-400 w-14 shrink-0">Visit {index + 1}</span>
                        <span className="text-sm text-gray-800 truncate">{formatDate(date)}</span>
                      </div>
                      <input
                        type="date"
                        value={date}
                        onChange={e => handleChangeSingleDate(index, e.target.value)}
                        className="text-xs border border-gray-300 rounded px-2 py-1 text-gray-600 focus:outline-none focus:ring-1 focus:ring-purple-400 shrink-0"
                      />
                    </div>
                  ))}
                </div>
                <p className="mt-2 text-xs text-gray-400">Change any visit date using the picker on the right.</p>
              </div>
            )}
          </div>
        )}

        {/* Step 4: Staff Assignment */}
        {currentStep === 4 && (
          <div className="space-y-4">
            <h3 className="text-base font-medium text-gray-900">
              Assign Staff
              {formData.requiresSecondStaff && (
                <span className="text-sm font-normal text-purple-600 ml-2">(2 required)</span>
              )}
            </h3>

            <input
              type="text"
              value={staffSearch}
              onChange={e => setStaffSearch(e.target.value)}
              placeholder="Search staff..."
              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-purple-500 focus:border-transparent"
            />

            {isLoadingStaff ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
              </div>
            ) : staffList.length === 0 ? (
              <div className="text-center py-8 text-gray-500 text-sm">No available staff members found</div>
            ) : (() => {
                const filtered = staffList.filter(s =>
                  staffSearch.trim() === '' ||
                  s.name.toLowerCase().includes(staffSearch.toLowerCase()) ||
                  (s.cohort_label ?? '').toLowerCase().includes(staffSearch.toLowerCase())
                )
                return (
                  <div className="space-y-2 max-h-72 overflow-y-auto">
                    {filtered.length === 0 ? (
                      <p className="text-center py-4 text-sm text-gray-400">No staff match "{staffSearch}"</p>
                    ) : filtered.map(staffMember => {
                      const isSelected = formData.staffIds.includes(staffMember.id)
                      const hasConflict = conflicts.some(c => c.staffId === staffMember.id)
                      return (
                        <button
                          key={staffMember.id}
                          type="button"
                          onClick={() => handleStaffToggle(staffMember.id)}
                          className={`w-full px-4 py-3 border rounded-lg text-left transition-colors flex items-center justify-between ${
                            isSelected ? 'border-purple-500 bg-purple-50'
                            : hasConflict ? 'border-yellow-300 bg-yellow-50'
                            : 'border-gray-300 hover:border-gray-400'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                              isSelected ? 'border-purple-500 bg-purple-500' : 'border-gray-300'
                            }`}>
                              {isSelected && <CheckCircle className="w-4 h-4 text-white" />}
                            </div>
                            <div>
                              <div className="text-sm font-medium text-gray-900">
                                {staffMember.name}
                                {staffMember.cohort_label && (
                                  <span className="ml-1.5 text-xs text-gray-400 font-normal">({staffMember.cohort_label})</span>
                                )}
                              </div>
                              <div className="text-xs text-gray-500">{staffMember.phone}</div>
                            </div>
                          </div>
                          {hasConflict && !isSelected && (
                            <div className="flex items-center gap-1 text-yellow-600 text-sm shrink-0">
                              <AlertTriangle className="w-4 h-4" />
                              Conflict
                            </div>
                          )}
                        </button>
                      )
                    })}
                  </div>
                )
              })()
            }

            {errors.staffIds && <p className="text-sm text-red-500">{errors.staffIds}</p>}

            {conflicts.length > 0 && formData.staffIds.some(id => conflicts.some(c => c.staffId === id)) && (
              <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-yellow-600 flex-shrink-0 mt-0.5" />
                  <div>
                    <h4 className="font-medium text-yellow-800">Scheduling Conflicts Detected</h4>
                    <div className="mt-2 space-y-1">
                      {conflicts.filter(c => formData.staffIds.includes(c.staffId)).map((conflict, idx) => (
                        <div key={idx} className="text-sm text-yellow-700">
                          <strong>{conflict.staffName}</strong> has a booking with{' '}
                          <strong>{conflict.conflictingBooking.clientName}</strong> from{' '}
                          {conflict.conflictingBooking.startTime} to {conflict.conflictingBooking.endTime}
                        </div>
                      ))}
                    </div>
                    <p className="mt-2 text-sm text-yellow-600">You can still proceed, but please verify the schedule.</p>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer Actions */}
      <div className="px-6 py-4 border-t border-gray-200 flex gap-3">
        {currentStep > 1 ? (
          <button
            type="button"
            onClick={handleBack}
            disabled={isSubmitting}
            className="flex-1 py-3 px-4 border border-gray-300 rounded-lg text-gray-700 font-medium hover:bg-gray-50 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
          >
            <ChevronLeft className="w-4 h-4" />
            Back
          </button>
        ) : onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 py-3 px-4 border border-gray-300 rounded-lg text-gray-700 font-medium hover:bg-gray-50 transition-colors"
          >
            Cancel
          </button>
        ) : null}

        {currentStep < 4 ? (
          <button
            type="button"
            onClick={handleNext}
            className="flex-1 py-3 px-4 bg-purple-600 rounded-lg text-white font-medium hover:bg-purple-700 transition-colors flex items-center justify-center gap-2"
          >
            Next
            <ChevronRight className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isSubmitting || formData.staffIds.length === 0 || (formData.requiresSecondStaff && formData.staffIds.length < 2)}
            className="flex-1 py-3 px-4 bg-purple-600 rounded-lg text-white font-medium hover:bg-purple-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Creating...
              </>
            ) : (
              <>
                <CheckCircle className="w-4 h-4" />
                Create Booking
              </>
            )}
          </button>
        )}
      </div>
    </div>
  )
}
