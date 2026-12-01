import { useState, useEffect } from 'react'
import type { StaffMember, SchedulingConflict } from '../../types/xtras'
import xtrasService from '../../services/xtrasService'

interface StaffAssignmentProps {
  selectedStaffIds: string[]
  onStaffChange: (ids: string[]) => void
  bookingDate: string
  startTime: string
  endTime: string
  requiresSecondStaff: boolean
  onConflictDetected: (conflicts: SchedulingConflict[]) => void
}

export default function StaffAssignment({
  selectedStaffIds,
  onStaffChange,
  bookingDate,
  startTime,
  endTime,
  requiresSecondStaff,
  onConflictDetected,
}: StaffAssignmentProps) {
  const [staffList, setStaffList] = useState<StaffMember[]>([])
  const [isLoadingStaff, setIsLoadingStaff] = useState(true)
  const [staffError, setStaffError] = useState<string | null>(null)
  const [conflictingStaffIds, setConflictingStaffIds] = useState<Set<string>>(new Set())

  // Load staff list once on mount
  useEffect(() => {
    async function loadStaff() {
      setIsLoadingStaff(true)
      const result = await xtrasService.getAvailableStaff()
      if (result.success && result.data) {
        setStaffList(result.data)
      } else {
        setStaffError(result.error ?? 'Failed to load staff')
      }
      setIsLoadingStaff(false)
    }
    loadStaff()
  }, [])

  // Run conflict detection whenever the selection or booking time changes
  async function checkConflicts(ids: string[]) {
    const validIds = ids.filter(Boolean)
    if (validIds.length === 0 || !bookingDate || !startTime || !endTime) {
      setConflictingStaffIds(new Set())
      onConflictDetected([])
      return
    }

    const result = await xtrasService.detectAllConflicts(validIds, bookingDate, startTime, endTime)
    if (result.success && result.data) {
      const conflictSet = new Set(result.data.map((c) => c.staffId))
      setConflictingStaffIds(conflictSet)
      onConflictDetected(result.data)
    } else {
      setConflictingStaffIds(new Set())
      onConflictDetected([])
    }
  }

  async function handleStaffChange(slotIndex: number, staffId: string) {
    const updated = [...selectedStaffIds]
    // Ensure the array is long enough
    while (updated.length <= slotIndex) updated.push('')
    updated[slotIndex] = staffId

    onStaffChange(updated)
    await checkConflicts(updated)
  }

  const slotCount = requiresSecondStaff ? 2 : 1

  if (isLoadingStaff) {
    return (
      <div className="flex items-center gap-2 text-sm text-gray-500">
        <div className="h-4 w-4 animate-spin rounded-full border-2 border-gray-300 border-t-blue-600" />
        Loading staff...
      </div>
    )
  }

  if (staffError) {
    return (
      <p className="text-sm text-red-600">
        Could not load staff: {staffError}
      </p>
    )
  }

  return (
    <div className="space-y-3">
      <label className="block text-sm font-medium text-gray-700">
        Staff Assignment
      </label>

      {Array.from({ length: slotCount }).map((_, index) => {
        const selectedId = selectedStaffIds[index] ?? ''
        const hasConflict = selectedId !== '' && conflictingStaffIds.has(selectedId)

        // Exclude staff selected in the other slot to prevent duplicates
        const otherSelectedId = index === 0 ? selectedStaffIds[1] : selectedStaffIds[0]
        const availableStaff = staffList.filter((s) => s.id !== otherSelectedId)

        return (
          <div key={index}>
            <label className="block text-xs text-gray-500 mb-1">
              {requiresSecondStaff ? `Staff ${index + 1}` : 'Staff Member'}
            </label>
            <div className="flex items-center gap-2">
              <select
                value={selectedId}
                onChange={(e) => handleStaffChange(index, e.target.value)}
                className={`block w-full rounded-md border px-3 py-2 text-sm shadow-sm focus:outline-none focus:ring-1 ${
                  hasConflict
                    ? 'border-amber-400 bg-amber-50 focus:border-amber-500 focus:ring-amber-500'
                    : 'border-gray-300 bg-white focus:border-blue-500 focus:ring-blue-500'
                }`}
              >
                <option value="">Select staff member...</option>
                {availableStaff.map((staff) => (
                  <option key={staff.id} value={staff.id}>
                    {staff.name}
                  </option>
                ))}
              </select>

              {hasConflict && (
                <span
                  title="This staff member has a conflicting booking"
                  className="flex-shrink-0 text-xl"
                  aria-label="Scheduling conflict"
                >
                  ⚠️
                </span>
              )}
            </div>

            {hasConflict && (
              <p className="mt-1 text-xs text-amber-600">
                This staff member has an overlapping booking at the selected time.
              </p>
            )}
          </div>
        )
      })}
    </div>
  )
}
